import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile, mkdtemp, rm } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { transform } from 'esbuild';
import { scratchHostWorkerBytes } from './fixtures/scratch-host-worker-bundle.js';
import { DATED_SEAMS_SOURCE } from './fixtures/scratch-dated-seams-source.js';
const root = fileURLToPath(new URL('../../../../', import.meta.url));
const evidence = join(root, 'docs/epics/linked-scratchpads-vs-code-E202611162846f076/S004/qualification/t4');
const digest = (bytes: Uint8Array | string) => createHash('sha256').update(bytes).digest('hex');
test('dated guard native evidence binds current product and driver source to trusted independent history proof', async () => {
  const report = JSON.parse(await readFile(join(evidence, 'native-final.json'), 'utf8')).result;
  const manifest = JSON.parse(await readFile(join(evidence, 'native-source-manifest.json'), 'utf8'));
  assert.equal(report.passed, true); assert.equal(report.exitCode, 0); assert.equal(report.timedOut, false);
  for (const key of ['trustedTyping', 'independentSourceProof', 'exactUndoRedo', 'exactWholeBlockInverse', 'lastEntryDayUndoRedo', 'wholeDocumentUndoRedo']) assert.equal(report[key], true, key);
  assert.equal(report.disposal?.state, 'confirmed'); assert.equal(report.evidenceError, undefined);
  assert.equal(report.commonSource, DATED_SEAMS_SOURCE);
  assert.equal(report.sourceTransitions.source, DATED_SEAMS_SOURCE);
  assert.match(report.sourceTransitions.edited, /Body release\.x/);
  assert.doesNotMatch(report.sourceTransitions.withoutDay, /2026-11-30/);
  assert.match(report.sourceTransitions.withoutDay, /Legacy body\./);
  assert.equal(report.sourceTransitions.empty.trim(), '');
  assert.ok(report.proofLifecycle.filter((event: {phase: string; allowed?: boolean}) => event.phase === 'confirm' && event.allowed).length >= 4);
  assert.ok(report.commandTrace.some((line: string) => line.includes("Command 'undo' was handled by 'custom-editor'")));
  for (const [file, hash] of Object.entries(manifest.sources)) assert.equal(digest(await readFile(resolve(root, file))), hash, `Native qualification stale: ${file}`);
  const dir = await mkdtemp(join(tmpdir(), 'insrc-dated-native-audit-'));
  try {
    const { bundleScratchEditor } = await import('../../../esbuild.mjs');
    await bundleScratchEditor(dir);
    for (const name of ['editor.js', 'editor.css', 'validator.js', 'find-worker.js']) assert.equal(digest(await readFile(join(dir, name))), report.runtimeAssets[`scratch-editor/${name}`], name);
    // Node bundle path comments differ between isolated and canonical roots.
    // Parse/minify whitespace+identifiers in both, with syntax transforms off;
    // retain raw actual-run hash separately in the native report.
    const worker = await transform(Buffer.from(await scratchHostWorkerBytes()).toString('utf8'), { minifyWhitespace: true, minifyIdentifiers: true, minifySyntax: false, legalComments: 'none' });
    assert.equal(digest(worker.code), manifest.hostWorkerParsedHash);
  } finally { await rm(dir, { recursive: true, force: true }); }
});
