import { scratchBrowserDigest } from './scratch-browser-digest.js';
import { createScratchCrepe, ScratchEditorPane } from './scratch-pane-fixture.js';
import { CrepeFeature } from '@milkdown/crepe';
import { editorViewCtx } from '@milkdown/kit/core';
import { $prose } from '@milkdown/kit/utils';
import { Plugin, PluginKey } from '@milkdown/kit/prose/state';
import { Decoration, DecorationSet } from '@milkdown/kit/prose/view';
import { StateEffect, StateField } from '@codemirror/state';
import { EditorView as CMView } from '@codemirror/view';
import { foldEffect, foldedRanges, unfoldEffect } from '@codemirror/language';
import type { ScratchEditorToHost } from '../../scratch-editor-protocol.js';

const wait = async (predicate: () => boolean): Promise<void> => {
  const deadline = performance.now() + 5000;
  while (!predicate()) { if (performance.now() > deadline) throw new Error('Public editor seam did not become ready'); await new Promise(r => setTimeout(r, 10)); }
};
async function run(): Promise<unknown> {
  const root = document.createElement('main'); document.body.append(root);
  const effect = StateEffect.define<number>();
  const field = StateField.define({ create: () => 0, update: (v, tr) => tr.effects.reduce((n, e) => e.is(effect) ? e.value : n, v) });
  const editor = createScratchCrepe({ root, defaultValue: '# Public seam\n\n```text\nalpha\nhidden release\nomega\n```\n',
    featureConfigs: { [CrepeFeature.CodeMirror]: { extensions: [field] } } });
  const key = new PluginKey<DecorationSet>('findSeamProbe'); let changed = 0, presentationGeneration = 0;
  editor.editor.use($prose(() => new Plugin({ key, state: { init: () => DecorationSet.empty, apply(tr, previous) {
    if (tr.docChanged) changed++;
    if (!tr.getMeta(key)) return previous;
    let pos = -1; tr.doc.descendants((node, at) => { if (node.type.spec.code) { pos = at; return false; } return true; });
    return pos < 0 ? DecorationSet.empty : DecorationSet.create(tr.doc, [Decoration.node(pos, pos + tr.doc.nodeAt(pos)!.nodeSize, { class: 'find-seam-probe', 'data-find-presentation': String(++presentationGeneration) })]);
  } }, props: { decorations: state => key.getState(state) } })));
  await editor.create();
  const view = editor.editor.action(ctx => ctx.get(editorViewCtx));
  let codePos = -1; view.state.doc.descendants((node, at) => { if (node.type.spec.code) { codePos = at; return false; } return true; });
  if (codePos < 0) throw new Error('No actual code node');
  const block = view.nodeDOM(codePos); if (!(block instanceof HTMLElement)) throw new Error('No owned code node DOM');
  block.scrollIntoView(); await wait(() => !!block.querySelector('.cm-editor'));
  const cm = CMView.findFromDOM(block.querySelector<HTMLElement>('.cm-editor')!);
  if (!cm) throw new Error('Public findFromDOM did not return actual CM view');
  const beforeDoc = view.state.doc, beforeSelection = view.state.selection, beforeText = editor.getMarkdown(); changed = 0;
  const modes: unknown[] = [];
  try {
    for (const locked of [true, false]) {
      editor.setReadonly(locked);
      // Mode propagation crosses one microtask to avoid reentering a CM->PM
      // update, and completes before the next native input task.
      await Promise.resolve();
      view.dispatch(view.state.tr.setMeta(key, true).setMeta('addToHistory', false));
      const cmDoc = cm.state.doc, cmSelection = cm.state.selection;
      cm.dispatch({ effects: [effect.of(17), foldEffect.of({ from: 5, to: 20 })] });
      const folded = foldedRanges(cm.state).size;
      const ranges: { from: number; to: number }[] = [];
      foldedRanges(cm.state).between(0, cm.state.doc.length, (from, to) => { ranges.push({ from, to }); });
      cm.dispatch({ effects: ranges.map(range => unfoldEffect.of(range)) });
      modes.push({ locked, readonly: cm.state.readOnly, extensionValue: cm.state.field(field), folded, unfolded: foldedRanges(cm.state).size,
        sameInnerDoc: cm.state.doc === cmDoc, sameInnerSelection: cm.state.selection.eq(cmSelection), sameOuterDoc: view.state.doc === beforeDoc,
        sameOuterSelection: view.state.selection.eq(beforeSelection), textUnchanged: editor.getMarkdown() === beforeText,
        nodeDecoration: block.classList.contains('find-seam-probe'), exactCodeText: cm.state.doc.toString() === beforeDoc.nodeAt(codePos)!.textContent });
    }
  } finally { await editor.destroy(); root.remove(); }
  const captionRoot = document.createElement('main'); document.body.append(captionRoot);
  const messages: ScratchEditorToHost[] = [];
  const pane = new ScratchEditorPane(captionRoot, { paneSessionId: 'caption_seam', post: m => messages.push(m) });
  try {
    const captionSource='![alt](data:image/png;base64,iVBORw0KGgo= "Caption release")\n';
    await pane.receive({ type: 'document-state', paneSessionId: 'caption_seam', version: 1, digest: await scratchBrowserDigest(captionSource), locked: true,markdown:captionSource });
    if(!messages.some(m=>m.type==='editor-initialized'&&m.success))throw Error('Caption initialization: '+JSON.stringify(messages.filter(m=>m.type==='editor-initialized'))+' '+pane['status'].textContent);
    const caption = captionRoot.querySelector<HTMLElement>('.scratch-owned-image figcaption');
    if (!caption || caption.textContent !== 'Caption release' || !caption.firstChild) throw new Error('Actual owned caption did not render');
    const selected = window.getSelection(), anchor = selected?.anchorNode, anchorOffset = selected?.anchorOffset;
    const range = document.createRange(); range.setStart(caption.firstChild, 8); range.setEnd(caption.firstChild, 15);
    const rects = [...range.getClientRects()]; const overlay = document.createElement('div');
    overlay.style.pointerEvents = 'none'; overlay.style.position = 'fixed'; captionRoot.append(overlay);
    for (const r of rects) { const mark = document.createElement('i'); mark.style.cssText = `position:fixed;left:${r.left}px;top:${r.top}px;width:${r.width}px;height:${r.height}px;background:#ff0;pointer-events:none`; overlay.append(mark); }
    let cssHighlight = false;
    if (typeof Highlight !== 'undefined' && CSS.highlights) { CSS.highlights.set('find-seam-caption', new Highlight(range)); cssHighlight = CSS.highlights.has('find-seam-caption'); CSS.highlights.delete('find-seam-caption'); }
    const captionEvidence = { text: range.toString(), cssHighlight, preciseOverlay: rects.length > 0 && rects.every(r => r.width > 0 && r.height > 0),
      outsideEditor: !captionRoot.querySelector('.ProseMirror')!.contains(overlay), inert: getComputedStyle(overlay).pointerEvents === 'none',
      captionUnchanged: caption.textContent === 'Caption release', selectionUnchanged: window.getSelection()?.anchorNode === anchor && window.getSelection()?.anchorOffset === anchorOffset,
      initialized: messages.some(m => m.type === 'editor-initialized' && m.success), unauthorized: messages.filter(m => ['draft','validate-draft','send-selection','save','undo','redo'].includes(m.type)) };
    overlay.remove(); return { modes, outerDocChanges: changed, caption: captionEvidence };
  } finally { await pane.dispose(); captionRoot.remove(); }
}
void run().then(result => { const pre = document.createElement('pre'); pre.id = 'scratch-result'; pre.textContent = JSON.stringify(result); document.body.append(pre); })
  .catch(error => { const pre = document.createElement('pre'); pre.id = 'scratch-error'; pre.textContent = String(error); document.body.append(pre); });
