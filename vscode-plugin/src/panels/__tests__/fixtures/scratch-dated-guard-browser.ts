import { ScratchEditorPane } from './scratch-pane-fixture.js';
import { scratchBrowserDigest } from './scratch-browser-digest.js';
import { editorViewCtx } from '@milkdown/kit/core';
import { syncHeadingIdPlugin } from '@milkdown/kit/preset/commonmark';
import { EditorView as CodeView } from '@codemirror/view';
import { Plugin, TextSelection } from '@milkdown/kit/prose/state';
import { SCRATCH_HOST_TRANSACTION, scratchMilkdownCodec } from '../../scratch-markdown-milkdown.js';
import { checkScratchMarkdownEdit } from '../../scratch-markdown.js';
import type { EditorView } from '@milkdown/kit/prose/view';
import type { ScratchEditorToHost, ScratchDraftProposal } from '../../scratch-editor-protocol.js';
const source = '# Title\n\n## 2026-12-01\n\n### 2026-12-01T20:15:00.000+05:30\n\nBody\n\n```js\nconst value = 1;\n```\n\n## 2026-11-30\n\n### 2026-11-30T20:15:00.000+05:30\n\nOlder\n\n## Undated\n\nLegacy\n';
const ensure = (value: unknown, message: string) => { if (!value) throw new Error(message); };
async function wait(predicate: () => boolean, label: string) { for (let n = 0; n < 1000 && !predicate(); n++) await new Promise(resolve => setTimeout(resolve, 10)); ensure(predicate(), label); }
async function run() {
  const all: ScratchEditorPane[] = [];
  async function create(id: string) {
    const root = document.createElement('main'); document.body.append(root); const sent: ScratchEditorToHost[] = [];
    const pane = new ScratchEditorPane(root, { paneSessionId: id, post: message => sent.push(message) }); all.push(pane);
    await pane.receive({ type: 'document-state', paneSessionId: id, version: 1, digest: await scratchBrowserDigest(source), markdown: source, locked: false });
    await wait(() => !!pane['dated'].state.shape, 'initial projection');
    let view!: EditorView; pane['crepe']!.editor.action(ctx => { view = ctx.get(editorViewCtx); });
    const shape = () => { const shape = pane['dated'].state.shape; ensure(shape?.kind === 'dated', 'dated shape'); if (shape?.kind !== 'dated') throw new Error('shape'); return shape; };
    const drafts = () => sent.filter((message): message is ScratchDraftProposal => message.type === 'draft');
    return { root, pane, sent, view, shape, drafts };
  }
  const result: Record<string, unknown> = {};
  try {
    const first = await create('markers'), stamp = first.shape().days[0]!.entries[0]!, original = first.view.state.doc;
    const refuse = (build: () => ReturnType<typeof first.view.state.tr.setMeta>) => {
      const doc = first.view.state.doc, drafts = first.drafts().length;
      first.view.dispatch(build()); ensure(first.view.state.doc === doc && first.drafts().length === drafts, 'marker transaction refused before staging');
    };
    refuse(() => first.view.state.tr.insertText('x', stamp.from + 2));
    refuse(() => first.view.state.tr.insertText('x', stamp.from + 2).setMeta(SCRATCH_HOST_TRANSACTION, true));
    refuse(() => first.view.state.tr.insertText('x', stamp.from + 2).setMeta('appendedTransaction', first.view.state.tr.setMeta(SCRATCH_HOST_TRANSACTION, true)));
    refuse(() => first.view.state.tr.insertText('x', stamp.from + 2).setMeta('insrcDatedAction', true).setMeta('history$', {}));
    const strong = first.view.state.schema.marks['strong']; ensure(strong, 'strong mark');
    refuse(() => first.view.state.tr.addMark(stamp.from + 1, stamp.headerTo - 1, strong!.create()));
    refuse(() => first.view.state.tr.delete(stamp.headerTo - 1, stamp.headerTo + 1));
    ensure(first.view.state.doc === original, 'all refused doc identity exact'); result['partialAndForgedRefused'] = true;
    const beforeSelection = first.drafts().length;
    first.view.dispatch(first.view.state.tr.setSelection(TextSelection.create(first.view.state.doc, stamp.headerTo + 2)));
    ensure(first.drafts().length === beforeSelection, 'selection does not stage'); result['selectionNoop'] = true;
    first.view.dispatch(first.view.state.tr.insertText('A', stamp.headerTo + 2).setMeta(SCRATCH_HOST_TRANSACTION, true));
    ensure(first.pane['state']!.draftSeq===1&&first.pane['state']!.capturePendingJournal()?.frames.length===1&&first.drafts().length===0,'forged host metadata must reserve recovery steps without eager Markdown');
    first.view.dispatch(first.view.state.tr.insertText('B', stamp.headerTo + 3).setMeta(syncHeadingIdPlugin.key(), true));
    ensure(first.pane['state']!.draftSeq===2&&first.pane['state']!.capturePendingJournal()?.frames.length===2,'forged heading-id flag still reserves source');
    first.view.dispatch(first.view.state.tr.split(stamp.headerTo + 4));
    let codeAt = -1;
    first.view.state.doc.descendants((node, at) => { if (node.type.spec.code) codeAt = at; });
    ensure(codeAt >= 0, 'real configured code block');
    const beforeAttribute = first.pane['state']!.draftSeq;
    first.view.dispatch(first.view.state.tr.setNodeAttribute(codeAt, 'language', 'python'));
    ensure(first.pane['state']!.draftSeq===beforeAttribute+1,'ordinary body attribute edit reserves a journal frame');
    first.view.dom.dispatchEvent(new CompositionEvent('compositionstart', { bubbles: true, data: '' }));
    ensure(first.view.composing, 'actual PM composition');
    first.view.dispatch(first.view.state.tr.insertText('ime', stamp.headerTo + 2));
    refuse(() => first.view.state.tr.insertText('x', stamp.from + 2));
    first.view.dom.dispatchEvent(new CompositionEvent('compositionend', { bubbles: true, data: 'ime' }));
    await wait(() => first.drafts().some(draft => draft.apply), 'real renderer proof completes');
    ensure(first.pane['state']!.markdown.includes('### 2026-12-01T20:15:00.000+05:30'), 'original creation stamp');
    ensure(first.sent.some(message => message.type === 'validate-draft'), 'independent host proof preparation retained');
    result['bodyEnterImeAndProof'] = true;
    await wait(() => !!first.pane['dated'].state.shape, 'edited projection');
    const body = first.shape().days[0]!.entries[0]!;
    ensure(first.pane['datedHidden'].hide(first.shape().days[0]!.day), 'production current-document hidden ranges');
    refuse(() => first.view.state.tr.insertText('hidden', body.headerTo + 1));
    refuse(() => first.view.state.tr.addMark(body.headerTo + 1, body.to - 1, strong!.create()));
    refuse(() => first.view.state.tr.delete(0, first.view.state.doc.content.size));
    result['hiddenEditsAtomic'] = true;
    await wait(() => !!first.root.querySelector('.cm-editor'), 'actual code editor mounted');
    const codeView = CodeView.findFromDOM(first.root.querySelector('.cm-editor')!); ensure(codeView, 'public code view');
    const codeBefore = codeView!.state.doc.toString(), docBeforeCode = first.view.state.doc, countBeforeCode = first.drafts().length;
    first.root.querySelector('.scratch-status')!.textContent = '';
    codeView!.focus(); ensure(codeView!.hasFocus, 'actual focused CM forwarding');
    codeView!.dispatch({ changes: { from: 0, insert: 'UNSEEN' } });
    await new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)));
    ensure(first.view.state.doc === docBeforeCode && first.drafts().length === countBeforeCode, 'hidden CM cannot stage source');
    ensure(first.root.querySelector('.scratch-status')?.textContent?.includes('Expand the day'), 'real hidden CM rejection observed');
    ensure(codeView!.state.doc.toString() === codeBefore, 'hidden CM resynchronizes after source refusal');
    result['hiddenCodeResynchronized'] = true;

    const retained = first.pane['state']!.markdown;
    await first.pane.receive({ type: 'document-state', paneSessionId: 'markers', version: 2, digest: await scratchBrowserDigest('# External\n'), markdown: '# External\n', locked: false });
    ensure(first.pane['state']!.conflicted && first.pane['state']!.markdown === retained, 'canonical conflict retains complete pending draft'); result['conflictRecovery'] = true;

    const history = await create('history'), day = history.shape().days[1]!, entry = day.entries[0]!;
    history.view.dispatch(history.view.state.tr.setSelection(TextSelection.create(history.view.state.doc, entry.from + 1, entry.to - 1)));
    history.view.dispatch(history.view.state.tr.deleteSelection());
    ensure(!history.pane['crepe']!.getMarkdown().includes('2026-11-30'), 'last entry deletes its day in same operation');
    ensure(history.pane['state']!.draftSeq===1&&history.pane['state']!.capturePendingJournal()?.frames.length===1,'one reserved operation containing the complete deletion');
    await wait(() => history.drafts().some(draft => draft.apply), 'deletion renderer proof');
    const proposal = history.drafts().find(draft => draft.apply)!;
    const deleted = proposal.markdown;
    history.pane['crepe']!.editor.action(ctx => { ensure(checkScratchMarkdownEdit(source, deleted, scratchMilkdownCodec(ctx), history.view.state.doc).allowed, 'independent configured source admission'); });
    await history.pane.receive({ type: 'apply-ack', paneSessionId: 'history', draftSeq: proposal.draftSeq, editId: proposal.editId, version: 2, digest: await scratchBrowserDigest(deleted), markdown: deleted });
    const beforeNative = history.drafts().length;
    // Native undo/redo are authoritative document-state deliveries; the rich
    // pane has no PM history plugin. Full trusted host qualification is task10.
    await history.pane.receive({ type: 'document-state', paneSessionId: 'history', version: 3, digest: await scratchBrowserDigest(source), markdown: source, locked: false });
    ensure(history.pane['state']!.markdown === source, 'native canonical inverse source exact');
    await history.pane.receive({ type: 'document-state', paneSessionId: 'history', version: 4, digest: await scratchBrowserDigest(deleted), markdown: deleted, locked: false });
    ensure(history.pane['state']!.markdown === deleted && history.drafts().length === beforeNative, 'native redo exact no restage');
    result['wholeEntryCanonicalUndoRedo'] = true;
    await wait(() => !!history.pane['dated'].state.shape, 'redo projection');
    history.view.dispatch(history.view.state.tr.setSelection(TextSelection.create(history.view.state.doc, 1, history.view.state.doc.content.size - 1)));
    history.view.dispatch(history.view.state.tr.deleteSelection());
    ensure(!history.view.state.doc.textContent, 'whole document deletion permitted'); result['wholeDocumentDeletion'] = true;
    const appended = await create('appended'); let injected = false;
    appended.view.updateState(appended.view.state.reconfigure({ plugins: [...appended.view.state.plugins, new Plugin({
      appendTransaction: (transactions, _old, state) => {
        const genuine = transactions.find(tr => tr.getMeta(SCRATCH_HOST_TRANSACTION));
        if (injected || !genuine) return null; injected = true;
        let at = -1; state.doc.descendants((node, pos) => { if (at < 0 && node.type.name === 'paragraph') at = pos + 1; });
        return state.tr.insertText('appended-source-proof', at).setMeta('appendedTransaction', genuine);
      },
    })] }));
    const external = source.replace('Legacy', 'Externally delivered legacy');
    await appended.pane.receive({ type: 'document-state', paneSessionId: 'appended', version: 2, digest: await scratchBrowserDigest(external), markdown: external, locked: false });
    ensure(injected&&appended.pane['state']!.hasPending&&appended.pane['state']!.pendingDoc===appended.view.state.doc&&appended.pane['crepe']!.getMarkdown().includes('appended-source-proof'),'genuine-root appended source must reserve its own bounded recovery identity');
    await wait(() => appended.drafts().some(draft => draft.apply), 'appended source independently validates');
    ensure(appended.sent.some(message => message.type === 'validate-draft'), 'appended source host preparation');
    result['genuineRootAppendProved'] = true;
    const sibling = await create('sibling');
    const retainedAppended = appended.pane['state']!.markdown;
    const concurrent = external.replace('Older', 'Concurrent older');
    await appended.pane.receive({ type: 'document-state', paneSessionId: 'appended', version: 3, digest: await scratchBrowserDigest(concurrent), markdown: concurrent, locked: false });
    await sibling.pane.receive({ type: 'document-state', paneSessionId: 'sibling', version: 3, digest: await scratchBrowserDigest(concurrent), markdown: concurrent, locked: false });
    ensure(appended.pane['state']!.conflicted && appended.pane['state']!.markdown === retainedAppended, 'pending sibling conflict retains whole draft');
    ensure(sibling.pane['state']!.markdown === concurrent && !sibling.drafts().length, 'clean sibling receives canonical source independently');
    ensure(!sibling.pane['state']!.hasPending, 'clean sibling remains current');
    ensure(sibling.root.querySelector('h3')?.textContent === '2026-12-01T20:15:00.000+05:30', 'canonical timestamp remains visible');
    ensure(sibling.root.querySelector('h3')?.getBoundingClientRect().height, 'timestamp rendered');
    const { projectScratchFind, mapScratchFindRange } = await import('../../scratch-find.js');
    const findDoc = sibling.view.state.doc;
    const find = await projectScratchFind(findDoc, { current: () => sibling.view.state.doc === findDoc });
    const offset = find.text.indexOf('2026-12-01T20:15:00.000+05:30');
    const range = mapScratchFindRange(find, { from: offset, to: offset + 29 });
    ensure(range?.length === 1 && sibling.view.state.doc.textBetween(range[0]!.from, range[0]!.to) === '2026-12-01T20:15:00.000+05:30', 'canonical Find offsets remain exact');
    result['crossPaneVisibilityAndFind'] = true;
    result['source'] = source; result['deleted'] = deleted; result['drafts'] = history.drafts();
    return result;
  } finally { for (const pane of all) await pane.dispose(); }
}
void run().then(result => { const pre = document.createElement('pre'); pre.id = 'scratch-result'; pre.textContent = JSON.stringify(result); document.body.append(pre); })
.catch(error => { const pre = document.createElement('pre'); pre.id = 'scratch-error'; pre.textContent = String(error); document.body.append(pre); });
