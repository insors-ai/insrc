/* Copyright (c) Procix Software India. Licensed under the MIT License. */
import { canonicalJson } from '../design/corpus/canonical.js';
import { decodeWslV1 } from './wsl-codec.js';
import { wslHostPendingDigest, isWslHostPendingOperation } from './wsl-host-profiles.js';
import type { WslHostProfileStore, WslHostProfileDataV1, WslHostProfilePendingV1 } from './wsl-host-profiles.js';
import type { WslBindingV1 } from './wsl-environment.js';
import type { WslEnrollmentIntentV1, WslLinuxAnchorStore, WslLinuxEnrollmentInspection } from './wsl-enrollment.js';

export type WslEnrollmentStage = 'host-inspect' | 'host-initialize' | 'host-intent' | 'linux-lookup' | 'linux-reserve' | 'host-prepare'
 | 'linux-readback' | 'host-readback' | 'linux-commit' | 'host-commit' | 'linux-final' | 'host-final';
export class WslEnrollmentTransactionError extends Error {
 constructor(readonly enrollmentId: string, readonly stage: WslEnrollmentStage, readonly possiblyWritten: boolean,cause: unknown) {
  super(`WSL enrollment ${enrollmentId} requires reconciliation at ${stage}`,{cause});this.name='WslEnrollmentTransactionError';
 }
}
export interface WslEnrollmentCoordinatorDependencies {
 readonly host: WslHostProfileStore;
 readonly linux: WslLinuxAnchorStore;
 /** Fixed installer owner composes real sc2 admission and fresh independent
  * observations. No returned JSON/boolean can replace this trusted callback. */
 readonly authorize: (intent: WslEnrollmentIntentV1,signal: AbortSignal) => Promise<void>;
 readonly fault?: ((point: `before-${WslEnrollmentStage}` | `after-${WslEnrollmentStage}`) => void) | undefined;
}
const same = (a: unknown,b: unknown) => canonicalJson(a)===canonicalJson(b);
const requireState = (ok: unknown): void => {if(!ok)throw new Error('Enrollment context/generation requires recovery');};
/** Explicit composition returns exactly the sc1 callable signature. No ambient
 * singleton, daemon, app payload, release selector or S3/S5 owner is required. */
