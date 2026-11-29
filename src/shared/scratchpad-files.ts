/** Saved scratchpad reads shared by the native store and private daemon index.
 * No writes, enrollment, draft access or caller-controlled production root. */
import { constants, type BigIntStats } from 'node:fs';
import { lstat, open, readdir } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import { relative, resolve, sep } from 'node:path';
import { HOME_SCRATCHPAD_SCOPE, isScratchpadId, type ScratchpadRef } from './scratchpad-identity.js';
import { SCRATCHPAD_LIST_CAPABILITIES, type ScratchpadListIssue } from './scratchpad-list.js';

export class ScratchStoreError extends Error {
  constructor(message: string) { super(message); this.name = 'ScratchStoreError'; }
}
export class ScratchRefused extends Error {
  constructor(message: string, readonly reason: ScratchpadListIssue = 'unsafe') { super(message); this.name = 'ScratchRefused'; }
}
export class ScratchNotFound extends Error {
  constructor(message: string) { super(message); this.name = 'ScratchNotFound'; }
}
export interface ScratchFileIdentity {
  readonly dev: string;
  readonly ino: string;
  readonly mtimeNs: string;
  readonly ctimeNs: string;
}
export interface ScratchReadStat {
  readonly isFile: boolean;
  readonly isSymbolicLink?: boolean | undefined;
  readonly isDirectory?: boolean | undefined;
  readonly size: number;
  readonly mtimeMs: number;
  readonly ino: number;
  /** Production uses exact bigint-derived identities; optional for legacy injected fakes. */
  readonly identity?: ScratchFileIdentity | undefined;
}
export interface ScratchReadHandle {
  read(maxBytes?: number): Promise<{ bytes: Uint8Array; bytesRead: number }>;
  stat(): Promise<ScratchReadStat>;
  close(): Promise<void>;
}
export interface ScratchReadFs {
  readdir(path: string): Promise<string[]>;
  lstat(path: string): Promise<ScratchReadStat>;
  /** Must use no-follow and nonblocking open, then read/stat that same descriptor. */
  open(path: string): Promise<ScratchReadHandle>;
}
const fromStat = (s: BigIntStats): ScratchReadStat => ({
  isFile: s.isFile(), isDirectory: s.isDirectory(), isSymbolicLink: s.isSymbolicLink(),
  size: Number(s.size), mtimeMs: Number(s.mtimeNs) / 1e6, ino: Number(s.ino),
  identity: { dev: String(s.dev), ino: String(s.ino), mtimeNs: String(s.mtimeNs), ctimeNs: String(s.ctimeNs) },
});
export const nodeScratchReadFs: ScratchReadFs = {
  readdir: path => readdir(path),
  lstat: async path => fromStat(await lstat(path, { bigint: true })),
  open: async path => {
    // NONBLOCK prevents a swapped FIFO from hanging before fstat can refuse it.
    const handle = await open(path, constants.O_RDONLY | constants.O_NOFOLLOW | constants.O_NONBLOCK);
    return {
      read: async (maxBytes = 65_536) => {
        if (!Number.isSafeInteger(maxBytes) || maxBytes < 1) throw new RangeError('Invalid scratch read bound');
        const buffer = Buffer.alloc(Math.min(65_536, maxBytes));
        const { bytesRead } = await handle.read(buffer, 0, buffer.length, null);
        return { bytes: buffer.subarray(0, bytesRead), bytesRead };
      },
      stat: async () => fromStat(await handle.stat({ bigint: true })),
      close: () => handle.close(),
    };
  },
};
const code = (error: unknown): string | undefined => typeof error === 'object' && error !== null && 'code' in error ? String(error.code) : undefined;
const failure = (error: unknown): Error => {
  if (error instanceof ScratchRefused || error instanceof ScratchNotFound || error instanceof ScratchStoreError) return error;
  if (code(error) === 'ENOENT') return new ScratchNotFound('Scratchpad source does not exist');
  if (['ELOOP', 'EISDIR', 'ENOTDIR'].includes(code(error) ?? '')) return new ScratchRefused('Scratchpad source is not a regular file or directory');
  return new ScratchStoreError('Scratchpad saved source is unavailable (' + (code(error) ?? 'I/O') + ')');
};
const sameFile = (a: ScratchReadStat, b: ScratchReadStat, content: boolean): boolean => {
  if (a.isFile !== b.isFile || a.ino !== b.ino) return false;
  if (a.identity || b.identity) {
    if (!a.identity || !b.identity || a.identity.dev !== b.identity.dev || a.identity.ino !== b.identity.ino) return false;
    if (content && (a.identity.mtimeNs !== b.identity.mtimeNs || a.identity.ctimeNs !== b.identity.ctimeNs)) return false;
  }
  return !content || a.size === b.size && a.mtimeMs === b.mtimeMs;
};
export interface ScratchSavedSource {
  readonly ref: ScratchpadRef;
  readonly filePath: string;
  readonly stat: ScratchReadStat;
  readonly bytes: Uint8Array;
  readonly content: string;
  readonly sourceDigest: string;
}

