import { createScratchCrepe } from '../../scratch-editor-webview.js';
import { editorViewCtx } from '@milkdown/kit/core';
import { $prose } from '@milkdown/kit/utils';
import { ScratchDatedProjection } from '../../scratch-dated-projection.js';
import { ScratchDatedView } from '../../scratch-dated-view.js';
import { ScratchDatedGuard } from '../../scratch-dated-guard.js';
import { ScratchDatedHiddenRanges } from '../../scratch-dated-hidden.js';
import { scratchDateLabelOwner } from '../../scratch-date-labels.js';
const wait=async(check:()=>boolean,label:string)=>{const end=performance.now()+30000;while(!check()){if(performance.now()>end)throw Error(label);await new Promise(r=>setTimeout(r,10));}};
const ensure=(value:unknown,label:string)=>{if(!value)throw Error(label);};
void(async()=>{
 const source='# Notes\n\n## 2026-12-04\n\n### 2026-12-04T14:50:59.999+05:30\n\nBody paragraph.\n\n```text\nconst codeValue = 1;\n```\n\n| Name | Value |\n| --- | --- |\n| row | cellValue |\n\n## 2026-12-03\n\n### 2026-12-03T14:50:00.001-00:00\n\nOlder paragraph.\n';
 const root=document.createElement('main');root.style.width='850px';document.body.append(root);
 const hidden=new ScratchDatedHiddenRanges();let mapped=0,scanned=0,rejected=0;
 const guard=new ScratchDatedGuard({canonical:()=>false,hidden:()=>hidden.ranges,rejected:()=>rejected++});
 const presentation=new ScratchDatedView({root,hidden,locked:()=>false,busy:()=>false,mappedBody:()=>true,changed:()=>{},announce:()=>{},clear:()=>{}});
 const projection=new ScratchDatedProjection(value=>{hidden.update(value);guard.projection(value);presentation.project(value);if(value.mapped)mapped++;else if(value.shape)scanned++;},{delayMs:0,mappedBody:()=>true});
 const crepe=createScratchCrepe({root,defaultValue:source});crepe.editor.use($prose(()=>projection.plugin)).use($prose(()=>guard.plugin)).use($prose(()=>presentation.plugin));
 try{
  await crepe.create();await wait(()=>root.querySelectorAll('.scratch-date-label').length===4&&projection.mappingReady,'initial mapped date presentation');
  const view=crepe.editor.action(ctx=>ctx.get(editorViewCtx)),labels=[...root.querySelectorAll<HTMLElement>('.scratch-date-label')],texts=labels.map(label=>label.textContent),buttons=[...root.querySelectorAll('.scratch-day-toggle')];
  const older=buttons.find(button=>(button as HTMLElement).dataset['day']==='2026-12-03') as HTMLButtonElement;older.click();await wait(()=>older.getAttribute('aria-expanded')==='false','older day collapsed');
  const startScans=scanned;let removed=0;const observer=new MutationObserver(records=>{for(const record of records)for(const node of record.removedNodes)if(node instanceof Element)removed+=Number(node.matches('.scratch-date-label'))+node.querySelectorAll('.scratch-date-label').length;});observer.observe(root,{childList:true,subtree:true});
  Object.assign(globalThis,{mappedTypingReady:true,mappedTypingDone:false});await wait(()=>(globalThis as any).mappedTypingDone,'trusted mapped body inputs');await new Promise(r=>requestAnimationFrame(r));
  const after=[...root.querySelectorAll<HTMLElement>('.scratch-date-label')];ensure(after.length===4&&after.every((label,index)=>label===labels[index]&&label.textContent===texts[index]),'friendly widget identities remain stable');ensure(removed===0,'no raw/friendly replacement during typing');ensure(scanned===startScans,'no full classification while typing');ensure(mapped>=22,'paragraph code and table transactions mapped');
  ensure(older===root.querySelector('[data-day="2026-12-03"]')&&older.getAttribute('aria-expanded')==='false','collapse preference and button identity survive');
  const current=presentation['labels']!,owner=scratchDateLabelOwner(current,labels[2]!.dataset['scratchDateOwner']!)!;ensure(owner&&view.state.doc.nodeAt(owner.nodePosition)?.textContent===owner.sourceText,'lazy source owner uses current positions');
  const entry=projection.state.shape!.kind==='dated'?projection.state.shape!.days[0]!.entries[0]!:undefined;ensure(entry,'entry owner');const before=view.state.doc;
  view.dispatch(view.state.tr.insertText('WRONG',entry!.from+1));ensure(view.state.doc===before&&rejected>0,'metadata edit still guarded');
  projection.compact();await wait(()=>!projection.state.mapped&&projection.state.mapping?.prefix===0&&presentation['labels']?.document===view.state.doc&&presentation['labels']!==current,'yielded idle compaction');await new Promise(r=>requestAnimationFrame(r));
  ensure([...root.querySelectorAll('.scratch-date-label')].every((label,index)=>label===labels[index]),'idle compaction reuses stable widgets');ensure(removed===0,'compaction never exposes raw headings');observer.disconnect();
  const markdown=crepe.getMarkdown();ensure(markdown.includes('14:50:59.999+05:30')&&markdown.includes('14:50:00.001-00:00'),'source timestamp precision unchanged');
  const pre=document.createElement('pre');pre.id='scratch-result';pre.textContent=JSON.stringify({mapped,removed,scans:scanned-startScans,widgets:true,collapse:true,owner:true,rejected,code:markdown.includes('codeTyped'),table:markdown.includes('tableTyped'),compacted:projection.state.mapping?.byteLength===0});document.body.append(pre);
 }finally{projection.dispose();presentation.dispose();await crepe.destroy();root.remove();}
})().catch(error=>{const pre=document.createElement('pre');pre.id='scratch-error';pre.textContent=String(error?.stack??error);document.body.append(pre);});
