import { ScratchEditorPane } from './scratch-pane-fixture.js';
import { editorViewCtx } from '@milkdown/kit/core';
import { undoDepth, redoDepth } from '@milkdown/kit/prose/history';
import { scratchBrowserDigest } from './scratch-browser-digest.js';
const wait=async(check:()=>boolean,label:string)=>{const end=performance.now()+20000;while(!check()){if(performance.now()>end)throw Error(label);await new Promise(r=>setTimeout(r,20));}};
const ensure=(value:unknown,label:string)=>{if(!value)throw Error(label);};
const root=document.createElement('main');root.id='date-ux';root.style.width='min(900px,100%)';document.body.append(root);
const source='# Compact scratchpad title with enough text to wrap in narrow panes\n\n## 2026-12-04\n\n### 2026-12-04T14:50:59.999+05:30\n\nBody paragraph.\n\n- Outer list\n  - Nested list\n    - Deep list\n\n> Quoted body.\n\n```text\n    const note = 1;\n        const deeper = 2;\n```\n';
const frames:any[]=[],copies:any[]=[],clicks:boolean[]=[],inputs:boolean[]=[],events:any[]=[];
root.addEventListener('scroll',event=>events.push({kind:'scroll',target:(event.target as Element).className,at:performance.now()}),true);
const pane=new ScratchEditorPane(root,{paneSessionId:'date_ux',post:m=>frames.push(m)});
document.addEventListener('copy',event=>{
 if(!root.contains(event.target as Node)||!event.clipboardData)return;
 const data=event.clipboardData,set=data.setData;
 // Observe writes during the trusted event; ClipboardData becomes protected
 // after dispatch. The original native write executes without altered bytes.
 data.setData=(format,value)=>{set.call(data,format,value);copies.push({trusted:event.isTrusted,text:data.getData('text/plain'),types:[...data.types]});};
},true);
root.addEventListener('click',event=>{if((event.target as Element).closest('.scratch-selection-send'))clicks.push(event.isTrusted);},true);
root.addEventListener('beforeinput',event=>inputs.push(event.isTrusted),true);
void(async()=>{try{
 await pane.receive({type:'document-state',paneSessionId:'date_ux',version:1,digest:await scratchBrowserDigest(source),markdown:source,locked:false});
 await wait(()=>root.querySelectorAll('.scratch-date-label').length===2,'UX labels');
 const view=pane['crepe']!.editor.action(ctx=>ctx.get(editorViewCtx)),doc=view.state.doc,history=[undoDepth(view.state),redoDepth(view.state)];
 const label=root.querySelector('.ProseMirror h3 .scratch-date-label')!;
 const protectedRange=document.createRange();protectedRange.selectNodeContents(label);window.getSelection()!.removeAllRanges();window.getSelection()!.addRange(protectedRange);
 let bodyAt=-1;doc.descendants((node,at)=>{if(node.type.name==='paragraph'&&node.textContent==='Body paragraph.')bodyAt=at+1;});ensure(bodyAt>0,'guard body target');
 view.dispatch(view.state.tr.insertText('WRONG CARET',bodyAt));ensure(view.state.doc===doc,'command cannot edit stale body caret while date is selected');
 const count=frames.length;await pane['pickAsset']('pick-link').then(()=>{throw Error('date picker admitted');},()=>{});ensure(frames.length===count,'date picker sends no stale selection request');
 window.getSelection()!.removeAllRanges();
 const foreign=document.createElement('span');foreign.className='scratch-date-label';foreign.textContent='Other pane';document.body.append(foreign);const foreignRange=document.createRange();foreignRange.selectNodeContents(foreign);window.getSelection()!.addRange(foreignRange);ensure(!pane['dateSelectionActive'](),'foreign pane selection has no command ownership');window.getSelection()!.removeAllRanges();foreign.remove();
 Object.assign(globalThis,{dateUXDebug:()=>({events,copies,frames:frames.map(m=>m.type),selected:pane['selected']?.text,table:pane['dateLabels']?.generation,suppressed:pane['findSuppressSend'],selection:window.getSelection()?.toString(),anchor:window.getSelection()?.anchorNode?.parentElement?.outerHTML,send:pane['send'].outerHTML,phase:pane['state']?.phase}),dateUXReady:true,dateUXDone:false,dateUXCopies:copies,dateUXFrames:frames,dateUXClicks:clicks,dateUXInputs:inputs,dateUXAck:()=>{const sent=frames.filter(m=>m.type==='send-selection').at(-1);return pane.receive({type:'selection-result',paneSessionId:'date_ux',requestId:sent.requestId,sent:true,message:'Sent'});}});
 Object.assign(globalThis,{dateUXSelectionNotifications:(enabled:boolean)=>{
  if(enabled)document.addEventListener('selectionchange',pane['selectionChanged']);
  else document.removeEventListener('selectionchange',pane['selectionChanged']);
 }});
 await wait(()=>!!(globalThis as any).dateUXDone,'trusted UX actions');
 ensure(copies.length===3&&copies.every(c=>c.trusted&&c.text==='December'&&c.types.length===1&&c.types[0]==='text/plain'),'trusted keyboard copy under three themes '+JSON.stringify(copies));
 ensure(clicks.length===3&&clicks.every(Boolean),'trusted explicit Send clicks');
 ensure(frames.filter(m=>m.type==='send-selection').length===3&&frames.filter(m=>m.type==='send-selection').every(m=>m.selectedText==='December'),'exact visible explicit Send in every theme');
 ensure(view.state.doc===doc&&JSON.stringify(history)===JSON.stringify([undoDepth(view.state),redoDepth(view.state)]),'trusted selection/copy/Send leave document history unchanged');
 ensure(!frames.some(m=>['draft','validate-draft','save','undo','redo'].includes(m.type)),'no presentation source actions');
 const pre=document.createElement('pre');pre.id='scratch-result';pre.textContent=JSON.stringify({trusted:true,copies,clicks,history,source:true,commandGuard:true,themes:(globalThis as any).dateUXThemes,handles:(globalThis as any).dateUXHandles});document.body.append(pre);
}finally{await pane.dispose();}})().catch(error=>{const pre=document.createElement('pre');pre.id='scratch-error';pre.textContent=String(error?.stack??error);document.body.append(pre);});
