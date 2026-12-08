/** Native Q&A qualification uses checkout storage, not potentially memory-backed /tmp. */
import { mkdirSync, mkdtempSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
export const qaNativeParent=fileURLToPath(new URL('../../../../.insrc/tmp/qa-native/',import.meta.url));
export function qaNativeTemp(prefix:string):string { mkdirSync(qaNativeParent,{recursive:true,mode:0o700});return mkdtempSync(join(qaNativeParent,prefix)); }
