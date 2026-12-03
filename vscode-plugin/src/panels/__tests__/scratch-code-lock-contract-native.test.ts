import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { nativeScratchRun } from './fixtures/scratch-native-runner.js';
import { buildFocusAssets } from './fixtures/scratch-code-focus-assets.js';
import { startNativeScratchDisplay } from './fixtures/scratch-list-native-services.js';
const tree = fileURLToPath(new URL('../../../../', import.meta.url));
test('actual native pane propagates lock to mounted code without source edits across upstream and candidate', { skip: process.env['INSRC_NATIVE_CODE_LOCK_CONTRACT'] !== '1', timeout: 360000 }, async t => {
  const upstream = process.env['INSRC_CODE_FOCUS_CONTROL_TREE']; assert.ok(upstream, 'Owned isolated upstream control required');
  const reports: any[] = [];
  for (const identity of ['upstream-unadapted', 'downstream-adapted']) {
    const control = identity === 'upstream-unadapted';
    let basis: unknown;
    const h = await nativeScratchRun('./scratch-code-lock-contract-host.ts', { timeoutMs: 120000, bundleEditor: async out => { basis = await buildFocusAssets(control ? upstream : tree, control, out); } });
    t.diagnostic(`Retained ${identity}: ${h.root}`);
    let display: Awaited<ReturnType<typeof startNativeScratchDisplay>> | undefined, result: any, error: unknown;
    try {
      const editor = join(h.root, 'extension/out/scratch-editor/editor.js');
      await writeFile(editor, Buffer.concat([Buffer.from(`globalThis.__scratchCodeFocusMode=${!control};\n`), await readFile(editor)]));
      display = await startNativeScratchDisplay(h.root);
      result = await h.launch('code-lock-contract', { DISPLAY: display.display, INSRC_NATIVE_PRIVATE_DISPLAY: '1', INSRC_NATIVE_OWNED_CODE: '1', INSRC_NATIVE_NO_AI: '1' });
      assert.equal(result.disposal?.state, 'confirmed'); assert.equal(result.timedOut, false); assert.equal(result.evidenceError, undefined);
    } catch (cause) { error = cause; }
    finally {
      try { await display?.close(); } catch (cause) { error ??= cause; }
      const report = { identity, basis, result, error: error ? String(error) : undefined, retainedRoot: h.root };
      reports.push(report); await writeFile(join(h.root, 'lock-contract-report.json'), JSON.stringify(report, null, 2)); await h.dispose({ retainFiles: true });
    }
  }
  const output = process.env['INSRC_CODE_LOCK_EVIDENCE']; if (output) await writeFile(output, JSON.stringify({ reports }, null, 2));
  const [original, candidate] = reports;
  assert.ok(original && candidate);
  assert.equal(original.error, undefined); assert.equal(original.result?.passed, false, 'Original mode propagation defect must reproduce');
  assert.deepEqual(original.result.rows.map((row: any) => row.passed), [true, false, true, false]);
  assert.ok(original.result.rows.every((row: any) => row.sourceUnchanged));
  assert.equal(candidate.error, undefined); assert.equal(candidate.result?.passed, true, JSON.stringify(candidate.result));
  assert.equal(candidate.result.exitCode, 0); assert.equal(candidate.result.rows.length, 4);
  assert.ok(candidate.result.rows.every((row: any) => row.passed && row.sourceUnchanged));
});
