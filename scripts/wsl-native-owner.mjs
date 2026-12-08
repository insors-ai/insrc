/* Copyright (c) Procix Software India. Licensed under the MIT License. */
// Trusted developer composition only. This module exposes no command route.
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { createHash } from 'node:crypto';
import { closeSync, constants, fstatSync, lstatSync, openSync, readFileSync, realpathSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { WslEnrollmentFiles } from '../out/shared/wsl-enrollment-files.js';
import { canonicalJson } from '../out/design/corpus/canonical.js';

const here=dirname(fileURLToPath(import.meta.url));
const sha=path=>createHash('sha256').update(readFileSync(path)).digest('hex');

/** The authenticated owner supplies live scope/authority and immutable harness
 * checks, never flags decoded from request JSON. All effects below follow the
 * suite's genuine qualification verifier. */
export function createWslNativeOwner({candidate,runtimeRoot,record,observeScope,verifyAuthority,verifyHarness}){
 assert.equal(realpathSync(candidate),candidate);assert.equal(realpathSync(runtimeRoot),runtimeRoot);
 const script=join(here,'__tests__/fixtures/wsl-native-case-owner.py');
 const worker=join(here,'__tests__/fixtures/wsl-native-case-worker.mjs');
 const scriptSha=sha(script),workerSha=sha(worker),node=join(runtimeRoot,'bin/node');
 const scopes=new Set();
 const recheck=async scope=>{
  assert.ok(scopes.has(scope)&&!scope.closed&&!scope.active);
  scope.files.recheck();assert.equal(sha(script),scriptSha);assert.equal(sha(worker),workerSha);
  await verifyAuthority(scope.admitted);await verifyHarness(scope.plan);scope.files.recheck();
 };
 return {
  verifyHarness,
  async open(root,plan,admitted){
   assert.equal(admitted.role,'qualification');assert.equal(admitted.context.kind,'enrolled');
   assert.equal(dirname(dirname(root)),admitted.context.binding.stateRoot);
   const files=new WslEnrollmentFiles(await observeScope());
   try{
    files.directory(admitted.context.binding.stateRoot);
    const parent=dirname(root);
    try{files.directory(parent);}catch(error){if(error.code!=='ENOENT')throw error;files.createDirectory(parent);}
    files.createDirectory(root);
    const scope={root,plan,admitted,files,active:null,closed:false,closureUnavailable:false,receipts:[]};scopes.add(scope);return scope;
   }catch(error){files.close();throw error;}
  },
  recheck,
  async run(definition,scope){
   await recheck(scope);
   assert.ok(scope.plan.cases.some(c=>canonicalJson(c)===canonicalJson(definition)));
   const directory=join(scope.root,definition.id);scope.files.createDirectory(directory);
   const pin=openSync(directory,constants.O_RDONLY|constants.O_DIRECTORY|constants.O_NOFOLLOW);
   const before=fstatSync(pin,{bigint:true});let child;
   try{
    let receipt;
    try{receipt=await new Promise((accept,reject)=>{
     const output=[[],[]],sizes=[0,0];let failure;
     child=spawn('/usr/bin/python3',['-I','-S','-B',script],{cwd:directory,env:{PATH:'/usr/bin:/bin',LANG:'C.UTF-8'},stdio:['pipe','pipe','pipe']});scope.active=child;
     const timer=setTimeout(()=>{failure=new Error('case owner deadline');child.kill('SIGTERM');},40000);
     child.once('error',error=>{failure=error;});child.stdin.on('error',error=>{failure=error;});
     [child.stdout,child.stderr].forEach((stream,index)=>stream.on('data',chunk=>{
      sizes[index]+=chunk.length;
      if(sizes[index]>32768){failure=new Error('case owner output bound');child.kill('SIGTERM');}
      else output[index].push(chunk);
     }));
     child.once('close',(code,signal)=>{
      clearTimeout(timer);scope.active=null;
      if(failure||signal||![0,2].includes(code))return reject(failure??new Error('case owner exit unavailable'));
      try{accept(JSON.parse(Buffer.concat(output[0]).toString()));}catch(error){reject(error);}
     });
     const nativePins=record.inventory.natives.filter(n=>n.candidate).map(n=>({path:n.path,sha256:n.sha256}));
     child.stdin.end(JSON.stringify({node,candidate,directory,definition,nativePins,workerSha256:workerSha}));
    });
    assert.equal(receipt.actorsClosed,true);assert.equal(receipt.kernelNoChildren,true);
    }catch(error){scope.closureUnavailable=true;throw error;}
    const after=fstatSync(pin,{bigint:true}),named=lstatSync(directory,{bigint:true});
    for(const key of ['dev','ino','mode','uid'])assert.ok(before[key]===after[key]&&after[key]===named[key]);
    scope.files.recheck();scope.receipts.push({id:definition.id,...receipt});
    if(receipt.phase==='unavailable')throw new Error(receipt.error);
    return receipt.observed;
   }finally{closeSync(pin);}
  },
  async close(scope){
   assert.ok(scopes.has(scope)&&!scope.closed&&!scope.active&&!scope.closureUnavailable,'native actor closure unavailable');
   scope.files.recheck();scope.files.close();scope.closed=true;scopes.delete(scope);
   // Private data is intentionally retained for inspection; this is explicit
   // handle/process closure, never a claim of recursive deletion or release.
   return {actorsClosed:true,fixtureClosed:true,disposition:'retained-private-fixtures',root:scope.root,receipts:scope.receipts};
  },
 };
}
