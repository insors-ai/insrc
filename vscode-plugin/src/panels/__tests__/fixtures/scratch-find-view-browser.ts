import { scratchBrowserDigest } from './scratch-browser-digest.js';
import { ScratchEditorPane } from './scratch-pane-fixture.js';
import type { Crepe } from '@milkdown/crepe';
import { editorViewCtx } from '@milkdown/kit/core';
import { Plugin } from '@milkdown/kit/prose/state';
import { ScratchFindBar } from '../../scratch-find-bar.js';
import { ScratchFindView } from '../../scratch-find-view.js';
import { projectScratchFind, mapScratchFindRange, SCRATCH_FIND } from '../../scratch-find.js';
import { ScratchFindIndex } from '../../scratch-find-worker.js';
import type { ScratchFindPresentation } from '../../scratch-find-client.js';
import { ScratchFindSession, createScratchFindWorker } from '../../scratch-find-client.js';
import type { ScratchEditorToHost } from '../../scratch-editor-protocol.js';
const frame=()=>new Promise<void>(resolve=>requestAnimationFrame(()=>requestAnimationFrame(()=>resolve())));
const ensure=(condition:unknown,message:string):void=>{if(!condition)throw Error(message);};
void(async()=>{
  const root=document.createElement('main');document.body.append(root);
  const messages:ScratchEditorToHost[]=[];const pane=new ScratchEditorPane(root,{paneSessionId:'find_view',post:m=>messages.push(m)});
  let layer:ScratchFindView|undefined;
  let session:ScratchFindSession|undefined;
  try {
    const markdown='# release\n\nre**lea**se\n\n'+('release '.repeat(1200))+'\n\n'+Array.from({length:60},(_,i)=>`Paragraph ${i} for scroll and layout.`).join('\n\n')+'\n\n![hidden release](data:image/png;base64,iVBORw0KGgo= "prefix release suffix")\n';
    await pane.receive({type:'document-state',paneSessionId:'find_view',version:1,digest:await scratchBrowserDigest(markdown),locked:true,markdown});
    // Fixture-only access to our pane's Crepe instance; no vendor nodeview fields.
    const crepe=Reflect.get(pane,'crepe') as Crepe;ensure(crepe,'Actual pane must initialize');
    const view=crepe.editor.action(ctx=>ctx.get(editorViewCtx)),scrollport=pane['scrollport'];
    const input=document.createElement('input');root.prepend(input);input.focus();
    const originalDoc=view.state.doc,originalSelection=view.state.selection,originalMarkdown=crepe.getMarkdown();
    const selected=window.getSelection(),anchor=selected?.anchorNode,offset=selected?.anchorOffset;
    let active:ScratchFindPresentation|undefined,refreshes=0,reveals=0,failures=0,transactions=0,mutations=0;
    layer=new ScratchFindView({root,scrollport,current:p=>session?session.isCurrent(p):p===active,canReveal:p=>session?session.canReveal(p):p===active&&p.reveal,unavailable:()=>{failures++;active=undefined;session?.unavailable();},
      viewportChanged:()=>{refreshes++;session?.viewportChanged();},documentChanged:(map,owner)=>session?.documentChanged(map,owner),revealed:p=>{reveals++;session?.revealed(p);}});
    const probe=new Plugin({filterTransaction:tr=>{transactions++;if(tr.docChanged||tr.selectionSet||tr.steps.length)mutations++;return true;}});
    view.updateState(view.state.reconfigure({plugins:[...view.state.plugins,layer.plugin,probe]}));
    let requestId=0;
    const make=async(query:string,index:number,windowTo?:number):Promise<ScratchFindPresentation>=>{
      const projection=await projectScratchFind(view.state.doc,{current:()=>view.state.doc===originalDoc});
      const matcher=new ScratchFindIndex(projection.text,query);
      return {projection,reveal:true,result:{channel:SCRATCH_FIND.channel,kind:'result',session:'find_view',workerEpoch:1,docGeneration:1,queryGeneration:1,requestId:++requestId,...matcher.window(0,windowTo??projection.text.length,index)}};
    };
    active=await make('release',1);layer.show(active);await frame();
    const mapped=mapScratchFindRange(active.projection,active.result.current!)!;
    const proseRanges=mapped.filter(m=>m.kind==='text').map(m=>{const a=view.domAtPos(m.from),b=view.domAtPos(m.to),range=document.createRange();range.setStart(a.node,a.offset);range.setEnd(b.node,b.offset);return range;});
    const marked=proseRanges.map(r=>r.toString()).join(''),proseRects=proseRanges.flatMap(r=>[...r.getClientRects()]).filter(r=>r.width>0&&r.height>0&&r.bottom>=0&&r.top<=innerHeight),proseBoxes=[...root.querySelectorAll<HTMLElement>('.scratch-find-prose.scratch-find-current')];
    const prosePrecise=proseRects.length===proseBoxes.length&&proseRects.every((r,i)=>{const box=proseBoxes[i]!.getBoundingClientRect();return Math.abs(r.left-box.left)<1&&Math.abs(r.top-box.top)<1&&Math.abs(r.width-box.width)<1&&Math.abs(r.height-box.height)<1;});
    ensure(prosePrecise,'Current prose overlay exactly covers mapped public DOM ranges');
    const prose={total:active.result.total,window:active.result.ranges.length/2,currentText:marked,precise:prosePrecise,inlineParts:root.querySelectorAll('.scratch-find-current').length,mappedParts:mapped.length,decorations:layer.key.getState(view.state)!.find().length,
      sameDoc:view.state.doc===originalDoc,sameSelection:view.state.selection===originalSelection};
    active=await make('release',prose.total-1);layer.show(active);await frame();
    const caption=root.querySelector<HTMLElement>('.scratch-owned-image figcaption')!;ensure(caption,'Actual owned caption');
    const captionNode=caption.firstChild,captionText=caption.textContent;
    const range=document.createRange();range.setStart(captionNode!,7);range.setEnd(captionNode!,14);
    const precise=():boolean=>{
      const clip=scrollport.getBoundingClientRect();
      const rects=[...range.getClientRects()].map(r=>{const left=Math.max(r.left,clip.left),right=Math.min(r.right,clip.left+scrollport.clientWidth-1),top=Math.max(r.top,clip.top),bottom=Math.min(r.bottom,clip.top+scrollport.clientHeight-1);return {left,top,width:right-left,height:bottom-top};}).filter(r=>r.width>0&&r.height>0);
      const boxes=[...root.querySelectorAll<HTMLElement>('.scratch-find-caption.scratch-find-current')];
      return rects.length===boxes.length&&rects.every((rect,i)=>{const b=boxes[i]!.getBoundingClientRect();return Math.abs(rect.left-b.left)<1&&Math.abs(rect.top-b.top)<1&&Math.abs(rect.width-b.width)<1&&Math.abs(rect.height-b.height)<1;});
    };
    ensure(precise(),'Caption current rectangles must match exact release text');
    const captionEvidence={text:range.toString(),precise:precise(),outsideEditor:!view.dom.contains(root.querySelector('.scratch-find-overlay')),inert:getComputedStyle(root.querySelector('.scratch-find-overlay')!).pointerEvents==='none',scrolled:scrollport.scrollTop>0,focus:document.activeElement===input};
    const beforeRefresh=refreshes;for(let i=0;i<20;i++)window.dispatchEvent(new Event('resize'));await frame();
    const throttled=refreshes-beforeRefresh===1;
    scrollport.scrollBy(0,-12);await frame();const preciseAfterScroll=precise();
    root.style.width='340px';await frame();await frame();const preciseAfterResize=precise();
    const sameCaption=caption.firstChild===captionNode&&caption.textContent===captionText;
    active=undefined;layer.show(undefined);const cleared=!root.querySelector('.scratch-find-caption')&&layer.key.getState(view.state)!.find().length===0;
    active=await make('release',prose.total-1);layer.show(active);const old=active;
    active=undefined;layer.show(old);ensure(!root.querySelector('.scratch-find-caption'),'Stale generation must not paint');
    const unauthorized=messages.filter(m=>['draft','validate-draft','send-selection','save','undo','redo'].includes(m.type));
    const invariants={sameMarkdown:crepe.getMarkdown()===originalMarkdown,sameDoc:view.state.doc===originalDoc,sameSelection:view.state.selection===originalSelection,
      domSelection:window.getSelection()?.anchorNode===anchor&&window.getSelection()?.anchorOffset===offset,focus:document.activeElement===input,mutations,unauthorized:unauthorized.length,failures,transactions};
    const trusted:unknown=JSON.parse(document.head.querySelector('#scratch-find-source')!.textContent!);ensure(typeof trusted==='string','Fixed worker source');
    let scans=0,windows=0;
    const bar=new ScratchFindBar({query:q=>session!.setQuery(q),move:d=>session!.move(d),close:()=>session!.close(),retry:()=>session!.retry()});root.prepend(bar.element);
    session=new ScratchFindSession({session:'integrated_view',document:()=>view.state.doc,caret:()=>view.state.selection.from,viewport:()=>layer!.viewport(),
      createWorker:()=>{const port=createScratchFindWorker(trusted as string);return {...port,
        // Fixed fixture delay makes several real scroll frames overlap an
        // actual worker response; production has no injected delay.
        listen:(message,error)=>port.listen(value=>setTimeout(()=>message(value),60),error),
        post:request=>{if(request.kind==='scan')scans++;else windows++;port.post(request);}};},
      changed:(state,p)=>{active=p;bar.update(state);layer!.show(p,state.phase==='searching'&&state.previous!==undefined);}});
    const ready=async(after=0)=>{const until=performance.now()+4000;for(;;){const p=session!.current;if(p&&session!.isCurrent(p)&&p.result.requestId>after)return p;if(session!.state.phase==='unavailable'||performance.now()>until)throw Error('Integrated viewport: '+JSON.stringify(session!.state));await new Promise(resolve=>setTimeout(resolve,10));}};
    scrollport.scrollTo(0,0);session.open();session.setQuery('release');await ready();await frame();
    const first=await ready(),firstOffset=first.result.ranges[0]!,firstWindow=first.result.ranges.length/2;
    scrollport.scrollBy(0,150);await frame();scrollport.scrollBy(0,350);const shifted=await ready(first.result.requestId);await frame();
    const finalWindow=await ready(first.result.requestId);
    const integration={total:finalWindow.result.total,firstWindow,shifted:finalWindow.result.ranges[0]!>firstOffset,scans,windows,
      bounded:firstWindow<1000&&finalWindow.result.ranges.length/2<1000,focus:document.activeElement===input};
    // Source edits retain a mapped painted window, but no old authority.
    const painted=await ready(),beforePaint=layer.key.getState(view.state)!.find();
    ensure(beforePaint.length>0,'Need a real painted window before editing');
    const oldStart=beforePaint[0]!.from,beforeScans=scans;
    crepe.setReadonly(false);view.dispatch(view.state.tr.insertText('user edit ',1));
    const docRetained=layer.key.getState(view.state)!.find().length>0&&layer.key.getState(view.state)!.find()[0]!.from===oldStart+10;
    const countRetained=session.state.phase==='searching'&&session.state.previous?.total===1203&&!session.current&&!session.isCurrent(painted);
    const searchingVisible=root.classList.contains('scratch-find-searching')&&bar.status.textContent==='Searching… (previous: '+(painted.result.index+1)+' of 1203)'&&bar.element.getAttribute('aria-busy')==='true';
    const disabled=[...bar.element.querySelectorAll<HTMLButtonElement>('button')].filter(b=>b.title.includes('match')).every(b=>b.disabled);
    const pendingScans=scans;session.move(1);ensure(scans===pendingScans&&!session.current,'Searching navigation cannot act');
    view.dispatch(view.state.tr.insertText('again ',1));
    ensure(layer.key.getState(view.state)!.find().length>0&&bar.status.textContent!.includes('1203'),'Repeated typing retains passive paint/count');
    const renewed=await ready(painted.result.requestId);
    const renewedCurrent=renewed.result.total===1203&&!renewed.reveal&&!root.classList.contains('scratch-find-searching')&&[...bar.element.querySelectorAll<HTMLButtonElement>('button')].filter(b=>b.title.includes('match')).every(b=>!b.disabled)&&scans>beforeScans;
    session.setQuery('prefix');await ready();
    ensure(root.querySelector('.scratch-find-caption'),'Paint caption before source edit');
    view.dispatch(view.state.tr.insertText('caption shift ',1));
    const captionRetained=!!root.querySelector('.scratch-find-caption')&&root.classList.contains('scratch-find-searching');
    await ready();
    session.setQuery('unmatched');
    const queryCleared=!root.classList.contains('scratch-find-searching')&&layer.key.getState(view.state)!.find().length===0&&bar.status.textContent==='Searching…';
    session.close();
    const closeCleared=layer.key.getState(view.state)!.find().length===0&&!root.classList.contains('scratch-find-searching');
    layer.dispose();const disposed=!root.querySelector('.scratch-find-overlay');
    const pre=document.createElement('pre');pre.id='scratch-result';pre.textContent=JSON.stringify({prose,caption:captionEvidence,throttled,preciseAfterScroll,preciseAfterResize,sameCaption,cleared,docRetained,countRetained,searchingVisible,disabled,renewedCurrent,captionRetained,queryCleared,closeCleared,disposed,invariants,reveals,integration});document.body.append(pre);
  }finally{session?.dispose();layer?.dispose();await pane.dispose();root.remove();}
})().catch(error=>{const pre=document.createElement('pre');pre.id='scratch-error';pre.textContent=String(error?.stack??error);document.body.append(pre);});
