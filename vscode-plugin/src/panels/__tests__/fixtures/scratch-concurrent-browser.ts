import {editorViewCtx} from '@milkdown/kit/core';
import {ScratchEditorPane} from './scratch-pane-fixture.js';
import type {ScratchEditorToHost} from '../../scratch-editor-protocol.js';
const send=(value:unknown)=>parent.postMessage(value,'*');
const NativeWorker=Worker;
let executor:Worker|undefined;
globalThis.Worker=class extends NativeWorker{constructor(url:string|URL,options?:WorkerOptions){super(url,options);this.addEventListener('message',e=>{if(e.data?.type==='configured-held')send({qa:'configured-held'});});}override postMessage(message:any,transfer:Transferable[]=[]){if(message?.type==='validate')executor=this;super.postMessage(message,transfer);}};
const root=document.createElement('main');document.body.append(root);
const sent:ScratchEditorToHost[]=[];let changedAt=0;
const pane=new ScratchEditorPane(root,{paneSessionId:'overlap',post:message=>{sent.push(message);send({message,elapsed:performance.now()-changedAt});}});
const violations:string[]=[];document.addEventListener('securitypolicyviolation',e=>violations.push(e.violatedDirective));
window.addEventListener('message',event=>{void(async()=>{
  const value=event.data;
  if(value.qa==='edit'){
    changedAt=performance.now();pane['crepe']!.editor.action(ctx=>{const view=ctx.get(editorViewCtx);view.dispatch(view.state.tr.insertText('changed ',2));});
    if(value.save)root.dispatchEvent(new KeyboardEvent('keydown',{key:'s',ctrlKey:true,bubbles:true,cancelable:true}));
    send({qa:'edited'});requestAnimationFrame(()=>send({qa:'rendered',seq:pane['state']!.draftSeq,elapsed:performance.now()-changedAt,text:root.querySelector('.ProseMirror')?.textContent}));
  }else if(value.qa==='release')executor!.postMessage({type:'test-release'});
  else if(value.qa==='inspect')send({qa:'inspection',pending:pane['state']!.hasPending,version:pane['state']!.snapshot.version,markdown:pane['state']!.markdown,violations,sent});
  else if(value.host){await pane.receive(value.host);if(value.host.type==='document-state')send({qa:'initialized'});if(value.host.type==='apply-ack')send({qa:'acknowledged'});}
})().catch(error=>send({qa:'error',error:String(error)}));});
send({qa:'loaded'});
