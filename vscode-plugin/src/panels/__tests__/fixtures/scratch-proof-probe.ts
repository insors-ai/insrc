/** Test-only observations of the actual document-owned client. No verdict is
 * created or changed. Optional delivery barriers retain only actual results. */
import {ScratchValidationClient} from '../../scratch-validation-client.js';
export function scratchProofProbe(now:()=>number=Date.now){
  const proto=ScratchValidationClient.prototype,run=proto.run,accept=proto.acceptCandidate,confirm=proto.confirmCandidate,discard=proto.discardCandidate,invalidate=proto.invalidateBase;
  const events:{phase:string;at:number;identity?:unknown;allowed?:boolean;requestId?:number}[]=[];
  const note=(phase:string,identity?:unknown,allowed?:boolean,requestId?:number)=>{if(events.length>=512)throw new Error('Proof probe overflow');events.push({phase,at:now(),...(identity?{identity}:{}),...(allowed===undefined?{}:{allowed}),...(requestId===undefined?{}:{requestId})});};
  let hold=false;const waiters:(()=>void)[]=[];
  proto.run=function(request){note('start',request.identity);const result=run.call(this,request);return result.then(async value=>{note('result',request.identity,value.allowed,value.ticket?.requestId);if(hold)await new Promise<void>(resolve=>waiters.push(resolve));return value;},error=>{note('failure',request.identity);throw error;});};
  proto.acceptCandidate=function(ticket){const result=accept.call(this,ticket);note('accept',ticket?.identity,result,ticket?.requestId);return result;};
  proto.confirmCandidate=function(ticket,canonical){const result=confirm.call(this,ticket,canonical);note('confirm',ticket?.identity,result,ticket?.requestId);return result;};
  proto.discardCandidate=function(...args){note('discard');return discard.apply(this,args);};proto.invalidateBase=function(){note('invalidate');return invalidate.call(this);};
  return{events,hold(){hold=true;},release(){hold=false;for(const release of waiters.splice(0))release();},dispose(){this.release();proto.run=run;proto.acceptCandidate=accept;proto.confirmCandidate=confirm;proto.discardCandidate=discard;proto.invalidateBase=invalidate;}};
}
