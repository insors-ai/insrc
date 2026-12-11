/* Copyright (c) Procix Software India. Licensed under the MIT License. */
import assert from 'node:assert/strict';
import test from 'node:test';
import { copyFileSync,existsSync,mkdirSync,readFileSync,writeFileSync } from 'node:fs';
import { join,resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { spawnSync } from 'node:child_process';
import { createHash,createPrivateKey,generateKeyPairSync,sign } from 'node:crypto';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { StdioClientTransport } from '@modelcontextprotocol/sdk/client/stdio.js';
import { ownedSourceFixture } from './helpers/owned-source-fixture.js';
import { model,factory,linuxOptions,packageWslEntryOwner,selectApplication } from './helpers/wsl-entry-fixture.js';
const {canonicalJson}=await import('../../out/design/corpus/canonical.js');
const {wslAuthoritySigningBytes}=await import('../../out/shared/wsl-runtime-admission.js');
type Fixture=ReturnType<typeof ownedSourceFixture>;
const hash=(value:Uint8Array|string)=>createHash('sha256').update(value).digest('hex');
const sourceKey='ssh-ed25519 AAAAC3NzaC1lZDI1NTE5AAAAIAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA';
const env=(f:Fixture)=>({...f.env,NODE_OPTIONS:'',NODE_PATH:'',WSL_DISTRO_NAME:'S1-port-model',INSRC_DEV_MODE:'1',INSRC_WSL_ADMITTED:'true'});
const url=(file:string)=>pathToFileURL(resolve(file)).href;
function exec(f:Fixture,entry:string,args:string[]=[],preload?:string){return spawnSync(join(f.distribution,'bin/node'),[...(preload?['--import',preload]:[]),entry,...args],{env:env(f),encoding:'utf8',timeout:30000});}
function key(){return generateKeyPairSync('rsa',{modulusLength:3072}).privateKey.export({format:'pem',type:'pkcs8'});}
async function application(f:Fixture,entry:'cli/index'|'bin/insrc-mcp'|'bin/insrc-runtime-smoke',ownerFactory:typeof factory=factory){
 const m=model(f);mkdirSync(join(f.seed,'out/shared'),{recursive:true});const target=join(f.seed,'out',entry+'.js');
 copyFileSync('out/'+entry+'.js',target);selectApplication(m,target);
 await packageWslEntryOwner({sourceRoot:resolve('.'),installationRoot:f.seed,runtimeRoot:f.distribution,factorySource:ownerFactory(m.config),signingKey:key()});
 return {m,target};
}
const storeModules=['out/db/graph/store.js','out/db/lance/conn.js'].map(url);
// Throw before module evaluation, so positive controls cannot open a store.
function storeLoadSentinel(trace:string){return `load(target,ctx,next){if(${JSON.stringify(storeModules)}.includes(target)){appendFileSync(${JSON.stringify(trace)},target+'\\n');throw Error('STORE_IMPORT_SENTINEL');}if(target.endsWith('.node'))appendFileSync(${JSON.stringify(trace)},target+'\\n');return next(target,ctx);}`;}
function loadSentinel(f:Fixture,entries:string[],trace:string){
 const preload=join(f.root,'load-sentinel.mjs');
 writeFileSync(preload,`import{registerHooks}from'node:module';import{appendFileSync}from'node:fs';const entries=${JSON.stringify(entries.map(url))};registerHooks({resolve(specifier,ctx,next){if(entries.includes(ctx.parentURL)&&/logger|session-bootstrap|server\\.js|app\\.js|services|ink|react|bootstrap-body|recovery-body/.test(specifier))appendFileSync(${JSON.stringify(trace)},specifier+'\\n');return next(specifier,ctx);},${storeLoadSentinel(trace)}});`);
 return preload;
}

test('Unprepared direct CLI MCP recovery and native probes refuse before actual effectful imports',linuxOptions,()=>{
 const f=ownedSourceFixture();try{
  const entries=['out/cli/index.js','out/bin/insrc-mcp.js','out/bin/insrc-release-bootstrap.js','out/bin/insrc-source-recovery.js','out/bin/insrc-runtime-smoke.js'];
  const trace=join(f.root,'load-trace'),preload=loadSentinel(f,entries,trace);
  for(const entry of entries){const r=exec(f,resolve(entry),['inspect',f.home,f.seed,join(f.distribution,'bin/node')],preload);assert.notEqual(r.status,0,entry);assert.match(r.stderr,/Authenticated WSL installed owner is unavailable/,entry);assert.equal(r.stdout,'');}
  assert.equal(existsSync(trace),false);assert.equal(existsSync(f.fakeTrace),false);
  for(const store of storeModules){
   const control=spawnSync(join(f.distribution,'bin/node'),['--import',preload,'--input-type=module','-e',`await import(${JSON.stringify(store)});`],{env:env(f),encoding:'utf8',timeout:10000});
   assert.notEqual(control.status,0);assert.match(control.stderr,/STORE_IMPORT_SENTINEL/);
  }
  assert.deepEqual(readFileSync(trace,'utf8').trim().split('\n'),storeModules);
 }finally{f.clean();}
});

test('Signed CLI keeps real pipe refusal and real PTY admission before lazy UI imports',linuxOptions,async()=>{
 const f=ownedSourceFixture();try{
  const {m,target}=await application(f,'cli/index');const trace=join(f.root,'cli-imports'),preload=loadSentinel(f,[target],trace);
  const piped=exec(f,target,[],preload);assert.equal(piped.status,1,piped.stderr);assert.match(piped.stderr,/requires an interactive terminal \(TTY\)/);assert.equal(piped.stdout,'');assert.equal(existsSync(trace),false);
  assert.equal(readFileSync(m.data+'.owner-close','utf8'),'closed\n');
  const ui=join(f.root,'ui-ports.mjs');
  writeFileSync(ui,`import{registerHooks}from'node:module';import{appendFileSync}from'node:fs';const entry=${JSON.stringify(url(target))};registerHooks({resolve(specifier,ctx,next){if(ctx.parentURL===entry&&['ink','react','./app.js','./services/index.js','./ui/terminal.js'].includes(specifier)){appendFileSync(${JSON.stringify(trace)},specifier+'\\n');if(process.env.INSRC_MODE!=='daemon'||!process.stdin.isTTY||!process.stdout.isTTY)throw Error('TTY/mode not preserved');const source=specifier==='ink'?'export const render=()=>({waitUntilExit:async()=>{process.stdout.write("UI_PORT_REACHED\\\\n");}});':specifier==='react'?'export const createElement=()=>({});':specifier==='./app.js'?'export const App=()=>null;':specifier==='./services/index.js'?'export const makeServices=()=>({});':'export const clearTerminal=()=>{};';return{url:'data:text/javascript,'+encodeURIComponent(source),shortCircuit:true};}return next(specifier,ctx);}});`);
  // A real kernel PTY, bounded and reaped; only UI services are modeled.
  const pty=spawnSync('/usr/bin/python3',['-I','-S','-B','-c',`import os,pty,select,time,signal,json,errno
pid,fd=pty.fork()
if pid==0: os.execve(${JSON.stringify(join(f.distribution,'bin/node'))},${JSON.stringify([join(f.distribution,'bin/node'),'--import',ui,target])},${JSON.stringify(env(f))})
data=b'';deadline=time.monotonic()+25;status=None
try:
 while time.monotonic()<deadline:
  ready,_,_=select.select([fd],[],[],0.1)
  if ready:
   try: chunk=os.read(fd,65536)
   except OSError as e:
    if e.errno==errno.EIO: break
    raise
   if not chunk: break
   data+=chunk
 if time.monotonic()>=deadline: os.kill(pid,signal.SIGKILL)
 _,status=os.waitpid(pid,0)
finally: os.close(fd)
print(json.dumps({'exit':os.waitstatus_to_exitcode(status),'output':data.decode('utf8','replace')}))`],{encoding:'utf8',timeout:30000});
  assert.equal(pty.status,0,pty.stderr);const result=JSON.parse(pty.stdout);assert.equal(result.exit,0,result.output);assert.match(result.output,/UI_PORT_REACHED/);
  assert.deepEqual(readFileSync(trace,'utf8').trim().split('\n'),['ink','react','./app.js','./services/index.js','./ui/terminal.js']);
  assert.equal(readFileSync(m.data+'.owner-close','utf8'),'closed\nclosed\n');
 }finally{f.clean();}
});

test('Signed MCP runs the real logger session and SDK server with clean stdio and no daemon',linuxOptions,async()=>{
 const f=ownedSourceFixture();try{
  const {m,target}=await application(f,'bin/insrc-mcp');const trace=join(f.root,'mcp-imports'),storeTrace=join(f.root,'mcp-store-imports'),preload=join(f.root,'actual-mcp-modules.mjs');
  // Resolve real application modules while sharing the independently packaged
  // core/context instance. No logger/session/server implementation is mocked.
  writeFileSync(preload,`import{registerHooks}from'node:module';import{appendFileSync}from'node:fs';registerHooks({resolve(specifier,ctx,next){if(/wsl-entry-(admission|context)\\.js$/.test(specifier))return{url:${JSON.stringify(url(join(f.seed,'out/shared/'))+'/')}+specifier.split('/').at(-1),shortCircuit:true};if(ctx.parentURL===${JSON.stringify(url(target))}&&['../shared/logger.js','../mcp/session-bootstrap.js','../mcp/server.js'].includes(specifier)){appendFileSync(${JSON.stringify(trace)},specifier+'\\n');return{url:new URL(specifier,${JSON.stringify(url(resolve('out/bin/insrc-mcp.js')))}).href,shortCircuit:true};}return next(specifier,ctx);},${storeLoadSentinel(storeTrace)}});`);
  const client=new Client({name:'s1-direct-entry',version:'1'}),transport=new StdioClientTransport({command:join(f.distribution,'bin/node'),args:['--import',preload,target],env:env(f),stderr:'pipe'});
  let stderr='';transport.stderr?.on('data',chunk=>{stderr+=String(chunk);});
  try{await client.connect(transport);await client.ping();assert.ok((await client.listTools()).tools.some(t=>t.name==='insrc_schema'));}finally{await client.close();}
  assert.deepEqual(readFileSync(trace,'utf8').trim().split('\n'),['../shared/logger.js','../mcp/session-bootstrap.js','../mcp/server.js']);
  assert.equal(existsSync(storeTrace),false,'real MCP must not import graph/Lance store modules or load native bindings');
  assert.doesNotMatch(stderr,/fatal|unqualified|WSL admission refused/);assert.equal(existsSync(join(m.config.state,'daemon.sock')),false);assert.equal(existsSync(join(m.config.state,'graph.lmdb')),false);assert.equal(existsSync(join(m.config.state,'lance')),false);
 }finally{f.clean();}
});

async function recovery(f:Fixture){
 const m=model(f);mkdirSync(join(f.seed,'out/shared'),{recursive:true});
 const c=m.config;
 const fixedFactory=`import{readFileSync,mkdirSync,existsSync,appendFileSync}from'node:fs';import{createHash,createPublicKey}from'node:crypto';import{WslEntryLease,WslAdmissionVerifier,WslAdmissionFloorStore}from'insrc:wsl-entry-core';const c=${JSON.stringify(c)};
 export async function open(operation,root){if(root!==c.root)throw Error('wrong installation');const read=()=>JSON.parse(readFileSync(c.data,'utf8')),v=read();const floors=new WslAdmissionFloorStore(c.floor,'source',v.vectors.authorityId);if(!existsSync(c.floor)){mkdirSync(c.floor,{mode:448});floors.initializeNew();}
 const verifier=new WslAdmissionVerifier({lane:'source',rootKey:createPublicKey({key:Buffer.from(v.vectors.publicKeys.root,'base64'),format:'der',type:'spki'}),floors,readCurrentTrust:async()=>read().vectors.trust.wire,observeCurrent:async()=>read().observation,verifyInstallerArtifact:async expected=>{if(createHash('sha256').update(readFileSync(root+'/out/wsl-owner/assets.v1.json')).digest('hex')!==expected)throw Error('fixed recovery artifact changed');},verifyApplicationArtifact:async()=>{throw Error('not an application owner');},now:()=>v.vectors.now});
 return WslEntryLease.openRecovery(verifier,{role:'installer',operation,context:v.context,policy:v.vectors.policy,envelope:v.envelope,bootstrapArtifactDigest:v.bootstrapDigest},{stateRoot:c.state,installations:[{root:c.root,runtime:c.runtime,toolchain:c.toolchain}]},async()=>{appendFileSync(c.data+'.owner-close','closed\\n',{mode:384});});}`;
 const prepared=await packageWslEntryOwner({sourceRoot:resolve('.'),installationRoot:f.seed,runtimeRoot:f.distribution,factorySource:fixedFactory,signingKey:key(),recovery:{publicKey:sourceKey,target:'linux-x64'}});
 const record:any=m.record;record.observation.anchor={purpose:'empty',installationId:record.context.binding.installationId,stateRoot:c.state,harnessFingerprint:null,fixtureNamespaceDigest:null};record.bootstrapDigest=prepared.manifestSha256;
 const payload=structuredClone(record.vectors.grants.installer.body);payload.context=record.context;payload.payload.authenticatedArtifactDigest=record.bootstrapDigest;
 const seed=createHash('sha256').update('insrc WSL test-only installer').digest(),signer=createPrivateKey({key:Buffer.concat([Buffer.from('302e020100300506032b657004220420','hex'),seed]),format:'der',type:'pkcs8'});
 record.envelope=canonicalJson({payload:Buffer.from(canonicalJson(payload)).toString('base64'),signature:sign(null,wslAuthoritySigningBytes('installer',payload),signer).toString('base64')});writeFileSync(m.data,JSON.stringify(record));return m;
}

test('Independent signed recovery works with an empty anchor no selected payload and no socket',linuxOptions,async()=>{
 const f=ownedSourceFixture();try{
  const m=await recovery(f),entry=join(f.seed,'out/bin/insrc-source-recovery.js'),release=join(f.seed,'out/bin/insrc-release-bootstrap.js');
  const r=exec(f,entry,['inspect',m.config.state,f.seed,m.config.runtime]);assert.equal(r.status,0,r.stderr);const inspected=JSON.parse(r.stdout);assert.equal(inspected.activationPermitted,false);assert.equal(inspected.inventory.builtCommit,undefined);assert.ok(inspected.inventory.issues.includes('built-provenance-unproven'));
  const inventory=exec(f,release,['inventory',f.seed,m.config.runtime]);assert.equal(inventory.status,0,inventory.stderr);assert.equal(JSON.parse(inventory.stdout).activationPermitted,false);
  assert.equal(existsSync(join(m.config.state,'daemon.sock')),false);assert.equal(existsSync(join(m.config.state,'source-lifecycle/selector.json')),false);assert.equal(existsSync(join(m.config.state,'graph.lmdb')),false);
  const wrongState=exec(f,entry,['inspect',f.home,f.seed,m.config.runtime]);assert.equal(wrongState.status,4);assert.match(wrongState.stderr,/context differs/);assert.equal(wrongState.stdout,'');
  const wrongRoot=exec(f,release,['inventory',f.home,m.config.runtime]);assert.equal(wrongRoot.status,4);assert.match(wrongRoot.stderr,/outside its bound namespace/);assert.equal(wrongRoot.stdout,'');
  // Copying the independent verifier retains its baked owner root, not a
  // selected application or a user/environment supplied root.
  const standalone=join(m.config.state,'retained-verifier.mjs');copyFileSync(release,standalone);const retained=exec(f,standalone,['inventory',f.seed,m.config.runtime]);assert.equal(retained.status,0,retained.stderr);
  const retainedRecovery=join(m.config.state,'retained-recovery.mjs');copyFileSync(entry,retainedRecovery);
  const diagnostic=exec(f,retainedRecovery,['inspect',m.config.state,f.seed,m.config.runtime]);assert.equal(diagnostic.status,0,diagnostic.stderr);
  assert.equal(JSON.parse(diagnostic.stdout).guidance.inspect[1],entry);
  assert.equal(readFileSync(m.data+'.owner-close','utf8').trim().split('\n').length,6);
 }finally{f.clean();}
});

test('Recovery code tampering and wrong role fail before body imports and installer cannot route applications',linuxOptions,async()=>{
 const f=ownedSourceFixture();try{
  const m=await recovery(f),entry=join(f.seed,'out/bin/insrc-source-recovery.js'),release=join(f.seed,'out/bin/insrc-release-bootstrap.js');
  const original=readFileSync(release);writeFileSync(release,Buffer.concat([original,Buffer.from('\n// changed\n')]));const changed=exec(f,entry,['inspect',m.config.state,f.seed,m.config.runtime]);assert.equal(changed.status,4);assert.match(changed.stderr,/Changed WSL entry owner bytes/);assert.equal(changed.stdout,'');writeFileSync(release,original);
  const bad=structuredClone(m.record);bad.envelope='{}';writeFileSync(m.data,JSON.stringify(bad));assert.notEqual(exec(f,entry,['inspect',m.config.state,f.seed,m.config.runtime]).status,0);writeFileSync(m.data,JSON.stringify(m.record));
  const probe=join(f.root,'role-probe.mjs');writeFileSync(probe,`import assert from'node:assert/strict';import{withInstalledWslRecovery,requireWslEntry,requireWslToolchain,runInstalledWslApplication}from${JSON.stringify(url(join(f.seed,'out/shared/wsl-entry-admission.js')))};await withInstalledWslRecovery(${JSON.stringify(f.seed)},async()=>{await assert.rejects(requireWslEntry(${JSON.stringify(f.seed)},${JSON.stringify(m.config.state)}),/Installer recovery cannot admit/);assert.equal((await requireWslToolchain(${JSON.stringify(f.seed)},${JSON.stringify(m.config.state)})).node,${JSON.stringify(m.config.toolchain.node)});await assert.rejects(requireWslToolchain(${JSON.stringify(f.home)},${JSON.stringify(m.config.state)}),/context differs/);});await assert.rejects(runInstalledWslApplication(${JSON.stringify(f.seed)},'cli',async()=>{throw Error('application body reached');}),/Independent WSL installer recovery authority required/);`);
  const refused=exec(f,probe);assert.equal(refused.status,0,refused.stderr);assert.equal(existsSync(f.fakeTrace),false);
 }finally{f.clean();}
});

test('Qualification grant cannot replace independent installer recovery authority',linuxOptions,async()=>{
 const f=ownedSourceFixture();try{
  const {m}=await application(f,'cli/index');
  copyFileSync('out/bin/insrc-source-recovery.js',join(f.seed,'out/bin/insrc-source-recovery.js'));
  const trace=join(f.root,'wrong-role-imports'),entry=join(f.seed,'out/bin/insrc-source-recovery.js'),preload=loadSentinel(f,[entry],trace);
  const r=exec(f,entry,['inspect',m.config.state,f.seed,m.config.runtime],preload);assert.equal(r.status,4);assert.equal(r.stdout,'');assert.match(r.stderr,/WSL admission refused: role|Independent WSL installer recovery authority required/);assert.equal(existsSync(trace),false);
 }finally{f.clean();}
});

test('Actual native smoke entry requires application authority for the exact candidate before loading modules',linuxOptions,async()=>{
 const f=ownedSourceFixture();try{
  const {target}=await application(f,'bin/insrc-runtime-smoke'),trace=join(f.root,'candidate-native-imports'),preload=join(f.root,'native-smoke-order.mjs');
  writeFileSync(preload,`import{registerHooks}from'node:module';import{appendFileSync}from'node:fs';registerHooks({resolve(specifier,ctx,next){if(specifier.endsWith('/paths.js'))return{url:${JSON.stringify(url('out/shared/paths.js'))},shortCircuit:true};if(specifier.endsWith('/wsl-entry-context.js'))return{url:${JSON.stringify(url(join(f.seed,'out/shared/wsl-entry-context.js')))},shortCircuit:true};if(ctx.parentURL===${JSON.stringify(url(target))}&&['tree-sitter','lmdb','fs-ext','@lancedb/lancedb','@duckdb/node-api'].includes(specifier)){appendFileSync(${JSON.stringify(trace)},specifier);throw Error('ACTUAL_CANDIDATE_LOAD_SENTINEL');}return next(specifier,ctx);}});`);
  const wrong=exec(f,target,[f.home],preload);assert.notEqual(wrong.status,0);assert.match(wrong.stderr,/context differs/);assert.equal(existsSync(trace),false);
  const granted=exec(f,target,[],preload);assert.notEqual(granted.status,0);assert.match(granted.stderr,/ACTUAL_CANDIDATE_LOAD_SENTINEL/);assert.equal(readFileSync(trace,'utf8'),'tree-sitter');
 }finally{f.clean();}
});

test('Installer recovery cannot run the actual native smoke entry',linuxOptions,async()=>{
 const f=ownedSourceFixture();try{
  const m=await recovery(f),target=join(f.seed,'out/bin/insrc-runtime-smoke.js'),trace=join(f.root,'installer-native-imports'),preload=join(f.root,'installer-native-order.mjs');copyFileSync('out/bin/insrc-runtime-smoke.js',target);
  writeFileSync(preload,`import{registerHooks}from'node:module';import{appendFileSync}from'node:fs';registerHooks({resolve(specifier,ctx,next){if(specifier.endsWith('/paths.js'))return{url:${JSON.stringify(url('out/shared/paths.js'))},shortCircuit:true};if(specifier.endsWith('/wsl-entry-context.js'))return{url:${JSON.stringify(url(join(f.seed,'out/shared/wsl-entry-context.js')))},shortCircuit:true};if(ctx.parentURL===${JSON.stringify(url(target))}&&['tree-sitter','lmdb','fs-ext','@lancedb/lancedb','@duckdb/node-api'].includes(specifier))appendFileSync(${JSON.stringify(trace)},specifier);return next(specifier,ctx);}});`);
  const refused=exec(f,target,[],preload);assert.notEqual(refused.status,0);assert.match(refused.stderr,/Independent WSL installer recovery authority required/);assert.equal(existsSync(trace),false);assert.equal(existsSync(join(m.config.state,'graph.lmdb')),false);
 }finally{f.clean();}
});
