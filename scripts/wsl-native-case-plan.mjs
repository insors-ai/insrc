/* Copyright (c) Procix Software India. Licensed under the MIT License. */
// A closed proving policy over the exhaustive T10 measurement. Data only:
// planning does not load a module, execute a helper or grant admission.
import { createHash } from 'node:crypto';

export const WSL_GRAMMAR_SAMPLES=Object.freeze({
 'tree-sitter-c':[['default','int main(void) { return 0; }']],
 'tree-sitter-cpp':[['default','int main() { return 0; }']],
 'tree-sitter-c-sharp':[['default','class Example { int Value() { return 1; } }']],
 'tree-sitter-go':[['default','package main\nfunc main() {}']],
 'tree-sitter-java':[['default','class Example { int value() { return 1; } }']],
 'tree-sitter-javascript':[['default','const value = 1;']],
 'tree-sitter-kotlin':[['default','fun main() { val value = 1 }']],
 'tree-sitter-python':[['default','def example():\n    return 1\n']],
 'tree-sitter-rust':[['default','fn main() { let value = 1; }']],
 'tree-sitter-scala':[['default','object Example { val value = 1 }']],
 'tree-sitter-typescript':[['typescript','const value: number = 1;'],['tsx','const value = <span />;']],
 '@derekstride/tree-sitter-sql':[['default','SELECT 1;']],
});
const operations=Object.freeze({
 'tree-sitter':'parser-core','lmdb':'lmdb','@lancedb/lancedb':'lance','@duckdb/node-api':'duckdb','fs-ext':'flock',
 'keytar':'credential','@parcel/watcher':'watcher','@napi-rs/canvas':'canvas','sharp':'sharp',
 'onnxruntime-node':'onnx-load','oracledb':'oracle-load','msgpackr':'msgpackr','esbuild':'esbuild',
});
const nativeOwners=new Set(['@duckdb/node-bindings-linux-x64','@lancedb/lancedb-linux-x64-gnu',
 '@lmdb/lmdb-linux-x64','@msgpackr-extract/msgpackr-extract-linux-x64','@napi-rs/canvas-linux-x64-gnu',
 '@parcel/watcher-linux-x64-glibc','@img/sharp-linux-x64','@img/sharp-libvips-linux-x64','@esbuild/linux-x64',
 ...Object.keys(operations),...Object.keys(WSL_GRAMMAR_SAMPLES)]);
const helpers=Object.freeze({
 'out/bin/insrc-source-actor':{args:['preflight'],code:0,text:'SUPPORTED'},
 'out/bin/insrc-process-broker':{args:[],code:1,text:'ERROR invalid-target 22'},
 'out/bin/insrc-managed-temp-removal':{args:[],code:2,text:null},
});
const need=(ok,reason)=>{if(!ok)throw new Error('WSL native case plan unavailable: '+reason);};
const hash=value=>createHash('sha256').update(JSON.stringify(value)).digest('hex');
function path(value){need(typeof value==='string' && value.length>0 && value.length<=4096 && !/[\\\x00-\x1f\x7f]/.test(value)
 && !value.startsWith('/') && value.split('/').every(p=>p && p!=='.' && p!=='..'),'relative path');return value;}

/** Every runtime artifact has an explicit proving case; unknown components
 * cannot silently inherit another package's success. Foreign images, compiler
 * objects and static/WASM data remain measured non-runtime coverage, not passes
 * for a native operation on this target. */
export function planWslNativeCases(record){
 need(record?.domain==='wsl-s1-candidate-preparation-v1' && record.qualification===false && record.prepared?.buildExitCode===0,'completed candidate preparation');
 const inventory=record.inventory;
 need(inventory?.domain==='wsl-s1-native-inventory-v1' && inventory.status==='measured' && inventory.unavailable.length===0,'complete measured inventory');
 need(Array.isArray(inventory.packages) && inventory.packages.length<=10000 && Array.isArray(inventory.natives) && inventory.natives.length<=5000,'inventory bounds');
 const packages=new Map(inventory.packages.map(p=>[p.path===''?'':path(p.path),p]));
 need(packages.size===inventory.packages.length,'duplicate package location');
 const cases=[],coverage=[],byHash=new Map();
 const add=(body)=>{const id=body.operation+'-'+hash(body).slice(0,20);if(!cases.some(c=>c.id===id))cases.push({id,...body});return id;};
 const packageCases=new Map();
 for(const p of inventory.packages){
  if(!p.path)continue;path(p.path);
  const grammar=Object.hasOwn(WSL_GRAMMAR_SAMPLES,p.name)?WSL_GRAMMAR_SAMPLES[p.name]:undefined;
  if(grammar)packageCases.set(p.path,grammar.map(([variant,sample])=>add({operation:'parser',package:p.path,variant,sample})));
  else if(Object.hasOwn(operations,p.name))packageCases.set(p.path,[add({operation:operations[p.name],package:p.path})]);
 }
 for(const required of ['tree-sitter','lmdb','@lancedb/lancedb','@duckdb/node-api','fs-ext','keytar'])
  need(inventory.packages.some(p=>p.name===required),'required package '+required);
 for(const file of inventory.natives){
  path(file.path);need(/^[a-f0-9]{64}$/.test(file.sha256),'native digest');
  if(!file.candidate){coverage.push({path:file.path,sha256:file.sha256,kind:'measured-non-runtime',reason:file.type==='REL'?'compiler-input':file.reason??file.format});continue;}
  need(file.compatible===true,'unsupported candidate ELF '+file.path);
  const owner=file.package===null?null:packages.get(file.package);
  need(file.package===null || owner,'missing native package owner');
  need(!owner || nativeOwners.has(owner.name),'undeclared native component '+owner?.name);
  // Validate every helper path before alias grouping. An unlisted copy must
  // not inherit a known helper's case merely because its bytes are identical.
  if(!owner)need(Object.hasOwn(helpers,file.path),'undeclared shipped helper '+file.path);
  const key=(file.package??file.path)+'\0'+file.sha256+'\0'+JSON.stringify(file.linkedLibraries??[]);
  let id=byHash.get(key);
  if(!id){
   if(!owner){need(Object.hasOwn(helpers,file.path),'undeclared shipped helper '+file.path);id=add({operation:'helper-load',file:file.path,...helpers[file.path]});}
   else if(file.path.endsWith('.node'))id=add({operation:'addon-load',file:file.path,package:file.package,allowOldAbiRefusal:/\.abi115\./.test(file.path)});
   else if(file.path.endsWith('/esbuild'))id=add({operation:'esbuild-binary',file:file.path,package:file.package});
   else if(/\.so(?:\.|$)/.test(file.path))id=add({operation:'shared-library-load',file:file.path,package:file.package});
   else throw new Error('WSL native case plan unavailable: undeclared runtime binary '+file.path);
   byHash.set(key,id);
  }
  coverage.push({path:file.path,sha256:file.sha256,kind:'runtime',cases:[id,...(packageCases.get(file.package)??[])]});
 }
 need(coverage.length===inventory.natives.length && new Set(coverage.map(f=>f.path)).size===coverage.length,'exact native coverage');
 return {version:1,domain:'wsl-s1-native-case-plan-v1',sourceCommit:record.sourceCommit,
  inventoryDigest:hash(inventory),policyDigest:hash({grammars:WSL_GRAMMAR_SAMPLES,operations,owners:[...nativeOwners].sort(),helpers}),cases,coverage};
}
