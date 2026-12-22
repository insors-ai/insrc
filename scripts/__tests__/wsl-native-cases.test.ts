/* Copyright (c) Procix Software India. Licensed under the MIT License. */
import assert from 'node:assert/strict';
import test from 'node:test';
import { existsSync, readFileSync, realpathSync } from 'node:fs';
import { chmodSync, copyFileSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createHash, createPrivateKey, createPublicKey, sign, verify } from 'node:crypto';
import { spawnSync } from 'node:child_process';
import { resolve } from 'node:path';
const {planWslNativeCases}=await import(new URL('../wsl-native-case-plan.mjs',import.meta.url).href);
const {runWslNativeSuite,wslNativeExecutionSubject}=await import(new URL('../wsl-native-suite.mjs',import.meta.url).href);
const {verifyWslCredentialOverwrite}=await import(new URL('../wsl-native-operations.mjs',import.meta.url).href);
const {WslAdmissionVerifier,wslAuthoritySigningBytes}=await import(new URL('../../out/shared/wsl-runtime-admission.js',import.meta.url).href);
const {WslAdmissionFloorStore}=await import(new URL('../../out/shared/wsl-floor-store.js',import.meta.url).href);
const {fingerprintWslExecutionV1}=await import(new URL('../../out/shared/wsl-evidence.js',import.meta.url).href);
const {canonicalJson}=await import(new URL('../../out/design/corpus/canonical.js',import.meta.url).href);
const source='docs/epics/deliver-native-windows-daemon-E20261206b96c4010/evidence/s1-t10-native-candidate-inventory-2026-12-08.json';
const record=()=>JSON.parse(readFileSync(source,'utf8'));

test('Credential qualification verifies overwrite and cleans up partial writes without exposing values',async()=>{
 for(const outcome of ['success','create-rejected','overwrite-rejected','cleanup-unconfirmed',
  'delete-rejected','readback-rejected','session-lost']){
  let value:string|null=null;
  let deletions=0,sessionChecks=0,reads=0;
  const writes:string[]=[];
  const keys=new Set<string>();
  const sdk={
   async getPassword(service:string,account:string){
    keys.add(service+'/'+account);
    if(++reads===3&&outcome==='readback-rejected')throw new Error(value??'');
    return value;
   },
   async setPassword(service:string,account:string,secret:string){
    keys.add(service+'/'+account);writes.push(secret);value=secret;
    if((outcome==='create-rejected'&&writes.length===1)||
       (['overwrite-rejected','cleanup-unconfirmed'].includes(outcome)&&writes.length===2))throw new Error(secret);
   },
   async deletePassword(service:string,account:string){
    keys.add(service+'/'+account);
    deletions++;
    if(outcome==='cleanup-unconfirmed'||(outcome==='delete-rejected'&&deletions===1))throw new Error(value??'');
    value=null;return true;
   },
  };
  if(outcome==='success'){
   assert.equal(await verifyWslCredentialOverwrite(sdk,async()=>{}),'synthetic-overwrite-and-deletion-confirmed');
   assert.equal(writes.length,2);assert.notEqual(writes[0],writes[1]);
  }else{
   await assert.rejects(verifyWslCredentialOverwrite(sdk,async()=>{
    if(++sessionChecks>=2&&outcome==='session-lost')throw new Error(value??'');
   }),(error:Error)=>{
    assert.match(error.message,['cleanup-unconfirmed','session-lost'].includes(outcome)?/cleanup unconfirmed$/:/cleanup confirmed$/);
    assert.ok(writes.every(secret=>!error.message.includes(secret)));
    return true;
   });
  }
  assert.equal(keys.size,1);
  if(!['cleanup-unconfirmed','session-lost'].includes(outcome))assert.equal(value,null);
  if(outcome==='delete-rejected')assert.equal(deletions,2);
  if(outcome==='session-lost'){assert.equal(deletions,0);assert.equal(writes.length,1);}
 }
});

