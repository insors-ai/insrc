/* Copyright (c) Procix Software India. Licensed under the MIT License. */
import assert from 'node:assert/strict';
import test from 'node:test';
import { generateKeyPairSync, sign } from 'node:crypto';
import { chmodSync, copyFileSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, unlinkSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { homedir, tmpdir } from 'node:os';
import { spawnSync } from 'node:child_process';
import { canonicalJson } from '../../src/design/corpus/canonical.js';
import { decodeWslBootstrapPolicy, wslBootstrapDigest, WSL_BOOTSTRAP_NODE_SHA256 } from '../../src/shared/wsl-bootstrap-policy.js';
import { measureWslBootstrapTree, verifyWslBootstrapArtifact } from '../../src/shared/wsl-bootstrap-assets.js';
import { linuxProfile } from '../../src/shared/__tests__/fixtures/wsl-linux-observation.js';
const { packageWslEnvironment, renderWslEnvironmentProbe } = await import(new URL('../package-wsl-environment.mjs',import.meta.url).href);
const archive=join(homedir(),'.insrc/runtimes/node-v22.22.1-linux-x64',WSL_BOOTSTRAP_NODE_SHA256,'archive.tar.gz');

// Authenticated packaging fixtures only. Synthetic PE bytes cannot qualify
// Windows execution; the native VM run is recorded separately by the builder.
test('Packaged S1 bootstrap authenticates fixed assets without host Node or application daemon', {
 timeout:90000,skip:process.platform!=='linux'||process.arch!=='x64'||!existsSync(archive)?'requires Linux x64 and the pinned official archive':false,
}, t => {
 const root=mkdtempSync(join(tmpdir(),'insrc-wsl-package-'));chmodSync(root,0o700);t.after(()=>rmSync(root,{recursive:true,force:true}));
 const base=join(root,'base');mkdirSync(base,{mode:0o700});
 const issuer=generateKeyPairSync('rsa',{modulusLength:3072}), authority=generateKeyPairSync('ed25519');
 const actor=resolve('out/bin/insrc-source-actor'), context=Buffer.from('synthetic context PE data only');
 const policy=decodeWslBootstrapPolicy({version:1,domain:'wsl-s1-bootstrap-policy-v1',lane:'source',
  rootPublicKey:authority.publicKey.export({format:'der',type:'spki'}).toString('base64'),
  installerPublicKey:issuer.publicKey.export({format:'der',type:'spki'}).toString('base64'),linuxProfile,
  sourceActorSha256:wslBootstrapDigest(readFileSync(actor)),contextProbeSha256:wslBootstrapDigest(context),inputsDigest:'b'.repeat(64),nodeArchiveSha256:WSL_BOOTSTRAP_NODE_SHA256});
 const files=new Map<string,Buffer>([['observer.exe',Buffer.from('synthetic observer PE data only')],['context-probe.exe',context],
  ['wsl-environment.ps1',readFileSync('scripts/wsl-environment.ps1')],['wsl-environment-entry.ps1',readFileSync('scripts/wsl-environment-entry.ps1')],
  ['wsl-environment-probe.sh',renderWslEnvironmentProbe(policy)],['system-wsl.exe',Buffer.from('synthetic system PE data only')]]);
 const inventory=Buffer.from(['insrc-wsl-bootstrap-inventory-v1','lane=source','role=installer','operation=s1-fixed-v1','sequence=1',
  ...[...files].map(([name,bytes])=>name+' '+bytes.length+' '+wslBootstrapDigest(bytes)), ''].join('\n'));
 for(const [name,bytes] of files)if(name!=='system-wsl.exe')writeFileSync(join(base,name),bytes,{mode:0o600});
 writeFileSync(join(base,'bootstrap.inventory.v1'),inventory,{mode:0o600});
 writeFileSync(join(base,'bootstrap.inventory.v1.sig'),sign('sha256',Buffer.concat([Buffer.from('insrc.wsl.bootstrap-inventory.v1\0'),inventory]),issuer.privateKey),{mode:0o600});
 const output=join(root,'package'),args={policy,baseDirectory:base,output,nodeArchive:archive,sourceActor:actor,signingKey:issuer.privateKey.export({format:'pem',type:'pkcs8'})};
 const packaged=packageWslEnvironment(args);assert.equal(packaged.output,output);
 const report={version:1,domain:'wsl-s1-artifact-v1',bootstrapArtifactDigest:'a'.repeat(64),
  environmentInventoryBase64:readFileSync(join(output,'bootstrap.environment.inventory.v1')).toString('base64'),
  environmentSignatureBase64:readFileSync(join(output,'bootstrap.environment.inventory.v1.sig')).toString('base64'),
  files:JSON.parse(readFileSync(join(output,'wsl-linux-files.v1.json'),'utf8'))};
 const verified=verifyWslBootstrapArtifact(report,policy,'a'.repeat(64));
 assert.equal(canonicalJson(measureWslBootstrapTree(join(output,'linux-payload'))),canonicalJson(verified.manifest));
 assert.equal(verified.inventoryDigest,packaged.inventoryDigest);
 const python=spawnSync('/usr/bin/python3',['-I','-S','-B','-c',
  "import ast,sys,tarfile,json;ast.parse(open(sys.argv[1]).read());m=json.load(open(sys.argv[2]));t=tarfile.open(sys.argv[3]);a={x.name:x for x in t};assert set(a)=={e['path'] for e in m['entries']};assert all(a[e['path']].mode==e['mode'] for e in m['entries']);print('fixed launch and archive parsed')",
  join(output,'wsl-linux-bootstrap.py'),join(output,'wsl-linux-files.v1.json'),join(output,'wsl-linux-bootstrap.tar.gz')],{encoding:'utf8'});
 assert.equal(python.status,0,python.stderr);
 const monitor=spawnSync('/usr/bin/python3',['-I','-S','-B','-c',String.raw`
import json,runpy,sys,signal
n=runpy.run_path(sys.argv[1],run_name='fixture')
def deadline(a,b):raise RuntimeError('monitor fixture timeout')
signal.signal(signal.SIGALRM,deadline);signal.alarm(10)
child="import sys,json;assert json.loads(sys.stdin.buffer.readline())=={'launch':'coalesced'};print('{\"domain\":\"wsl-s1-owner-request-v1\",\"operation\":\"trust\",\"sequence\":1,\"version\":1}',flush=True);print('null',flush=True);h=json.loads(sys.stdin.buffer.readline());v=json.loads(sys.stdin.buffer.readline());assert h['status']=='ok' and v=={'reply':'coalesced'};print('{\"domain\":\"wsl-s1-owner-request-v1\",\"operation\":\"done\",\"sequence\":2,\"version\":1}',flush=True);print('{\"fixture\":\"closed\"}',flush=True)"
n['supervised'](['/usr/bin/python3','-I','-S','-B','-c',child],{'PATH':'/usr/bin:/bin'},{'launch':'coalesced'},True)
signal.signal(signal.SIGCHLD,signal.SIG_IGN)
assert n['supervised'](['/usr/bin/python3','-I','-S','-B','-c',"print('bounded child')"],{'PATH':'/usr/bin:/bin'})==b'bounded child\n'
assert signal.getsignal(signal.SIGCHLD)==signal.SIG_DFL
os=__import__('os');outsider=os.pidfd_open(os.getpid())
try:
 try:os.waitid(os.P_PIDFD,outsider,os.WEXITED|os.WNOHANG|os.WNOWAIT)
 except ChildProcessError:pass
 else:raise AssertionError('non-child pidfd accepted as owned child')
finally:os.close(outsider)
try:n['supervised'](['/usr/bin/python3','-I','-S','-B','-c',"print('x'*4097)"],{'PATH':'/usr/bin:/bin'})
except Exception:pass
else:raise AssertionError('oversize output accepted')
try:n['supervised'](['/usr/bin/python3','-I','-S','-B','-c',"import os,time;p=os.fork();time.sleep(20) if p==0 else os._exit(0)"],{'PATH':'/usr/bin:/bin'})
except Exception:pass
else:raise AssertionError('unclosed descendant accepted')
try:__import__('os').waitpid(-1,__import__('os').WNOHANG)
except ChildProcessError:pass
else:raise AssertionError('monitor leaked a descendant')
print('monitor cleanup checked',file=sys.stderr)
`,join(output,'wsl-linux-bootstrap.py')],{input:canonicalJson({version:1,domain:'wsl-s1-owner-reply-v1',sequence:1,operation:'trust',status:'ok'})+'\n'+canonicalJson({reply:'coalesced'})+'\n',encoding:'utf8',timeout:15000});
 assert.equal(monitor.status,0,monitor.stderr);assert.match(monitor.stderr,/monitor cleanup checked/);
 assert.deepEqual(monitor.stdout.trim().split('\n').map(line=>JSON.parse(line)),[
  {version:1,domain:'wsl-s1-owner-request-v1',sequence:1,operation:'trust'},null,
  {version:1,domain:'wsl-s1-owner-request-v1',sequence:2,operation:'done'},{fixture:'closed'},
 ]);
 const prepared=readFileSync(join(output,'bootstrap.prepared.cs'),'utf8');assert.ok(!prepared.includes('__INSRC_WSL_'));
 assert.ok(!readFileSync(join(output,'wsl-linux-bootstrap.py'),'utf8').includes('__INSRC_WSL_BOOTSTRAP_CONSTANTS__'));
 const payload=join(output,'linux-payload'),entry=join(payload,'out/bin/insrc-wsl-environment.js');
 // No app dependency/import is in the bundle, and no daemon peer is required to
 // refuse an unauthenticated direct invocation before creating state.
 const direct=spawnSync(process.execPath,[entry,'--executable','/bin/sh'],{env:{PATH:'/usr/bin:/bin'},encoding:'utf8',timeout:5000});
 assert.equal(direct.status,2);assert.match(direct.stderr,/fixed S1 environment tool unavailable/);
 const buildInputs=Object.keys(JSON.parse(readFileSync(join(output,'bootstrap.build-inputs.json'),'utf8')).inputs);
 assert.ok(!buildInputs.some(path=>/src\/db\/|src\/daemon\/index|node_modules\/(?:@lancedb|lmdb|keytar)/.test(path)), 'bootstrap must not import application or database implementations');
 for(const changed of [ {...report,environmentSignatureBase64:Buffer.alloc(384).toString('base64')},
  {...report,bootstrapArtifactDigest:'c'.repeat(64)}, {...report,files:{...report.files,extra:true}},
 ])assert.throws(()=>verifyWslBootstrapArtifact(changed,policy,'a'.repeat(64)));
 const original=readFileSync(entry);writeFileSync(entry,Buffer.concat([original,Buffer.from('\n// drift')]));
 assert.notEqual(canonicalJson(measureWslBootstrapTree(payload)),canonicalJson(verified.manifest));
 writeFileSync(entry,original);chmodSync(entry,0o700);
 assert.notEqual(canonicalJson(measureWslBootstrapTree(payload)),canonicalJson(verified.manifest));chmodSync(entry,0o600);
 unlinkSync(join(payload,'scripts/node-runtime-env.sh'));
 assert.notEqual(canonicalJson(measureWslBootstrapTree(payload)),canonicalJson(verified.manifest));
 const drift=join(base,'context-probe.exe');writeFileSync(drift,'drift');assert.throws(()=>packageWslEnvironment({...args,output:join(root,'invalid')}));
 copyFileSync(join(output,'context-probe.exe'),drift);
 assert.throws(()=>packageWslEnvironment({...args,output:join(root,'invalid-node'),nodeArchive:drift}));
});

// Rechecks recorded native evidence and its exact source/subject correspondence;
// it does not simulate or claim to rerun Windows on the Linux test host.
test('Recorded Windows bootstrap evidence matches the current signed subject and closed operations', () => {
 const directory='docs/epics/deliver-native-windows-daemon-E20261206b96c4010/evidence';
 const evidence=JSON.parse(readFileSync(join(directory,'s1-t15-packaged-native-development-2026-12-11.json'),'utf8'));
 assert.equal(evidence.qualification,false);
 for(const [file,digest] of Object.entries(evidence.sourceHashes))assert.equal(wslBootstrapDigest(readFileSync(file)),digest,file);
 const policy=decodeWslBootstrapPolicy(evidence.policy);
 const subject=verifyWslBootstrapArtifact(evidence.artifact,policy,evidence.bootstrapArtifactDigest);
 assert.equal(subject.inventoryDigest,evidence.packageReceipt.inventoryDigest);
 assert.equal(wslBootstrapDigest(canonicalJson(evidence.artifact.files)),evidence.packageReceipt.payloadManifestDigest);
 assert.equal(evidence.transfer.hostNodePresent,false);
 assert.equal(evidence.transfer.bootstrapSha256,evidence.bootstrapArtifactDigest);
 for(const group of [evidence.enrollment,evidence.matrix]){
  assert.equal(group.dispatch.jobId,group.run.jobId);
  assert.match(group.dispatch.scriptSha256,/^[a-f0-9]{64}$/);
  assert.ok(group.run.executionPolicies.every((p:{policy:string})=>p.policy==='Undefined'));
 }
 const completed=(result:{exitCode:number;stdout:string},operation:string) => {
  assert.equal(result.exitCode,0);const value=JSON.parse(result.stdout);
  assert.equal(value.operation,operation);assert.equal(value.phase,'completed');assert.equal(value.actorsClosed,true);
  assert.equal(value.profileId,'t9-'+subject.inventoryDigest.slice(0,12));return value;
 };
 const enrollment=completed(evidence.enrollment.run.operation,'enroll');
 assert.ok(enrollment.value.stateRoot.includes('/qualification/'+enrollment.enrollmentId+'/state/anchors/'));
 const matrix=evidence.matrix.run;
 assert.deepEqual(matrix.fixed.operations.map((o:{name:string})=>o.name),['observe','qualify','verify']);
 for(const operation of matrix.fixed.operations){
  const result=completed(operation.result,operation.name);assert.equal(result.enrollmentId,enrollment.enrollmentId);
  if(operation.name==='observe'){
   assert.equal(result.value.linux.uid,1000);assert.equal(result.value.linux.fixtureClosed,true);
   assert.ok(result.value.linux.roots.every((r:{filesystemType:string})=>r.filesystemType==='ext4'));
  }else{
   assert.equal(result.value.inventoryDigest,subject.inventoryDigest);
   assert.equal(result.value.bootstrapArtifactDigest,evidence.bootstrapArtifactDigest);
   if(operation.name==='qualify'){
    assert.equal(result.value.scope,'bootstrap-only');assert.equal(result.value.applicationQualification,'unavailable');assert.equal(result.value.nativeQualification,'unavailable');
   }
  }
 }
 assert.equal(matrix.refusals.cases.length,18);
 assert.equal(new Set(matrix.refusals.cases.map((c:{name:string})=>c.name)).size,18);
 for(const refusal of matrix.refusals.cases){assert.equal(refusal.result.exitCode,2,refusal.name);assert.equal(JSON.parse(refusal.result.stdout).phase,'unavailable',refusal.name);}
 const cached=matrix.cachedRuntime;
 assert.equal(cached.tamper.exitCode,0);assert.equal(JSON.parse(cached.tamper.stdout).phase,'tamper-confirmed');
 assert.equal(cached.refused.exitCode,2);assert.equal(JSON.parse(cached.refused.stdout).phase,'unavailable');
 const diagnostic=[...cached.refused.stderr.matchAll(/diagnostic-base64 ([A-Za-z0-9+/=]+)/g)].map(m=>Buffer.from(m[1]!,'base64').toString()).join('');
 assert.match(diagnostic,/cached runtime inventory mismatch; repair before reuse/);
 assert.equal(cached.restore.exitCode,0);assert.equal(JSON.parse(cached.restore.stdout).phase,'restore-confirmed');
 completed(cached.verified,'verify');
 assert.equal(evidence.codec.run.exitCode,0);assert.equal(JSON.parse(evidence.codec.run.stdout).cases,26);
 const profile=JSON.parse(readFileSync(join(directory,evidence.profileEvidence),'utf8'));
 assert.equal(profile.qualification,false);assert.equal(profile.run.native.caseCount,217);
 assert.equal(profile.run.nativeFixtureCleanupConfirmed,true);assert.equal(profile.run.codeFixtureCleanupConfirmed,true);
});
