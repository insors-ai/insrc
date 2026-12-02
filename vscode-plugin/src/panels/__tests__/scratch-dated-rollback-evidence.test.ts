import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { createHash } from 'node:crypto';
const root=new URL('../../../../',import.meta.url);
const folder='docs/epics/linked-scratchpads-vs-code-E202611162846f076/S004/qualification/t9/';
const json=async(path:string)=>JSON.parse(await readFile(new URL(path,root),'utf8'));
const hash=async(path:string)=>createHash('sha256').update(await readFile(new URL(path,root))).digest('hex');
test('dated rollback evidence binds actual native fallback and fresh restore to current package source and complete recovery preservation',async()=>{
 const freeze=await json(folder+'T9-FREEZE.json'),native=await json(folder+'native-fallback.json'),rollback=await json(folder+'rollback.json'),packaged=await json(folder+'package.json');
 for(const [path,expected] of Object.entries(freeze.product))assert.equal(await hash(path),expected,path);
 assert.equal(await hash(folder+'inputs/package-manifest.json'),freeze.product['vscode-plugin/package.json']);
 assert.equal(packaged.archiveSha256,freeze.archive.sha256);
 assert.deepEqual(packaged.assetHashes,freeze.runtime);assert.equal(packaged.hostWorkerSha256,freeze.shippedHostWorker);
 assert.equal(native.legacyAssetSha256,rollback.legacyAssetSha256);assert.equal(native.legacyAssetSha256,freeze.legacyNativeAsset.sha256);
 assert.equal(native.currentAssetSha256,freeze.runtime['scratch-editor/editor.js']);
 assert.deepEqual(native.results.map((r:any)=>r.role),['old-fallback','restored']);
 for(const r of native.results){assert.equal(r.passed,true);assert.equal(r.vscode,'1.148.0');assert.equal(r.exitCode,0);assert.equal(r.timedOut,false);assert.equal(r.disposal?.state,'confirmed');assert.equal(r.evidenceError,undefined);for(const key of ['sameSource','completeDraft','exactRecoveryBytes'])assert.equal(r[key],true,key);assert.equal(r.runtimeAssets['scratch-validation-host-worker.js'],freeze.rawNativeHostWorker.sha256);for(const [asset,expected]of Object.entries(freeze.runtime)){if(r.role==='old-fallback'&&asset==='scratch-editor/editor.js')continue;assert.equal(r.runtimeAssets[asset],expected,asset);}}
 assert.equal(native.results[0].actualTextFallback,true);assert.equal(native.results[1].currentRichRestore,true);
 assert.equal(native.results[0].runtimeAssets['scratch-editor/editor.js'],native.legacyAssetSha256);
 assert.equal(native.results[1].runtimeAssets['scratch-editor/editor.js'],native.currentAssetSha256);
 for(const [path,expected]of Object.entries(freeze.nativeFallbackTestTool))assert.equal(await hash(path),expected,path);
});
