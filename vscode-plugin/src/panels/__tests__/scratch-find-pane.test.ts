import test from 'node:test';
import assert from 'node:assert/strict';
import {existsSync,mkdtempSync,writeFileSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {fileURLToPath} from 'node:url';
import {build} from 'esbuild';
import {runScratchBrowser} from './fixtures/scratch-browser-runner.js';
async function qualify(fixture='scratch-find-pane-browser.ts'){const chrome=process.env['INSRC_CHROME_BIN']??['/usr/bin/google-chrome','/usr/bin/chromium'].find(existsSync);assert.ok(chrome);const dir=mkdtempSync(join(tmpdir(),'insrc-find-pane-'));try{await build({entryPoints:[fileURLToPath(new URL('./fixtures/'+fixture,import.meta.url))],outfile:join(dir,'fixture.js'),bundle:true,platform:'browser',format:'iife',target:'chrome120',loader:{'.woff':'file','.woff2':'file','.ttf':'file'},logLevel:'silent'});writeFileSync(join(dir,'index.html'),'<!doctype html><meta charset="utf-8"><link rel="stylesheet" href="./fixture.css"><script defer src="./fixture.js"></script>');const output=await runScratchBrowser(chrome,dir);const match=/<pre id="scratch-result">([\s\S]*?)<\/pre>/.exec(output);assert.ok(match,output);return JSON.parse(match[1]!.replaceAll('&quot;','"').replaceAll('&lt;','<').replaceAll('&gt;','>').replaceAll('&amp;','&'));}finally{rmSync(dir,{recursive:true,force:true});}}
let evidence:ReturnType<typeof qualify>|undefined;const get=()=>evidence??=qualify();
test('Find bar exposes complete state counts composition errors and pane-local retained query',async()=>{const d=await get();for(const [key,value]of Object.entries(d.states))assert.equal(value,true,key);for(const key of ['immediate','wrapped','closed','reopened','invalid','noMatchDisabled','emptyClears','independent','workerClosed'])assert.equal(d[key],true,key);});
test('whole-note Find preserves keyboard IME focus native-field history Save and explicit Send ownership',async()=>{const d=await get();for(const key of ['imeHeld','nativeFields','cmWhole','cmRestore','cleanSave','unchanged','noAutomaticWrites','laterSelection','pendingSend','narrow','unsaved','saveBarrier'])assert.equal(d[key],true,key);assert.deepEqual(d.themes.map((t:any)=>t.background),['rgb(255, 255, 255)','rgb(51, 51, 51)','rgb(0, 0, 0)']);for(const t of d.themes){assert.equal(t.border,'1px');assert.equal(t.focus,'2px');}});

test('Find disposal before asynchronous editor creation prevents late observers and listeners',async()=>{const d=await qualify('scratch-find-disposal-browser.ts');assert.equal(d.added,0,'No late Find listener registration');assert.equal(d.observers,0);assert.equal(d.observed,0);assert.equal(d.empty,true);assert.equal(d.findClosed,true);assert.equal(d.registeredCM,0);});
