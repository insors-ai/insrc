/* Copyright (c) Procix Software India. Licensed under the MIT License. */
import assert from 'node:assert/strict';
import test from 'node:test';
import { chmodSync, copyFileSync, existsSync, linkSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, symlinkSync, unlinkSync, writeFileSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { dirname, join, resolve } from 'node:path';
import { tmpdir } from 'node:os';
const { inventoryWslCandidate, inventoryWslTools, requireSameWslNativeInventory } = await import(new URL('../wsl-native-inventory.mjs',import.meta.url).href);
const { createWslCandidateBuildEnvironment } = await import(new URL('../prepare-wsl-native-candidate.mjs',import.meta.url).href);

function fixture(t: test.TestContext): string {
 const root=mkdtempSync(join(tmpdir(),'insrc-wsl-inventory-'));chmodSync(root,0o700);t.after(()=>rmSync(root,{recursive:true,force:true}));
 const put=(path:string,content:unknown)=>{mkdirSync(join(root,path,'..'),{recursive:true,mode:0o700});writeFileSync(join(root,path),typeof content==='string'?content:JSON.stringify(content),{mode:0o600});};
 put('package.json',{name:'candidate',version:'1.0.0',dependencies:{parser:'1.0.0'}});
 put('node_modules/parser/package.json',{name:'parser',version:'1.0.0',exports:'./index.js',dependencies:{'new-transitive-native':'2.0.0'}});
 put('node_modules/parser/index.js',"throw new Error('inventory executed candidate code');\n");
 put('node_modules/parser/node_modules/new-transitive-native/package.json',{name:'new-transitive-native',version:'2.0.0',main:'./index.js'});
 put('node_modules/parser/node_modules/new-transitive-native/index.js',"throw new Error('inventory executed transitive code');\n");
 put('node_modules/parser/node_modules/new-transitive-native/additional.dll','MZ synthetic foreign artifact: never a load/qualification proof');
 put('node_modules/parser/binding.gyp',{targets:[{target_name:'parser',sources:['parser.cc']}]});
 put('package-lock.json',{lockfileVersion:3,packages:{'':{name:'candidate',version:'1.0.0'},'node_modules/parser':{version:'1.0.0'},'node_modules/parser/node_modules/new-transitive-native':{version:'2.0.0'},'node_modules/unavailable-platform-optional':{version:'1.0.0',optional:true,os:['darwin']}}});
 return root;
}

test('Native inventory follows candidate lock/resolver closure and detects an omitted native binary',t=>{
 const root=fixture(t),before=inventoryWslCandidate(root,{tools:[]});
 assert.equal(before.qualification,false);assert.equal(before.packages.length,3);
 const parser=before.packages.find((p:{name:string})=>p.name==='parser');
 assert.equal(parser.dependencies[0].target,'node_modules/parser/node_modules/new-transitive-native');
 assert.equal(before.natives.length,1);assert.equal(before.natives[0].package,parser.dependencies[0].target);
 assert.equal(before.natives[0].candidate,false,'foreign fixture bytes never prove candidate loading');
 assert.equal(before.missingOptional[0].path,'node_modules/unavailable-platform-optional');
 assert.ok(before.buildInputs.some((p:{path:string})=>p.path.endsWith('/binding.gyp')));
 assert.match(before.trees.native,/^[a-f0-9]{64}$/);
 if(process.platform==='linux')assert.throws(()=>inventoryWslCandidate(root,{tools:[],filesystem:{device:'0',mountId:'0'}}),/foreign or replaced candidate mount/);
 requireSameWslNativeInventory(before,inventoryWslCandidate(root,{tools:[]}));
 const binary=join(root,before.natives[0].path);unlinkSync(binary);
 const omitted=inventoryWslCandidate(root,{tools:[]});
 assert.throws(()=>requireSameWslNativeInventory(before,omitted),/omitted binary/);
 assert.throws(()=>requireSameWslNativeInventory({...before,natives:[]},before),/omitted binary/);
 writeFileSync(binary,'changed bytes',{mode:0o600});
 assert.throws(()=>requireSameWslNativeInventory(before,inventoryWslCandidate(root,{tools:[]})),/inventory drift/);
 const unknown=join(root,'node_modules/parser/unknown.node');writeFileSync(unknown,'corrupt native bytes',{mode:0o600});
 const corrupt=inventoryWslCandidate(root,{tools:[]});assert.ok(corrupt.unavailable.includes('native:node_modules/parser/unknown.node'));
 for(const platform of ['darwin-arm64','darwin-x64','win32-x64'])writeFileSync(join(root,'node_modules/parser/variant-'+platform+'.node'),'foreign platform fixture',{mode:0o600});
 assert.ok(inventoryWslCandidate(root,{tools:[]}).natives.filter((n:{path:string})=>n.path.includes('/variant-')).every((n:{candidate:boolean})=>!n.candidate));
});

test('Retained documentation package metadata is measured as source outside the installed closure',t=>{
 const root=fixture(t);
 const before=inventoryWslCandidate(root,{tools:[]});
 const archived=join(root,'docs','frozen-harness','node_modules','archive-only');
 mkdirSync(archived,{recursive:true,mode:0o700});
 writeFileSync(join(archived,'package.json'),'{"name":"archive-only","version":"1.0.0"}',{mode:0o600});
 writeFileSync(join(archived,'capture.node'),Buffer.from([0x7f,0x45,0x4c,0x46]),{mode:0o600});
 const after=inventoryWslCandidate(root,{tools:[]});
 assert.deepEqual(after.packages,before.packages);
 assert.equal(after.natives.find((file: {path:string})=>file.path.endsWith('capture.node'))?.candidate,false);
 assert.notEqual(after.trees.source,before.trees.source);
 assert.equal(after.trees.dependencies,before.trees.dependencies);
 const installed=join(root,'node_modules','archive-only');
 mkdirSync(installed,{mode:0o700});
 writeFileSync(join(installed,'package.json'),'{"name":"archive-only","version":"1.0.0"}',{mode:0o600});
 assert.throws(()=>inventoryWslCandidate(root,{tools:[]}),/installed package absent from lock/);
});

test('Candidate inventory refuses missing required packages unlocked resolution and escaping links',t=>{
 const root=fixture(t),manifest=join(root,'node_modules/parser/node_modules/new-transitive-native/package.json');
 const saved=readFileSync(manifest);unlinkSync(manifest);
 assert.throws(()=>inventoryWslCandidate(root,{tools:[]}),/ENOENT|unavailable/);writeFileSync(manifest,saved,{mode:0o600});
 const lockPath=join(root,'package-lock.json'),lock=JSON.parse(readFileSync(lockPath,'utf8'));
 delete lock.packages['node_modules/parser/node_modules/new-transitive-native'];writeFileSync(lockPath,JSON.stringify(lock));
 assert.throws(()=>inventoryWslCandidate(root,{tools:[]}),/unlocked resolver/);
 lock.packages['node_modules/parser/node_modules/new-transitive-native']={version:'2.0.0'};writeFileSync(lockPath,JSON.stringify(lock));
 symlinkSync(join(tmpdir(),'definitely-not-in-this-candidate'),join(root,'outside.node'));
 assert.throws(()=>inventoryWslCandidate(root,{tools:[]}),/ENOENT|external\/broken link/);
});

test('Lock packages whose names match Node built-ins retain their package dependency edges',t=>{
 const root=fixture(t),parent=join(root,'node_modules/parser/package.json'),manifest=JSON.parse(readFileSync(parent,'utf8'));
 manifest.dependencies.string_decoder='1.0.0';writeFileSync(parent,JSON.stringify(manifest));
 const directory=join(root,'node_modules/string_decoder');mkdirSync(directory,{mode:0o700});
 writeFileSync(join(directory,'package.json'),JSON.stringify({name:'string_decoder',version:'1.0.0'}),{mode:0o600});
 const path=join(root,'package-lock.json'),lock=JSON.parse(readFileSync(path,'utf8'));lock.packages['node_modules/string_decoder']={version:'1.0.0'};writeFileSync(path,JSON.stringify(lock));
 const result=inventoryWslCandidate(root,{tools:[]}),edge=result.packages.find((p:{name:string})=>p.name==='parser').dependencies.find((d:{name:string})=>d.name==='string_decoder');
 assert.equal(edge.status,'resolved');assert.equal(edge.target,'node_modules/string_decoder');
});

test('Candidate hardlinks retain exact internal topology and reject external or omitted links',t=>{
 const root=fixture(t),original=join(root,'node_modules/parser/node_modules/new-transitive-native/additional.dll');
 const alias=join(root,'node_modules/parser/internal-alias.dll');linkSync(original,alias);
 const inventory=inventoryWslCandidate(root,{tools:[]});
 assert.equal(inventory.natives.length,2);assert.equal(inventory.natives.filter((n:{hardlinkTo?:string})=>n.hardlinkTo!==undefined).length,1);
 const outside=mkdtempSync(join(tmpdir(),'insrc-wsl-inventory-outside-'));t.after(()=>rmSync(outside,{recursive:true,force:true}));
 linkSync(original,join(outside,'external.dll'));
 assert.throws(()=>inventoryWslCandidate(root,{tools:[]}),/external or omitted candidate hardlink/);
});

test('CLI and Ollama inventory measures presence without invoking tools or reading credentials',t=>{
 const root=fixture(t),tools=join(root,'tools');mkdirSync(tools,{mode:0o700});
 const marker=join(root,'must-not-exist');
 for(const name of ['codex','claude','vibe','ollama'])writeFileSync(join(tools,name),'#!/bin/sh\ntouch '+marker+'\n',{mode:0o700});
 const inventory=inventoryWslTools([tools]);
 assert.ok(inventory.filter((p:{status:string})=>p.status==='present').every((p:{sha256:string})=>/^[a-f0-9]{64}$/.test(p.sha256)));
 assert.equal(existsSync(marker),false);
 const result=inventoryWslCandidate(root,{tools:inventory});
 assert.equal(result.status,'unavailable');assert.ok(result.unavailable.includes('tool:gcc'));
});

test('Fresh candidate preparation refuses invalid context before checkout package hooks or build effects',t=>{
 const root=fixture(t),before=readdirSync(root).sort();
 const result=spawnSync(process.execPath,['scripts/prepare-wsl-native-candidate.mjs',root,'a'.repeat(40),join(root,'absent-archive'),root],{encoding:'utf8',timeout:10000});
 assert.equal(result.status,2,result.stderr);
 assert.equal(JSON.parse(result.stdout).phase,'unavailable');
 assert.deepEqual(readdirSync(root).sort(),before);
 assert.equal(existsSync(join(root,'.insrc')),false);
});

test('Owned npm accepts distinct private empty user and global configs without inherited settings',t=>{
 const root=fixture(t),work=join(root,'build-environment');mkdirSync(work,{mode:0o700});
 const env=createWslCandidateBuildEnvironment(work);
 assert.notEqual(env.npm_config_userconfig,env.npm_config_globalconfig);
 assert.equal(readFileSync(env.npm_config_userconfig,'utf8'),'');assert.equal(readFileSync(env.npm_config_globalconfig,'utf8'),'');
 const npm=resolve(dirname(process.execPath),'../lib/node_modules/npm/bin/npm-cli.js');
 const observed=spawnSync(process.execPath,[npm,'--version'],{cwd:root,env,encoding:'utf8',timeout:15000});
 assert.equal(observed.status,0,observed.stderr);assert.match(observed.stdout.trim(),/^\d+\.\d+\.\d+$/);
 assert.throws(()=>createWslCandidateBuildEnvironment(work),/EEXIST/,'partial environment must not be silently reused');
});

test('Native ELF inventory records actual architecture and linked library bytes without executing the candidate',{
 skip:process.platform!=='linux'||process.arch!=='x64'||!existsSync('/usr/bin/readelf'),
},t=>{
 const root=fixture(t),file=join(root,'node_modules/parser/node_modules/new-transitive-native/additional.dll');
 copyFileSync('/usr/bin/true',file);chmodSync(file,0o600);
 const result=inventoryWslCandidate(root),native=result.natives.find((n:{path:string})=>n.path.endsWith('additional.dll'));
 assert.equal(native.format,'elf');assert.equal(native.machine,'Advanced Micro Devices X86-64');
 assert.ok(native.needed.includes('libc.so.6'));
 const libc=native.linkedLibraries.find((l:{name:string})=>l.name==='libc.so.6');
 assert.equal(libc.status,'resolved');assert.match(libc.sha256,/^[a-f0-9]{64}$/);
});

test('Relocatable compiler output is retained as build input rather than a runtime load target',{
 skip:process.platform!=='linux'||process.arch!=='x64'||!existsSync('/usr/bin/readelf')||!existsSync('/usr/bin/gcc'),
},t=>{
 const root=fixture(t),object=join(root,'node_modules/parser/compiler-output.o');
 const compiler=spawnSync('/usr/bin/gcc',['-x','c','-c','-o',object,'-'],{input:'int inventory_fixture(void){return 1;}\n',encoding:'utf8',timeout:15000});
 assert.equal(compiler.status,0,compiler.stderr);chmodSync(object,0o600);
 const result=inventoryWslCandidate(root),entry=result.natives.find((n:{path:string})=>n.path.endsWith('compiler-output.o'));
 assert.equal(entry.format,'elf');assert.equal(entry.type,'REL');assert.equal(entry.candidate,false);
 assert.equal(entry.machine,'Advanced Micro Devices X86-64');assert.match(entry.reason,/build input/);
 assert.ok(!result.unavailable.includes('native:node_modules/parser/compiler-output.o'));
});

test('Build owner records naturally exited adopted helpers and refuses failed or surviving descendants',{
 skip:process.platform!=='linux'||!existsSync('/usr/bin/python3'),
},()=>{
 const result=spawnSync('/usr/bin/python3',['-I','-S','-B','-c',String.raw`
import runpy,signal,os
n=runpy.run_path('scripts/__tests__/fixtures/wsl-native-candidate-driver.py',run_name='fixture')
def expired(*_):raise RuntimeError('owner fixture deadline')
signal.signal(signal.SIGALRM,expired);signal.alarm(15)
env={'PATH':'/usr/bin:/bin'}
code="import os,time;p=os.fork();time.sleep(.02) if p==0 else os._exit(0);os._exit(0)"
out,closed=n['build_owner'](['/usr/bin/python3','-I','-S','-B','-c',code],env)
assert out==b'' and len(closed)==1 and closed[0]['exitCode']==0
for code,reason in [
 ("import os,time;p=os.fork();time.sleep(.02) if p==0 else os._exit(0);os._exit(7)",'nonzero adopted'),
 ("import os,time;p=os.fork();os._exit(0) if p else None;os.close(1);os.close(2);time.sleep(30)",'live descendant'),
]:
 try:n['build_owner'](['/usr/bin/python3','-I','-S','-B','-c',code],env)
 except RuntimeError as e:assert reason in str(e),str(e)
 else:raise AssertionError('unclosed/failed build accepted')
try:os.waitpid(-1,os.WNOHANG)
except ChildProcessError:pass
else:raise AssertionError('owner fixture leaked a child')
print('owned build child closure checked')
`],{encoding:'utf8',timeout:20000});
 assert.equal(result.status,0,result.stderr);assert.match(result.stdout,/owned build child closure checked/);
});

test('Recorded WSL candidate preparation matches pinned source runtime inventory and actual closure',()=>{
 const directory='docs/epics/deliver-native-windows-daemon-E20261206b96c4010/evidence';
 const proof=JSON.parse(readFileSync(join(directory,'s1-t10-native-candidate-development-2026-12-08.json'),'utf8'));
 const digest=(b:Uint8Array)=>createHash('sha256').update(b).digest('hex');
 assert.equal(proof.qualification,false);
 for(const [file,sha] of Object.entries(proof.sourceHashes)){
  const retained=file==='scripts/wsl-native-inventory.mjs'
   ?join(directory,'s1-t10-frozen-source','wsl-native-inventory.mjs'):file;
  assert.equal(digest(readFileSync(retained)),sha,retained);
 }
 const bytes=readFileSync(join(directory,proof.inventoryFile));assert.equal(digest(bytes),proof.inventorySha256);
 const record=JSON.parse(bytes.toString()),inventory=record.inventory;
 assert.equal(record.qualification,false);assert.equal(record.sourceCommit,proof.sourceCommit);
 assert.equal(record.producerSha256,proof.sourceHashes['scripts/prepare-wsl-native-candidate.mjs']);
 assert.equal(proof.run.jobId,proof.dispatch.jobId);assert.equal(proof.run.build.exitCode,0);
 const result=JSON.parse(proof.run.build.stdout);
 assert.equal(result.phase,'completed');assert.equal(result.actorsClosed,true);assert.equal(result.sourceCommit,record.sourceCommit);
 assert.equal(result.receipt.sha256,proof.inventorySha256);assert.equal(result.receipt.qualification,false);
 assert.ok(result.adoptedClosed.length>0);assert.ok(result.adoptedClosed.every((p:{exitCode:number})=>p.exitCode===0));
 assert.equal(record.cleanup.confirmedClosed,true);assert.equal(proof.innerCleanup.confirmedClosed,true);
 assert.equal(record.prepared.buildExitCode,0);assert.equal(record.prepared.runId,record.buildRunId);
 assert.equal(record.buildPolicy.nodeVersion,'22.22.1');assert.equal(record.buildPolicy.nativeHeaders,'owned-runtime/include/node');
 assert.equal(record.buildPolicy.liveProviders,false);assert.notEqual(record.buildPolicy.userConfig,record.buildPolicy.globalConfig);
 assert.equal(inventory.status,'measured');assert.deepEqual(inventory.unavailable,[]);
 assert.equal(inventory.packages.length,result.packageCount);assert.equal(inventory.natives.length,result.nativeCount);
 assert.equal(result.packageCount,682);assert.equal(result.nativeCount,185);
 assert.equal(inventory.runtime.archiveSha256,'07c8aafa60644fb81adefa1ee7da860eb1920851ffdc9a37020ab0be47fbc10e');
 assert.equal(inventory.runtime.node.elf.machine,'Advanced Micro Devices X86-64');assert.equal(inventory.runtime.node.elf.compatible,true);
 assert.ok(inventory.tools.filter((t:{required:boolean})=>t.required).every((t:{status:string})=>t.status==='present'));
 for(const name of ['tree-sitter','tree-sitter-typescript','lmdb','@lancedb/lancedb','@duckdb/node-api','fs-ext','keytar'])assert.ok(inventory.packages.some((p:{name:string})=>p.name===name),name);
 assert.ok(inventory.natives.some((n:{hardlinkTo?:string})=>n.hardlinkTo!==undefined));
 assert.ok(inventory.natives.filter((n:{candidate:boolean})=>n.candidate).every((n:{compatible:boolean})=>n.compatible));
 assert.equal(proof.export.jobId,proof.export.dispatch.jobId);assert.equal(proof.export.inventorySha256,proof.inventorySha256);
});
