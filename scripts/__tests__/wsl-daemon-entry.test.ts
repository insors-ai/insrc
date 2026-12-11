/* Copyright (c) Procix Software India. Licensed under the MIT License. */
import assert from 'node:assert/strict';
import test from 'node:test';
import { copyFileSync,existsSync,mkdirSync,readFileSync,writeFileSync } from 'node:fs';
import { join,resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { spawnSync } from 'node:child_process';
import { generateKeyPairSync } from 'node:crypto';
import { ownedSourceFixture } from './helpers/owned-source-fixture.js';
import { model,factory,linuxOptions,packageWslEntryOwner,selectApplication } from './helpers/wsl-entry-fixture.js';
const {build,stop}=await import('esbuild');
type Fixture=ReturnType<typeof ownedSourceFixture>;
type Model=ReturnType<typeof model>;

async function prepare(f:Fixture,body:(m:Model)=>string,ownerFactory:typeof factory=factory):Promise<Model>{
 const m=model(f);mkdirSync(join(f.seed,'out/daemon'),{recursive:true});
 mkdirSync(join(f.seed,'out/shared'),{recursive:true});
 copyFileSync('out/daemon/index.js',join(f.seed,'out/daemon/index.js'));
 const main=join(f.seed,'out/daemon/main.js');writeFileSync(main,body(m));selectApplication(m,main);
 try{
  const bundled=await build({entryPoints:['src/shared/paths.ts'],bundle:true,platform:'node',format:'esm',target:'node22',write:false,logLevel:'silent',
   banner:{js:'import{createRequire}from"node:module";const require=createRequire(import.meta.url);'},
   plugins:[{name:'same-entry-context',setup(b:any){b.onResolve({filter:/wsl-entry-context\.js$/},()=>({path:'./wsl-entry-context.js',external:true}));}}]});
  writeFileSync(join(f.seed,'out/shared/paths.js'),bundled.outputFiles[0].contents);
 }finally{stop();}
 const {privateKey}=generateKeyPairSync('rsa',{modulusLength:3072});
 await packageWslEntryOwner({sourceRoot:resolve('.'),installationRoot:f.seed,runtimeRoot:f.distribution,factorySource:ownerFactory(m.config),signingKey:privateKey.export({format:'pem',type:'pkcs8'})});
 return m;
}
function env(f:Fixture){return {...f.env,NODE_OPTIONS:'',NODE_PATH:'',WSL_DISTRO_NAME:'S1-port-model',INSRC_WSL_ADMITTED:'true',INSRC_WSL_QUALIFIED:'1',INSRC_DEV_MODE:'1'};}
function run(f:Fixture,preload?:string,node=join(f.distribution,'bin/node')){
 return spawnSync(node,[...(preload?['--import',preload]:[]),join(f.seed,'out/daemon/index.js')],{env:env(f),encoding:'utf8',timeout:30000});
}

test('Direct unprepared daemon refuses before the actual production body module is loaded',linuxOptions,()=>{
 const f=ownedSourceFixture();try{
  const trace=join(f.root,'module-load'),preload=join(f.root,'observe-load.mjs'),body=pathToFileURL(resolve('out/daemon/main.js')).href;
  writeFileSync(preload,`import{registerHooks}from'node:module';import{appendFileSync}from'node:fs';registerHooks({load(url,ctx,next){if(url===${JSON.stringify(body)})appendFileSync(${JSON.stringify(trace)},'body loaded');return next(url,ctx);}});`);
  const r=spawnSync(join(f.distribution,'bin/node'),['--import',preload,resolve('out/daemon/index.js')],{env:env(f),encoding:'utf8',timeout:30000});
  assert.notEqual(r.status,0);assert.match(r.stderr,/Authenticated WSL installed owner is unavailable/);assert.equal(existsSync(trace),false);assert.equal(existsSync(f.fakeTrace),false);
 }finally{f.clean();}
});

test('Unsupported native backend platform is refused before actual daemon body imports',linuxOptions,()=>{
 const f=ownedSourceFixture();try{
  const trace=join(f.root,'unsupported-body-load'),preload=join(f.root,'unsupported-platform.mjs'),body=pathToFileURL(resolve('out/daemon/main.js')).href;
  writeFileSync(preload,`import{registerHooks}from'node:module';import{appendFileSync}from'node:fs';Object.defineProperty(process,'platform',{value:'win32'});registerHooks({load(url,ctx,next){if(url===${JSON.stringify(body)})appendFileSync(${JSON.stringify(trace)},'body loaded');return next(url,ctx);}});`);
  const r=spawnSync(join(f.distribution,'bin/node'),['--import',preload,resolve('out/daemon/index.js')],{env:env(f),encoding:'utf8',timeout:30000});
  assert.notEqual(r.status,0);assert.match(r.stderr,/Unsupported native backend platform/);assert.equal(existsSync(trace),false);
 }finally{f.clean();}
});

test('Direct signed daemon loads real native and store sentinels only after admission and retains pre-existing port paths',linuxOptions,async()=>{
 const f=ownedSourceFixture();try{
  const events=join(f.root,'application-events'),preload=join(f.root,'pre-existing-port.mjs');
  writeFileSync(preload,`import{MessageChannel}from'node:worker_threads';const p=new MessageChannel();globalThis.entryPort=p.port1;globalThis.entryPeer=p.port2;`);
  const m=await prepare(f,m=>`
import './logger-sentinel.js';import './native-sentinel.js';import './store-sentinel.js';
import{appendFileSync}from'node:fs';import assert from'node:assert/strict';
import{PATHS}from'../shared/paths.js';import{wslEntryPathContext}from'../shared/wsl-entry-context.js';
globalThis.entryPort.once('message',()=>{assert.equal(wslEntryPathContext.getStore(),undefined);assert.equal(PATHS.insrc,${JSON.stringify(m.config.state)});appendFileSync(${JSON.stringify(events)},'callback\\n');globalThis.entryPort.close();globalThis.entryPeer.close();});
setImmediate(()=>globalThis.entryPeer.postMessage('probe'));
`);
  writeFileSync(join(f.seed,'out/daemon/logger-sentinel.js'),`import{appendFileSync}from'node:fs';appendFileSync(${JSON.stringify(events)},'logger\\n');`);
  writeFileSync(join(f.seed,'out/daemon/native-sentinel.js'),`import{createRequire}from'node:module';import{appendFileSync}from'node:fs';const native=createRequire(import.meta.url)('fs-ext');if(typeof native.flockSync!=='function')throw Error('native binding missing');appendFileSync(${JSON.stringify(events)},'native\\n');`);
  writeFileSync(join(f.seed,'out/daemon/store-sentinel.js'),`import{PATHS}from'../shared/paths.js';import{openSync,closeSync,appendFileSync}from'node:fs';closeSync(openSync(PATHS.insrc+'/store-open.fixture','wx',384));appendFileSync(${JSON.stringify(events)},'store\\n');`);
  const original=readFileSync(m.data,'utf8');const changed=structuredClone(m.record);changed.envelope='{}';writeFileSync(m.data,JSON.stringify(changed));
  const denied=run(f,preload);assert.notEqual(denied.status,0);assert.equal(existsSync(events),false);assert.equal(existsSync(join(m.config.state,'store-open.fixture')),false);
  writeFileSync(m.data,original);
  const wrongRuntime=run(f,preload,process.execPath);assert.notEqual(wrongRuntime.status,0);assert.match(wrongRuntime.stderr,/authenticated owned Node before loading the owner/);assert.equal(existsSync(events),false);
  const admitted=run(f,preload);assert.equal(admitted.status,0,admitted.stdout+admitted.stderr);
  assert.deepEqual(readFileSync(events,'utf8').trim().split('\n'),['logger','native','store','callback']);
  assert.equal(readFileSync(m.data+'.owner-close','utf8'),'closed\n');assert.equal(existsSync(f.fakeTrace),false);
 }finally{f.clean();}
});

test('Qualified direct entry reaches the actual production dependency graph while invalid grants cannot',linuxOptions,async()=>{
 const f=ownedSourceFixture();try{
  const m=await prepare(f,()=>readFileSync('out/daemon/main.js','utf8'));
  const events=join(f.root,'actual-graph'),preload=join(f.root,'observe-production-graph.mjs');
  const body=pathToFileURL(join(f.seed,'out/daemon/main.js')).href;
  writeFileSync(preload,`import{registerHooks}from'node:module';import{appendFileSync}from'node:fs';registerHooks({resolve(specifier,ctx,next){if(ctx.parentURL===${JSON.stringify(body)}){appendFileSync(${JSON.stringify(events)},specifier+'\\n');throw Error('ACTUAL_BODY_IMPORT_SENTINEL');}return next(specifier,ctx);}});`);
  const changed=structuredClone(m.record);changed.vectors.trust.wire='{}';writeFileSync(m.data,JSON.stringify(changed));
  assert.notEqual(run(f,preload).status,0);assert.equal(existsSync(events),false);
  writeFileSync(m.data,JSON.stringify(m.record));const admitted=run(f,preload);
  assert.notEqual(admitted.status,0);assert.match(admitted.stderr,/ACTUAL_BODY_IMPORT_SENTINEL/);assert.match(readFileSync(events,'utf8'),/node:worker_threads/);
  assert.equal(existsSync(join(m.config.state,'graph')),false);
 }finally{f.clean();}
});

test('WSL daemon workers admit before native bodies serialize starts and fence queued shutdown work',linuxOptions,async()=>{
 const f=ownedSourceFixture();try{
  const events=join(f.root,'worker-events');
  const m=await prepare(f,m=>`
import assert from'node:assert/strict';import{MessageChannel,Worker}from'node:worker_threads';import{readFileSync,writeFileSync,unlinkSync}from'node:fs';
const {startWorker,stopWslWorkerStarts}=await import('./threads/workers.js');
const services={connectWorker(){const {port1,port2}=new MessageChannel();return{workerData:{hubPort:port2},transferList:[port2],port:port1,disconnect(){port1.close();}};},reclaimArtifactWrites(){}};
const close=async started=>{const ended=new Promise(yes=>started.worker.once('exit',yes));started.worker.postMessage('close');assert.equal(await ended,0);await started.reclaimed;started.disconnect();};
const [first,second]=await Promise.all([startWorker(services,'first','admin-worker'),startWorker(services,'second','summary-worker')]);
await close(first);await close(second);
const bodyUrl=new URL('./threads/admin-worker.js',import.meta.url),compiled=readFileSync(bodyUrl);unlinkSync(bodyUrl);
await assert.rejects(startWorker(services,'source-only','admin-worker'),/measured compiled entries/);writeFileSync(bodyUrl,compiled);
let created;const observed=new Promise(yes=>{created=yes;});
const third=startWorker(services,'third','admin-worker',undefined,()=>created());
const queued=startWorker(services,'queued','summary-worker');const refused=assert.rejects(queued,/daemon is stopping/);
await observed;stopWslWorkerStarts();const started=await third;await refused;await close(started);
assert.equal(readFileSync(${JSON.stringify(events)},'utf8').split('worker:').length-1,3);
const original=readFileSync(${JSON.stringify(m.data)},'utf8'),bad=JSON.parse(original);bad.envelope='{}';writeFileSync(${JSON.stringify(m.data)},JSON.stringify(bad));
const unqualified=new Worker(new URL('./threads/wsl-entry-worker.js',import.meta.url),{workerData:{__insrcWslWorker:'admin-worker',__insrcWslWorkerSource:false,admitted:true,qualified:true}});
let failure='';unqualified.on('error',e=>{failure=e.message;});assert.notEqual(await new Promise(yes=>unqualified.once('exit',yes)),0);assert.ok(failure);writeFileSync(${JSON.stringify(m.data)},original);
assert.equal(readFileSync(${JSON.stringify(events)},'utf8').split('worker:').length-1,3);
`);
  const directory=join(f.seed,'out/daemon/threads');mkdirSync(directory,{recursive:true});
  copyFileSync('out/daemon/threads/wsl-entry-worker.js',join(directory,'wsl-entry-worker.js'));
  for(const name of ['admin-worker','summary-worker'])writeFileSync(join(directory,name+'.js'),`
import{workerData,parentPort}from'node:worker_threads';import{appendFileSync}from'node:fs';import{createRequire}from'node:module';import assert from'node:assert/strict';
import{PATHS}from'../../shared/paths.js';import{wslEntryPathContext}from'../../shared/wsl-entry-context.js';
assert.equal(typeof createRequire(import.meta.url)('fs-ext').flockSync,'function');assert.equal(PATHS.insrc,${JSON.stringify(m.config.state)});appendFileSync(${JSON.stringify(events)},'worker:${name}\\n');
parentPort.on('message',()=>{assert.equal(wslEntryPathContext.getStore(),undefined);assert.equal(PATHS.insrc,${JSON.stringify(m.config.state)});workerData.hubPort.close();parentPort.close();});
setTimeout(()=>parentPort.postMessage('worker-ready'),30);
`);
  try{
   const bundled=await build({entryPoints:['src/daemon/threads/workers.ts'],bundle:true,platform:'node',format:'esm',target:'node22',write:false,logLevel:'silent',
    banner:{js:'import{createRequire}from"node:module";const require=createRequire(import.meta.url);'},
    plugins:[{name:'entry-fixture-ports',setup(b:any){
     b.onResolve({filter:/wsl-entry-admission\.js$/},()=>({path:'../../shared/wsl-entry-admission.js',external:true}));
     b.onResolve({filter:/wsl-entry-context\.js$/},()=>({path:'../../shared/wsl-entry-context.js',external:true}));
     b.onResolve({filter:/logger\.js$/},()=>({path:'logger',namespace:'fixture-log'}));
     b.onLoad({filter:/.*/,namespace:'fixture-log'},()=>({contents:'export const getLogger=()=>({info(){},debug(){},warn(){},error(){},fatal(){}});',loader:'js'}));
    }}]});
   writeFileSync(join(directory,'workers.js'),bundled.outputFiles[0].contents);
  }finally{stop();}
  const r=run(f);assert.equal(r.status,0,r.stdout+r.stderr);
  assert.deepEqual(readFileSync(events,'utf8').trim().split('\n'),['worker:admin-worker','worker:summary-worker','worker:admin-worker']);
 }finally{f.clean();}
});

test('Direct daemon rejects a genuine owner returned for a different application operation',linuxOptions,async()=>{
 const f=ownedSourceFixture();try{
  const effect=join(f.root,'wrong-operation-effect');
  await prepare(f,()=>`import{writeFileSync}from'node:fs';writeFileSync(${JSON.stringify(effect)},'effect');`,config=>factory(config).replace('role:c.role,operation,','role:c.role,operation:"control",'));
  const r=run(f);assert.notEqual(r.status,0);assert.match(r.stderr,/different application operation/);assert.equal(existsSync(effect),false);
 }finally{f.clean();}
});
