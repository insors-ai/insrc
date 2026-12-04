import { ScratchEditorPane } from '../../scratch-editor-webview.js';
import { editorViewCtx } from '@milkdown/kit/core';
import { Decoration, DecorationSet } from '@milkdown/kit/prose/view';
import { scanScratchDateLabels, currentScratchDateLabels, type ScratchDateLabelProjection } from '../../scratch-date-labels.js';
import { extractScratchVisibleSelection } from '../../scratch-visible-selection.js';
import { scratchBrowserDigest } from './scratch-browser-digest.js';

const delay = (ms = 20) => new Promise<void>(resolve => setTimeout(resolve, ms));
async function wait(check: () => boolean, label: string) { const end = performance.now() + 8000; while (!check()) { if (performance.now() > end) throw Error(label); await delay(); } }
const ensure = (value: unknown, label: string) => { if (!value) throw Error(label); };
void (async () => {
  const NativeWorker = Worker; let scans = 0;
  globalThis.Worker = class extends NativeWorker { override postMessage(message: any, transfer: Transferable[] = []) { if(message?.channel === 'scratch-find-v1' && message.kind === 'scan') scans++; super.postMessage(message, transfer); } };
  const root = document.createElement('main'); document.body.append(root); const frames: any[] = [];
  const pane = new ScratchEditorPane(root, { paneSessionId: 'date_selection_browser', post: message => frames.push(message) });
  const source = '# Dates\n\n## 2026-12-04\n\n### 2026-12-04T14:50:59.999+05:30\n\n' + Array.from({length:40},(_,i)=>`Visible note body ${i}.`).join('\n\n') + '\n\n### 2026-12-04T14:50:00.000+05:30\n\nSecond body.\n\n## 2026-12-03\n\n### 2026-12-03T00:01:00.000-14:00\n\nOlder body.\n';
  try {
    await pane.receive({type:'document-state',paneSessionId:'date_selection_browser',version:1,digest:await scratchBrowserDigest(source),markdown:source,locked:true});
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
        Decoration.widget(record.sourceFrom,()=>{const span=document.createElement('span');span.className='scratch-date-label';span.dataset['scratchDateLabel']=String(record.nodePosition);span.dataset['scratchDateGeneration']=String(table.generation);span.contentEditable='false';span.textContent=record.text;return span;},{key:`date:${record.nodePosition}:${table.generation}`,side:1,ignoreSelection:true})
      ]));
    };
    view.dispatch(view.state.tr.setMeta('test-date-labels',true).setMeta('addToHistory',false));
    pane['dateLabels'] = labels;
    const spans = [...root.querySelectorAll<HTMLElement>('.scratch-date-label')], entry = spans[1]!;
    const select = (start: Node, from: number, end: Node, to: number) => {
      const range=document.createRange();range.setStart(start,from);range.setEnd(end,to);
      const selection=window.getSelection()!;selection.removeAllRanges();selection.addRange(range);
      pane['findSuppressSend']=false;pane['selectionChanged']();return range;
    };
    const read = (range: Range) => extractScratchVisibleSelection(view,range,labels,pane['datedHidden'].ranges);
    const partial=select(entry.firstChild!,4,entry.firstChild!,12);
    ensure(read(partial)?.text==='December','partial visible month');
    const data=new DataTransfer(),copy=new ClipboardEvent('copy',{bubbles:true,cancelable:true,clipboardData:data});
    entry.dispatchEvent(copy);ensure(copy.defaultPrevented&&data.getData('text/plain')==='December'&&data.types.length===1,'copy only selected visible text');
    ensure(frames.every(m=>m.type!=='send-selection'),'selection never auto sends');
    ensure(!pane['send'].hidden,'Send offered for label');pane['send'].click();
    await wait(()=>frames.some(m=>m.type==='send-selection'),'explicit Send');
    ensure(frames.find(m=>m.type==='send-selection').selectedText==='December','exact Send payload');
    await pane.receive({type:'selection-result',paneSessionId:'date_selection_browser',requestId:frames.find(m=>m.type==='send-selection').requestId,sent:true,message:'Sent'});
    const body=[...view.dom.querySelectorAll('p')].find(p=>p.textContent==='Visible note body 0.')!;
    const mixed=select(entry.firstChild!,4,body.firstChild!,7);
    ensure(read(mixed)?.text==='December 2026 14:50\n\nVisible','mixed label and body separators');
    const preceding=select(spans[0]!.firstChild!,4,entry.firstChild!,12);
    ensure(read(preceding)?.text==='December 2026\n\n04, December','two labels retain exact endpoint substrings');
    ensure(!extractScratchVisibleSelection(view,preceding,labels,[{from:labels!.labels[1]!.sourceFrom,to:labels!.labels[1]!.sourceTo}]),'hidden mixed range refuses');
    const sourceClone=doc.type.create(doc.attrs,doc.content), staleView={state:{doc:sourceClone},dom:view.dom} as typeof view;
    ensure(!extractScratchVisibleSelection(staleView,preceding,labels,[]),'another Doc refuses same source table');
    const whole=select(entry,0,entry,1);ensure(read(whole)?.text==='04, December 2026 14:50','element endpoints');
    // A label DOM selection must never cut/paste/type at an older PM body caret.
    for(const event of [new ClipboardEvent('cut',{bubbles:true,cancelable:true,clipboardData:new DataTransfer()}),new ClipboardEvent('paste',{bubbles:true,cancelable:true,clipboardData:new DataTransfer()}),new InputEvent('beforeinput',{bubbles:true,cancelable:true,inputType:'insertText',data:'x'}),new KeyboardEvent('keydown',{bubbles:true,cancelable:true,key:'Backspace'})]) {
      entry.dispatchEvent(event);ensure(event.defaultPrevented,'metadata intent blocked '+event.type);
    }
    const bodyRange=select(body.firstChild!,0,body.firstChild!,7);ensure(read(bodyRange)?.text==='Visible','ordinary body text');
    const bodyCopy=new ClipboardEvent('copy',{bubbles:true,cancelable:true,clipboardData:new DataTransfer()});body.dispatchEvent(bodyCopy);ensure(!bodyCopy.defaultPrevented,'body clipboard remains native');
    select(entry.firstChild!,0,entry.firstChild!,entry.textContent!.length);
    const stale=labels;labels=undefined;pane['dateLabels']=undefined;pane['selectionChanged']();ensure(pane['send'].hidden,'unowned display refuses Send');
    const staleData=new DataTransfer(),staleCopy=new ClipboardEvent('copy',{bubbles:true,cancelable:true,clipboardData:staleData});entry.dispatchEvent(staleCopy);ensure(staleCopy.defaultPrevented&&staleData.types.length===0,'unowned display refuses copy');
    const firstBody=body.firstChild!, lastBody=[...view.dom.querySelectorAll('p')].find(p=>p.textContent==='Second body.')!.firstChild!;
    const bodyToBody=select(firstBody,0,lastBody,6);
    ensure(!read(bodyToBody),'missing-table body-to-body selection refuses');
    const mixedStaleData=new DataTransfer(),mixedStaleCopy=new ClipboardEvent('copy',{bubbles:true,cancelable:true,clipboardData:mixedStaleData});body.dispatchEvent(mixedStaleCopy);
    ensure(mixedStaleCopy.defaultPrevented&&mixedStaleData.types.length===0,'missing-table mixed copy cannot expose ISO');
    labels=build(2);pane['dateLabels']=labels;
    ensure(!read(bodyToBody),'intervening widget generation mismatch refuses');pane['selectionChanged']();ensure(pane['send'].hidden,'stale intervening widget refuses Send');
    const generationCopy=new ClipboardEvent('copy',{bubbles:true,cancelable:true,clipboardData:new DataTransfer()});body.dispatchEvent(generationCopy);ensure(generationCopy.defaultPrevented,'generation mismatch copy blocked');
    labels=stale;pane['dateLabels']=labels;
    const detached=entry.cloneNode(true);const oldRange=document.createRange();oldRange.selectNodeContents(detached);ensure(!read(oldRange),'disconnected selection refuses');
    ensure(view.state.doc===doc && pane['crepe']!.getMarkdown()===markdown,'source untouched');
    ensure(!frames.some(m=>['draft','validate-draft','save','undo','redo'].includes(m.type)),'no source actions');
    const pre=document.createElement('pre');pre.id='scratch-result';pre.textContent=JSON.stringify({partial:true,mixed:true,copy:true,send:true,guard:true,source:true});document.body.append(pre);
  } finally { await pane.dispose();root.remove(); }
})().catch(error=>{const pre=document.createElement('pre');pre.id='scratch-error';pre.textContent=String(error?.stack??error);document.body.append(pre);});
