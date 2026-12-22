/** Static companion rendering only, independent of concurrently edited chat code. */
import assert from 'node:assert/strict';
import {spawn,spawnSync} from 'node:child_process';
import {once} from 'node:events';
import {readFileSync,writeFileSync,mkdirSync} from 'node:fs';
import {join,resolve} from 'node:path';
import {fileURLToPath,pathToFileURL} from 'node:url';
import {createHash} from 'node:crypto';
import {participantContext} from '../../../../../scripts/test-harness/context.mjs';
const here=fileURLToPath(new URL('./',import.meta.url)),ctx=participantContext(process.cwd());
const sha=b=>createHash('sha256').update(b).digest('hex');
const pause=ms=>new Promise(r=>setTimeout(r,ms));
if(!process.argv.includes('--child')){
 const report=join(ctx.workspace,'design-browser-closure.json');
 const child=spawnSync('unshare',['-U','--map-current-user','-pf','--mount-proc','--kill-child=SIGKILL','/usr/bin/python3',resolve('vscode-plugin/src/chat/__tests__/qa-native-namespace-owner.py'),report,process.execPath,fileURLToPath(import.meta.url),'--child'],{encoding:'utf8',timeout:120000,maxBuffer:4*1024*1024});
 assert.equal(child.status,0,child.stdout+child.stderr);
 const closure=JSON.parse(readFileSync(report,'utf8'));assert.equal(closure.rootExitCode,0);assert.equal(closure.waitpidECHILD,true);
 writeFileSync(join(here,'preview-closure.json'),JSON.stringify(closure,null,2)+'\n');
}else{
 const pages=JSON.parse(readFileSync(join(here,'expected-pages.json'),'utf8')),a=JSON.parse(readFileSync('.insrc/artifacts/LLD-04c4bdff636fc8b9-s1.json','utf8'));
 const profile=join(ctx.workspace,'design-browser-profile');mkdirSync(profile,{recursive:true});
 const chrome=spawn('/usr/bin/google-chrome',['--headless=new','--no-sandbox','--disable-gpu','--no-first-run','--remote-debugging-port=0','--user-data-dir='+profile,'about:blank'],{stdio:'ignore'}),closed=once(chrome,'close');
 let ws,id=0;const pending=new Map(),errors=[],evidence=[];
 const until=async(check,label)=>{for(let n=0;n<750;n++){if(await check())return;await pause(20);}throw Error('Timed out: '+label);};
 let rpc,evaluate,version;
 try{
  let port;await until(()=>{try{port=readFileSync(join(profile,'DevToolsActivePort'),'utf8').split('\n')[0];return !!port;}catch{return false;}},'Chrome');
  version=await(await fetch('http://127.0.0.1:'+port+'/json/version')).json();
  const targets=await(await fetch('http://127.0.0.1:'+port+'/json/list')).json();ws=new WebSocket(targets.find(x=>x.type==='page').webSocketDebuggerUrl);await once(ws,'open');
  ws.addEventListener('message',event=>{const m=JSON.parse(String(event.data));if(m.id){const p=pending.get(m.id);if(p){pending.delete(m.id);clearTimeout(p.timer);m.error?p.reject(Error(m.error.message)):p.resolve(m.result);}}else if(m.method==='Runtime.exceptionThrown')errors.push(m.params.exceptionDetails.text);});
  rpc=(method,params={})=>new Promise((resolve,reject)=>{const next=++id,timer=setTimeout(()=>{pending.delete(next);reject(Error('CDP timeout '+method));},15000);pending.set(next,{resolve,reject,timer});ws.send(JSON.stringify({id:next,method,params}));});
  evaluate=async expression=>{const r=await rpc('Runtime.evaluate',{expression,returnByValue:true,awaitPromise:true});if(r.exceptionDetails)throw Error(r.exceptionDetails.text);return r.result.value;};
  await rpc('Runtime.enable');await rpc('Page.enable');await rpc('Emulation.setDeviceMetricsOverride',{width:1440,height:1100,deviceScaleFactor:1,mobile:false});
  for(let i=0;i<pages.length;i++){
   const page=pages[i],html=readFileSync(page.path,'utf8');await rpc('Page.navigate',{url:pathToFileURL(resolve(page.path)).href});await until(()=>evaluate('document.readyState==="complete"&&!!document.querySelector("#stage")'),'page');
   if(page.visual.kind==='mermaid'){
    await until(()=>evaluate('!!document.querySelector("#stage svg")'),'Mermaid');
    const source=html.match(/<pre[^>]*class="mermaid"[^>]*>[\s\S]*?<\/pre>/)?.[0];assert.ok(source);
    assert.equal(await evaluate('new DOMParser().parseFromString('+JSON.stringify(source)+',"text/html").querySelector("pre").textContent'),page.visual.source);
    const rendered=await evaluate('document.querySelector("#stage svg").textContent.replace(/\\s+/g,"")');for(const label of page.labels)assert.ok(rendered.includes(label.replace(/\s+/g,'')),label);
   }else assert.equal(await evaluate('document.querySelector("#stage .ux-card").outerHTML'),await evaluate('new DOMParser().parseFromString('+JSON.stringify(page.visual.html)+',"text/html").querySelector(".ux-card").outerHTML'));
   for(const mode of ['light','dark']){
    await evaluate('window.insrcViewer.setMode('+JSON.stringify(mode)+')');if(page.visual.kind==='mermaid')await until(()=>evaluate('document.querySelector("#stage pre.mermaid").getAttribute("data-insrc-rendered-theme")==='+JSON.stringify(mode)),'theme');
    await evaluate('window.insrcPz?.fit();new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r)))');assert.equal(await evaluate('document.querySelector("#iv-err")?.textContent?.trim()||""'),'');
    const frame=await evaluate('(()=>{const n=document.querySelector("#stage svg"),r=n?.getBoundingClientRect();return {svg:r?{x:r.x,width:r.width,height:r.height}:null,transform:window.insrcPz?.getT()}})()');
    const metrics=await rpc('Page.getLayoutMetrics'),height=Math.max(1100,Math.ceil(metrics.cssContentSize?.height??metrics.contentSize.height));
    const shot=await rpc('Page.captureScreenshot',{format:'png',captureBeyondViewport:true,clip:{x:0,y:0,width:1440,height:Math.min(height,20000),scale:1}}),name=i+'-'+mode+'.png';writeFileSync(join(here,name),Buffer.from(shot.data,'base64'));
    evidence.push({path:page.path,mode,htmlHash:sha(html),screenshot:name,screenshotHash:sha(readFileSync(join(here,name))),frame});
   }
  }
  assert.deepEqual(errors,[]);
 }finally{
  if(ws?.readyState===WebSocket.OPEN)ws.send(JSON.stringify({id:++id,method:'Browser.close'}));
  ws?.close();for(const p of pending.values()){clearTimeout(p.timer);p.reject(Error('Browser closed'));}pending.clear();
  await Promise.race([closed,pause(3000)]);if(chrome.exitCode===null&&chrome.signalCode===null){chrome.kill('SIGTERM');await closed;}
 }
 writeFileSync(join(here,'preview.json'),JSON.stringify({purpose:'Static draft companion visual QA; no application/product qualification',artifact:'LLD-04c4bdff636fc8b9-s1',revision:a.meta.lifecycle.revision,browser:version.Browser,evidence,closed:true},null,2)+'\n');
}
