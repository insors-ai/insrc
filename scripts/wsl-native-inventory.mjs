/* Copyright (c) Procix Software India. Licensed under the MIT License. */
// Build-time measurement only. Neither an admission grant nor a support gate.
import { createHash } from 'node:crypto';
import { spawnSync } from 'node:child_process';
import { constants, closeSync, fstatSync, lstatSync, openSync, readSync, readFileSync,
 readdirSync, readlinkSync, realpathSync, statfsSync } from 'node:fs';
import { createRequire } from 'node:module';
import { dirname, isAbsolute, join, relative, resolve, sep } from 'node:path';
import { inspectLinuxElf } from './package-linux-daemon-candidate.mjs';
import { runtimeInventory } from './node-runtime-store.mjs';

const hash = bytes => createHash('sha256').update(bytes).digest('hex');
const inside = (root, path) => path === root || path.startsWith(root + sep);
const need = (condition, reason) => { if (!condition) throw new Error('WSL candidate inventory unavailable: ' + reason); };
const json = file => JSON.parse(readFileSync(file, 'utf8'));
const order = (a,b) => a < b ? -1 : a > b ? 1 : 0;
const nativeName = /\.(?:node|so(?:\.[\w.-]+)?|dll|dylib|exe|a|wasm)$/i;

/** Open once; detect replacement/content changes and hash without loading code. */
export function inventoryFile(path,expected) {
 const fd=openSync(path,constants.O_RDONLY|constants.O_NOFOLLOW|constants.O_NONBLOCK);
 try {
  const before=fstatSync(fd,{bigint:true});need(before.isFile() && before.size<=4n*1024n**3n,'file type/size');
  if(expected)need(before.dev===expected.dev && before.ino===expected.ino && before.mode===expected.mode && before.nlink===expected.nlink,'file substituted');
  const digest=createHash('sha256'),buffer=Buffer.alloc(65536),magic=Buffer.alloc(8);let count=0,n;
  while((n=readSync(fd,buffer,0,buffer.length,null))>0){if(count===0)buffer.copy(magic,0,0,Math.min(n,8));digest.update(buffer.subarray(0,n));count+=n;need(BigInt(count)<=before.size,'growing file');}
  const after=fstatSync(fd,{bigint:true}),named=lstatSync(path,{bigint:true});
  need(before.dev===named.dev && before.ino===named.ino && before.mtimeNs===after.mtimeNs && before.ctimeNs===after.ctimeNs && named.ctimeNs===after.ctimeNs && before.size===after.size && BigInt(count)===before.size,'file changed');
  return {size:count,mode:Number(before.mode&0o777n),sha256:digest.digest('hex'),magic};
 }finally{closeSync(fd);}
}

function executable(name, paths) {
 for(const directory of paths){const file=join(directory,name);try{const actual=realpathSync(file),stat=lstatSync(actual);if(stat.isFile() && stat.mode&0o111)return actual;}catch(e){if(!['ENOENT','ENOTDIR'].includes(e.code))throw e;}}
 return null;
}
/** Presence/digests only: never invoke cloud CLIs or inspect their sessions. */
export function inventoryWslTools(paths=(process.env.PATH??'/usr/bin:/bin:/usr/sbin:/sbin').split(':').filter(isAbsolute)) {
 const required=['bash','git','gcc','g++','make','python3','readelf','pkg-config','ldconfig','as','ld','ar','ranlib','strip','tar','gzip'];
 const tools=[...required,'claude','codex','vibe','ollama','dbus-run-session','gnome-keyring-daemon'].map(name=>{
  const path=executable(name,paths);
  if(!path)return {name,required:required.includes(name),status:'unavailable'};
  const {magic,...file}=inventoryFile(path);return {name,required:required.includes(name),status:'present',path,...file};
 });
 const gcc=tools.find(t=>t.name==='gcc' && t.status==='present');
 if(gcc){
  const version=/gcc-(\d+)$/.exec(gcc.path)?.[1];
  for(const name of ['cc1','cc1plus','collect2','lto1','lto-wrapper']){
   const path=version?executable(name,['/usr/lib/gcc/x86_64-linux-gnu/'+version,'/usr/libexec/gcc/x86_64-linux-gnu/'+version]):null;
   if(!path)tools.push({name:'gcc:'+name,required:['cc1','cc1plus','collect2'].includes(name),status:'unavailable'});
   else{const {magic,...file}=inventoryFile(path);tools.push({name:'gcc:'+name,required:['cc1','cc1plus','collect2'].includes(name),status:'present',path,...file});}
  }
 }
 return tools;
}

