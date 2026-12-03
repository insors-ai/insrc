/** Additional compatibility cases; separate from the invariant three-way causal core. */
import { EditorState as CMState } from '@codemirror/state';
import { undoDepth, redoDepth } from '@milkdown/kit/prose/history';
import { CrepeFeature } from '@milkdown/crepe';
import { editorViewCtx } from '@milkdown/kit/core';
import { NodeSelection, TextSelection } from '@milkdown/kit/prose/state';
import { undo, redo } from '@milkdown/kit/prose/history';
import { EditorView as CodeView } from '@codemirror/view';
import { createScratchCrepe } from '../../scratch-editor-webview.js';
import { scratchMilkdownCodec } from '../../scratch-markdown-milkdown.js';
import { installFocusCandidate, explicitFocusCandidate, focusAudit } from './scratch-code-focus-candidate.js';
const frames = () => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)));
const wait = async (predicate: () => boolean) => { const deadline = performance.now() + 10000; while (!predicate()) { if (performance.now() > deadline) throw Error('Compatibility stage deadline: ' + document.body.dataset['transitionStage']); await new Promise(resolve => setTimeout(resolve, 20)); } };
async function run() {
  let inspect = (): unknown => null; const inputEvents: unknown[] = []; for (const type of ["pointerdown","focusin","compositionstart","compositionupdate","compositionend","beforeinput","input"]) document.addEventListener(type, event => inputEvents.push({type, trusted:event.isTrusted, target:(event.target as HTMLElement)?.className, active:(document.activeElement as HTMLElement)?.className, inputType:(event as InputEvent).inputType}), true);
  const observations: { name: string; ok: boolean; details: unknown }[] = [];
  const check = (name: string, ok: unknown, details: unknown = null) => observations.push({ name, ok: Boolean(ok), details: { oracle: details, state: inspect(), inputEvents: structuredClone(inputEvents) } });
  const field = document.createElement('input'); field.className = 'external-control'; document.body.append(field);
  const primary = document.createElement('main'), peer = document.createElement('main');
  primary.dataset['compat'] = 'primary'; peer.dataset['compat'] = 'peer'; document.body.append(primary, peer);
  const fence = '`'.repeat(3), source = '# Unicode\n\nBefore.\n\n' + fence + 'text\nα😀 Beta\n第二行 café\n' + fence + '\n\nAfter.\n';
  const a = createScratchCrepe({ root: primary, defaultValue: source, featureConfigs: { [CrepeFeature.CodeMirror]: { extensions: [] } } });
  const b = createScratchCrepe({ root: peer, defaultValue: source });
  const controls: ReturnType<typeof installFocusCandidate>[] = [];
  const cm = (root: HTMLElement) => { const el = root.querySelector<HTMLElement>('.cm-editor'); return el ? CodeView.findFromDOM(el) : undefined; };
  let activePrimary = false, activePeer = false;
  try {
    await a.create(); activePrimary = true; await b.create(); activePeer = true;
    const av = a.editor.action(ctx => ctx.get(editorViewCtx)), bv = b.editor.action(ctx => ctx.get(editorViewCtx));
    const codec = a.editor.action(scratchMilkdownCodec);
    av.dom.tabIndex = bv.dom.tabIndex = 0;
    controls.push(installFocusCandidate(av, true), installFocusCandidate(bv, true));
    let code = -1, after = -1;
    av.state.doc.forEach((node, pos) => { if (node.type.name === 'code_block') code = pos; if (node.type.name === 'paragraph') after = pos; });
    if (code < 0 || after <= code) throw Error('Configured compatibility source shape unavailable');
    const original = codec.serialize(av.state.doc), doc = av.state.doc;
inspect = () => { const current=cm(primary), range=document.getSelection();return { stage:document.body.dataset['transitionStage'], active:(document.activeElement as HTMLElement)?.outerHTML.slice(0,500), documentFocus:document.hasFocus(), pmEditable:av.editable, crepeReadonly:a.readonly, cmReadonly:current?.state.facet(CMState.readOnly), cmHasFocus:current?.hasFocus, cmComposing:current?.composing, pmComposing:av.composing, cmText:current?.state.doc.toString(), source:codec.serialize(av.state.doc), original, changedSource:source.replace('α😀 Beta','α😀 Changed Beta'), outer:av.state.selection.toJSON(), inner:current?.state.selection.toJSON(), undo:undoDepth(av.state), redo:redoDepth(av.state), dom:{anchor:range?.anchorOffset,head:range?.focusOffset}, language:primary.querySelector<HTMLInputElement>('.search-input')?.value }; };
    document.body.dataset['transitionStage'] = 'mount'; await wait(() => document.body.dataset['transitionMountDone'] === 'true'); await frames();
    if (!cm(primary) || !cm(peer)) throw Error('Both actual lazy CM instances must mount');
    field.focus();
    const reversed = TextSelection.create(av.state.doc, code + 7, code + 2);
    av.dispatch(av.state.tr.setSelection(reversed)); await frames();
    check('unicode-multiline-background-selection-focus-neutral', document.activeElement === field && av.state.selection === reversed);
    explicitFocusCandidate(av, true, () => av.focus()); await frames();
    check('unicode-multiline-command-current-direction', cm(primary)?.state.selection.main.anchor === 6 && cm(primary)?.state.selection.main.head === 1 && av.state.selection === reversed);
    document.body.dataset['transitionStage'] = 'peer'; await wait(() => document.body.dataset['transitionPeerDone'] === 'true'); await frames();
    const peerFocus = document.activeElement, peerSelection = bv.state.selection;
    const nodeSelection = NodeSelection.create(av.state.doc, code); av.dispatch(av.state.tr.setSelection(nodeSelection)); await frames();
    check('background-whole-node-retains-other-editor', !!cm(peer)?.hasFocus && document.activeElement === peerFocus && bv.state.selection === peerSelection && av.state.selection === nodeSelection && !!primary.querySelector('.milkdown-code-block.selected'));
    const cross = TextSelection.create(av.state.doc, code + 2, after + 2); av.dispatch(av.state.tr.setSelection(cross)); await frames();
    check('cross-node-range-retains-peer-and-exact-kind', document.activeElement === peerFocus && av.state.selection === cross && !primary.querySelector('.milkdown-code-block.selected'));
    field.focus();
    const replacement = codec.parse(source.replace('α😀 Beta', 'α😀 Changed Beta'));
    av.dispatch(av.state.tr.replaceWith(0, av.state.doc.content.size, replacement.content)); await frames();
    const changed = codec.serialize(av.state.doc);
    check('source-replacement-while-away-preserves-focus', document.activeElement === field && changed.includes('α😀 Changed Beta') && cm(primary)?.state.doc.toString() === av.state.doc.nodeAt(code)?.textContent);
    check('source-undo-while-away', undo(av.state, tr => av.dispatch(tr))); await frames();
    check('source-undo-focus-and-source', document.activeElement === field && codec.serialize(av.state.doc) === original);
    check('source-redo-while-away', redo(av.state, tr => av.dispatch(tr))); await frames();
    check('source-redo-focus-and-source', document.activeElement === field && codec.serialize(av.state.doc) === changed);
    // Real control input and real code composition are delivered by the owned driver.
    document.body.dataset['transitionStage'] = 'language'; await wait(() => document.body.dataset['transitionLanguageDone'] === 'true'); await frames();
    const language = primary.querySelector<HTMLInputElement>('.search-input'), languageFocus = document.activeElement;
    check('language-control-owns-focus', !!language && languageFocus === language && language.value === 'text');
    const current = TextSelection.create(av.state.doc, code + 7, code + 2); av.dispatch(av.state.tr.setSelection(current));
    a.setReadonly(true); await frames();
    check('lock-and-background-selection-preserve-language-control', document.activeElement === languageFocus && av.state.selection === current && language?.value === 'text');
    a.setReadonly(false); await frames();
    document.body.dataset['transitionStage'] = 'composition'; await wait(() => document.body.dataset['transitionCompositionDone'] === 'true'); await frames();
    const inner = cm(primary), outer = av.state.selection;
    check('trusted-code-composition-commits', !!inner?.hasFocus && !inner.composing && inner.state.doc.toString() === '漢字α😀 Changed Beta\n第二行 café' && av.state.doc.nodeAt(code)?.textContent === inner.state.doc.toString(), { inner: inner?.state.doc.toString(), outer: av.state.doc.nodeAt(code)?.textContent, selection: outer.toJSON() });
    check('composition-preserves-current-directional-mapping', !!inner && outer instanceof TextSelection && outer.anchor === code + 1 + inner.state.selection.main.anchor && outer.head === code + 1 + inner.state.selection.main.head);
    check('peer-source-unmodified', b.editor.action(scratchMilkdownCodec).serialize(bv.state.doc) === original);
    check('source-doc-replaced-only-by-declared-edit-cases', av.state.doc !== doc);
  } catch (error) { check('structural-exception', false, String(error)); }
  finally {
    if (activePrimary) try { await a.destroy(); } catch (error) { check('primary-destroy', false, String(error)); }
    if (activePeer) try { await b.destroy(); } catch (error) { check('peer-destroy', false, String(error)); }
    for (const control of controls) try { control.dispose(); } catch (error) { check('controller-dispose', false, String(error)); }
    check('all-nodeviews-destroyed-once', focusAudit.created === focusAudit.destroyed, structuredClone(focusAudit));
    check('two-controllers-disposed', focusAudit.disposed === 2);
  }
  return { passed: observations.every(item => item.ok), observations, audit: structuredClone(focusAudit), scope: 'Additional configured public-contract and trusted-input compatibility cases; source edits/Undo are public API operations, not a claim of native TextDocument proof. Remaining native/packaging/full lifecycle gates are separate.' };
}
void run().then(result => { const el = document.createElement('pre'); el.id = 'scratch-result'; el.textContent = JSON.stringify(result); document.body.append(el); });
