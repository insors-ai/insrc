import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, writeFile, readFile, unlink, mkdir } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { startNativeSavedDaemon, startNativeScratchDisplay } from './fixtures/scratch-list-native-services.js';
import { startScratchOwnedProcess } from './fixtures/scratch-owned-process.js';
test('private compiled saved-list daemon and display preserve registry source and observed ownership closure', async () => {
  const root = await mkdtemp(join(tmpdir(), 'scratch-native-services-')); let daemon, display;
  try {
    daemon = await startNativeSavedDaemon(root); display = await startNativeScratchDisplay(root);
    let state = await daemon.state(); assert.equal(state.registry, 0); assert.equal(state.entities, 0); assert.match(state.graphPath, new RegExp(root)); assert.equal(state.threads.length, 3);
    const path = join(daemon.ready.source, 'native-smoke.md'), text = '# Private saved note\n\nComplete body token_smoke\n'; await writeFile(path, text);
    await daemon.control.reconcile({ protocolVersion: 1, requestId: 'native_reconcile' });
    const result = await daemon.control.query({ protocolVersion: 1, requestId: 'native_query', surface: 'panel', limit: 20, search: 'token_smoke' });
    assert.equal(result.status, 'ready'); assert.equal(result.totalMatches, 1); assert.equal(result.entries[0]?.ref.stableId, 'native-smoke.md'); assert.equal(await readFile(path, 'utf8'), text);
    state = await daemon.state(); assert.equal(state.registry, 0); assert.equal(state.entities, 0); assert.equal(state.health.state, 'ok');
  } finally { await display?.close(); await daemon?.close(); }
  assert.equal(JSON.parse(await readFile(join(root, 'daemon-cleanup.json'), 'utf8')).receipt.closed, true);
  assert.equal(JSON.parse(await readFile(join(root, 'display-cleanup.json'), 'utf8')).outcome.disposal.state, 'confirmed');
});
test('native fixture log write failure stops and reclaims its owned child instead of crashing the coordinator', async () => {
  const root = await mkdtemp(join(tmpdir(), 'scratch-native-log-failure-')), log = join(root, 'child.log');
  const owned = await startScratchOwnedProcess(process.execPath, ['-e', "setTimeout(()=>process.stdout.write('probe'),300);setInterval(()=>{},1000)"], { cwd: process.cwd(), timeoutMs: 5000, log });
  await unlink(log); await mkdir(log);
  const result = await owned.result; assert.ok(result.evidenceError); assert.equal(result.timedOut, false); assert.equal(result.disposal.state, 'confirmed');
});