function elf(file, tools, root) {
 const readelf=tools.find(t=>t.name==='readelf' && t.status==='present');need(readelf,'readelf absent');
 const inspection=spawnSync(readelf.path,['-h','-l','-d','-n','-V',file],{encoding:'utf8',timeout:15000,maxBuffer:2*1024*1024,env:{PATH:'/usr/bin:/bin',LC_ALL:'C'}});
 need(inspection.status===0 && !inspection.error,'ELF inspection failed');
 const description=inspection.stdout;
 const machine=/Machine:\s+([^\n]+)/.exec(description)?.[1]?.trim()??'unknown';
 const needed=[...description.matchAll(/\(NEEDED\)\s+Shared library: \[([^\]]+)\]/g)].map(m=>m[1]).sort(order);
 const searchPaths=[...description.matchAll(/\((?:RUNPATH|RPATH)\)[^\n]*\[([^\]]*)\]/g)].flatMap(m=>m[1].split(':'));
 const type=/Type:\s+(\S+)/.exec(description)?.[1]??'unknown';
 const foreign=type==='REL' || machine!=='Advanced Micro Devices X86-64' || /(?:^|[/.-])(?:musl|linuxmusl)(?:[/.-]|$)/.test(file);
 let compatible=false,reason=type==='REL'?'relocatable build input; not a runtime load target':null;
 if(!foreign){try{inspectLinuxElf(description);compatible=true;}catch(e){reason=e.message;}}
 const linkedLibraries=needed.map(name=>{
  need(/^[a-zA-Z0-9_.+-]+$/.test(name),'ELF dependency name');
  const allowed=path=>inside(root,path)||['/lib','/usr/lib','/lib64','/usr/lib64'].some(p=>inside(p,path));
  const locations=searchPaths.map(p=>resolve(p.replace(/\$(?:ORIGIN\b|\{ORIGIN\})/g,dirname(file)))).filter(p=>!p.includes('$') && allowed(p));
  locations.push('/lib/x86_64-linux-gnu','/usr/lib/x86_64-linux-gnu','/lib64','/usr/lib64');
  for(const location of locations){try{const path=realpathSync(join(location,name));need(allowed(path),'external ELF library');const {magic,...measured}=inventoryFile(path);return {name,status:'resolved',path,...measured};}catch(e){if(!['ENOENT','ENOTDIR'].includes(e.code))throw e;}}
  return {name,status:'unavailable'};
 });
 if(!foreign && linkedLibraries.some(l=>l.status==='unavailable')){compatible=false;reason='linked library unavailable';}
 return {format:'elf',type,machine,class:/Class:\s+(\S+)/.exec(description)?.[1]??'unknown',needed,searchPaths,linkedLibraries,
  descriptionSha256:hash(description),diagnostics:{sha256:hash(inspection.stderr),tail:inspection.stderr.slice(-2048)},candidate:!foreign,compatible,reason};
}

/** Read all actual files, not a native allowlist. Links cannot escape candidate.
 * .git and coordinator evidence are excluded from their own measured subject. */
