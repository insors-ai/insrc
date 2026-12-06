import { ScratchRecoveryAssembly, scratchRecoveryPackets, type ScratchRecoveryPacket } from './scratch-recovery-transfer.js';
import { createScratchBrowserCompiler, recoverScratchDurableJournal, type ScratchCompileClient } from './scratch-compile-client.js';
/** Local-only Milkdown pane and document bridge. No note opens on import. */
import { Crepe, CrepeFeature, type CrepeConfig } from '@milkdown/crepe';
import '@milkdown/crepe/theme/common/style.css';
import '@milkdown/crepe/theme/classic.css';
import './scratch-editor.css';
import { scratchCaret } from './scratch-caret.js';
import { configureScratchCodeMode } from './scratch-code-mode.js';
import { attachScratchCodeFocus, focusScratchCode } from './scratch-code-focus.js';

/** Do not expose library AI, even if another caller passes feature overrides.
 * Construction alone never creates an editor or starts a network operation. */
export function createScratchCrepe(config: CrepeConfig): Crepe {
  const mode = configureScratchCodeMode(config);
  const crepe = new Crepe({ ...mode.config, features: { ...config.features, [CrepeFeature.AI]: false } });
  crepe.editor.use(mode.plugin).use(scratchCaret);
  crepe.editor.config(configureScratchSchema);
  attachScratchCodeFocus(crepe);
  return crepe;
}

import { editorViewCtx, schemaCtx } from '@milkdown/kit/core';
import { Fragment, Slice } from '@milkdown/kit/prose/model';
import { TextSelection, type Transaction } from '@milkdown/kit/prose/state';
import type { Node as ProseNode } from '@milkdown/kit/prose/model';
import { $view, $prose } from '@milkdown/kit/utils';
import { imageSchema } from '@milkdown/kit/preset/commonmark';
import { inlineImageView } from '@milkdown/kit/component/image-inline';
import { imageBlockConfig, imageBlockView, imageBlockSchema } from '@milkdown/kit/component/image-block';
import { uploadConfig } from '@milkdown/kit/plugin/upload';
import { history } from '@milkdown/kit/plugin/history';
import { parseScratchEditorMessage, parseScratchHostMessage, scratchEditId, type ScratchEditorToHost, type ScratchSelectionSend } from './scratch-editor-protocol.js';
import { ScratchRendererState } from './scratch-editor-state.js';
import { checkScratchMarkdown } from './scratch-markdown.js';
import { observeScratchMarkdown, scratchMilkdownCodec, SCRATCH_HOST_TRANSACTION } from './scratch-markdown-milkdown.js';
import { createScratchBrowserValidator, type ScratchValidator, type ScratchValidationTicket } from './scratch-validation-client.js';
import { ScratchActionFlush } from './scratch-action-flush.js';
import { configureScratchSchema, scratchJournalCodecFingerprint } from './scratch-markdown-codec.js';
import { sameScratchJournalIdentity, type ScratchJournalCapability, type ScratchJournalHeader } from './scratch-pending-journal.js';
import { ScratchFindSession, createScratchFindWorker } from './scratch-find-client.js';
import { ScratchFindView } from './scratch-find-view.js';
import { ScratchFindBar } from './scratch-find-bar.js';
import { scratchIcon, setScratchIcon } from './scratch-icons.js';
import { ScratchDatedProjection } from './scratch-dated-projection.js';
import { ScratchDatedCreation } from './scratch-dated-creation.js';
import { captureScratchDatedStamp } from './scratch-dated-model.js';
import { ScratchDatedGuard } from './scratch-dated-guard.js';
import { ScratchDatedView } from './scratch-dated-view.js';
import { extractScratchVisibleSelection, scratchRangeTouchesDate, scratchSelectionInDate } from './scratch-visible-selection.js';
import {sameScratchDateLabels,type ScratchDateLabelProjection} from './scratch-date-labels.js';
import { ScratchDatedHiddenRanges } from './scratch-dated-hidden.js';

export interface ScratchPaneOptions {
  readonly paneSessionId: string;
  readonly post: (message: ScratchEditorToHost) => void;
}
/** One rich pane. Native document/persistence/composer operations stay in the
 * host. This adapter never writes a file and never submits a chat message. */
export class ScratchEditorPane {
  private readonly toolbar: HTMLElement;
  private readonly editorRoot: HTMLElement;
  private readonly status: HTMLElement;
  private readonly dayStatus: HTMLElement;
  private readonly scrollport: HTMLElement;
  private readonly messages: HTMLElement;
  private readonly toggle: HTMLButtonElement;
  private readonly fallback: HTMLButtonElement;
  private readonly recoveryMarkdown: HTMLButtonElement;
  private readonly recoveryPlain: HTMLButtonElement;
  private readonly recoveryActions: HTMLElement;
  private readonly recoveryNotice: HTMLElement;
  private retainingDraft = false;
  private recoveryTransfer: {requestId:string;assembly:ScratchRecoveryAssembly;timer:ReturnType<typeof setTimeout>;compiler?:ScratchCompileClient|undefined;cancelled:boolean}|undefined;
  private localRecovery: ScratchCompileClient | undefined;
  private readonly send: HTMLButtonElement;
  private readonly newEntry: HTMLButtonElement;
  private creating = false;
  private sourceEpoch = 0;
  private compiler:ScratchCompileClient|undefined;
  private compilerEpochReady:Promise<void>=Promise.resolve();
  private journalCapability:ScratchJournalCapability|undefined;
  private capabilityWait:{fingerprint:string;resolve:(value:ScratchJournalCapability)=>void;reject:(error:Error)=>void;timer:ReturnType<typeof setTimeout>}|undefined;
  private journalWait:{header:ScratchJournalHeader;resolve:()=>void;reject:(error:Error)=>void;timer:ReturnType<typeof setTimeout>}|undefined;
  private journalReceiptTimer:ReturnType<typeof setTimeout>|undefined;
  private readonly journalSent=new Map<number,number>();
  private epochChanging=true;
  private typingPending=false;
  private captureActive=false;
  private replacingSource=false;
  private unlockEntry: ((success: boolean) => void) | undefined;
  private readonly creation = new ScratchDatedCreation();
  private readonly retainedSelection: HTMLTextAreaElement;
  private readonly retainedDraft: HTMLTextAreaElement;
  private crepe: Crepe | undefined;
  private state: ScratchRendererState | undefined;
  private observer: Awaited<ReturnType<typeof observeScratchMarkdown>> | undefined;
  private validator: ScratchValidator | undefined;
  private candidateProof: ScratchValidationTicket | undefined;
  private readonly flusher = new ScratchActionFlush(
    () => ({ sequence: this.state?.draftSeq ?? 0, pending: this.state?.hasPending ?? false, unavailable: !this.state || this.failed || this.disposed || !!this.deleting || !!this.state.conflicted }),
    sequence => this.observer?.expedite(sequence) ?? false);
  private actionFailure = false;
  private lockSequence = 0;
  private lockTransition: { readonly requestId: string; readonly target: boolean; cancelled?: boolean | undefined; readonly timer: ReturnType<typeof setTimeout> } | undefined;
  private locked = true;
  private failed = false;
  private deleting: string | undefined;
  private disposed = false;
  private closing = false;
  private switching = false;
  private switchRequestId: string | undefined;
  private initialization: Promise<void> | undefined;
  private dateLabels: ScratchDateLabelProjection | undefined;
  private selected: { readonly text: string; readonly doc: ProseNode; readonly dateLabels?: ScratchDateLabelProjection } | undefined;
  private captured: ScratchSelectionSend | undefined;
  private pendingSelection: ScratchSelectionSend | undefined;
  private sendSequence = 0;
  private selectionTimer: ReturnType<typeof setTimeout> | undefined;
  private assetSequence = 0;
  private assetWork = 0;
  private displayQueue: Promise<unknown> = Promise.resolve();
  private readonly displayedImages = new Map<string, Promise<string>>();
  private readonly assetRequests = new Map<string, { resolve: (value: { href: string; displayUrl: string }) => void; reject: (error: Error) => void; timer: ReturnType<typeof setTimeout> }>();
  private readonly inbound: unknown[] = [];
  private canonicalEdit: { transaction: Transaction; before: ProseNode; document: ProseNode; steps: number } | undefined;
  private readonly isCanonicalEdit = (tr: Transaction): boolean => this.canonicalEdit?.transaction === tr && this.canonicalEdit.before === tr.before && this.canonicalEdit.document === tr.doc && this.canonicalEdit.steps === tr.steps.length;
  private readonly datedView: ScratchDatedView;
  private readonly datedHidden = new ScratchDatedHiddenRanges();
  private readonly datedGuard = new ScratchDatedGuard({ canonical: this.isCanonicalEdit, creation: this.creation, busy: () => this.creating, displaySelection: () => this.dateSelectionActive(), hidden: () => this.datedHidden.ranges, rejected: message => { if (this.observer) this.observer.reject(message); else this.assetError(new Error(message)); } });
  private readonly dated = new ScratchDatedProjection(value => { this.root.classList.toggle('scratch-dated-pending', !value.shape && !value.error); this.datedHidden.update(value); this.datedGuard.projection(value); this.datedView?.project(value); this.updateEntryButton(); },{mappedBody:()=>true,deferRebuild:transaction=>this.captureActive&&!this.replacingSource&&!this.isCanonicalEdit(transaction)&&!this.creation.matches(transaction)});
  private readonly find: ScratchFindSession;
  private readonly findView: ScratchFindView;
  private readonly findBar: ScratchFindBar;
  private findReady = false;
  private findOrigin: HTMLElement | undefined;
  private findSuppressSend = false;

