/* A protocol peer model, not Windows filesystem/qualification evidence.
 * Native Windows persistence is tested by the separate t6 signed fixtures. */
import { canonicalJson } from '../../../design/corpus/canonical.js';
import { WslHostProfileStore, wslHostPendingDigest, wslHostIntentDigest } from '../../wsl-host-profiles.js';
import type { WslHostProfileCommandV1, WslHostProfilePendingV1 } from '../../wsl-host-profiles.js';
import type { WslBindingV1 } from '../../wsl-environment.js';
import type { WslEnrollmentIntentV1 } from '../../wsl-enrollment.js';

interface Operation {payload: WslHostProfilePendingV1;pendingDigest:string;committed:boolean}
interface Profile {generation:number;active:WslBindingV1|null;operations:Map<string,Operation>;intents:Map<string,{expectedGeneration:number;intent:WslEnrollmentIntentV1}>}
export function hostProfileModel(sid: string) {
 const profiles=new Map<string,Profile>(),events:string[]=[];
 const control={hook:undefined as ((point:string,command:WslHostProfileCommandV1)=>void)|undefined};
 const host=new WslHostProfileStore({profile:async(operation,wire)=>{
  if(operation!=='profile-v1')throw new Error('wrong owner operation');
  const c=JSON.parse(wire) as WslHostProfileCommandV1;
  events.push('before-'+c.operation);control.hook?.('before-'+c.operation,c);
  let p=profiles.get(c.profileId);
  if(c.operation==='initialize') {if(p)throw new Error('exists');p={generation:0,active:null,operations:new Map(),intents:new Map()};profiles.set(c.profileId,p);}
  if(!p)throw new Error('unavailable');
  const id=c.operation==='initialize'?null:c.operation==='prepare'||c.operation==='reserve-intent'?c.payload.intent.enrollmentId:c.payload.enrollmentId;
  let op=id===null?undefined:p.operations.get(id);
  const otherPending=()=>[...p!.intents.keys()].some(key=>key!==id&&!p!.operations.get(key)?.committed)||[...p!.operations].some(([key,value])=>key!==id&&!value.committed);
  if(c.operation==='reserve-intent') {
   const old=p.intents.get(id!);
   if(op) {if(canonicalJson({expectedGeneration:op.payload.expectedGeneration,intent:op.payload.intent})!==canonicalJson(c.payload)||p.generation!==(op.committed?c.payload.expectedGeneration+1:c.payload.expectedGeneration))throw new Error('intent conflict');}
   else if(old) {if(canonicalJson(old)!==canonicalJson(c.payload)||p.generation!==c.payload.expectedGeneration)throw new Error('intent conflict');}
   else {if(otherPending()||p.generation!==c.payload.expectedGeneration)throw new Error('intent conflict');p.intents.set(id!,c.payload);}
  }
  if(c.operation==='prepare') {
   if(op) {if(canonicalJson(op.payload)!==canonicalJson(c.payload))throw new Error('intent conflict');}
   else {const old=p.intents.get(id!);if(old&&canonicalJson(old)!==canonicalJson({expectedGeneration:c.payload.expectedGeneration,intent:c.payload.intent}))throw new Error('intent conflict');if(p.generation!==c.payload.expectedGeneration||otherPending())throw new Error('generation conflict');op={payload:c.payload,pendingDigest:wslHostPendingDigest(c.payload),committed:false};p.operations.set(id!,op);}
  }
  if(c.operation==='commit') {
   if(!op||op.pendingDigest!==c.payload.pendingDigest||op.payload.expectedGeneration!==c.payload.expectedGeneration)throw new Error('pending conflict');
   if(op.committed) {if(p.generation!==c.payload.expectedGeneration+1)throw new Error('obsolete commit');}
   else {if(p.generation!==c.payload.expectedGeneration)throw new Error('generation conflict');op.committed=true;p.generation=c.payload.expectedGeneration+1;p.active=op.payload.binding;}
  }
  events.push('after-'+c.operation);control.hook?.('after-'+c.operation,c);
  return canonicalJson({version:1,domain:'wsl-host-profile-v1',profileId:c.profileId,generation:p.generation,active:p.active,enrollmentId:id,operation:op??(id!==null&&p.intents.has(id)?{...p.intents.get(id)!,intentDigest:wslHostIntentDigest(p.intents.get(id)!)}:null),recoveryRequired:false});
 }},sid);
 return {host,profiles,events,control};
}
