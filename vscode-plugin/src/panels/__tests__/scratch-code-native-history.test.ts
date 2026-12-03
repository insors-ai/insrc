import test from 'node:test';
import assert from 'node:assert/strict';
import { writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { nativeScratchRun } from './fixtures/scratch-native-runner.js';
import { startNativeScratchDisplay } from './fixtures/scratch-list-native-services.js';
test('native code IME direction history source updates and Search preserve exact TextDocument authority',{skip:process.env['INSRC_NATIVE_CODE_HISTORY']!=='1',timeout:240000},async t=>{
 const h=await nativeScratchRun('./scratch-code-native-history-host.ts',{timeoutMs:180000});t.diagnostic('Retained native code history: '+h.root);let display:Awaited<ReturnType<typeof startNativeScratchDisplay>>|undefined,result:any,error:unknown;
 try{display=await startNativeScratchDisplay(h.root);result=await h.launch('code-native-history',{DISPLAY:display.display,INSRC_NATIVE_PRIVATE_DISPLAY:'1',INSRC_NATIVE_OWNED_CODE:'1',INSRC_NATIVE_NO_AI:'1'});assert.equal(result.passed,true,JSON.stringify(result));assert.equal(result.exitCode,0);assert.equal(result.timedOut,false);assert.equal(result.disposal?.state,'confirmed');assert.equal(result.evidenceError,undefined);}
 catch(cause){error=cause;}
 finally{try{await display?.close();}catch(cause){error??=cause;}const report={passed:!error,result,error:error?String(error):undefined,retainedRoot:h.root};await writeFile(join(h.root,'native-code-history-report.json'),JSON.stringify(report,null,2));const output=process.env['INSRC_NATIVE_CODE_HISTORY_EVIDENCE'];if(output)await writeFile(output,JSON.stringify(report,null,2));await h.dispose({retainFiles:true});}
 if(error)throw error;
});
