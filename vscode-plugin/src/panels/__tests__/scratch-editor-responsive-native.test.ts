import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { nativeScratchRun } from './fixtures/scratch-native-runner.js';
import { startNativeScratchDisplay } from './fixtures/scratch-list-native-services.js';

test('trusted native scratchpad remains editable in equal-width splits with exact native history', { skip: process.env['INSRC_NATIVE_RESPONSIVE'] !== '1', timeout: 300000 }, async t => {
  const target = process.env['INSRC_NATIVE_SAVED_TARGET']; assert.ok(target === 'floor' || target === 'current');
  const binary = target === 'floor' ? '/home/subho/.insrc/native-tools/VSCode-linux-x64/code' : '/usr/share/code/code';
  const version = target === 'floor' ? '1.141.0' : JSON.parse(await readFile('/usr/share/code/resources/app/package.json', 'utf8')).version;
  const h = await nativeScratchRun('./scratch-responsive-native-host.ts', { timeoutMs: 240000 });
  t.diagnostic(`Retained ${target} responsive native evidence: ${h.root}`);
  let display: Awaited<ReturnType<typeof startNativeScratchDisplay>> | undefined, result: any, error: unknown;
  try {
    display = await startNativeScratchDisplay(h.root);
    result = await h.launch('responsive', { DISPLAY: display.display, INSRC_CODE_BIN: binary, INSRC_NATIVE_PRIVATE_DISPLAY: '1', INSRC_NATIVE_OWNED_CODE: '1', INSRC_NATIVE_NO_AI: '1' });
    assert.equal(result.passed, true, JSON.stringify(result)); assert.equal(result.vscode, version);
    assert.equal(result.exitCode, 0); assert.equal(result.timedOut, false); assert.equal(result.disposal?.state, 'confirmed'); assert.equal(result.evidenceError, undefined);
    for (const key of ['trustedTyping', 'independentProof', 'exactUndoRedo', 'noImplicitSave']) assert.equal(result[key], true, key);
  } catch (cause) { error = cause; }
  finally {
    try { await display?.close(); } catch (cause) { error ??= cause; }
    const report = { passed: !error, target, version, retainedRoot: h.root, result, error: error ? String(error) : undefined };
    await writeFile(join(h.root, 'responsive-result.json'), JSON.stringify(report, null, 2));
    const output = process.env['INSRC_RESPONSIVE_EVIDENCE_DIR']; if (output) await writeFile(join(output, target + '-native.json'), JSON.stringify(report, null, 2));
    await h.dispose({ retainFiles: true });
  }
  if (error) throw error;
});
