/** Real pane; the Node fixture delivers every host message through the actual
 * controller and durable recovery store. No synthetic journal/proof receipts. */
import { ScratchEditorPane } from '../../scratch-editor-webview.js';
import { editorViewCtx,serializerCtx,parserCtx } from '@milkdown/kit/core';
import { ScratchCompileClient } from '../../scratch-compile-client.js';
const root=document.createElement('main');root.id='production-pane';document.body.append(root);
const outbound:{message:unknown;at:number}[]=[],events:any[]=[],audits:any[]=[];
const heldBegun:(()=>void)[]=[];
const counts={serialize:0,parse:0,hash:0,proof:0};let instrumented=false;
const NativeWorker=Worker;
globalThis.Worker=class extends NativeWorker{override postMessage(message:any,transfer:Transferable[]=[]){if(message?.type==='validate'){counts.proof++;events.push({type:'proof-start',at:performance.now()});}super.postMessage(message,transfer);}};
const hash=crypto.subtle.digest.bind(crypto.subtle);crypto.subtle.digest=(...args:Parameters<typeof crypto.subtle.digest>)=>{if(instrumented)counts.hash++;return hash(...args);};
const pane=new ScratchEditorPane(root,{paneSessionId:'production_idle',post:message=>{const at=performance.now();outbound.push({message,at});if(message.type==='journal-frame')events.push({type:'input',at,sequence:message.toSeq});if(message.type==='editor-initialized'){(globalThis as any).productionReady=message.success;if(!message.success)throw Error(message.message);}}});
const probe=JSON.parse(document.getElementById('scratch-compile-probe')!.textContent!) as string;
pane['trustedCompiler']=()=>{
 const url=URL.createObjectURL(new Blob([probe],{type:'text/javascript'})),worker=new Worker(url);
 return new ScratchCompileClient({post:value=>{if((value as any).type==='compile')events.push({type:'compile-start',at:performance.now(),sequence:(value as any).checkpoint.draftSeq});worker.postMessage(value);},listen:(message,error)=>{const receive=(event:MessageEvent)=>{if(event.data?.type==='compile-audit')audits.push(event.data);else if(event.data?.type==='begun'&&(globalThis as any).productionHoldBegun&&(globalThis as any).productionReady)heldBegun.push(()=>message(event.data));else message(event.data);};const failed=()=>error();worker.addEventListener('message',receive);worker.addEventListener('error',failed);return()=>{worker.removeEventListener('message',receive);worker.removeEventListener('error',failed);};},terminate:()=>{worker.terminate();URL.revokeObjectURL(url);}});
};
Object.assign(globalThis,{productionOutbound:outbound,productionEvents:events,productionAudits:audits,productionCounts:counts,
 productionReceive:(message:unknown)=>{void pane.receive(message);},
 productionHeldBegun:heldBegun,productionReleaseBegun:()=>{(globalThis as any).productionHoldBegun=false;for(const release of heldBegun.splice(0))release();},
 productionInstrument:()=>{const editor=pane['crepe']!.editor;editor.action(ctx=>{const serialize=ctx.get(serializerCtx),parse=ctx.get(parserCtx);ctx.set(serializerCtx,doc=>{counts.serialize++;return serialize(doc);});ctx.set(parserCtx,source=>{counts.parse++;return parse(source);});});instrumented=true;},
 productionState:()=>({pending:pane['state']?.hasPending,sequence:pane['state']?.draftSeq,durable:pane['state']?.durableThroughSeq,phase:pane['state']?.phase,failed:pane['failed'],status:pane['status'].textContent,epochChanging:pane['epochChanging'],mapped:pane['dated'].mappingReady,doc:pane['crepe']?.editor.action(ctx=>ctx.get(editorViewCtx).state.doc.textContent)}),
 productionFinish:async()=>{await pane.dispose();const pre=document.createElement('pre');pre.id='scratch-result';pre.textContent=JSON.stringify({counts,events,audits});document.body.append(pre);},
});
