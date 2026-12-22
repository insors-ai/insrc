/**
 * ISSUE-f90ce6f9ae6ea9c2 — one window per open chat.
 *
 * A vscode-free, deps-injected module beside session-lock.ts. A window holds a chat's lock
 * while it shows the chat or has work queued or running on it; the turn lock is only ever
 * taken inside it. The lock never waits and never stops anything: a chat another live window
 * holds is simply refused.
 *
 * One file per held chat, <lockDir>/<sessionId>.chat.lock, created exclusively and replaced
 * only when the host it names is gone. Every operation is synchronous so the store guards and
 * the message handlers can ask without yielding.
 */

import { createHash, randomUUID } from 'node:crypto';
import { errCode } from './async-util.js';
import { defaultIdentityOf, processAliveCheck } from './chat-queue-setup.js';
import { defaultIsAlive, defaultProcessStartTime, lockFileName, parseRecord, type FileSessionLocksDeps, type LockLogger } from './session-lock.js';

/** Why this window holds a chat; the lock stays while any reason remains. */
export type ChatLockReason = 'shown' | 'queued' | 'running';

export interface ChatLocks {
  /** Takes (or adds a reason to) the chat's lock. False at once when another live window holds it. */
  hold(sessionId: string, reason: ChatLockReason): boolean;
  /** Removes one reason; the lock is given up with the last. */
  drop(sessionId: string, reason: ChatLockReason): void;
  /** Whether another live window holds the chat (also true when that cannot be told). */
  heldElsewhere(sessionId: string): boolean;
  /** Gives up every chat this window holds. */
  dropAll(): void;
}

/** The slice of node:fs the chat lock uses. */
export interface ChatLockFs {
  mkdirSync(path: string, opts: { recursive: true }): unknown;
  writeFileSync(path: string, data: string, opts: { flag: 'wx' }): void;
  readFileSync(path: string, encoding: 'utf8'): string;
  unlinkSync(path: string): void;
  statSync(path: string): { readonly mtimeMs: number };
}

export interface ChatLocksDeps extends Pick<FileSessionLocksDeps, 'lockDir' | 'hostPid' | 'hostStartedAt' | 'isAlive' | 'logger'> {
  readonly fs: ChatLockFs;
  /** Clock for the age of an unreadable record. Default Date.now. */
  readonly now?: (() => number) | undefined;
}

/** How long a record that does not parse counts as held (its writer may still be writing it). */
export const UNREADABLE_RECORD_GRACE_MS = 5000;

const NOOP_LOGGER: LockLogger = { warn: () => {}, error: () => {} };

interface Held {
  readonly token: string;
  readonly reasons: Set<ChatLockReason>;
}