export function createWslEnroller(dependencies: WslEnrollmentCoordinatorDependencies): (intent: WslEnrollmentIntentV1,signal: AbortSignal) => Promise<WslBindingV1> {
 const {host,linux}=dependencies,authorize=dependencies.authorize.bind(dependencies),fault=dependencies.fault;
 return async function enrollWslSelection(input: WslEnrollmentIntentV1,signal: AbortSignal): Promise<WslBindingV1> {
  const intent=decodeWslV1('WslEnrollmentIntentV1',canonicalJson(input)),selection=intent.selection,expectedGeneration=selection.generation-1;
  let current: WslEnrollmentStage='host-inspect',possiblyWritten=false;
  const check=async()=>{signal.throwIfAborted();await authorize(intent,signal);signal.throwIfAborted();};
  const step=async<T>(stage: WslEnrollmentStage,effect: boolean,action:()=>Promise<T>):Promise<T>=>{
   current=stage;await check();fault?.(`before-${stage}`);signal.throwIfAborted();
   if(effect)possiblyWritten=true;
   const result=await action();fault?.(`after-${stage}`);await check();return result;
  };
  const inspect=()=>host.execute({version:1,operation:'inspect',profileId:selection.profileId,payload:{enrollmentId:intent.enrollmentId}});
  try {
   let initial: WslHostProfileDataV1;
   const inspected=await step('host-inspect',false,async()=>{
    try {return {data:await inspect()};}catch(error){return {error};}
   });
   if('data' in inspected&&inspected.data)initial=inspected.data;
   else {
    // This is an explicit create-only operation, not a claim that the failed
    // read meant absence. Existing/denied/partial state must still refuse in
    // the native owner. Require a positive read-back after successful creation.
    signal.throwIfAborted();
    await step('host-initialize',true,()=>host.execute({version:1,operation:'initialize',profileId:selection.profileId,payload:{}}));
    initial=await step('host-inspect',false,inspect);
   }
   const initialPending=isWslHostPendingOperation(initial.operation)?initial.operation:undefined;
   requireState(!initial.recoveryRequired && (initial.generation===expectedGeneration || (initial.generation===selection.generation&&initialPending?.committed)));
   if(initial.operation)requireState(same(initialPending?initialPending.payload.intent:('intent' in initial.operation?initial.operation.intent:null),intent));
   await step('host-intent',true,()=>host.execute({version:1,operation:'reserve-intent',profileId:selection.profileId,payload:{expectedGeneration,intent}}));
   let prior: WslLinuxEnrollmentInspection|undefined;
   const lookedUp=await step('linux-lookup',false,async()=>{
    try {return {data:await linux.lookup(intent,signal)};}catch(error){return {error};}
   });
   if('data' in lookedUp&&lookedUp.data)prior=lookedUp.data;
   else {
    signal.throwIfAborted();
    // A host-side pending/committed operation cannot be reconstructed by
    // allocating a fresh Linux installation after an unavailable lookup.
    if(initialPending)throw lookedUp.error;
   }
   if(initialPending)requireState(prior&&prior.phase!=='not-recorded');
   let target: string|null;
   if(prior&&prior.phase!=='not-recorded')target=prior.record.targetInstallationId;
   else {
    const active=initial.active;
    const matches=active&&Object.entries(selection).every(([key,value])=>key==='generation'||active[key as keyof WslBindingV1]===value);
    target=matches?active.installationId:null;
   }
   const reserved=await step('linux-reserve',true,()=>linux.reserve(intent,target,signal));
   requireState(reserved.phase==='reserved'&&same(reserved.intent,intent));
   const binding=decodeWslV1('WslBindingV1',canonicalJson({...selection,installationId:reserved.installationId,stateRoot:reserved.stateRoot}));
   const pending: WslHostProfilePendingV1={expectedGeneration,intent,binding},pendingDigest=wslHostPendingDigest(pending);
   requireState(reserved.hostPendingDigest===pendingDigest);
   if(initialPending)requireState(same(initialPending.payload,pending)&&initialPending.pendingDigest===pendingDigest);
   await step('host-prepare',true,()=>host.execute({version:1,operation:'prepare',profileId:selection.profileId,payload:pending}));
   const linuxRead=await step('linux-readback',false,()=>linux.inspect(intent,target,signal));
   requireState(linuxRead.phase==='reserved'&&same(linuxRead.record,reserved));
   const hostRead=await step('host-readback',false,inspect);
   const readPending=isWslHostPendingOperation(hostRead.operation)?hostRead.operation:undefined;
   requireState(!hostRead.recoveryRequired&&readPending&&same(readPending.payload,pending)&&readPending.pendingDigest===pendingDigest);
   requireState(hostRead.generation===(readPending!.committed?selection.generation:expectedGeneration));
   const linuxCommitted=await step('linux-commit',true,()=>linux.commitProfile(intent,pending,signal));
   requireState(linuxCommitted.hostPendingDigest===pendingDigest&&same(linuxCommitted.binding,binding));
   await step('host-commit',true,()=>host.execute({version:1,operation:'commit',profileId:selection.profileId,payload:{expectedGeneration,enrollmentId:intent.enrollmentId,pendingDigest}}));
   const finalLinux=await step('linux-final',false,()=>linux.inspectProfileCommit(intent,signal));
   requireState(finalLinux.currentGeneration===selection.generation&&same(finalLinux.commit,linuxCommitted));
   const finalHost=await step('host-final',false,inspect);
   const finalPending=isWslHostPendingOperation(finalHost.operation)?finalHost.operation:undefined;
   requireState(!finalHost.recoveryRequired&&finalHost.generation===selection.generation&&same(finalHost.active,binding)
    &&finalPending?.committed&&finalPending.pendingDigest===pendingDigest&&same(finalPending.payload,pending));
   return binding;
  } catch(error) {throw new WslEnrollmentTransactionError(intent.enrollmentId,current,possiblyWritten,error);}
 };
}
