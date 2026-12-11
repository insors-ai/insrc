/* Copyright (c) Procix Software India. Licensed under the MIT License. */
import assert from 'node:assert/strict';
import test from 'node:test';
import { readFileSync,writeFileSync,mkdirSync,existsSync,chmodSync } from 'node:fs';
import { join,resolve } from 'node:path';
import { generateKeyPairSync } from 'node:crypto';
import { spawnSync,spawn } from 'node:child_process';
import { createServer } from 'node:net';
import { ownedSourceFixture } from './helpers/owned-source-fixture.js';
import { model,factory,linuxOptions,run,packageWslEntryOwner } from './helpers/wsl-entry-fixture.js';
const {canonicalJson}=await import(new URL('../../out/design/corpus/canonical.js',import.meta.url).href);
test('Unprepared installed WSL entries refuse before bootstrap fallback managed runtime or log effects',linuxOptions,()=>{
 const f=ownedSourceFixture();try{
  const trace=join(f.root,'forbidden');
  writeFileSync(join(f.scripts,'provision-node-runtime.sh'),`printf bootstrap >> '${trace}';exit 99;`);
  mkdirSync(join(f.seed,'tools'));writeFileSync(join(f.seed,'tools/node'),`#!/bin/sh\nprintf managed >> '${trace}';exit 99;`);chmodSync(join(f.seed,'tools/node'),0o700);
  for(const entry of ['insrc','insrc-mcp','daemon-ctl.sh']){const r=run(f,entry,'--help');assert.equal(r.status,2,r.stdout+r.stderr);assert.match(r.stderr,/unqualified/);}
  assert.equal(existsSync(trace),false);assert.equal(existsSync(join(f.root,'logs')),false);assert.equal(existsSync(f.fakeTrace),false);
 }finally{f.clean();}
});

test('Prepared source and bundle entries require genuine qualification and use only its bound toolchain',linuxOptions,async()=>{
 const {privateKey}=generateKeyPairSync('rsa',{modulusLength:3072});
 for(const bundle of [false,true]){
  const f=ownedSourceFixture();try{
   const m=model(f,bundle);await packageWslEntryOwner({sourceRoot:resolve('.'),installationRoot:f.seed,runtimeRoot:f.distribution,factorySource:factory(m.config),signingKey:privateKey.export({format:'pem',type:'pkcs8'})});
   for(const entry of ['insrc','insrc-mcp']){const r=run(f,entry);assert.equal(r.status,0,r.stdout+r.stderr);}
   const control=run(f,'daemon-ctl.sh','--help');assert.equal(control.status,1,control.stdout+control.stderr);assert.doesNotMatch(control.stderr,/unqualified|bootstrap unavailable/);
   assert.equal(existsSync(join(f.root,'logs')),false);assert.equal(existsSync(join(m.config.state,'logs/control')),true);
   assert.equal(readFileSync(m.effect,'utf8').trim().split('\n').length,2);assert.ok(readFileSync(m.effect,'utf8').includes(m.config.runtime));assert.equal(existsSync(f.fakeTrace),false);
   const changed=structuredClone(m.record);const wire=JSON.parse(changed.envelope);wire.signature=Buffer.alloc(64).toString('base64');changed.envelope=canonicalJson(wire);writeFileSync(m.data,JSON.stringify(changed));
   const before=readFileSync(m.effect,'utf8'),r=run(f,'insrc');assert.notEqual(r.status,0,r.stdout+r.stderr);assert.equal(readFileSync(m.effect,'utf8'),before);
  }finally{f.clean();}
 }
});

test('Changed owner runtime trust or live context cannot reach installed application fallback',linuxOptions,async()=>{
 const {privateKey}=generateKeyPairSync('rsa',{modulusLength:3072});
 const f=ownedSourceFixture();try{
  const m=model(f);await packageWslEntryOwner({sourceRoot:resolve('.'),installationRoot:f.seed,runtimeRoot:f.distribution,factorySource:factory(m.config),signingKey:privateKey.export({format:'pem',type:'pkcs8'})});
  for(const mutate of [(v:typeof m.record)=>{v.vectors.trust.wire='{}';},(v:typeof m.record)=>{v.observation.context.binding.generation++;}]){
   const value=structuredClone(m.record);mutate(value);writeFileSync(m.data,JSON.stringify(value));const r=run(f,'insrc-mcp');assert.notEqual(r.status,0,r.stdout+r.stderr);assert.equal(existsSync(m.effect),false);
  }
  writeFileSync(m.data,JSON.stringify(m.record));writeFileSync(join(f.seed,'out/wsl-owner/factory.mjs'),'throw Error("tampered capsule executed")');
  const r=run(f,'insrc');assert.notEqual(r.status,0);assert.equal(existsSync(m.effect),false);assert.doesNotMatch(r.stderr,/tampered capsule executed/);
 }finally{f.clean();}
});

test('Installed application entry needs a distinct production grant and rejects altered bootstrap runtime',linuxOptions,async()=>{
 const {privateKey}=generateKeyPairSync('rsa',{modulusLength:3072});
 const f=ownedSourceFixture();try{
  const m=model(f,false,'production');await packageWslEntryOwner({sourceRoot:resolve('.'),installationRoot:f.seed,runtimeRoot:f.distribution,factorySource:factory(m.config),signingKey:privateKey.export({format:'pem',type:'pkcs8'})});
  const r=run(f,'insrc');assert.equal(r.status,0,r.stdout+r.stderr);const before=readFileSync(m.effect,'utf8');
  const changed=structuredClone(m.record);changed.envelope=changed.vectors.grants.qualification.wire;writeFileSync(m.data,JSON.stringify(changed));
  assert.notEqual(run(f,'insrc').status,0);assert.equal(readFileSync(m.effect,'utf8'),before);
  writeFileSync(m.data,JSON.stringify(m.record));writeFileSync(join(f.distribution,'bin/node'),'#!/bin/sh\nexit 99\n');
  const denied=run(f,'insrc-mcp');assert.notEqual(denied.status,0);assert.match(denied.stderr,/owned runtime changed/);assert.equal(readFileSync(m.effect,'utf8'),before);
 }finally{f.clean();}
});