export function createChatLocks(deps: ChatLocksDeps): ChatLocks {
  const fs = deps.fs;
  const log = deps.logger ?? NOOP_LOGGER;
  // Judged by process identity, so a pid another process has since taken is not the holder.
  const isAlive = deps.isAlive ?? processAliveCheck(defaultIsAlive, defaultProcessStartTime, defaultIdentityOf);
  const now = deps.now ?? Date.now;
  const held = new Map<string, Held>();
  /** Failures already logged, so a polling caller does not repeat them. */
  const logged = new Set<string>();

  const fileOf = (sessionId: string): string => `${deps.lockDir}/${lockFileName(sessionId).replace(/\.lock$/, '.chat.lock')}`;

  const logOnce = (what: string, e: unknown): void => {
    const msg = `[chat-lock] ${what}: ${e instanceof Error ? e.message : String(e)}`;
    if (logged.has(msg)) return;
    logged.add(msg);
    log.error(msg);
  };

  /** The file's text; undefined when there is no file. Any other failure is thrown. */
  const read = (file: string): string | undefined => {
    try {
      return fs.readFileSync(file, 'utf8');
    } catch (e) {
      if (errCode(e) === 'ENOENT') return undefined;
      throw e;
    }
  };

  const ownedByUs = (file: string, token: string): boolean => {
    const text = read(file);
    return text !== undefined && parseRecord(text)?.token === token;
  };

  /** Whether the file is younger than the unreadable-record grace; a vanished file is not. */
  const young = (file: string): boolean => {
    try {
      return now() - fs.statSync(file).mtimeMs < UNREADABLE_RECORD_GRACE_MS;
    } catch (e) {
      if (errCode(e) === 'ENOENT') return false;
      throw e;
    }
  };

  const holderAlive = (file: string, text: string): boolean => {
    const rec = parseRecord(text);
    return rec === undefined ? young(file) : isAlive(rec.hostPid, undefined, rec.hostStartedAt ?? undefined);
  };

  /** Creates the file exclusively; false when it already exists. */
  const create = (file: string, text: string): boolean => {
    try {
      fs.writeFileSync(file, text, { flag: 'wx' });
      return true;
    } catch (e) {
      if (errCode(e) === 'EEXIST') return false;
      throw e;
    }
  };

  const unlink = (file: string): void => {
    try {
      fs.unlinkSync(file);
    } catch (e) {
      if (errCode(e) !== 'ENOENT') throw e;
    }
  };

  /**
   * Replaces the stale record `judged`. Two windows can judge it stale at once, and an unlink by
   * the second would remove the first's new lock, so only the window that creates the guard file
   * for this very record replaces it. A guard is never taken from a live window, however long it
   * takes: a guard whose creator is gone is passed over by creating the next one in line.
   */
  const replaceStale = (file: string, judged: string, text: string): boolean => {
    const base = `${file}.replace-${createHash('sha256').update(judged).digest('hex').slice(0, 16)}`;
    const owner = JSON.stringify({ hostPid: deps.hostPid, hostStartedAt: deps.hostStartedAt ?? null });
    const passed: string[] = [];
    let guard = `${base}-0`;
    while (!create(guard, owner)) {
      const other = read(guard);
      if (other !== undefined && holderAlive(guard, other)) return false;
      passed.push(guard);
      guard = `${base}-${passed.length}`;
    }
    try {
      const current = read(file);
      // Replaced by someone who finished first: that record is not the one judged.
      if (current !== undefined && current !== judged) return false;
      if (current !== undefined) unlink(file);
      const taken = create(file, text);
      for (const dead of passed) unlink(dead);
      return taken;
    } finally {
      unlink(guard);
    }
  };

  const take = (sessionId: string): string | undefined => {
    const file = fileOf(sessionId);
    const token = randomUUID();
    const text = JSON.stringify({ sessionId, hostPid: deps.hostPid, hostStartedAt: deps.hostStartedAt ?? null, token });
    fs.mkdirSync(deps.lockDir, { recursive: true });
    if (create(file, text)) return token;
    const current = read(file);
    if (current === undefined) return create(file, text) ? token : undefined;
    if (holderAlive(file, current)) return undefined;
    return replaceStale(file, current, text) ? token : undefined;
  };

  const release = (sessionId: string, h: Held): void => {
    held.delete(sessionId);
    const file = fileOf(sessionId);
    try {
      if (ownedByUs(file, h.token)) unlink(file);
    } catch (e) {
      logOnce(`could not remove the lock of chat ${sessionId}`, e);
    }
  };

  return {
    hold(sessionId, reason): boolean {
      try {
        const mine = held.get(sessionId);
        if (mine !== undefined) {
          if (ownedByUs(fileOf(sessionId), mine.token)) {
            mine.reasons.add(reason);
            return true;
          }
          // The file was removed or replaced under us: take the chat afresh, keeping our reasons.
          const token = take(sessionId);
          if (token === undefined) return false;
          held.set(sessionId, { token, reasons: mine.reasons.add(reason) });
          return true;
        }
        const token = take(sessionId);
        if (token === undefined) return false;
        held.set(sessionId, { token, reasons: new Set([reason]) });
        return true;
      } catch (e) {
        logOnce(`could not lock chat ${sessionId}; it is read-only here`, e);
        return false;
      }
    },
    drop(sessionId, reason): void {
      const h = held.get(sessionId);
      if (h === undefined || !h.reasons.delete(reason) || h.reasons.size > 0) return;
      release(sessionId, h);
    },
    heldElsewhere(sessionId): boolean {
      try {
        const file = fileOf(sessionId);
        const text = read(file);
        if (text === undefined) return false;
        const mine = held.get(sessionId);
        if (mine !== undefined && parseRecord(text)?.token === mine.token) return false;
        return holderAlive(file, text);
      } catch (e) {
        logOnce(`could not read the lock of chat ${sessionId}`, e);
        return true;
      }
    },
    dropAll(): void {
      for (const [sessionId, h] of [...held]) release(sessionId, h);
    },
  };
}
