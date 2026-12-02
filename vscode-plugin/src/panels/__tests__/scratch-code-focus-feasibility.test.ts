import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import { mkdtemp, writeFile, readFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { build } from 'esbuild';
import { createHash } from 'node:crypto';
let compiledBodyHash: string | undefined;
import { nativeBrowserAction } from './fixtures/scratch-native-cdp.js';
import { runScratchBrowser } from './fixtures/scratch-browser-runner.js';
for(const mode of ['baseline','candidate']) test(mode+': fixed public code focus compatibility preserves source selection callback styling and lifecycle',async t=>{
 const chrome=['/usr/bin/google-chrome','/usr/bin/chromium'].find(existsSync);assert.ok(chrome);
 const root=await mkdtemp(join(tmpdir(),'insrc-code-focus-browser-'));t.diagnostic('Retained focus compatibility: '+root);
 await build({entryPoints:[fileURLToPath(new URL('./fixtures/scratch-code-focus-browser.ts',import.meta.url))],outfile:join(root,'fixture.js'),bundle:true,platform:'browser',format:'iife',target:'chrome120',loader:{'.woff':'file','.woff2':'file','.ttf':'file'},logLevel:'silent'});
 const body=await readFile(join(root,'fixture.js'));
 const hash=createHash('sha256').update(body).digest('hex');
 if(compiledBodyHash)assert.equal(hash,compiledBodyHash,'Both modes use identical compiled body');else compiledBodyHash=hash;
 await writeFile(join(root,'fixture.js'),Buffer.concat([Buffer.from(`globalThis.__scratchCodeFocusMode=${mode==='candidate'};\n`),body]));
 await writeFile(join(root,'compiled-body-sha256.txt'),hash+'\n');
 await writeFile(join(root,'index.html'),'<!doctype html><meta charset="utf-8"><link rel="stylesheet" href="fixture.css"><script defer src="fixture.js"></script>');
 const html=await runScratchBrowser(chrome,root,'scratch-result','',async port=>{
  await nativeBrowserAction(port,'body[data-focus-probe-ready="true"] .milkdown-code-block-placeholder',{timeoutMs:15000,click:true});
  if(mode==='candidate'){
   await nativeBrowserAction(port,'body[data-handoff-stage="pointer"] .cm-content',{timeoutMs:15000,click:true,afterInputExpression:"document.body.dataset.pointerDone='true';return true;"});
   await nativeBrowserAction(port,'body[data-handoff-stage="tab"] .focus-sibling',{timeoutMs:15000,click:true,keys:[{key:'Tab'}],afterInputExpression:"document.body.dataset.tabDone='true';return true;"});
   await nativeBrowserAction(port,'body[data-handoff-stage="reverse-keyboard"] .cm-content',{timeoutMs:15000,click:true,expression:"if(document.activeElement!==el&&!el.contains(document.activeElement))throw new Error('Directional input requires this exact CM text surface focus');return true;",keys:[{key:'Home'},{key:'ArrowRight'},{key:'ArrowRight'},{key:'ArrowRight'},{key:'ArrowRight'},{key:'ArrowRight'},{key:'ArrowLeft',shift:true},{key:'ArrowLeft',shift:true},{key:'ArrowLeft',shift:true}],afterInputExpression:"document.body.dataset.reverseKeyboardDone='true';return true;"});
  }
 });await writeFile(join(root,'result.html'),html);
 const match=/<pre id="scratch-result">([\s\S]*?)<\/pre>/.exec(html);assert.ok(match,html.slice(-4000));
 const result=JSON.parse(match[1]!.replaceAll('&quot;','"').replaceAll('&#39;',"'").replaceAll('&lt;','<').replaceAll('&gt;','>').replaceAll('&amp;','&'));
 await writeFile(join(root,'browser-result.json'),JSON.stringify(result,null,2));assert.equal(result.passed,true,JSON.stringify(result));assert.equal(result.mode,mode);assert.equal(result.audit.created,result.audit.destroyed);if(mode==='candidate'){assert.ok(result.audit.denied>0);assert.equal(result.audit.originalSelects,0);assert.ok(result.audit.stateSelections>0);assert.ok(result.audit.currentHandoffs>0);}else assert.equal(result.baselineReproduced,true);assert.ok(result.sourceBytes<4096);
});