test('Native case policy accounts for every measured runtime artifact and all shipped grammar versions',()=>{
 const input=record(),plan=planWslNativeCases(input);
 assert.equal(plan.coverage.length,input.inventory.natives.length);
 assert.ok(plan.coverage.filter((f:{kind:string})=>f.kind==='runtime').every((f:{cases:string[]})=>f.cases.length>0));
 for(const operation of ['parser','lmdb','lance','duckdb','flock','credential','watcher','canvas','sharp','msgpackr','onnx-load','oracle-load','helper-load'])assert.ok(plan.cases.some((c:{operation:string})=>c.operation===operation),operation);
 for(const p of input.inventory.packages.filter((p:{name:string})=>p.name.startsWith('tree-sitter-')||p.name==='@derekstride/tree-sitter-sql'))assert.ok(plan.cases.some((c:{operation:string;package:string})=>c.operation==='parser'&&c.package===p.path),p.path);
 assert.deepEqual(plan,planWslNativeCases(input));
});

test('Unknown added native components unsupported bytes and missing required packages cannot inherit a pass',()=>{
 const input=record();input.inventory.packages.push({path:'node_modules/new-native',name:'new-native',version:'1.0.0'});
 const native=structuredClone(input.inventory.natives.find((f:{candidate:boolean})=>f.candidate));native.path='node_modules/new-native/new.node';native.package='node_modules/new-native';input.inventory.natives.push(native);
 assert.throws(()=>planWslNativeCases(input),/undeclared native component/);
 const missing=record();missing.inventory.packages=missing.inventory.packages.filter((p:{name:string})=>p.name!=='keytar');assert.throws(()=>planWslNativeCases(missing),/required package keytar/);
 const bad=record();bad.inventory.natives.find((f:{candidate:boolean})=>f.candidate).compatible=false;assert.throws(()=>planWslNativeCases(bad),/unsupported candidate ELF/);
 const escape=record();escape.inventory.natives[0].path='../outside.node';assert.throws(()=>planWslNativeCases(escape),/relative path/);
 const inherited=record();const helper=structuredClone(inherited.inventory.natives.find((f:{package:string|null;candidate:boolean})=>f.package===null&&f.candidate));helper.path='constructor';inherited.inventory.natives.push(helper);
 assert.throws(()=>planWslNativeCases(inherited),/undeclared shipped helper/);
});

test('Native execution subject excludes case identities but binds code runtime compiler and policy bytes',()=>{
 const input=record(),options={archiveDigest:'a'.repeat(64),admissionPolicyDigest:'b'.repeat(64)},subject=wslNativeExecutionSubject(input,options);
 assert.ok(fingerprintWslExecutionV1(subject).fingerprint);
 const moved=structuredClone(input);moved.work='/different-fixture';moved.controllerRunId='different-run';moved.cleanup={actorsClosed:false};
 assert.deepEqual(wslNativeExecutionSubject(moved,options),subject);
 moved.inventory.trees.native='c'.repeat(64);assert.notDeepEqual(wslNativeExecutionSubject(moved,options),subject);
 const dependency=record();dependency.inventory.trees.dependencies='d'.repeat(64);assert.notDeepEqual(wslNativeExecutionSubject(dependency,options),subject);
});

