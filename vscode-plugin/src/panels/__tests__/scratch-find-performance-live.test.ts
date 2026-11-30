import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile,writeFile,mkdir} from 'node:fs/promises';
import {join} from 'node:path';
import {createHash} from 'node:crypto';
import {fileURLToPath} from 'node:url';
import {nativeScratchRun} from './fixtures/scratch-native-runner.js';
import {startNativeScratchDisplay} from './fixtures/scratch-list-native-services.js';
const hash=async(path:string)=>createHash('sha256').update(await readFile(path)).digest('hex');
test('native full-bound Find paint navigation and active typing qualification on floor or current',{skip:process.env['INSRC_NATIVE_FIND_PERFORMANCE']!=='1',timeout:1800000},async t=>{
 const target=process.env['INSRC_NATIVE_SAVED_TARGET'];assert.ok(target==='floor'||target==='current');
 const binary=target==='floor'?'/home/subho/.insrc/native-tools/VSCode-linux-x64/code':'/usr/share/code/code';
 const version=target==='floor'?'1.141.0':JSON.parse(await readFile('/usr/share/code/resources/app/package.json','utf8')).version;
 const sourceFiles=['scratch-find-performance-host.ts','scratch-find-sample-observer.ts','scratch-editor-performance-host.ts','scratch-native-runner.ts','scratch-native-cdp.ts','scratch-native-find-controls.ts','scratch-list-native-services.ts','scratch-owned-process.ts','scratch-proof-probe.ts','scratch-idle-native-assets.ts','scratch-list-performance-data.ts'];
 const sourceHashes=Object.fromEntries(await Promise.all(sourceFiles.map(async file=>[file,await hash(fileURLToPath(new URL('./fixtures/'+file,import.meta.url)))])));
 const toolHashes={code:await hash(binary),node:await hash(process.execPath),xvfb:await hash('/home/subho/.insrc/native-tools/root/usr/bin/Xvfb')};
 const {participantContext}=await import(new URL('../../../../scripts/test-harness/context.mjs',import.meta.url).href),context=participantContext();
 const prepared=JSON.parse(await readFile(join(context.workspace,'prepared.json'),'utf8'));
 for(const fixture of ['scratch-find-performance-host.ts','scratch-editor-performance-host.ts']){
  const h=await nativeScratchRun('./'+fixture,{timeoutMs:900000});t.diagnostic('Retained '+target+' '+fixture+': '+h.root);
  let display:Awaited<ReturnType<typeof startNativeScratchDisplay>>|undefined,result:any,error:unknown;
  try{
   display=await startNativeScratchDisplay(h.root);const home=join(h.root,'home');await mkdir(home,{recursive:true});
   result=await h.launch(fixture.startsWith('scratch-find')?'find-performance':'performance',{HOME:home,DISPLAY:display.display,INSRC_NATIVE_PRIVATE_DISPLAY:'1',INSRC_NATIVE_OWNED_CODE:'1',INSRC_NATIVE_NO_AI:'1',INSRC_CODE_BIN:binary});
   assert.equal(result.passed,true,String(result.error));assert.equal(result.hardware.vscode,version);assert.equal(result.hardware.privateDisplay,true);assert.equal(result.timedOut,false);assert.equal(result.exitCode,0);assert.equal(result.disposal?.state,'confirmed');assert.equal(result.evidenceError,undefined);
   if(fixture.startsWith('scratch-find')){assert.equal(result.cohorts.cold.count,20);assert.equal(result.cohorts.warm.count,40);assert.equal(result.cohorts.mounted.count,20);assert.equal(result.cohorts['mounted-code'].count,20);assert.equal(result.cohorts['mounted-caption'].count,20);assert.equal(result.cohorts.lazy.count,5);}
   else{assert.equal(result.findActive,true);assert.equal(result.samples.length,40);assert.ok(result.findActivity.length>=25);assert.equal(result.bytes,1048576);assert.equal(result.messageBound,2097152);}
   assert.equal(await hash(binary),toolHashes.code);if(target==='current')assert.equal(JSON.parse(await readFile('/usr/share/code/resources/app/package.json','utf8')).version,version);
  }catch(cause){error=cause;}
  finally{
   try{await display?.close();}catch(cause){error??=cause;}
   await writeFile(join(h.root,'S003-performance-result.json'),JSON.stringify({passed:!error,target,version,fixture,sourceHashes,toolHashes,coordinator:{runId:context.runId,inputFingerprint:prepared.inputFingerprint,outputFingerprint:prepared.outputFingerprint},result,error:error?String(error):undefined},null,2));await h.dispose({retainFiles:true});
  }
  if(error)throw error;
 }
});
