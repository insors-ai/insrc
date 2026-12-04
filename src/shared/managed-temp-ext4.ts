import { execFile } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { promisify } from 'node:util';

const execute = promisify(execFile);
const binary = fileURLToPath(new URL('../../out/bin/insrc-managed-temp-removal', import.meta.url));
export const managedExt4Uuid = /^(?!0{32}$)[a-f0-9]{32}$/;

/** Reopen and verify an independent, private ext4 root using the kernel's on-volume UUID. */
export async function readManagedExt4Root(root: string, state: string, requireBatch = false) {
  if (process.platform !== 'linux') throw new Error('Dedicated managed temp ext4 scopes require Linux');
  try {
    const { stdout } = await execute(binary, [requireBatch ? 'probe-ext4-batch' : 'probe-ext4', root, state],
      { env: {}, maxBuffer: 1024, timeout: 1000 });
    const match = /^([a-f0-9]{32}) ([0-9]+) ([1-9][0-9]*) ([1-9][0-9]*)\n$/.exec(stdout);
    if (!match || !match[1] || !managedExt4Uuid.test(match[1]) || !match[2] || !match[3] || !match[4]) {
      throw new Error('Invalid ext4 probe response');
    }
    return { uuid: match[1], device: match[2], inode: match[3], mount: match[4] };
  } catch (cause) {
    throw new Error('Managed temp scope is missing or is not an independent private ext4 mount', { cause });
  }
}
