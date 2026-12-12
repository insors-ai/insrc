/** Native queue identity, shared by activation and physical-storage registration. */
import { createHash } from 'node:crypto';
import { join } from 'node:path';

export function repoKeyOf(folder: string, deps: { readonly gitTopLevel: (cwd: string) => string | undefined; readonly realpath: (p: string) => string }): string {
  let base = folder;
  try { const top = deps.gitTopLevel(folder); if (top !== undefined && top.trim() !== '') base = top.trim(); } catch { /* outside git */ }
  let real = base;
  try { real = deps.realpath(base); } catch { /* retain native spelling when unavailable */ }
  return createHash('sha256').update(real).digest('hex').slice(0, 16);
}
export const queuePathOf = (insrcHome: string, repoKey: string): string => join(insrcHome, 'chat-queue', `${repoKey}.sqlite`);
