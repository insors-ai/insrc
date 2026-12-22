/** T26: render the actual approved companion files with the existing owned CDP seam. */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { join, resolve } from 'node:path';
import { build, stop } from 'esbuild';
import { contentHash } from '../../../../src/workflow/artifact-core/lifecycle.js';
import { erDefinitionToPage } from '../../../../src/workflow/artifacts/companion/er.js';
import { sequenceDefinitionToPage } from '../../../../src/workflow/artifacts/companion/sequence.js';
import { uxDefinitionToPage } from '../../../../src/workflow/artifacts/companion/ux.js';
import { requirePreparedBuild, inputFingerprint } from '../../../../scripts/test-harness/build.mjs';
import { qaBrowserFixture, until } from './qa-widget-browser-fixture.js';
import { runNativeQualificationFile } from './qa-native-qualification-harness.js';
const title='S004 canonical builds browser boundaries and approved companion sources pass';
const out='docs/epics/present-structured-q-chat-E20261206dd79c329/S004/evidence/T26';
const sha=(value:string|Buffer)=>createHash('sha256').update(value).digest('hex');
if(process.env['INSRC_QA_CUTOVER_NAMESPACE']!=='1'){
 test(title,()=>{const {result,closure,ownerReport}=runNativeQualificationFile(fileURLToPath(import.meta.url),title);assert.equal(result.status,0,result.stdout+result.stderr);assert.equal(closure?.waitpidECHILD,true);assert.equal(closure?.rootExitCode,0);mkdirSync(out,{recursive:true});writeFileSync(join(out,'companion-closure-'+process.env['INSRC_TEST_RUN_ID']+'.json'),JSON.stringify({closure,ownerReport},null,2)+'\n',{flag:'wx'});});
}else{
 test(title,async()=>{
  // Historical evidence is immutable; a later qualification supplies its own
  // current, owned extension build proof rather than rewriting an old digest.
  const prepared=requirePreparedBuild(), extension=JSON.parse(readFileSync(process.env['INSRC_QA_COMPANION_BUILDS']??join(out,'builds.json'),'utf8'));
  assert.equal(extension.inputFingerprint,inputFingerprint(process.cwd(),['vscode-plugin/src/chat/__tests__/qa-approved-companions.test.ts']));
  assert.equal(extension.cleanup.confirmedClosed,true);assert.equal(extension.stages.length,2);for(const stage of extension.stages)assert.equal(stage.code,0);
  const artifact=JSON.parse(readFileSync('.insrc/artifacts/LLD-dd79c32976299859-s4.json','utf8')),lifecycle=artifact.meta.lifecycle;
  assert.ok(['approved','completed'].includes(lifecycle.status),'a completed design retains its current approval');assert.equal(lifecycle.approval.revision,lifecycle.revision.number);
  assert.equal(contentHash(artifact.meta.envelope.description,{body:artifact.body,citations:artifact.citations}),lifecycle.revision.contentHash);
  const body=artifact.body, pages=[erDefinitionToPage(body.erDefinition,'ER model'),uxDefinitionToPage(body.uxDefinition,'UX mock'),sequenceDefinitionToPage(body.sequenceDefinition,'Sequence diagram')];
  const bundle=await build({entryPoints:['vscode-plugin/src/chat/qa-widget-client.ts'],bundle:true,platform:'browser',format:'iife',write:false});
  try{assert.doesNotMatch(bundle.outputFiles![0]!.text,/Ajv|new Function|node:|require\(/);}finally{stop();}
  const f=await qaBrowserFixture(), directory=join(out,'companions-'+process.env['INSRC_TEST_RUN_ID']);mkdirSync(directory,{recursive:true});
  const evidence:any[]=[];
  try{
   await f.rpc('Emulation.setDeviceMetricsOverride',{width:1440,height:1100,deviceScaleFactor:1,mobile:false});
   for(let i=0;i<pages.length;i++){
    const page=pages[i]!,ref=body.companions[i],path=resolve(ref.relPath),html=readFileSync(path,'utf8');
    assert.doesNotMatch(html,/<script[^>]+src=/);await f.rpc('Page.navigate',{url:pathToFileURL(path).href});
    await until(async()=>await f.evaluate('document.readyState==="complete"&&!!document.querySelector("#stage")'),'companion document loaded');
    if(page.visual.kind==='mermaid'){
     await until(async()=>await f.evaluate('!!document.querySelector("#stage svg")&&document.querySelector("#stage svg").getBoundingClientRect().width>0'),'actual generated Mermaid SVG');
     const pre=html.match(/<pre[^>]*class="mermaid"[^>]*>([\s\S]*?)<\/pre>/)?.[0];assert.ok(pre);
     const original=await f.evaluate('new DOMParser().parseFromString('+JSON.stringify(pre)+',"text/html").querySelector("pre").textContent');
     assert.equal(original,page.visual.source,'companion diagram source equals approved structured definition');
     const labels=i===0?Object.keys(body.erDefinition.classes):body.sequenceDefinition.participants.map((p:any)=>p.label??p.id);
     const actual=await f.evaluate('document.querySelector("#stage svg").textContent.replace(/\\s+/g,"")');
     for(const label of labels)assert.ok(actual.includes(label.replace(/\s+/g,'')),'missing rendered label '+label);
    }else{
     const expected=await f.evaluate('(()=>{const d=new DOMParser().parseFromString('+JSON.stringify(page.visual.html)+',"text/html");return d.querySelector(".ux-card").outerHTML})()');
     assert.equal(await f.evaluate('document.querySelector("#stage .ux-card").outerHTML'),expected,'actual UX nodes equal approved structured definition');
    }
    assert.equal(await f.evaluate('document.querySelector("#iv-err")?.textContent?.trim()||""'),'');
    for(const mode of ['light','dark']){
     await f.evaluate('window.insrcViewer.setMode('+JSON.stringify(mode)+')');
     if(page.visual.kind==='mermaid')await until(async()=>await f.evaluate('document.querySelector("#stage pre.mermaid").getAttribute("data-insrc-rendered-theme")==='+JSON.stringify(mode)),'completed real Mermaid theme rerender');
     await new Promise(resolve=>setTimeout(resolve,50));
     assert.equal(await f.evaluate('document.querySelector(".insrc-viewer").getAttribute("data-theme")'),mode);
     const shot=await f.rpc('Page.captureScreenshot',{format:'png'}),name=join(directory,i+'-'+mode+'.png');writeFileSync(name,Buffer.from(shot.data,'base64'),{flag:'wx'});
     evidence.push({path:ref.relPath,mode,htmlHash:sha(html),definitionHash:sha(JSON.stringify([body.erDefinition,body.uxDefinition,body.sequenceDefinition][i])),screenshot:name,screenshotHash:sha(readFileSync(name)),messageFill:await f.evaluate('(()=>{const n=document.querySelector("#stage svg .messageText");return n?getComputedStyle(n).fill:null})()'),stage:await f.evaluate('(()=>{const n=document.querySelector("#stage"),r=n.getBoundingClientRect();return {width:r.width,height:r.height,text:n.textContent.slice(0,200),svg:n.querySelectorAll("svg").length}})()')});
    }
   }
   const sequence=evidence.filter(e=>e.messageFill!==null);assert.equal(sequence.length,2);assert.notEqual(sequence[0].messageFill,sequence[1].messageFill,'light/dark sequence text must actually rerender');
   assert.equal(f.errors.length,0,JSON.stringify(f.errors));
  }finally{await f.close();}
  writeFileSync(join(directory,'manifest.json'),JSON.stringify({runId:process.env['INSRC_TEST_RUN_ID'],prepared,extensionBuildRun:extension.runId,approvedContentHash:lifecycle.revision.contentHash,browser:f.version,evidence,closed:true},null,2)+'\n',{flag:'wx'});
 });
}
