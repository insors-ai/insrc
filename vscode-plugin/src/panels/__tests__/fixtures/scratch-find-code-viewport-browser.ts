import {ScratchEditorPane} from './scratch-pane-fixture.js';
import {editorViewCtx} from '@milkdown/kit/core';
import {foldEffect} from '@codemirror/language';
import {EditorView as CMView} from '@codemirror/view';
import {scratchBrowserDigest} from './scratch-browser-digest.js';
const delay=(ms=30)=>new Promise(r=>setTimeout(r,ms));
const wait=async(p:()=>boolean,label:string)=>{const end=performance.now()+6000;while(!p()){if(performance.now()>end)throw Error(label);await delay();}};
void(async()=>{
 let scans = 0; const NativeWorker = Worker;
 globalThis.Worker = class extends NativeWorker { override postMessage(message:any, transfer:Transferable[] = []) { if(message?.channel === 'scratch-find-v1' && message.kind === 'scan') scans++; super.postMessage(message,transfer); } };
 const out:any={};const root=document.createElement('main');document.body.append(root);const frames:any[]=[];
 const pane:any=new ScratchEditorPane(root,{paneSessionId:'critical_review',post:(m:any)=>frames.push(m)});
 try{
  const source='```text\n'+Array.from({length:5000},(_,i)=>`release line ${i}`).join('\n')+'\n```\n';
  await pane.receive({type:'document-state',paneSessionId:'critical_review',version:1,digest:await scratchBrowserDigest(source),markdown:source,locked:true});
  const view=pane.crepe.editor.action((ctx:any)=>ctx.get(editorViewCtx));let code=0;view.state.doc.descendants((node:any,at:number)=>{if(node.type.spec.code){code=at;return false;}});
  root.querySelector<HTMLInputElement>('.scratch-find-bar input')!.focus();const input=root.querySelector<HTMLInputElement>('.scratch-find-bar input')!;input.value='release';input.dispatchEvent(new Event('input'));
  await wait(()=>pane.find.current&&pane.find.state.phase==='ready','Find ready');await delay(200);
  pane.find.stopReveal();pane.findView.stopReveal();const initialScans=scans;
  const cm=CMView.findFromDOM((view.nodeDOM(code) as HTMLElement).querySelector('.cm-editor')!)!;
  const target=cm.state.doc.line(4000).from;
  cm.dispatch({effects:CMView.scrollIntoView(target,{y:'center'})});await delay(300);
  const request=pane.find.current?.result.requestId;pane.find.viewportChanged();await wait(()=>pane.find.current?.result.requestId>request,'viewport response');await delay(100);
  const probe=()=>{
   const clip=root.querySelector('.scratch-content')!.getBoundingClientRect(),top=Math.max(clip.top,root.querySelector('.scratch-find-bar')!.getBoundingClientRect().bottom),bottom=Math.min(clip.bottom,innerHeight);
   const lines=[...cm.contentDOM.querySelectorAll('.cm-line')].filter(line=>{const rect=line.getBoundingClientRect();return rect.top>=top&&rect.bottom<=bottom&&line.textContent?.includes('release');});
   return {total:pane.find.current?.result.total,viewport:pane.findView.viewport(),visible:cm.visibleRanges,
    visibleMatches:lines.map(line=>line.textContent),highlighted:lines.filter(line=>line.querySelector('.scratch-find-match')?.textContent==='release').map(line=>line.textContent),
    phase:pane.find.state.phase,sourceUnchanged:pane.crepe.getMarkdown()===source};
  };out.deep=probe();
  cm.dispatch({effects:[foldEffect.of({from:cm.state.doc.line(10).to,to:cm.state.doc.line(4000).from}),CMView.scrollIntoView(0,{y:'start'})]});window.scrollTo(0,0);await delay(300);
  const before=pane.find.current?.result.requestId;pane.find.viewportChanged();await wait(()=>pane.find.current?.result.requestId>before,'fold viewport response');await delay(100);out.folded=probe();
  const unrequested=frames.filter(m=>['draft','validate-draft','save','undo','redo','send-selection','lock'].includes(m.type));out.noWrite=unrequested.length===0;out.scans={initial:initialScans,afterViewportAndFold:scans};
 }finally{await pane.dispose();root.remove();}
 const pre=document.createElement('pre');pre.id='scratch-result';pre.textContent=JSON.stringify(out);document.body.append(pre);
})().catch(error=>{const pre=document.createElement('pre');pre.id='scratch-error';pre.textContent=String(error?.stack??error);document.body.append(pre);});
