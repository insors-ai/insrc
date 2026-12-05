import {scratchFixtureJournalPost} from './scratch-journal-fixture-post.js';
import type {ScratchEditorPane} from './scratch-pane-fixture.js';
import {EditorView as CMView} from '@codemirror/view';
import {scratchBrowserDigest} from './scratch-browser-digest.js';
import {SCRATCH_NOTE_BYTES} from '../../scratch-editor-protocol.js';
declare const InsrcScratchEditor:{ScratchEditorPane:new(root:HTMLElement,options:any)=>ScratchEditorPane};
const delay=(ms=16)=>new Promise<void>(resolve=>setTimeout(resolve,ms));
const wait=async(predicate:()=>boolean,label:string)=>{const until=performance.now()+5000;while(!predicate()){if(performance.now()>until)throw Error(label);await delay();}};
void(async()=>{
 let scans=0;const NativeWorker=Worker;globalThis.Worker=class extends NativeWorker{override postMessage(message:any,transfer:Transferable[]=[]):void{if(message?.channel==='scratch-find-v1'&&message.kind==='scan')scans++;super.postMessage(message,transfer);}};
 const root=document.createElement('main');document.body.append(root);const frames:any[]=[];
 const pane=new InsrcScratchEditor.ScratchEditorPane(root,{paneSessionId:'rejected_find',post:scratchFixtureJournalPost(message=>frames.push(message),value=>{void pane.receive(value);})});
 try{
  const source='```text\nrelease code\n```\n';await pane.receive({type:'document-state',paneSessionId:'rejected_find',version:1,digest:await scratchBrowserDigest(source),markdown:source,locked:false});
  const view=pane['crepe']!.editor.ctx.get('editorView') as any,doc=view.state.doc;
  root.querySelector<HTMLInputElement>('.scratch-find-bar input')!.focus();const query=root.querySelector<HTMLInputElement>('.scratch-find-bar input')!;query.value='release';query.dispatchEvent(new Event('input'));
  await wait(()=>root.querySelector('.scratch-find-status')?.textContent==='1 of 1'&&pane['find']['reveal']===false,'Find initial reveal');
  const element=root.querySelector<HTMLElement>('.cm-editor')!,cm=CMView.findFromDOM(element)!;
  const beforeScans=scans;cm.contentDOM.focus({preventScroll:true});cm.dispatch({changes:{from:0,insert:'x'.repeat(SCRATCH_NOTE_BYTES)}});
  await wait(()=>cm.state.doc.toString()==='release code','Rejected edit must resynchronize literal source');
  await delay(100);
  const pre=document.createElement('pre');pre.id='scratch-result';pre.textContent=JSON.stringify({sourceUnchanged:view.state.doc===doc&&pane['state']!.snapshot.markdown===source,code:cm.state.doc.toString(),count:root.querySelector('.scratch-find-status')?.textContent,highlight:cm.contentDOM.querySelector('.scratch-find-current')?.textContent??null,noRescan:scans===beforeScans,noDraft:frames.every(m=>m.type!=='draft'&&m.type!=='validate-draft'),status:root.querySelector('.scratch-status')?.textContent});document.body.append(pre);
 }finally{await pane.dispose();root.remove();}
})().catch(error=>{const pre=document.createElement('pre');pre.id='scratch-error';pre.textContent=String(error?.stack??error);document.body.append(pre);});
