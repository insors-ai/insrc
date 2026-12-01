import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, mkdtempSync, mkdirSync, writeFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { build } from 'esbuild';
import { runScratchBrowser } from './fixtures/scratch-browser-runner.js';
import { nativeBrowserAction } from './fixtures/scratch-native-cdp.js';
import { DATED_SEAMS_PNG } from './fixtures/scratch-dated-seams-source.js';
test('day collapse keeps source selection proof and pane ownership while trusted keyboard and hidden guards remain safe', async () => {
 const chrome = process.env['INSRC_CHROME_BIN'] ?? ['/usr/bin/google-chrome','/usr/bin/chromium'].find(existsSync); assert.ok(chrome);
 const dir = mkdtempSync(join(tmpdir(),'insrc-dated-view-'));
 try {
  await build({entryPoints:[fileURLToPath(new URL('./fixtures/scratch-dated-view-browser.ts',import.meta.url))],outfile:join(dir,'fixture.js'),bundle:true,platform:'browser',format:'iife',target:'chrome120',loader:{'.woff':'file','.woff2':'file','.ttf':'file'},logLevel:'silent'});
  writeFileSync(join(dir,'index.html'),'<!doctype html><meta charset="utf-8"><link rel="stylesheet" href="./fixture.css"><script defer src="./fixture.js"></script>');
  mkdirSync(join(dir,'assets'));writeFileSync(join(dir,'assets','dated-probe.png'),Buffer.from(DATED_SEAMS_PNG,'base64'));
  const output = await runScratchBrowser(chrome,dir,'scratch-result','',async port=>{
   const button='#day-a button[data-day="2026-12-01"]';
   await nativeBrowserAction(port,'#day-a[data-keyboard-ready="true"] button[data-day="2026-12-01"]',{mode:'observe',expression:'return true;'});
   const expanded=async(value:boolean)=>nativeBrowserAction(port,button,{mode:'observe',expression:`return new Promise((resolve,reject)=>{const matches=()=>el.getAttribute('aria-expanded')===${JSON.stringify(String(value))};if(matches()){resolve(true);return;}const observer=new MutationObserver(()=>{if(matches()){clearTimeout(timer);observer.disconnect();resolve(true);}});const timer=setTimeout(()=>{observer.disconnect();reject(Error('Toggle state missing'));},3000);observer.observe(el,{attributes:true});});`});
   await nativeBrowserAction(port,button,{click:true});await expanded(false);
   if(process.env['INSRC_DATED_VIEW_SCREENSHOT'])await nativeBrowserAction(port,button,{screenshot:process.env['INSRC_DATED_VIEW_SCREENSHOT']});
   await nativeBrowserAction(port,button,{expression:'el.focus();return true;',keys:[{key:'Enter'}]});await expanded(true);
   await nativeBrowserAction(port,button,{expression:'el.focus();return true;',keys:[{key:' '}]});await expanded(false);
   const tab=await nativeBrowserAction(port,button,{keys:[{key:'Tab'}],afterInputExpression:"return {hidden:!!document.activeElement?.closest('.scratch-day-hidden')};"});assert.equal(tab.hidden,false);
   await nativeBrowserAction(port,button,{expression:'el.focus();return true;',keys:[{key:' '}]});await expanded(true);
   await nativeBrowserAction(port,'#day-a',{expression:"el.dataset.keyboardDone='true';return true;"});
  });
  const match=/<pre id="scratch-result">([\s\S]*?)<\/pre>/.exec(output);assert.ok(match,output.slice(-3000));
  const result=JSON.parse(match[1]!.replace(/&lt;/g,'<').replace(/&gt;/g,'>').replace(/&quot;/g,'"').replace(/&#39;/g,"'").replace(/&amp;/g,'&'));
  if(process.env['INSRC_DATED_VIEW_EVIDENCE'])writeFileSync(process.env['INSRC_DATED_VIEW_EVIDENCE'],JSON.stringify(result,null,2));
  for(const key of ['countsAndOrdering','metadataOnly','paneIsolation','keyboard','caretNodeSelectionIme','hiddenEditAndSend','staleInvalidReplacement','survivingPreference','virtualUndated'])assert.equal(result[key],true,key);
 } finally {rmSync(dir,{recursive:true,force:true});}
});
