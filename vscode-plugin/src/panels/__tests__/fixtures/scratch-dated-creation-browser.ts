import { ScratchEditorPane } from './scratch-pane-fixture.js';
import { scratchBrowserDigest } from './scratch-browser-digest.js';
import { editorViewCtx } from '@milkdown/kit/core';
import type { EditorView } from '@milkdown/kit/prose/view';
import type { ScratchEditorToHost, ScratchDraftProposal } from '../../scratch-editor-protocol.js';
import { checkScratchMarkdown, scratchSourceCodec } from '../../scratch-markdown.js';
const ensure = (value: unknown, message: string) => { if (!value) throw new Error(message); };
async function wait(predicate: () => boolean, message: string) { for (let n = 0; n < 1000 && !predicate(); n++) await new Promise(resolve => setTimeout(resolve, 10)); ensure(predicate(), message); }
async function run() {
 const panes: ScratchEditorPane[] = [];
 async function make(id: string, source: string, locked = false) {
  const root = document.createElement('main'); document.body.append(root); const frames: ScratchEditorToHost[] = []; let pane!: ScratchEditorPane;
  pane = new ScratchEditorPane(root, { paneSessionId: id, post: message => {
   frames.push(message);
   if (message.type === 'lock') queueMicrotask(() => { void pane.receive({ type: 'lock-state', paneSessionId: id, requestId: message.requestId, locked: message.locked, success: true, message: '' }); });
  } }); panes.push(pane);
  await pane.receive({ type: 'document-state', paneSessionId: id, version: 1, digest: await scratchBrowserDigest(source), markdown: source, locked });
  await wait(() => !!pane['dated'].state.shape, 'current projection missing');
  const view: EditorView = pane['crepe']!.editor.action(ctx => ctx.get(editorViewCtx));
  const proposals = () => frames.filter((m): m is ScratchDraftProposal => m.type === 'draft' && m.apply);
  const drafts = () => frames.filter(m => m.type === 'draft' && !m.apply);
  let version = 1;
  const ack = async (draft: ScratchDraftProposal) => { ensure(checkScratchMarkdown(draft.markdown, scratchSourceCodec).allowed, 'independent source admission'); await pane.receive({type:'apply-ack',paneSessionId:id,draftSeq:draft.draftSeq,editId:draft.editId,version:++version,digest:await scratchBrowserDigest(draft.markdown),markdown:draft.markdown}); };
  return { root, pane, view, frames, proposals, drafts, ack, button: root.querySelector<HTMLButtonElement>('.scratch-new-entry')!, external: async (markdown: string) => pane.receive({type:'document-state',paneSessionId:id,version:++version,digest:await scratchBrowserDigest(markdown),markdown,locked:false}) };
 }
 try {
  const h = await make('creation_locked', '# Title\n\n_legacy 🧪_\n', true), original = h.pane['state']!.snapshot.markdown;
  ensure(h.button.getAttribute('aria-label') === 'New dated entry' && h.button.type === 'button' && h.button.closest('nav') && h.root.querySelectorAll('.scratch-new-entry').length === 1 && h.button.querySelector('svg[data-icon=plus]'), 'one top-right accessible new-entry button');
  h.button.click(); h.button.click();
  await wait(() => h.proposals().length === 1, 'creation proof did not finish: ' + h.root.querySelector('.scratch-status')?.textContent);
  const created = h.proposals()[0]!, stamp = /### ([^\n]+)/.exec(created.markdown)?.[1];
  ensure(created.markdown.startsWith('# Title\n\n## ') && created.markdown.includes('\n<br />\n\n## Undated') && created.markdown.endsWith('\n\n_legacy 🧪_\n'), 'legacy bytes and real empty body');
  ensure(h.drafts().length === 1 && h.pane['creating'] && h.pane['crepe']!.readonly, 'one atomic source event frozen until ack');
  const doc = h.view.state.doc, count = h.drafts().length;
  h.view.dispatch(h.view.state.tr.insertText('too early', h.view.state.selection.from));
  ensure(h.view.state.doc === doc && h.drafts().length === count, 'immediate typing cannot merge creation');
  await h.ack(created); await wait(() => !h.pane['creating'], 'creation remained frozen');
  ensure(!h.pane['locked'] && !h.pane['crepe']!.readonly && h.view.state.selection.$from.parent.type.name === 'paragraph' && h.view.state.selection.$from.parent.childCount === 0 && h.view.hasFocus(), 'confirmed empty body focused and editable');
  h.view.dispatch(h.view.state.tr.insertText('typed after confirmation'));
  await wait(() => h.proposals().length === 2, 'body typing proof');
  const typed = h.proposals()[1]!; ensure(typed.markdown.includes(stamp!) && !typed.markdown.includes('<br />'), 'normal body edit preserves timestamp');
  await h.ack(typed); const beforeHistory = h.drafts().length;
  await h.external(created.markdown); ensure(h.pane['state']!.markdown === created.markdown, 'native typing Undo delivery restores empty entry');
  await h.external(original); ensure(h.pane['state']!.markdown === original, 'native creation Undo delivery exact original');
  await h.external(created.markdown); ensure(h.pane['state']!.markdown === created.markdown && h.drafts().length === beforeHistory, 'Redo delivery same stamp without restaging');
  ensure(h.frames.every(m => !['save', 'send-selection'].includes(m.type)), 'no automatic Save or Send');
  const empty = await make('creation_empty', ''); empty.button.click(); await wait(() => empty.proposals().length === 1, 'empty creation');
  ensure(!empty.proposals()[0]!.markdown.includes('Undated'), 'empty note has no persisted legacy block'); await empty.ack(empty.proposals()[0]!); await wait(() => !empty.pane['creating'], 'empty focus');
  await wait(() => !!empty.pane['dated'].state.shape, 'empty created projection');
  empty.view.dom.dispatchEvent(new CompositionEvent('compositionstart', { bubbles: true, data: '' })); ensure(empty.view.composing, 'real PM composition');
  empty.button.click(); await new Promise(resolve => setTimeout(resolve, 30)); ensure(empty.proposals().length === 1 && !empty.pane['creating'], 'IME creation refused');
  empty.view.dom.dispatchEvent(new CompositionEvent('compositionend', { bubbles: true, data: '' }));
  const stale = await make('creation_stale', '# Stale\n'); const newerDigest = await scratchBrowserDigest('# Newer\n'); const making = stale.pane['createEntry']();
  await stale.pane.receive({type:'document-state',paneSessionId:'creation_stale',version:2,digest:newerDigest,markdown:'# Newer\n',locked:false}); await making;
  ensure(stale.drafts().length === 0 && stale.pane['state']!.markdown === '# Newer\n', 'external pre-dispatch source abort');
  const refused = await make('creation_refused', '# Refusal\n'); refused.button.click(); await wait(() => refused.proposals().length === 1, 'refusal proposal');
  const rejected = refused.proposals()[0]!;
  await refused.pane.receive({type:'conflict',paneSessionId:'creation_refused',draftSeq:rejected.draftSeq,message:'qualification refusal'});
  await wait(() => !refused.pane['creating'], 'refused creation released');
  ensure(refused.pane['state']!.snapshot.markdown === '# Refusal\n' && refused.pane['state']!.markdown === rejected.markdown && refused.pane['state']!.capturePendingJournal()?.throughSeq===rejected.draftSeq, 'complete rejected journal retained');
  ensure(refused.pane['retainedDraft'].hidden,'failure does not expose an older Markdown checkpoint as recovery');refused.pane['recoveryMarkdown'].click();await wait(()=>!refused.pane['retainedDraft'].hidden,'explicit current rejected recovery');
  ensure(refused.pane['retainedDraft'].value===refused.pane['crepe']!.getMarkdown(),'complete rejected current Doc recovered');
  const typedLegacy=await make('creation_typed_legacy','# Title\n');
  typedLegacy.view.dispatch(typedLegacy.view.state.tr.insert(typedLegacy.view.state.doc.content.size,typedLegacy.view.state.schema.nodes['paragraph']!.create(null,typedLegacy.view.state.schema.text('Typed legacy body.'))));
  typedLegacy.button.click();await wait(()=>typedLegacy.proposals().length===1,'creation first flushes uncompiled legacy typing');await typedLegacy.ack(typedLegacy.proposals()[0]!);
  await wait(()=>typedLegacy.proposals().length===2,'creation after confirmed legacy typing');const kept=typedLegacy.proposals()[1]!;ensure(kept.markdown.includes('## Undated')&&kept.markdown.includes('Typed legacy body.'),'fresh creation classification preserves new legacy text');await typedLegacy.ack(kept);await wait(()=>!typedLegacy.pane['creating'],'typed legacy creation confirmed');
  return { toolbarIconCreation: true, legacySourceAndHistoryDelivery: true, confirmationFreeze: true, emptyAndIme: true, externalAndRefusal: true, noSaveSend: true, stamp };
 } finally { for (const pane of panes) await pane.dispose(); }
}
void run().then(value => { const pre = document.createElement('pre'); pre.id = 'scratch-result'; pre.textContent = JSON.stringify(value); document.body.append(pre); }).catch(error => { const pre = document.createElement('pre'); pre.id = 'scratch-error'; pre.textContent = String(error) + '\n' + (error instanceof Error ? error.stack : ''); document.body.append(pre); });