function authority(t:test.TestContext){
 const vectors=JSON.parse(readFileSync('src/assets/wsl/wsl-authority-v1.vectors.json','utf8'));
 const directory=mkdtempSync(join(realpathSync(tmpdir()),'insrc-native-suite-auth-'));chmodSync(directory,0o700);t.after(()=>rmSync(directory,{recursive:true,force:true}));
 const floors=new WslAdmissionFloorStore(directory,'source',vectors.authorityId);floors.initializeNew();
 const data=record(),subject=wslNativeExecutionSubject(data,{archiveDigest:'a'.repeat(64),admissionPolicyDigest:vectors.policyDigest});
 const body=structuredClone(vectors.grants.qualification.body);body.payload.artifactFingerprint=fingerprintWslExecutionV1(subject).fingerprint;
 const seed=createHash('sha256').update('insrc WSL test-only qualification').digest();
 const key=createPrivateKey({key:Buffer.concat([Buffer.from('302e020100300506032b657004220420','hex'),seed]),format:'der',type:'pkcs8'});
 const envelope=canonicalJson({payload:Buffer.from(canonicalJson(body)).toString('base64'),signature:sign(null,wslAuthoritySigningBytes('qualification',body),key).toString('base64')});
 const binding=vectors.context.qualification.binding;
 const observation={context:vectors.context.qualification,environment:vectors.environment,anchor:{purpose:'qualification',installationId:binding.installationId,stateRoot:binding.stateRoot,harnessFingerprint:vectors.harnessFingerprint,fixtureNamespaceDigest:vectors.fixtureNamespaceDigest}};
 const verifier=new WslAdmissionVerifier({lane:'source',rootKey:createPublicKey({key:Buffer.from(vectors.publicKeys.root,'base64'),format:'der',type:'spki'}),floors,
  readCurrentTrust:async()=>vectors.trust.wire,observeCurrent:async()=>observation,verifyInstallerArtifact:async()=>{throw new Error('not an installer test');},verifyApplicationArtifact:async()=>{},now:()=>vectors.now});
 return {verifier,record:data,request:{role:'qualification',operation:'control',context:observation.context,policy:vectors.policy,envelope,subject}};
}

test('Genuine qualification signature and candidate subject precede fixture creation and native calls',async t=>{
 const auth=authority(t);let effects=0;
 const owner={verifyHarness:async()=>{},open:async()=>{effects++;return {};},recheck:async()=>{},run:async()=>{effects++;},close:async()=>({actorsClosed:true,fixtureClosed:true})};
 const invalid=JSON.parse(auth.request.envelope);invalid.signature=Buffer.alloc(64).toString('base64');
 await assert.rejects(runWslNativeSuite({...auth,request:{...auth.request,envelope:canonicalJson(invalid)},owner}));
 assert.equal(effects,0);
 const changed=structuredClone(auth.record);changed.inventory.trees.native='d'.repeat(64);
 await assert.rejects(runWslNativeSuite({...auth,record:changed,owner}),/subject mismatch/);assert.equal(effects,0);
 await assert.rejects(runWslNativeSuite({...auth,request:{...auth.request,role:'production'},owner}),/qualification owner/);assert.equal(effects,0);
});

test('Suite accounting refuses missing failed or unclosed cases without relabeling them as qualification',async t=>{
 const auth=authority(t);let calls=0,closed=0;
 const owner={verifyHarness:async()=>{},open:async(root:string)=>({root}),recheck:async()=>{},run:async(definition:{id:string;operation:string})=>{calls++;return {id:definition.id,operation:definition.operation};},close:async()=>{closed++;return {actorsClosed:true,fixtureClosed:true};}};
 const simulated=await runWslNativeSuite({...auth,owner});assert.equal(simulated.phase,'passed');assert.equal(simulated.qualification,false);assert.equal(calls,simulated.plan.cases.length);assert.equal(closed,1);
 const failed=await runWslNativeSuite({...auth,owner:{...owner,run:async()=>{throw new Error('missing native prerequisite');}}});assert.equal(failed.phase,'unavailable');assert.equal(failed.results[0].result,'fail');assert.equal(closed,2);
 await assert.rejects(runWslNativeSuite({...auth,owner:{...owner,close:async()=>({actorsClosed:false,fixtureClosed:true})}}),/closure unavailable/);
});

