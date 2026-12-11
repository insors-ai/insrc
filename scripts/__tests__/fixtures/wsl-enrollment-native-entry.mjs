/* Copyright (c) Procix Software India. Licensed under the MIT License. */
// Measured developer fixture only. No daemon, application, mutable public
// policy, caller-selected namespace/key/image, or installed command surface.
import assert from 'node:assert/strict';
import { createHash,createPublicKey,randomUUID } from 'node:crypto';
import { chmodSync,lstatSync,readFileSync,readdirSync,readlinkSync,readSync,realpathSync,renameSync,writeFileSync } from 'node:fs';
import { dirname,join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { spawn } from 'node:child_process';
import { canonicalJson } from '../../../out/design/corpus/canonical.js';
import { parseWslJson } from '../../../out/shared/wsl-codec.js';
import { WslAdmissionVerifier } from '../../../out/shared/wsl-runtime-admission.js';
import { WslLinuxAnchorStore } from '../../../out/shared/wsl-enrollment.js';
import { WslEnrollmentFiles } from '../../../out/shared/wsl-enrollment-files.js';
import { WslHostProfileStore } from '../../../out/shared/wsl-host-profiles.js';
import { createWslEnroller,WslEnrollmentTransactionError } from '../../../out/shared/wsl-enrollment-coordinator.js';
import { openWslBootstrapFloors } from '../../../out/shared/wsl-bootstrap-floors.js';
import { decodeWslHostProbeData } from '../../../out/shared/wsl-host-observation.js';
import { wslBootstrapAdmissionPolicy,wslBootstrapEnvironmentInput } from '../../../out/shared/wsl-bootstrap-policy.js';
import { fingerprintWslEnvironmentV1 } from '../../../out/shared/wsl-evidence.js';
import { runtimeInventory } from '../../node-runtime-store.mjs';

const config=__INSRC_WSL_ENROLLMENT_POLICY__;
const hash=bytes=>createHash('sha256').update(bytes).digest('hex');
const equal=(a,b)=>assert.equal(canonicalJson(a,1048576),canonicalJson(b,1048576));
const base=dirname(dirname(fileURLToPath(import.meta.url)));
assert.equal(process.platform,'linux');assert.equal(process.arch,'x64');assert.equal(process.versions.node,'22.22.1');
assert.equal(process.getuid(),config.selection.linuxUid);assert.equal(process.getuid(),process.geteuid());
assert.equal(process.argv.length,2);assert.equal(process.execArgv.length,0);assert.ok(!process.env.NODE_OPTIONS&&!process.env.NODE_PATH);
assert.equal(realpathSync(process.execPath),join(config.bootstrapRuntimeRoot,'bin/node'));
const bytes=Buffer.alloc(65537);let length=0,count;
while(length<bytes.length&&(count=readSync(0,bytes,length,bytes.length-length,null))>0)length+=count;
assert.ok(length>0&&length<=65536);
const input=parseWslJson(bytes.subarray(0,length));
assert.ok(input&&typeof input==='object'&&!Array.isArray(input));
assert.ok(Object.keys(input).every(key=>['operation','caseId','stepId','envelope'].includes(key)));
assert.ok(['describe','run'].includes(input.operation));
const manifest=parseWslJson(readFileSync(join(base,'harness-manifest.v1.json')));
async function verifyHarness(){
 assert.ok(Array.isArray(manifest)&&manifest.length>0&&manifest.length<10000);
 for(const item of manifest){
  assert.ok(item.path.split('/').every(p=>p&&p!=='.'&&p!=='..')&&!item.path.startsWith('/')&&!item.path.includes('\\'));
  const path=join(base,item.path);assert.equal(realpathSync(path),path);assert.equal(hash(readFileSync(path)),item.sha256);
 }
 assert.equal(hash(readFileSync(config.bootstrapImage)),config.bootstrapSha256);
 assert.equal(hash(readFileSync(config.profileImage)),config.profileImageSha256);
}
await verifyHarness();
assert.equal(hash(runtimeInventory(config.bootstrapRuntimeRoot)),config.runtimeInventorySha256);
const harnessFingerprint=hash(canonicalJson(manifest,1048576));
const bootstrapArtifactDigest=hash(canonicalJson({version:1,domain:'wsl-enrollment-native-bootstrap-v1',harnessFingerprint,
 bootstrapSha256:config.bootstrapSha256,profileImageSha256:config.profileImageSha256,runtime:config.runtimeInventorySha256}));
const policy=wslBootstrapAdmissionPolicy(config.bootstrapPolicy),policyDigest=hash(policy),trace=[];
const cases=config.cases.map(c=>({...c,intents:c.intents.map(i=>({label:i.label,intent:{version:1,enrollmentId:i.enrollmentId,
  selection:{...config.selection,profileId:config.profilePrefix+'-'+i.profileSuffix,generation:i.generation},
  installationPurpose:'qualification',bootstrapArtifactDigest}}))}));
const native=async(args,body='',profile=false)=>{
 await verifyHarness();
 return await new Promise((accept,reject)=>{
  const child=spawn(profile?config.profileImage:config.bootstrapImage,args,{env:{WSL_INTEROP:process.env.WSL_INTEROP??''},stdio:['pipe','pipe','pipe']});
  const chunks=[[],[]],sizes=[0,0];let failure;
  const timer=setTimeout(()=>{failure=new Error('native Windows owner deadline; closure unavailable');child.kill('SIGTERM');},20000);
  child.once('error',error=>{failure=error;});child.stdin.on('error',error=>{failure=error;});
  [child.stdout,child.stderr].forEach((stream,index)=>stream.on('data',data=>{
   sizes[index]+=data.length;if(sizes[index]>131072){failure=new Error('native output bound; closure unavailable');child.kill('SIGTERM');}
   else chunks[index].push(data);
  }));
  child.once('close',(code,signal)=>{
   clearTimeout(timer);const stdout=Buffer.concat(chunks[0]).toString(),stderr=Buffer.concat(chunks[1]).toString();
   const closed=profile?stderr.includes('insrc t16 host-job-closed true')&&!stderr.includes('insrc t16 host-job-closed false'):code===0&&!signal;
   const record={args,commandDigest:hash(body),exitCode:code,signal,closed,stdoutSha256:hash(stdout),stderrSha256:hash(stderr),stderr:stderr.slice(-3072)};
   assert.ok(trace.length<4096);trace.push(record);
   if(failure||!closed)return reject(failure??new Error('native Windows job closure unavailable'));
   if(code!==0||signal){const error=new Error('native Windows control refused');error.native=record;return reject(error);}
   try{accept(parseWslJson(stdout.trim()));}catch(error){reject(error);}
  });
  child.stdin.end(body);
 });
};
const b64=value=>Buffer.from(value).toString('base64');
const proposal=b64(canonicalJson({version:1,user:config.selection.linuxUser,home:config.selection.linuxHome,roots:config.roots}));
async function observe(selection){
 return decodeWslHostProbeData(canonicalJson(await native(['observe-v1',b64(selection.distributionName),b64(selection.linuxUser),String(selection.linuxUid),'warm',proposal])),
  {kind:'selection',selection},{profile:config.bootstrapPolicy.linuxProfile,roots:config.roots});
}
let observed=await observe(config.selection);
const initialObservation=observed;
const scope=()=>{const linux=observed.linux,root=linux.roots.find(r=>r.role==='fixture');return {
 home:linux.home,uid:linux.uid,user:linux.user,bootId:linux.bootId,device:root.device,mountId:root.mountId,filesystemUuid:root.filesystemUuid};};
function save(result){
 const output=join(config.work,'enrollment-result-'+randomUUID()+'.json'),wire=canonicalJson(result,1048576);
 writeFileSync(output,wire,{flag:'wx',mode:0o600});
 process.stdout.write(JSON.stringify({qualification:false,phase:result.phase,output,sha256:hash(wire),caseId:result.caseId??null,stepId:result.stepId??null}));
}
if(input.operation==='describe'){
 save({version:1,phase:'described',qualification:false,harnessFingerprint,bootstrapArtifactDigest,admissionPolicyDigest:policyDigest,
  environment:initialObservation,cases:cases.map(c=>({...c,steps:c.steps.map(step=>{
   const item=c.intents.find(i=>i.label===step.intent);assert.ok(item);
   return {...step,context:{kind:'selection',selection:item.intent.selection},environmentFingerprint:fingerprintWslEnvironmentV1(wslBootstrapEnvironmentInput(config.bootstrapPolicy,item.intent.selection,observed)).fingerprint};
  })}))});
}else{
 const definition=cases.find(c=>c.id===input.caseId);assert.ok(definition);
 const step=definition.steps.find(s=>s.id===input.stepId);assert.ok(step);
 const selected=definition.intents.find(i=>i.label===step.intent);assert.ok(selected);
 assert.equal(typeof input.envelope,'string');
 const context={kind:'selection',selection:selected.intent.selection};
 const floors=await openWslBootstrapFloors(config.cache,scope(),'source',hash(Buffer.from(config.bootstrapPolicy.rootPublicKey,'base64')));
 const parent=join(config.namespaceRoot,definition.id),namespaceRoot=join(parent,'state');
 const fixtureNamespaceDigest=hash(canonicalJson({version:1,domain:'wsl-enrollment-native-fixture-v1',namespaceRoot}));
 let authTail=Promise.resolve(),faultHit=false,currentHostFault=null,pauseAfterReserve=false,paused=false,ready,release;
 const reached=new Promise(resolve=>{ready=resolve;}),blocked=new Promise(resolve=>{release=resolve;});
 const verifier=new WslAdmissionVerifier({lane:'source',rootKey:createPublicKey({key:Buffer.from(config.bootstrapPolicy.rootPublicKey,'base64'),format:'der',type:'spki'}),floors:floors.store,
  readCurrentTrust:async()=>readFileSync(config.trustPath,'utf8'),now:Date.now,
  observeCurrent:async()=>{floors.recheck();observed=await observe(selected.intent.selection);return {context,
   environment:wslBootstrapEnvironmentInput(config.bootstrapPolicy,selected.intent.selection,observed),anchor:null};},
  verifyInstallerArtifact:async digest=>{assert.equal(digest,bootstrapArtifactDigest);await verifyHarness();assert.equal(hash(runtimeInventory(config.bootstrapRuntimeRoot)),config.runtimeInventorySha256);},
  verifyApplicationArtifact:async()=>{throw new Error('enrollment fixture has no application authority');},
 });
 const admission={role:'installer',operation:'enroll',context,policy,envelope:input.envelope,bootstrapArtifactDigest};
 const authorize=()=>{
  // Only authority reads are queued; the independent enrollment transactions
  // remain concurrent and contend in the real host/Linux stores.
  const result=authTail.catch(()=>{}).then(async()=>{floors.recheck();await verifier.verify(admission);floors.recheck();});
  authTail=result;return result;
 };
 const allowed=current=>assert.ok(definition.intents.some(i=>canonicalJson(i.intent)===canonicalJson(current)),'intent is outside the frozen native case');
 const owner={authorize:async(current,signal)=>{allowed(current);signal?.throwIfAborted();await authorize();signal?.throwIfAborted();return {...scope(),namespaceRoot,
  bootstrapArtifactDigest,purpose:'qualification',qualification:{harnessFingerprint,fixtureNamespaceDigest}};}};
 const host=new WslHostProfileStore({profile:async(_operation,wire)=>{
  const command=parseWslJson(wire),fault=currentHostFault?.operation===command.operation?currentHostFault.value:null;
  try{
   const value=await native(['profile-v1','warm'],canonicalJson({version:1,command,fault}),true);
   if(inject?.kind==='lost-ack'&&!faultHit&&command.operation===inject.operation){faultHit=true;throw new Error('native host reply deliberately withheld after closed publication');}
   return canonicalJson(value);
  }
  catch(error){if(fault&&error.native?.stderr.includes('insrc t16 fault-hit '))faultHit=true;throw error;}
 }},config.selection.windowsOwnerSid);
 const inject=step.action==='inject'?definition.fault:null;
 const filesystemFault=point=>{if(inject?.kind==='filesystem'&&!faultHit&&point===inject.point){faultHit=true;throw new Error('native Linux filesystem fault '+point);}};
 const linuxFault=point=>{if(inject?.kind==='linux'&&!faultHit&&point===inject.point){faultHit=true;throw new Error('native Linux publication fault '+point);}};
 const linux=new WslLinuxAnchorStore(owner,linuxFault,filesystemFault);
 let controller=new AbortController();
 const enroller=store=>createWslEnroller({host,linux:store,authorize:async current=>{
  allowed(current);await authorize();
  if(pauseAfterReserve&&!paused){paused=true;ready();await blocked;}
 },fault:point=>{
  if(step.action==='concurrent'&&point==='after-linux-reserve')pauseAfterReserve=true;
  if(inject?.kind==='coordinator'&&!faultHit&&point===inject.point){faultHit=true;if(inject.mode==='cancel')controller.abort();else throw new Error('native cross-host boundary fault '+point);}
 }});
 const inspectHost=intent=>host.execute({version:1,operation:'inspect',profileId:intent.selection.profileId,payload:{enrollmentId:intent.enrollmentId}});
 const anchors=()=>{try{return readdirSync(join(namespaceRoot,'anchors')).sort();}catch(error){if(error.code==='ENOENT')return [];throw error;}};
 let outcome;
 try{
  await authorize();
  const files=new WslEnrollmentFiles(scope());
  try{files.directory(config.namespaceRoot);try{files.directory(parent);}catch(error){if(error.code!=='ENOENT')throw error;files.createDirectory(parent);}}finally{files.close();}
  if(inject?.kind==='host')currentHostFault={operation:inject.operation,value:{point:inject.point,occurrence:inject.occurrence??0,mode:inject.mode??'fault'}};
  if(step.action==='concurrent'){
   const contender=definition.intents.find(i=>i.label!==step.intent);assert.ok(contender);equal(contender.intent.selection,selected.intent.selection);
   const first=enroller(linux)(selected.intent,controller.signal);
   await Promise.race([reached,first.then(()=>{throw new Error('native contention boundary was not reached');})]);
   let refused=false;
   try{await assert.rejects(enroller(new WslLinuxAnchorStore(owner))(contender.intent,new AbortController().signal),WslEnrollmentTransactionError);refused=true;}
   finally{release();}
   const binding=await first;assert.ok(refused);equal(anchors(),[binding.installationId]);outcome={binding,contenderRefused:true};
  }else if(step.action==='sentinel'){
   const kind=definition.sentinel;assert.ok(['legacy','empty-existing','partial','denied','missing-record'].includes(kind));
   let file=null,original=null,restore=null;
   const setup=new WslEnrollmentFiles(scope());
   try {
    if(kind==='denied'||kind==='missing-record'){
     const reserved=await linux.reserve(selected.intent,undefined,controller.signal);
     file=join(namespaceRoot,'operations',selected.intent.enrollmentId+'.json');original=readFileSync(file);
     if(kind==='denied'){chmodSync(file,0o000);restore=()=>chmodSync(file,0o600);}
     else{
      const retained=join(parent,'retained-operation.v1.json');
      setup.directory(join(namespaceRoot,'operations'));setup.directory(parent);setup.recheck();
      renameSync(file,retained);setup.sync(join(namespaceRoot,'operations'));setup.sync(parent);setup.recheck();
      restore=()=>{setup.recheck();renameSync(retained,file);setup.sync(parent);setup.sync(join(namespaceRoot,'operations'));setup.recheck();};
      assert.equal(hash(readFileSync(retained)),hash(original));
     }
     assert.equal(reserved.installationId,anchors()[0]);
    }else{
     setup.createDirectory(namespaceRoot);
     if(kind!=='empty-existing'){
      file=join(namespaceRoot,kind==='legacy'?'graph.lmdb':'enrollment.v1.json');original=Buffer.from(kind==='legacy'?'opaque legacy store sentinel; never opened':'{');
      writeFileSync(file,original,{flag:'wx',mode:kind==='legacy'?0o000:0o600});
     }
    }
    const before=readdirSync(namespaceRoot).sort(),prior=anchors(),identity=file&&kind!=='missing-record'?lstatSync(file):null;
    try{await assert.rejects(enroller(linux)(selected.intent,controller.signal),WslEnrollmentTransactionError);}
    finally{
     equal(readdirSync(namespaceRoot).sort(),before);equal(anchors(),prior);
     if(identity){const current=lstatSync(file);equal({ino:current.ino,size:current.size,mode:current.mode},{ino:identity.ino,size:identity.size,mode:identity.mode});}
     restore?.();
    }
    if(file){
     if(kind==='legacy')chmodSync(file,0o600);
     try{assert.equal(hash(readFileSync(file)),hash(original));}finally{if(kind==='legacy')chmodSync(file,0o000);}
    }
    const current=await inspectHost(selected.intent);assert.equal(current.active,null);assert.equal(current.generation,0);
    outcome={bindingWithheld:true,kind,metadataUnchanged:true,anchors:prior,hostGeneration:current.generation,fixturePermissionRestored:kind==='denied'};
   }finally{setup.close();}
  }else if(step.action==='inject'||step.action==='stale'){
   const before=step.action==='stale'?anchors():null;
   await assert.rejects(enroller(linux)(selected.intent,controller.signal),WslEnrollmentTransactionError);
   if(step.action==='inject')assert.ok(faultHit,'declared native fault did not occur');
   outcome={bindingWithheld:true,faultHit,anchors:anchors()};if(before!==null)equal(outcome.anchors,before);else assert.ok(outcome.anchors.length<=1);
  }else if(step.action==='reconcile'){
   const before=anchors();assert.ok(before.length<=1);
   try{const binding=await enroller(new WslLinuxAnchorStore(owner))(selected.intent,controller.signal);
    if(before.length)equal(before,[binding.installationId]);equal(anchors(),[binding.installationId]);outcome={disposition:'same-intent-reconciled',binding};
   }catch(error){assert.ok(error instanceof WslEnrollmentTransactionError);equal(anchors(),before);outcome={disposition:'retained-and-fenced',anchors:before,stage:error.stage};}
  }else{
   assert.ok(['enroll','enroll-shared'].includes(step.action));let sharedInstallation=null;
   if(step.action==='enroll-shared'){
    const previous=definition.intents.find(i=>i.label==='a2');assert.ok(previous);
    const known=await linux.lookup(previous.intent,controller.signal);assert.equal(known.phase,'reserved');
    sharedInstallation=known.record.installationId;
    // Explicitly prepare the known existing target through the real owners.
    // A new profile's unrelated generation must not be compared globally.
    await host.execute({version:1,operation:'initialize',profileId:selected.intent.selection.profileId,payload:{}});
    await host.execute({version:1,operation:'reserve-intent',profileId:selected.intent.selection.profileId,
     payload:{expectedGeneration:0,intent:selected.intent}});
    await linux.reserve(selected.intent,sharedInstallation,controller.signal);
   }
   const binding=await enroller(linux)(selected.intent,controller.signal);
   if(sharedInstallation!==null)assert.equal(binding.installationId,sharedInstallation);
   const h=await inspectHost(selected.intent);assert.ok(!h.recoveryRequired);equal(h.active,binding);
   const committed=await linux.inspectProfileCommit(selected.intent,controller.signal);equal(committed.commit.binding,binding);
   const marker=parseWslJson(readFileSync(join(binding.stateRoot,'anchor.v1.json')));equal(marker.releasePins,[]);assert.equal(marker.selectedPayload,null);
   outcome={binding,emptyAnchor:true,anchors:anchors()};
  }
  currentHostFault=null;
  await authorize();await verifyHarness();assert.equal(hash(runtimeInventory(config.bootstrapRuntimeRoot)),config.runtimeInventorySha256);
 }finally{floors.close();}
 // Only inspect our own metadata descriptors; Node's unrelated internal epoll
 // descriptors are not enrollment ownership. The outer subreaper separately
 // proves process closure before any complete native result is published.
 const leaked=[];
 for(const name of readdirSync('/proc/self/fd'))try{const path=readlinkSync('/proc/self/fd/'+name);if(path===namespaceRoot||path.startsWith(namespaceRoot+'/'))leaked.push(path);}catch{}
 equal(leaked,[]);
 save({version:1,phase:'completed',qualification:false,caseId:definition.id,stepId:step.id,harnessFingerprint,bootstrapArtifactDigest,
  initialObservation,finalObservation:observed,outcome,hostCalls:trace,metadataDescriptorsClosed:true,
  disposition:'retained-private-enrollment-evidence; no application payload or stores'});
}
