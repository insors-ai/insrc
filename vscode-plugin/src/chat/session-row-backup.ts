/**
 * Existing replay sidecar format, shared by ordinary and Q&A file recovery: the SHA-256 of the head
 * text, a newline, then a copy of the rows file. Only the first line is ever read as text; the rows
 * that follow are read in chunks from `BACKUP_ROWS_FROM`.
 */
import { createHash } from 'node:crypto';

export const headDigest = (text: string): string => createHash('sha256').update(text).digest('hex');

/** The byte the copied rows start at: 64 hex characters and a newline. */
export const BACKUP_ROWS_FROM = 65;

interface ByteReader {
  readBytes(path: string, offset: number, length: number): Uint8Array | undefined;
}

/** The head hash a backup file begins with; undefined when there is no file or it does not begin with one. */
export function backupHeadHash(fs: ByteReader, path: string): string | undefined {
  const bytes = fs.readBytes(path, 0, BACKUP_ROWS_FROM);
  if (bytes === undefined || bytes.length < BACKUP_ROWS_FROM) return undefined;
  const text = Buffer.from(bytes).toString('latin1');
  return text[64] === '\n' && /^[a-f0-9]{64}$/.test(text.slice(0, 64)) ? text.slice(0, 64) : undefined;
}

/** True when the backup file belongs to this head text: its rows are what that head committed. */
export function backupMatchesHead(fs: ByteReader, path: string, head: string | undefined): boolean {
  return head !== undefined && backupHeadHash(fs, path) === headDigest(head);
}

/** The SHA-256 of a whole file, read in chunks; undefined when it does not exist. */
export function fileDigest(fs: ByteReader, path: string): string | undefined {
  const hash = createHash('sha256');
  for (let offset = 0; ; ) {
    const bytes = fs.readBytes(path, offset, 1 << 20);
    if (bytes === undefined) return undefined;
    if (bytes.length === 0) return hash.digest('hex');
    hash.update(bytes);
    offset += bytes.length;
  }
}
