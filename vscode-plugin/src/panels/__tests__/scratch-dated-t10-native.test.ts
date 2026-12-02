import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile, writeFile, mkdir } from 'node:fs/promises';
import { join } from 'node:path';
import { createHash } from 'node:crypto';
import { cpus, totalmem, platform, arch, release } from 'node:os';
import { nativeScratchRun } from './fixtures/scratch-native-runner.js';
import { startNativeScratchDisplay } from './fixtures/scratch-list-native-services.js';
const root=new URL('../../../../',import.meta.url);
const digest=async(file:string)=>createHash('sha256').update(await readFile(file)).digest('hex');
for(const [fixture,role]of [['scratch-dated-matrix-host.ts','dated-matrix'],['scratch-dated-grouped-host.ts','dated-grouped']]as const){
 test(`trusted native ${role} qualifies current source on floor or current VSCode`,{skip:process.env['INSRC_NATIVE_DATED_T10']!=='1',timeout:360000},async t=>{
  const target=process.env['INSRC_NATIVE_SAVED_TARGET'];assert.ok(target==='floor'||target==='current');
  const binary=target==='floor'?'/home/subho/.insrc/native-tools/VSCode-linux-x64/code':'/usr/share/code/code';
  const version=target==='floor'?'1.141.0':JSON.parse(await readFile('/usr/share/code/resources/app/package.json','utf8')).version;
  const freezePath=process.env['INSRC_DATED_RUNTIME_FREEZE']??new URL('docs/epics/linked-scratchpads-vs-code-E202611162846f076/S004/qualification/t9/T9-FREEZE.json',root);
  const freezeBytes=await readFile(freezePath),freeze=JSON.parse(freezeBytes.toString()),freezeSha256=createHash('sha256').update(freezeBytes).digest('hex');
  const codeHash=await digest(binary);assert.equal(codeHash,freeze.tools[binary]);
  const h=await nativeScratchRun('./'+fixture,{timeoutMs:300000});t.diagnostic(`Retained ${target}/${role}: ${h.root}`);
  let display:Awaited<ReturnType<typeof startNativeScratchDisplay>>|undefined,result:any,error:unknown;
  try{
   display=await startNativeScratchDisplay(h.root);result=await h.launch(role,{DISPLAY:display.display,INSRC_CODE_BIN:binary,INSRC_NATIVE_PRIVATE_DISPLAY:'1',INSRC_NATIVE_OWNED_CODE:'1',INSRC_NATIVE_NO_AI:'1'});
   assert.equal(result.passed,true,JSON.stringify(result));assert.equal(result.vscode,version);assert.equal(result.exitCode,0);assert.equal(result.timedOut,false);assert.equal(result.disposal?.state,'confirmed');assert.equal(result.evidenceError,undefined);
   for(const [name,hash]of Object.entries(freeze.runtime))assert.equal(result.runtimeAssets[name],hash,name);
   assert.equal(result.runtimeAssets['scratch-validation-host-worker.js'],freeze.rawNativeHostWorker.sha256);
   if(role==='dated-matrix'){assert.deepEqual(result.rows.map((r:any)=>r.name),['empty','title-only','legacy','existing-day']);for(const r of result.rows)for(const key of ['passed','lockedCreation','busyRepeatedClick','topFocus','immediateTyping','independentProof','separateTypingHistory','exactUndoRedo','noImplicitSave'])assert.equal(r[key],true,key);}
   else{for(const key of ['initiallyLazy','keyboard','tabSafe','sourceUnchanged','nativeVersionUnchanged','noImplicitActions'])assert.equal(result[key],true,key);assert.deepEqual(result.modes.map((r:any)=>r.locked),[true,false]);}
   assert.equal(await digest(binary),codeHash);
  }catch(cause){error=cause;}
  finally{
   try{await display?.close();}catch(cause){error??=cause;}
   const report={passed:!error,target,version,fixture,runtimeFreeze:String(freezePath),freezeSha256,retainedRoot:h.root,hardware:{platform:platform(),arch:arch(),release:release(),cpu:cpus()[0]?.model,cores:cpus().length,totalmem:totalmem(),node:process.version},result,error:error?String(error):undefined};
   await writeFile(join(h.root,'T10-result.json'),JSON.stringify(report,null,2));
   const output=process.env['INSRC_DATED_T10_EVIDENCE_DIR'];if(output){await mkdir(output,{recursive:true});await writeFile(join(output,target+'-'+role+'.json'),JSON.stringify(report,null,2));}
   await h.dispose({retainFiles:true});
  }
  if(error)throw error;
 });
}