test('Typed WSL entry scope gates toolchain and source absence before fallback and binds private paths',linuxOptions,()=>{
 const f=ownedSourceFixture();try{
  const m=model(f),core=new URL('../../out/shared/wsl-entry-admission.js',import.meta.url).href;
  const module=join(f.root,'typed-owner.mjs');
  const code=factory(m.config).replace("from'insrc:wsl-entry-core'",`from${JSON.stringify(core)}`)+`
import assert from 'node:assert/strict';
const {resolveOwnedToolchain}=await import(${JSON.stringify(new URL('../../out/shared/owned-node-runtime.js',import.meta.url).href)});
await assert.rejects(resolveOwnedToolchain(c.root,c.state),/authenticated enrolled owner/);
const lease=await open('control',c.root);
await lease.run(c.root,async()=>{
 assert.deepEqual(await resolveOwnedToolchain(c.root,c.state),c.toolchain);
 const {PATHS}=await import(${JSON.stringify(new URL('../../out/shared/paths.js',import.meta.url).href)});
 assert.equal(PATHS.insrc,c.state);assert.equal(PATHS.logDir,c.state+'/logs');
 const {resolveSourceLaunch}=await import(${JSON.stringify(new URL('../../out/shared/source-routing.js',import.meta.url).href)});
 assert.equal(await resolveSourceLaunch(c.state),undefined);
 await assert.rejects(resolveOwnedToolchain(c.root,c.state+'/different'),/context differs/);
});


await lease.close();
const retained=await open('control',c.root);
const changed=JSON.parse(readFileSync(c.data,'utf8'));
changed.observation.environment.observation.bootId='00000000-0000-4000-8000-000000000000';
import{writeFileSync}from'node:fs';writeFileSync(c.data,JSON.stringify(changed));
await assert.rejects(retained.recheck(c.root),/boot changed/);
await retained.close();
const {PATHS}=await import(${JSON.stringify(new URL('../../out/shared/paths.js',import.meta.url).href)});
assert.throws(()=>PATHS.insrc,/authenticated entry admission/);
process.stdout.write('typed owned entry checked');
`;
  writeFileSync(module,code);
  const r=spawnSync(join(f.distribution,'bin/node'),[module],{env:{...f.env,NODE_OPTIONS:'',NODE_PATH:'',WSL_DISTRO_NAME:'S1-port-model'},encoding:'utf8',timeout:30000});
  assert.equal(r.status,0,r.stdout+r.stderr);assert.match(r.stdout,/typed owned entry checked/);assert.equal(existsSync(m.effect),false);assert.equal(existsSync(f.fakeTrace),false);
 }finally{f.clean();}
});

test('Qualified status dispatch uses its enrolled socket and owner closure failure is terminal',linuxOptions,async()=>{
 const {privateKey}=generateKeyPairSync('rsa',{modulusLength:3072});
 const f=ownedSourceFixture();const servers:ReturnType<typeof createServer>[]=[];
 try{
  const m=model(f);await packageWslEntryOwner({sourceRoot:resolve('.'),installationRoot:f.seed,runtimeRoot:f.distribution,factorySource:factory(m.config),signingKey:privateKey.export({format:'pem',type:'pkcs8'})});
  mkdirSync(join(f.home,'.insrc'),{recursive:true});writeFileSync(join(m.config.state,'daemon.pid'),String(process.pid));
  const calls:string[]=[];
  for(const [name,path]of [['enrolled',join(m.config.state,'daemon.sock')],['decoy',join(f.home,'.insrc/daemon.sock')]] as const){
   const server=createServer(socket=>{socket.on('data',bytes=>{calls.push(name);assert.equal(JSON.parse(bytes.toString()).method,'daemon.status');socket.end(JSON.stringify({id:1,result:{running:true}})+'\n');});});servers.push(server);
   await new Promise<void>((yes,no)=>{server.once('error',no);server.listen(path,yes);});
  }
  const child=spawn('/bin/bash',[join(f.scripts,'daemon-ctl.sh'),'status'],{env:{...f.env,WSL_DISTRO_NAME:'S1-port-model',INSRC_DAEMON_ROOT:f.seed},stdio:['ignore','pipe','pipe']});let output='';
  child.stdout.on('data',bytes=>{output+=bytes;});child.stderr.on('data',bytes=>{output+=bytes;});
  const timer=setTimeout(()=>child.kill('SIGKILL'),30000);
  try{assert.equal(await new Promise<number|null>((yes,no)=>{child.once('error',no);child.once('close',yes);}),0,output);}finally{clearTimeout(timer);}
  assert.deepEqual(calls,['enrolled']);
  const failed=spawnSync('/bin/bash',['-c','. "$1"; insrc_wsl_entry_open "$2" control || exit 2; printf "" > "$3"; exit 0','entry-close-test',join(f.scripts,'node-runtime-env.sh'),f.seed,m.data+'.close-fail'],{env:{...f.env,WSL_DISTRO_NAME:'S1-port-model'},encoding:'utf8',timeout:30000});
  assert.equal(failed.status,2,failed.stdout+failed.stderr);assert.match(failed.stderr,/entry owner did not close|fixture owner close failed/);
 }finally{await Promise.all(servers.map(server=>new Promise<void>(yes=>server.close(()=>yes()))));f.clean();}
});
