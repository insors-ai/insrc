import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createServer} from 'node:http';
import {readFile,writeFile,mkdtemp,rm} from 'node:fs/promises';
import {existsSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join,resolve,extname,sep} from 'node:path';
import {fileURLToPath} from 'node:url';
import {Worker} from 'node:worker_threads';
import {build} from 'esbuild';
import {ScratchValidationClient} from '../scratch-validation-client.js';
import {ScratchDocumentController} from '../scratch-editor-provider.js';
import {scratchEditorHtml} from '../scratch-editor-html.js';
import {parseScratchEditorMessage} from '../scratch-editor-protocol.js';
import {scratchHostWorkerBytes} from './fixtures/scratch-host-worker-bundle.js';
import {runInProcessGroup} from '../../../../src/shared/process-group.js';
const pause=()=>new Promise(r=>setTimeout(r,10));
async function until(check:()=>boolean,label:string){const end=Date.now()+12000;while(!check()&&Date.now()<end)await pause();assert.ok(check(),label);}

test('actual configured and independent workers overlap and captured Save waits for both exact successes',{timeout:150000},async()=>{
  const dir=await mkdtemp(join(tmpdir(),'scratch-overlap-'));
  try{
    const {bundleScratchEditor}=await import('../../../esbuild.mjs');await bundleScratchEditor(dir);
    await build({entryPoints:[fileURLToPath(new URL('./fixtures/scratch-concurrent-browser.ts',import.meta.url))],outfile:join(dir,'fixture.js'),bundle:true,platform:'browser',format:'iife',loader:{'.woff':'file','.woff2':'file','.ttf':'file'},logLevel:'silent'});
    const browserBytes=await readFile(join(dir,'validator.js'),'utf8');
    // Hold only actual production results; neither barrier creates a verdict.
    const browserBarrier=`\n;(()=>{const post=self.postMessage.bind(self),receive=self.onmessage;let held;self.postMessage=(v,...a)=>{if(v?.type==='result'){held=v;post({type:'configured-held'});}else post(v,...a);};self.onmessage=e=>{if(e.data?.type==='test-release'){if(held){post(held);held=undefined;}}else receive.call(self,e);};})();`;
    const hostPath=join(dir,'host.cjs');await writeFile(hostPath,Buffer.concat([Buffer.from(await scratchHostWorkerBytes()),Buffer.from(`\n;{const p=require('node:worker_threads'),post=p.parentPort.postMessage.bind(p.parentPort);p.parentPort.postMessage=(v,...a)=>{if(v?.type==='result'){post({type:'host-held'});Atomics.wait(new Int32Array(p.workerData),0,0,12000);}post(v,...a);};}`)]));
    for(const order of ['host-first','configured-first','resumed'] as const){
      const signal=new Int32Array(new SharedArrayBuffer(4)),worker=new Worker(hostPath,{workerData:signal.buffer});let hostHeld=0,hostResults=0,hostChecks=0,edits=0,document={version:1,markdown:'# Original\n'};
      worker.on('error',()=>{});
      const client=new ScratchValidationClient({post:v=>worker.postMessage(v),listen:(message,error)=>{const receive=(v:any)=>{if(v?.type==='host-held')hostHeld++;message(v);if(v?.type==='result'&&order==='resumed'&&++hostResults===1)Atomics.store(signal,0,0);};worker.on('message',receive);worker.on('error',error);return()=>{worker.off('message',receive);worker.off('error',error);};},terminate:()=>{void worker.terminate();}});
      const outgoing:unknown[]=[],events:any[]=[],failures:string[]=[];
      const controller=new ScratchDocumentController({read:()=>document,retainDraft:async()=>{},draftApplied:async()=>{},warn:m=>failures.push(m),validation:client,admit:async(source,draft,base,identity)=>{hostChecks++;return client.run({source,draft,baseKey:`${base.version}:${base.digest}`,identity});},applyEdit:async edit=>{edits++;document={version:document.version+1,markdown:document.markdown.slice(0,edit.start)+edit.text+document.markdown.slice(edit.end)};controller.documentChanged();return true;}});
      controller.addPane('overlap',host=>{outgoing.push({host});},false);
      let child=scratchEditorHtml({script:'vscode-webview://fixture/fixture.js',style:'vscode-webview://fixture/fixture.css',cspSource:'vscode-webview://fixture'},'overlap_nonce');
      child=child.replace('<head>',()=>'<head><script nonce="overlap_nonce" type="application/json" id="scratch-validator-source">'+JSON.stringify(browserBytes+browserBarrier).replaceAll('<','\\u003c')+'</script>');
      const parent=`<!doctype html><iframe src="/child"></iframe><script>const frame=document.querySelector('iframe');let chain=Promise.resolve();addEventListener('message',e=>{if(e.source===frame.contentWindow)chain=chain.then(()=>fetch('/message',{method:'POST',body:JSON.stringify(e.data)}));});setInterval(async()=>{for(const v of await(await fetch('/events')).json())frame.contentWindow.postMessage(v,'*');},10);</script>`;
      const server=createServer((req,res)=>{void(async()=>{
        const url=new URL(req.url??'/','http://localhost');
        if(url.pathname==='/message'){let body='';for await(const bytes of req)body+=bytes;const value=JSON.parse(body);events.push(value);const message=parseScratchEditorMessage(value.message);if(message?.type==='draft')await controller.receive('overlap',message);else if(message?.type==='validate-draft')await controller.validate('overlap',message.draftSeq,message.editId,message.baseVersion,message.baseDigest);res.end('ok');return;}
        if(url.pathname==='/events'){res.setHeader('Content-Type','application/json');res.end(JSON.stringify(outgoing.splice(0)));return;}
        if(url.pathname==='/'){res.setHeader('Content-Type','text/html');res.end(parent);return;}
        if(url.pathname==='/child'){const address=server.address() as {port:number};res.setHeader('Content-Type','text/html');res.end(child.replaceAll('vscode-webview://fixture',`http://127.0.0.1:${address.port}`));return;}
        const path=resolve(dir,'.'+url.pathname);if(!path.startsWith(resolve(dir)+sep)){res.writeHead(403).end();return;}
        try{res.setHeader('Content-Type',extname(path)==='.js'?'text/javascript':extname(path)==='.css'?'text/css':'application/octet-stream');res.end(await readFile(path));}catch{res.writeHead(404).end();}
      })().catch(e=>{failures.push(String(e));res.writeHead(500).end();});});
      await new Promise<void>(r=>server.listen(0,'127.0.0.1',r));const address=server.address() as {port:number},abort=new AbortController();
      const chrome=process.env['INSRC_CHROME_BIN']??['/usr/bin/google-chrome','/usr/bin/chromium'].find(existsSync);assert.ok(chrome);
      const processRun=runInProcessGroup(chrome,['--headless=new','--no-sandbox','--disable-gpu','--disable-background-networking','--no-first-run',`--user-data-dir=${join(dir,order)}`,`http://127.0.0.1:${address.port}`],{signal:abort.signal,timeoutMs:60000});
      const qa=(kind:string)=>events.some(v=>v.qa===kind),auth=()=>events.some(v=>v.message?.type==='draft'&&v.message.apply===true),saved=()=>events.some(v=>v.message?.type==='save');
      try{
        await until(()=>qa('loaded'),'Real pane loaded');outgoing.push({host:{type:'document-state',paneSessionId:'overlap',...controller.snapshot,locked:false}});
        await until(()=>qa('initialized'),'Real Crepe initialized');outgoing.push({qa:'edit',save:order==='configured-first'});
        await until(()=>hostHeld&&qa('configured-held'),'Both independent production engines reached actual result barriers');
        assert.equal(hostChecks,1);assert.equal(edits,0);assert.equal(auth(),false);assert.equal(saved(),false);
        const intent=events.find(v=>v.message?.type==='validate-draft');assert.ok(intent);assert.ok(order!=='configured-first'?intent.elapsed>=2000:intent.elapsed<300,`Same idle/expedite boundary: ${intent.elapsed}`);
        if(order==='resumed'){
          outgoing.push({qa:'edit',save:false});await until(()=>events.some(v=>v.qa==='rendered'&&v.seq===2),'Resumed real Crepe render while independent and configured workers are held');const render=events.find(v=>v.qa==='rendered'&&v.seq===2);assert.ok(render.text.includes('changed changed'));assert.equal(edits,0);assert.equal(auth(),false);assert.equal(hostChecks,1);
          Atomics.store(signal,0,1);Atomics.notify(signal,0);outgoing.push({qa:'release'});await until(()=>hostHeld===2&&events.filter(v=>v.qa==='configured-held').length===2,'Latest generation independently reaches both real result barriers');assert.equal(edits,0);assert.equal(auth(),false);Atomics.store(signal,0,1);Atomics.notify(signal,0);outgoing.push({qa:'release'});
        }else if(order==='host-first'){Atomics.store(signal,0,1);Atomics.notify(signal,0);await pause();assert.equal(edits,0);assert.equal(auth(),false);outgoing.push({qa:'release'});}
        else{outgoing.push({qa:'release'});await until(auth,'Configured authorization delivered first');assert.equal(edits,0);assert.equal(saved(),false);Atomics.store(signal,0,1);Atomics.notify(signal,0);}
        await until(()=>qa('acknowledged'),'Exact own canonical acknowledgement');await controller.flush();assert.equal(edits,1);assert.equal(hostChecks,order==='resumed'?2:1);
        if(order==='configured-first')await until(saved,'Captured Save released only after own acknowledgement');
        outgoing.push({qa:'inspect'});await until(()=>qa('inspection'),'Pane final state');const state=events.find(v=>v.qa==='inspection');assert.equal(state.pending,false);assert.equal(state.version,2);assert.equal(state.markdown,document.markdown);assert.deepEqual(state.violations,[]);assert.deepEqual(failures,[]);assert.equal(qa('error'),false);
      }finally{Atomics.store(signal,0,1);Atomics.notify(signal,0);abort.abort();await processRun;client.dispose();await worker.terminate();await controller.dispose();server.closeAllConnections();await new Promise<void>(r=>server.close(()=>r()));}
    }
  }finally{await rm(dir,{recursive:true,force:true});}
});
