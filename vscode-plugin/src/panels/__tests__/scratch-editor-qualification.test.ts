import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { runInProcessGroup } from '../../../../src/shared/process-group.js';

// An audit check of the captured Story evidence, not another performance run.
// Budget failure is an expected valid record; missing samples or a false
// complete/approved claim is not. The raw reports are retained alongside it.
test('scratch final qualification accounts for every task acceptance check and full-bound native sample', async () => {
  const report = JSON.parse(await readFile(new URL('../../../../docs/epics/linked-scratchpads-vs-code-E202611162846f076/S001/QUALIFICATION.json', import.meta.url), 'utf8'));
  assert.equal(report.story, '2846f076fd5f785f/s1');
  assert.deepEqual(report.tasks.map((t: any) => t.id).sort(), Array.from({length:24},(_,i)=>`t${i+1}`).sort());
  assert.ok(report.tasks.every((t: any) => typeof t.validated==='boolean' && typeof t.testEvidence==='string'));
  const crosswalk = JSON.parse(await readFile(new URL('../../../../docs/epics/linked-scratchpads-vs-code-E202611162846f076/S001/IDLE-VALIDATION-QUALIFICATION.json', import.meta.url), 'utf8'));
  assert.equal(crosswalk.tasks.length, 22);
  const preSaveBytes=await readFile(new URL('../../../../'+crosswalk.previousTextboxSaveQualification.path,import.meta.url));assert.equal(createHash('sha256').update(preSaveBytes).digest('hex'),crosswalk.previousTextboxSaveQualification.sha256);const preSaveQualificationBytes=await readFile(new URL('../../../../'+report.preTextboxSaveSnapshot.path,import.meta.url));assert.equal(createHash('sha256').update(preSaveQualificationBytes).digest('hex'),report.preTextboxSaveSnapshot.sha256);const preSave=JSON.parse(preSaveQualificationBytes.toString('utf8'));assert.equal(preSave.workflow.lastTask15Gate.passed,true);assert.equal(preSave.performance.acceptedQualification.runtimeUnchangedSince,'be4e55639');
  const priorBytes=await readFile(new URL('../../../../'+crosswalk.previousRound2Qualification.path,import.meta.url));assert.equal(createHash('sha256').update(priorBytes).digest('hex'),crosswalk.previousRound2Qualification.sha256);assert.equal(JSON.parse(priorBytes.toString('utf8')).tasks.length,22);
  assert.equal(crosswalk.ownerTask,'t24');assert.equal(crosswalk.currentCoordinatorPassed,true);assert.equal(crosswalk.currentGateTestsPassed,report.concurrentRequalification.formalGatePassed);if(report.tasks.find((t:any)=>t.id==='t24').validated)assert.equal(report.concurrentRequalification.formalGatePassed,true);
  const historical=JSON.parse(await readFile(new URL('../../../../docs/epics/linked-scratchpads-vs-code-E202611162846f076/S001/IDLE-VALIDATION-QUALIFICATION-T21.json',import.meta.url),'utf8'));assert.equal(historical.ownerTask,'t21');assert.equal(historical.tasks.length,14);
  for(const task of crosswalk.tasks) {
    assert.equal(task.historicalRecordPreserved,true);assert.ok(task.historicalCommit);assert.ok(task.currentRequalificationCommit);
    for(const named of task.currentTests) {
      assert.ok(named.cases.length || named.currentLiveQualification.length);
      for(const c of named.cases){assert.equal(c.currentResult,'pass');assert.equal(c.requalificationTask,'t24');assert.ok(c.title&&c.file&&c.currentRun&&c.qualifiedAt);assert.match(c.provenance,/builder-observed canonical coordinator/);}
      if(named.currentLiveQualification){assert.equal(named.liveRequiredNoSkip,true);assert.deepEqual([...new Set(named.currentLiveQualification.map((r:any)=>r.target))].sort(),['current','floor']);}
    }
  }
  const nativePath=report.concurrentRequalification.currentSnapshot;
  const native=JSON.parse(await readFile(new URL('../../../../'+nativePath,import.meta.url),'utf8'));assert.equal(native.native.length,6);
  let matrixPassed=true;
  for(const [target,version] of [['floor','1.141.0'],['current','1.146.0']])for(const suite of ['native','lifecycle','authoring']){
    const raw=native.raw[target+':'+suite],rows=suite==='lifecycle'?raw.results:suite==='authoring'?[raw.result]:[raw];assert.equal(rows.length,suite==='lifecycle'?15:1);assert.ok(rows.every((r:any)=>r.vscode===version&&!r.timedOut));
    const passed=rows.every((r:any)=>r.passed);matrixPassed&&=passed;
    if(suite==='native'&&passed){assert.ok(raw.pendingActions.save&&raw.pendingActions.undo&&raw.pendingActions.redo&&raw.pendingActions.autosave);assert.ok(raw.incomingTypes.includes('validate-draft'));for(const seq of [1,2,3,4])assert.ok(raw.proofLifecycle.some((e:any)=>e.phase==='confirm'&&e.allowed&&e.identity?.paneSessionId===raw.pendingActions.session&&e.identity?.draftSeq===seq));}
    if(suite==='lifecycle'&&passed)for(const phase of ['idle','validation','result','receipt','apply','apply-ack']){const row=rows.find((r:any)=>r.role==='pending_'+phase);assert.equal(row.intentionalRestartCrash,true);assert.equal(row.checks.interruptedWhileBlocked.deliveredAcks,0);const proof=row.proofLifecycle;assert.ok(Array.isArray(proof));if(phase==='validation'||phase==='result'){assert.ok(proof.some((e:any)=>e.phase==='result'&&e.allowed));assert.equal(proof.some((e:any)=>e.phase==='accept'||e.phase==='confirm'),false);}if(phase==='apply'||phase==='apply-ack'){assert.ok(proof.some((e:any)=>e.phase==='accept'&&e.allowed));assert.equal(proof.some((e:any)=>e.phase==='confirm'&&e.allowed),phase==='apply-ack');}}
    if(suite==='authoring'&&passed){assert.equal(raw.result.checks.reopenCycles,12);assert.equal(raw.result.checks.rejectedOversizePasteAndFallback.noUnstagedDraftLost,true);assert.equal(raw.result.checks.nativeLinkFieldPaste.cancelPreservesSource,true);assert.equal(raw.result.checks.nativeLinkFieldPaste.confirmUpdatesLink,true);assert.equal(raw.result.checks.nativeLinkFieldPaste.imagePastePreservesSource,true);assert.equal(raw.result.checks.nativeLinkFieldPaste.textboxUndoPreservesSource,true);assert.equal(raw.result.checks.nativeLinkFieldPaste.textboxSaveUsesDocumentBarrier,true);for(const key of ['injectedENOSPC','canonicalUnchanged','recoveryEmpty','richPaneRetained','fallbackDisabled','copyIncludesMarkdown'])assert.equal(raw.result.checks.failedRecoveryFallback[key],true);}
    if(suite==='lifecycle'&&passed){const restart=rows.find((r:any)=>r.role==='reload').checks.samePanelRendererRestart;for(const key of ['samePhysicalPanel','cleanInitialized','acceptedEditDrained','oldAcknowledgementNotDelivered','oldRecoveryRetained'])assert.equal(restart[key],true);assert.equal(new Set(restart.hostSessions).size,3);}
    if(!passed)assert.ok(rows.some((r:any)=>r.error));
  }
  for(const task of crosswalk.tasks)for(const named of task.currentTests)for(const linked of named.currentLiveQualification??[]){const current=native.native.find((r:any)=>r.target===linked.target&&r.suite===linked.suite);assert.ok(current);for(const key of ['coordinatorRun','coordinatorRoot','sourceInputFingerprint','evidence','evidenceSha256','passed'])assert.deepEqual(linked[key],current[key],`Stale ${task.taskId} ${linked.target}/${linked.suite} ${key}`);assert.match(linked.evidenceSha256,/^[a-f0-9]{64}$/);}
  assert.equal(native.matrixPassed,matrixPassed);
  if(!matrixPassed){assert.ok(native.blocker&&native.unexercisedCurrentAuthoringChecks.length);assert.equal(report.tasks.find((t:any)=>t.id==='t24').validated,false);assert.equal(report.complete,false);assert.equal(report.workflow.buildApproved,false);for(const ac of ['ac2','ac3','ac4'])assert.equal(report.acceptance[ac].status,'blocked');}
  assert.deepEqual(Object.keys(report.acceptance).sort(), ['ac1','ac2','ac3','ac4']);
  for(const ac of Object.values(report.acceptance) as any[]){assert.ok(['blocked','verified'].includes(ac.status));assert.ok(ac.evidence.length);}
  assert.equal(report.performance.requiredNoteBytes,1048576);assert.equal(report.performance.requiredMessageBytes,2097152);
  assert.deepEqual(report.performance.targets,{medianRenderMs:150,p95AckMs:1500});
  assert.deepEqual(report.performance.originalTargets,{medianRenderMs:150,p95AckMs:1000});
  const currentRevision=report.performance.acceptedQualification;
  const round2Revision=report.performance.previousTextboxSaveAcceptedQualification;
  const round1Revision=report.performance.previousRound2AcceptedQualification;
  const revision=report.performance.previousAcceptedQualification;
  assert.equal(revision.lld.revision,9);assert.ok(revision.lld.approvedAt);
  assert.equal(revision.plan.revision,5);assert.ok(revision.plan.approvedAt);
  assert.equal(revision.runtimeUnchangedSince,'3da2bc017');
  assert.equal(round1Revision.runtimeUnchangedSince,'b1bb647bb');assert.equal(round2Revision.runtimeUnchangedSince,'be4e55639');assert.equal(currentRevision.runtimeUnchangedSince,'8dbbe9af8');
  assert.deepEqual(currentRevision.lld,revision.lld);assert.deepEqual(currentRevision.plan,revision.plan);
  assert.equal(Object.keys(currentRevision.runtimeSourceSha256).length,25);
  for(const [path,hash] of Object.entries(currentRevision.runtimeSourceSha256)) {
    // This audits S001's historical evidence. S003 changes these runtime files
    // and has mandatory fresh native/performance gates of its own (t9–t11).
    // Preserve the original hashes, verifying the exact qualified Git source;
    // never relabel the historical native samples as current S003 evidence.
    const source = await runInProcessGroup('git', ['show', `${currentRevision.runtimeUnchangedSince}:${path}`], {
      cwd: fileURLToPath(new URL('../../../../', import.meta.url)), timeoutMs: 10_000,
    });
    assert.equal(source.exitCode,0,source.stderr);assert.equal(source.timedOut,false);
    assert.equal(createHash('sha256').update(source.stdout).digest('hex'),hash,`Historical qualified source mismatch: ${path}`);
  }
  const results=[];
  for(const [target,version] of [['floor','1.141.0'],['current','1.146.0']]) {
    const raw=report.performance.rawConcurrentQualification[target],summary=report.performance.concurrentCorrection[target];
    assert.equal(raw.hardware.vscode,version);assert.equal(raw.hardware.privateDisplay,true);assert.equal(raw.bytes,1048576);assert.equal(raw.noteBound,1048576);assert.equal(raw.messageBound,2097152);
    assert.equal(raw.samples.length,40);assert.ok(raw.samples.every((s:any)=>s.trusted&&Number.isFinite(s.renderMs)&&Number.isFinite(s.receiptMs)));
    assert.deepEqual(raw.samples.map((s:any)=>s.id),Array.from({length:40},(_,i)=>i+1));
    assert.deepEqual(['ordinary','sustained','burst','resumed','explicit-save'].map(group=>raw.samples.filter((s:any)=>s.group===group).length),[20,12,5,2,1]);
    const ordinary=raw.samples.filter((s:any)=>s.group==='ordinary');assert.equal(ordinary.length,20);assert.ok(ordinary.every((s:any)=>Number.isFinite(s.ackMs)&&s.ackMs>=300));
    const renders=ordinary.map((s:any)=>s.renderMs).sort((a:number,b:number)=>a-b),acks=ordinary.map((s:any)=>s.ackMs).sort((a:number,b:number)=>a-b);
    assert.equal(raw.medianRenderMs,(renders[9]+renders[10])/2);assert.equal(raw.p95AckMs,acks[18]);assert.equal(summary.medianRenderMs,raw.medianRenderMs);assert.equal(summary.p95AckMs,raw.p95AckMs);
    assert.deepEqual(raw.groups.map((g:any)=>g.group),['sustained','burst','resumed','explicit-save']);
    for(const g of raw.groups){const rows=raw.samples.filter((s:any)=>s.group===g.group),last=rows.at(-1);assert.equal(g.latestSequence,last.id);assert.equal(g.latestAckMs,last.ackMs);assert.ok(Number.isFinite(last.ackMs));assert.deepEqual(g.superseded,rows.filter((s:any)=>s!==last&&s.ackMs===null).map((s:any)=>s.id));}
    assert.ok(raw.samples.findLast((s:any)=>s.group==='resumed').workerActiveAtInput>0);
    assert.ok(Number.isFinite(raw.groups.find((g:any)=>g.group==='explicit-save').actionAckMs));
    const meetsOriginal=raw.medianRenderMs<=150&&raw.p95AckMs<=1000&&raw.groups.filter((g:any)=>g.group!=='explicit-save').every((g:any)=>g.latestAckMs<=1000);
    assert.equal(raw.budgetMet,meetsOriginal);assert.equal(summary.passedBudget,meetsOriginal);
    assert.equal(meetsOriginal,false,'Preserve the original failed acknowledgement result');
    const meets=raw.medianRenderMs<=150&&raw.p95AckMs<=1500&&raw.groups.filter((g:any)=>g.group!=='explicit-save').every((g:any)=>g.latestAckMs<=1500);
    assert.equal(revision.hosts[target].passed,meets);assert.equal(revision.hosts[target].p95AckMs,raw.p95AckMs);
    assert.deepEqual(revision.hosts[target].groups,raw.groups);
    assert.equal(revision.hosts[target].samples,40);results.push(meets);
  }
  // New native measurements qualify the corrected runtime; old raw1000ms
  // failures above remain an independently checked historical record.
  const currentResults=[];
  // Keep the previous corrected-runtime measurements independently audited;
  // only fresh round2 captures qualify the new runtime and failure-state CSS.
  for(const [rawSet,summarySet,qualifiedRevision] of [
    [report.performance.rawOpenStoryFixQualification,report.performance.openStoryFixQualification,round1Revision],
    [report.performance.rawRound2FixQualification,report.performance.round2FixQualification,round2Revision],
    [report.performance.rawTextboxSaveQualification,report.performance.textboxSaveQualification,currentRevision],
  ])for(const [target,version] of [['floor','1.141.0'],['current','1.146.0']]){
    const raw=rawSet[target],summary=summarySet[target],host=qualifiedRevision.hosts[target];
    assert.equal(raw.hardware.vscode,version);assert.equal(raw.hardware.privateDisplay,true);
    assert.equal(raw.bytes,1048576);assert.equal(raw.noteBound,1048576);assert.equal(raw.messageBound,2097152);
    assert.deepEqual(raw.targets,{medianRenderMs:150,p95AckMs:1500});
    assert.equal(raw.samples.length,40);assert.deepEqual(raw.samples.map((s:any)=>s.id),Array.from({length:40},(_,i)=>i+1));
    assert.ok(raw.samples.every((s:any)=>s.trusted&&Number.isFinite(s.renderMs)&&Number.isFinite(s.receiptMs)));
    assert.deepEqual(['ordinary','sustained','burst','resumed','explicit-save'].map(group=>raw.samples.filter((s:any)=>s.group===group).length),[20,12,5,2,1]);
    const ordinary=raw.samples.filter((s:any)=>s.group==='ordinary');assert.ok(ordinary.every((s:any)=>Number.isFinite(s.ackMs)&&s.ackMs>=300));
    const renders=ordinary.map((s:any)=>s.renderMs).sort((a:number,b:number)=>a-b),acks=ordinary.map((s:any)=>s.ackMs).sort((a:number,b:number)=>a-b);
    assert.equal(raw.medianRenderMs,(renders[9]+renders[10])/2);assert.equal(raw.p95AckMs,acks[18]);
    assert.equal(summary.medianRenderMs,raw.medianRenderMs);assert.equal(summary.p95AckMs,raw.p95AckMs);
    assert.deepEqual(raw.groups.map((g:any)=>g.group),['sustained','burst','resumed','explicit-save']);
    for(const g of raw.groups){const rows=raw.samples.filter((s:any)=>s.group===g.group),last=rows.at(-1);assert.equal(g.latestSequence,last.id);assert.equal(g.latestAckMs,last.ackMs);assert.ok(Number.isFinite(last.ackMs));assert.deepEqual(g.superseded,rows.filter((s:any)=>s!==last&&s.ackMs===null).map((s:any)=>s.id));assert.deepEqual(g.allSamples,rows);}
    assert.ok(raw.samples.findLast((s:any)=>s.group==='resumed').workerActiveAtInput>0);
    assert.ok(Number.isFinite(raw.groups.find((g:any)=>g.group==='explicit-save').actionAckMs));
    const meets=raw.medianRenderMs<=150&&raw.p95AckMs<=1500&&raw.groups.filter((g:any)=>g.group!=='explicit-save').every((g:any)=>g.latestAckMs<=1500);
    assert.equal(raw.budgetMet,meets);assert.equal(raw.passed,meets);assert.equal(summary.passedBudget,meets);assert.equal(host.passed,meets);
    assert.equal(host.samples,40);assert.equal(host.p95AckMs,raw.p95AckMs);assert.equal(host.medianRenderMs,raw.medianRenderMs);assert.deepEqual(host.groups,raw.groups);currentResults.push(meets);
  }
  const performancePassed=currentResults.every(Boolean);
  assert.equal(report.acceptance.ac1.status,performancePassed?'verified':'blocked');
  if(!performancePassed){assert.equal(report.tasks.find((t:any)=>t.id==='t15').validated,false);assert.equal(report.complete,false);assert.equal(report.workflow.buildApproved,false);assert.equal(report.workflow.finalBuildApprovalNotRequested,true);}
  assert.ok(report.packaging.currentRequalification.archive);assert.match(report.packaging.currentRequalification.sha256,/^[a-f0-9]{64}$/);assert.equal(report.packaging.currentRequalification.testResult,'pass');
  assert.equal(report.performance.measurements.full.passedBudget,false,'Retain the original failed pre-correction record');
});
