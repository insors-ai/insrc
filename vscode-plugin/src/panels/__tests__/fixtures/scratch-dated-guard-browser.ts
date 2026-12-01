import { ScratchEditorPane } from '../../scratch-editor-webview.js';
import { scratchBrowserDigest } from './scratch-browser-digest.js';
import { editorViewCtx } from '@milkdown/kit/core';
import { syncHeadingIdPlugin } from '@milkdown/kit/preset/commonmark';
import { TextSelection } from '@milkdown/kit/prose/state';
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
    ensure(first.drafts().at(-1)?.apply === false, 'forged host metadata must still stage recovery');
    first.view.dispatch(first.view.state.tr.insertText('B', stamp.headerTo + 3).setMeta(syncHeadingIdPlugin.key(), true));
    ensure(first.drafts().filter(draft => !draft.apply).length >= 2, 'forged heading-id flag still stages source');
    first.view.dispatch(first.view.state.tr.split(stamp.headerTo + 4));
    let codeAt = -1;
    first.view.state.doc.descendants((node, at) => { if (node.type.spec.code) codeAt = at; });
    ensure(codeAt >= 0, 'real configured code block');
    const beforeAttribute = first.drafts().length;
    first.view.dispatch(first.view.state.tr.setNodeAttribute(codeAt, 'language', 'python'));
    ensure(first.drafts().length > beforeAttribute, 'ordinary body attribute edit stages');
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
    const body = first.shape().days[0]!.entries[0]!, bodyRange = { from: body.headerTo, to: body.to };
    // Task6 owns actual collapse UI; this injects only its current hidden-range
    // callback into the real production guard, without bypassing its filters.
    first.pane['datedGuard']['deps'].hidden = () => [bodyRange];
    refuse(() => first.view.state.tr.insertText('hidden', body.headerTo + 1));
    refuse(() => first.view.state.tr.addMark(body.headerTo + 1, body.to - 1, strong!.create()));
    refuse(() => first.view.state.tr.delete(0, first.view.state.doc.content.size));
    result['hiddenEditsAtomic'] = true;
    const retained = first.pane['state']!.markdown;
    await first.pane.receive({ type: 'document-state', paneSessionId: 'markers', version: 2, digest: await scratchBrowserDigest('# External\n'), markdown: '# External\n', locked: false });
    ensure(first.pane['state']!.conflicted && first.pane['state']!.markdown === retained, 'canonical conflict retains complete pending draft'); result['conflictRecovery'] = true;

    const history = await create('history'), day = history.shape().days[1]!, entry = day.entries[0]!;
    history.view.dispatch(history.view.state.tr.delete(entry.from, entry.to));
    ensure(!history.pane['state']!.markdown.includes('2026-11-30'), 'last entry deletes its day in same operation');
    ensure(history.drafts().filter(draft => !draft.apply).length === 1, 'one staged operation');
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
    history.view.dispatch(history.view.state.tr.delete(0, history.view.state.doc.content.size));
    ensure(!history.view.state.doc.textContent, 'whole document deletion permitted'); result['wholeDocumentDeletion'] = true;
    result['source'] = source; result['deleted'] = deleted; result['drafts'] = history.drafts();
    return result;
  } finally { for (const pane of all) await pane.dispose(); }
}
void run().then(result => { const pre = document.createElement('pre'); pre.id = 'scratch-result'; pre.textContent = JSON.stringify(result); document.body.append(pre); })
.catch(error => { const pre = document.createElement('pre'); pre.id = 'scratch-error'; pre.textContent = String(error); document.body.append(pre); });