/** root is an internal injected boundary (tests or daemon-owned home path), never IPC input. */
export function createScratchSourceReader(deps: { root: string; fs?: ScratchReadFs | undefined }) {
  const root = resolve(deps.root), fs = deps.fs ?? nodeScratchReadFs;
  const filePath = (id: string): string => {
    if (!isScratchpadId(id)) throw new ScratchRefused('Invalid scratchpad basename');
    const path = resolve(root, id), rel = relative(root, path);
    if (!rel || rel === '..' || rel.startsWith('..' + sep) || resolve(rel) === rel) throw new ScratchRefused('Scratchpad source is outside its root');
    return path;
  };
  const directory = async (): Promise<ScratchReadStat> => {
    const stat = await fs.lstat(root);
    if (stat.isSymbolicLink || stat.isFile || stat.isDirectory === false) throw new ScratchRefused('Scratchpad root is not a directory');
    return stat;
  };
  const regular = (stat: ScratchReadStat): void => {
    if (!stat.isFile || stat.isSymbolicLink) throw new ScratchRefused('Scratchpad source is not a regular file');
    if (!Number.isSafeInteger(stat.size) || stat.size < 0) throw new ScratchRefused('Invalid scratchpad source size');
  };
  const unchanged = (before: ScratchReadStat, after: ScratchReadStat, content: boolean): void => {
    if (after.isSymbolicLink || !sameFile(before, after, content)) throw new ScratchRefused('Scratchpad source changed during reading', 'changed-during-read');
  };
  async function inventory(): Promise<readonly { id: string; stat: ScratchReadStat }[]> {
    try {
      const before = await directory();
      const rows: { id: string; stat: ScratchReadStat }[] = [];
      for (const id of await fs.readdir(root)) {
        if (!isScratchpadId(id)) continue;
        try { rows.push({ id, stat: await fs.lstat(filePath(id)) }); }
        catch (error) { if (code(error) !== 'ENOENT') throw error; }
      }
      unchanged(before, await directory(), false);
      return rows;
    } catch (error) {
      if (code(error) === 'ENOENT') {
        // Only an actually absent root is empty, not a failed scan of an existing one.
        try { await fs.lstat(root); } catch (check) { if (code(check) === 'ENOENT') return []; throw failure(check); }
      }
      throw failure(error);
    }
  }
  async function read(id: string): Promise<ScratchSavedSource> {
    const path = filePath(id);
    let handle: ScratchReadHandle | undefined;
    try {
      const rootBefore = await directory(), named = await fs.lstat(path); regular(named);
      handle = await fs.open(path);
      const before = await handle.stat(); regular(before); unchanged(named, before, true);
      const bound = SCRATCHPAD_LIST_CAPABILITIES.maxNoteBytes;
      if (before.size > bound) throw new ScratchRefused('Scratchpad exceeds the supported saved-note size', 'oversized');
      const chunks: Uint8Array[] = []; let length = 0;
      for (;;) {
        const remaining = bound + 1 - length, chunk = await handle.read(remaining);
        if (!Number.isSafeInteger(chunk.bytesRead) || chunk.bytesRead < 0 || chunk.bytesRead > chunk.bytes.byteLength || chunk.bytesRead > remaining) throw new ScratchStoreError('Invalid bounded scratchpad read');
        if (chunk.bytesRead === 0) break;
        chunks.push(chunk.bytes.slice(0, chunk.bytesRead)); length += chunk.bytesRead;
        if (length > bound) throw new ScratchRefused('Scratchpad exceeds the supported saved-note size', 'oversized');
      }
      unchanged(before, await handle.stat(), true);
      const after = await fs.lstat(path); regular(after); unchanged(before, after, true);
      unchanged(rootBefore, await directory(), false);
      if (length !== before.size) throw new ScratchRefused('Scratchpad size changed during reading', 'changed-during-read');
      const bytes = Buffer.concat(chunks, length);
      let content: string;
      // Preserve a UTF-8 BOM as content; title extraction may account for it later.
      try { content = new TextDecoder('utf-8', { fatal: true, ignoreBOM: true }).decode(bytes); }
      catch { throw new ScratchRefused('Scratchpad saved text is not valid UTF-8', 'invalid-utf8'); }
      return { ref: { repo: HOME_SCRATCHPAD_SCOPE, stableId: id }, filePath: path, stat: before, bytes, content, sourceDigest: createHash('sha256').update(bytes).digest('hex') };
    } catch (error) { throw failure(error); }
    finally { if (handle) { try { await handle.close(); } catch { /* preserve read refusal; closing is best effort */ } } }
  }
  return { inventory, read };
}
