import test from 'node:test';
import assert from 'node:assert/strict';
import {existsSync,mkdtempSync,writeFileSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {fileURLToPath} from 'node:url';
import {build} from 'esbuild';
import {scratchEditorHtml} from '../scratch-editor-html.js';
import {runScratchBrowser} from './fixtures/scratch-browser-runner.js';
async function qualify(fixture:string){const chrome=process.env['INSRC_CHROME_BIN']??['/usr/bin/google-chrome','/usr/bin/chromium'].find(existsSync);assert.ok(chrome);const dir=mkdtempSync(join(tmpdir(),'insrc-find-production-'));try{await build({entryPoints:[fileURLToPath(new URL('./fixtures/'+fixture,import.meta.url))],outfile:join(dir,'fixture.js'),bundle:true,platform:'browser',format:'iife',target:'chrome120',logLevel:'silent'});const html=scratchEditorHtml({script:'vscode-webview://fixture/editor.js',style:'vscode-webview://fixture/editor.css',cspSource:'vscode-webview://fixture'},'find_production_nonce').replace('</head>','<script defer nonce="find_production_nonce" src="vscode-webview://fixture/fixture.js"></script></head>');writeFileSync(join(dir,'index.html'),html);const output=await runScratchBrowser(chrome,dir,'scratch-result','find_production_nonce');const match=/<pre id="scratch-result">([\s\S]*?)<\/pre>/.exec(output);assert.ok(match,output);return JSON.parse(match[1]!.replaceAll('&quot;','"').replaceAll('&lt;','<').replaceAll('&gt;','>').replaceAll('&amp;','&'));}finally{rmSync(dir,{recursive:true,force:true});}}
test('emitted production Find matches Unicode literal corpus and versioned replacements under local CSP',async()=>{const d=await qualify('scratch-find-production-browser.ts');assert.equal(d.cases.length,16);for(const k of ['noWrite','unchanged','closed','replacement'])assert.equal(d[k],true,k);assert.deepEqual(d.violations,[]);});
test('production Find restores exact code highlights after source-bound rejection without rescanning source',async()=>{const d=await qualify('scratch-find-rejected-browser.ts');assert.equal(d.sourceUnchanged,true);assert.equal(d.code,'release code');assert.equal(d.count,'1 of 1');assert.equal(d.highlight,'release');assert.equal(d.noDraft,true);assert.equal(d.noRescan,true);});
