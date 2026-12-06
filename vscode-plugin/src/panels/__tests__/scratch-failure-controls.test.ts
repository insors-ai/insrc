import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync,writeFileSync,existsSync,rmSync,mkdirSync,copyFileSync,readdirSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { build } from 'esbuild';
import { runScratchBrowser } from './fixtures/scratch-browser-runner.js';
import { nativeBrowserAction } from './fixtures/scratch-native-cdp.js';
test('scratch failed-draft fallback preserves full Markdown and embedded controls own file paste drop and Undo',async()=>{
 const chrome=['/usr/bin/google-chrome','/usr/bin/chromium'].find(existsSync);assert.ok(chrome);const dir=mkdtempSync(join(tmpdir(),'scratch-round2-probes-'));
 try {
 await build({entryPoints:[fileURLToPath(new URL('./fixtures/scratch-failure-controls-browser.ts',import.meta.url))],outfile:join(dir,'fixture.js'),bundle:true,platform:'browser',format:'iife',loader:{'.woff':'file','.woff2':'file','.ttf':'file'},logLevel:'silent'});
 writeFileSync(join(dir,'index.html'),'<!doctype html><meta charset="utf-8"><link rel="stylesheet" href="fixture.css"><script defer src="fixture.js"></script>');
 const evidence=process.env['INSRC_RECOVERY_UX_EVIDENCE'];if(evidence)mkdirSync(evidence,{recursive:true});
 const captures:{theme:string;html:string}[]=[];
 const html=await runScratchBrowser(chrome,dir,'scratch-result','',async port=>{
  const act=(selector:string,options:Parameters<typeof nativeBrowserAction>[2])=>nativeBrowserAction(port,selector,options);
  const end=Date.now()+45000;while(!(await act('body',{mode:'observe',expression:'return !!globalThis.recoveryUxReady;'})).value){assert.ok(Date.now()<end,'failure-state UX ready');await new Promise(r=>setTimeout(r,30));}
  for(const [theme,width,zoom,fg,bg,border]of [['light',320,1,'#222222','#ffffff','#999999'],['dark',900,1,'#cccccc','#1e1e1e','#555555'],['contrast',280,2,'#ffffff','#000000','#ffffff']] as const){
   await act('#recovery-ux',{expression:`el.style.width=Math.min(${width},innerWidth/${zoom})+'px';el.style.height=innerHeight/${zoom}+'px';el.style.zoom=${zoom};for(const [key,value]of Object.entries(${JSON.stringify({'--vscode-editor-foreground':fg,'--vscode-icon-foreground':fg,'--vscode-editor-background':bg,'--vscode-input-background':bg,'--vscode-input-foreground':fg,'--vscode-panel-border':border,'--vscode-contrastBorder':border,'--vscode-disabledForeground':'#888888','--vscode-focusBorder':border})}))el.style.setProperty(key,value);el.style.background=${JSON.stringify(bg)};el.querySelector('.scratch-message-rail').scrollTop=0;return new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(()=>r(true))));`});
   const style=(await act('.scratch-recovery-actions button:not(:disabled)',{mode:'observe',expression:'return {color:getComputedStyle(el).color,background:getComputedStyle(el).backgroundColor,stroke:el.querySelector("svg").getAttribute("stroke")};'})).value;
   assert.equal(style.background,'rgba(0, 0, 0, 0)');assert.equal(style.stroke,'currentColor');assert.equal(style.color,`rgb(${parseInt(fg.slice(1,3),16)}, ${parseInt(fg.slice(3,5),16)}, ${parseInt(fg.slice(5,7),16)})`);
   if(evidence){await act('#recovery-ux',{mode:'observe',screenshot:join(evidence,theme+'.png')});captures.push({theme,html:(await act('#recovery-ux',{mode:'observe',expression:'return el.outerHTML;'})).value});}
  }
  await act('.scratch-message-rail',{click:true,keys:[{key:'PageDown'}]});
  let sticky:any;const scrollDeadline=Date.now()+1500;
  do{sticky=(await act('.scratch-recovery-actions',{mode:'observe',expression:'const r=el.getBoundingClientRect(),f=el.closest("footer").getBoundingClientRect();return {visible:r.top>=f.top&&r.bottom<=f.bottom,scroll:el.closest("footer").scrollTop,actions:r.toJSON(),footer:f.toJSON()};'})).value;if(sticky.scroll>0)break;await new Promise(r=>setTimeout(r,20));}while(Date.now()<scrollDeadline);
  assert.ok(sticky.visible&&sticky.scroll>0,'Recovery actions remain reachable during real keyboard diagnostic scrolling: '+JSON.stringify(sticky));
  await act('[aria-label="Reconstruct pending Markdown for copying"]',{click:true});
  await act('#recovery-ux',{expression:'globalThis.recoveryUxDone=true;return true;'});
 });const match=html.match(/<pre id="scratch-result">([\s\S]*?)<\/pre>/);assert.ok(match,html);const data=JSON.parse(match[1]!.replace(/&lt;/g,'<').replace(/&gt;/g,'>').replace(/&quot;/g,'"').replace(/&#39;/g,"'").replace(/&amp;/g,'&'));
 assert.equal(data.recoveryUx.geometry.length,6);assert.deepEqual(data.recoveryUx.click,{trusted:true,busy:true});assert.equal(data.recoveryUx.copyPreserved,true);assert.equal(data.recoveryUx.pending,true);
 assert.deepEqual(data.startupRecoveryUi,{failed:true,recoveryHidden:true,noticeHidden:true,footerFallback:true});
 assert.deepEqual(data.lateAckRecoveryUi,{pending:false,recoveryHidden:true,noticeHidden:true,fallbackEnabled:true});
 assert.deepEqual(data.unconfirmedLockRecoveryUi,{pending:true,terminalFailure:false,recoveryAvailable:true});
 if(evidence){copyFileSync(join(dir,'fixture.css'),join(evidence,'mock.css'));for(const name of readdirSync(dir).filter(name=>/\.(woff2?|ttf)$/.test(name)))copyFileSync(join(dir,name),join(evidence,name));for(const capture of captures)writeFileSync(join(evidence,capture.theme+'.html'),'<!doctype html><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Recovery layout — '+capture.theme+'</title><link rel="stylesheet" href="mock.css">'+capture.html);writeFileSync(join(evidence,'preview.html'),'<!doctype html><meta charset="utf-8"><title>Scratchpad recovery layout captures</title><h1>Recovery layout captures</h1><p>Static captures of the implemented failure state. Buttons are inactive in this preview.</p><ul>'+captures.map(c=>'<li><a href="'+c.theme+'.html">'+c.theme+'</a> · <a href="'+c.theme+'.png">screenshot</a></li>').join('')+'</ul>');writeFileSync(join(evidence,'runtime-result.json'),JSON.stringify(data,null,2));}
 assert.equal(data.inputSave.focused,true);assert.equal(data.inputSave.prevented,true);assert.equal(data.inputSave.nativeActions[0]?.type,'save');
 assert.equal(data.inputUndo.focused,true);assert.equal(data.inputUndo.prevented,false);assert.deepEqual(data.inputUndo.nativeActions,[]);
 for(const row of [data.inputImagePaste,data.inputImageDrop]){assert.equal(row.focused,true);assert.equal(row.prevented,false);assert.equal(row.uploads,0);assert.equal(row.drafts,0);assert.equal(row.after,row.before);}
 for(const failure of [data.failedRecoveryFallback,data.failedDeliveryFallback]){assert.notEqual(failure.local,failure.source);assert.equal(failure.pending,true);assert.equal(failure.failed,true);assert.equal(failure.fallbackVisible,true);assert.equal(failure.fallbackEnabled,false);assert.equal(failure.openTextSent,false);assert.equal(failure.fullCopyExact,true);assert.equal(failure.copyReadonly,true);assert.equal(failure.localAfterDispose,'');}assert.ok(data.failedDeliveryFallback.localLength>1000000); assert.notEqual(data.failedRecoveryFallback.local,data.failedRecoveryFallback.source);assert.equal(data.failedRecoveryFallback.pending,true);assert.equal(data.failedRecoveryFallback.fallbackVisible,true);assert.equal(data.failedRecoveryFallback.fallbackEnabled,false);assert.equal(data.failedRecoveryFallback.openTextSent,false);assert.equal(data.failedRecoveryFallback.copy,data.failedRecoveryFallback.local);assert.equal(data.failedRecoveryFallback.copyReadonly,true);assert.equal(data.failedRecoveryFallback.localAfterDispose,'');
 }finally{rmSync(dir,{recursive:true,force:true});}
});
