/** Real private daemon/display owners for S002 native qualification. */
import assert from 'node:assert/strict';
import { mkdir, writeFile, readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createConnection } from 'node:net';
import { openIpcLane } from '../../../../../src/shared/ipc-client.js';
import { createScratchListClient } from '../../../chat/scratch-list-client.js';
import { startScratchOwnedProcess } from './scratch-owned-process.js';
const repository = fileURLToPath(new URL('../../../../../', import.meta.url));
const delay = (ms: number) => new Promise(resolve => setTimeout(resolve, ms));
export async function startNativeSavedDaemon(root: string) {
  const fixtureHome = join(root, 'home'), readyFile = join(root, 'daemon-ready.json'), stopFile = join(root, 'daemon-stop');
  await mkdir(join(fixtureHome, '.insrc', 'scratches'), { recursive: true });
  await writeFile(join(fixtureHome, 'fixture-owner.json'), JSON.stringify({ kind: 'scratchpad-native-qualification' }));
  const owned = await startScratchOwnedProcess(process.execPath, [join(repository, 'src/scratchpads/__tests__/fixtures/saved-list-daemon.mjs'), fixtureHome, readyFile, stopFile], {
    cwd: repository, env: { ...process.env, HOME: fixtureHome, INSRC_LOG_LEVEL: 'error', INSRC_LIVE_TESTS: '0' }, timeoutMs: 1200000, log: join(root, 'daemon.log'),
  });
  let ready: { socket: string; source: string; node: string; indexEpoch: string; generation: number; workerEntries: string[] };
  const end = performance.now() + 30000;
  try {
    for (;;) {
      try { ready = JSON.parse(await readFile(readyFile, 'utf8')); break; } catch {}
      assert.equal(owned.child.exitCode, null, 'Private daemon exited during bootstrap'); assert.equal(owned.child.signalCode, null);
      assert.ok(performance.now() < end, 'Private daemon readiness timed out'); await delay(20);
    }
  } catch (error) { await owned.stop(); throw error; }
  assert.equal(ready.source, join(fixtureHome, '.insrc', 'scratches'));
  const control = createScratchListClient({ openLane: options => openIpcLane({ ...options, connect: () => createConnection(ready.socket) }) });
  const stateLane = openIpcLane({ connect: () => createConnection(ready.socket) });
  let closed = false;
  return { root, fixtureHome, ready, control, state: () => stateLane.rpc<{ graphPath: string; registry: number; entities: number; health: { state: string }; threads: { role: string; threadId: number }[] }>('fixture.saved-state'),
    async close() {
      if (closed) return; closed = true; control.dispose(); stateLane.dispose(); await writeFile(stopFile, 'stop');
      let timer: ReturnType<typeof setTimeout> | undefined, outcome;
      try { outcome = await Promise.race([owned.result, new Promise<never>((_accept, reject) => { timer = setTimeout(() => { void owned.stop().then(() => reject(new Error('Private daemon did not close gracefully')), reject); }, 15000); })]); }
      finally { clearTimeout(timer); }
      const receipt = JSON.parse(await readFile(readyFile + '.closed', 'utf8'));
      assert.equal(outcome.exitCode, 0, outcome.stderr); assert.equal(outcome.timedOut, false); assert.equal(outcome.evidenceError, undefined); assert.equal(outcome.disposal.state, 'confirmed'); assert.equal(receipt.closed, true);
      await writeFile(join(root, 'daemon-cleanup.json'), JSON.stringify({ outcome, receipt }, null, 2));
    },
  };
}
export async function startNativeScratchDisplay(root: string) {
  const binary = process.env['INSRC_XVFB_BIN'] ?? '/home/subho/.insrc/native-tools/root/usr/bin/Xvfb';
  let bytes = '', display: string | undefined;
  const owned = await startScratchOwnedProcess(binary, ['-displayfd', '1', '-screen', '0', '1280x900x24', '-nolisten', 'tcp', '-ac'], {
    cwd: repository, env: { ...process.env }, timeoutMs: 1200000, log: join(root, 'display.log'), stdout: chunk => { bytes += chunk.toString(); const match = /^([0-9]+)\n/.exec(bytes); if (match) display = ':' + match[1]; },
  });
  const deadline = performance.now() + 10000;
  try { while (!display) { assert.equal(owned.child.exitCode, null, 'Private display exited'); assert.ok(performance.now() < deadline, 'Private display readiness timed out'); await delay(20); } }
  catch (error) { await owned.stop(); throw error; }
  const displayName = display;
  return { display: displayName, async close() { const outcome = await owned.stop(); assert.equal(outcome.disposal.state, 'confirmed'); assert.equal(outcome.timedOut, false); assert.equal(outcome.evidenceError, undefined); await writeFile(join(root, 'display-cleanup.json'), JSON.stringify({ display: displayName, outcome }, null, 2)); } };
}
