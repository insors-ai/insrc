import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtempSync,writeFileSync,rmSync}from'node:fs';
import {tmpdir}from'node:os';import{join}from'node:path';import{fileURLToPath}from'node:url';import{build}from'esbuild';
import{runScratchBrowser}from'./fixtures/scratch-browser-runner.js';import{scratchEditorHtml}from'../scratch-editor-html.js';
let result:Promise<any>|undefined;
function get(fixture="scratch-find-consolidated-browser.ts"){if(fixture!=="scratch-find-consolidated-browser.ts")return qualify(fixture);return result??=qualify(fixture);}
function qualify(fixture:string){return (async()=>{const dir=mkdtempSync(join(tmpdir(),'insrc-s003-review-browser-'));try{await build({entryPoints:[fileURLToPath(new URL('./fixtures/'+fixture,import.meta.url))],outfile:join(dir,'fixture.js'),bundle:true,platform:'browser',format:'iife',target:'chrome120',loader:{'.woff':'file','.woff2':'file','.ttf':'file','.svg':'dataurl'},logLevel:'silent'});writeFileSync(join(dir,'index.html'),scratchEditorHtml({script:'vscode-webview://fixture/fixture.js',style:'vscode-webview://fixture/editor.css',cspSource:'vscode-webview://fixture'},'review_nonce'));const html=await runScratchBrowser('/usr/bin/google-chrome',dir,'scratch-result','review_nonce');const m=/<pre id="scratch-result">([\s\S]*?)<\/pre>/.exec(html);assert.ok(m,html);const data=JSON.parse(m[1]!.replaceAll('&quot;','"').replaceAll('&lt;','<').replaceAll('&gt;','>').replaceAll('&amp;','&'));return data;}finally{rmSync(dir,{recursive:true,force:true});}})();}
test('Find regression: readonly refresh cannot replay a source-cancelled reveal',async()=>{const d=await get();assert.equal(d.replay.revoked,true);assert.ok(d.replay.originallyScrolled>100);assert.equal(d.replay.before,0);assert.equal(d.replay.after,0,'user returned to top before readonly refresh');});
test('Find regression: pointer navigation is ignored during query composition',async()=>{const d=await get();for(const key of ['imeGesture','laterPointer','imeOldReply','unchangedCommit'])assert.equal(d[key],true,key);assert.equal(d.ime.stillComposing,true);assert.equal(d.ime.indexDuring,d.ime.indexBefore,'Next must not move the old query during composition');});
test('Find control: Find reproductions do not change source or submit host actions',async()=>{const d=await get();assert.equal(d.sourceUnchanged,true);assert.ok(d.messages.every((m:any)=>!['draft','send-selection','save','undo','redo'].includes(m.type)));});

test('Find regression: Ctrl Shift F is left to workbench search',async()=>{const d=await get();assert.equal(d.shortcut.prevented,false,'whole-note Find must not consume the workspace-search chord');assert.equal(d.shortcut.opened,false);});

test("Find observation rejects wrong occurrences stale identity and bounded evidence overflow",async()=>{const d=await get("scratch-find-observation-browser.ts");for(const [key,value]of Object.entries(d))assert.equal(value,true,key);});
