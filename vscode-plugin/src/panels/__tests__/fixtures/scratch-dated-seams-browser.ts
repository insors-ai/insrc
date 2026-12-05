import { scratchBrowserDigest } from './scratch-browser-digest.js';
/** S004/t1 fixed public-API feasibility probe, not the dated-entry feature. */
import { createScratchCrepe, ScratchEditorPane } from './scratch-pane-fixture.js';
import { CrepeFeature, type Crepe } from '@milkdown/crepe';
import { ScratchFindView } from '../../scratch-find-view.js';
import { projectScratchFind, SCRATCH_FIND } from '../../scratch-find.js';
import { ScratchFindIndex } from '../../scratch-find-worker.js';
import type { ScratchFindPresentation } from '../../scratch-find-client.js';
import { scratchConfiguredCodec } from '../../scratch-markdown-codec.js';
import { checkScratchMarkdown, checkScratchMarkdownEdit } from '../../scratch-markdown.js';
import { editorViewCtx } from '@milkdown/kit/core';
import { $prose } from '@milkdown/kit/utils';
import { Plugin, PluginKey, TextSelection } from '@milkdown/kit/prose/state';
import { Decoration, DecorationSet } from '@milkdown/kit/prose/view';
import { undo, redo, closeHistory } from '@milkdown/kit/prose/history';
import { EditorView as CodeView } from '@codemirror/view';
import { foldEffect, foldedRanges } from '@codemirror/language';
import type { Node as ProseNode } from '@milkdown/kit/prose/model';

import { DATED_SEAMS_SOURCE as source } from './scratch-dated-seams-source.js';
const ensure = (value: unknown, message: string): void => { if (!value) throw new Error(message); };
const wait = async (predicate: () => boolean, label: string): Promise<void> => {
  for (let n = 0; n < 150 && !predicate(); n++) await new Promise(resolve => setTimeout(resolve, 20));
  ensure(predicate(), label);
};

