import { manualCodeFocusFixture } from './fixtures/scratch-code-contract-build.js';
import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import { mkdtemp, writeFile, readFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { build } from 'esbuild';
import { createHash } from 'node:crypto';
const compiledBodyHashes = new Map<string, string>();
import { nativeBrowserAction } from './fixtures/scratch-native-cdp.js';
import { runScratchBrowser } from './fixtures/scratch-browser-runner.js';
const { verifyMilkdownArtifact, verifyUpstreamFocusControl, verifyMilkdownBundle } = await import(new URL('../../../scripts/verify-milkdown-components-artifact.mjs', import.meta.url).href);
const { fingerprint } = await import(new URL('../../../../scripts/test-harness/build.mjs', import.meta.url).href);
const candidateTree = fileURLToPath(new URL('../../../../', import.meta.url));
for(const identity of ['upstream-unadapted','upstream-adapted','downstream-adapted']) test(identity+': fixed public code focus compatibility preserves source selection callback styling and lifecycle',{skip:!process.env['INSRC_CODE_FOCUS_CONTROL_TREE']},async t=>{
 const mode = identity === 'upstream-unadapted' ? 'baseline' : 'candidate';
 const tree = identity.startsWith('upstream') ? process.env['INSRC_CODE_FOCUS_CONTROL_TREE'] : candidateTree;
 assert.ok(tree, 'Explicit owned independent upstream control required; no fallback');
 const receipt = identity.startsWith('upstream') ? verifyUpstreamFocusControl(tree) : verifyMilkdownArtifact(tree);
 assert.equal(fingerprint(tree,['src','vscode-plugin/src']),fingerprint(candidateTree,['src','vscode-plugin/src']),'Same causal source snapshot');
 const chrome=['/usr/bin/google-chrome','/usr/bin/chromium'].find(existsSync);assert.ok(chrome);
 const root=await mkdtemp(join(tmpdir(),'insrc-code-focus-browser-'));t.diagnostic('Retained focus compatibility: '+root);
 const emitted = await build({entryPoints:[join(tree,'vscode-plugin/src/panels/__tests__/fixtures/scratch-code-focus-browser.ts')],outfile:join(root,'fixture.js'),bundle:true,platform:'browser',format:'iife',target:'chrome120',metafile:true,plugins:[manualCodeFocusFixture],loader:{'.woff':'file','.woff2':'file','.ttf':'file'},logLevel:'silent'});
 await writeFile(join(root,'dependency-receipt.json'),JSON.stringify({identity,receipt,bundle:verifyMilkdownBundle(emitted,receipt,{requireBridge:true}),metafile:emitted.metafile},null,2));
 const body=await readFile(join(root,'fixture.js'));
 const hash=createHash('sha256').update(body).digest('hex');
 const prior=compiledBodyHashes.get(receipt.archiveSha256);
 if(prior)assert.equal(hash,prior,'Same dependency modes use identical compiled body');else compiledBodyHashes.set(receipt.archiveSha256,hash);
 await writeFile(join(root,'fixture.js'),Buffer.concat([Buffer.from(`globalThis.__scratchCodeFocusMode=${mode==='candidate'};\n`),body]));
 await writeFile(join(root,'compiled-body-sha256.txt'),hash+'\n');
 await writeFile(join(root,'index.html'),'<!doctype html><meta charset="utf-8"><link rel="stylesheet" href="fixture.css"><script defer src="fixture.js"></script>');
 const html=await runScratchBrowser(chrome,root,'scratch-result','',async port=>{
  await nativeBrowserAction(port,'body[data-focus-probe-ready="true"] :is(.milkdown-code-block-placeholder,.cm-content)',{timeoutMs:15000,click:true});
  if(mode==='candidate'){
   await nativeBrowserAction(port,'body[data-handoff-stage="pointer"] .cm-content',{timeoutMs:15000,click:true,afterInputExpression:"document.body.dataset.pointerDone='true';return true;"});
   await nativeBrowserAction(port,'body[data-handoff-stage="tab"] .focus-sibling',{timeoutMs:15000,click:true,keys:[{key:'Tab'}],afterInputExpression:"document.body.dataset.tabDone='true';return true;"});
   await nativeBrowserAction(port,'body[data-handoff-stage="reverse-keyboard"] .cm-content',{timeoutMs:15000,click:true,expression:"if(document.activeElement!==el&&!el.contains(document.activeElement))throw new Error('Directional input requires this exact CM text surface focus');return true;",keys:[{key:'Home'},{key:'ArrowRight'},{key:'ArrowRight'},{key:'ArrowRight'},{key:'ArrowRight'},{key:'ArrowRight'},{key:'ArrowLeft',shift:true},{key:'ArrowLeft',shift:true},{key:'ArrowLeft',shift:true}],afterInputExpression:"document.body.dataset.reverseKeyboardDone='true';return true;"});
   await nativeBrowserAction(port,'body[data-handoff-stage="reverse-pointer"] .cm-content',{timeoutMs:15000,expression:"if(document.activeElement!==el&&!el.contains(document.activeElement))throw new Error('Directional drag requires current CM focus');return true;",dragText:{anchor:5,head:2},afterInputExpression:"document.body.dataset.reversePointerDone='true';return true;"});
  }
 });await writeFile(join(root,'result.html'),html);
 const match=/<pre id="scratch-result">([\s\S]*?)<\/pre>/.exec(html);assert.ok(match,html.slice(-4000));
 const result=JSON.parse(match[1]!.replaceAll('&quot;','"').replaceAll('&#39;',"'").replaceAll('&lt;','<').replaceAll('&gt;','>').replaceAll('&amp;','&'));
 await writeFile(join(root,'browser-result.json'),JSON.stringify(result,null,2));if(identity==='upstream-adapted'){
  const failures=result.observations.filter((item:{ok:boolean})=>!item.ok).map((item:{name:string})=>item.name).sort();
  assert.equal(result.passed,false,'Original adapted package must reproduce direction loss');
  assert.deepEqual(failures,['trusted-reverse-keyboard-outer-direction','public-equal-bounds-5-2','trusted-reverse-pointer-outer-direction'].sort(),JSON.stringify(result));
 }else assert.equal(result.passed,true,JSON.stringify(result));assert.equal(result.mode,mode);assert.equal(result.audit.created,result.audit.destroyed);if(mode==='candidate'){assert.ok(result.audit.denied>0);assert.equal(result.audit.originalSelects,0);assert.ok(result.audit.stateSelections>0);assert.ok(result.audit.currentHandoffs>0);}else assert.equal(result.baselineReproduced,true);assert.ok(result.sourceBytes<4096);
});
