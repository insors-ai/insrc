import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile,writeFile,mkdir } from 'node:fs/promises';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createHash } from 'node:crypto';
import { nativeScratchRun } from './fixtures/scratch-native-runner.js';
import { startNativeScratchDisplay } from './fixtures/scratch-list-native-services.js';
import { bundleNativeTypingTrace } from './fixtures/scratch-typing-native-assets.js';

const hash=async(path:string)=>createHash('sha256').update(await readFile(path)).digest('hex');
for(const target of ['current','floor'] as const)test(`ScratchEmptyListTyping: native ${target} trusted list actions and historical recovery`,{
  skip:process.env['INSRC_NATIVE_EMPTY_LIST_TESTS']!=='1',timeout:900000,
},async t=>{
  const base=target==='current'?'/usr/share/code':'/home/subho/.insrc/native-tools/VSCode-linux-x64';
  const binary=join(base,'code'),version=JSON.parse(await readFile(join(base,'resources/app/package.json'),'utf8')).version;
  if(target==='floor')assert.equal(version,'1.141.0');
  const executableSha=await hash(binary);
  const legacyPath=fileURLToPath(new URL('./fixtures/scratch-empty-list-legacy.json',import.meta.url)),legacySha256=await hash(legacyPath);
  const h=await nativeScratchRun('./scratch-typing-native-host.ts',{timeoutMs:600000,bundleEditor:bundleNativeTypingTrace});
  t.diagnostic('Retained native empty-list '+target+' evidence: '+h.root);
  let display:Awaited<ReturnType<typeof startNativeScratchDisplay>>|undefined,result:Record<string,any>|undefined;
  const files=['scratch-markdown.ts','scratch-markdown-codec.ts','scratch-validation-client.ts','scratch-compile-client.ts','scratch-compile-engine.ts','scratch-compile-protocol.ts','scratch-editor-webview.ts','scratch-editor-native.ts'];
  const sourceHashes=Object.fromEntries(await Promise.all(files.map(async name=>[name,await hash(fileURLToPath(new URL('../'+name,import.meta.url)))])));
  try{
    const probe=JSON.parse(await readFile(join(h.root,'extension/out/scratch-editor/native-typing-observer.json'),'utf8'));
    // Native qualification/package builds use the checkout-root layout. The
    // coordinator's plugin-cwd labels produce different bytes; do not strip
    // labels or claim those bytes were exercised by this native process.
    const {bundleScratchEditor}=await import('../../../esbuild.mjs');
    const reference=join(h.root,'production-reference');await bundleScratchEditor(reference);
    for(const [asset,sha]of Object.entries(probe.baseAssets))assert.equal(await hash(join(reference,asset.replace('scratch-editor/',''))),sha,'Exact independent uninstrumented native-layout reference');
    display=await startNativeScratchDisplay(h.root);
    const home=join(h.root,'home');await mkdir(home,{recursive:true});
    result=await h.launch('empty-list',{HOME:home,DISPLAY:display.display,INSRC_NATIVE_PRIVATE_DISPLAY:'1',INSRC_NATIVE_OWNED_CODE:'1',INSRC_NATIVE_NO_AI:'1',INSRC_CODE_BIN:binary,
      INSRC_EMPTY_LIST_LEGACY:legacyPath,INSRC_EMPTY_LIST_LEGACY_SHA256:legacySha256});
    assert.equal(result.passed,true,result.error);assert.equal(result.vscode,version);assert.equal(result.exitCode,0);assert.equal(result.timedOut,false);assert.equal(result.disposal?.state,'confirmed');assert.equal(result.evidenceError,undefined);
    assert.equal(result.emptyList.trusted,true);assert.equal(result.emptyList.continueAndExit,true);assert.ok(result.emptyList.idleMs>=2000);
    for(const key of ['saveUndoRedo','explicitSend','lockUnlock','actualClose'])assert.equal(result[key],true,key);
    assert.deepEqual(result.versionedRecovery,[2,3].map(codec=>({codec,explicitCopy:true,exactCopy:true,sourceUnchanged:true,recordsUnchanged:true})));
    assert.equal(result.emptyList.snapshots.length,5);assert.ok(result.emptyList.snapshots.every((s:any)=>s.sameIntent&&s.model&&s.expectedModel));
    assert.equal(result.emptyList.exactHistory.before,result.emptyList.exactHistory.undo);assert.equal(result.emptyList.exactHistory.after,result.emptyList.exactHistory.redo);
    assert.equal(result.emptyList.findAndDate.collapseExpand,true);assert.equal(result.emptyList.findAndDate.sourceUnchanged,true);
    assert.equal(result.legacyFixtureSha256,legacySha256);assert.equal(await hash(legacyPath),legacySha256);
    for(const [name,sha]of Object.entries(sourceHashes))assert.equal(await hash(fileURLToPath(new URL('../'+name,import.meta.url))),sha,'Sources unchanged during native qualification');
    assert.equal(await hash(binary),executableSha);
  }finally{
    await display?.close();
    await writeFile(join(h.root,'empty-list-qualification.json'),JSON.stringify({target,version,executableSha,sourceHashes,legacySha256,result,limitations:'Owned Linux private-display VS Code only. Explicit recovery choice uses the existing controlled native API choice fixture; no automatic migration, user-desktop input, OS IME or other-platform claim. Broader lifecycle/performance qualification remains separate.'},null,2));
    await h.dispose({retainFiles:true});
  }
});
