/** Additional compatibility cases; separate from the invariant three-way causal core. */
import { CrepeFeature } from '@milkdown/crepe';
import { editorViewCtx } from '@milkdown/kit/core';
import { NodeSelection, TextSelection } from '@milkdown/kit/prose/state';
import { undo, redo, undoDepth } from '@milkdown/kit/prose/history';
import { EditorState as CMState } from '@codemirror/state';
import { EditorView as CodeView } from '@codemirror/view';
import { createScratchCodeMode } from '../../scratch-code-mode.js';
import { createScratchCrepe } from '../../scratch-editor-webview.js';
import { scratchMilkdownCodec } from '../../scratch-markdown-milkdown.js';
import { installFocusCandidate, explicitFocusCandidate, focusAudit } from './scratch-code-focus-candidate.js';
const frames = () => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)));
const wait = async (predicate: () => boolean) => { const deadline = performance.now() + 10000; while (!predicate()) { if (performance.now() > deadline) throw Error('Compatibility stage deadline: ' + document.body.dataset['transitionStage']); await new Promise(resolve => setTimeout(resolve, 20)); } };
async function run() {
  const observations: { name: string; ok: boolean; details: unknown }[] = [];
  let snapshot = (): unknown => null;
  const check = (name: string, ok: unknown, details: unknown = null) => observations.push({ name, ok: Boolean(ok), details: { expected: details, actual: snapshot() } });
  const compositionEvents: { type: string; trusted: boolean; target: string }[] = [];
  for (const type of ['compositionstart','compositionupdate','compositionend']) document.addEventListener(type, event => compositionEvents.push({ type, trusted: event.isTrusted, target: (event.target as HTMLElement)?.className ?? '' }), true);
  const field = document.createElement('input'); field.className = 'external-control'; document.body.append(field);
  const primary = document.createElement('main'), peer = document.createElement('main');
  primary.dataset['compat'] = 'primary'; peer.dataset['compat'] = 'peer'; document.body.append(primary, peer);
  const fence = '`'.repeat(3), source = '# Unicode\n\nBefore.\n\n' + fence + 'text\nα😀 Beta\n第二行 café\n' + fence + '\n\nAfter.\n';
  const primaryMode = createScratchCodeMode(), peerMode = createScratchCodeMode();
  const a = createScratchCrepe({ root: primary, defaultValue: source, featureConfigs: { [CrepeFeature.CodeMirror]: { extensions: [primaryMode.extension] } } });
  const b = createScratchCrepe({ root: peer, defaultValue: source, featureConfigs: { [CrepeFeature.CodeMirror]: { extensions: [peerMode.extension] } } });
  a.editor.use(primaryMode.plugin); b.editor.use(peerMode.plugin);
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
    snapshot = () => ({ active: (document.activeElement as HTMLElement)?.className, source: codec.serialize(av.state.doc), outer: av.state.selection.toJSON(), inner: cm(primary)?.state.selection.toJSON(), pmEditable: av.editable, cmReadonly: cm(primary)?.state.facet(CMState.readOnly), compositionEvents: structuredClone(compositionEvents) });
    document.body.dataset['transitionStage'] = 'mount'; await wait(() => document.body.dataset['transitionMountDone'] === 'true'); await frames();
    if (!cm(primary) || !cm(peer)) throw Error('Both actual lazy CM instances must mount');
    check('mount-setup-preserves-source', codec.serialize(av.state.doc) === original && av.state.doc === doc);
    check('mount-setup-has-no-history-edit', undoDepth(av.state) === 0);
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
    const beforeReplacement = codec.serialize(av.state.doc);
    check('pre-replacement-source-checkpoint', beforeReplacement === original);
    const replacement = codec.parse(source.replace('α😀 Beta', 'α😀 Changed Beta'));
    av.dispatch(av.state.tr.replaceWith(0, av.state.doc.content.size, replacement.content)); await frames();
    const changed = codec.serialize(av.state.doc);
    check('source-replacement-while-away-preserves-focus', document.activeElement === field && changed.includes('α😀 Changed Beta') && cm(primary)?.state.doc.toString() === av.state.doc.nodeAt(code)?.textContent);
    check('source-undo-while-away', undo(av.state, tr => av.dispatch(tr))); await frames();
    check('source-undo-preserves-external-focus', document.activeElement === field, { externalFocus: true });
    check('library-undo-restores-actual-checkpoint', codec.serialize(av.state.doc) === beforeReplacement, beforeReplacement);
    check('source-redo-while-away', redo(av.state, tr => av.dispatch(tr))); await frames();
    check('source-redo-focus-and-source', document.activeElement === field && codec.serialize(av.state.doc) === changed);
    // Real control input and real code composition are delivered by the owned driver.
    document.body.dataset['transitionStage'] = 'language'; await wait(() => document.body.dataset['transitionLanguageDone'] === 'true'); await frames();
    const language = primary.querySelector<HTMLInputElement>('.search-input'), languageFocus = document.activeElement;
    check('language-control-owns-focus', !!language && languageFocus === language && language.value === 'text');
    const current = TextSelection.create(av.state.doc, code + 7, code + 2); av.dispatch(av.state.tr.setSelection(current));
    a.setReadonly(true); await frames();
    check('lock-and-background-selection-preserve-language-control', document.activeElement === languageFocus && av.state.selection === current && language?.value === 'text');
    check('locked-code-is-readonly', cm(primary)?.state.facet(CMState.readOnly) === true && av.editable === false);
    a.setReadonly(false); await frames();
    check('unlocked-code-is-editable', cm(primary)?.state.facet(CMState.readOnly) === false && av.editable === true);
    document.body.dataset['transitionStage'] = 'composition'; await wait(() => document.body.dataset['transitionCompositionDone'] === 'true'); await frames();
    const inner = cm(primary), outer = av.state.selection;
    check('trusted-code-composition-target', !!inner?.hasFocus);
    check('trusted-code-composition-events', ['compositionstart','compositionupdate'].every(type => compositionEvents.some(event => event.type === type && event.trusted && event.target.includes('cm-content'))) && compositionEvents.some(event => event.type === 'compositionend' && event.target.includes('cm-content')));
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
  return { passed: observations.every(item => item.ok), observations, audit: structuredClone(focusAudit), scope: 'Additional configured public-contract and trusted-input compatibility cases; source edits/Undo are explicitly library-contract operations, not native TextDocument proof. Effective editability is captured; actual production lock/history is a separate mandatory native case. Remaining native/packaging/full lifecycle gates are separate.' };
}
void run().then(result => { const el = document.createElement('pre'); el.id = 'scratch-result'; el.textContent = JSON.stringify(result); document.body.append(el); });
