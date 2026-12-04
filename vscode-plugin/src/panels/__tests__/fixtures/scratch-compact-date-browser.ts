import { ScratchEditorPane } from '../../scratch-editor-webview.js';
import { editorViewCtx } from '@milkdown/kit/core';
import { undoDepth, redoDepth } from '@milkdown/kit/prose/history';
import { scratchBrowserDigest } from './scratch-browser-digest.js';
const wait = async (check: () => boolean, label: string) => { const end = performance.now() + 10000; while (!check()) { if (performance.now() > end) throw Error(label); await new Promise(r => setTimeout(r,20)); } };
const ensure = (value: unknown, message: string) => { if (!value) throw Error(message); };
const source = '# A long scratchpad title that should wrap naturally in a narrow editor pane\n\n## 2026-12-04\n\n### 2026-12-04T14:50:59.999+05:30\n\nBody paragraph.\n\n- Outer\n  - Nested\n\n#### Lower heading\n\n## 2026-12-03\n\n### 2026-12-03T01:02:03.004-14:00\n\nOlder body.\n';
void (async () => {
 const panes: ScratchEditorPane[] = [], geometry: unknown[] = [];
 try {
  for (const locked of [true,false]) {
   const root=document.createElement('main');document.body.append(root);root.style.width='900px';const frames:any[]=[];
   const id=locked?'compact_locked':'compact_editable',pane=new ScratchEditorPane(root,{paneSessionId:id,post:m=>frames.push(m)});panes.push(pane);
   await pane.receive({type:'document-state',paneSessionId:id,version:1,digest:await scratchBrowserDigest(source),markdown:source,locked});
   await wait(()=>root.querySelectorAll('.scratch-date-label').length===4,'production labels');
   const view=pane['crepe']!.editor.action(ctx=>ctx.get(editorViewCtx)),doc=view.state.doc,markdown=pane['crepe']!.getMarkdown(),history=[undoDepth(view.state),redoDepth(view.state)];
   const labels=[...root.querySelectorAll<HTMLElement>('.scratch-date-label')];
   ensure(labels[0]!.innerText==='04, December 2026'&&labels[1]!.innerText==='04, December 2026 14:50','exact production date display');
   ensure(labels.every(l=>l.contentEditable==='false'&&l.childNodes.length===1&&getComputedStyle(l).userSelect==='text'),'selectable immutable single label');
   ensure([...root.querySelectorAll('.scratch-date-source')].every(l=>getComputedStyle(l).display==='none'&&l.getAttribute('aria-hidden')==='true'),'canonical source not displayed or announced twice');
   const range=document.createRange();range.setStart(labels[1]!.firstChild!,4);range.setEnd(labels[1]!.firstChild!,12);window.getSelection()!.removeAllRanges();window.getSelection()!.addRange(range);pane['selectionChanged']();
   const data=new DataTransfer(),copy=new ClipboardEvent('copy',{bubbles:true,cancelable:true,clipboardData:data});labels[1]!.dispatchEvent(copy);ensure(copy.defaultPrevented&&data.getData('text/plain')==='December','integrated visible copy');
   pane['send'].click();await wait(()=>frames.some(m=>m.type==='send-selection'),'integrated explicit Send');ensure(frames.find(m=>m.type==='send-selection').selectedText==='December','integrated Send payload');
   await pane.receive({type:'selection-result',paneSessionId:id,requestId:frames.find(m=>m.type==='send-selection').requestId,sent:true,message:'Sent'});window.getSelection()!.removeAllRanges();
   const query=pane['findBar'].query;query.focus();query.value='December';query.dispatchEvent(new InputEvent('input',{bubbles:true}));await wait(()=>pane['find'].state.phase==='ready','integrated Find');ensure(pane['find'].current?.result.total===4,'Find shares production labels');
   for(const width of [280,320,900])for(const zoom of [1,2]){
    root.style.width=width+'px';root.style.zoom=String(zoom);await new Promise(r=>setTimeout(r,30));
    const styles=[...view.dom.querySelectorAll('h1,h2,h3,h4')].map(h=>({tag:h.tagName,size:getComputedStyle(h).fontSize,line:getComputedStyle(h).lineHeight,weight:getComputedStyle(h).fontWeight}));
    ensure(styles.every(h=>h.size===(h.tag==='H1'?'20px':h.tag==='H2'?'16px':'14px')&&h.weight==='600'&&Math.abs(parseFloat(h.line)/parseFloat(h.size)-1.4)<.01),'compact heading metrics');
    const css=getComputedStyle(view.dom),title=view.dom.querySelector('h1')!,gap=(title.getBoundingClientRect().top-view.dom.getBoundingClientRect().top)/zoom;
    ensure(css.paddingTop==='12px'&&css.paddingLeft==='16px'&&css.paddingRight==='16px'&&css.paddingBottom==='60px'&&getComputedStyle(title).marginTop==='0px'&&Math.abs(gap-12)<1,'compact insets '+JSON.stringify({width,zoom,children:[...view.dom.children].slice(0,3).map(n=>n.outerHTML.slice(0,240)),padding:css.padding,margin:getComputedStyle(title).marginTop,gap}));
    ensure(view.dom.scrollWidth<=view.dom.clientWidth+1,'no document horizontal overflow');geometry.push({locked,width,zoom,styles,gap,padding:css.padding});
   }
   root.style.width='900px';root.style.zoom='1';query.dispatchEvent(new KeyboardEvent('keydown',{bubbles:true,key:'Escape'}));
   ensure(view.state.doc===doc&&pane['crepe']!.getMarkdown()===markdown&&JSON.stringify(history)===JSON.stringify([undoDepth(view.state),redoDepth(view.state)]),'presentation preserves source and history');
   const replace=async(text:string,version:number)=>pane.receive({type:'document-state',paneSessionId:id,version,digest:await scratchBrowserDigest(text),markdown:text,locked});
   const invalid=source.replace('## 2026-12-03','## 2026-12-05');await replace(invalid,2);await wait(()=>pane['dated'].state.shape?.kind==='invalid','invalid shape');
   ensure(!pane['dateLabels']&&!root.querySelector('.scratch-date-label')&&!root.querySelector('.scratch-date-source'),'invalid projection clears all friendly display');
   ensure(view.dom.innerText.includes('2026-12-04T14:50:59.999+05:30')&&root.querySelector('.scratch-day-status')!.textContent!.includes('repair'),'literal fallback with repair diagnostic');
   await replace(source,3);await wait(()=>root.querySelectorAll('.scratch-date-label').length===4,'recovery');
   pane['dated']['timing'].now=()=>{throw Error('fault injection');};await replace(source+'\nFailure body\n',4);await wait(()=>!!pane['dated'].state.error,'projection failure');
   ensure(!pane['dateLabels']&&!root.querySelector('.scratch-date-label')&&!root.querySelector('.scratch-date-source'),'failed projection clears labels');delete pane['dated']['timing'].now;
   await replace(source,5);await wait(()=>root.querySelectorAll('.scratch-date-label').length===4,'failure recovery');
   ensure(!frames.some(m=>['draft','validate-draft','save','undo','redo'].includes(m.type)),'presentation emits no source actions');
  }
  const pre=document.createElement('pre');pre.id='scratch-result';pre.textContent=JSON.stringify({editor:true,layout:true,geometry});document.body.append(pre);
 } finally {for(const pane of panes)await pane.dispose();}
})().catch(error=>{const pre=document.createElement('pre');pre.id='scratch-error';pre.textContent=String(error?.stack??error);document.body.append(pre);});
