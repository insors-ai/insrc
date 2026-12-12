/* Copyright (c) Procix Software India. Licensed under the MIT License. */
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { canonicalJson } from '../out/design/corpus/canonical.js';
import { connectWslQualificationSupervisor } from './wsl-native-supervisor-client.mjs';

const EVIDENCE_LIMIT=16*1024*1024;
const sha256=bytes=>createHash('sha256').update(bytes).digest('hex');

/** The frozen suite entry owns the grant and bound controller. The supervisor
 * owns projection, execution, original filesystem handles and evidence export. */
export function createWslProtectedOwner({verifyHarness,verifyAuthority,verifySettlement,verifiedProjection}){
 const supervisor=connectWslQualificationSupervisor();
 let active;
 return {
  protectedExecution:true,
  verifyHarness,
  async open(root,plan,admitted){
   assert.equal(active,undefined);
   assert.equal(admitted.role,'qualification');
   assert.equal(admitted.context.kind,'enrolled');
   const projection=verifiedProjection();
   assert.ok(projection,'no admission-bound projection');
   const opened=await supervisor.request('open',{
    root,plan,context:admitted.context,projection,
   },240000);
   assert.equal(opened?.root,root);
   assert.match(opened?.viewDigest??'',/^[a-f0-9]{64}$/);
   active={root,plan,admitted,viewDigest:opened.viewDigest,state:'running'};
   return active;
  },
  async recheck(scope){
   assert.equal(scope,active);assert.equal(scope.state,'running');
   await verifyAuthority(scope.admitted);
   await verifyHarness(scope.plan);
   const result=await supervisor.request('recheck',{root:scope.root,viewDigest:scope.viewDigest});
   assert.equal(result?.viewDigest,scope.viewDigest);
  },
  async run(definition,scope){
   assert.equal(scope,active);assert.equal(scope.state,'running');
   const result=await supervisor.request('case',{root:scope.root,id:definition.id},50000);
   assert.equal(result?.id,definition.id);
   assert.equal(result.operation,definition.operation);
   assert.equal(result.actorsClosed,true);
   assert.equal(result.kernelNoChildren,true);
   assert.ok(Array.isArray(result.images)&&result.images.length>0);
   return result;
  },
  async close(scope){
   assert.equal(scope,active);assert.equal(scope.state,'running');
   const result=await supervisor.request('close-actors',{root:scope.root});
   assert.equal(result?.actorsClosed,true);
   assert.equal(result.kernelNoChildren,true);
   scope.state='actors-closed';
   assert.equal(typeof result.sealedCorrespondenceGzipBase64,'string');
   return {actorsClosed:true,fixtureClosed:true,viewDigest:scope.viewDigest,
    sealedCorrespondenceGzipBase64:result.sealedCorrespondenceGzipBase64};
  },
  async settle(scope,evidence){
   assert.equal(scope,active);assert.equal(scope.state,'actors-closed');
   await verifyAuthority(scope.admitted);
   const bytes=canonicalJson(evidence,EVIDENCE_LIMIT);
   const digest=sha256(bytes);
   scope.state='settling';
   const receipt=await supervisor.request('settle',{root:scope.root,digest,evidence:bytes},150000,verifySettlement);
   assert.equal(receipt?.preDisposalEvidenceSha256,digest);
   assert.equal(receipt.terminalExportVerified,true);
   assert.equal(receipt.deletionConfirmed,true);
   assert.match(receipt.terminalEvidenceSha256??'',/^[a-f0-9]{64}$/);
   assert.equal(receipt.actorsClosed,true);
   scope.state='settled';
   return receipt;
  },
  async abort(){
   supervisor.close();
  },
 };
}
