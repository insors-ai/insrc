/** Durable head replacement. Callers retain the session lock until this actually settles. */
import { dirname } from 'node:path';
import type { SessionFilesFs } from './session-file-store.js';

export class QaStorageRefused extends Error {
  constructor(readonly reason: 'unsupported' | 'storage' | 'not-owner') { super('Q&A storage operation refused.'); }
}
export class QaPublicationUncertain extends Error {
  constructor() { super('Q&A publication is unconfirmed.'); }
}
type DurableFs = SessionFilesFs & Required<Pick<SessionFilesFs, 'writeExclusive' | 'syncFile' | 'syncDirectory'>>;
export function hasQaDurability(fs: SessionFilesFs): fs is DurableFs {
  return typeof fs.writeExclusive === 'function' && typeof fs.syncFile === 'function' && typeof fs.syncDirectory === 'function';
}

/** Resynchronize the exact current head, including its directory ancestry. Never rewrites it. */
export function syncQaHead(fs: SessionFilesFs, path: string, expected: string): void {
  if (!hasQaDurability(fs)) throw new QaStorageRefused('unsupported');
  try {
    if (fs.readText(path) !== expected) throw new Error('changed');
    fs.syncFile(path);
    for (let dir = dirname(path);;) {
      fs.syncDirectory(dir);
      const parent = dirname(dir);
      if (parent === dir) break;
      dir = parent;
    }
    if (fs.readText(path) !== expected) throw new Error('changed');
  } catch { throw new QaPublicationUncertain(); }
}

/** The PID temp shape is part of the existing Git-exclusion contract. Exclusivity plus the
 * session lock makes it unique; an old orphan causes refusal, never overwrite/removal. */
export function publishQaHead(fs: SessionFilesFs, path: string, before: string, after: string,
  options: { readonly rows?: readonly string[]; readonly owns?: () => boolean } = {}): void {
  if (!hasQaDurability(fs)) throw new QaStorageRefused('unsupported');
  const tmp = `${path}.${process.pid}.tmp`;
  let ownedTemp = false, publicationAttempted = false;
  try {
    if (fs.readText(path) !== before) throw new QaStorageRefused('storage');
    for (const rowPath of options.rows ?? []) fs.syncFile(rowPath);
    fs.writeExclusive(tmp, after); ownedTemp = true;
    fs.syncFile(tmp);
    if (fs.readText(path) !== before) throw new QaPublicationUncertain();
    if (options.owns && !options.owns()) throw new QaStorageRefused('not-owner');
    publicationAttempted = true; // a throwing rename may already have replaced the head
    fs.rename(tmp, path); ownedTemp = false;
    syncQaHead(fs, path, after);
  } catch (error) {
    if (ownedTemp) { try { fs.remove(tmp); } catch { /* never roll back the canonical head */ } }
    if (publicationAttempted || error instanceof QaPublicationUncertain) throw new QaPublicationUncertain();
    // A typed refusal means that a logical canonical mutation is proven absent.
    try { if (fs.readText(path) !== before) throw new QaPublicationUncertain(); }
    catch { throw new QaPublicationUncertain(); }
    throw error instanceof QaStorageRefused ? error : new QaStorageRefused('storage');
  }
}