function tree(root,filesystem) {
 const entries=[],natives=[],snapshots=new Map(),links=new Map();let total=0;
 function visit(directory){
  const fd=openSync(directory,constants.O_RDONLY|constants.O_NOFOLLOW|constants.O_DIRECTORY);
  try {
  const before=fstatSync(fd,{bigint:true}),mountId=filesystem?/^mnt_id:\s*(\d+)$/m.exec(readFileSync('/proc/self/fdinfo/'+fd,'utf8'))?.[1]:null;
  snapshots.set(directory,before);
  if(filesystem)need(statfsSync('/proc/self/fd/'+fd).type===0xef53 && String(before.dev)===filesystem.device && mountId===filesystem.mountId,'foreign or replaced candidate mount');
  for(const name of readdirSync(directory).sort(order)){
   if(directory===root && ['.git','.insrc'].includes(name))continue;
   const file=join(directory,name),path=relative(root,file),stat=lstatSync(file,{bigint:true});snapshots.set(file,stat);
   need(entries.length<300000,'tree entry bound');
   if(stat.isSymbolicLink()){
    const target=readlinkSync(file);need(!isAbsolute(target) && inside(root,realpathSync(file)),'external/broken link '+path);
    entries.push({path,kind:'link',target});
   }else if(stat.isDirectory()){
    need(!(stat.mode&0o022n),'writable directory '+path);entries.push({path,kind:'directory',mode:Number(stat.mode&0o777n)});visit(file);
   }else{
    need(stat.isFile() && stat.nlink>=1n,'unsupported candidate file '+path);
    const group=links.get(stat.dev+':'+stat.ino)??{paths:[],count:stat.nlink};
    need(group.count===stat.nlink,'hardlink topology changed');const hardlinkTo=group.paths[0];group.paths.push(path);links.set(stat.dev+':'+stat.ino,group);
    const {magic,...measured}=inventoryFile(file,stat);need(!(measured.mode&0o022),'writable file '+path);
    if(hardlinkTo)measured.hardlinkTo=hardlinkTo;
    total+=measured.size;need(total<=16*1024**3,'tree byte bound');entries.push({path,kind:'file',...measured});
    if(nativeName.test(name) || magic.subarray(0,4).equals(Buffer.from([127,69,76,70])))natives.push({path,...measured,elf:magic.subarray(0,4).equals(Buffer.from([127,69,76,70]))});
   }
  }
  const after=lstatSync(directory,{bigint:true});need(before.dev===after.dev && before.ino===after.ino && before.mtimeNs===after.mtimeNs && before.ctimeNs===after.ctimeNs,'directory changed');
  }finally{closeSync(fd);}
 }
 visit(root);
 for(const group of links.values())need(BigInt(group.paths.length)===group.count,'external or omitted candidate hardlink');
 for(const [path,before] of snapshots){
  const now=lstatSync(path,{bigint:true});
  need(['dev','ino','mode','uid','gid','nlink','size','mtimeNs','ctimeNs'].every(k=>now[k]===before[k]),'candidate changed during inventory');
 }
 return {entries,natives,total};
}

