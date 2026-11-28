/*---------------------------------------------------------------------------------------------
 *  Copyright (c) Procix Software India. All rights reserved.
 *  Licensed under the MIT License. See License.txt in the project root for license information.
 *--------------------------------------------------------------------------------------------*/

/**
 * Shared real-TOML Vibe config.toml access (LLD sc4) — parse for understanding
 * via smol-toml (an already-declared dependency), replacing every hand-written
 * line-based TOML reader this codebase has grown for Vibe's config file. Used
 * by BOTH the daemon (registration, cleanup) and the VS Code plugin (its own
 * config writer), so this module is bundled into both codebases' builds.
 *
 * s4/t2: the read-only half — declaresServer/entries. The write half
 * (upsertServer/removeServer) and the PID-liveness lock are later Tasks in
 * this Story.
 */
import { parse as parseToml } from 'smol-toml';
import { randomUUID } from 'node:crypto';
import { readFileSync, unlinkSync } from 'node:fs';
import { publishCreateOnly } from '../workflow/team/create-only.js';

/** One `[[mcp_servers]]` entry's fields this codebase actually manages. */
export interface VibeConfigEntry {
  readonly name: string;
  readonly command?: string | undefined;
  readonly args?: readonly string[] | undefined;
}

/** The result of an upsertServer/removeServer edit (a later Task in this
 *  Story). 'unchanged' (upsert found the entry already matches), 'absent'
 *  (remove found no matching entry), 'written' (a verified, atomically
 *  committed real change), or 'refused' with a reason (the config cannot be
 *  changed safely). Exported now so the type is stable before its own logic
 *  lands. */
export type VibeConfigEditOutcome =
  | { readonly kind: 'unchanged' }
  | { readonly kind: 'absent' }
  | { readonly kind: 'written'; readonly bytePreserved: true }
  | { readonly kind: 'refused'; readonly reason: string };

/** The narrow filesystem seam VibeConfigAccess and acquireVibeConfigLock need,
 *  synchronous to match every existing Vibe-config reader/writer in this
 *  codebase (mcp-register.ts's readFileSync-based seams, the plugin's
 *  HostFileSystem). Widened by t4 as the surgical-write path needs it. */
export interface VibeConfigFs {
  /** File content, or undefined when the file does not exist. */
  read(path: string): string | undefined;
  /** Writes `content` to `path` ONLY if it does not already exist (creating
   *  the parent directory first); 'created' on success, 'exists' when
   *  another writer got there first — never throws for that one reason. */
  createExclusive(path: string, content: string): 'created' | 'exists';
  /** Removes `path`; a safe no-op if it is already gone. */
  remove(path: string): void;
}

/** The production VibeConfigFs over real node:fs — the one implementation
 *  every consumer in this codebase (daemon, plugin) can share, synchronous
 *  throughout like every existing Vibe-config reader/writer. createExclusive
 *  reuses the existing hard-link-based publishCreateOnly primitive (Story
 *  team/create-only.ts), already proven for this exact create-only need. */
export const nodeVibeConfigFs: VibeConfigFs = {
  read(path: string): string | undefined {
    try { return readFileSync(path, 'utf8'); }
    catch { return undefined; }
  },
  createExclusive(path: string, content: string): 'created' | 'exists' {
    return publishCreateOnly(path, content);
  },
  remove(path: string): void {
    try { unlinkSync(path); } catch { /* already gone */ }
  },
};

/** Read-only access to a parsed Vibe config.toml's `[[mcp_servers]]` entries. */
export interface VibeConfigReader {
  readonly declaresServer: (name: string) => boolean;
  readonly entries: readonly VibeConfigEntry[];
}

/** Extract the file's top-level `mcp_servers` array-of-tables as
 *  `VibeConfigEntry[]`. A real parse (smol-toml), so quoted table/key names,
 *  inline tables, multiline strings and comments are all handled correctly —
 *  never a line heuristic. Malformed TOML or a shape without `mcp_servers`
 *  reads as no entries, never a fabricated guess. */
function parseEntries(text: string): readonly VibeConfigEntry[] {
  let doc: unknown;
  try { doc = parseToml(text); } catch { return []; }
  if (typeof doc !== 'object' || doc === null) return [];
  const servers = (doc as Record<string, unknown>)['mcp_servers'];
  if (!Array.isArray(servers)) return [];
  const entries: VibeConfigEntry[] = [];
  for (const raw of servers) {
    if (typeof raw !== 'object' || raw === null) continue;
    const r = raw as Record<string, unknown>;
    if (typeof r['name'] !== 'string') continue;
    const command = typeof r['command'] === 'string' ? r['command'] : undefined;
    const args = Array.isArray(r['args']) && r['args'].every((a) => typeof a === 'string') ? r['args'] as readonly string[] : undefined;
    entries.push({ name: r['name'], ...(command !== undefined ? { command } : {}), ...(args !== undefined ? { args } : {}) });
  }
  return entries;
}

