import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, mkdtempSync, writeFileSync, rmSync, mkdirSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { build } from 'esbuild';
import { runScratchBrowser } from './fixtures/scratch-browser-runner.js';
import { nativeBrowserAction } from './fixtures/scratch-native-cdp.js';
async function qualify() {
 const chrome=process.env['INSRC_CHROME_BIN']??['/usr/bin/google-chrome','/usr/bin/chromium'].find(existsSync);assert.ok(chrome);
 const dir=mkdtempSync(join(tmpdir(),'insrc-date-ux-')),evidence=process.env['INSRC_COMPACT_DATE_EVIDENCE'];if(evidence)mkdirSync(evidence,{recursive:true});
 try{
  await build({entryPoints:[fileURLToPath(new URL('./fixtures/scratch-date-ux-browser.ts',import.meta.url))],outfile:join(dir,'fixture.js'),bundle:true,platform:'browser',format:'iife',target:'chrome120',loader:{'.woff':'file','.woff2':'file','.ttf':'file'},logLevel:'silent'});
  writeFileSync(join(dir,'index.html'),'<!doctype html><meta charset="utf-8"><link rel="stylesheet" href="fixture.css"><script defer src="fixture.js"></script>');
  const output=await runScratchBrowser(chrome,dir,'scratch-result','',async port=>{
   const act=(selector:string,options:Parameters<typeof nativeBrowserAction>[2])=>nativeBrowserAction(port,selector,options);
   const end=Date.now()+12000;while(!(await act('#date-ux',{mode:'observe',expression:'return !!globalThis.dateUXReady;'})).value){assert.ok(Date.now()<end,'UX ready');await new Promise(r=>setTimeout(r,30));}
   const themes:unknown[]=[],handles:unknown[]=[];
   for(const [name,foreground,background]of[['light','rgb(34, 34, 34)','rgb(255, 255, 255)'],['dark','rgb(220, 220, 220)','rgb(30, 30, 30)'],['contrast','rgb(255, 255, 0)','rgb(0, 0, 0)']]){
    await act('#date-ux',{expression:`for(const key of ['--vscode-editor-foreground','--vscode-icon-foreground','--vscode-input-foreground','--vscode-focusBorder'])el.style.setProperty(key,${JSON.stringify(foreground)});for(const key of ['--vscode-editor-background','--vscode-input-background'])el.style.setProperty(key,${JSON.stringify(background)});el.style.background=${JSON.stringify(background)};el.style.color=${JSON.stringify(foreground)};el.style.width='min(900px,100%)';el.style.zoom=1;window.scrollTo(0,0);return new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(()=>r(true))));`});
    await act('.ProseMirror > p',{click:true});
    await new Promise(r=>setTimeout(r,80));
    const dragged=await act('.ProseMirror h3 .scratch-date-label',{dragText:{anchor:4,head:12},afterInputExpression:'return window.getSelection()?.toString();'});assert.equal(dragged,'December');
    const shortened=await act('.ProseMirror',{keys:[{key:'ArrowLeft',shift:true}],afterInputExpression:'return window.getSelection()?.toString();'});assert.equal(shortened,'Decembe','keyboard extends visible date selection');
    const captureDeadline=Date.now()+1500;
    while((await act('#date-ux',{mode:'observe',expression:'return globalThis.dateUXDebug().selected;'})).value!=='Decembe'){
     assert.ok(Date.now()<captureDeadline,'shortened selection is captured before withholding its next asynchronous notification');await new Promise(r=>setTimeout(r,10));
    }
    await act('#date-ux',{expression:'globalThis.dateUXSelectionNotifications(false);return true;'});
    const restored=await act('.ProseMirror',{keys:[{key:'ArrowRight',shift:true}],afterInputExpression:'return window.getSelection()?.toString();'});assert.equal(restored,'December');
    await act('.ProseMirror',{keys:[{key:'c',ctrl:true}]});
    const debug=(await act('#date-ux',{mode:'observe',expression:'return globalThis.dateUXDebug();'})).value;assert.equal(debug.selection,'December');assert.equal(debug.selected,'Decembe','pending selectionchange leaves an intentionally stale presentation cache');
    await act('.scratch-selection-send',{click:true});
    await act('#date-ux',{expression:'return globalThis.dateUXAck().then(()=>true);'});
    await act('#date-ux',{expression:'globalThis.dateUXSelectionNotifications(true);return true;'});
    for(const width of [280,320,900])for(const zoom of [1,2]){
     await act('#date-ux',{expression:`el.style.width=Math.min(${width},innerWidth/${zoom})+'px';el.style.zoom=${zoom};window.scrollTo(0,0);return new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(()=>r(true))));`});
     const until=Date.now()+3000;let handle:any;
     do{await act('.ProseMirror > p',{hover:true});handle=(await act('.milkdown-block-handle',{mode:'observe',expression:`const ops=[...el.querySelectorAll('.operation-item')];return {rect:el.getBoundingClientRect().toJSON(),viewport:{width:innerWidth,height:innerHeight},details:ops.map(op=>{const r=op.getBoundingClientRect();return {rect:r.toJSON(),hit:document.elementFromPoint(r.x+r.width/2,r.y+r.height/2)?.outerHTML.slice(0,200)};}),shown:el.dataset.show==='true',operations:ops.length,reachable:ops.every(op=>{const b=op.getBoundingClientRect(),hit=document.elementFromPoint(b.x+b.width/2,b.y+b.height/2);return b.left>=0&&b.right<=innerWidth&&b.top>=0&&b.bottom<=innerHeight&&hit&&op.contains(hit);})};`})).value;if(handle?.shown&&handle?.reachable)break;await new Promise(r=>setTimeout(r,30));}while(Date.now()<until);
     assert.ok(handle?.shown&&handle.reachable&&handle.operations===2,JSON.stringify({name,width,zoom,handle}));handles.push({name,width,zoom,...handle});
    }
    await act('#date-ux',{expression:"el.style.width='min(900px,100%)';el.style.zoom=1;window.scrollTo(0,0);return true;"});
    const color=await act('.ProseMirror h3 .scratch-date-label',{...(evidence?{screenshot:join(evidence,`date-${name}.png`)}:{}),expression:'return getComputedStyle(el).color;'});assert.equal(color,foreground);themes.push({name,foreground,background});
   }
   await act('#date-ux',{expression:`globalThis.dateUXThemes=${JSON.stringify(themes)};globalThis.dateUXHandles=${JSON.stringify(handles)};globalThis.dateUXDone=true;return true;`});
  });
  const match=/<pre id="scratch-result">([\s\S]*?)<\/pre>/.exec(output);assert.ok(match,output);const result=JSON.parse(match[1]!.replaceAll('&quot;','"').replaceAll('&lt;','<').replaceAll('&gt;','>').replaceAll('&amp;','&'));
  if(evidence)writeFileSync(join(evidence,'date-runtime.json'),JSON.stringify(result,null,2));return result;
 }finally{rmSync(dir,{recursive:true,force:true});}
}
let result:ReturnType<typeof qualify>|undefined;const get=()=>result??=qualify();
test('ScratchDateLabelSelection: trusted pointer selection keyboard copy and explicit Send preserve source under themes',async()=>{const r=await get();assert.equal(r.trusted,true);assert.equal(r.source,true);assert.equal(r.copies.length,3);});
test('ScratchCompactDateLayout: trusted block handles and theme screenshots preserve compact layout',async()=>{const r=await get();assert.equal(r.themes.length,3);assert.equal(r.handles.length,18);});
