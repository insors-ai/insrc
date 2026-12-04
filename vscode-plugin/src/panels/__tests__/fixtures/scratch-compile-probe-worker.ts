import { scratchCompileEngine } from '../../scratch-compile-engine.js';
import { createScratchBackgroundCodec, scratchIntentDigest } from '../../scratch-markdown-codec.js';
const endpoint=globalThis as unknown as {postMessage(value:unknown):void;onmessage:((event:MessageEvent)=>void)|null};
const counts={parse:0,serialize:0,equivalent:0,intent:0,digest:0};
const original=crypto.subtle.digest.bind(crypto.subtle);
crypto.subtle.digest=(...args:Parameters<typeof crypto.subtle.digest>)=>{counts.digest++;return original(...args);};
const engine=scratchCompileEngine(async()=>{const codec=await createScratchBackgroundCodec();return{schema:codec.schema,
 parse:source=>{counts.parse++;return codec.parse(source);},serialize:doc=>{counts.serialize++;return codec.serialize(doc);},equivalent:(a,b)=>{counts.equivalent++;return codec.equivalent(a,b);}};},value=>{
 endpoint.postMessage(value);const message=value as {type:string;requestId:number;throughSeq?:number};endpoint.postMessage({type:'compile-audit',after:message.type,requestId:message.requestId,throughSeq:message.throughSeq,counts:{...counts}});
},async(doc,schema)=>{counts.intent++;return scratchIntentDigest(doc,schema);});
endpoint.onmessage=event=>{void engine(event.data).catch(()=>{throw Error('Probe worker failed');});};