  constructor(private readonly root: HTMLElement, private readonly options: ScratchPaneOptions) {
    if (!parseScratchEditorMessage({ type: 'editor-ready', paneSessionId: options.paneSessionId })) throw new Error('Invalid editor session');
    root.classList.add('scratch-pane'); root.replaceChildren();
    this.toolbar = document.createElement('nav'); this.toolbar.setAttribute('aria-label', 'Scratchpad controls');
    const actions = document.createElement('div'); actions.className = 'scratch-toolbar-actions';
    this.toolbar.append(actions);
    this.toggle = this.button('Lock scratchpad', '', () => { void this.changeLock(); });
    this.toggle.className = 'scratch-lock-toggle'; setScratchIcon(this.toggle, 'lock');
    for (const [label, glyph, action] of [['Insert workspace link', 'Link', 'pick-link'], ['Insert workspace image', 'Image', 'pick-image']] as const) {
      const button = this.button(label, glyph, () => { void this.pickAsset(action).catch(e => this.assetError(e)); });
      button.className = 'scratch-author-action'; setScratchIcon(button, action === 'pick-link' ? 'link' : 'image'); actions.append(button);
    }
    this.fallback = this.button('Open this file in the text editor', 'Open in text editor', () => {
      if(this.switching||this.closing||this.disposed)return;
      if (this.state?.hasPending) { this.preserveUnappliedDraft(); return; }
      this.switchRequestId=crypto.randomUUID();this.switching=true;this.setLocked(this.locked);this.hideSend();
      this.post({ type: 'open-text', paneSessionId: options.paneSessionId, requestId:this.switchRequestId });
    });
    setScratchIcon(this.fallback, 'textEditor'); this.fallback.hidden = true;
    this.recoveryMarkdown=this.button('Reconstruct pending Markdown for copying','Recover Markdown',()=>{void this.recoverLocalDraft('markdown');});
    this.recoveryPlain=this.button('Reconstruct pending plain text for copying','Recover plain text',()=>{void this.recoverLocalDraft('plain-text');});
    setScratchIcon(this.recoveryMarkdown, 'recoverMarkdown'); setScratchIcon(this.recoveryPlain, 'recoverText');
    this.recoveryMarkdown.hidden=true;this.recoveryPlain.hidden=true;
    this.recoveryActions=document.createElement('div');this.recoveryActions.className='scratch-recovery-actions';this.recoveryActions.hidden=true;
    this.recoveryActions.setAttribute('role','group');this.recoveryActions.setAttribute('aria-label','Recovery actions');
    this.recoveryNotice=document.createElement('p');this.recoveryNotice.className='scratch-recovery-notice';this.recoveryNotice.hidden=true;
    this.recoveryNotice.id=`${options.paneSessionId}_recovery_notice`;
    this.recoveryActions.setAttribute('aria-describedby',this.recoveryNotice.id);
    this.recoveryActions.append(this.fallback,this.recoveryMarkdown,this.recoveryPlain);
    this.status = document.createElement('p'); this.status.className = 'scratch-status'; this.status.setAttribute('role', 'status');
    this.dayStatus = document.createElement('p'); this.dayStatus.className = 'scratch-day-status'; this.dayStatus.setAttribute('role', 'status'); this.dayStatus.hidden = true;
    this.scrollport = document.createElement('section'); this.scrollport.className = 'scratch-content';
    this.editorRoot = document.createElement('section'); this.editorRoot.className = 'scratch-document';
    this.messages = document.createElement('footer'); this.messages.className = 'scratch-message-rail'; this.messages.tabIndex = 0;
    this.messages.setAttribute('role', 'region'); this.messages.setAttribute('aria-label', 'Editor messages');
    const messageContent=document.createElement('div');messageContent.className='scratch-message-content';
    messageContent.append(this.recoveryNotice,this.status,this.dayStatus);
    this.messages.append(messageContent,this.recoveryActions);
    this.retainedSelection = document.createElement('textarea');
    this.retainedSelection.readOnly = true; this.retainedSelection.hidden = true;
    this.retainedSelection.className = 'scratch-retained-selection';
    this.retainedSelection.setAttribute('aria-label', 'Captured selection retained after failed Send');
    this.retainedDraft = document.createElement('textarea');
    this.retainedDraft.readOnly = true; this.retainedDraft.hidden = true;
    this.retainedDraft.className = 'scratch-retained-draft';
    this.retainedDraft.setAttribute('aria-label', 'Unapplied scratchpad Markdown retained for copying');
    this.send = this.button('Send selection to chat', 'Send', () => {
      if (this.closing || this.switching || this.creating || this.pendingSelection) return;
      if (!this.captured) this.selectionChanged();
      const selectedLabels = this.selected?.dateLabels;
      const selectedDoc=this.selected?.doc;
      const captured = this.captured ?? this.captureSelection(); this.captured = undefined;
      if (!captured) return;
      this.clearActionFailure();
      this.pendingSelection = captured; this.send.disabled = true;
      this.retainedSelection.value = captured.selectedText; this.retainedSelection.hidden = true;
      this.status.textContent = 'Preparing selection for chat…';
      this.selectionTimer = setTimeout(() => {
        if (this.pendingSelection !== captured || this.disposed) return;
        this.retainedSelection.hidden = false;
        this.status.textContent = 'Send confirmation was not received. Your selection is retained below; check the composer before closing this pane.';
        this.status.setAttribute('role', 'alert');
      }, 30_000);
      this.hideSend();
      void this.flusher.flush().then(result => {
        if (result.draftSeq !== captured.draftSeq || this.state!.draftSeq !== captured.draftSeq || this.disposed || this.failed || selectedDoc&&this.crepe?.editor.action(ctx=>ctx.get(editorViewCtx).state.doc)!==selectedDoc || selectedLabels && !sameScratchDateLabels(selectedLabels,this.dateLabels)) throw new Error('Selection source changed; reselect and retry Send.');
        this.post(captured);
      }).catch(error => {
        if (this.pendingSelection !== captured || this.disposed) return;
        clearTimeout(this.selectionTimer); this.pendingSelection = undefined; this.send.disabled = false;
        this.retainedSelection.hidden = false; this.actionError(error instanceof Error ? error.message : 'Selection could not be confirmed; reselect and retry.');
      });
    });
    this.send.className = 'scratch-selection-send scratch-themed-button'; this.send.replaceChildren(scratchIcon('send'), document.createTextNode(' Send')); this.send.hidden = true;
    this.send.addEventListener('keydown', e => {
      if (e.key !== 'Enter' && e.key !== ' ') return;
      e.preventDefault(); e.stopPropagation(); if (!e.repeat) this.send.click();
    });
    this.send.addEventListener('pointerdown', e => {
      e.preventDefault(); // capture before pointer focus can collapse the selection
      this.selectionChanged(); // A native selectionchange notification may still be queued.
      this.captured = this.captureSelection();
    });
    this.newEntry = this.button('New dated entry', '', () => { void this.createEntry(); });
    this.newEntry.className = 'scratch-new-entry'; setScratchIcon(this.newEntry, 'plus'); this.newEntry.disabled = true;
    actions.append(this.toggle, this.newEntry);
    this.scrollport.append(this.retainedSelection, this.retainedDraft, this.editorRoot);
    root.append(this.toolbar, this.scrollport, this.messages, this.send);
    this.findBar = new ScratchFindBar({ query: value => { this.openFind(false); this.find.setQuery(value); }, move: delta => this.find.move(delta), close: () => this.closeFind(), retry: () => this.find.retry() });
    this.findBar.element.id = `${options.paneSessionId}_find`;
    this.findBar.setEnabled(false);
    this.findBar.query.addEventListener('focus', () => this.openFind(false));
    this.toolbar.prepend(this.findBar.element);
    this.findView = new ScratchFindView({ root, scrollport: this.scrollport, hiddenRanges: () => this.datedHidden.ranges,deferDocumentScan:()=>this.typingPending,
      beforeReveal: (p, target, signal, deadline) => this.datedView.reveal(target.kind === 'text' ? target.from : target.nodePosition, p.projection.document, () => this.find.isCurrent(p) && this.find.canReveal(p), signal, deadline), current: p => this.find.isCurrent(p), canReveal: p => this.find.canReveal(p), unavailable: () => this.find.unavailable(),
      viewportChanged: () => this.find.viewportChanged(), documentChanged: (map, owner) => this.find.documentChanged(map, owner), revealed: p => this.find.revealed(p), painted: p => this.find.observe('paint', p) });
    this.find = new ScratchFindSession({ session: options.paneSessionId,
      document: () => this.crepe?.editor.action(ctx => ctx.get(editorViewCtx).state.doc),
      dateLabels: () => this.dateLabels,
      deferDocumentScan:()=>this.typingPending,
      caret: () => this.findView.caret(this.findOrigin),
      viewport: () => this.findView.viewport(), createWorker: () => {
        const source: unknown = JSON.parse(document.head.querySelector('#scratch-find-source')?.textContent ?? 'null');
        if (typeof source !== 'string' || !source) throw new Error('Find worker is unavailable.');
        return createScratchFindWorker(source);
      }, changed: (state, presentation) => { this.findBar.update(state); this.findView.show(presentation, state.phase === 'searching' && state.previous !== undefined); } });
    this.datedView = new ScratchDatedView({ root: this.editorRoot, hidden: this.datedHidden, locked: () => this.locked,mappedBody:()=>true,
      busy: () => this.creating || this.failed || this.disposed || !!this.lockTransition || this.deleting !== undefined || !!this.state?.conflicted,
      labelsChanged: labels => {
        const previous=this.dateLabels;this.dateLabels = labels;
        if(previous&&labels&&sameScratchDateLabels(previous,labels)){
          if(this.selected?.dateLabels===previous)this.selected={...this.selected,dateLabels:labels};
        }else this.hideSend();
        // Projection invalidation also occurs in state.apply: never dispatch
        // Find decorations until that transaction has finished.
        queueMicrotask(() => { if (!this.disposed) this.find.dateLabelsChanged(); });
      },
      changed: () => { this.hideSend(); this.find.dateLabelsChanged(); this.find.viewportChanged(); }, announce: (message, kind) => { if (!this.failed) { this.dayStatus.textContent = message; this.dayStatus.hidden = false; this.dayStatus.setAttribute('role', kind === 'error' ? 'alert' : 'status'); } },
      clear: message => { if (this.dayStatus.textContent === message) { this.dayStatus.textContent = ''; this.dayStatus.hidden = true; this.dayStatus.setAttribute('role', 'status'); } } });
    document.addEventListener('selectionchange', this.selectionChanged);
    root.addEventListener('keydown', this.keydown, true);
    this.editorRoot.addEventListener('focusin', this.rememberFindOrigin);
    this.editorRoot.addEventListener('mouseup', this.datePointerSelection);
    this.scrollport.addEventListener('wheel', this.findScrollIntent, { passive: true, capture: true });
    this.scrollport.addEventListener('touchstart', this.findScrollIntent, { passive: true, capture: true });
    root.addEventListener('scroll', this.hideSend, true);
    root.addEventListener('copy', this.copyDateSelection, true);
    for (const type of ['beforeinput', 'cut', 'paste']) root.addEventListener(type, this.protectDateSelection, true);
    root.addEventListener('paste', this.pasteFiles, true);
    root.addEventListener('drop', this.dropFiles, true);
    root.addEventListener('paste', this.pasteUrl, true);
    root.addEventListener('pointerdown', this.findNoteIntent, true);
    this.toggle.disabled = true;
  }
  private clearActionFailure(): void { this.actionFailure = false; this.status.textContent = ''; this.status.setAttribute('role','status'); }
  private actionError(message: string): void {
    this.actionFailure = true; this.status.textContent = message; this.status.setAttribute('role','alert');
    if(!this.fallback.hidden&&this.state?.hasPending)this.preserveUnappliedDraft();else this.syncRecoveryControls();
  }
  private cancelLock(message: string): void {
    const pending = this.lockTransition; if (!pending || pending.cancelled) return;
    clearTimeout(pending.timer); pending.cancelled = true;
    // A timeout does not prove the host failed to commit. Stay read-only until
    // an authoritative reply confirms its actual mode, even after cancellation.
    this.unlockEntry?.(false); this.unlockEntry = undefined;
    this.flusher.cancel(message); this.setLocked(this.locked); this.fallback.hidden = false;
    this.actionError(`${message} Lock state is unconfirmed; editing is paused until synchronization or reopening.`);
    this.post({type:'lock-cancel',paneSessionId:this.options.paneSessionId,requestId:pending.requestId});
  }
  private async changeLock(): Promise<void> {
    if (this.closing || this.switching || this.failed || this.disposed || this.deleting !== undefined || !this.state || this.lockTransition) return;
    this.clearActionFailure();
    const target = !this.locked, sequence = this.state.draftSeq, version = this.state.snapshot.version;
    const requestId = `lock_${++this.lockSequence}`;
    this.lockTransition = {requestId,target,timer:setTimeout(() => { if (this.lockTransition?.requestId === requestId) this.cancelLock('Lock could not be confirmed; the pane retains its previous state.'); },20_000)};
    this.setLocked(this.locked); this.hideSend();
    // Request first so the host can prevent queued Undo/Redo during the lock
    // barrier. It keeps controller admission permitted until this capture applies.
    this.post({type:'lock',paneSessionId:this.options.paneSessionId,requestId,locked:target,draftSeq:sequence,docVersion:version});
    if (target) {
      try { const captured = await this.flusher.flush(); if (captured.draftSeq !== sequence) throw new Error('Lock capture changed; text retained.'); }
      catch (error) { if (this.lockTransition?.requestId === requestId) this.cancelLock(error instanceof Error ? error.message : 'Lock validation failed; text retained.'); }
    }
  }
  private updateEntryButton(): void {
    if (!this.newEntry) return;
    const shape = this.dated.state.shape;
    this.newEntry.disabled = this.epochChanging || this.closing || this.switching || this.creating || this.failed || this.disposed || !!this.lockTransition || this.deleting !== undefined ||
      !this.crepe || !this.state || this.state.conflicted || !shape || shape.kind === 'invalid';
    this.newEntry.setAttribute('aria-busy', String(this.creating));
  }
  private async createEntry(): Promise<void> {
    const state = this.state, crepe = this.crepe;
    if (this.closing || this.switching || this.creating || !state || !crepe || this.failed || this.disposed || this.lockTransition || this.deleting !== undefined || state.conflicted || this.pendingSelection || this.assetWork || this.assetRequests.size) return;
    const view = crepe.editor.action(ctx => ctx.get(editorViewCtx));
    if (view.composing || this.dated.state.shape?.document !== view.state.doc || this.dated.state.shape.kind === 'invalid') return;
    const document = view.state.doc, sequence = state.draftSeq, epoch = this.sourceEpoch;
    const current = () => !this.disposed && !this.failed && this.deleting === undefined && !state.conflicted &&
      this.sourceEpoch === epoch && state.draftSeq === sequence && view.state.doc === document && !view.composing;
    this.creating = true; this.clearActionFailure(); this.hideSend(); this.findSuppressSend = true; this.setLocked(this.locked);
    try {
      if (this.locked) {
        const unlocked = new Promise<boolean>(resolve => { this.unlockEntry = resolve; });
        await this.changeLock();
        if (!await unlocked || !current() || this.locked || this.lockTransition) throw new Error('Scratchpad changed while unlocking; retry creating the entry.');
      }
      const flushed = await this.flusher.flush();
      if (flushed.draftSeq !== sequence || !current() || state.hasPending || this.locked || this.lockTransition) throw new Error('Scratchpad changed while confirming the draft; retry creating the entry.');
      const source=state.snapshot.markdown;
      // Creation uses current structural facts (including empty/nonempty
      // legacy content), never a typing baseline's deferred count.
      await this.dated.compact();
      if(!current()||state.snapshot.markdown!==source)throw new Error('Scratchpad changed while preparing dated sections; retry.');
      const shape = this.dated.state.shape;
      if (!shape || shape.document !== document) throw new Error('Wait for the current dated sections before creating an entry.');
      const created = this.creation.create(source, view.state, shape, () => captureScratchDatedStamp(new Date()));
      try {
        if (!parseScratchEditorMessage({type:'draft',paneSessionId:this.options.paneSessionId,draftSeq:sequence+1,editId:scratchEditId(sequence+1),baseVersion:state.snapshot.version,baseDigest:state.snapshot.digest,markdown:created.draft,apply:false})) throw new Error('New entry exceeds the note or transport limit; original text is retained.');
        this.datedView.expand(created.day); this.datedHidden.show(created.day);
        view.dispatch(created.transaction);
      } finally { this.creation.forget(created.transaction); }
      if (state.draftSeq !== sequence + 1 || state.pendingDoc!==view.state.doc) throw new Error('Entry was not inserted; original text is retained.');
      this.status.textContent = 'Creating entry…';
      const confirmation = await this.flusher.flush();
      if (this.disposed || this.failed || state.conflicted || this.deleting !== undefined || view.composing ||
          confirmation.draftSeq !== sequence + 1 || state.draftSeq !== sequence + 1 || state.hasPending ||
          state.snapshot.markdown !== created.draft || this.sourceEpoch !== epoch || this.locked || this.lockTransition ||
          !crepe.editor.action(ctx => scratchMilkdownCodec(ctx).equivalent(created.transaction.doc, view.state.doc))) throw new Error('Entry confirmation changed; the complete draft is retained.');
      this.creating = false; this.setLocked(false);
      view.dispatch(view.state.tr.setSelection(TextSelection.create(view.state.doc, created.body)).scrollIntoView()); view.focus();
      this.status.textContent = '';
    } catch (error) {
      if (!this.disposed) { const message = error instanceof Error ? error.message : 'Entry could not be confirmed.'; if (state.hasPending) this.fail(message); else this.actionError(message); }
    } finally {
      this.unlockEntry = undefined; this.creating = false; if (!this.disposed) this.setLocked(this.locked);
    }
  }
  private button(label: string, text: string, action: () => void): HTMLButtonElement {
    const button = document.createElement('button'); button.type = 'button'; button.textContent = text;
    button.title = label; button.setAttribute('aria-label', label); button.addEventListener('click', action); return button;
  }
  private post(message: ScratchEditorToHost): void {
    if (this.disposed) return;
    if(!parseScratchEditorMessage(message)){this.fail('Editor message exceeds its supported shape or transport limit. Source and pending edits are retained.');return;}
    try { this.options.post(message); } catch { if (this.pendingSelection) this.retainedSelection.hidden = false; this.fail('Message delivery failed. Keep this pane open; the local draft may not be stored.'); }
  }
  private fail(message: string): void {
    this.captureActive=false;
    this.closeFind(false);
    clearTimeout(this.selectionTimer);
    if (this.pendingSelection) this.retainedSelection.hidden = false;
    this.flusher.cancel(message); this.cancelLock(message);
    this.observer?.deactivate(); this.validator?.dispose();
    this.compiler?.dispose();clearTimeout(this.journalReceiptTimer);this.journalReceiptTimer=undefined;this.journalSent.clear();
    this.unlockEntry?.(false); this.unlockEntry = undefined;
    this.failed = true; this.fallback.hidden = false; this.toggle.disabled = true;
    this.status.textContent = message; this.status.setAttribute('role', 'alert'); this.setLocked(this.locked); this.hideSend();
    if (this.state?.hasPending) this.preserveUnappliedDraft();
    else this.syncRecoveryControls();
  }
  private syncRecoveryControls(): void {
    const pending=!!this.state?.hasPending, wasVisible=!this.recoveryNotice.hidden;
    if(!pending)this.retainingDraft=false;
    const retained=pending&&this.retainingDraft, journal=retained&&!!this.state?.journalHeader;
    this.recoveryMarkdown.hidden=!journal;this.recoveryPlain.hidden=!journal;
    this.recoveryMarkdown.disabled=!!this.localRecovery;this.recoveryPlain.disabled=!!this.localRecovery;
    this.recoveryActions.setAttribute('aria-busy',String(!!this.localRecovery));
    this.fallback.disabled=pending||this.switching;
    this.fallback.title=pending?'Text editor unavailable while edits are unconfirmed; recover a copy first.':'Open this file in the text editor';
    this.recoveryNotice.hidden=!retained;
    this.recoveryNotice.textContent=retained?(journal?'Edits retained. Recover a copy before closing.':'Unapplied text retained above. Copy it before closing.'):'';
    this.recoveryActions.hidden=this.fallback.hidden&&!journal;
    if(retained&&!wasVisible)this.messages.scrollTop=0;
  }
  private preserveUnappliedDraft(): void {
    if (!this.state?.hasPending) return;
    this.retainingDraft=true;
    if(this.state.journalHeader){
      // An already reconstructed copy remains available through later errors.
      this.syncRecoveryControls();return;
    }
    this.retainedDraft.value = this.state.compiledMarkdown ?? ''; this.retainedDraft.hidden = false;
    this.syncRecoveryControls();
  }
  private trustedCompiler(): ScratchCompileClient {
    const trusted=JSON.parse(document.head.querySelector('#scratch-validator-source')?.textContent??'null') as unknown;
    if(typeof trusted!=='string'||!trusted)throw new Error('Packaged recovery codec is unavailable; journal retained.');
    return createScratchBrowserCompiler(trusted);
  }
  private watchJournalReceipt():void{
    clearTimeout(this.journalReceiptTimer);this.journalReceiptTimer=undefined;
    const oldest=this.journalSent.values().next();
    if(!oldest.done)this.journalReceiptTimer=setTimeout(()=>this.fail('Pending edits were not confirmed durable; keep this pane open and recover its text.'),Math.max(0,Math.ceil(oldest.value+15_000-performance.now())));
  }
  private async openPendingEpoch():Promise<void>{
    const state=this.state,compiler=this.compiler,capability=this.journalCapability;
    if(!state||!compiler||!capability||state.hasPending||this.disposed||this.failed)throw new Error('Cannot open a clean pending epoch');
    this.epochChanging=true;this.setLocked(this.locked);
    const snapshot=state.snapshot;
    const header:ScratchJournalHeader={...capability,type:'journal-open',epoch:crypto.randomUUID(),startSeq:state.draftSeq,baseVersion:snapshot.version,baseDigest:snapshot.digest,markdown:snapshot.markdown};
    state.beginPendingEpoch(header);
    const durable=new Promise<void>((resolve,reject)=>{this.journalWait={header,resolve,reject,timer:setTimeout(()=>{this.journalWait=undefined;reject(new Error('Pending journal could not be opened durably'));},15_000)};});
    void durable.catch(()=>{});
    try{
      // Header/frame messages retain order in the native lane. A clean epoch
      // rollover is synchronous admission; its base parse runs off-thread.
      // Later accepted deltas queue behind that parse without disabling typing.
      const ready=this.compilerEpochReady.then(()=>compiler.begin(header));
      this.compilerEpochReady=ready;void ready.catch(()=>{});
      this.post(header);
      if(this.captureActive){this.epochChanging=false;this.setLocked(this.locked);}
      await ready;await durable;
      if(this.disposed||this.failed||state!==this.state)throw new Error('Journal source changed while opening');
      if(state.journalHeader?.epoch!==header.epoch)return; // a newer explicit source owns readiness
      if(state.snapshot!==snapshot)throw new Error('Journal source changed while opening');
      this.epochChanging=false;this.setLocked(this.locked);
    }catch(error){if(this.journalWait?.header===header){clearTimeout(this.journalWait.timer);this.journalWait.reject(error instanceof Error?error:new Error('Journal opening failed'));this.journalWait=undefined;}throw error;}
  }
  private async preparePendingCapture():Promise<void>{
    this.compiler??=this.trustedCompiler();
    const fingerprint=await this.compiler.ready;
    const live=await this.crepe!.editor.action(ctx=>scratchJournalCodecFingerprint(ctx.get(schemaCtx)));
    if(fingerprint!==live)throw new Error('Configured editor/compiler fingerprint mismatch');
    const ready=new Promise<ScratchJournalCapability>((resolve,reject)=>{this.capabilityWait={fingerprint,resolve,reject,timer:setTimeout(()=>{this.capabilityWait=undefined;reject(new Error('Native pending-journal capability was not confirmed'));},15_000)};});
    this.post({type:'journal-negotiate',schemaVersion:2,paneSessionId:this.options.paneSessionId,codecFingerprint:fingerprint});
    this.journalCapability=await ready;await this.openPendingEpoch();
  }
  private async recoverLocalDraft(format:'markdown'|'plain-text'):Promise<void>{
    const state=this.state,checkpoint=state?.pendingCheckpoint,record=state?.capturePendingJournal(),document=state?.pendingDoc;
    if(!state||!checkpoint||!record||!document||this.localRecovery||this.disposed)return;
    let compiler:ScratchCompileClient|undefined;
    this.recoveryMarkdown.disabled=true;this.recoveryPlain.disabled=true;
    try{
      compiler=this.trustedCompiler();this.localRecovery=compiler;
      this.syncRecoveryControls();
      await compiler.ready;await compiler.begin(record.header,{recoveryOnly:true});for(const frame of record.frames)await compiler.mirror(frame);
      const copy=await compiler.recover(checkpoint,format);
      if(this.disposed||this.state!==state||state.draftSeq!==checkpoint.draftSeq||state.pendingDoc!==document)throw new Error('Pending text changed; retry the recovery copy.');
      this.retainedDraft.value=copy.text;this.retainedDraft.hidden=false;
      this.status.textContent='Pending recovery copy is shown below. The source file and recorded edits are unchanged.';
    }catch(error){if(!this.disposed)this.actionError(error instanceof Error?error.message:'Recovery copy failed; journal retained.');}
    finally{compiler?.dispose();if(this.localRecovery===compiler)this.localRecovery=undefined;this.syncRecoveryControls();}
  }
  private async receiveJournalRecovery(packet:Extract<ScratchRecoveryPacket,{type:'journal-recovery-input'}>):Promise<void>{
    if(packet.action==='begin'){
      if(this.recoveryTransfer)throw new Error('A recovery copy is already being reconstructed');
      const owner:NonNullable<ScratchEditorPane['recoveryTransfer']>={requestId:packet.requestId,assembly:new ScratchRecoveryAssembly('journal-recovery-input',this.options.paneSessionId,packet.requestId),cancelled:false,timer:setTimeout(()=>{owner.cancelled=true;owner.compiler?.dispose();if(this.recoveryTransfer===owner)this.recoveryTransfer=undefined;this.post({type:'journal-recovery-output',paneSessionId:this.options.paneSessionId,requestId:owner.requestId,action:'error',message:'Recovery copy timed out; original records retained.'});},20_000)};this.recoveryTransfer=owner;
    }
    const owner=this.recoveryTransfer;if(!owner||owner.requestId!==packet.requestId)return;
    try{
      const incoming=await owner.assembly.receive(packet);if(!incoming)return;
      const record=JSON.parse(incoming.text);owner.compiler=this.trustedCompiler();await owner.compiler.ready;
      const copy=await recoverScratchDurableJournal(owner.compiler,record,incoming.format);
      if(owner.cancelled||this.disposed||this.recoveryTransfer!==owner)return;
      for(const part of await scratchRecoveryPackets('journal-recovery-output',this.options.paneSessionId,owner.requestId,copy.text,copy.format)){
        if(owner.cancelled||this.disposed||this.recoveryTransfer!==owner)return;
        this.post(part as Extract<ScratchEditorToHost,{type:'journal-recovery-output'}>);
      }
    }catch(error){if(!owner.cancelled&&!this.disposed)this.post({type:'journal-recovery-output',paneSessionId:this.options.paneSessionId,requestId:owner.requestId,action:'error',message:(error instanceof Error?error.message:'Recovery failed; original records retained.').slice(0,1024)});owner.cancelled=true;}
    finally{if(owner.cancelled||packet.action==='end'||packet.action==='error'){owner.compiler?.dispose();clearTimeout(owner.timer);if(this.recoveryTransfer===owner)this.recoveryTransfer=undefined;}}
  }
  /** Called while the pane is still available, before an owned shutdown.
   * Physical pagehide/disposal is abrupt and cannot delay native closure. */
  private async prepareClose():Promise<{draftSeq:number}>{
    if(!this.state||this.disposed)throw new Error('Scratchpad is unavailable for orderly close.');
    const sequence=this.state.draftSeq;
    this.closing=true;this.setLocked(this.locked);this.hideSend();
    const captured=await this.flusher.flush();
    if(this.disposed||captured.draftSeq!==sequence||this.state.draftSeq!==sequence||this.state.hasPending||this.state.conflicted)throw new Error('Pending edits could not be confirmed before closing; recovery retained.');
    return captured;
  }
  private setLocked(value: boolean): void {
    this.locked = value;
    this.updateEntryButton(); this.datedView?.modeChanged();
    this.root.dataset['locked'] = String(this.epochChanging || this.closing || this.switching || this.creating || value || !!this.lockTransition || this.failed || this.deleting !== undefined);
    this.crepe?.setReadonly(this.epochChanging || this.closing || this.switching || this.creating || value || !!this.lockTransition || this.failed || this.deleting !== undefined);
    this.findBar.setEnabled(this.findReady && !this.failed && !this.disposed && this.deleting === undefined);
    if (this.find.current) this.findView.show(this.find.current);
    this.toggle.disabled = this.epochChanging || this.closing || this.switching || this.creating || this.failed || !!this.lockTransition || this.deleting !== undefined || !this.crepe;
    setScratchIcon(this.toggle, value ? 'lock' : 'unlock');
    this.toggle.title = value ? 'Unlock scratchpad' : 'Lock scratchpad';
    this.toggle.setAttribute('aria-description', value ? 'Locked, read-only' : 'Unlocked, editing enabled');
    this.toggle.setAttribute('aria-pressed', String(value));
    this.toggle.setAttribute('aria-busy', String(!!this.lockTransition));
    if (!value && !this.failed && this.deleting === undefined) this.observer?.refresh();
    for (const control of this.toolbar.querySelectorAll<HTMLButtonElement>('.scratch-author-action')) { control.hidden = this.closing || this.switching || this.creating || value || !!this.lockTransition || this.failed || this.deleting !== undefined; control.disabled = this.closing || this.switching || this.creating || value || !!this.lockTransition || this.failed || this.deleting !== undefined; }
  }
  /** Host messages are ordered even while asynchronous Crepe creation is pending. */
  async receive(value: unknown): Promise<void> {
    try { await this.receiveInternal(value); }
    catch { this.fail('Document synchronization failed. Original source and local editor text are retained.'); }
  }
  private async receiveInternal(value: unknown): Promise<void> {
    const msg = parseScratchHostMessage(value);
    if (!msg || msg.paneSessionId !== this.options.paneSessionId || this.disposed) return;
    if (msg.type === 'asset-result' || msg.type === 'action-error' && this.assetRequests.has(msg.requestId)) {
      const pending = this.assetRequests.get(msg.requestId);
      if (pending) { clearTimeout(pending.timer); this.assetRequests.delete(msg.requestId); if (msg.type === 'asset-result') pending.resolve(msg); else pending.reject(new Error(msg.message)); }
      return;
    }
    if(msg.type==='journal-capability'){
      const pending=this.capabilityWait;if(!pending||msg.codecFingerprint!==pending.fingerprint)return;
      clearTimeout(pending.timer);this.capabilityWait=undefined;pending.resolve(msg);return;
    }
    if(msg.type==='journal-receipt'){
      const prior=this.state?.durableThroughSeq;
      if(!this.state?.receipt(msg))return;
      const pending=this.journalWait;if(pending&&sameScratchJournalIdentity(pending.header,msg)&&msg.durableThroughSeq===pending.header.startSeq){clearTimeout(pending.timer);this.journalWait=undefined;pending.resolve();}
      if(prior!==this.state.durableThroughSeq){for(let seq=(prior??0)+1;seq<=this.state.durableThroughSeq;seq++)this.journalSent.delete(seq);this.watchJournalReceipt();}this.observer?.refresh();return;
    }
    if(msg.type==='conflict'&&(this.capabilityWait||this.journalWait)){
      const error=new Error(msg.message);
      if(this.capabilityWait){clearTimeout(this.capabilityWait.timer);this.capabilityWait.reject(error);this.capabilityWait=undefined;}
      if(this.journalWait){clearTimeout(this.journalWait.timer);this.journalWait.reject(error);this.journalWait=undefined;}
      this.state?.receive(msg);this.fail(msg.message);return;
    }
    if(msg.type==='journal-recovery-input'){await this.receiveJournalRecovery(msg);return;}
    if (this.initialization) {
      if (this.inbound.length >= 32) { this.fail('Too many updates while opening. Original source is retained; reopen the pane.'); return; }
      this.inbound.push(msg); return this.initialization;
    }
    if (!this.state) {
      if (msg.type !== 'document-state') { if (msg.type === 'conflict') { this.fail(msg.message); this.post({ type: 'editor-initialized', paneSessionId: this.options.paneSessionId, success: false, message: msg.message }); } return; }
      this.state = new ScratchRendererState(this.options.paneSessionId, msg, draft => {const checkpoint=this.state?.pendingCheckpoint;if(checkpoint)this.post({type:'journal-draft',paneSessionId:this.options.paneSessionId,checkpoint,draft});else this.post(draft);});
      this.setLocked(msg.locked);
      this.initialization = this.initialize(msg.markdown);
      await this.initialization; this.initialization = undefined;
      this.post({ type: 'editor-initialized', paneSessionId: this.options.paneSessionId, success: !this.failed, message: this.failed ? this.status.textContent ?? 'Scratchpad initialization failed.' : '' });
      for (const pending of this.inbound.splice(0)) await this.receive(pending);
      return;
    }
    if (msg.type === 'flush-request') {
      const sequence = this.state.draftSeq;
      try { const capture = await (msg.closing?this.prepareClose():this.flusher.flush()); this.post({type:'flush-ready',paneSessionId:this.options.paneSessionId,requestId:msg.requestId,draftSeq:capture.draftSeq,docVersion:this.state.snapshot.version,confirmed:capture.draftSeq === sequence && this.state.draftSeq === sequence && !this.state.hasPending}); }
      catch { this.post({type:'flush-ready',paneSessionId:this.options.paneSessionId,requestId:msg.requestId,draftSeq:sequence,docVersion:this.state.snapshot.version,confirmed:false}); }
      return;
    }
    if (msg.type === 'lock-state') {
      if (msg.requestId !== this.lockTransition?.requestId) return;
      if (msg.success && msg.locked !== this.lockTransition.target) { this.cancelLock('Lock confirmation did not match the request; previous pane state retained.'); return; }
      clearTimeout(this.lockTransition.timer); this.lockTransition = undefined; this.setLocked(msg.locked);
      if (!msg.success) this.flusher.cancel(msg.message);
      this.unlockEntry?.(msg.success && !msg.locked); this.unlockEntry = undefined;
      this.actionFailure = !msg.success; this.status.textContent = msg.message; this.status.setAttribute('role',msg.success ? 'status' : 'alert'); return;
    }
    const oldBase = this.state.snapshot, wasPending = this.state.hasPending;
    const result = this.state.receive(msg);
    if (result.replace !== undefined) { this.sourceEpoch++; this.datedView.documentReplaced(); }
    // An exact late acknowledgement may make same-file fallback safe. A
    // receipt alone never does: it is not confirmation of native application.
    this.syncRecoveryControls();
    let adopted = false;
    if (msg.type === 'apply-ack' && this.candidateProof && msg.draftSeq === this.candidateProof.identity.draftSeq && msg.editId === this.candidateProof.identity.editId && !result.conflict &&
      this.state.snapshot.version === msg.version && this.state.snapshot.digest === msg.digest && this.state.snapshot.markdown === msg.markdown) {
      adopted = this.validator?.confirmCandidate(this.candidateProof, msg) ?? false; this.candidateProof = undefined;
    }
    if (msg.type === 'admission-superseded' && result.revalidate) { this.validator?.discardCandidate(true); this.candidateProof = undefined; }
    if (result.conflict || !adopted && (oldBase.version !== this.state.snapshot.version || oldBase.digest !== this.state.snapshot.digest)) this.validator?.invalidateBase();
    this.flusher.changed();
    if (result.conflict) { this.fail(result.conflict); return; }
    if (result.revalidate) this.observer?.refresh();
    if (msg.type === 'focus-request') {
      if (!this.failed && this.crepe) this.crepe.editor.action(ctx => { const view = ctx.get(editorViewCtx); focusScratchCode(view, !this.disposed && !this.deleting && !this.lockTransition && !this.state!.hasPending && !this.state!.conflicted && this.state!.snapshot.version === msg.docVersion && this.state!.draftSeq === msg.draftSeq, () => view.focus()); });
      // VS Code 1.146's preload relays webview focus on a 250 ms poll. Wait
      // through that bookkeeping interval before acknowledging focus; an
      // inner-frame focus event alone can leave another native editor active.
      // A timer also works when an occluded view does not paint frames.
      await new Promise(resolve => setTimeout(resolve, 350));
      const focused = !this.failed && !this.disposed && !this.deleting && !this.lockTransition && !this.state.hasPending && !this.state.conflicted &&
        this.state.snapshot.version === msg.docVersion && this.state.draftSeq === msg.draftSeq &&
        document.hasFocus() && this.editorRoot.contains(document.activeElement);
      this.post({ type: 'focus-ready', paneSessionId: this.options.paneSessionId, requestId: msg.requestId, docVersion: msg.docVersion, draftSeq: msg.draftSeq, focused });
      return;
    }
    if (msg.type === 'delete-prepare') {
      this.closeFind(false);
      this.deleting = msg.requestId; this.setLocked(this.locked); this.hideSend();
      this.post({ type: 'delete-ready', paneSessionId: this.options.paneSessionId, requestId: msg.requestId, docVersion: this.state.snapshot.version, draftSeq: this.state.draftSeq,
        clean: !this.failed && !this.state.hasPending && !this.state.conflicted && this.assetRequests.size === 0 && this.assetWork === 0 && !this.pendingSelection && !this.flusher.waiting && !this.lockTransition });
      return;
    }
    if (msg.type === 'delete-release') { if (this.deleting === msg.requestId) { this.deleting = undefined; this.setLocked(this.locked); } return; }
    if (msg.type === 'selection-result') {
      if (msg.requestId !== this.pendingSelection?.requestId) return;
      clearTimeout(this.selectionTimer);
      this.retainedSelection.hidden = msg.sent;
      this.actionFailure = !msg.sent;
      this.status.textContent = msg.message;
      this.status.setAttribute('role', msg.sent ? 'status' : 'alert');
      this.pendingSelection = undefined; this.send.disabled = false; return;
    }
    if (msg.type === 'document-state') this.setLocked(msg.locked);
    if (msg.type === 'action-error') { if(this.switching&&msg.requestId===this.switchRequestId){this.switching=false;this.switchRequestId=undefined;this.setLocked(this.locked);}this.actionError(msg.message); return; }
    if (msg.type === 'recovery') {
      // No automatic replay. Host will offer explicit recovery choices (t7).
      this.status.textContent = 'A pending draft is available for recovery. Original file is unchanged.'; this.fallback.hidden = false;
      if(this.state.hasPending)this.preserveUnappliedDraft();else this.syncRecoveryControls();return;
    }
    if (result.replace !== undefined && this.crepe) {
      this.hideSend();
      const checked = this.crepe.editor.action(ctx => checkScratchMarkdown(result.replace!, scratchMilkdownCodec(ctx)));
      if (!checked.allowed) { this.fail(checked.reason ?? 'Source cannot be safely edited. Open this file in the text editor.'); return; }
      this.typingPending=false;
      const epochReady=this.compiler?this.openPendingEpoch():Promise.resolve();void epochReady.catch(()=>{});
      this.crepe.editor.action(ctx => {
        const view = ctx.get(editorViewCtx), parsed = scratchMilkdownCodec(ctx).parse(result.replace!);
        const transaction = view.state.tr.replaceWith(0, view.state.doc.content.size, parsed.content).setMeta(SCRATCH_HOST_TRANSACTION, true);
        this.canonicalEdit = { transaction, before: transaction.before, document: transaction.doc, steps: transaction.steps.length };
        this.replacingSource=true;
        try { view.dispatch(transaction); } finally { this.canonicalEdit = undefined;this.replacingSource=false; }
      });
      await epochReady;
    }
    if(msg.type==='apply-ack'&&wasPending&&!this.state.hasPending&&!this.failed&&this.compiler){this.typingPending=false;await this.openPendingEpoch();}
    if (msg.type === 'receipt' && !this.failed && !this.actionFailure && msg.draftSeq === this.state.draftSeq && this.state.hasPending) this.status.textContent = this.state.phase === 'authorized' ? 'Draft retained; waiting for document update.' : 'Draft retained; waiting for validation.';
    this.flusher.changed();
    if (msg.type === 'apply-ack' && !this.failed && !this.actionFailure && !this.state.hasPending) this.status.textContent = ''; // applied is not saved
  }
  private async initialize(markdown: string): Promise<void> {
    try {
      this.crepe = createScratchCrepe({ root: this.editorRoot, defaultValue: markdown, features: { [CrepeFeature.TopBar]: false }, featureConfigs: {
        [CrepeFeature.CodeMirror]: { extensions: this.findView.code.extensions },
        // A compact gutter cannot fit both block controls outside the body.
        // Keep their full hit targets inside the editor scrollport.
        [CrepeFeature.BlockEdit]: { blockHandle: { getPosition: ({ active, blockDom }) => {
          const rect = active.el.getBoundingClientRect();
          // Allow Floating UI's normal left/right flip to use the trailing
          // space inside a block when neither external gutter fits the controls.
          return new DOMRect(rect.x, rect.y, Math.max(0, rect.width - blockDom.getBoundingClientRect().width - 16), rect.height);
        } } },
        [CrepeFeature.ImageBlock]: { onUpload: file => this.uploadImage(file), inlineOnUpload: file => this.uploadImage(file), blockOnUpload: file => this.uploadImage(file), proxyDomURL: href => this.imageDisplay(href) },
      } });
      this.crepe.editor.use($prose(() => this.findView.plugin));
      this.crepe.editor.use($prose(() => this.dated.plugin));
      this.crepe.editor.use($prose(() => this.datedGuard.plugin));
      this.crepe.editor.use($prose(() => this.datedView.plugin));
      // Override Crepe's parallel/default uploader: every image goes through the
      // same bounded host-backed callbacks, with no blob/base64 source fallback.
      this.crepe.editor.config(ctx => ctx.update(uploadConfig.key, previous => ({ ...previous, enableHtmlFileUploader: true, uploader: async (files, schema) => {
        const nodes = [], type = schema.nodes['image-block'] ?? schema.nodes['image'];
        if (!type || this.locked || this.lockTransition || this.failed) return [];
        try { for (const file of Array.from(files)) { if (!file.type.startsWith('image/')) continue; const src = await this.uploadImage(file); const node = type.createAndFill({ src }); if (node) nodes.push(node); } return nodes; }
        catch (error) { this.assetError(error); return []; }
      } })));
      // The vendor image-input preview writes typed URLs straight to <img>,
      // outside proxyDomURL. Own both node views instead of trying to sanitize
      // the DOM after a preview has already fetched its source.
      await this.crepe.editor.remove(imageBlockView); await this.crepe.editor.remove(inlineImageView);
      for (const schema of [imageBlockSchema, imageSchema]) this.crepe.editor.use($view(schema.node, ctx => (initialNode) => {
        const inline = initialNode.isInline, dom = document.createElement(inline ? 'span' : 'figure');
        dom.className = inline ? 'scratch-owned-image scratch-owned-image-inline' : 'scratch-owned-image'; dom.contentEditable = 'false';
        const image = document.createElement('img'), caption = document.createElement(inline ? 'span' : 'figcaption');
        dom.append(image, caption); let alive = true, generation = 0, currentSource: string | undefined;
        const update = (node: ProseNode): boolean => {
          if (node.type !== initialNode.type) return false;
          image.alt = typeof node.attrs['alt'] === 'string' ? node.attrs['alt'] : '';
          caption.textContent = String(node.attrs['caption'] ?? node.attrs['title'] ?? ''); caption.hidden = !caption.textContent;
          const source = String(node.attrs['src'] ?? ''); if (source === currentSource) return true;
          currentSource = source; const version = ++generation; image.removeAttribute('src');
          const proxy = ctx.get(imageBlockConfig.key).proxyDomURL;
          void Promise.resolve(proxy ? proxy(source) : '').then(url => { if (alive && version === generation && url) image.src = url; });
          return true;
        };
        update(initialNode); return { dom, update, destroy: () => { alive = false; generation++; }, selectNode: () => dom.classList.add('ProseMirror-selectednode'), deselectNode: () => dom.classList.remove('ProseMirror-selectednode') };
      }));
      this.crepe.setReadonly(true); // no editable interval while create() awaits plugins
      await this.crepe.editor.remove(history); // native TextDocument is the sole undo authority
      const trusted = JSON.parse(document.head.querySelector('#scratch-validator-source')?.textContent ?? 'null') as unknown;
      if (typeof trusted !== 'string' || !trusted) throw new Error('Missing packaged validator');
      this.validator = createScratchBrowserValidator(trusted);
      this.compiler=this.trustedCompiler();
      this.observer = await observeScratchMarkdown(this.crepe.editor, {
        source: () => this.state!.snapshot,
        canonical: this.isCanonicalEdit,
        creation: this.creation,
        paneSessionId: this.options.paneSessionId,
        prepare: (sequence, base) => this.post({ type: 'validate-draft', paneSessionId: this.options.paneSessionId, draftSeq: sequence, editId: scratchEditId(sequence), baseVersion: base.version, baseDigest: base.digest }),
        validator: this.validator,
        pending:{state:this.state!,compiler:this.compiler,ready:()=>!this.epochChanging&&!this.failed&&!this.disposed,
          frame:frame=>{this.journalSent.set(frame.toSeq,performance.now());this.post(frame);if(!this.journalReceiptTimer)this.watchJournalReceipt();},
          mirror:frame=>this.compilerEpochReady.then(()=>this.compiler!.mirror(frame)),
          staged:()=>{this.typingPending=true;this.hideSend();this.validator?.discardCandidate();this.flusher.changed();if(!this.actionFailure&&this.status.textContent!=='Waiting for a typing gap…')this.status.textContent='Waiting for a typing gap…';},
          idle:document=>{if(this.crepe?.editor.action(ctx=>ctx.get(editorViewCtx).state.doc)!==document)return;this.typingPending=false;void this.dated.compact();this.find.typingIdle();},
        },
        stage: draft => {
          this.hideSend();
          const sequence = this.state!.stage(draft); this.validator?.discardCandidate(); this.flusher.changed();
          if (!this.actionFailure) this.status.textContent = 'Waiting for a typing gap…';
          return sequence;
        },
        canStage: draft => this.state!.canStage(draft),
        rejected: message => this.assetError(new Error(message)),
        eligible: (sequence, base) => !this.disposed && !this.failed && !this.locked && this.deleting === undefined &&
          this.state!.hasPending && this.state!.canCompile(sequence, base.version, base.digest),
        failed: message => this.fail(message),
      }, result => {
        if (this.disposed || this.failed) return;
        if (result.kind === 'proposal') {
          this.candidateProof = result.ticket;
          if (!this.validator?.acceptCandidate(result.ticket)) {
            this.candidateProof = undefined; this.validator?.discardCandidate(true);
            this.fail('Background proof acceptance failed. Local editor text is retained.'); return;
          }
          if (this.state!.authorize(result.draftSeq, result.baseVersion, result.baseDigest, result.ticket?.digest)) { if (!this.actionFailure) this.status.textContent = 'Updating document…'; }
          else { this.candidateProof = undefined; this.validator?.discardCandidate(true); }
        } else {
          this.state!.refuse(result.draftSeq, result.reason ?? 'Unsafe draft');
          this.fail(result.reason ?? 'Draft cannot be safely applied. Local editor text is retained.');
        }
      });
      await this.crepe.create();
      await this.validator.ready;
      if (this.disposed) { this.observer.deactivate(); await this.crepe.destroy(); this.crepe = undefined; return; }
      const checked = this.crepe.editor.action(ctx => checkScratchMarkdown(markdown, scratchMilkdownCodec(ctx)));
      this.setLocked(this.locked);
      if (!checked.allowed) { this.fail(checked.reason ?? 'Markdown cannot be safely edited. Open this file in the text editor.'); return; }
      await this.preparePendingCapture();
      if (!this.failed) { this.captureActive=true;this.observer.activate(); this.toggle.disabled = false; this.findReady = true; this.findBar.setEnabled(true); }
    } catch(error) { this.fail(error instanceof Error?`${error.message}. Original source and pending text are retained.`:'Scratchpad could not be initialized. Original source is unchanged. Open this file in the text editor.'); }
  }
  private assetError(error: unknown): void {
    this.actionError(error instanceof Error ? error.message : 'Image or link could not be inserted.');
  }
  private assetRequest(action: 'pick-link' | 'pick-image' | 'resolve-image', href?: string): Promise<{ href: string; displayUrl: string }> {
    return this.requestAsset({ type: 'asset-request', paneSessionId: this.options.paneSessionId, requestId: `asset_${++this.assetSequence}`, action, ...(action === 'resolve-image' ? { href: href ?? '' } : {}) } as ScratchEditorToHost);
  }
  private requestAsset(message: ScratchEditorToHost): Promise<{ href: string; displayUrl: string }> {
    if (message.type !== 'asset-request' || this.disposed || this.assetRequests.size >= 8 || !parseScratchEditorMessage(message)) return Promise.reject(new Error('Image action is unavailable or exceeds its limits.'));
    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => { this.assetRequests.delete(message.requestId); reject(new Error('Image action timed out; no reference was inserted.')); }, 30_000);
      this.assetRequests.set(message.requestId, { resolve, reject, timer });
      try { this.options.post(message); } catch { clearTimeout(timer); this.assetRequests.delete(message.requestId); reject(new Error('Image request could not be delivered.')); }
    });
  }
  private async imageDisplay(href: string): Promise<string> {
    if (!href) return '';
    const existing = this.displayedImages.get(href); if (existing) return existing;
    const loading = this.displayQueue.then(async () => {
      try { return (await this.assetRequest('resolve-image', href)).displayUrl; }
      catch (error) { this.displayedImages.delete(href); this.assetError(error); return ''; }
    });
    this.displayQueue = loading;
    if (this.displayedImages.size >= 128) this.displayedImages.delete(this.displayedImages.keys().next().value!);
    this.displayedImages.set(href, loading); return loading;
  }
  private async uploadImage(file: File): Promise<string> {
    if (this.closing || this.switching || this.locked || this.lockTransition || this.failed || this.deleting !== undefined || !this.state || !this.crepe || file.size < 1 || file.size > 10_485_760 || !['image/png', 'image/jpeg', 'image/gif', 'image/webp'].includes(file.type)) throw new Error('Choose a PNG, JPEG, GIF or WebP image of at most 10 MiB while editing.');
    const doc = this.crepe.editor.action(ctx => ctx.get(editorViewCtx).state.doc), sequence = this.state.draftSeq;
    try {
      const capture=await this.flusher.flush();
      if(capture.draftSeq!==sequence||this.disposed||this.closing||this.switching||this.failed||this.locked||this.lockTransition||this.deleting!==undefined||this.state.draftSeq!==sequence||this.crepe.editor.action(ctx=>ctx.get(editorViewCtx).state.doc!==doc))throw new Error('Scratchpad changed while preparing the image; retry.');
      const bytes = new Uint8Array(await file.arrayBuffer());
      let binary = ''; for (let start = 0; start < bytes.length; start += 8192) binary += String.fromCharCode(...bytes.subarray(start, start + 8192));
      const result = await this.requestAsset({ type: 'asset-request', paneSessionId: this.options.paneSessionId, requestId: `asset_${++this.assetSequence}`, action: 'upload-image', name: file.name || 'pasted-image', mediaType: file.type as 'image/png', dataBase64: btoa(binary) });
      if (!result.href || this.disposed || this.closing || this.switching || this.locked || this.lockTransition || this.failed || this.deleting !== undefined || this.state.conflicted || this.state.draftSeq !== sequence || this.crepe.editor.action(ctx => ctx.get(editorViewCtx).state.doc !== doc)) throw new Error('Scratchpad changed while uploading; retry inserting the image.');
      return result.href;
    } catch (error) { this.assetError(error); throw error; }
  }
  private async pickAsset(action: 'pick-link' | 'pick-image'): Promise<void> {
    if (this.dateSelectionActive()) throw new Error('Use the text editor to change dated section boundaries.');
    if (this.closing || this.switching || !this.crepe || this.locked || this.lockTransition || this.failed || this.deleting !== undefined || !this.state) return;
    const view = this.crepe.editor.action(ctx => ctx.get(editorViewCtx)), doc = view.state.doc, selection = view.state.selection;
    const sequence=this.state.draftSeq,capture=await this.flusher.flush();
    if(capture.draftSeq!==sequence||this.disposed||this.closing||this.switching||this.failed||this.locked||this.lockTransition||this.deleting!==undefined||this.state.draftSeq!==sequence||view.state.doc!==doc)throw new Error('Scratchpad changed while preparing the asset; retry.');
    const result = await this.assetRequest(action);
    if (!result.href) return; // user cancelled
    if (this.disposed || this.closing || this.switching || this.locked || this.lockTransition || this.failed || this.deleting !== undefined || this.state.conflicted || this.state.draftSeq!==sequence || view.state.doc !== doc) throw new Error('Scratchpad changed while choosing a file; retry.');
    const tr = view.state.tr.setSelection(selection);
    if (action === 'pick-image') {
      const type = view.state.schema.nodes['image-block'] ?? view.state.schema.nodes['image'];
      if (!type) throw new Error('Image authoring is unavailable.');
      view.dispatch(tr.replaceSelectionWith(type.create({ src: result.href })).scrollIntoView());
    } else {
      const link = view.state.schema.marks['link']; if (!link) throw new Error('Link authoring is unavailable.');
      const label = doc.textBetween(selection.from, selection.to, '\n\n') || result.href;
      view.dispatch(tr.replaceSelectionWith(view.state.schema.text(label, [link.create({ href: result.href })]), false).scrollIntoView());
    }
  }
  private async insertImageFiles(files: FileList, coordinates?: { left: number; top: number }): Promise<void> {
    if (this.closing || this.switching || !this.crepe || this.locked || this.lockTransition || this.failed || this.deleting !== undefined || this.disposed) return;
    const view = this.crepe.editor.action(ctx => ctx.get(editorViewCtx)), doc = view.state.doc;
    const position = coordinates ? view.posAtCoords(coordinates)?.pos : undefined;
    const selection = position === undefined ? view.state.selection : TextSelection.near(doc.resolve(position));
    const type = view.state.schema.nodes['image-block'] ?? view.state.schema.nodes['image'];
    if (!type) throw new Error('Image authoring is unavailable.');
    this.assetWork++;
    try {
    const nodes = [];
    for (const file of Array.from(files)) nodes.push(type.create({ src: await this.uploadImage(file) }));
    if (this.disposed || this.closing || this.switching || this.locked || this.lockTransition || this.failed || this.deleting !== undefined || view.state.doc !== doc) throw new Error('Scratchpad changed while uploading; retry inserting the image.');
    view.dispatch(view.state.tr.setSelection(selection).replaceSelection(new Slice(Fragment.fromArray(nodes), 0, 0)).scrollIntoView());
    } finally { this.assetWork--; }
  }
  // The clipboard plugin precedes the upload plugin and consumes HTML. Capture
  // files before either plugin so mixed HTML/file clipboard input cannot bypass
  // the host boundary. Drop shares exactly the same captured insertion path.
  private readonly pasteFiles = (event: ClipboardEvent): void => {
    if (!this.authoringTarget(event.target)) return;
    const files = event.clipboardData?.files; if (!files?.length) return;
    event.preventDefault(); event.stopPropagation();
    void this.insertImageFiles(files).catch(error => this.assetError(error));
  };
  private readonly dropFiles = (event: DragEvent): void => {
    if (!this.authoringTarget(event.target)) return;
    const files = event.dataTransfer?.files; if (!files?.length) return;
    event.preventDefault(); event.stopPropagation();
    void this.insertImageFiles(files, { left: event.clientX, top: event.clientY }).catch(error => this.assetError(error));
  };
  private readonly pasteUrl = (event: ClipboardEvent): void => {
    if (this.closing || this.switching || !this.crepe || this.locked || this.lockTransition || this.failed || this.deleting !== undefined || event.clipboardData?.files.length) return;
    if (!this.authoringTarget(event.target)) return;
    const text = event.clipboardData?.getData('text/plain') ?? '';
    if (!/^https?:\/\/[^\s]+$/i.test(text)) return;
    const view = this.crepe.editor.action(ctx => ctx.get(editorViewCtx));
    if (view.state.selection.$from.parent.type.spec.code || (event.target instanceof Element && event.target.closest('.cm-editor'))) return;
    try {
      const url = new URL(text); if (!['http:', 'https:'].includes(url.protocol)) return;
      const link = view.state.schema.marks['link']; if (!link) return;
      event.preventDefault(); event.stopPropagation();
      const selection=view.state.selection,document=view.state.doc,state=this.state,sequence=state?.draftSeq;
      if(!state||sequence===undefined)return;
      const label=document.textBetween(selection.from,selection.to,'\n\n')||text;
      this.assetWork++;
      void(async()=>{
        try{
          const captured=await this.flusher.flush();
          if(captured.draftSeq!==sequence||this.disposed||this.closing||this.switching||this.locked||this.lockTransition||this.failed||this.deleting!==undefined||state!==this.state||state.conflicted||state.draftSeq!==sequence||view.state.doc!==document)throw new Error('Scratchpad changed while preparing the pasted link; retry.');
          view.dispatch(view.state.tr.setSelection(selection).replaceSelectionWith(view.state.schema.text(label,[link.create({href:text})]),false).scrollIntoView());
        }catch(error){this.assetError(error);}finally{this.assetWork--;}
      })();
    } catch (error) { this.assetError(error); }
  };
  private authoringTarget(target: EventTarget | null): boolean {
    return target instanceof Element && this.editorRoot.contains(target) && !!target.closest('.ProseMirror') &&
      !target.closest('input,textarea,select,[contenteditable="false"]');
  }
  private captureSelection(): ScratchSelectionSend | undefined {
    const selected = this.selected, state = this.state;
    if (!selected || !state || !this.crepe || this.lockTransition || this.failed || this.deleting !== undefined || this.pendingSelection) return;
    const sameDocument = this.crepe.editor.action(ctx => ctx.get(editorViewCtx).state.doc === selected.doc);
    if (!sameDocument || state.conflicted || selected.dateLabels && selected.dateLabels !== this.dateLabels) {
      this.retainedSelection.value = selected.text; this.retainedSelection.hidden = false;
      this.status.textContent = 'Selection source changed; reselect and retry Send.'; this.hideSend(); return;
    }
    return Object.freeze({ type: 'send-selection', requestId: `send_${++this.sendSequence}`, paneSessionId: this.options.paneSessionId,
      draftSeq: state.draftSeq, docVersion: state.snapshot.version, selectedText: selected.text });
  }
  private readonly hideSend = (): void => { this.selected = undefined; this.captured = undefined; this.send.hidden = true; };
  private openFind(focusQuery = true): void {
    if (!this.findReady || this.failed || this.disposed || this.deleting !== undefined) return;
    const focused = document.activeElement;
    if (focused instanceof HTMLElement && this.editorRoot.contains(focused)) this.findOrigin = focused;
    else if (!this.findOrigin?.isConnected || !this.editorRoot.contains(this.findOrigin)) this.findOrigin = this.crepe?.editor.action(ctx => ctx.get(editorViewCtx).dom);
    this.findSuppressSend = true; this.hideSend(); this.find.open(); if (focusQuery) { this.findBar.query.focus(); this.findBar.query.select(); }
  }
  private closeFind(restore = true): void {
    if (this.find.state.phase === 'closed') return;
    this.find.close();
    if (restore && !this.disposed) {
      const origin = this.findOrigin?.isConnected ? this.findOrigin : this.crepe?.editor.action(ctx => ctx.get(editorViewCtx).dom);
      if (origin && this.editorRoot.contains(origin)) origin.focus({ preventScroll: true });
    }
  }
  private readonly rememberFindOrigin = (event: FocusEvent): void => {
    if (event.target instanceof HTMLElement && !event.target.closest('input,textarea,select,button')) {
      this.findOrigin = event.target; this.find.stopReveal(); this.findView.stopReveal();
    }
  };
  private readonly findNoteIntent = (event: Event): void => {
    if (event.target instanceof Element && !this.findBar.element.contains(event.target)) { this.find.stopReveal(); this.findView.stopReveal(); }
    if (event.target instanceof Element && this.editorRoot.contains(event.target) &&
      !event.target.closest('button,input,textarea,select,[role="menu"],[role="listbox"]')) this.findSuppressSend = false;
  };
  private readonly findScrollIntent = (): void => { this.find.stopReveal(); this.findView.stopReveal(); };
  private readonly selectionChanged = (): void => {
    if (this.findSuppressSend || this.findBar.element.contains(document.activeElement)) { this.hideSend(); return; }
    // Keyboard navigation to the action may collapse the DOM selection. Keep
    // the already captured snapshot; document-changing transactions invalidate it.
    const current = window.getSelection();
    if (document.activeElement === this.send && this.selected && (!current || current.isCollapsed)) return;
    if (!this.crepe || !this.state || this.lockTransition || this.failed || this.deleting !== undefined || this.state.conflicted || this.pendingSelection) { this.hideSend(); return; }
    const selection = window.getSelection();
    if (!selection || selection.isCollapsed || !selection.anchorNode || !selection.focusNode ||
      !this.editorRoot.contains(selection.anchorNode) || !this.editorRoot.contains(selection.focusNode)) { this.hideSend(); return; }
    let selected: { readonly text: string; readonly doc: ProseNode; readonly dateLabels?: ScratchDateLabelProjection };
    try {
      selected = this.crepe.editor.action(ctx => {
        const view = ctx.get(editorViewCtx), range = selection.getRangeAt(0);
        const anchorElement = selection.anchorNode!.nodeType === Node.ELEMENT_NODE ? selection.anchorNode as Element : selection.anchorNode!.parentElement;
        const focusElement = selection.focusNode!.nodeType === Node.ELEMENT_NODE ? selection.focusNode as Element : selection.focusNode!.parentElement;
        const code = anchorElement?.closest('.cm-editor'), endCode = focusElement?.closest('.cm-editor');
        if ((code || endCode) && code !== endCode) throw new Error('Mixed code selection is not synchronized.');
        // Crepe forwards CodeMirror's selection to the outer ProseMirror state.
        // Its opaque node view cannot be mapped through posAtDOM.
        if (!code) {
          const mapped = extractScratchVisibleSelection(view, range, this.dateLabels, this.datedHidden.ranges);
          if (!mapped) throw new Error('Selection display is not current.');
          return { text: mapped.text, doc: view.state.doc, ...(mapped.dateLabels ? { dateLabels: mapped.dateLabels } : {}) };
        }
        const { from, to } = view.state.selection;
        if (this.datedHidden.ranges.some(range => from < range.to && to > range.from)) throw new Error('Expand the day before sending its hidden content.');
        const text = view.state.doc.textBetween(from, to, '\n\n', node => node.type.name === 'hardbreak' ? '\n' : typeof node.attrs['alt'] === 'string' ? node.attrs['alt'] : '');
        if (text !== selection.toString()) throw new Error('Code selection is not synchronized.');
        return { text, doc: view.state.doc };
      });
    } catch { this.hideSend(); return; }
    if (!selected.text || !parseScratchEditorMessage({ type: 'send-selection', requestId: 'send_1', paneSessionId: this.options.paneSessionId, draftSeq: this.state.draftSeq, docVersion: this.state.snapshot.version, selectedText: selected.text })) { this.hideSend(); return; }
    this.selected = selected;
    const rect = selection.getRangeAt(0).getBoundingClientRect();
    this.send.style.left = `${Math.max(4, Math.min(rect.left, window.innerWidth - 120))}px`;
    this.send.style.top = `${Math.max(4, Math.min(rect.bottom + 4, window.innerHeight - 40))}px`;
    this.send.hidden = false;
  };
  private readonly datePointerSelection = (): void => {
    const selection = window.getSelection();
    // A repeated native drag can end at the same offsets, so the browser need
    // not emit selectionchange after Send dismissed the previous snapshot.
    if (scratchSelectionInDate(selection?.anchorNode ?? null) || scratchSelectionInDate(selection?.focusNode ?? null))
      queueMicrotask(() => { if (!this.disposed) this.selectionChanged(); });
  };
  private readonly copyDateSelection = (event: ClipboardEvent): void => {
    if (!this.crepe || !(event.target instanceof Node) || !this.editorRoot.contains(event.target)) return;
    const selection = window.getSelection(); if (!selection?.rangeCount || selection.isCollapsed) return;
    const mapped = this.crepe.editor.action(ctx => extractScratchVisibleSelection(ctx.get(editorViewCtx), selection.getRangeAt(0), this.dateLabels, this.datedHidden.ranges));
    if (!mapped?.dateLabels && (mapped || !scratchRangeTouchesDate(this.editorRoot, selection.getRangeAt(0)))) return;
    event.preventDefault(); event.stopImmediatePropagation();
    if (mapped?.dateLabels && event.clipboardData) { event.clipboardData.clearData(); event.clipboardData.setData('text/plain', mapped.text); }
  };
  private dateSelectionActive(): boolean {
    const selection = window.getSelection(); if (!selection?.rangeCount || !selection.anchorNode || !selection.focusNode ||
      !this.editorRoot.contains(selection.anchorNode) || !this.editorRoot.contains(selection.focusNode)) return false;
    if (scratchSelectionInDate(selection.anchorNode) || scratchSelectionInDate(selection.focusNode)) return true;
    // Ordinary collapsed body typing does no document or label-table walk.
    return !selection.isCollapsed && scratchRangeTouchesDate(this.editorRoot, selection.getRangeAt(0));
  }
  private readonly protectDateSelection = (event: Event): void => {
    if (!this.crepe || !(event.target instanceof Node) || !this.editorRoot.contains(event.target)) return;
    if (!this.dateSelectionActive()) return;
    const deleting = event instanceof KeyboardEvent && ['Backspace','Delete'].includes(event.key) ||
      event instanceof InputEvent && ['deleteContentBackward','deleteContentForward'].includes(event.inputType);
    const selection = window.getSelection(), range = selection?.rangeCount ? selection.getRangeAt(0) : undefined;
    if (deleting && range && !range.collapsed && !scratchSelectionInDate(range.startContainer) && !scratchSelectionInDate(range.endContainer)) {
      const complete = this.crepe.editor.action(ctx => {
        const view = ctx.get(editorViewCtx);
        try {
          const from = view.posAtDOM(range.startContainer,range.startOffset), to = view.posAtDOM(range.endContainer,range.endOffset);
          // PM text selections bias DOM block boundaries inward by one token.
          if (view.state.selection.from < from || view.state.selection.from > from+1 ||
              view.state.selection.to > to || view.state.selection.to < to-1) return false;
          return this.datedGuard.canDeleteSelection(view.state);
        } catch { return false; }
      });
      if (complete) return;
    }
    event.preventDefault(); event.stopImmediatePropagation();
    this.dayStatus.textContent = 'Use the text editor to change dated section boundaries.'; this.dayStatus.hidden = false;
  };
  private readonly keydown = (event: KeyboardEvent): void => {
    const target = event.target instanceof Element ? event.target : undefined;
    if (event.key === 'Backspace' || event.key === 'Delete' || event.key.length === 1 && !event.ctrlKey && !event.metaKey && !event.altKey) { this.protectDateSelection(event); if (event.defaultPrevented) return; }
    const otherField = target?.closest('input,textarea,select') && target !== this.findBar.query;
    const findTarget = !!target && (this.editorRoot.contains(target) || this.findBar.element.contains(target));
    if (target && this.editorRoot.contains(target) && !target.closest('button,input,textarea,select') &&
      !event.isComposing && event.keyCode !== 229 && ['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown', 'Home', 'End', 'PageUp', 'PageDown', ' '].includes(event.key)) this.findScrollIntent();
    if (!otherField && findTarget && !event.isComposing && event.keyCode !== 229 && !this.findBar.composing) {
      if (event.ctrlKey !== event.metaKey && !event.altKey && !event.shiftKey && event.key.toLowerCase() === 'f' && this.findReady && !this.failed && this.deleting === undefined) {
        event.preventDefault(); event.stopPropagation(); this.openFind(); return;
      }
      if (this.find.state.phase !== 'closed' && event.key === 'Escape') { event.preventDefault(); event.stopPropagation(); this.closeFind(); return; }
      if (target === this.findBar.query && event.key === 'Enter') { event.preventDefault(); event.stopPropagation(); this.find.move(event.shiftKey ? -1 : 1); return; }
    }
    const saveShortcut = (event.ctrlKey || event.metaKey) && !event.altKey && event.key.toLowerCase() === 's';
    if ((this.findBar.composing || event.isComposing || event.keyCode === 229) && !saveShortcut) return;
    const selecting = event.shiftKey && ['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown', 'Home', 'End', 'PageUp', 'PageDown'].includes(event.key) ||
      (event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 'a';
    if (selecting && target && this.editorRoot.contains(target) && !target.closest('button,input,textarea,select')) this.findSuppressSend = false;
    // Native form controls own editing history and focus navigation. Save is
    // still a document action and must use the explicit acknowledgement barrier.
    // CodeMirror's contenteditable surface still uses document Undo/Redo.
    if (event.target instanceof Element && event.target.closest('input,textarea,select') &&
      (!(event.ctrlKey || event.metaKey) || event.altKey || event.key.toLowerCase() !== 's')) {
      // The VS Code preload prevents native undo and forwards it to the host.
      // Keep textbox history local while leaving the browser default intact.
      if ((event.ctrlKey || event.metaKey) && !event.altKey && ['z', 'y'].includes(event.key.toLowerCase())) event.stopPropagation();
      return;
    }
    if (event.key === 'Tab' && !event.shiftKey && !event.ctrlKey && !event.metaKey && !event.altKey && !this.send.hidden && document.activeElement !== this.send) {
      this.selectionChanged();
      this.captured = this.captureSelection();
      if (this.captured) { event.preventDefault(); event.stopPropagation(); this.send.focus(); }
      return;
    }
    if (event.key === 'Escape') { this.hideSend(); return; }
    if (!(event.ctrlKey || event.metaKey) || event.altKey || !this.state || this.failed) return;
    const key = event.key.toLowerCase();
    const action = key === 's' ? 'save' : key === 'z' ? event.shiftKey ? 'redo' : 'undo' : key === 'y' ? 'redo' : undefined;
    if (!action) return;
    event.preventDefault(); event.stopPropagation();
    if (this.closing || this.switching || this.creating || this.deleting !== undefined || (action !== 'save' && (this.locked || this.state.conflicted))) return;
    if (this.lockTransition) return;
    this.clearActionFailure();
    const sequence = this.state.draftSeq;
    void this.flusher.flush().then(captured => {
      if (captured.draftSeq !== sequence || this.state!.draftSeq !== sequence || this.disposed || this.failed) throw new Error('Scratchpad changed while preparing the action; retry.');
      this.post({type:action,paneSessionId:this.options.paneSessionId,draftSeq:sequence,docVersion:this.state!.snapshot.version});
    }).catch(error => { if (!this.disposed) this.actionError(error instanceof Error ? error.message : 'Action could not confirm the captured draft; text retained.'); });
  };
  async dispose(): Promise<void> {
    if (this.lockTransition && !this.lockTransition.cancelled) { this.lockTransition.cancelled = true; this.post({type:'lock-cancel',paneSessionId:this.options.paneSessionId,requestId:this.lockTransition.requestId}); }
    this.unlockEntry?.(false); this.unlockEntry = undefined;
    this.localRecovery?.dispose();this.localRecovery=undefined;
    if(this.recoveryTransfer){this.recoveryTransfer.cancelled=true;this.recoveryTransfer.compiler?.dispose();clearTimeout(this.recoveryTransfer.timer);this.recoveryTransfer=undefined;}
    this.compiler?.dispose();clearTimeout(this.journalReceiptTimer);this.journalSent.clear();
    if(this.capabilityWait){clearTimeout(this.capabilityWait.timer);this.capabilityWait.reject(new Error('Pane closed during negotiation'));this.capabilityWait=undefined;}
    if(this.journalWait){clearTimeout(this.journalWait.timer);this.journalWait.reject(new Error('Pane closed during journal opening'));this.journalWait=undefined;}
    this.flusher.dispose(); clearTimeout(this.lockTransition?.timer); this.lockTransition = undefined;
    this.datedView.dispose(); this.dated.dispose(); this.find.dispose(); this.findView.dispose();
    this.editorRoot.removeEventListener('focusin', this.rememberFindOrigin);
    this.editorRoot.removeEventListener('mouseup', this.datePointerSelection); this.findOrigin = undefined;
    this.scrollport.removeEventListener('wheel', this.findScrollIntent, true);
    this.scrollport.removeEventListener('touchstart', this.findScrollIntent, true);
    this.disposed = true; this.observer?.deactivate(); this.validator?.dispose(); clearTimeout(this.selectionTimer); document.removeEventListener('selectionchange', this.selectionChanged);
    for (const pending of this.assetRequests.values()) { clearTimeout(pending.timer); pending.reject(new Error('Scratchpad pane closed.')); } this.assetRequests.clear();
    this.root.removeEventListener('copy', this.copyDateSelection, true);
    for (const type of ['beforeinput', 'cut', 'paste']) this.root.removeEventListener(type, this.protectDateSelection, true);
    this.root.removeEventListener('paste', this.pasteFiles, true);
    this.root.removeEventListener('drop', this.dropFiles, true);
    this.root.removeEventListener('paste', this.pasteUrl, true);
    this.root.removeEventListener('pointerdown', this.findNoteIntent, true);
    this.root.removeEventListener('keydown', this.keydown, true); this.root.removeEventListener('scroll', this.hideSend, true);
    await this.initialization; this.observer?.deactivate(); if (this.crepe) await this.crepe.destroy();
    this.root.replaceChildren();
  }
}

// The host supplies only a validated opaque session token. No note content is
// interpolated into HTML. Browser fixtures import this module without booting.
declare const acquireVsCodeApi: undefined | (() => { postMessage(message: unknown): void });
const bootstrapRoot = typeof document === 'undefined' ? null : document.getElementById('scratch-editor');
const bootstrapSession = bootstrapRoot?.dataset['paneSession'];
if (bootstrapRoot && bootstrapSession && typeof acquireVsCodeApi === 'function') {
  const api = acquireVsCodeApi(), pane = new ScratchEditorPane(bootstrapRoot, { paneSessionId: bootstrapSession, post: m => api.postMessage(m) });
  window.addEventListener('message', event => { void pane.receive(event.data).catch(() => { /* receive exposes initialization failures inside the pane */ }); });
  window.addEventListener('pagehide', () => { void pane.dispose(); }, { once: true });
  api.postMessage({ type: 'editor-ready', paneSessionId: bootstrapSession, rendererSessionId: crypto.randomUUID() });
}
