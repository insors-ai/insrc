import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp,writeFile,rm} from 'node:fs/promises';
import {existsSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {fileURLToPath} from 'node:url';
import {build} from 'esbuild';
import {runScratchBrowser} from './fixtures/scratch-browser-runner.js';
import {nativeBrowserAction} from './fixtures/scratch-native-cdp.js';
test('ScratchMappedTypingPresentation: current mapped widgets drive Find copy and explicit Send after trusted typing',async()=>{
 const chrome=process.env['INSRC_CHROME_BIN']??['/usr/bin/google-chrome','/usr/bin/chromium'].find(existsSync);assert.ok(chrome);
 const dir=await mkdtemp(join(tmpdir(),'scratch-mapped-consumers-'));
 try{
  await build({entryPoints:[fileURLToPath(new URL('./fixtures/scratch-mapped-consumers-browser.ts',import.meta.url))],outfile:join(dir,'fixture.js'),bundle:true,platform:'browser',format:'iife',loader:{'.woff':'file','.woff2':'file','.ttf':'file'},logLevel:'silent'});
  await writeFile(join(dir,'index.html'),'<!doctype html><meta charset="utf-8"><link rel="stylesheet" href="fixture.css"><script defer src="fixture.js"></script>');
  const output=await runScratchBrowser(chrome,dir,'scratch-result','',async port=>{
   const act=(selector:string,options:Parameters<typeof nativeBrowserAction>[2])=>nativeBrowserAction(port,selector,options);
   const end=Date.now()+30000;while(!(await act('body',{mode:'observe',expression:'return globalThis.mappedConsumersReady===true;'})).value){assert.ok(Date.now()<end,'mapped consumers ready');await new Promise(r=>setTimeout(r,20));}
   await act('.ProseMirror > p',{click:true,keys:[{key:'End'}]});for(let i=0;i<20;i++)await act('.ProseMirror',{text:'x'});
   await act('body',{expression:'globalThis.mappedConsumersDone=true;return true;'});
  });
  const match=/<pre id="scratch-result">([\s\S]*?)<\/pre>/.exec(output);assert.ok(match,output);const result=JSON.parse(match[1]!.replaceAll('&quot;','"').replaceAll('&lt;','<').replaceAll('&gt;','>').replaceAll('&amp;','&'));
  for(const key of ['noTypingScans','noStalePaint','mappedCopy','explicitSend','mixed','foreignRefused','focus','windowsOnly'])assert.equal(result[key],true,key);assert.equal(result.duplicateMinutes,2);
 }finally{await rm(dir,{recursive:true,force:true});}
});
