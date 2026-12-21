/** Retained native Q&A fixtures live outside active workspace/config watchers.
 * Never substitute memory-backed /tmp or delete old evidence to obtain space. */
import { mkdirSync, mkdtempSync, realpathSync, statfsSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { homedir } from 'node:os';
import { createHash } from 'node:crypto';
const checkout=fileURLToPath(new URL('../../../../',import.meta.url));
export const qaNativeParent=join(homedir(),'.cache','insrc-qa-native',createHash('sha256').update(checkout).digest('hex').slice(0,16));
export function qaNativeTemp(prefix:string):string {
  mkdirSync(qaNativeParent,{recursive:true,mode:0o700});
  const type=statfsSync(qaNativeParent).type;
  if(type===0x01021994||type===0x858458f6)throw Error('Native qualification requires disk-backed fixture storage');
  return mkdtempSync(join(realpathSync(qaNativeParent),prefix));
}
