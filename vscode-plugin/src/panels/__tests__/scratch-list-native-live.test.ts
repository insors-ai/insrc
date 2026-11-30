import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFile, writeFile, readdir } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { nativeScratchRun } from './fixtures/scratch-native-runner.js';
import { startNativeSavedDaemon, startNativeScratchDisplay } from './fixtures/scratch-list-native-services.js';
const digest = async (path: string) => createHash('sha256').update(await readFile(path)).digest('hex');
for (const scenario of ['authoring', 'native', 'lifecycle'] as const) {
  test(`real saved-daemon ${scenario} qualification on supported floor or current VSCode`, { skip: process.env['INSRC_NATIVE_SAVED_TESTS'] !== '1', timeout: 1100000 }, async t => {
    const target = process.env['INSRC_NATIVE_SAVED_TARGET']; assert.ok(target === 'floor' || target === 'current');
    const binary = target === 'floor' ? '/home/subho/.insrc/native-tools/VSCode-linux-x64/code' : '/usr/share/code/code';
    const version = target === 'floor' ? '1.141.0' : JSON.parse(await readFile('/usr/share/code/resources/app/package.json','utf8')).version as string;
    assert.match(version,/^\d+\.\d+\.\d+$/);
    const fixture = `scratch-editor-${scenario}-host.ts`, h = await nativeScratchRun(`./${fixture}`, { workspace: scenario === 'authoring', timeoutMs: scenario === 'authoring' && process.env['INSRC_NATIVE_FIND_TESTS'] === '1' ? 360000 : 180000 });
    t.diagnostic(`Retained ${target} ${scenario} evidence: ${h.root}`);
    let daemon: Awaited<ReturnType<typeof startNativeSavedDaemon>> | undefined, display: Awaited<ReturnType<typeof startNativeScratchDisplay>> | undefined, error: unknown;
    const results: any[] = [];
    const files = [fixture, 'scratch-native-runner.ts', 'scratch-native-cdp.ts', 'scratch-native-list-models.ts', 'scratch-saved-list-checks.ts', 'scratch-list-native-services.ts', 'scratch-owned-process.ts', 'scratch-proof-probe.ts', 'scratch-idle-native-assets.ts', 'scratch-find-native-checks.ts', 'scratch-native-find-controls.ts'];
    const sourceHashes = Object.fromEntries(await Promise.all(files.map(async file => [file, await digest(fileURLToPath(new URL(`./fixtures/${file}`, import.meta.url)))])));
    const toolHashes = { code: await digest(binary), node: await digest(process.execPath), xvfb: await digest('/home/subho/.insrc/native-tools/root/usr/bin/Xvfb'), xclip: await digest('/home/subho/.insrc/native-tools/root/usr/bin/xclip') };
    const { participantContext } = await import(new URL('../../../../scripts/test-harness/context.mjs', import.meta.url).href);
    const context = participantContext(), prepared = JSON.parse(await readFile(join(context.workspace, 'prepared.json'), 'utf8'));
    try {
      daemon = await startNativeSavedDaemon(h.root); display = await startNativeScratchDisplay(h.root);
      const env = { HOME: daemon.fixtureHome, DISPLAY: display.display, INSRC_NATIVE_PRIVATE_DISPLAY: '1', INSRC_NATIVE_OWNED_CODE: '1', INSRC_CODE_BIN: binary, INSRC_XCLIP_BIN: '/home/subho/.insrc/native-tools/root/usr/bin/xclip', INSRC_NATIVE_SAVED_DAEMON: '1', INSRC_NATIVE_SAVED_SOURCE: daemon.ready.source, INSRC_NATIVE_SAVED_SOCKET: daemon.ready.socket };
      const launch = async (role: string) => {
        const r = await h.launch(role, env); results.push(r);
        assert.equal(r.passed, true, `Native ${role} failed: ${r.error ?? r.output}; retained at ${h.root}`);
        assert.equal(r.vscode, version); assert.equal(r.timedOut, false); assert.equal(r.evidenceError, undefined); assert.equal(r.disposal?.state, 'confirmed');
        assert.ok(r.exitCode === 0 || r.intentionalRestartCrash === true && r.exitCode === -1); return r;
      };
      if (scenario === 'authoring') {
        const r = await launch('authoring');
        if(process.env['INSRC_NATIVE_FIND_TESTS']==='1')assert.equal(r.checks.nativeFind.passed,true);
        for (const key of ['create', 'wholeSavedSearch', 'savedOnlyWhileDirty', 'nativeSave', 'externalChange', 'clearAndOpen', 'cancelDelete', 'cleanDelete', 'lateReplyAfterClear', 'lateReplyAfterMutation', 'ipc']) assert.ok(r.checks?.savedDaemonIntegration?.[key], `Missing real-daemon check ${key}`);
        for (const key of ['openFollowsCurrentInitializedPane', 'lockedClosedChatSend', 'nativeLinkFieldPaste', 'failedRecoveryFallback', 'failedRecoveryDeleteCancelled', 'pendingValidationDeleteCancelled', 'pendingDeleteCancelled', 'dirtyDeleteCancelled', 'recoveryDeleteCancelled', 'cleanBrowseDelete']) assert.ok(r.checks?.[key], `Missing S001 authoring regression ${key}`);
      } else if (scenario === 'native') {
        const r = await launch('native'); assert.ok(r.nativeSave && r.nativeUndo && r.nativeRedo && r.nativeAutosave && r.wrongTargetRefused);
        for (const action of ['save', 'undo', 'redo', 'autosave']) assert.equal(r.pendingActions?.[action], true);
        assert.ok(r.incomingTypes.includes('validate-draft')); assert.ok(r.proofLifecycle.some((e: any) => e.phase === 'confirm' && e.allowed));
      } else {
        const peer = launch('peer'); void peer.catch(() => undefined);
        try { await launch('main'); } finally { await writeFile(join(h.root, 'peer-done'), 'done'); await peer; }
        const reload = await launch('reload');
        for (const key of ['samePhysicalPanel', 'acceptedEditDrained', 'oldRecoveryRetained']) assert.equal(reload.checks.samePanelRendererRestart[key], true);
        for (const phase of ['idle', 'validation', 'result', 'receipt', 'apply', 'apply-ack']) {
          const r = await launch(`pending_${phase}`); if(process.env['INSRC_NATIVE_FIND_TESTS']==='1'){assert.ok(r.checks.activeFind.length>0);assert.equal(r.checks.activeFind[0].before,'');} assert.equal(r.intentionalRestartCrash, true); assert.equal(r.checks.interruptedWhileBlocked.released, false); assert.equal(r.checks.interruptedWhileBlocked.deliveredAcks, 0);
          if (phase === 'idle') assert.equal(r.beforeIdleKill?.beforeDeadline, true);
          if (phase === 'validation' || phase === 'result') { assert.ok(r.proofLifecycle.some((e: any) => e.phase === 'result' && e.allowed)); assert.equal(r.proofLifecycle.some((e: any) => e.phase === 'accept' || e.phase === 'confirm'), false); assert.equal(r.checks.interruptedWhileBlocked.resumedWhileBusy, true); }
          if (phase === 'apply' || phase === 'apply-ack') { assert.ok(r.proofLifecycle.some((e: any) => e.phase === 'accept' && e.allowed)); assert.equal(r.proofLifecycle.some((e: any) => e.phase === 'confirm' && e.allowed), phase === 'apply-ack'); assert.equal(r.checks.browserProof.workerEvents.some((e: any) => e.type === 'confirm'), false); }
          const recovered=await launch(`verify_${phase}`);if(process.env['INSRC_NATIVE_FIND_TESTS']==='1'){assert.ok(recovered.checks.activeFind.length>0);assert.equal(recovered.checks.activeFind[0].before,'');}
        } assert.equal(results.length, 15);
      }
      assert.equal(await digest(binary),toolHashes.code,'Native binary changed during qualification');
      if(target==='current')assert.equal(JSON.parse(await readFile('/usr/share/code/resources/app/package.json','utf8')).version,version,'Native package changed during qualification');
      const state = await daemon.state(); assert.equal(state.registry, 0); assert.equal(state.entities, 0); assert.equal(state.health.state, 'ok');
      const list = await daemon.control.query({ protocolVersion: 1, requestId: `verify_${scenario}`, surface: 'panel', limit: 20 }); assert.equal(list.status, 'ready'); assert.ok(list.totalNotes > 0);
    } catch (cause) { error = cause; }
    finally {
      const corpus = daemon ? await Promise.all((await readdir(daemon.ready.source)).filter(file => file.endsWith('.md')).sort().map(async file => ({ file, sha256: await digest(join(daemon!.ready.source, file)) }))) : [];
      try { await display?.close(); } catch (cause) { error ??= cause; } try { await daemon?.close(); } catch (cause) { error ??= cause; }
      await writeFile(join(h.root, 'S002-native-result.json'), JSON.stringify({ passed: !error, target, scenario, version, sourceHashes, toolHashes, corpus, results, retainedRoot: h.root, coordinator: { runId: context.runId, inputFingerprint: prepared.inputFingerprint, outputFingerprint: prepared.outputFingerprint }, ...(error ? { error: String(error) } : {}) }, null, 2));
      await h.dispose({ retainFiles: true });
    }
    if (error) throw error;
  });
}