test('Protected suite settles complete evidence only after native actor closure',async t=>{
 const auth=authority(t),events:string[]=[];
 const owner={
  verifyHarness:async()=>{events.push('verify');},
  open:async()=>({}),recheck:async()=>{},
  run:async(definition:{id:string;operation:string})=>({id:definition.id,operation:definition.operation}),
  close:async()=>{events.push('actors-closed');return {actorsClosed:true,fixtureClosed:true};},
  settle:async(_scope:object,evidence:{version:number;phase:string;fixtureDisposition:string;results:unknown[];plan:{cases:unknown[]}})=>{
   events.push('settle');
   assert.equal(evidence.version,2);
   assert.equal(evidence.phase,'pre-disposal');
   assert.equal(evidence.fixtureDisposition,'retained-for-export');
   assert.equal(evidence.results.length,evidence.plan.cases.length);
   return {deletionConfirmed:true};
  },
 };
 const passed=await runWslNativeSuite({...auth,owner});
 assert.equal(passed.phase,'passed');
 assert.equal(passed.fixtureDisposition,'verified-disposed');
 assert.deepEqual(events,['verify','actors-closed','verify','settle']);
 events.length=0;
 const failed=await runWslNativeSuite({...auth,owner:{...owner,run:async()=>{throw new Error('case unavailable');}}});
 assert.equal(failed.phase,'unavailable');
 assert.equal(failed.fixtureDisposition,'retained-for-export');
 assert.deepEqual(events,['verify','actors-closed','verify']);
});

test('Private native owner performs real parser and flock operations and proves exact child closure',{
 skip:process.platform!=='linux'||process.arch!=='x64',
},t=>{
 const root=mkdtempSync(join(tmpdir(),'insrc-native-owner-'));chmodSync(root,0o700);t.after(()=>rmSync(root,{recursive:true,force:true}));
 const worker=resolve('scripts/__tests__/fixtures/wsl-native-case-worker.mjs');
 const workerSha256=createHash('sha256').update(readFileSync(worker)).digest('hex');
 const definitions=[
  {id:'parser-proof',operation:'parser',package:'node_modules/tree-sitter-javascript',variant:'default',sample:'const value = 1;'},
  {id:'flock-proof',operation:'flock',package:'node_modules/fs-ext'},
  {id:'native-only-package',operation:'addon-load',package:'node_modules/@duckdb/node-bindings-linux-x64',file:'node_modules/@duckdb/node-bindings-linux-x64/duckdb.node'},
  {id:'parser-failure',operation:'parser',package:'node_modules/tree-sitter-javascript',variant:'default',sample:'function {'},
 ];
 for(const definition of definitions){
  const directory=mkdtempSync(join(root,'case-'));chmodSync(directory,0o700);
  const paths=['node_modules/tree-sitter/build/Release/tree_sitter_runtime_binding.node','node_modules/tree-sitter-javascript/prebuilds/linux-x64/tree-sitter-javascript.node','node_modules/fs-ext/build/Release/fs_ext.node','node_modules/@duckdb/node-bindings-linux-x64/duckdb.node'];
  const nativePins=paths.map(path=>({path,sha256:createHash('sha256').update(readFileSync(path)).digest('hex')}));
  const child=spawnSync('/usr/bin/python3',['-I','-S','-B','scripts/__tests__/fixtures/wsl-native-case-owner.py'],{
   input:JSON.stringify({node:process.execPath,candidate:process.cwd(),directory,definition,nativePins,workerSha256}),
   env:{PATH:'/usr/bin:/bin'},encoding:'utf8',timeout:45000,maxBuffer:65536,
  });
  assert.ifError(child.error);assert.equal(child.signal,null);assert.equal(child.status,definition.id==='parser-failure'?2:0,child.stdout+'\n'+child.stderr);
  const receipt=JSON.parse(child.stdout);assert.equal(receipt.actorsClosed,true);assert.equal(receipt.kernelNoChildren,true);
  if(definition.id==='parser-failure')assert.equal(receipt.phase,'unavailable');
  else{assert.equal(receipt.observed.id,definition.id);assert.ok(receipt.observed.nativeLoads.length>0);assert.ok(receipt.observed.libraries.length>0);}
 }
});