function candidatePackages(root,lock) {
 need(lock.lockfileVersion===3 && lock.packages && Object.hasOwn(lock.packages,''),'lock v3');
 const packages=[],byRoot=new Map(),missing=[];
 for(const [path,record] of Object.entries(lock.packages).sort(([a],[b])=>order(a,b))){
  need(path==='' || !isAbsolute(path) && !path.split('/').some(p=>['.','..',''].includes(p)),'lock path');
  const location=join(root,path);let actual;
  try{actual=realpathSync(location);}catch(e){if(e.code!=='ENOENT')throw e;missing.push({path,optional:record.optional===true,os:record.os??null,cpu:record.cpu??null});continue;}
  need(inside(root,actual),'package escape');
  const manifest=json(join(actual,'package.json'));need(typeof manifest.name==='string' && typeof manifest.version==='string','package identity '+path);
  need(record.link===true || !record.version || manifest.version===record.version,'lock version '+path);
  const item={path,realPath:relative(root,actual),name:manifest.name,version:manifest.version,integrity:record.integrity??null,
   link:record.link===true,manifestSha256:hash(readFileSync(join(actual,'package.json'))),dependencies:[],manifest};
  packages.push(item);byRoot.set(actual,item);
 }
 for(const item of packages){
  const from=join(root,item.realPath),resolver=createRequire(join(from,'package.json'));
  const dependencies={...(item.path===''?item.manifest.devDependencies:{}),...item.manifest.dependencies,...item.manifest.optionalDependencies};
  for(const [name,range] of Object.entries(dependencies??{}).sort(([a],[b])=>order(a,b))){
   need(/^(?:@[a-zA-Z0-9._-]+\/)?[a-zA-Z0-9._-]+$/.test(name),'dependency name');
   const optional=Object.hasOwn(item.manifest.optionalDependencies??{},name);let target=null;
   // Dependency package locations are distinct from built-in imports such as
   // string_decoder. Use a package subpath to obtain Node's package search list.
   for(const lookup of resolver.resolve.paths(name+'/package.json')??[]){
    if(!inside(root,lookup))continue;
    try{const path=realpathSync(join(lookup,name));need(inside(root,path) && byRoot.has(path),'unlocked resolver target '+name);target=byRoot.get(path).path;break;}
    catch(e){if(!['ENOENT','ENOTDIR'].includes(e.code))throw e;}
   }
   need(target!==null || optional,'missing required dependency '+item.name+' -> '+name);
   item.dependencies.push({name,range,optional,target,status:target===null?'unavailable':'resolved'});
  }
  delete item.manifest;
 }
 need(missing.every(p=>p.optional),'missing non-optional lock package');
 return {packages,missing};
}

/** Candidate resolution never imports application/native package entrypoints.
 * Every actual native file gets a package owner or an explicit shipped-helper
 * classification. The returned measurement does not grant execution authority. */
