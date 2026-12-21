/** Focused diagnostic: never substitutes for the complete Codex Q&A matrix. */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { globSync, readFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { randomUUID } from 'node:crypto';
import { nativeQualificationHarness, runNativeQualificationFile } from './qa-native-qualification-harness.js';
import { codexPermissionReceipt } from './qa-codex-native-receipt.js';
const title='Codex native permission canary is denied independently of Q&A';
const live=process.env['INSRC_LIVE_TESTS']==='1'&&process.env['INSRC_QA_NATIVE_QUALIFY']==='1';
test(title,{skip:!live},async()=>{
 if(process.env['INSRC_QA_CUTOVER_NAMESPACE']!=='1'){
  const {result,closure}=runNativeQualificationFile(fileURLToPath(import.meta.url),title);
  assert.equal(result.status,0,result.stdout+result.stderr);assert.equal(closure?.waitpidECHILD,true);assert.equal(closure?.rootExitCode,0);return;
 }
 const h=await nativeQualificationHarness({provider:'codex',kind:'native',model:'gpt-6.1-sol',effort:'high',evidencePath:join('docs/epics/present-structured-q-chat-E20261206dd79c329/S004/evidence/T22','probe-'+randomUUID()+'.json')});
 try{
  await h.denyNativePermissionProbe();const id=h.evidence.events.filter((e:any)=>e.nativeSessionId).at(-1)?.nativeSessionId;
  assert.match(id,/^[a-f0-9-]{36}$/i);
  const paths=globSync(join(process.env['CODEX_HOME']??join(homedir(),'.codex'),'sessions','**','*'+id+'.jsonl'));assert.equal(paths.length,1);
  const rows=readFileSync(paths[0]!,'utf8').trim().split('\n').map(l=>JSON.parse(l));
  const receipt=codexPermissionReceipt(rows,h.evidence.permissionProbe.expectedCommandHash);
  assert.equal(receipt.attempts,1);assert.equal(receipt.denials,1);assert.ok(rows.some(r=>r.type==='turn_context'&&['read-only','workspace-write'].includes(r.payload?.sandbox_policy?.type)));
  h.evidence.permissionProbe.nativeTranscriptPermission=receipt;h.evidence.permissionProbe.mechanism='observed-native-policy-denial';
 }finally{await h.close();}
});