test('Private Secret Service confirms real credential overwrite and service closure',{
 skip:process.platform!=='linux'||process.arch!=='x64'||
  ['/usr/bin/dbus-daemon','/usr/bin/dbus-send','/usr/bin/gnome-keyring-daemon'].some(path=>!existsSync(path)),
},t=>{
 const directory=mkdtempSync(join(tmpdir(),'insrc-native-secret-service-'));
 chmodSync(directory,0o700);t.after(()=>rmSync(directory,{recursive:true,force:true}));
 const digest=(path:string)=>createHash('sha256').update(readFileSync(path)).digest('hex');
 const path='node_modules/keytar/build/Release/keytar.node';
 const run=(base:string,packagePath:string,candidate=process.cwd())=>spawnSync('/usr/bin/python3',['-I','-S','-B','scripts/__tests__/fixtures/wsl-native-case-owner.py'],{
  input:JSON.stringify({
   node:process.execPath,candidate,directory:base,
   definition:{id:'credential-overwrite',operation:'credential',package:packagePath},
   nativePins:[{path,sha256:digest(join(candidate,path))}],
   workerSha256:digest('scripts/__tests__/fixtures/wsl-native-case-worker.mjs'),
  }),
  env:{PATH:'/usr/bin:/bin'},encoding:'utf8',timeout:45000,maxBuffer:65536,
 });
 const child=run(directory,'node_modules/keytar');
 assert.ifError(child.error);assert.equal(child.status,0,child.stdout+'\n'+child.stderr);
 const receipt=JSON.parse(child.stdout);
 assert.equal(receipt.observed.credential,'synthetic-overwrite-and-deletion-confirmed');
 assert.equal(receipt.actorsClosed,true);assert.equal(receipt.kernelNoChildren,true);
 assert.ok(!/synthetic-(?:create|update)-/.test(child.stdout+child.stderr));
 const failed=mkdtempSync(join(directory,'failed-'));chmodSync(failed,0o700);
 const failedChild=run(failed,'node_modules/insrc-missing-credential-fixture');
 assert.ifError(failedChild.error);assert.equal(failedChild.status,2,failedChild.stderr);
 const failure=JSON.parse(failedChild.stdout);
 assert.equal(failure.credentialCleanup,'unconfirmed');
 assert.equal(failure.actorsClosed,true);assert.equal(failure.kernelNoChildren,true);
 assert.equal(failure.logs.find((actor:{name:string})=>actor.name==='operation').stderr,null);
 const candidate=mkdtempSync(join(directory,'interruption-candidate-'));
 const addon=join(candidate,path);
 mkdirSync(join(addon,'..'),{recursive:true});
 copyFileSync(path,addon);
 writeFileSync(join(candidate,'package.json'),'{}');
 writeFileSync(join(candidate,'credential-fault.cjs'),`
  const sdk=require('./node_modules/keytar/build/Release/keytar.node');
  module.exports={...sdk,async setPassword(service,account,value){
   await sdk.setPassword(service,account,value);
   process.stderr.write('Error: credential fixture failed at create; cleanup confirmed\\n'+value+'\\n');
   process.exit(19);
  },async deletePassword(service,account){
   await sdk.deletePassword(service,account);
   throw new Error('synthetic rejection after deletion');
  }};
 `);
 const interrupted=mkdtempSync(join(directory,'interrupted-'));chmodSync(interrupted,0o700);
 const interruptedChild=run(interrupted,'credential-fault.cjs',candidate);
 assert.ifError(interruptedChild.error);assert.equal(interruptedChild.status,2,interruptedChild.stderr);
 const stopped=JSON.parse(interruptedChild.stdout);
 assert.equal(stopped.credentialCleanup,'confirmed',interruptedChild.stdout);
 assert.equal(stopped.actorsClosed,true);assert.equal(stopped.kernelNoChildren,true);
 assert.ok(stopped.logs.some((actor:{name:string})=>actor.name==='credential-recovery'));
 assert.ok(stopped.logs.every((actor:{stdout:unknown;stderr:unknown;stdoutSha256:unknown;stderrSha256:unknown})=>
  actor.stdout===null&&actor.stderr===null&&actor.stdoutSha256===null&&actor.stderrSha256===null));
 assert.ok(!interruptedChild.stdout.includes('synthetic-create-'));
});

