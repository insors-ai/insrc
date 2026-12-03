import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdir, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { nativeScratchRun } from './fixtures/scratch-native-runner.js';
import { startNativeScratchDisplay } from './fixtures/scratch-list-native-services.js';

test('trusted native Find composition pointer and workbench shortcut edges preserve source', {
  skip: process.env['INSRC_NATIVE_FIND_EDGES'] !== '1', timeout: 600000,
}, async context => {
  const target = process.env['INSRC_NATIVE_SAVED_TARGET']; assert.ok(target === 'floor' || target === 'current');
  const code = target === 'floor' ? '/home/subho/.insrc/native-tools/VSCode-linux-x64/code' : '/usr/share/code/code';
  const fixture = await nativeScratchRun('./scratch-find-edge-host.ts', { timeoutMs: 300000 });
  context.diagnostic('Retained ' + target + ' Find edges: ' + fixture.root);
  let display: Awaited<ReturnType<typeof startNativeScratchDisplay>> | undefined, result: any, error: unknown;
  try {
    display = await startNativeScratchDisplay(fixture.root);
    const home = join(fixture.root, 'home'); await mkdir(home, { recursive: true });
    result = await fixture.launch('find-edges', { HOME: home, DISPLAY: display.display, INSRC_NATIVE_PRIVATE_DISPLAY: '1',
      INSRC_NATIVE_OWNED_CODE: '1', INSRC_NATIVE_NO_AI: '1', INSRC_CODE_BIN: code });
    assert.equal(result.passed, true, JSON.stringify(result)); assert.equal(result.privateDisplay, true);
    assert.equal(result.shortcuts.length, process.env['INSRC_NATIVE_RAPID_SEARCH']==='1'?12:6); assert.equal(result.timedOut, false); assert.equal(result.exitCode, 0);
    assert.equal(result.disposal?.state, 'confirmed'); assert.equal(result.evidenceError, undefined);
  } catch (cause) { error = cause; }
  finally {
    try { await display?.close(); } catch (cause) { error ??= cause; }
    await writeFile(join(fixture.root, 'S003-find-edges-result.json'), JSON.stringify({ target, result, error: error ? String(error) : undefined }, null, 2));
    await fixture.dispose({ retainFiles: true });
  }
  if (error) throw error;
});
