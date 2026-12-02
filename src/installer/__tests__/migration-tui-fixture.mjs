import assert from 'node:assert/strict';
import { writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { ControllerStore } from '../installer/controller-store.js';
import { resolveInstallationLocation } from '../installer/location.js';
import { controlBinding } from '../installer/native.js';

const home = process.env.INSRC_HOME;
const location = resolveInstallationLocation(process.env.INSRC_INSTALLATION_ID, {
  home, ...(process.platform === 'win32' ? { userSid: controlBinding().userSid() } : {}),
});
const store = ControllerStore.acquire(location);
try {
  const state = store.inspect();
  assert.equal(state.kind, 'present');
  assert.equal(state.snapshot.operation, undefined);
  assert.equal(state.snapshot.lastResult.phase, 'ready');
  writeFileSync(join(home, 'tui-started'), JSON.stringify({
    release: state.snapshot.installation.activeReleaseId, node: process.execPath,
  }));
} finally {
  store.close();
}
