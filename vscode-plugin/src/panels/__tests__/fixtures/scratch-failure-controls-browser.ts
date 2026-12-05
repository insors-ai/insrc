import { scratchBrowserDigest } from './scratch-browser-digest.js';
import { ScratchEditorPane } from './scratch-pane-fixture.js';
import { editorViewCtx } from '@milkdown/kit/core';
import { linkTooltipAPI } from '@milkdown/kit/component/link-tooltip';
import type { ScratchEditorToHost } from '../../scratch-editor-protocol.js';
const frame=()=>new Promise<void>(r=>requestAnimationFrame(()=>r()));
const delay=(n:number)=>new Promise<void>(r=>setTimeout(r,n));
async function until(check:()=>boolean,label:string){const end=performance.now()+20000;while(!check()){if(performance.now()>end)throw Error(label);await delay(10);}}
async function run(){
 const results:any={};
 for(const kind of ['inputUndo','inputSave','inputImagePaste','inputImageDrop','failedRecoveryFallback','failedDeliveryFallback']){
  const root=document.createElement('main');document.body.append(root);const sent:ScratchEditorToHost[]=[];let pane:ScratchEditorPane;
  const source=kind.startsWith('failed')?(kind==='failedDeliveryFallback'?'# Before\n\n'+'x'.repeat(1048500)+'\n':'# Before\n'):'[Before](https://old.test)\n';
  pane=new ScratchEditorPane(root,{paneSessionId:'round2_'+kind,post:m=>{
   sent.push(m);if(kind==='failedDeliveryFallback'&&m.type==='draft')throw new Error('fixture transport failed');
   if(m.type==='asset-request')queueMicrotask(()=>{void pane.receive({type:'asset-result',paneSessionId:m.paneSessionId,requestId:m.requestId,href:'assets/probe.png',displayUrl:''});});
  }});
  try{
   await pane.receive({type:'document-state',paneSessionId:'round2_'+kind,version:1,digest:await scratchBrowserDigest(source),markdown:source,locked:false});
   const crepe=pane['crepe']!;
   if(kind.startsWith('failed')){
    crepe.editor.action(ctx=>{const view=ctx.get(editorViewCtx);view.dispatch(view.state.tr.insertText(' LOCAL ONLY',2));});
    // Production host recovery-failure message, without a durable receipt.
    if(kind==='failedRecoveryFallback')await pane.receive({type:'conflict',paneSessionId:'round2_'+kind,draftSeq:1,message:'Recovery could not be persisted; draft was not applied.'});
    await until(()=>pane['failed'],'pending transport/recovery failure');
    pane['recoveryMarkdown'].click();await until(()=>!pane['retainedDraft'].hidden,'explicit complete pending recovery');
    const local=crepe.getMarkdown(),pending=pane['state']!.hasPending,fallback=root.querySelector<HTMLButtonElement>('[aria-label="Open this file in the text editor"]')!;
    fallback.click();
    const copy=root.querySelector<HTMLTextAreaElement>('.scratch-retained-draft');results[kind]={source:source.slice(0,100),local:local.slice(0,100),localLength:local.length,copyLength:copy?.value.length,fullCopyExact:copy?.value===local,pending,failed:pane['failed'],fallbackVisible:!fallback.hidden,fallbackEnabled:!fallback.disabled,copy:root.querySelector<HTMLTextAreaElement>('.scratch-retained-draft')?.value.slice(0,100),copyReadonly:root.querySelector<HTMLTextAreaElement>('.scratch-retained-draft')?.readOnly,openTextSent:sent.some(m=>m.type==='open-text'),receiptEvidence:'in-memory fixture only'};
    await pane.dispose();results[kind].localAfterDispose=root.textContent;continue;
   }
   crepe.editor.action(ctx=>ctx.get(linkTooltipAPI.key).addLink(1,7));await frame();
   const input=root.querySelector<HTMLInputElement>('.milkdown-link-edit input')!;input.value='https://draft.test';input.dispatchEvent(new Event('input',{bubbles:true}));
   const focused=document.activeElement===input,before=crepe.getMarkdown();
   if(kind==='inputUndo'||kind==='inputSave'){
    const event=new KeyboardEvent('keydown',{key:kind==='inputSave'?'s':'z',ctrlKey:true,bubbles:true,cancelable:true});input.dispatchEvent(event);await frame();
    results[kind]={focused,visible:input.getClientRects().length>0,prevented:event.defaultPrevented,before,after:crepe.getMarkdown(),input:input.value,nativeActions:sent.filter(m=>['undo','redo','save'].includes(m.type))};
   }else{
    const data=new DataTransfer();data.items.add(new File([new Uint8Array([137,80,78,71,13,10,26,10])],'pasted.png',{type:'image/png'}));
    const event=kind==='inputImageDrop'?new DragEvent('drop',{dataTransfer:data,bubbles:true,cancelable:true}):new ClipboardEvent('paste',{clipboardData:data,bubbles:true,cancelable:true});input.dispatchEvent(event);await delay(40);
    results[kind]={focused,prevented:event.defaultPrevented,before,after:crepe.getMarkdown(),input:input.value,uploads:sent.filter(m=>m.type==='asset-request'&&m.action==='upload-image').length,drafts:sent.filter(m=>m.type==='draft').length};
   }
  }finally{if(!pane['disposed'])await pane.dispose();root.remove();}
 }
 return results;
}
void run().then(r=>{const p=document.createElement('pre');p.id='scratch-result';p.textContent=JSON.stringify(r);document.body.append(p);}).catch(e=>{const p=document.createElement('pre');p.id='scratch-error';p.textContent=String(e)+'\n'+e?.stack;document.body.append(p);});
