import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile, writeFile, readdir } from 'node:fs/promises';
import { join } from 'node:path';
import { createHash } from 'node:crypto';
import { nativeScratchRun } from './fixtures/scratch-native-runner.js';
import { startNativeScratchDisplay } from './fixtures/scratch-list-native-services.js';
test('dated old-client refusal uses actual native text fallback and current restore without losing source or recovery', {skip:process.env['INSRC_NATIVE_DATED_ROLLBACK_TESTS']!=='1',timeout:360000},async()=>{
 const h=await nativeScratchRun('./scratch-dated-rollback-host.ts',{timeoutMs:140000});
 let display:Awaited<ReturnType<typeof startNativeScratchDisplay>>|undefined;
 const results:any[]=[];const editor=join(h.root,'extension/out/scratch-editor/editor.js');
 const current=await readFile(editor),legacy=await readFile(join(process.env['INSRC_SCRATCH_ROLLBACK_ASSETS']!,'legacy.js'));
 const hash=(b:Uint8Array)=>createHash('sha256').update(b).digest('hex');
 try{
  display=await startNativeScratchDisplay(h.root);
  const env={DISPLAY:display.display,INSRC_NATIVE_PRIVATE_DISPLAY:'1',INSRC_NATIVE_OWNED_CODE:'1',INSRC_NATIVE_NO_AI:'1'};
  await writeFile(editor,legacy);results.push(await h.launch('old-fallback',env));assert.equal(results[0].passed,true,JSON.stringify(results[0]));
  await writeFile(editor,current);results.push(await h.launch('restored',env));assert.equal(results[1].passed,true,JSON.stringify(results[1]));
  const retained=JSON.parse(await readFile(join(h.root,'rollback-state.json'),'utf8'));
  const disk=Object.fromEntries(await Promise.all((await readdir(join(h.root,'recovery'))).map(async name=>[name,(await readFile(join(h.root,'recovery',name))).toString('base64')])));for(const [name,bytes]of Object.entries(retained.recoveryBytes))assert.equal(disk[name],bytes,'Recovery survives both host disposals: '+name);
  for(const name of Object.keys(disk).filter(name=>!Object.hasOwn(retained.recoveryBytes,name))){const base=JSON.parse(Buffer.from(disk[name]!,'base64').toString('utf8'));assert.equal(base.schemaVersion,2);assert.equal(base.type,'journal-open');assert.equal(base.startSeq,0);assert.equal(base.markdown,retained.source);}
  for(const r of results){assert.equal(r.exitCode,0);assert.equal(r.timedOut,false);assert.equal(r.disposal?.state,'confirmed');assert.equal(r.evidenceError,undefined);}
 }finally{
  await display?.close();
  const target=process.env['INSRC_DATED_ROLLBACK_NATIVE_EVIDENCE'];if(target)await writeFile(target,JSON.stringify({retainedRoot:h.root,legacyAssetSha256:hash(legacy),currentAssetSha256:hash(current),results},null,2));
  await h.dispose({retainFiles:true});
 }
});