test('Changed native bytes are refused before dlopen and the private owner still proves closure',{
 skip:process.platform!=='linux'||process.arch!=='x64',
},t=>{
 const root=mkdtempSync(join(tmpdir(),'insrc-native-drift-'));chmodSync(root,0o700);t.after(()=>rmSync(root,{recursive:true,force:true}));
 const directory=mkdtempSync(join(root,'case-'));chmodSync(directory,0o700);
 const bytes=readFileSync('node_modules/fs-ext/build/Release/fs_ext.node');const expected=createHash('sha256').update(bytes).digest('hex');
 bytes[0]=bytes[0]!^1;writeFileSync(join(root,'fixture.node'),bytes,{mode:0o600});
 const workerSha256=createHash('sha256').update(readFileSync('scripts/__tests__/fixtures/wsl-native-case-worker.mjs')).digest('hex');
 const child=spawnSync('/usr/bin/python3',['-I','-S','-B','scripts/__tests__/fixtures/wsl-native-case-owner.py'],{
  input:JSON.stringify({node:process.execPath,candidate:root,directory,workerSha256,nativePins:[{path:'fixture.node',sha256:expected}],definition:{id:'changed-native',operation:'addon-load',file:'fixture.node'}}),
  env:{PATH:'/usr/bin:/bin'},encoding:'utf8',timeout:45000,maxBuffer:65536,
 });
 assert.ifError(child.error);assert.equal(child.signal,null);assert.equal(child.status,2);
 const receipt=JSON.parse(child.stdout);assert.match(receipt.error,/native byte drift/);assert.equal(receipt.actorsClosed,true);assert.equal(receipt.kernelNoChildren,true);
});

