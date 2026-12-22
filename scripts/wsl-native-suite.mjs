/* Copyright (c) Procix Software India. Licensed under the MIT License. */
import { randomUUID } from 'node:crypto';
import { createHash } from 'node:crypto';
import { join } from 'node:path';
import { WslAdmissionVerifier } from '../out/shared/wsl-runtime-admission.js';
import { planWslNativeCases } from './wsl-native-case-plan.mjs';
import { canonicalJson } from '../out/design/corpus/canonical.js';

/** Stable material only. Per-case paths, run IDs, clocks, logs, grants and
 * closure records remain external evidence, never their own execution subject. */
export function wslNativeExecutionSubject(record,{archiveDigest,admissionPolicyDigest}){
 if(!/^[a-f0-9]{64}$/.test(archiveDigest)||!/^[a-f0-9]{64}$/.test(admissionPolicyDigest))throw new Error('native subject inputs');
 const hash=value=>createHash('sha256').update(canonicalJson(value,1048576)).digest('hex');
 const trees={...record.inventory.trees,compiler:hash({configuration:record.inventory.trees.compiler,headers:record.headerInventorySha256,policy:record.buildPolicy})};
 // sc2's closed schema has no separate dependency field. Installed JavaScript
 // is executable build material too; never discard it with the extra key.
 trees.build=hash({output:trees.build,dependencies:trees.dependencies});
 delete trees.dependencies;
 const manifest={version:1,sourceCommit:record.sourceCommit,lockDigest:record.inventory.lockSha256,trees,archiveDigest,admissionPolicyDigest};
 return {version:1,sourceCommit:record.sourceCommit,linuxTarget:'linux-x64',nodeVersion:'22.22.1',lockDigest:record.inventory.lockSha256,
  archiveDigest,manifestDigest:hash(manifest),trees,admissionPolicyDigest};
}

/** Trusted in-process owner composition, never request-provided admission or
 * closure flags. The concrete native owner retains directory/process handles,
 * authenticates the harness bytes and enforces the grant's fixture namespace.
 * This module does not register a CLI, gateway or application entrypoint. */
export async function runWslNativeSuite({verifier,request,record,owner,onTiming}) {
 const measure=async(phase,operation,caseId)=>{
  if(!onTiming)return operation();
  const start=performance.now();
  let completed=false;
  try{
   const result=await operation();
   completed=true;
   return result;
  }finally{
   onTiming({phase,caseId,elapsedMs:Math.round(performance.now()-start),completed});
  }
 };
 if(!(verifier instanceof WslAdmissionVerifier) || request.role!=='qualification'
  || request.operation!=='control' || request.context?.kind!=='enrolled')throw new Error('qualification owner required');
 const plan=planWslNativeCases(record);
 const expected=wslNativeExecutionSubject(record,{archiveDigest:request.subject?.archiveDigest,admissionPolicyDigest:request.subject?.admissionPolicyDigest});
 if(canonicalJson(expected)!==canonicalJson(request.subject))throw new Error('candidate subject mismatch');
 await owner.verifyHarness(plan);
 const admitted=await measure('initial-verification',()=>verifier.verify(request));
 const runId=randomUUID();
 const root=owner.protectedExecution===true
  ?join(admitted.context.binding.stateRoot,'protected-native-'+runId,'run')
  :join(admitted.context.binding.stateRoot,'native-fixtures',runId);
 const results=[];let scope,closure,error;
 try{
  scope=await measure('protected-scope',()=>owner.open(root,plan,admitted));
  for(const definition of plan.cases){
   await measure('case-recheck',()=>owner.recheck(scope,plan,admitted),definition.id);
   try{
    const observed=await measure('native-case',()=>owner.run(definition,scope),definition.id);
    if(observed?.id!==definition.id || observed.operation!==definition.operation)throw new Error('case correlation');
    results.push({id:definition.id,result:'pass',observed});
   }catch(failure){results.push({id:definition.id,result:'fail',reason:String(failure.message??failure).slice(0,1024)});break;}
  }
 }catch(failure){error=String(failure.message??failure).slice(0,1024);}
 finally{if(scope)closure=await measure('actor-closure',()=>owner.close(scope));}
 if(!scope || !closure || closure.actorsClosed!==true || closure.fixtureClosed!==true)throw new Error('native fixture closure unavailable');
 await measure('final-verification',async()=>{
  await owner.verifyHarness(plan);
  await verifier.verify(request);
 });
 const passed=!error && results.length===plan.cases.length && results.every(r=>r.result==='pass');
 const evidence={version:1,domain:'wsl-s1-native-suite-result-v1',qualification:false,phase:passed?'passed':'unavailable',
  sourceCommit:plan.sourceCommit,plan,results,closure,...(error?{reason:error}:{})};
 if(!owner.settle)return evidence;
 const pending={...evidence,version:2,domain:'wsl-s1-native-suite-result-v2',
  phase:'pre-disposal',fixtureDisposition:'retained-for-export'};
 if(!passed)return {...pending,phase:'unavailable'};
 const settlement=await measure('settlement',()=>owner.settle(scope,pending));
 return {...pending,phase:'passed',fixtureDisposition:'verified-disposed',settlement};
}

// The full result is exported by the protected owner during settlement.
export function protectedWslReceipt(result){
 const settlement=result.settlement;
 if(result.phase!=='passed' || !settlement || settlement.deletionConfirmed!==true ||
    settlement.terminalExportVerified!==true || settlement.actorsClosed!==true ||
    result.results.length===0 || result.results.length!==result.plan.cases.length ||
    typeof settlement.preDisposalEvidenceSha256!=='string' ||
    !/^[a-f0-9]{64}$/.test(settlement.preDisposalEvidenceSha256) || settlement.preDisposalEvidenceSha256.length!==64 ||
    typeof settlement.terminalEvidenceSha256!=='string' ||
    !/^[a-f0-9]{64}$/.test(settlement.terminalEvidenceSha256) || settlement.terminalEvidenceSha256.length!==64){
  throw new Error('verified qualification settlement receipt unavailable');
 }
 return JSON.stringify({qualification:false,phase:'passed',caseCount:result.results.length,
  deletionConfirmed:true,preDisposalEvidenceSha256:settlement.preDisposalEvidenceSha256,
  terminalEvidenceSha256:settlement.terminalEvidenceSha256});
}
