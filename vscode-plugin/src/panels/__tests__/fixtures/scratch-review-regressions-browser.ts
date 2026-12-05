import { scratchBrowserDigest } from './scratch-browser-digest.js';
import { ScratchEditorPane } from './scratch-pane-fixture.js';
import { EditorView as CodeMirrorView } from '@codemirror/view';
import { editorViewCtx } from '@milkdown/kit/core';
import { linkTooltipAPI } from '@milkdown/kit/component/link-tooltip';
import type { ScratchEditorToHost } from '../../scratch-editor-protocol.js';
const frame=()=>new Promise<void>(resolve=>requestAnimationFrame(()=>resolve()));
async function bounds(){
  const results=[];
  for(const [kind,value,pending] of [['ascii','x'.repeat(1048577),false],['unicode','😀'.repeat(262145),true],['encoded','\u0000'.repeat(400000),false],['code','x'.repeat(1048577),false]] as const){
    const root=document.createElement('main');document.body.append(root);const sent:ScratchEditorToHost[]=[];
    const id='review_bounds_'+kind;
    const pane=new ScratchEditorPane(root,{paneSessionId:id,post:message=>sent.push(message)});
    try {
      const source=kind==='code'?'```text\nBefore\n```\n':'# Before\n';
      await pane.receive({type:'document-state',paneSessionId:id,version:1,digest:await scratchBrowserDigest(source),markdown:source,locked:false});
      const crepe=pane['crepe']!,view=crepe.editor.action(ctx=>ctx.get(editorViewCtx));
      if(pending)view.dispatch(view.state.tr.insertText(' retained',2));
      const before=crepe.getMarkdown(),sequence=pane['state']!.draftSeq,drafts=sent.filter(m=>m.type==='draft').length;
      let innerBefore:string|undefined,innerAfter:string|undefined;
      if(kind==='code'){
        root.scrollIntoView();for(let i=0;i<50&&!root.querySelector('.cm-editor');i++)await frame();
        const cm=CodeMirrorView.findFromDOM(root.querySelector<HTMLElement>('.cm-editor')!)!;cm.focus();innerBefore=cm.state.doc.toString();
        cm.dispatch({changes:{from:0,to:cm.state.doc.length,insert:value}});await Promise.resolve();await frame();innerAfter=cm.state.doc.toString();
      }else{view.dispatch(view.state.tr.insertText(value,2));await Promise.resolve();}
      results.push({kind,pending,before,after:crepe.getMarkdown(),sequence,afterSequence:pane['state']!.draftSeq,drafts,afterDrafts:sent.filter(m=>m.type==='draft').length,failed:pane['failed'],status:root.querySelector('.scratch-status')!.textContent,innerBefore,innerAfter});
    }finally{await pane.dispose();root.remove();}
  }
  return results;
}
async function run(){
  const rejected=await bounds();
  const root=document.createElement('main');document.body.append(root);
  const messages:ScratchEditorToHost[]=[];
  const pane=new ScratchEditorPane(root,{paneSessionId:'review_link',post:message=>messages.push(message)});
  try {
    const source='[Before](https://old.test)\n';
    await pane.receive({type:'document-state',paneSessionId:'review_link',version:1,digest:await scratchBrowserDigest(source),markdown:source,locked:false});
    const crepe=pane['crepe']!;
    const open=async()=>{crepe.editor.action(ctx=>ctx.get(linkTooltipAPI.key).addLink(1,7));await frame();};
    const paste=()=>{
      const input=root.querySelector<HTMLInputElement>('.milkdown-link-edit input')!;
      const data=new DataTransfer();data.setData('text/plain','https://new.test');
      const event=new ClipboardEvent('paste',{clipboardData:data,bubbles:true,cancelable:true});
      const focused=document.activeElement===input,visible=input.getClientRects().length>0;
      input.dispatchEvent(event);
      // Synthetic events do not perform the browser's default insertion.
      if(!event.defaultPrevented){input.value='https://new.test';input.dispatchEvent(new Event('input',{bubbles:true}));}
      return {input,prevented:event.defaultPrevented,focused,visible};
    };
    await open();const cancelled=paste();await frame();
    const beforeCancel={prevented:cancelled.prevented,focused:cancelled.focused,visible:cancelled.visible,input:cancelled.input.value,markdown:crepe.getMarkdown(),drafts:messages.filter(m=>m.type==='draft').length};
    cancelled.input.dispatchEvent(new KeyboardEvent('keydown',{key:'Escape',bubbles:true,cancelable:true}));
    const afterCancel=crepe.getMarkdown();
    await open();const confirmed=paste();await frame();
    const beforeConfirm={input:confirmed.input.value,markdown:crepe.getMarkdown(),drafts:messages.filter(m=>m.type==='draft').length};
    confirmed.input.dispatchEvent(new KeyboardEvent('keydown',{key:'Enter',bubbles:true,cancelable:true}));
    return {rejected,source,beforeCancel,afterCancel,beforeConfirm,afterConfirm:crepe.getMarkdown(),drafts:messages.filter(m=>m.type==='draft'&&m.apply===false).length,reserved:pane['state']!.draftSeq,frames:pane['state']!.capturePendingJournal()?.frames.length,uncompiled:pane['state']!.compiledMarkdown===undefined};
  } finally {await pane.dispose();}
}
void run().then(result=>{const pre=document.createElement('pre');pre.id='scratch-result';pre.textContent=JSON.stringify(result);document.body.append(pre);}).catch(error=>{const pre=document.createElement('pre');pre.id='scratch-error';pre.textContent=String(error)+'\n'+error?.stack;document.body.append(pre);});
