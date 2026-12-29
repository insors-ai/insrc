import { fileURLToPath } from 'node:url';
import { dirname } from 'node:path';
import { InstallerError } from './contracts.js';
import { readInstalledLaunch } from './managed-launch.js';
import { runLifetime } from './lifetime-wrapper.js';
import { qualificationDeliveryFor } from './qualification-delivery.js';
import { holdInstalledDevVersion } from './dev-version-actors.js';

try {
  const entry = fileURLToPath(import.meta.url);
  await holdInstalledDevVersion(dirname(dirname(dirname(entry))));
  const launch = await readInstalledLaunch(entry, 'wrapper');
  const { location, target } = launch;
  const delivery = qualificationDeliveryFor(location.home, target, location.installationId);
  const qualified = await delivery?.admitTiming('lifetime-wrapper');
  process.channel?.unref();
  await runLifetime(launch, event => {
    if (!process.connected || !process.send) return;
    try { process.send(event, () => {}); } catch { /* The manager can exit independently. */ }
  }, qualified && delivery ? { qualificationTiming: delivery } : undefined);
} catch (error) {
  const code = error instanceof InstallerError ? error.code : 'lifetime-uncertain';
  process.stderr.write(code + '\n');
  if (process.connected) {
    try { process.send?.({ kind: 'uncertain', code }, () => {}); } catch { /* Original channel unavailable. */ }
  }
  process.exitCode = 1;
}
