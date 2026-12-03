import { test } from 'node:test';
import assert from 'node:assert/strict';
import { writeFile } from 'node:fs/promises';
import { startNativeScratchDisplay } from './fixtures/scratch-list-native-services.js';
import { nativeScratchRun } from './fixtures/scratch-native-runner.js';

test('scratch real VS Code lifecycle multipane second-window conflicts and delayed-close restart recovery', { skip: process.env['INSRC_NATIVE_LIFECYCLE_TESTS'] !== '1', timeout: 900000 }, async () => {
  assert.equal(process.env['INSRC_NATIVE_PRIVATE_DISPLAY'], '1', 'Use a private display for automated native input');

  const evidencePath=process.env['INSRC_NATIVE_EVIDENCE']?.replace('{suite}','lifecycle');
  const h = await nativeScratchRun('./scratch-editor-lifecycle-host.ts');
  const results: unknown[] = [];
  let privateDisplay: Awaited<ReturnType<typeof startNativeScratchDisplay>> | undefined; const previousDisplay=process.env['DISPLAY'];
  try {
    if(process.env['INSRC_NATIVE_AUTO_DISPLAY']==='1'){privateDisplay=await startNativeScratchDisplay(h.root);process.env['DISPLAY']=privateDisplay.display;}
    assert.ok(process.env['DISPLAY'] || process.platform !== 'linux', 'Native qualification needs a display');
    // Native child processes have separate user-data dirs and document models.
    const peer = h.launch('peer'); const main = await h.launch('main'); results.push(main);
    await writeFile(`${h.root}/peer-done`, 'done'); results.push(await peer);
    if (main.passed) {
      const reloaded=await h.launch('reload');results.push(reloaded);
      assert.equal(reloaded.checks?.samePanelRendererRestart?.samePhysicalPanel,true);
      assert.equal(reloaded.checks?.samePanelRendererRestart?.acceptedEditDrained,true);
      assert.equal(reloaded.checks?.samePanelRendererRestart?.oldRecoveryRetained,true);
      for (const phase of ['idle','validation','result','receipt', 'apply', 'apply-ack']) {
        const interrupted = await h.launch(`pending_${phase}`); results.push(interrupted);
        assert.equal(interrupted.intentionalRestartCrash, true, JSON.stringify(interrupted));
        assert.equal(interrupted.checks?.interruptedWhileBlocked?.released, false);
        assert.equal(interrupted.checks?.interruptedWhileBlocked?.deliveredAcks,0);
        const proofs=interrupted.proofLifecycle;assert.ok(Array.isArray(proofs));
        if(phase==='validation'||phase==='result'){assert.ok(proofs.some((e:any)=>e.phase==='result'&&e.allowed));assert.equal(proofs.some((e:any)=>e.phase==='accept'||e.phase==='confirm'),false);}
        if(phase==='apply'||phase==='apply-ack'){assert.ok(proofs.some((e:any)=>e.phase==='accept'&&e.allowed));assert.equal(proofs.some((e:any)=>e.phase==='confirm'&&e.allowed),phase==='apply-ack');assert.equal(interrupted.checks.browserProof.workerEvents.some((e:any)=>e.type==='confirm'),false);}
        if(phase==='idle')assert.equal(interrupted.beforeIdleKill?.beforeDeadline,true,JSON.stringify(interrupted));
        if(phase==='validation'||phase==='result')assert.equal(interrupted.checks?.interruptedWhileBlocked?.resumedWhileBusy,true);
        results.push(await h.launch(`verify_${phase}`));
      }
    }
    if (evidencePath) await writeFile(evidencePath, JSON.stringify(results, null, 2));
    for (const result of results as {passed:boolean;exitCode:number;timedOut:boolean;role:string;intentionalRestartCrash?:boolean}[]) { assert.equal(result.passed, true, JSON.stringify(result)); assert.ok(result.exitCode === 0 || (result.role === 'main' || result.role.startsWith('pending_')) && result.exitCode === -1 && result.intentionalRestartCrash === true, JSON.stringify(result)); assert.equal(result.timedOut, false); }
    assert.equal(results.length, 15, 'Six actual blocked-process interruptions and fresh-host verification are mandatory');
  } finally {
    if (evidencePath) await writeFile(evidencePath, JSON.stringify({ retainedRoot: h.root, requiredCoverage: true, results }, null, 2));
    try { await privateDisplay?.close(); } finally { if(previousDisplay===undefined)delete process.env['DISPLAY'];else process.env['DISPLAY']=previousDisplay;await h.dispose({ retainFiles: true }); }
  }
});