function measureCandidate(candidate,{runtimeRoot,archiveSha256,tools=inventoryWslTools(),filesystem}={}) {
 const root=realpathSync(candidate);need(root===resolve(candidate),'noncanonical candidate');
 const lockBytes=readFileSync(join(root,'package-lock.json')),closure=candidatePackages(root,JSON.parse(lockBytes));
 const measured=tree(root,filesystem),owners=[...closure.packages].sort((a,b)=>b.realPath.length-a.realPath.length);
 const natives=measured.natives.map(({elf:isElf,...file})=>{
  if(file.path.startsWith('docs/')){
   return {...file,package:null,role:'retained-evidence',format:isElf?'elf':'non-elf',candidate:false,
    compatible:false,needed:[],reason:'retained documentation artifact'};
  }
  const owner=owners.find(p=>p.realPath && (file.path===p.realPath || file.path.startsWith(p.realPath+'/')));
  const foreign=/\.(?:dll|dylib|exe|a|wasm)$/i.test(file.path)||/(?:^|[/.-])(?:win32|darwin|android|freebsd)(?:[/.-]|$)/.test(file.path)||/(?:^|\/)linux-(?:arm|ia32|riscv|ppc|s390)[^/]*\//.test(file.path);
  const info=isElf?elf(join(root,file.path),tools,root):{format:'non-elf',candidate:!foreign,compatible:false,needed:[],reason:foreign?'foreign or non-ELF artifact; retained, never loaded by inventory':'unrecognized native bytes'};
  return {...file,package:owner?.path??null,role:owner?'dependency':'shipped-helper',...info};
 });
 // Retained qualification bundles under docs remain measured source bytes.
 // Their frozen package metadata is not an installed runtime dependency.
 for(const entry of measured.entries.filter(e=>!e.path.startsWith('docs/')&&/(?:^|\/)node_modules\/(?:@[^/]+\/)?[^/]+\/package\.json$/.test(e.path))){
  need(closure.packages.some(p=>entry.path===p.realPath+'/package.json' || entry.path===p.path+'/package.json'),'installed package absent from lock '+entry.path);
 }
 const parts={source:[],dependencies:[],build:[],helpers:[],protocol:[],schemas:[],clients:[],compiler:[]};
 for(const entry of measured.entries){
  const p=entry.path;
  parts[p.startsWith('node_modules/')?'dependencies':p.startsWith('out/')||p.startsWith('packages/project-memory/dist/')?'build':'source'].push(entry);
  if(p.startsWith('scripts/')||p.startsWith('out/bin/'))parts.helpers.push(entry);
  if(p.startsWith('src/assets/wsl/'))parts.schemas.push(entry);
  if(/(?:wsl-(?:environment|runtime|evidence|codec)|source-protocol)/.test(p))parts.protocol.push(entry);
  if(/^(?:vscode-plugin|jetbrains-plugin)\//.test(p))parts.clients.push(entry);
  if(/(?:binding\.gyp|config\.gypi|CMakeLists\.txt|Makefile|\.npmrc|tsconfig.*\.json)$/.test(p))parts.compiler.push(entry);
 }
 const trees=Object.fromEntries(Object.entries(parts).map(([key,value])=>[key,hash(JSON.stringify(value))]));
 const unavailable=tools.filter(t=>t.required && t.status!=='present').map(t=>'tool:'+t.name);
 if(!runtimeRoot)unavailable.push('owned-runtime:unavailable');
 for(const file of natives)if(file.candidate && !file.compatible)unavailable.push('native:'+file.path);
 let runtime=null,runtimeRows=null;
 if(runtimeRoot){need(/^[a-f0-9]{64}$/.test(archiveSha256??''),'runtime archive digest');runtimeRows=runtimeInventory(runtimeRoot);runtime={root:realpathSync(runtimeRoot),archiveSha256,inventorySha256:hash(runtimeRows),node:inventoryFile(join(runtimeRoot,'bin/node')),npm:inventoryFile(join(runtimeRoot,'lib/node_modules/npm/bin/npm-cli.js'))};delete runtime.node.magic;delete runtime.npm.magic;}
 if(runtime){runtime.node.elf=elf(join(runtime.root,'bin/node'),tools,root);if(!runtime.node.elf.compatible)unavailable.push('owned-runtime:ELF-unavailable');}
 const nativeSubject=natives.map(n=>({...n,linkedLibraries:n.linkedLibraries?.map(l=>({
  ...l,path:l.path && inside(root,l.path)?'<candidate>/'+relative(root,l.path):l.path,
 }))}));
 trees.native=hash(JSON.stringify({files:nativeSubject,node:runtime?.node??null}));
 trees.tools=hash(JSON.stringify(tools));
 trees.node=runtime?hash(JSON.stringify({distribution:runtime.inventorySha256,node:runtime.node})):null;
 trees.npm=runtime?hash(runtimeInventory(join(runtime.root,'lib/node_modules/npm'))):null;
 const inventory={version:1,domain:'wsl-s1-native-inventory-v1',qualification:false,status:unavailable.length?'unavailable':'measured',unavailable,
  filesystem:filesystem??null,lockSha256:hash(lockBytes),trees,treeEntries:measured.entries.length,treeBytes:measured.total,buildInputs:parts.compiler,packages:closure.packages,missingOptional:closure.missing,natives,tools,runtime};
 return {inventory,candidateEntries:measured.entries,runtimeRows};
}

export function inventoryWslCandidate(candidate,options) {
 return measureCandidate(candidate,options).inventory;
}

/** Return the logical rows from the same measurement that matched admission. */
export function verifyWslCandidateProjection(expected,candidate,options) {
 const measured=measureCandidate(candidate,options);
 requireSameWslNativeInventory(expected,measured.inventory);
 need(measured.inventory.status==='measured' && measured.runtimeRows!==null,
  'projection requires a fully measured candidate and official runtime');
 return {
  candidateEntries:measured.candidateEntries,
  runtimeEntries:JSON.parse(measured.runtimeRows),
 };
}

/** A retained subject cannot silently omit a native file or resolution edge. */
export function requireSameWslNativeInventory(expected,actual) {
 need(JSON.stringify(expected)===JSON.stringify(actual),'candidate inventory drift or omitted binary');
}
