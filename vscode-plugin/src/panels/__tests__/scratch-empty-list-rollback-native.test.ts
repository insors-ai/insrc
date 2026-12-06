import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile,writeFile,readdir } from 'node:fs/promises';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createHash } from 'node:crypto';
import { nativeScratchRun } from './fixtures/scratch-native-runner.js';
import { startNativeScratchDisplay } from './fixtures/scratch-list-native-services.js';
const hash=async(p:string)=>createHash('sha256').update(await readFile(p)).digest('hex');
for(const target of ['current','floor'] as const)test(`ScratchEmptyListRollback: native ${target} preserves codec2 and codec3 journals across current old current`,{skip:process.env['INSRC_NATIVE_EMPTY_LIST_ROLLBACK']!=='1',timeout:600000},async t=>{
 const base=target==='current'?'/usr/share/code':'/home/subho/.insrc/native-tools/VSCode-linux-x64',binary=join(base,'code');
 const version=JSON.parse(await readFile(join(base,'resources/app/package.json'),'utf8')).version,binarySha=await hash(binary);
 if(target==='floor')assert.equal(version,'1.141.0');
 const legacyInput=fileURLToPath(new URL('./fixtures/scratch-empty-list-legacy.json',import.meta.url)),currentInput=fileURLToPath(new URL('./fixtures/scratch-empty-list-current-captured.json',import.meta.url));
 const fixtureInputHashes=Object.fromEntries(await Promise.all([legacyInput,currentInput,fileURLToPath(new URL('./fixtures/scratch-empty-list-rollback-host.ts',import.meta.url)),fileURLToPath(import.meta.url)].map(async p=>[p,await hash(p)])));
 const freeze=JSON.parse(await readFile(new URL('../../../../docs/standalone/preserve-empty-list-items-through-scratchpad-E202612051ff6ce85/S001/build-evidence/t5/source-freeze.json',import.meta.url),'utf8'));
 const repo=fileURLToPath(new URL('../../../../',import.meta.url));
 const verify=async()=>{for(const [p,h]of Object.entries(freeze.sources))assert.equal(await hash(join(repo,p)),h,p);for(const [p,h]of Object.entries(fixtureInputHashes))assert.equal(await hash(p),h,p);assert.equal(await hash(binary),binarySha);};
 await verify();
 const h=await nativeScratchRun('./scratch-empty-list-rollback-host.ts',{timeoutMs:150000});t.diagnostic('Retained '+target+' codec2/3 journal rollback evidence: '+h.root);
 const editor=join(h.root,'extension/out/scratch-editor/editor.js'),current=await readFile(editor),legacyPath=join(process.env['INSRC_SCRATCH_ROLLBACK_ASSETS']!,'legacy.js'),legacy=await readFile(legacyPath);
 const assetHashes=Object.fromEntries(await Promise.all(['scratch-editor/editor.js','scratch-editor/editor.css','scratch-editor/validator.js','scratch-editor/find-worker.js','scratch-validation-host-worker.js'].map(async p=>[p,await hash(join(h.root,'extension/out',p))])));
 const packageEvidence=process.env['INSRC_SCRATCH_PACKAGE_EVIDENCE'];
 const expectedAssets=packageEvidence?JSON.parse(await readFile(packageEvidence,'utf8')).assetHashes:JSON.parse(await readFile(new URL('../../../../docs/epics/linked-scratchpads-vs-code-E202611162846f076/S003/qualification/T10-CONSOLIDATED-QUALIFICATION.json',import.meta.url),'utf8')).qualifiedBrowserAssets;
 for(const [p,v]of Object.entries(expectedAssets))assert.equal(assetHashes[p],v,p);
 let display:Awaited<ReturnType<typeof startNativeScratchDisplay>>|undefined,error:unknown;const results:any[]=[];
 try{
  display=await startNativeScratchDisplay(h.root);
  const env={DISPLAY:display.display,INSRC_NATIVE_PRIVATE_DISPLAY:'1',INSRC_NATIVE_OWNED_CODE:'1',INSRC_NATIVE_NO_AI:'1',INSRC_CODE_BIN:binary,INSRC_ROLLBACK_LEGACY_INPUT:legacyInput,INSRC_ROLLBACK_CURRENT_INPUT:currentInput};
  for(const role of ['before','old','restored']){
   await writeFile(editor,role==='old'?legacy:current);const r=await h.launch(role,env);results.push(r);
   assert.equal(r.passed,true,r.error??r.output);assert.equal(r.vscode,version);assert.equal(r.exitCode,0);assert.equal(r.timedOut,false);assert.equal(r.disposal?.state,'confirmed');assert.equal(r.evidenceError,undefined);
   assert.deepEqual(r.checked.map((x:any)=>({codec:x.codec,source:x.sourceUnchanged,bytes:x.journalBytesUnchanged,refused:x.mixedRuntimeRefused,copy:x.explicitExactCopy})),[2,3].map(codec=>({codec,source:true,bytes:true,refused:role==='old',copy:role==='restored'})));
   for(const [p,v]of Object.entries(assetHashes))assert.equal(await hash(join(h.root,'extension/out',p)),role==='old'&&p==='scratch-editor/editor.js'?createHash('sha256').update(legacy).digest('hex'):v,p);
  }
  const state=JSON.parse(await readFile(join(h.root,'journal-rollback-state.json'),'utf8'));
  for(const [name,bytes]of Object.entries(state.originalBytes))assert.equal((await readFile(join(h.root,'recovery',name))).toString('base64'),bytes);
  assert.ok((await readdir(join(h.root,'recovery'))).length>=Object.keys(state.originalBytes).length);
  await verify();assert.equal(await hash(legacyPath),createHash('sha256').update(legacy).digest('hex'));
 }catch(cause){error=cause;throw cause;}
 finally{
  await display?.close();await writeFile(join(h.root,'journal-rollback-qualification.json'),JSON.stringify({passed:!error,target,version,binarySha,fixtureInputHashes,assetHashes,legacyRendererSha256:createHash('sha256').update(legacy).digest('hex'),results,...(error?{error:String(error)}:{})},null,2));await h.dispose({retainFiles:true});
 }
});
