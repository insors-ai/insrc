import { ScratchEditorPane } from '../../scratch-editor-webview.js';
import { scratchBrowserDigest } from './scratch-browser-digest.js';
import { editorViewCtx } from '@milkdown/kit/core';
import { EditorView as CMView } from '@codemirror/view';
import { foldEffect, foldedRanges } from '@codemirror/language';
import { DATED_SEAMS_SOURCE as fixtureSource } from './scratch-dated-seams-source.js';
import type { ScratchEditorToHost } from '../../scratch-editor-protocol.js';
// CM visibleRanges coalesces replacement gaps below 20 characters. Exercise a
// materially folded body without changing the match count or ownership.
const DATED_SEAMS_SOURCE = fixtureSource.replace('hidden release', 'hidden release inside the folded body');
const ensure = (value: unknown, message: string) => { if (!value) throw Error(message); };
const delay = (ms = 16) => new Promise<void>(resolve => setTimeout(resolve, ms));
async function wait(predicate: () => boolean, message: string) { const end = performance.now() + 6000; while (!predicate()) { if (performance.now() > end) throw Error(message); await delay(); } }
async function captionBoundary() {
 const root=document.createElement('main');document.body.append(root);
 const frames:ScratchEditorToHost[]=[],pane=new ScratchEditorPane(root,{paneSessionId:'caption_boundary',post:m=>frames.push(m)});
 const source='# Boundary\n\n## 2026-12-01\n\n### 2026-12-01T20:15:00.000+05:30\n\n![alt](assets/dated-probe.png "captionneedle")\n\n## 2026-11-30\n\n### 2026-11-30T18:30:00.000+05:30\n\nOlder body.\n';
 try{
  await pane.receive({type:'document-state',paneSessionId:'caption_boundary',version:1,digest:await scratchBrowserDigest(source),markdown:source,locked:true});
  await wait(()=>root.querySelectorAll('.scratch-day-toggle').length===2,'Boundary day controls');
  const view=pane['crepe']!.editor.action(ctx=>ctx.get(editorViewCtx)),doc=view.state.doc,selection=view.state.selection;
  const shape=pane['dated'].state.shape;if(shape?.kind!=='dated')throw Error('Boundary shape');
  let image=-1;doc.descendants((node,at)=>{if(node.type.name==='image-block')image=at;});
  ensure(doc.nodeAt(image)?.nodeSize===1&&image+1===shape.days[0]!.to,'Actual atom ends exactly at next day boundary');
  ensure(pane['datedView'].toggle('2026-12-01'),'Collapse caption boundary');
  const button=root.querySelector<HTMLButtonElement>('button[data-day="2026-12-01"]')!;
  await wait(()=>button.getAttribute('aria-expanded')==='false','Collapsed boundary');
  pane['findBar'].query.focus();const input=pane['findBar'].query;input.value='captionneedle';input.dispatchEvent(new Event('input',{bubbles:true}));
  const find=pane['find'];await wait(()=>!!find.current&&find.current.result.total===1&&!find.canReveal(find.current),'Boundary caption reveal completes');
  ensure(button.getAttribute('aria-expanded')==='true','Caption atom at day end expands its owning day');
  ensure(!!root.querySelector('.scratch-find-caption.scratch-find-current'),'Boundary caption overlay');
  ensure(view.state.doc===doc&&view.state.selection===selection&&pane['state']!.markdown===source,'Boundary reveal preserves source and selection');
  ensure(!frames.some(m=>['draft','validate-draft','save','send-selection'].includes(m.type)),'Boundary reveal has no source actions');
  return true;
 }finally{await pane.dispose();root.remove();}
}
async function flatFindStates() {
 const results: {kind:string;passed:boolean;error?:string}[]=[];
 for(const kind of ['invalid','projection-error','view-error','reveal-view-error']){
  const root=document.createElement('main');document.body.append(root);const frames:ScratchEditorToHost[]=[];
  const id='flat_'+kind.replaceAll('-','_'),pane=new ScratchEditorPane(root,{paneSessionId:id,post:m=>frames.push(m)});
  let source='# Flat\n\n## 2026-12-01\n\n### 2026-12-01T20:15:00.000+05:30\n\nneedlebody.\n';
  if(kind==='reveal-view-error')source=source.replace('needlebody.',Array.from({length:80},(_,i)=>`Visible padding ${i}.`).join('\n\n')+'\n\n## 2026-11-30\n\n### 2026-11-30T18:30:00.000+05:30\n\nneedlebody.');
  if(kind==='invalid')source+='\n## 2026-12-01\n\n### 2026-12-01T18:30:00.000+05:30\n\nOther body.\n';
  try{
   await pane.receive({type:'document-state',paneSessionId:id,version:1,digest:await scratchBrowserDigest(source),markdown:source,locked:true});
   if(kind==='invalid')await wait(()=>pane['dated'].state.shape?.kind==='invalid','Current invalid structure');
   else{
    await wait(()=>root.querySelectorAll('.scratch-day-toggle').length===(kind==='reveal-view-error'?2:1),'Initial valid flat fault source');
    if(kind==='projection-error'){
     pane['dated']['timing'].now=()=>{throw Error('Fixed projection qualification fault');};source+='\nChanged body.\n';
     await pane.receive({type:'document-state',paneSessionId:id,version:2,digest:await scratchBrowserDigest(source),markdown:source,locked:true});
     await wait(()=>!!pane['dated'].state.error,'Current projection failure');
    }else{
     if(kind==='reveal-view-error'){ensure(pane['datedView'].toggle('2026-11-30'),'Pre-reveal collapse');await wait(()=>root.querySelector('button[data-day="2026-11-30"]')?.getAttribute('aria-expanded')==='false','Pre-reveal collapsed');ensure(root.querySelector('button[data-day="2026-11-30"]')!.getBoundingClientRect().top>innerHeight,'Failure target is genuinely offscreen');}
     pane['datedView']['button']=()=>{throw Error('Fixed day-view qualification fault');};
     if(kind!=='reveal-view-error'){pane['datedView'].toggle('2026-12-01');await wait(()=>!!root.querySelector('.scratch-day-status')?.textContent?.includes('Day controls are unavailable'),'Current view failure');}
    }
   }
   if(kind!=='reveal-view-error')ensure(root.querySelectorAll('.scratch-day-hidden').length===0,'Flat error keeps source visible');
   const diagnostic=root.querySelector('.scratch-day-status')!.textContent;
   const view=pane['crepe']!.editor.action(ctx=>ctx.get(editorViewCtx)),doc=view.state.doc,selection=view.state.selection;
   pane['findBar'].query.focus();const input=pane['findBar'].query;input.value='needlebody';input.dispatchEvent(new Event('input',{bubbles:true}));
   const find=pane['find'];await wait(()=>{if(find.state.phase==='unavailable')throw Error(kind+': '+JSON.stringify(find.state));return !!find.current&&find.current.result.total===1&&!find.canReveal(find.current);},kind+' flat Find completes');
   ensure(!!root.querySelector('.scratch-find-current'),'Flat visible match paints');
   if(kind==='reveal-view-error')ensure(root.querySelector('.scratch-day-status')!.textContent!.includes('Day controls are unavailable')&&root.querySelectorAll('.scratch-day-hidden').length===0,'Current reveal falls back to visible source with diagnostic');
   else ensure(root.querySelector('.scratch-day-status')!.textContent===diagnostic,'Find preserves current day diagnostic');
   ensure(view.state.doc===doc&&view.state.selection===selection&&pane['state']!.markdown===source&&document.activeElement===input,'Flat Find preserves source selection and input focus');
   ensure(!frames.some(m=>['draft','validate-draft','save','send-selection'].includes(m.type)),'Flat Find has no source actions');
   results.push({kind,passed:true});
  }catch(error){results.push({kind,passed:false,error:String(error)});}
  finally{await pane.dispose();root.remove();}
 }
 ensure(results.every(r=>r.passed),'Flat Find states: '+JSON.stringify(results));return true;
}
async function run() {
 const flatStates=await flatFindStates();
 const boundaryCaption=await captionBoundary();
 const root = document.createElement('main'); document.body.append(root);
 const frames: ScratchEditorToHost[] = [];
 const pane = new ScratchEditorPane(root, { paneSessionId: 'dated_find', post: frame => frames.push(frame) });
 try {
  const source = DATED_SEAMS_SOURCE.replace('Body release.', 'Body re**lea**se.').replace('Older body.', 'Older release body.').replace('### 2026-12-01T18:30', Array.from({length:80},(_,i)=>`Extra padding ${i}.`).join('\n\n')+'\n\n### 2026-12-01T18:30');
  await pane.receive({ type:'document-state', paneSessionId:'dated_find', version:1, digest:await scratchBrowserDigest(source), markdown:source, locked:false });
  await wait(() => root.querySelectorAll('.scratch-day-toggle').length === 3, 'Day controls ready');
  const view = pane['crepe']!.editor.action(ctx => ctx.get(editorViewCtx));
  const session = pane['find'], layer = pane['findView'], days = pane['datedView'];
  const button = (day: string) => root.querySelector<HTMLButtonElement>(`button[data-day="${day}"]`)!;
  const expanded = (day: string) => button(day).getAttribute('aria-expanded') === 'true';
  const collapse = async (day: string) => { if (expanded(day)) { ensure(days.toggle(day), 'Collapse '+day); await wait(() => !expanded(day), 'Collapsed '+day); } };
  let scans = 0, windows = 0;
  const create = session['deps'].createWorker;
  session['deps'].createWorker = () => { const port = create(); return { ...port, post: request => { if (request.kind === 'scan') scans++; else windows++; port.post(request); } }; };
  const input = pane['findBar'].query;
  // An unsaved visible-body edit must participate in the same full-document index.
  const shape = pane['dated'].state.shape; if (shape?.kind !== 'dated') throw Error('Dated shape');
  view.dispatch(view.state.tr.insertText('unsaved release ', shape.undated!.headerTo + 1));
  await wait(() => !!pane['dated'].state.shape && !root.classList.contains('scratch-dated-pending'), 'Unsaved projection');
  await collapse('2026-12-01'); await collapse('2026-11-30');
  const doc = view.state.doc, selection = view.state.selection, markdown = pane['crepe']!.getMarkdown();
  let initialCode = -1; doc.descendants((node, at) => { if (node.type.spec.code) initialCode = at; });
  const lazy = !(view.nodeDOM(initialCode) as HTMLElement).querySelector('.cm-editor');
  ensure(lazy, 'Hidden code starts genuinely unmounted');
  session.open(); input.focus(); session.setQuery('release'); session.stopReveal();
  const ready = async () => { await wait(() => !!session.current && session.isCurrent(session.current), 'Current Find '+JSON.stringify(session.state)); return session.current!; };
  let p = await ready(); ensure(p.result.total === 7, 'All seven full live matches including hidden table caption code and unsaved body: '+p.result.total);
  await delay(80); ensure(!expanded('2026-12-01') && !expanded('2026-11-30'), 'Passive result cannot expand');
  const initialScans = scans;
  // Toggle updates windows without rebuilding the text index or losing total.
  days.toggle('2026-11-30'); await wait(() => expanded('2026-11-30'), 'Open second day'); await delay(80);
  await collapse('2026-11-30'); await delay(80); p = await ready();
  ensure(scans === initialScans && windows > 0 && p.result.total === 7, 'Collapse uses windows only');
  const hidden = pane['datedHidden'].ranges;
  ensure((layer.viewport().windows ?? []).every(w => hidden.every(h => w.to <= h.from || w.from >= h.to)), 'Viewport excludes all hidden intervals');
  const targetIndex = (predicate: (text: string) => boolean) => { for (let i = 0; i < p.result.total; i++) {
    // Projection segments preserve precise owner kinds and offsets.
    const index = new RegExp('release','gi'); let match: RegExpExecArray | null, n = 0;
    while ((match = index.exec(p.projection.text))) { if (n++ === i && predicate(p.projection.text.slice(Math.max(0,match.index-12),match.index+7))) return i; }
   } throw Error('Target missing'); };
  const navigate = async (index: number) => {
   for (let i = 0; i < 9 && session.current?.result.index !== index; i++) { const before = session.current; session.move(1); await wait(() => !!session.current && session.current !== before, 'Navigation response'); }
   if (session.current?.result.index === index && !session.canReveal(session.current)) { const before = session.current; session.move(-1); await wait(() => !!session.current && session.current !== before,'Previous'); session.move(1); }
   await wait(() => !!session.current && session.current.result.index === index && !session.canReveal(session.current), 'Reveal completion '+index+' '+JSON.stringify(session.state));
  };
  // Navigate once from the current last visible match, wrapping to hidden prose.
  await navigate(0);
  ensure(expanded('2026-12-01') && !expanded('2026-11-30'), 'Expand only prose target day');
  ensure(document.activeElement === input && view.state.doc === doc && view.state.selection === selection, 'Find preserves focus and PM state '+JSON.stringify({focus:document.activeElement===input,doc:view.state.doc===doc,selection:view.state.selection===selection,active:document.activeElement?.outerHTML.slice(0,120),before:selection.toJSON(),after:view.state.selection.toJSON()}));
  const caption = targetIndex(text => text.includes('Caption release'));
  await collapse('2026-12-01'); await navigate(caption);
  ensure(expanded('2026-12-01') && !!root.querySelector('.scratch-find-caption.scratch-find-current'), 'Caption after expansion');
  // Genuine CM folding remains a separate, precise viewport exclusion.
  let codeAt = -1; doc.descendants((node, at) => { if (node.type.spec.code) codeAt = at; });
  const owner = view.nodeDOM(codeAt) as HTMLElement; owner.scrollIntoView();
  await wait(() => !!owner.querySelector('.cm-editor'), 'Lazy code mounts');
  const cm = CMView.findFromDOM(owner.querySelector<HTMLElement>('.cm-editor')!)!;
  const text = cm.state.doc.toString(), from = text.indexOf('{')+1, to = text.lastIndexOf('}');
  cm.dispatch({ effects: foldEffect.of({ from, to }) }); ensure(foldedRanges(cm.state).size === 1, 'Actual fold');
  // Folding updates visibleRanges after CodeMirror's next layout measurement.
  await wait(() => cm.visibleRanges.every(range => range.to <= from || range.from >= to), 'Fold visible geometry settles');
  const beforeFold = layer.viewport().windows ?? [];
  ensure(beforeFold.every(w => w.to <= codeAt+1+from || w.from >= codeAt+1+to), 'Precise folded gap retained');
  await collapse('2026-12-01'); await navigate(targetIndex(text => text.includes('hidden release')));
  const revealedCM = CMView.findFromDOM((view.nodeDOM(codeAt) as HTMLElement).querySelector<HTMLElement>('.cm-editor')!)!;
  ensure(expanded('2026-12-01') && !expanded('2026-11-30') && foldedRanges(revealedCM.state).size === 0, 'Only target day expands before folded code reveal '+JSON.stringify({first:expanded('2026-12-01'),second:expanded('2026-11-30'),folds:foldedRanges(revealedCM.state).size,index:session.current?.result.index,state:session.state}));
  ensure(revealedCM.contentDOM.querySelector('.scratch-find-current')?.textContent === 'release', 'Exact code marker');
  pane['setLocked'](true); await collapse('2026-12-01');
  const before = session.current; session.move(1); await wait(() => !!session.current && session.current !== before, 'Locked navigation');
  await wait(() => !!session.current && !session.canReveal(session.current), 'Locked reveal');
  ensure(expanded('2026-11-30') && !expanded('2026-12-01'), 'Locked navigation expands correct older target');
  const noRescan = scans === initialScans;
  // Hold the real adapter at its await boundary, then let ordinary note
  // interaction revoke the actual session's permission before publication.
  await collapse('2026-11-30');
  const adapter = layer['deps'].beforeReveal!; let entered = false, release!: () => void;
  const gate = new Promise<void>(resolve => { release = resolve; });
  layer['deps'].beforeReveal = async (...args) => { entered = true; await gate; return adapter(...args); };
  session.setQuery('01, December 2026 '); await wait(() => entered, 'Timestamp heading adapter');
  ensure(session.current?.result.total === 2, 'Both visible timestamp labels counted while hidden');
  const y = scrollY; pane['editorRoot'].dispatchEvent(new WheelEvent('wheel', {bubbles:true,deltaY:1})); release(); await delay(100);
  ensure(!expanded('2026-12-01') && scrollY === y && document.activeElement === input, 'Revoked live timestamp reveal cannot expand scroll or focus');
  layer['deps'].beforeReveal = adapter;
  session.close(); const finalFocus = root.querySelector<HTMLButtonElement>('.scratch-lock-toggle')!; finalFocus.focus();
  // Revocation before the queued publication must not alter future preference.
  let authorized = true; const abort = new AbortController();
  const canceled = days.reveal(codeAt + 1, doc, () => authorized, abort.signal, performance.now()+2000); authorized = false;
  ensure(!await canceled, 'Revoked queued expansion refuses'); await delay(50);
  ensure(!expanded('2026-12-01'), 'Revoked request keeps collapse');
  days.toggle('2026-11-30'); await wait(() => expanded('2026-11-30'), 'Unrelated rebuild');
  ensure(!expanded('2026-12-01'), 'Canceled request leaves no latent preference');
  const controller = new AbortController(), aborted = days.reveal(codeAt+1, doc, () => true, controller.signal, performance.now()+2000); controller.abort();
  ensure(!await aborted && !expanded('2026-12-01'), 'Aborted request leaves day hidden');
  const stale = doc.type.create(doc.attrs, doc.content);
  ensure(!await days.reveal(codeAt+1, stale, () => true, new AbortController().signal, performance.now()+2000), 'Different Doc refuses');
  ensure(view.state.doc === doc && view.state.selection === selection && pane['crepe']!.getMarkdown() === markdown, 'All presentation operations preserve document selection and serialization');
  ensure(!frames.some(f => ['save','send-selection'].includes(f.type)), 'No implicit Save or Send');
  return { flatStates, boundaryCaption, fullCount:7, unsaved:true, hiddenProseCaptionCode:true, canonicalHeadings:true, revokedLive:true, passive:true, targetOnly:true, locked:true, foldedGap:true, noRescan, canceled:true, noLatentPreference:true, stale:true, focus:document.activeElement===finalFocus, sourceUnchanged:true };
 } finally { await pane.dispose(); }
}
void run().then(value => { const p=document.createElement('pre');p.id='scratch-result';p.textContent=JSON.stringify(value);document.body.append(p); }).catch(error => { const p=document.createElement('pre');p.id='scratch-error';p.textContent=String(error?.stack??error);document.body.append(p); });
