/** Existing replay sidecar format, shared by ordinary and Q&A file recovery. */
import { createHash } from 'node:crypto';
export const headDigest = (text: string): string => createHash('sha256').update(text).digest('hex');
export function readRowsBackup(text: string): { headHash: string; rows: string } | undefined {
  const end=text.indexOf('\n');
  return end===64&&/^[a-f0-9]{64}$/.test(text.slice(0,end))?{headHash:text.slice(0,end),rows:text.slice(end+1)}:undefined;
}
export function backupRows(backup: string | undefined, head: string | undefined): string | undefined {
  if(head===undefined||backup===undefined)return undefined;
  const parsed=readRowsBackup(backup);return parsed?.headHash===headDigest(head)?parsed.rows:undefined;
}
