import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile, writeFile, mkdir, readdir } from 'node:fs/promises';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createHash } from 'node:crypto';
import { nativeScratchRun } from './fixtures/scratch-native-runner.js';
import { startNativeScratchDisplay } from './fixtures/scratch-list-native-services.js';
import { bundleNativeTypingTrace } from './fixtures/scratch-typing-native-assets.js';

const hash = async (path: string) => createHash('sha256').update(await readFile(path)).digest('hex');
for (const targetRole of ['rich', 'dense', 'ui']) test(`ScratchTypingNativeQualification: native ${targetRole} full-bound typing or caret footer IME actions`, { skip: process.env['INSRC_NATIVE_TYPING_TESTS'] !== '1', timeout: 1800000 }, async t => {
  const binary = '/usr/share/code/code', version = JSON.parse(await readFile('/usr/share/code/resources/app/package.json', 'utf8')).version;
  const tools = { code: await hash(binary), node: await hash(process.execPath), xvfb: await hash('/home/subho/.insrc/native-tools/root/usr/bin/Xvfb') };
  const h = await nativeScratchRun('./scratch-typing-native-host.ts', { timeoutMs: 900000, bundleEditor: bundleNativeTypingTrace });
  t.diagnostic('Retained native typing ' + targetRole + ' qualification: ' + h.root);
  const { participantContext } = await import(new URL('../../../../scripts/test-harness/context.mjs', import.meta.url).href);
  const context = participantContext(), prepared = JSON.parse(await readFile(join(context.workspace, 'prepared.json'), 'utf8'));
  const probe = JSON.parse(await readFile(join(h.root, 'extension/out/scratch-editor/native-typing-observer.json'), 'utf8'));
  const previous = JSON.parse(await readFile(new URL('../../../../docs/epics/linked-scratchpads-vs-code-E202611162846f076/S003/qualification/T10-CONSOLIDATED-QUALIFICATION.json', import.meta.url), 'utf8'));
  assert.deepEqual(probe.baseAssets, previous.qualifiedBrowserAssets, 'Observe the frozen production runtime; do not silently qualify another editor');
  const verifyFoundation = async () => {
    for (const [path, expected] of Object.entries(previous.sourceFreeze)) assert.equal(await hash(fileURLToPath(new URL('../../../../' + path, import.meta.url))), expected, 'Reused native/lifecycle evidence requires unchanged source: ' + path);
  };
  await verifyFoundation();
  const sourceFiles = ['scratch-typing-native-host.ts', 'scratch-typing-native-assets.ts', 'scratch-typing-native-corpus.ts', 'scratch-native-runner.ts', 'scratch-native-cdp.ts', 'scratch-proof-probe.ts'];
  const sourceHashes = Object.fromEntries(await Promise.all(sourceFiles.map(async file => [file, await hash(fileURLToPath(new URL('./fixtures/' + file, import.meta.url)))])));
  let display: Awaited<ReturnType<typeof startNativeScratchDisplay>> | undefined;
  const results: any[] = [], failures: string[] = [];
  try {
    display = await startNativeScratchDisplay(h.root);
    for (const role of [targetRole]) {
      const home = join(h.root, role, 'home'); await mkdir(home, { recursive: true });
      try {
        const result = await h.launch(role, { HOME: home, DISPLAY: display.display, INSRC_NATIVE_PRIVATE_DISPLAY: '1', INSRC_NATIVE_OWNED_CODE: '1', INSRC_NATIVE_NO_AI: '1', INSRC_CODE_BIN: binary }); results.push(result);
        assert.equal(result.passed, true, result.error); assert.equal(result.vscode, version); assert.equal(result.exitCode, 0); assert.equal(result.timedOut, false); assert.equal(result.disposal?.state, 'confirmed'); assert.equal(result.evidenceError, undefined);
        assert.equal(result.positive.passed, true);
        if (role !== 'ui') {
          const original = join(h.root, `${role}-original.md`); assert.equal((await readFile(original)).byteLength, 1048576); assert.equal(await hash(original), result.corpus.sha256);
          assert.equal(result.trace.samples.length, 20); assert.ok(result.medianRenderMs <= 150);
          const profiles = (await readdir(h.root)).filter(name => name.startsWith(role + '-input-') && name.endsWith('.cpuprofile')); assert.equal(profiles.length, 20);
          for (const name of profiles) { const { profile } = JSON.parse(await readFile(join(h.root, name), 'utf8')); assert.ok(profile.nodes.length > 0 && profile.samples.length > 0); assert.ok(profile.nodes.some((node: any) => node.callFrame.url.includes('editor.js')), 'Actual renderer script in profile'); }
        } else for (const key of ['saveUndoRedo', 'explicitSend', 'lockUnlock', 'actualClose']) assert.equal(result[key], true);
        assert.equal(await hash(binary), tools.code); assert.equal(JSON.parse(await readFile('/usr/share/code/resources/app/package.json', 'utf8')).version, version);
        await verifyFoundation();
      } catch (error) { failures.push(role + ': ' + String(error)); }
    }
  } finally {
    try { await display?.close(); } catch (error) { failures.push(String(error)); }
    await writeFile(join(h.root, 'T11-native-result.json'), JSON.stringify({ passed: failures.length === 0, role: targetRole, version, tools, sourceHashes, probe, results, failures,
      coordinator: { runId: context.runId, inputFingerprint: prepared.inputFingerprint, outputFingerprint: prepared.outputFingerprint },
      limitations: 'Linux owned private display. Native Chromium composition, not an OS IME engine or another platform. Procedure-entry instrumentation delegates to originals; production worker bytes remain unchanged. Real chat readiness and pending/crash lifecycle are additionally bound by the unchanged t10 current-source native reports.' }, null, 2));
    await h.dispose({ retainFiles: true });
  }
  assert.deepEqual(failures, []);
});