/** Read-only VibeConfigAccess over the file at `path`: declaresServer/entries,
 *  real-parsed via smol-toml on every access (the file is never held open, so
 *  a fresh read always reflects whatever is currently on disk). A missing or
 *  malformed file reads as empty — never thrown, never fabricated. */
export function createVibeConfigAccess(path: string, fs: VibeConfigFs): VibeConfigReader {
  const readEntries = (): readonly VibeConfigEntry[] => {
    const text = fs.read(path);
    return text === undefined ? [] : parseEntries(text);
  };
  return {
    declaresServer: (name: string): boolean => readEntries().some((e) => e.name === name),
    get entries(): readonly VibeConfigEntry[] { return readEntries(); },
  };
}

/** A held lock; release() is idempotent and safe to call more than once. */
export interface VibeConfigLockHandle {
  release(): void;
}

interface VibeConfigLockContent {
  readonly pid: number;
  readonly token: string;
  readonly acquiredAt: number;
}

function parseLockContent(raw: string | undefined): VibeConfigLockContent | undefined {
  if (raw === undefined) return undefined;
  try {
    const value = JSON.parse(raw) as Partial<VibeConfigLockContent>;
    if (typeof value.pid !== 'number' || typeof value.token !== 'string' || typeof value.acquiredAt !== 'number') return undefined;
    return { pid: value.pid, token: value.token, acquiredAt: value.acquiredAt };
  } catch { return undefined; }
}

/** Whether `pid` is still running. `process.kill(pid, 0)` signals nothing and
 *  only observes existence; ESRCH means confirmed dead, any other outcome
 *  (including a permission error) is conservatively treated as alive, the
 *  same ESRCH-liveness convention this codebase already uses (approval-
 *  owner.ts, installation-mutation-gate.ts). */
function isProcessAlive(pid: number): boolean {
  try { process.kill(pid, 0); return true; }
  catch (err) { return (err as NodeJS.ErrnoException).code !== 'ESRCH'; }
}

/** Acquire the PID-liveness lock at `path`: a `{pid, token, acquiredAt}` lock
 *  file written exclusively (parent directory created first, by
 *  VibeConfigFs.createExclusive). On contention, reclaim is attempted ONLY
 *  when the recorded holder's pid is confirmed dead (ESRCH) — age plays no
 *  part in that decision, so a merely paused-but-alive holder is never
 *  reclaimed regardless of how old its lock looks.
 *
 *  A plain unlink-then-recreate cannot by itself rule out two reclaimers
 *  both succeeding (one's unconditional unlink could delete the OTHER's
 *  just-created live lock, re-reading first narrows but never closes that
 *  window without an atomic compare-and-delete this codebase does not have).
 *  Instead, every reclaim attempt first takes an exclusive `.takeover` guard
 *  file at `path` — since ITS OWN exclusive create is atomic, only one
 *  reclaimer can ever hold it, so only one reclaimer ever performs the
 *  unlink+recreate below; every other reclaimer fails the guard and refuses
 *  immediately, never touching the main lock at all. The same pattern this
 *  codebase already uses for build-ledger ownership (workflow/approval-
 *  owner.ts's own takeover guard). release() re-reads the lock file and
 *  verifies it still carries this handle's own content before unlinking, so
 *  a holder whose lock has since been reclaimed by a successor never deletes
 *  that successor's lock. */
export function acquireVibeConfigLock(path: string, fs: VibeConfigFs): VibeConfigLockHandle | { readonly refused: true; readonly reason: string } {
  const content = JSON.stringify({ pid: process.pid, token: randomUUID(), acquiredAt: Date.now() });
  const release = (): void => {
    if (fs.read(path) === content) fs.remove(path);
  };
  if (fs.createExclusive(path, content) === 'created') return { release };
  const existingRaw = fs.read(path);
  const existing = parseLockContent(existingRaw);
  if (existing === undefined) return { refused: true, reason: 'the lock file exists but is unreadable or malformed' };
  if (isProcessAlive(existing.pid)) return { refused: true, reason: `the lock is held by pid ${existing.pid}` };
  const guardPath = `${path}.takeover`;
  if (fs.createExclusive(guardPath, randomUUID()) !== 'created') {
    return { refused: true, reason: 'lost the reclaim race to another writer' };
  }
  try {
    // Re-check under the guard's own exclusion: no OTHER reclaimer could have
    // touched the main lock while holding the guard, so a changed content
    // here means the ORIGINAL (still-live, or already-reclaimed-before-this-
    // guard-existed) holder acted -- never touch it.
    if (fs.read(path) !== existingRaw) return { refused: true, reason: 'the lock contents changed during the reclaim check' };
    fs.remove(path);
    if (fs.createExclusive(path, content) === 'created') return { release };
    return { refused: true, reason: 'lost the reclaim race to another writer' };
  } finally {
    fs.remove(guardPath);
  }
}
