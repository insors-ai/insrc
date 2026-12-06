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
    if(kind==='failedRecoveryFallback'){
     root.id='recovery-ux';
     const notice=pane['recoveryNotice'].textContent,footer=pane['messages'];
     pane['actionError']('Secondary diagnostic. '.repeat(100));
     if(pane['recoveryNotice'].hidden||pane['recoveryNotice'].textContent!==notice)throw Error('Recovery explanation survives status replacement');
     const geometry=[];
     for(const width of [280,320,900])for(const zoom of [1,2]){
      root.style.width=Math.min(width,innerWidth/zoom)+'px';root.style.height=innerHeight/zoom+'px';root.style.zoom=String(zoom);footer.scrollTop=0;await frame();
      const rail=footer.getBoundingClientRect(),nav=pane['toolbar'].getBoundingClientRect(),search=pane['findBar'].element.getBoundingClientRect(),lock=pane['toggle'].getBoundingClientRect(),entry=pane['newEntry'].getBoundingClientRect();
      if(Math.abs(rail.height/zoom-48)>.1||Math.abs(lock.top-entry.top)>1||lock.bottom>nav.bottom||entry.bottom>nav.bottom||search.top>=lock.bottom)throw Error('Single-row normal toolbar and fixed48px recovery rail');
      if(pane['toolbar'].contains(pane['fallback'])||!footer.contains(pane['fallback'])||!footer.contains(pane['recoveryMarkdown'])||!footer.contains(pane['recoveryPlain']))throw Error('Recovery actions belong only to footer');
      for(const button of [pane['fallback'],pane['recoveryMarkdown'],pane['recoveryPlain']]){
       const r=button.getBoundingClientRect();if(r.left<rail.left||r.right>rail.right||r.top<rail.top||r.bottom>rail.bottom)throw Error('Recovery action stays inside footer');
      }
      geometry.push({width,zoom,rail:rail.height/zoom,toolbar:nav.height/zoom});
     }
     root.style.width='min(900px,100%)';root.style.height='100vh';root.style.zoom='1';footer.scrollTop=0;
     const click={trusted:false,busy:false};pane['recoveryMarkdown'].addEventListener('click',event=>{click.trusted=event.isTrusted;click.busy=pane['recoveryMarkdown'].disabled&&pane['recoveryPlain'].disabled&&pane['recoveryActions'].getAttribute('aria-busy')==='true';},{once:true});
     Object.assign(globalThis,{recoveryUxReady:true,recoveryUxDone:false});await until(()=>!!(globalThis as any).recoveryUxDone,'trusted recovery action');
     await until(()=>!pane['retainedDraft'].hidden,'actual configured Markdown copy');
     const copy=pane['retainedDraft'].value;pane['fail']('Repeated failure');
     if(pane['retainedDraft'].hidden||pane['retainedDraft'].value!==copy||pane['recoveryNotice'].hidden||pane['recoveryNotice'].textContent!==notice)throw Error('Repeated failure retains copy and explanation');
     results.recoveryUx={geometry,click,notice,copyPreserved:true,pending:pane['state']!.hasPending};
    }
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
 const cleanRoot=document.createElement('main');document.body.append(cleanRoot);
 const clean=new ScratchEditorPane(cleanRoot,{paneSessionId:'clean_failure',post:()=>{}});
 try{
  await clean.receive({type:'document-state',paneSessionId:'clean_failure',version:1,digest:await scratchBrowserDigest('<div>unsupported</div>\n'),markdown:'<div>unsupported</div>\n',locked:false});
  results.startupRecoveryUi={failed:clean['failed'],recoveryHidden:clean['recoveryMarkdown'].hidden&&clean['recoveryPlain'].hidden,noticeHidden:clean['recoveryNotice'].hidden,footerFallback:clean['messages'].contains(clean['fallback'])&&!clean['fallback'].hidden&&!clean['fallback'].disabled};
 }finally{await clean.dispose();cleanRoot.remove();}
 const ackRoot=document.createElement('main');document.body.append(ackRoot);let candidate:Extract<ScratchEditorToHost,{type:'draft'}>|undefined;
 const ackSource='# Late acknowledgement\n',ack=new ScratchEditorPane(ackRoot,{paneSessionId:'late_ack_ui',post:m=>{if(m.type==='draft'&&m.apply)candidate=m;}});
 try{
  await ack.receive({type:'document-state',paneSessionId:'late_ack_ui',version:1,digest:await scratchBrowserDigest(ackSource),markdown:ackSource,locked:false});
  ack['crepe']!.editor.action(ctx=>{const view=ctx.get(editorViewCtx);view.dispatch(view.state.tr.insertText(' pending',2));});
  await until(()=>!!candidate,'actual browser-validated candidate before failure');
  // A real lock request with its host reply held must offer recovery when its
  // native confirmation becomes unavailable, even before a terminal fail().
  void ack['changeLock']();ack['cancelLock']('Fixture native lock confirmation unavailable');
  if(ack['failed']||!ack['state']!.hasPending||ack['recoveryMarkdown'].hidden||ack['recoveryNotice'].hidden||!ack['fallback'].disabled)throw Error('Unconfirmed lock retains actionable pending recovery');
  results.unconfirmedLockRecoveryUi={pending:true,terminalFailure:false,recoveryAvailable:true};
  ack['fail']('Failure while native acknowledgement is outstanding');
  if(ack['recoveryMarkdown'].hidden)throw Error('Pending recovery is initially offered');
  const captured=candidate!;
  await ack.receive({type:'apply-ack',paneSessionId:'late_ack_ui',draftSeq:captured.draftSeq,editId:captured.editId,version:2,digest:await scratchBrowserDigest(captured.markdown),markdown:captured.markdown});
  results.lateAckRecoveryUi={pending:ack['state']!.hasPending,recoveryHidden:ack['recoveryMarkdown'].hidden&&ack['recoveryPlain'].hidden,noticeHidden:ack['recoveryNotice'].hidden,fallbackEnabled:!ack['fallback'].disabled};
 }finally{await ack.dispose();ackRoot.remove();}
 return results;
}
void run().then(r=>{const p=document.createElement('pre');p.id='scratch-result';p.textContent=JSON.stringify(r);document.body.append(p);}).catch(e=>{const p=document.createElement('pre');p.id='scratch-error';p.textContent=String(e)+'\n'+e?.stack;document.body.append(p);});
