import { ScratchEditorPane } from '../../scratch-editor-webview.js';
import { editorViewCtx } from '@milkdown/kit/core';
import { createFindSampleObserver } from './scratch-find-sample-observer.js';
import { scratchBrowserDigest } from './scratch-browser-digest.js';
void (async () => {
  const root = document.createElement('main'); document.body.append(root);
  const messages: any[] = [], pane = new ScratchEditorPane(root, { paneSessionId: 'observe_test', post: message => messages.push(message) });
  const source = '# Observation\n\nalpha alpha alpha\n';
  await pane.receive({ type: 'document-state', paneSessionId: 'observe_test', version: 1, markdown: source, digest: await scratchBrowserDigest(source), locked: true });
  const view = pane['crepe']!.editor.action(ctx => ctx.get(editorViewCtx)), doc = view.state.doc, selection = view.state.selection;
  const row: any = { started: performance.now(), kind: 'query', index: 1, total: 3, phases: [], transitions: [], frames: { count: 0 }, expected: { kind: 'text', selector: '.ProseMirror > p', owner: 0, offset: 0, length: 5, match: 'alpha' } };
  const state = { pending: row }, observer = createFindSampleObserver(root, state);
  Reflect.get(pane['find'], 'deps').observe = (event: any) => observer.observe(event);
  root.querySelector<HTMLButtonElement>('[aria-label="Find in note"]')!.click();
  const query = root.querySelector<HTMLInputElement>('.scratch-find-bar input')!;
  query.value = 'alpha'; query.dispatchEvent(new Event('input', { bubbles: true }));
  const deadline = performance.now() + 5000;
  while (!observer.exact()) { if (performance.now() > deadline) throw Error('Exact paint observation deadline ' + JSON.stringify({row,html:root.querySelector('.ProseMirror')?.outerHTML,markers:[...root.querySelectorAll('.scratch-find-current')].map(x=>({html:x.outerHTML,rect:x.getBoundingClientRect().toJSON()})),element:root.querySelector('.ProseMirror > p')?.getBoundingClientRect().toJSON(),controls:[...root.querySelectorAll('nav,.scratch-find-bar')].map(x=>x.getBoundingClientRect().toJSON())})); await new Promise(resolve => setTimeout(resolve, 16)); }
  const correct = observer.exact();
  const scheduledIndex=row.phases.findIndex((event:any)=>event.phase==='scheduled'),scheduled=row.phases.splice(scheduledIndex,1)[0];const missingPhase=!observer.exact();row.phases.splice(scheduledIndex,0,scheduled);
  const paint = row.phases.findLast((event: any) => event.phase === 'paint');
  row.expected.offset = 6; const wrongOccurrence = !observer.exact(); row.expected.offset = 0;
  observer.observe({ ...paint, requestId: paint.requestId - 1 }); const stale = !observer.exact(); observer.observe(paint);
  const before = row.phases.length; for (let i = 0; i < 100; i++) observer.observe(paint);
  const aggregated = row.phases.length === before && row.phases.find((event: any) => event.key === paint.key).count > 100;
  for (let i = 0; i < 65; i++) observer.observe({ ...paint, phase: 'cancel', requestId: 1000 + i });
  const phaseOverflow = row.phases.length === 64 && row.observationError === 'Phase record overflow' && !observer.exact();
  row.observationError = undefined; row.transitions = [];
  const hasFocus = document.hasFocus; let focused = false;
  document.hasFocus = () => focused;
  for (let i = 0; i < 33; i++) { focused = !focused; window.dispatchEvent(new Event('focus')); }
  const focusOverflow = row.transitions.length === 32 && row.observationError === 'Focus transition overflow' && !observer.exact();
  document.hasFocus = hasFocus;
  const unchanged = view.state.doc === doc && view.state.selection === selection && !messages.some(message => ['draft', 'save', 'undo', 'redo', 'send-selection'].includes(message.type));
  observer.dispose(); await pane.dispose();
  const output = document.createElement('pre'); output.id = 'scratch-result'; output.textContent = JSON.stringify({ correct, missingPhase, wrongOccurrence, stale, aggregated, phaseOverflow, focusOverflow, unchanged }); document.body.append(output);
})().catch(error => { const output = document.createElement('pre'); output.id = 'scratch-error'; output.textContent = String(error.stack ?? error); document.body.append(output); });