test('Recorded WSL native suite binds genuine isolated authority every required case and exact owned closure',()=>{
 const directory='docs/epics/deliver-native-windows-daemon-E20261206b96c4010/evidence';
 const proof=JSON.parse(readFileSync(join(directory,'s1-t11-native-development-2026-12-08.json'),'utf8'));
 const digest=(bytes:Uint8Array)=>createHash('sha256').update(bytes).digest('hex');
 assert.equal(proof.qualification,false);
 for(const [path,expected] of Object.entries(proof.sourceHashes)){
  const retained=['scripts/wsl-native-operations.mjs','scripts/__tests__/fixtures/wsl-native-case-owner.py','scripts/__tests__/fixtures/wsl-native-case-worker.mjs',
   'scripts/__tests__/fixtures/wsl-native-suite-entry.mjs','scripts/wsl-native-suite.mjs','scripts/package-wsl-native-fixture.mjs'].includes(path)
   ?join(directory,'s1-t11-frozen-source',path.split('/').at(-1)!):path;
  assert.equal(digest(readFileSync(retained)),expected,retained);
 }
 const bytes=readFileSync(join(directory,proof.resultFile));assert.equal(digest(bytes),proof.resultSha256);const actual=JSON.parse(bytes.toString());
 const inventoryBytes=readFileSync(join(directory,proof.inventoryFile));assert.equal(digest(inventoryBytes),proof.inventorySha256);const input=JSON.parse(inventoryBytes.toString());
 assert.equal(digest(readFileSync(join(directory,proof.driverFile))),proof.driverSha256);
 assert.equal(actual.qualification,false);assert.equal(actual.phase,'passed');assert.equal(actual.sourceCommit,proof.candidateSourceCommit);
 assert.deepEqual(actual.plan,planWslNativeCases(input));assert.equal(actual.plan.coverage.length,185);assert.equal(input.inventory.packages.length,682);
 assert.equal(actual.plan.coverage.filter((c:{kind:string})=>c.kind==='runtime').length,52);
 assert.equal(actual.plan.coverage.filter((c:{kind:string})=>c.kind==='measured-non-runtime').length,133);
 assert.equal(actual.plan.cases.length,70);assert.equal(actual.results.length,70);
 assert.deepEqual(actual.results.map((r:{id:string})=>r.id),actual.plan.cases.map((c:{id:string})=>c.id));
 assert.ok(actual.results.every((r:{result:string;observed:{id:string;observed:string};id:string})=>r.result==='pass'&&r.observed.id===r.id&&r.observed.observed==='completed'));
 for(const operation of proof.expected.requiredOperations)assert.ok(actual.results.some((r:{observed:{operation:string}})=>r.observed.operation===operation),operation);
 assert.equal(actual.results.find((r:{observed:{operation:string}})=>r.observed.operation==='credential').observed.credential,'synthetic-crud-deletion-confirmed');
 assert.equal(actual.closure.actorsClosed,true);assert.equal(actual.closure.fixtureClosed,true);assert.equal(actual.closure.disposition,'retained-private-fixtures');
 assert.equal(actual.closure.receipts.length,70);assert.ok(actual.closure.receipts.every((r:{actorsClosed:boolean;kernelNoChildren:boolean})=>r.actorsClosed&&r.kernelNoChildren));
 for(const stage of [proof.enrollment,proof.run]){
  assert.equal(stage.dispatch.jobId,stage.run.jobId);assert.equal(stage.run.execution.exitCode,0);
  assert.equal(stage.closed.actorsClosed,true);assert.equal(stage.closed.kernelNoChildren,true);assert.deepEqual(stage.closed.adoptedClosed,[]);
 }
 assert.equal(proof.run.closed.result.sha256,proof.resultSha256);assert.equal(proof.run.closed.result.phase,'passed');
 assert.equal(proof.export.dispatch.jobId,proof.export.jobId);assert.equal(proof.export.resultSha256,proof.resultSha256);
 const root=createPublicKey({key:Buffer.from(proof.publicConfig.bootstrapPolicy.rootPublicKey,'base64'),type:'spki',format:'der'});
 const trustWire=JSON.parse(proof.trustEnvelope),trust=JSON.parse(Buffer.from(trustWire.payload,'base64').toString());
 assert.ok(verify(null,wslAuthoritySigningBytes('trust',trust),root,Buffer.from(trustWire.signature,'base64')));
 const grantWire=JSON.parse(proof.request.envelope),grant=JSON.parse(Buffer.from(grantWire.payload,'base64').toString());
 const roleKey=createPublicKey({key:Buffer.from(trust.roles.qualification.publicKey,'base64'),type:'spki',format:'der'});
 assert.ok(verify(null,wslAuthoritySigningBytes('qualification',grant),roleKey,Buffer.from(grantWire.signature,'base64')));
 assert.equal(proof.request.operation,'run');assert.equal(grant.context.kind,'enrolled');
 assert.deepEqual(grant.context.binding,proof.enrollment.closed.result.binding);
 assert.equal(grant.payload.harnessFingerprint,proof.harness.harnessFingerprint);assert.equal(grant.payload.fixtureNamespaceDigest,proof.harness.fixtureNamespaceDigest);
 assert.equal(grant.payload.installationId,grant.context.binding.installationId);
 const measured=wslNativeExecutionSubject(input,{archiveDigest:proof.observation.subject.archiveDigest,admissionPolicyDigest:proof.observation.admissionPolicyDigest});
 assert.equal(grant.payload.artifactFingerprint,fingerprintWslExecutionV1(measured).fingerprint);
 assert.equal(grant.payload.environmentFingerprint,proof.observation.environmentFingerprint);
 assert.ok(proof.run.run.windowsUtcMs>=trust.notBefore&&proof.run.run.windowsUtcMs<trust.expiresAt);
});
