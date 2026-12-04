import { ScratchEditorPane } from '../../scratch-editor-webview.js';
import { editorViewCtx } from '@milkdown/kit/core';
import { Decoration, DecorationSet } from '@milkdown/kit/prose/view';
import { scanScratchDateLabels, currentScratchDateLabels, type ScratchDateLabelProjection } from '../../scratch-date-labels.js';
import { scratchBrowserDigest } from './scratch-browser-digest.js';

const delay = (ms = 20) => new Promise<void>(resolve => setTimeout(resolve, ms));
async function wait(check: () => boolean, label: string) { const end = performance.now() + 8000; while (!check()) { if (performance.now() > end) throw Error(label); await delay(); } }
const ensure = (value: unknown, label: string) => { if (!value) throw Error(label); };
void (async () => {
  const NativeWorker = Worker; let scans = 0;
  globalThis.Worker = class extends NativeWorker { override postMessage(message: any, transfer: Transferable[] = []) { if(message?.channel === 'scratch-find-v1' && message.kind === 'scan') scans++; super.postMessage(message, transfer); } };
  const root = document.createElement('main'); document.body.append(root); const frames: { type: string }[] = [];
  const pane = new ScratchEditorPane(root, { paneSessionId: 'date_find_browser', post: message => frames.push(message) });
  const source = '# Dates\n\n## 2026-12-04\n\n### 2026-12-04T14:50:59.999+05:30\n\n' + Array.from({length:40},(_,i)=>`Visible note body ${i}.`).join('\n\n') + '\n\n### 2026-12-04T14:50:00.000+05:30\n\nSecond body.\n\n## 2026-12-03\n\n### 2026-12-03T00:01:00.000-14:00\n\nOlder body.\n';
  try {
    await pane.receive({type:'document-state',paneSessionId:'date_find_browser',version:1,digest:await scratchBrowserDigest(source),markdown:source,locked:true});
    await wait(()=>pane['dated'].state.shape?.kind==='dated' && root.querySelectorAll('.scratch-day-toggle').length===2,'dated view ready');
    const view = pane['crepe']!.editor.action(ctx=>ctx.get(editorViewCtx)), doc = view.state.doc, selection = view.state.selection, markdown = pane['crepe']!.getMarkdown();
    const shape = pane['dated'].state.shape!;
    const build = (generation: number) => { const scan = scanScratchDateLabels(doc,shape,generation); for (;;) { const next = scan.next(); if(next.done) { if(!next.value)throw Error('label fixture'); return next.value; } } };
    let labels: ScratchDateLabelProjection | undefined = build(1);
    // Test-only publication uses real PM decorations; production activation is t4.
    const dayView = pane['datedView'], originalDecorations = dayView.plugin.props.decorations!;
    dayView.plugin.props.decorations = state => {
      const original = originalDecorations.call(dayView.plugin,state) as DecorationSet;
      const base = original.remove(original.find(undefined,undefined,spec=>spec.scratchDate === true));
      const table = labels; if(!table || !currentScratchDateLabels(state.doc,table)) return base;
      return base.add(state.doc,table.labels.flatMap(record=>[
        Decoration.inline(record.sourceFrom,record.sourceTo,{style:'display:none','aria-hidden':'true'}),
        Decoration.widget(record.sourceFrom,()=>{const span=document.createElement('span');span.className='scratch-date-label';span.dataset['scratchDateOwner']=record.ownerId;span.dataset['scratchDateLabel']=String(record.nodePosition);span.dataset['scratchDateGeneration']=String(table.generation);span.contentEditable='false';span.textContent=record.text;return span;},{key:`date:${record.nodePosition}:${table.generation}`,side:1,ignoreSelection:true})
      ]));
    };
    view.dispatch(view.state.tr.setMeta('test-date-labels',true).setMeta('addToHistory',false));
    const session = pane['find']; session['deps'].dateLabels = ()=>labels;
    const query = pane['findBar'].query, bar = pane['findBar'].element;
    const search = async (text: string, total: number) => { query.focus();query.value=text;query.dispatchEvent(new InputEvent('input',{bubbles:true}));await wait(()=>session.state.phase==='ready'||session.state.phase==='no-match'||session.state.phase==='unavailable','query settles');if(session.state.phase==='unavailable')throw Error(JSON.stringify({state:session.state,labels:labels?.labels,spans:[...root.querySelectorAll('.scratch-date-label')].map(s=>({text:s.textContent,owner:s.getAttribute('data-scratch-date-owner'),pos:s.getAttribute('data-scratch-date-label'),gen:s.getAttribute('data-scratch-date-generation')}))}));ensure(session.current?.result.total===total,'total '+text+': '+JSON.stringify(session.state)); };
    ensure(pane['datedView'].toggle('2026-12-03'),'collapse older day');
    await wait(()=>root.querySelector('[data-day="2026-12-03"]')?.getAttribute('aria-expanded')==='false','older day collapsed');
    await search('03, December 2026 00:01',1);
    await wait(()=>!!session.current&&!session.canReveal(session.current)&&!!root.querySelector('.scratch-find-date.scratch-find-current'),'friendly date reveal paints');
    ensure(root.querySelector('[data-day="2026-12-03"]')?.getAttribute('aria-expanded')==='true','only owning hidden day expands');
    ensure(root.querySelector('[data-day="2026-12-04"]')?.getAttribute('aria-expanded')==='true','other day preference retained');
    ensure(document.activeElement===query && view.state.selection===selection,'date reveal does not move focus/selection');
    await search('December',5); await wait(()=>!!session.current&&!session.canReveal(session.current),'month reveal complete');
    const beforeScans=scans, old=session.current!;
    labels=build(2);session.dateLabelsChanged();view.dispatch(view.state.tr.setMeta('test-date-labels',true).setMeta('addToHistory',false));
    ensure(session.isCurrent(old),'equivalent table stays current');
    ensure(pane['datedView'].toggle('2026-12-03'),'collapse while friendly Find is active');
    await wait(()=>root.querySelector('[data-day="2026-12-03"]')?.getAttribute('aria-expanded')==='false','active collapse completes');
    ensure(pane['datedView'].toggle('2026-12-03'),'expand while friendly Find is active');
    await wait(()=>root.querySelector('[data-day="2026-12-03"]')?.getAttribute('aria-expanded')==='true','active expansion completes');
    session.viewportChanged();window.dispatchEvent(new Event('resize'));await delay(120);
    await wait(()=>bar.dataset['phase']==='ready','equivalent table window settles');
    ensure(scans===beforeScans,'equivalent publication/viewport only updates windows');
    labels=undefined;session.dateLabelsChanged();view.dispatch(view.state.tr.setMeta('test-date-labels',true).setMeta('addToHistory',false));
    ensure(!session.isCurrent(old) && !root.querySelector('.scratch-find-date'),'old date paint clears synchronously');
    await wait(()=>session.state.phase==='no-match','literal fallback excludes friendly alias');
    labels=build(3);session.dateLabelsChanged();view.dispatch(view.state.tr.setMeta('test-date-labels',true).setMeta('addToHistory',false));
    await wait(()=>session.state.phase==='ready' && session.current?.result.total===5,'friendly labels restored');
    await search('04, December 2026 14:50',2);
    ensure(view.state.doc===doc && view.state.selection===selection && pane['crepe']!.getMarkdown()===markdown,'Find preserves canonical Doc/source/selection');
    ensure(!frames.some(m=>['draft','validate-draft','save','send-selection','undo','redo'].includes(m.type)),'no document or Send actions');
    const pre=document.createElement('pre');pre.id='scratch-result';pre.textContent=JSON.stringify({paintAndReveal:true,focus:true,equivalentNoScan:true,stalePaintCleared:true,sourceUnchanged:true,duplicateMinutes:2,scans});document.body.append(pre);
  } finally { await pane.dispose();root.remove(); }
})().catch(error=>{const pre=document.createElement('pre');pre.id='scratch-error';pre.textContent=String(error?.stack??error);document.body.append(pre);});