async function run() {
  const root = document.createElement('main'); root.className = 'scratch-pane'; document.body.append(root);
  const nav = document.createElement('nav'), input = document.createElement('input'), surface = document.createElement('section');
  nav.append(input); root.append(nav, surface);
  let active: ScratchFindPresentation | undefined, reveals = 0, failures = 0;
  const find = new ScratchFindView({ root, current: p => p === active, canReveal: p => p === active && p.reveal,
    unavailable: () => { failures++; }, viewportChanged: () => {}, documentChanged: () => { active = undefined; }, revealed: () => { reveals++; } });
  const key = new PluginKey<DecorationSet>('datedSeamProbe');
  const editor = createScratchCrepe({ root: surface, defaultValue: source,
    featureConfigs: { [CrepeFeature.CodeMirror]: { extensions: find.code.extensions } } });
  editor.editor.use($prose(() => find.plugin));
  let collapsed = false, changes = 0, refused = 0;
  let firstDay = 0, secondDay = 0, entryStart = 0, entryEnd = 0;
  const positions = (doc: ProseNode) => {
    const rows: { node: ProseNode; at: number }[] = [];
    doc.forEach((node, at) => rows.push({ node, at })); return rows;
  };
  editor.editor.use($prose(() => new Plugin({ key,
    state: { init: () => DecorationSet.empty, apply(tr, old) {
      if (tr.docChanged) changes++;
      if (!tr.getMeta(key)) return old.map(tr.mapping, tr.doc);
      const hidden = collapsed ? positions(tr.doc).filter(row => row.at > firstDay && row.at < secondDay)
        .map(row => Decoration.node(row.at, row.at + row.node.nodeSize, { style: 'display:none', 'data-dated-probe-hidden': 'true' })) : [];
      return DecorationSet.create(tr.doc, hidden);
    } },
    filterTransaction(tr, state) {
      if (!tr.docChanged) return true;
      const day = state.doc.nodeAt(firstDay);
      const next = tr.doc.nodeAt(tr.mapping.map(firstDay));
      if (day?.textContent !== next?.textContent) { refused++; return false; }
      if (collapsed && tr.steps.length) { refused++; return false; }
      return true;
    },
    props: { decorations: state => key.getState(state) },
  })));
  try {
    await editor.create();
    const view = editor.editor.action(ctx => ctx.get(editorViewCtx));
    const codec = editor.editor.action(ctx => scratchConfiguredCodec(ctx));
    const admission = checkScratchMarkdown(source, codec); ensure(admission.allowed, admission.reason ?? 'Source admission');
    const rows = positions(view.state.doc);
    const imageRow = rows.find(row => row.node.type.name === 'image-block')!;
    await wait(() => (view.nodeDOM(imageRow.at) as HTMLElement).querySelector('img')?.naturalWidth === 1, 'Common scratch-owned image actually loads');
    const initialCode = rows.find(row => row.node.type.spec.code)!;
    const initiallyLazyCode = !(view.nodeDOM(initialCode.at) as HTMLElement).querySelector('.cm-editor');
    ensure(initiallyLazyCode, 'Code must genuinely start unmounted, not just be labelled lazy');
    firstDay = rows.find(row => row.node.textContent === '2026-12-01')!.at;
    secondDay = rows.find(row => row.node.textContent === '2026-11-30')!.at;
    entryStart = rows.find(row => row.node.textContent === '2026-12-01T20:15:00.000+05:30')!.at;
    entryEnd = rows.find(row => row.node.textContent === '2026-12-01T18:30:00.000+05:30')!.at;
    const body = rows.find(row => row.node.textContent === 'Body release.')!.at;
    const toggle = (value: boolean) => {
      const selectionInside = view.hasFocus() && view.state.selection.from > firstDay && view.state.selection.from < secondDay;
      if (value && (view.composing || selectionInside)) return false;
      collapsed = value; view.dispatch(view.state.tr.setMeta(key, true).setMeta('addToHistory', false)); return true;
    };
    const beforeDoc = view.state.doc, beforeSelection = view.state.selection, beforeSource = editor.getMarkdown(); changes = 0;
    const modes = [];
    for (const locked of [true, false]) {
      editor.setReadonly(locked); ensure(toggle(true), 'Collapse permitted with no active selection');
      const hidden = positions(view.state.doc).filter(row => row.at > firstDay && row.at < secondDay);
      const types = hidden.map(row => row.node.type.name);
      for (const row of hidden) ensure(getComputedStyle(view.nodeDOM(row.at) as Element).display === 'none', 'Whole body node hidden');
      ensure(view.state.doc === beforeDoc && view.state.selection === beforeSelection && editor.getMarkdown() === beforeSource, 'Collapse changed source or selection');
      ensure(toggle(false), 'Expand');
      for (const row of hidden) ensure(getComputedStyle(view.nodeDOM(row.at) as Element).display !== 'none', 'Body restored');
      modes.push({ locked, types, hidden: hidden.length, unchanged: view.state.doc === beforeDoc && view.state.selection === beforeSelection });
    }
    view.dom.dispatchEvent(new CompositionEvent('compositionstart', { bubbles: true }));
    ensure(view.composing, 'Public editor must actually observe composition start');
    ensure(!toggle(true), 'Cannot hide actual editor composition');
    view.dom.dispatchEvent(new CompositionEvent('compositionend', { bubbles: true }));
    await wait(() => !view.composing, 'Public editor observes composition end');
    view.dispatch(view.state.tr.setSelection(TextSelection.create(view.state.doc, body + 2)).setMeta('addToHistory', false));
    view.focus(); ensure(!toggle(true), 'Cannot hide actual active caret');
    (document.activeElement as HTMLElement)?.blur();
    ensure(toggle(true), 'Collapse after releasing active caret');
    const hiddenDoc = view.state.doc;
    view.dispatch(view.state.tr.insertText('unseen', body + 1)); ensure(view.state.doc === hiddenDoc, 'Hidden edit must be atomically filterable');
    ensure(toggle(false), 'Expand before allowed body edits');
    view.dispatch(view.state.tr.insertText('x', firstDay + 1)); ensure(view.state.doc === hiddenDoc, 'Day heading edit must be filterable');
    const zeroViewChanges = changes === 0;
    // Public history proves the exact transaction inverse; the separate real
    // native fixture proves production TextDocument Undo/Redo ownership.
    view.dispatch(closeHistory(view.state.tr).delete(entryStart, entryEnd));
    ensure(!view.state.doc.textContent.includes('Body release.'), 'Whole-entry deletion');
    const deleted = editor.getMarkdown();
    ensure(checkScratchMarkdownEdit(beforeSource, deleted, codec, view.state.doc).allowed, 'Deleted candidate admitted without a schema exemption');
    ensure(undo(view.state, view.dispatch.bind(view)), 'Public history inverse');
    ensure(editor.getMarkdown() === beforeSource, 'Undo exact source');
    ensure(redo(view.state, view.dispatch.bind(view)), 'Public history redo');
    ensure(editor.getMarkdown() === deleted, 'Redo exact source');
    ensure(undo(view.state, view.dispatch.bind(view)), 'Restore probe document');
    const codeRow = positions(view.state.doc).find(row => row.node.type.spec.code)!;
    ensure(toggle(true), 'Collapse day before lazy code mount');
    // Day expansion occurs before touching CM; public mount/fold access is the
    // same seam consumed by existing Find, with no source/selection changes.
    const revealDoc = view.state.doc, revealSelection = view.state.selection;
    ensure(toggle(false), 'Authorized day expansion');
    // Decoration changes can replace a lazy node view. Reacquire through the
    // public owner after expanding, never use a detached pre-expansion DOM.
    const block = view.nodeDOM(codeRow.at) as HTMLElement; block.scrollIntoView();
    await wait(() => !!block.querySelector('.cm-editor'), 'Actual CodeMirror mount');
    const cm = CodeView.findFromDOM(block.querySelector<HTMLElement>('.cm-editor')!)!; ensure(cm, 'Public CM lookup');
    const code = cm.state.doc.toString(), open = code.indexOf('{') + 1, close = code.lastIndexOf('}');
    cm.dispatch({ effects: foldEffect.of({ from: open, to: close }) });
    ensure(foldedRanges(cm.state).size === 1, 'Real CM fold');
    ensure(view.state.doc === revealDoc && view.state.selection.eq(revealSelection), `Mount/fold changed outer state: ${JSON.stringify({sameDoc:view.state.doc===revealDoc,equalDoc:view.state.doc.eq(revealDoc),sameSelection:view.state.selection===revealSelection,equalSelection:view.state.selection.eq(revealSelection),before:revealSelection.toJSON(),after:view.state.selection.toJSON(),changes})}`);
    input.focus(); ensure(toggle(true), 'Hide before actual Find reveal');
    const projection = await projectScratchFind(view.state.doc, { current: () => view.state.doc === revealDoc });
    const matcher = new ScratchFindIndex(projection.text, 'hidden release');
    active = { projection, reveal: true, result: { channel: SCRATCH_FIND.channel, kind: 'result', session: 'dated_probe',
      workerEpoch: 1, docGeneration: 1, queryGeneration: 1, requestId: 1, ...matcher.window(0, projection.text.length, 0) } };
    ensure(active.result.total === 1, 'Collapsed content included in full Find index');
    ensure(toggle(false), 'Expand target day before original Find view'); find.show(active);
    await wait(() => reveals > 0 || failures > 0, 'Original Find code reveal');
    ensure(failures === 0 && root.querySelector('.scratch-find-current')?.textContent === 'hidden release', 'Original Find paints exact code match');
    ensure(view.state.doc === revealDoc && view.state.selection.eq(revealSelection), 'Find changed source or selection');
    ensure(editor.getMarkdown() === beforeSource, 'Final source exact');
    return { sourceAdmitted: true, modes, zeroViewChanges, compositionRefused: true, caretRefused: true,
      refused, commonImageLoaded: true, editorCompositionObserved: true, wholeEntryUndoRedo: true, deletedAdmitted: true, realCodeMountAndFold: true,
      finalSourceExact: true, initiallyLazyCode, actualFindCodeReveal: true,
      commonSourceHash: [...new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(source)))].map(value => value.toString(16).padStart(2, '0')).join(''),
      sourceBytes: new TextEncoder().encode(source).byteLength };
  } finally { find.dispose(); await editor.destroy(); root.remove(); }
}
async function captionProbe() {
  const root = document.createElement('main'); root.className = 'scratch-pane'; document.body.append(root);
  const messages: { type: string }[] = [];
  const pane = new ScratchEditorPane(root, { paneSessionId: 'dated_caption_probe', post: message => messages.push(message) });
  let layer: ScratchFindView | undefined;
  try {
    const markdown = '# Caption day\n\n## 2026-12-01\n\n### 2026-12-01T20:15:00.000+05:30\n\n![alt](data:image/png;base64,iVBORw0KGgo= "Caption release")\n';
    await pane.receive({ type: 'document-state', paneSessionId: 'dated_caption_probe', version: 1, digest: await scratchBrowserDigest(markdown), locked: true, markdown });
    // Access only our embedding instance, as existing pane fixtures do. All
    // vendor view/schema/transaction operations below use their public APIs.
    const crepe = Reflect.get(pane, 'crepe') as Crepe; ensure(crepe, 'Actual production pane initialized');
    const view = crepe.editor.action(ctx => ctx.get(editorViewCtx)), beforeDoc = view.state.doc, beforeSelection = view.state.selection;
    let active: ScratchFindPresentation | undefined, revealed = 0, failures = 0, hidden = false;
    const key = new PluginKey<DecorationSet>('datedCaptionProbe');
    layer = new ScratchFindView({ root, current: p => p === active, canReveal: p => p === active && p.reveal,
      unavailable: () => { failures++; }, viewportChanged: () => {}, documentChanged: () => { active = undefined; }, revealed: () => { revealed++; } });
    const plugin = new Plugin({ key, props: { decorations: state => {
      const decorations: Decoration[] = [];
      state.doc.forEach((node, at) => { if (hidden && node.type.name !== 'heading') decorations.push(Decoration.node(at, at + node.nodeSize, { style: 'display:none' })); });
      return DecorationSet.create(state.doc, decorations);
    } } });
    view.updateState(view.state.reconfigure({ plugins: [...view.state.plugins, plugin, layer.plugin] }));
    const toggle = (value: boolean) => { hidden = value; view.dispatch(view.state.tr.setMeta(key, true).setMeta('addToHistory', false)); };
    toggle(true); const projection = await projectScratchFind(view.state.doc, { current: () => view.state.doc === beforeDoc });
    const index = new ScratchFindIndex(projection.text, 'Caption release');
    active = { projection, reveal: true, result: { channel: SCRATCH_FIND.channel, kind: 'result', session: 'dated_caption_probe',
      workerEpoch: 1, docGeneration: 1, queryGeneration: 1, requestId: 1, ...index.window(0, projection.text.length, 0) } };
    ensure(active.result.total === 1, 'Collapsed caption counted');
    toggle(false); layer.show(active); await wait(() => revealed > 0 || failures > 0, 'Original owned caption reveal');
    ensure(failures === 0 && revealed === 1, 'Actual owned caption reveal succeeds after day expansion');
    ensure(view.state.doc === beforeDoc && view.state.selection.eq(beforeSelection), 'Caption expansion/reveal changed document or caret');
    ensure(messages.filter(message => ['draft', 'validate-draft', 'send-selection'].includes(message.type)).length === 0, 'View-only caption probe emitted a mutation');
    return true;
  } finally { layer?.dispose(); await pane.dispose(); root.remove(); }
}
void run().then(async result => { const caption = await captionProbe(); const pre = document.createElement('pre'); pre.id = 'scratch-result'; pre.textContent = JSON.stringify({ ...result, actualFindCaptionReveal: caption }); document.body.append(pre); })
  .catch(error => { const pre = document.createElement('pre'); pre.id = 'scratch-error'; pre.textContent = error instanceof Error ? error.stack ?? error.message : String(error); document.body.append(pre); });
