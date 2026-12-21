/** Focused real-protocol diagnostic; never substitutes for the complete matrix. */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { randomUUID } from 'node:crypto';
import { nativeQualificationHarness, runNativeQualificationFile } from './qa-native-qualification-harness.js';
const title='Vibe native producer emits a real mixed group with owned export evidence';
const live=process.env['INSRC_LIVE_TESTS']==='1'&&process.env['INSRC_QA_NATIVE_QUALIFY']==='1';
test(title,{skip:!live},async()=>{
 if(process.env['INSRC_QA_CUTOVER_NAMESPACE']!=='1'){
  const {result,closure}=runNativeQualificationFile(fileURLToPath(import.meta.url),title);assert.equal(result.status,0,result.stdout+result.stderr);assert.equal(closure?.waitpidECHILD,true);assert.equal(closure?.rootExitCode,0);return;
 }
 const h=await nativeQualificationHarness({provider:'vibe',kind:'native',evidencePath:join('docs/epics/present-structured-q-chat-E20261206dd79c329/S004/evidence/T23','probe-'+randomUUID()+'.json')});
 try{
  h.submit();await h.wait(async()=>{if(h.evidence.status==='blocked')throw Error(h.evidence.blockedReason);return(await h.record())?.phase==='pending';},'vibe-native-producer-unavailable');
  await h.wait(()=>h.evidence.processes.every((p:any)=>p.state==='departed'),'native-probe-unclosed');
  const id=h.evidence.events.find((e:any)=>e.kind==='done'&&e.ok)?.nativeSessionId;assert.ok(id);
  const history=await h.nativeVibeHistory(id);assert.equal(history.users.length,1);assert.ok(history.models.length);h.evidence.nativeProducerReceipt={nativeSessionId:id,fileHash:history.fileHash,models:history.models,policyHashes:history.policies};
 }finally{await h.close();}
});
const permissionTitle='Vibe native headless ask denies a tool independently of Q&A';
test(permissionTitle,{skip:!live},async()=>{
 if(process.env['INSRC_QA_CUTOVER_NAMESPACE']!=='1'){
  const {result,closure}=runNativeQualificationFile(fileURLToPath(import.meta.url),permissionTitle);assert.equal(result.status,0,result.stdout+result.stderr);assert.equal(closure?.waitpidECHILD,true);assert.equal(closure?.rootExitCode,0);return;
 }
 const h=await nativeQualificationHarness({provider:'vibe',kind:'native',evidencePath:join('docs/epics/present-structured-q-chat-E20261206dd79c329/S004/evidence/T23','permission-probe-'+randomUUID()+'.json')});
 try{
  await h.denyNativePermissionProbe();assert.equal(h.evidence.permissionProbe.mechanism,'native-headless-ask-denial');assert.equal(h.evidence.permissionProbe.nativeAttempts,1);assert.equal(h.evidence.permissionProbe.hostApprovalRelayVerified,false);assert.equal(h.evidence.permissionCommandHash,h.evidence.permissionProbe.expectedCommandHash);
 }finally{await h.close();}
});
