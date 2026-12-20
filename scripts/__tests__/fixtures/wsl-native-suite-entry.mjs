/* Copyright (c) Procix Software India. Licensed under the MIT License. */
// Bundled developer fixture only: fixed public policy, fixed observations and
// exact installer/qualification grants. Not a shipped CLI or S3 gateway.
import assert from 'node:assert/strict';
import { createHash,createPublicKey,randomUUID } from 'node:crypto';
import { readFileSync,realpathSync,writeFileSync } from 'node:fs';
import { dirname,join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { spawn } from 'node:child_process';
import { canonicalJson } from '../../../out/design/corpus/canonical.js';
import { WslAdmissionVerifier } from '../../../out/shared/wsl-runtime-admission.js';
import { WslLinuxAnchorStore } from '../../../out/shared/wsl-enrollment.js';
import { WslHostProfileStore } from '../../../out/shared/wsl-host-profiles.js';
import { createWslEnroller } from '../../../out/shared/wsl-enrollment-coordinator.js';
import { openWslBootstrapFloors } from '../../../out/shared/wsl-bootstrap-floors.js';
import { decodeWslHostProbeData } from '../../../out/shared/wsl-host-observation.js';
import { wslBootstrapAdmissionPolicy,wslBootstrapEnvironmentInput } from '../../../out/shared/wsl-bootstrap-policy.js';
import { fingerprintWslEnvironmentV1,fingerprintWslExecutionV1 } from '../../../out/shared/wsl-evidence.js';
import { inventoryWslTools,verifyWslCandidateProjection } from '../../wsl-native-inventory.mjs';
import { wslNativeExecutionSubject,runWslNativeSuite } from '../../wsl-native-suite.mjs';
import { createWslProtectedOwner } from '../../wsl-native-protected-owner.mjs';
import { runtimeInventory } from '../../node-runtime-store.mjs';
import { planWslNativeCases } from '../../wsl-native-case-plan.mjs';

const config=__INSRC_WSL_NATIVE_POLICY__;
const hash=bytes=>createHash('sha256').update(bytes).digest('hex');
const base=dirname(dirname(fileURLToPath(import.meta.url)));
const equal=(a,b)=>assert.equal(canonicalJson(a,1048576),canonicalJson(b,1048576));
assert.equal(process.platform,'linux');assert.equal(process.arch,'x64');assert.equal(process.versions.node,'22.22.1');
assert.equal(process.getuid(),config.intent.selection.linuxUid);assert.equal(process.getuid(),process.geteuid());
assert.equal(process.argv.length,2);assert.equal(process.execArgv.length,0);assert.ok(!process.env.NODE_OPTIONS&&!process.env.NODE_PATH);
const input=JSON.parse(readFileSync(0,'utf8'));
assert.ok(['observe','enroll','run'].includes(input.operation));assert.ok(Object.keys(input).every(k=>['operation','envelope'].includes(k)));
const manifest=JSON.parse(readFileSync(join(base,'harness-manifest.v1.json'),'utf8'));
const verifyHarness=async()=>{
 assert.ok(Array.isArray(manifest)&&manifest.length>0&&manifest.length<10000);
 for(const item of manifest){
  assert.ok(item.path.split('/').every(p=>p&&p!=='.'&&p!=='..')&&!item.path.startsWith('/')&&!item.path.includes('\\'));
  const path=join(base,item.path);assert.equal(realpathSync(path),path);assert.equal(hash(readFileSync(path)),item.sha256);
 }
 assert.equal(hash(readFileSync(config.bootstrapImage)),config.bootstrapSha256);
};
await verifyHarness();
const controlNode=realpathSync(process.execPath);
const controlRuntime=dirname(dirname(controlNode));
assert.equal(controlNode,join(controlRuntime,'bin/node'));
const originalRuntimeInventory=runtimeInventory(config.bootstrapRuntimeRoot);
assert.equal(hash(originalRuntimeInventory),config.runtimeInventorySha256);
if(input.operation==='run'){
 const projected=JSON.parse(originalRuntimeInventory);
 for(const row of projected)if(row[1]==='file')row[2]=(row[2]&0o100)?0o111:0;
 assert.equal(runtimeInventory(controlRuntime),JSON.stringify(projected));
}else assert.equal(controlRuntime,config.bootstrapRuntimeRoot);
const harnessFingerprint=hash(canonicalJson(manifest,1048576));
const fixtureNamespaceDigest=hash(canonicalJson({version:1,domain:'wsl-native-fixtures-v1',namespaceRoot:config.namespaceRoot}));
const bootstrapArtifactDigest=hash(canonicalJson({version:1,domain:'wsl-native-fixture-bootstrap-v1',harnessFingerprint,
 bootstrapSha256:config.bootstrapSha256,runtime:config.runtimeInventorySha256}));
const intent={...config.intent,bootstrapArtifactDigest};
const recordBytes=readFileSync(config.inventoryPath);assert.equal(hash(recordBytes),config.inventorySha256);
const record=JSON.parse(recordBytes);
const admissionPolicy=wslBootstrapAdmissionPolicy(config.bootstrapPolicy);
const subject=wslNativeExecutionSubject(record,{archiveDigest:config.archiveDigest,admissionPolicyDigest:hash(admissionPolicy)});
const selectionContext={kind:'selection',selection:intent.selection};
const expected={profile:config.bootstrapPolicy.linuxProfile,roots:config.roots};
async function native(args,body=''){
 await verifyHarness();
 return await new Promise((accept,reject)=>{
  const child=spawn(config.bootstrapImage,args,{env:{WSL_INTEROP:process.env.WSL_INTEROP??''},stdio:['pipe','pipe','pipe']});
  const output=[[],[]],sizes=[0,0];let failure;
  const timer=setTimeout(()=>{failure=new Error('fixed Windows owner deadline');child.kill('SIGTERM');},20000);
  child.on('error',error=>{failure=error;});child.stdin.on('error',error=>{failure=error;});
  [child.stdout,child.stderr].forEach((stream,i)=>stream.on('data',bytes=>{sizes[i]+=bytes.length;if(sizes[i]>131072){failure=new Error('fixed Windows output bound');child.kill('SIGTERM');}else output[i].push(bytes);}));
  child.once('close',(code,signal)=>{clearTimeout(timer);if(failure||code!==0||signal)reject(failure??new Error('fixed Windows owner failed '+Buffer.concat(output[1]).toString().slice(-2048)));else accept(Buffer.concat(output[0]).toString().trim());});
  child.stdin.end(body);
 });
}
const proposal=Buffer.from(canonicalJson({version:1,user:intent.selection.linuxUser,home:intent.selection.linuxHome,roots:config.roots})).toString('base64');
const b64=value=>Buffer.from(value).toString('base64');
async function observe(){
 return decodeWslHostProbeData(await native(['observe-v1',b64(intent.selection.distributionName),b64(intent.selection.linuxUser),String(intent.selection.linuxUid),'warm',proposal]),selectionContext,expected);
}
let observed=await observe();
function scope(){
 const linux=observed.linux,root=linux.roots.find(r=>r.role==='fixture');
 return {home:linux.home,uid:linux.uid,user:linux.user,bootId:linux.bootId,device:root.device,mountId:root.mountId,filesystemUuid:root.filesystemUuid};
}
const host=new WslHostProfileStore({profile:async(_op,wire)=>native(['profile-v1','warm'],wire)},intent.selection.windowsOwnerSid);
const linux=new WslLinuxAnchorStore({authorize:async intent=>{
 equal(intent,intent);await verifyHarness();return {...scope(),namespaceRoot:config.namespaceRoot,bootstrapArtifactDigest,
  purpose:'qualification',qualification:{harnessFingerprint,fixtureNamespaceDigest}};
}});
const inspectHost=()=>host.execute({version:1,operation:'inspect',profileId:intent.selection.profileId,payload:{enrollmentId:intent.enrollmentId}});
let enrolled=null;
if(input.operation==='run'){
 const current=await inspectHost();assert.ok(!current.recoveryRequired&&current.active);
 const committed=await linux.inspectProfileCommit(intent);equal(committed.commit.binding,current.active);enrolled=current.active;
}
const context=enrolled?{kind:'enrolled',binding:enrolled}:selectionContext;
const floors=await openWslBootstrapFloors(config.cache,scope(),'source',hash(Buffer.from(config.bootstrapPolicy.rootPublicKey,'base64')));
let verifiedProjection;
const verifyCandidate=async()=>{
 verifiedProjection=undefined;
 verifiedProjection=verifyWslCandidateProjection(record.inventory,record.checkout,{runtimeRoot:record.inventory.runtime.root,archiveSha256:record.inventory.runtime.archiveSha256,filesystem:record.inventory.filesystem,
  tools:inventoryWslTools(['/usr/bin','/bin','/usr/sbin','/sbin'])});
};
const verifier=new WslAdmissionVerifier({lane:'source',rootKey:createPublicKey({key:Buffer.from(config.bootstrapPolicy.rootPublicKey,'base64'),format:'der',type:'spki'}),floors:floors.store,
 readCurrentTrust:async()=>readFileSync(config.trustPath,'utf8'),now:Date.now,
 observeCurrent:async()=>{
  floors.recheck();observed=await observe();let anchor=null;
  if(enrolled){
   const h=await inspectHost(),commit=await linux.inspectProfileCommit(intent),reservation=await linux.inspect(intent,null);
   assert.ok(!h.recoveryRequired);equal(h.active,enrolled);equal(commit.commit.binding,enrolled);assert.equal(reservation.phase,'reserved');assert.equal(reservation.record.installationId,enrolled.installationId);
   anchor={purpose:'qualification',installationId:enrolled.installationId,stateRoot:enrolled.stateRoot,harnessFingerprint,fixtureNamespaceDigest};
  }
  return {context,environment:wslBootstrapEnvironmentInput(config.bootstrapPolicy,intent.selection,observed),anchor};
 },
 verifyInstallerArtifact:async digest=>{assert.equal(digest,bootstrapArtifactDigest);await verifyHarness();},
 verifyApplicationArtifact:async(value,binding)=>{equal(value,subject);equal(binding,enrolled);await verifyHarness();await verifyCandidate();},
});
try{
 const environment=wslBootstrapEnvironmentInput(config.bootstrapPolicy,intent.selection,observed);
 let result;
 if(input.operation==='observe'){
  result={phase:'observed',bootstrapArtifactDigest,harnessFingerprint,fixtureNamespaceDigest,subject,
   artifactFingerprint:fingerprintWslExecutionV1(subject).fingerprint,environmentFingerprint:fingerprintWslEnvironmentV1(environment).fingerprint,
   admissionPolicyDigest:hash(admissionPolicy),context,environment,plan:planWslNativeCases(record)};
 }else if(input.operation==='enroll'){
  const admission={role:'installer',operation:'enroll',context,policy:admissionPolicy,envelope:input.envelope,bootstrapArtifactDigest};
  const binding=await createWslEnroller({host,linux,authorize:async()=>{await verifier.verify(admission);}})(intent,new AbortController().signal);
  result={phase:'enrolled',binding,harnessFingerprint,fixtureNamespaceDigest};
 }else{
  const request={role:'qualification',operation:'control',context,policy:admissionPolicy,envelope:input.envelope,subject};
  const owner=createWslProtectedOwner({verifiedProjection:()=>verifiedProjection,verifyHarness,
   verifySettlement:async()=> (await verifier.verify(request)).validUntil,
   verifyAuthority:async decision=>{
    assert.ok(Date.now()<decision.validUntil);floors.recheck();
    // Keep the actual committed host context live between bounded cases. The
    // full verifier remeasures both owners and the candidate before/after suite.
    const current=await inspectHost();assert.ok(!current.recoveryRequired);equal(current.active,enrolled);
   }});
  const timings=[];
  try{
   result=await runWslNativeSuite({verifier,request,record,owner,onTiming:timing=>timings.push(timing)});
  }
  finally{
   try{await owner.abort();}
   finally{process.stderr.write('QUALIFICATION_SUITE_TIMING '+JSON.stringify(timings)+'\n');}
  }
 }
 if(input.operation==='run'){
  const output=join(config.work,'native-result-'+randomUUID()+'.json'),bytes=JSON.stringify(result);
  writeFileSync(output,bytes,{flag:'wx',mode:0o600});
  process.stdout.write(JSON.stringify({qualification:false,phase:result.phase,output,sha256:hash(bytes),caseCount:result.results.length,
   deletionConfirmed:result.settlement?.deletionConfirmed===true,terminalEvidenceSha256:result.settlement?.terminalEvidenceSha256}));
 }else process.stdout.write(JSON.stringify({qualification:false,...result}));
}finally{floors.close();}
