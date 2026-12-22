/** Render generated draft companions; preserve actual SVG/DOM and closure evidence. */
import assert from 'node:assert/strict';
import {readFileSync,writeFileSync} from 'node:fs';
import {createHash} from 'node:crypto';
import {fileURLToPath,pathToFileURL} from 'node:url';
import {resolve,join} from 'node:path';
import {qaBrowserFixture,until} from '../../../../../vscode-plugin/src/chat/__tests__/qa-widget-browser-fixture.js';
import {runNativeQualificationFile} from '../../../../../vscode-plugin/src/chat/__tests__/qa-native-qualification-harness.js';
import {erDefinitionToPage} from '../../../../../src/workflow/artifacts/companion/er.js';
import {sequenceDefinitionToPage} from '../../../../../src/workflow/artifacts/companion/sequence.js';
import {uxDefinitionToPage} from '../../../../../src/workflow/artifacts/companion/ux.js';
const here=fileURLToPath(new URL('./',import.meta.url));
const hash=(b:string|Buffer)=>createHash('sha256').update(b).digest('hex');
if(process.env['INSRC_QA_CUTOVER_NAMESPACE']!=='1'){
 const r=runNativeQualificationFile(fileURLToPath(import.meta.url),'draft companion preview');
 assert.equal(r.result.status,0,r.result.stdout+r.result.stderr);
 assert.equal(r.closure?.rootExitCode,0);assert.equal(r.closure?.waitpidECHILD,true);
 writeFileSync(join(here,'preview-closure.json'),JSON.stringify(r.closure,null,2)+'\n');
}else{
 const a=JSON.parse(readFileSync('.insrc/artifacts/LLD-04c4bdff636fc8b9-s1.json','utf8'));
 const pages=[erDefinitionToPage(a.body.erDefinition,'ER model'),uxDefinitionToPage(a.body.uxDefinition,'UX mock'),sequenceDefinitionToPage(a.body.sequenceDefinition,'Sequence diagram')];
 const f=await qaBrowserFixture({enabled:false});const evidence:any[]=[];
 try{
  await f.rpc('Emulation.setDeviceMetricsOverride',{width:1440,height:1100,deviceScaleFactor:1,mobile:false});
  for(let i=0;i<pages.length;i++){
   const ref=a.body.companions[i],p=pages[i]!,html=readFileSync(ref.relPath,'utf8');
   await f.rpc('Page.navigate',{url:pathToFileURL(resolve(ref.relPath)).href});
   await until(async()=>await f.evaluate('document.readyState==="complete"&&!!document.querySelector("#stage")'),'companion load');
   if(p.visual.kind==='mermaid'){
    await until(async()=>await f.evaluate('!!document.querySelector("#stage svg")'),'actual Mermaid render');
    const pre=html.match(/<pre[^>]*class="mermaid"[^>]*>[\s\S]*?<\/pre>/)?.[0];assert.ok(pre);
    assert.equal(await f.evaluate('new DOMParser().parseFromString('+JSON.stringify(pre)+',"text/html").querySelector("pre").textContent'),p.visual.source);
    const labels=i===0?Object.keys(a.body.erDefinition.classes):a.body.sequenceDefinition.participants.map((x:any)=>x.label??x.id);
    const text=await f.evaluate('document.querySelector("#stage svg").textContent.replace(/\\s+/g,"")');
    for(const label of labels)assert.ok(text.includes(label.replace(/\s+/g,'')),label);
   }else{
    const expected=await f.evaluate('new DOMParser().parseFromString('+JSON.stringify(p.visual.html)+',"text/html").querySelector(".ux-card").outerHTML');
    assert.equal(await f.evaluate('document.querySelector("#stage .ux-card").outerHTML'),expected);
   }
   for(const mode of ['light','dark']){
    await f.evaluate('window.insrcViewer.setMode('+JSON.stringify(mode)+')');
    if(p.visual.kind==='mermaid')await until(async()=>await f.evaluate('document.querySelector("#stage pre.mermaid").getAttribute("data-insrc-rendered-theme")==='+JSON.stringify(mode)),'theme rerender');
    assert.equal(await f.evaluate('document.querySelector("#iv-err")?.textContent?.trim()||""'),'');
    await f.evaluate('window.insrcPz?.fit(); new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r)))');
    const metrics=await f.rpc('Page.getLayoutMetrics');const height=Math.max(1100,Math.ceil(metrics.cssContentSize?.height??metrics.contentSize.height));
    const image=await f.rpc('Page.captureScreenshot',{format:'png',captureBeyondViewport:true,clip:{x:0,y:0,width:1440,height:Math.min(height,20000),scale:1}});
    const name=i+'-'+mode+'.png';writeFileSync(join(here,name),Buffer.from(image.data,'base64'));
    const frame=await f.evaluate('(()=>{const a=document.querySelector("#stage"),b=a.querySelector("svg");const box=n=>{const r=n.getBoundingClientRect();return {x:r.x,y:r.y,width:r.width,height:r.height}};return {stage:box(a),svg:b?box(b):null,transform:window.insrcPz?.getT()}})()');
    evidence.push({path:ref.relPath,mode,htmlHash:hash(html),screenshot:name,screenshotHash:hash(readFileSync(join(here,name))),height,frame});
   }
  }
  assert.deepEqual(f.errors,[]);
 }finally{await f.close();}
 writeFileSync(join(here,'preview.json'),JSON.stringify({purpose:'Draft design visual QA, not product qualification',artifact:'LLD-04c4bdff636fc8b9-s1',revision:a.meta.lifecycle.revision,browser:f.version,evidence,closed:true},null,2)+'\n');
}
