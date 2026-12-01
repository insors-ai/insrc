import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile, mkdtemp, rm } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { scratchHostWorkerBytes } from './fixtures/scratch-host-worker-bundle.js';
const root = fileURLToPath(new URL('../../../../', import.meta.url));
const evidence = join(root, 'docs/epics/linked-scratchpads-vs-code-E202611162846f076/S004/qualification/t5');
const digest = (bytes: Uint8Array | string) => createHash('sha256').update(bytes).digest('hex');
test('dated creation native evidence binds current source and raw worker bytes to separate native history', async () => {
  const report = JSON.parse(await readFile(join(evidence, 'native-final.json'), 'utf8')).result;
  const manifest = JSON.parse(await readFile(join(evidence, 'native-source-manifest.json'), 'utf8'));
  assert.equal(report.passed, true); assert.equal(report.exitCode, 0); assert.equal(report.timedOut, false);
  for (const key of ['trustedBottomClick', 'keyboardCreation', 'lockedCreation', 'trustedTyping', 'independentSourceProof', 'exactCreationUndoRedo', 'separateTypingHistory', 'noImplicitSave']) assert.equal(report[key], true, key);
  assert.equal(report.disposal?.state, 'confirmed'); assert.equal(report.evidenceError, undefined);
  assert.equal(report.original, '# Native creation\n\n_legacy 🧪_\n');
  assert.ok(report.created.startsWith('# Native creation\n\n## '));
  assert.ok(report.created.includes('<br />') && report.created.endsWith('\n\n_legacy 🧪_\n'));
  assert.ok(report.edited.includes('New body') && report.edited.includes(report.stamp));
  assert.ok(report.proofLifecycle.filter((event: {phase: string; allowed?: boolean}) => event.phase === 'confirm' && event.allowed).length >= 4);
  assert.ok(report.commandTrace.some((line: string) => line.includes("Command 'undo' was handled by 'custom-editor'")));
  for (const [file, hash] of Object.entries(manifest.sources)) assert.equal(digest(await readFile(resolve(root, file))), hash, `Native qualification stale: ${file}`);
  const dir = await mkdtemp(join(tmpdir(), 'insrc-dated-native-audit-'));
  try {
    const { bundleScratchEditor } = await import('../../../esbuild.mjs');
    await bundleScratchEditor(dir);
    for (const name of ['editor.js', 'editor.css', 'validator.js', 'find-worker.js']) assert.equal(digest(await readFile(join(dir, name))), report.runtimeAssets[`scratch-editor/${name}`], name);
    // Validate the exact qualified worker bytes. A different namespace or
    // build needs fresh native proof; no semantic-equivalence assumption.
    assert.equal(digest(await scratchHostWorkerBytes()), report.runtimeAssets['scratch-validation-host-worker.js']);
  } finally { await rm(dir, { recursive: true, force: true }); }
});
