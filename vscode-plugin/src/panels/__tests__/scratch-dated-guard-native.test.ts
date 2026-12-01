import test from 'node:test';
import assert from 'node:assert/strict';
import { writeFile } from 'node:fs/promises';
import { nativeScratchRun } from './fixtures/scratch-native-runner.js';
import { startNativeScratchDisplay } from './fixtures/scratch-list-native-services.js';

test('dated guards retain trusted native whole entry empty day and whole document Undo Redo with independent source proof', { skip: process.env['INSRC_NATIVE_DATED_GUARD_TESTS'] !== '1', timeout: 180000 }, async () => {
  const h = await nativeScratchRun('./scratch-dated-guard-host.ts', { timeoutMs: 140000 });
  let display: Awaited<ReturnType<typeof startNativeScratchDisplay>> | undefined, result: Record<string, unknown> | undefined;
  try {
    display = await startNativeScratchDisplay(h.root);
    result = await h.launch('dated-guards', { DISPLAY: display.display, INSRC_NATIVE_PRIVATE_DISPLAY: '1', INSRC_NATIVE_OWNED_CODE: '1', INSRC_NATIVE_NO_AI: '1' });
    assert.equal(result['passed'], true, JSON.stringify(result)); assert.equal(result['exitCode'], 0, JSON.stringify(result)); assert.equal(result['timedOut'], false); assert.equal((result['disposal'] as { state: string })?.state, 'confirmed'); assert.equal(result['evidenceError'], undefined);
    for (const key of ['trustedTyping', 'independentSourceProof', 'exactUndoRedo', 'exactWholeBlockInverse', 'lastEntryDayUndoRedo', 'wholeDocumentUndoRedo', 'rendererDeletionVerified']) assert.equal(result[key], true, key);
  } finally {
    await display?.close();
    const target = process.env['INSRC_DATED_GUARD_NATIVE_EVIDENCE'];
    if (target) await writeFile(target, JSON.stringify({ retainedRoot: h.root, result }, null, 2));
    await h.dispose({ retainFiles: true });
  }
});
