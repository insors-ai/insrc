import test from 'node:test';
import assert from 'node:assert/strict';
import { writeFile } from 'node:fs/promises';
import { nativeScratchRun } from './fixtures/scratch-native-runner.js';
import { startNativeScratchDisplay } from './fixtures/scratch-list-native-services.js';

test('dated native compatibility admits original timestamps trusted typing and exact TextDocument inverses', {
  skip: process.env['INSRC_NATIVE_DATED_TESTS'] !== '1', timeout: 180000,
}, async () => {
  const h = await nativeScratchRun('./scratch-dated-seams-host.ts', { timeoutMs: 120000 });
  let display: Awaited<ReturnType<typeof startNativeScratchDisplay>> | undefined, result: Record<string, unknown> | undefined;
  try {
    display = await startNativeScratchDisplay(h.root);
    const current: Record<string, unknown> = await h.launch('dated-seams', { DISPLAY: display.display, INSRC_NATIVE_PRIVATE_DISPLAY: '1', INSRC_NATIVE_OWNED_CODE: '1', INSRC_NATIVE_NO_AI: '1' });
    result = current;
    assert.equal(current['passed'], true, JSON.stringify(current)); assert.equal(current['exitCode'], 0, JSON.stringify(current)); assert.equal(current['timedOut'], false);
    for (const key of ['trustedTyping', 'independentSourceProof', 'exactUndoRedo', 'exactWholeBlockInverse', 'unchangedOriginalStamps', 'noOpenRewrite', 'commonImageLoaded', 'rendererDeletionVerified']) assert.equal(current[key], true, key);
  } finally {
    await display?.close();
    const target = process.env['INSRC_NATIVE_EVIDENCE'];
    if (target) await writeFile(target, JSON.stringify({ retainedRoot: h.root, result }, null, 2));
    await h.dispose({ retainFiles: true });
  }
});
