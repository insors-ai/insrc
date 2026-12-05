/** Transport adapter installed only on the owned terminal actor's PATH. */
import { createWriteStream } from 'node:fs';
import { realpath } from 'node:fs/promises';
import { dirname, isAbsolute, relative, resolve, sep } from 'node:path';
import { Transform } from 'node:stream';
import { pipeline } from 'node:stream/promises';
import { qualificationDeliveryFor, qualificationDeliveryHint } from '../out/installer/qualification-delivery.js';
import { BUNDLE_LIMITS, httpsUrl } from '../out/installer/release-descriptor.js';
import { operationTimeBudgets } from '../src/installer/operation-time-budgets.mjs';

try {
  const { scope } = JSON.parse(process.env[qualificationDeliveryHint] ?? 'null');
  const client = qualificationDeliveryFor(scope.home, scope.target, scope.installationId);
  if (!client) throw new Error('Missing private qualification delivery');
  const args = process.argv.slice(2);
  // The shipped bootstrap's fetch() always has URL -o DEST after its bound.
  const [url, outputFlag, output] = args.slice(-3);
  const ceiling = Number(args[args.indexOf('--max-filesize') + 1]);
  if (outputFlag !== '-o' || !output || !isAbsolute(output) || output !== resolve(output)
    || !Number.isSafeInteger(ceiling) || ceiling < 1 || ceiling > BUNDLE_LIMITS.compressed) throw new Error('Invalid private artifact request');
  const parent = await realpath(dirname(output));
  if (parent !== dirname(output) || ![scope.home, scope.scratch].some(root => {
    const suffix = relative(root, parent);
    return suffix !== '..' && !suffix.startsWith('..' + sep) && !isAbsolute(suffix);
  })) throw new Error('Private artifact destination is outside the owned actor scope');
  const signal = AbortSignal.timeout(operationTimeBudgets().runtime.acquisitionMs);
  const response = await client.transport(httpsUrl(url), signal);
  try {
    if (response.status !== 200) throw new Error('Private actor is not admitted for this artifact');
    let bytes = 0;
    const count = new Transform({ transform(chunk, _encoding, callback) {
      bytes += chunk.length;
      callback(bytes > ceiling ? new Error('Private artifact exceeds the requested bound') : null, chunk);
    } });
    await pipeline(response.body, count, createWriteStream(output, { flags: 'wx', mode: 0o600 }), { signal });
  } finally { response.body.destroy(); await response.closed; }
} catch (error) {
  process.stderr.write('Private installer transport: ' + error.message + '\n');
  process.exitCode = 1;
}
