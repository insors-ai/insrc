import { mkdtemp, realpath } from 'node:fs/promises';
import { homedir, tmpdir } from 'node:os';
import { join } from 'node:path';
import { assertLocalControlRoot } from '../../../src/installer/location.js';
import { qualificationDeliverySocket } from '../../../src/installer/qualification-delivery.js';

export async function createPrivateQualificationScratch(prefix: string): Promise<string> {
  if (process.platform !== 'linux') {
    return mkdtemp(join(await realpath('/tmp'), prefix));
  }

  // Some Linux guests mount /tmp as tmpfs. The broker's control files need a
  // supported filesystem, and its Unix socket also needs a short path.
  const failures: unknown[] = [];
  for (const candidate of new Set([tmpdir(), '/var/tmp', homedir(), process.cwd()])) {
    try {
      const parent = await realpath(candidate);
      assertLocalControlRoot(parent);
      if (Buffer.byteLength(join(parent, `${prefix}XXXXXX`, qualificationDeliverySocket)) > 107) {
        throw new Error('Qualification socket path exceeds the Linux length limit');
      }
      return await mkdtemp(join(parent, prefix));
    } catch (error) {
      failures.push(error);
    }
  }
  throw new AggregateError(failures, 'Cannot create installer qualification scratch. Set TMPDIR to a short, writable path on a supported local filesystem.');
}
