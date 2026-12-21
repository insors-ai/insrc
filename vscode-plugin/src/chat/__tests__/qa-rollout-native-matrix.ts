/** Each provider owns one serial outer case and two reaped native inner cases. */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { randomUUID } from 'node:crypto';
import { registerNativeQaMatrix } from './qa-native-provider-matrix.js';
import { runNativeQualificationFile, nativeBudgets } from './qa-native-qualification-harness.js';
import { rolloutPayloadRoot } from './qa-rollout-native-input.js';
export function registerRolloutNativeMatrix(provider: 'claude'|'codex'|'vibe', fileUrl: string) {
  process.env['INSRC_QA_ROLLOUT_NATIVE']='1';
  const label=provider==='claude'?'Claude':provider==='codex'?'Codex':'Vibe',oldTask=provider==='claude'?'T21':provider==='codex'?'T22':'T23';
  const evidence='docs/standalone/activate-qualified-structured-q-vs-code-E2026122004c4bdff/S001/evidence/T17/'+provider;
  process.env['INSRC_QA_'+oldTask+'_EVIDENCE_DIR']=evidence;
  if(process.env['INSRC_QA_CUTOVER_NAMESPACE']==='1'){registerNativeQaMatrix(provider,fileUrl);return;}
  const live=process.env['INSRC_LIVE_TESTS']==='1'&&process.env['INSRC_QA_NATIVE_QUALIFY']==='1';
  test('Serial '+label+' migrated outcomes and interrupted continuation qualify selected production tuple',{skip:!live},()=>{
    rolloutPayloadRoot();const cases=[];
    for(const title of [label+' native Q&A outcomes and recovery resume the exact originating session',label+' native interrupted recovery preserves ordering process proof and independent permissions']){
      const run=runNativeQualificationFile(fileURLToPath(fileUrl),title);
      const record={title,status:run.result.status,closure:run.closure,ownerReport:run.ownerReport,budgets:run.budgets};cases.push(record);
      mkdirSync(evidence,{recursive:true,mode:0o700});writeFileSync(join(evidence,'outer-'+randomUUID()+'.json'),JSON.stringify({provider,nativeOnly:true,nativeBudgets,cases},null,2)+'\n',{mode:0o600});
      assert.equal(run.result.status,0,run.result.stdout+run.result.stderr);assert.equal(run.closure?.rootExitCode,0);assert.equal(run.closure?.waitpidECHILD,true);
      assert.match(run.result.stdout,/^# tests 1$/m);assert.match(run.result.stdout,/^# pass 1$/m);assert.match(run.result.stdout,/^# skipped 0$/m);assert.match(run.result.stdout,/^# cancelled 0$/m);
    }
  });
}
