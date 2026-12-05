/** VS Code-free, one-per-TextDocument edit controller. Activation supplies the
 * native document operations (t7), and t5 supplies durable recovery operations. */
import { createHash } from 'node:crypto';
import { parseScratchEditorMessage, parseScratchHostMessage, sameScratchDraft, type ScratchDraftProposal, type ScratchHostToEditor, type ScratchValidationIntent } from './scratch-editor-protocol.js';
import type { ScratchValidationClient, ScratchValidationIdentity, ScratchValidationResult } from './scratch-validation-client.js';
import { ScratchPendingJournal, sameScratchJournalIdentity, type ScratchJournalHeader, type ScratchJournalFrame, type ScratchJournalReceipt, type ScratchJournalCheckpoint, type ScratchJournalCapability } from './scratch-pending-journal.js';
import type { ScratchSnapshot } from './scratch-editor-state.js';

export interface ScratchTextEdit { readonly baseVersion: number; readonly start: number; readonly end: number; readonly text: string }
export interface ScratchDocumentControllerDeps {
  read(): { readonly version: number; readonly markdown: string };
  applyEdit(edit: ScratchTextEdit): Promise<boolean>;
  /** Must persist before receipt; errors refuse application. */
  retainDraft(draft: ScratchDraftProposal): Promise<void>;
  /** Clear only this exact applied draft, never a newer recovery record. */
  draftApplied(draft: ScratchDraftProposal): Promise<void>;
  admit(source: string, draft: string, base: ScratchSnapshot, identity: ScratchValidationIdentity): ScratchValidationResult | Promise<ScratchValidationResult>;
  validation?: Pick<ScratchValidationClient, 'acceptCandidate' | 'confirmCandidate' | 'discardCandidate' | 'invalidateBase'> & { readonly available?: boolean } | undefined;
  journal?: {
    readonly documentUri: string; readonly windowSessionId: string;
    begin(header: ScratchJournalHeader): Promise<ScratchJournalReceipt>;
    append(frame: ScratchJournalFrame): Promise<ScratchJournalReceipt>;
    release(header: ScratchJournalHeader): Promise<void>;
    clear(header: ScratchJournalHeader, checkpoint: ScratchJournalCheckpoint, owns: () => boolean): Promise<boolean>;
  } | undefined;
  warn(message: string): void;
}
export const scratchDigest = (text: string): string => createHash('sha256').update(text, 'utf8').digest('hex');

export function minimalScratchEdit(before: string, after: string, baseVersion: number): ScratchTextEdit {
  let start = 0, suffix = 0;
  while (start < before.length && start < after.length && before[start] === after[start]) start++;
  const high = (s: string, i: number): boolean => /[\uD800-\uDBFF]/.test(s[i] ?? '');
  const low = (s: string, i: number): boolean => /[\uDC00-\uDFFF]/.test(s[i] ?? '');
  if (high(before, start - 1) && low(before, start)) start--;
  while (suffix < before.length - start && suffix < after.length - start && before[before.length - 1 - suffix] === after[after.length - 1 - suffix]) suffix++;
  if (low(before, before.length - suffix) && high(before, before.length - suffix - 1)) suffix--;
  return { baseVersion, start, end: before.length - suffix, text: after.slice(start, after.length - suffix) };
}

interface Pane {
  readonly id: string;
  readonly post: (message: ScratchHostToEditor) => void | boolean | PromiseLike<void | boolean>;
  locked: boolean;
  attached: boolean;
  capability?: ScratchJournalCapability | undefined;
  journal?: ScratchPendingJournal | undefined;
  journalWrites?: Promise<void> | undefined;
  journalDurable?: number | undefined;
  openingJournal?: {readonly ledger:ScratchPendingJournal;promise:Promise<void>;readonly frames:Map<number,Promise<void>>} | undefined;
  checkpoint?: ScratchJournalCheckpoint | undefined;
  acknowledgedCheckpoint?: ScratchJournalCheckpoint | undefined;
  latest?: ScratchDraftProposal | undefined;
  durable?: ScratchDraftProposal | undefined;
  reportedBaseVersion?: number;
  cancelledParent?: { readonly editId: string; readonly baseVersion: number; readonly baseDigest: string } | undefined;
  appliedSeq: number;
  failure?: string | undefined;
  ack?: { readonly editId: string; readonly baseVersion: number; readonly baseDigest: string; readonly snapshot: ScratchSnapshot; readonly request: ScratchDraftProposal } | undefined;
}

interface Preparation {
  readonly pane: Pane; readonly draft: ScratchDraftProposal; readonly base: ScratchSnapshot;
  readonly promise: Promise<ScratchValidationResult>;
  resolve(value: ScratchValidationResult): void; reject(error: Error): void;
  required: boolean; settled: boolean; cancelled: boolean;
}

export class ScratchDocumentController {
  private readonly panes = new Map<string, Pane>();
  private readonly jobs: { pane: Pane; draft: ScratchDraftProposal }[] = [];
  private receipts: Promise<void> = Promise.resolve();
  private readonly pendingReceipts = new Map<Pane, { draft: ScratchDraftProposal; promise: Promise<void> }>();
  private worker: Promise<void> | undefined;
  private inFlight: { readonly pane: Pane; readonly draft: ScratchDraftProposal; readonly base: ScratchSnapshot } | undefined;
  private known: ScratchSnapshot;
  private preparation: Preparation | undefined;
  private activePreparation: Preparation | undefined;
  private queuedPreparation: Preparation | undefined;
  private validationIntent: ScratchValidationIntent | undefined;
  private frozen = false;
  private disposed = false;
  private readonly waiters = new Set<() => void>();
  private journalJobs = 0;
  private detachedPending = false;
  private readonly releases = new Set<Promise<void>>();
  private paneSequence(pane: Pane): number { return Math.max(pane.latest?.draftSeq ?? 0, pane.journal?.throughSeq ?? 0,pane.openingJournal?.ledger.throughSeq??0); }

  constructor(private readonly deps: ScratchDocumentControllerDeps) { this.known = this.read(); }
  private read(): ScratchSnapshot { const value = this.deps.read(); return { ...value, digest: scratchDigest(value.markdown) }; }
  private async post(pane: Pane, message: ScratchHostToEditor): Promise<boolean> {
    if (!pane.attached) return false;
    if (!parseScratchHostMessage(message)) {
      this.frozen = true; pane.failure = 'Document exceeds rich editor transport limits; original source is retained. Use the text editor.';
      try { await pane.post({ type: 'conflict', paneSessionId: pane.id, draftSeq: this.paneSequence(pane), message: pane.failure }); }
      catch { this.deps.warn('Scratchpad limit notice could not be delivered.'); }
      this.notify(); return false;
    }
    try { if (await pane.post(message) === false) { this.deps.warn('Scratchpad message was not delivered; recovery data is retained.'); this.notify(); return false; } }
    catch { this.deps.warn('Scratchpad message delivery failed; recovery data is retained.'); this.notify(); return false; }
    this.notify(); return true;
  }
  private notify(): void { for (const check of this.waiters) check(); }
  private conflict(pane: Pane, seq: number, message: string): void {
    this.cancelPreparations(pane);
    this.deps.validation?.invalidateBase();
    pane.failure = message;
    this.post(pane, { type: 'conflict', paneSessionId: pane.id, draftSeq: seq, message });
  }
  addPane(id: string, post: Pane['post'], locked: boolean): void {
    if (this.disposed || this.panes.has(id) || !parseScratchEditorMessage({ type: 'editor-ready', paneSessionId: id })) throw new Error('Invalid or duplicate editor session');
    const pane: Pane = { id, post, locked, attached: true, appliedSeq: 0 };
    this.panes.set(id, pane);
    this.post(pane, { type: 'document-state', paneSessionId: id, ...this.read(), locked });
  }
  removePane(id: string): void {
    const pane = this.panes.get(id);
    if (!pane) return;
    this.cancelPreparations(pane);
    this.detachedPending ||= this.paneSequence(pane)>pane.appliedSeq;
    pane.attached = false; // accepted jobs continue; never cancel them on tab disposal
    this.notify();
    // Durable recovery owns unapplied bytes. Accepted work retains its own pane
    // reference; the live-session map must not retain every closed editor.
    this.panes.delete(id);
    this.releasePaneJournal(pane);
  }
  validationUnavailable(): void {
    if (this.disposed) return;
    this.frozen = true;
    for (const pane of this.panes.values()) this.conflict(pane, this.paneSequence(pane), 'Background Markdown validation is unavailable; source and recovery drafts are retained. Reopen or use the text editor.');
  }
  setLocked(id: string, locked: boolean): void { const pane = this.panes.get(id); if (pane?.attached) pane.locked = locked; }
  get hasPending(): boolean { return this.detachedPending || this.journalJobs > 0 || this.jobs.length > 0 || this.inFlight !== undefined || [...this.panes.values()].some(p => this.paneSequence(p) > p.appliedSeq); }
  get conflicted(): boolean { return this.frozen; }
  get snapshot(): ScratchSnapshot { return this.read(); }

  private releasePaneJournal(pane: Pane): void {
    const opening=pane.openingJournal,store=this.deps.journal;
    if(opening&&store){
      const release=Promise.all([opening.promise.catch(()=>{}),...Array.from(opening.frames.values(),promise=>promise.catch(()=>{}))]).then(()=>store.release(opening.ledger.header)).catch(()=>this.deps.warn('Scratchpad journal memory could not be released; durable recovery retained.'));
      this.releases.add(release);void release.finally(()=>this.releases.delete(release));
    }
    const header=pane.journal?.header;if(!header||!store||opening&&sameScratchJournalIdentity(opening.ledger.header,header))return;
    const release=(pane.journalWrites??Promise.resolve()).catch(()=>{}).then(()=>store.release(header)).catch(()=>this.deps.warn('Scratchpad journal memory could not be released; durable recovery retained.'));
    this.releases.add(release);void release.finally(()=>this.releases.delete(release));
  }
  private async negotiateJournal(pane: Pane, fingerprint: string): Promise<void> {
    const store=this.deps.journal;
    if(!store||this.frozen||pane.failure||this.deps.validation?.available===false||this.paneSequence(pane)>0&&!pane.capability)throw new Error('Deferred capture is not ready for this pane');
    if(pane.capability&&pane.capability.codecFingerprint!==fingerprint)throw new Error('Cannot change a negotiated codec');
    pane.capability??={type:'journal-capability',schemaVersion:2,documentUri:store.documentUri,windowSessionId:store.windowSessionId,paneSessionId:pane.id,codecFingerprint:fingerprint};
    if(!await this.post(pane,pane.capability))throw new Error('Journal capability could not be delivered');
  }
  private journalWrite(pane: Pane, job: () => Promise<ScratchJournalReceipt>): Promise<void> {
    this.journalJobs++;this.notify();
    const write=(pane.journalWrites??Promise.resolve()).then(job).then(async receipt=>{
      if(!pane.journal||!sameScratchJournalIdentity(pane.journal.header,receipt)||receipt.durableThroughSeq>pane.journal.throughSeq||receipt.durableThroughSeq<(pane.journalDurable??0))throw new Error('Invalid durable journal receipt');
      pane.journalDurable=receipt.durableThroughSeq;
      if(pane.attached&&!await this.post(pane,receipt))throw new Error('Journal receipt could not be delivered');
    }).catch(error=>{this.conflict(pane,this.paneSequence(pane),'Pending edits could not be confirmed durable; keep the pane open and copy its text.');throw error;}).finally(()=>{this.journalJobs--;this.notify();});
    // Do not swallow the lane failure: later accepted frames cannot bridge a
    // failed durable prefix. Ownership persists after detach.
    pane.journalWrites=write;void write.catch(()=>{});
    this.receipts=Promise.all([this.receipts,write.catch(()=>{})]).then(()=>{});return write;
  }
  /** Accept a bounded next stream before awaiting old acknowledgement/IO tails.
   * Recovery ownership survives detach; it never authorizes source changes. */
  private startJournal(pane:Pane,header:ScratchJournalHeader):Promise<void>{
    const opening=pane.openingJournal;
    if(opening){
      if(sameScratchJournalIdentity(opening.ledger.header,header)&&opening.ledger.header.startSeq===header.startSeq&&opening.ledger.header.markdown===header.markdown)return opening.promise;
      return Promise.reject(new Error('Another journal epoch is opening'));
    }
    const cap=pane.capability,store=this.deps.journal,old=pane.journal;
    if(!cap||!store||this.frozen||pane.failure||header.documentUri!==cap.documentUri||header.windowSessionId!==cap.windowSessionId||header.codecFingerprint!==cap.codecFingerprint||header.baseVersion!==this.known.version||header.baseDigest!==this.known.digest||header.markdown!==this.known.markdown||scratchDigest(header.markdown)!==header.baseDigest||header.startSeq!==this.paneSequence(pane))return Promise.reject(new Error('Journal does not own the canonical base'));
    if(old&&old.throughSeq>pane.appliedSeq)return Promise.reject(new Error('Cannot replace an unapplied journal epoch'));
    if(old&&sameScratchJournalIdentity(old.header,header))return this.openJournal(pane,header);
    const owner={ledger:new ScratchPendingJournal(header),promise:Promise.resolve(),frames:new Map<number,Promise<void>>()};
    pane.openingJournal=owner;this.journalJobs++;this.notify();
    owner.promise=this.openJournal(pane,header,owner.ledger).finally(()=>{if(pane.openingJournal===owner)pane.openingJournal=undefined;this.journalJobs--;this.notify();});
    void owner.promise.catch(()=>{});this.receipts=Promise.all([this.receipts,owner.promise.catch(()=>{})]).then(()=>{});return owner.promise;
  }
  private queueJournalFrame(pane:Pane,frame:ScratchJournalFrame):Promise<void>{
    const opening=pane.openingJournal;if(!opening)return this.appendJournal(pane,frame);
    if(this.frozen||pane.failure||pane.locked)return Promise.reject(new Error('Pending journal is unavailable or locked'));
    let status:'accepted'|'duplicate';try{status=opening.ledger.admit(frame);}catch(error){return Promise.reject(error);}
    if(status==='accepted'){this.cancelPreparations(pane);this.deps.validation?.discardCandidate(false,pane.id);pane.reportedBaseVersion=this.known.version;}this.notify();
    const previous=opening.frames.get(frame.toSeq);if(previous)return previous;
    const write=opening.promise.then(()=>this.appendJournal(pane,frame,true));opening.frames.set(frame.toSeq,write);void write.catch(()=>{});
    this.receipts=Promise.all([this.receipts,write.catch(()=>{})]).then(()=>{});return write;
  }
  private async openJournal(pane: Pane, header: ScratchJournalHeader,prepared?:ScratchPendingJournal): Promise<void> {
    if(pane.journalWrites)await pane.journalWrites;
    if(this.inFlight?.pane===pane&&this.worker)await this.worker;
    if(!prepared&&(!pane.attached||this.disposed))throw new Error('Journal pane closed before epoch admission');
    const cap=pane.capability,store=this.deps.journal;
    if(!store||!prepared&&(!cap||this.frozen||pane.failure||header.documentUri!==cap.documentUri||header.windowSessionId!==cap.windowSessionId||header.codecFingerprint!==cap.codecFingerprint||header.baseVersion!==this.known.version||header.baseDigest!==this.known.digest||header.markdown!==this.known.markdown||scratchDigest(header.markdown)!==header.baseDigest||header.startSeq!==this.paneSequence(pane)))return Promise.reject(new Error('Journal does not own the canonical base'));
    const old=pane.journal;
    if(old&&sameScratchJournalIdentity(old.header,header)){
      if(old.header.startSeq!==header.startSeq||old.header.markdown!==header.markdown)return Promise.reject(new Error('Conflicting journal base'));
      return this.journalWrite(pane,()=>store.begin(header));
    }
    if(!prepared&&old&&(old.throughSeq>pane.appliedSeq||this.inFlight?.pane===pane||old.throughSeq>old.header.startSeq&&(!pane.acknowledgedCheckpoint||pane.acknowledgedCheckpoint.draftSeq!==old.throughSeq)))return Promise.reject(new Error('Cannot replace an unapplied journal epoch'));
    pane.journal=prepared??new ScratchPendingJournal(header);pane.journalDurable=header.startSeq;
    const covered=pane.acknowledgedCheckpoint,ack=pane.ack;
    return this.journalWrite(pane,async()=>{
      const receipt=await store.begin(header);
      if(old&&covered&&ack&&sameScratchJournalIdentity(old.header,covered)&&covered.draftSeq===old.throughSeq){
        await store.clear(old.header,covered,()=>pane.journal!==old&&pane.appliedSeq>=old.throughSeq&&pane.ack===ack&&this.known.version===ack.snapshot.version&&this.known.digest===ack.snapshot.digest);
      }
      if(old)await store.release(old.header);
      return receipt;
    });
  }
  private appendJournal(pane: Pane, frame: ScratchJournalFrame, reserved=false): Promise<void> {
    const journal=pane.journal,store=this.deps.journal;
    if(!journal||!store||!reserved&&(this.frozen||pane.locked||pane.failure))return Promise.reject(new Error('Pending journal is unavailable or locked'));
    let status:'accepted'|'duplicate';
    try{status=journal.admit(frame);}catch(error){return Promise.reject(error);} // reserves ownership synchronously
    if(status==='accepted'){
      this.cancelPreparations(pane);this.deps.validation?.discardCandidate(false,pane.id);
      pane.reportedBaseVersion=this.known.version;this.notify();
    }
    return this.journalWrite(pane,()=>store.append(frame));
  }
  receive(id: string, value: unknown): Promise<void> {
    const message=parseScratchEditorMessage(value),pane=this.panes.get(id);
    if(!pane?.attached||this.disposed||!message||message.paneSessionId!==id)return Promise.reject(new Error('Invalid scratchpad message/session'));
    if(message.type==='journal-negotiate')return this.negotiateJournal(pane,message.codecFingerprint);
    if(message.type==='journal-open')return this.startJournal(pane,message);
    if(message.type==='journal-frame')return this.queueJournalFrame(pane,message);
    if(message.type==='journal-draft'){
      const journal=pane.journal,checkpoint=message.checkpoint;
      if(!journal||!sameScratchJournalIdentity(journal.header,checkpoint)||checkpoint.draftSeq!==journal.throughSeq||checkpoint.draftSeq!==(pane.journalDurable??-1)||checkpoint.admissionVersion!==this.known.version||checkpoint.admissionDigest!==this.known.digest)return Promise.reject(new Error('Compiled checkpoint is not the exact durable reserved generation'));
      pane.checkpoint=checkpoint;
      return this.receiveDraft(id,message.draft,checkpoint);
    }
    return this.receiveDraft(id,value);
  }
  private receiveDraft(id: string, value: unknown, checkpoint?: ScratchJournalCheckpoint): Promise<void> {
    const pane = this.panes.get(id), parsed = parseScratchEditorMessage(value);
    if (!pane?.attached || this.disposed || !parsed || parsed.type !== 'draft' || parsed.paneSessionId !== id) return Promise.reject(new Error('Invalid scratchpad draft/session'));
    if(pane.capability && !checkpoint) return Promise.reject(new Error('Deferred pane requires an exact reserved checkpoint'));
    const draft = { ...parsed };
    if (pane.ack?.editId === draft.editId && pane.appliedSeq === draft.draftSeq) {
      if (!sameScratchDraft(pane.ack.request, draft)) return Promise.reject(new Error('Conflicting duplicate acknowledged draft'));
      this.post(pane, { type: 'apply-ack', paneSessionId: id, draftSeq: draft.draftSeq, editId: draft.editId, ...pane.ack.snapshot });
      return Promise.resolve();
    }
    const previous = pane.latest;
    const same = previous && previous.draftSeq === draft.draftSeq;
    if (previous && draft.draftSeq < previous.draftSeq) return Promise.reject(new Error('Stale draft sequence'));
    if (same) {
      if (sameScratchDraft(previous, draft)) return this.receipts;
      // Explicit admission preserves identity/text and either the exact live
      // base or the newly acknowledged base of its identified own parent.
      if (previous.editId !== draft.editId || previous.markdown !== draft.markdown || previous.apply !== false || draft.apply !== true) return Promise.reject(new Error('Conflicting duplicate draft'));
      const parent = pane.ack;
      const originalBase = parent && (
        previous.baseVersion === parent.request.baseVersion && previous.baseDigest === parent.request.baseDigest ||
        previous.baseVersion === parent.baseVersion && previous.baseDigest === parent.baseDigest
      );
      const current = this.read();
      const direct = previous.baseVersion === draft.baseVersion && previous.baseDigest === draft.baseDigest &&
        current.version === draft.baseVersion && current.digest === draft.baseDigest && draft.parentEditId === previous.parentEditId &&
        (draft.parentEditId === undefined || parent?.editId === draft.parentEditId ||
          pane.cancelledParent?.editId === draft.parentEditId && pane.cancelledParent.baseVersion === current.version && pane.cancelledParent.baseDigest === current.digest);
      const rebased = parent && originalBase && previous.parentEditId !== undefined && draft.parentEditId === previous.parentEditId &&
        parent.editId === previous.parentEditId && draft.baseVersion === parent.snapshot.version && draft.baseDigest === parent.snapshot.digest &&
        current.version === parent.snapshot.version && current.digest === parent.snapshot.digest;
      if (!direct && !rebased) {
        return Promise.reject(new Error('Conflicting pending-draft promotion'));
      }
    } else if (previous?.editId === draft.editId) return Promise.reject(new Error('Reused edit identity'));
    if (!same) { this.cancelPreparations(pane); pane.reportedBaseVersion = draft.baseVersion; this.deps.validation?.discardCandidate(false, pane.id); }
    pane.latest = draft;
    const pendingReceipt = this.pendingReceipts.get(pane);
    if (pendingReceipt && draft.parentEditId !== pendingReceipt.draft.editId) {
      // Only the latest waiting snapshot is needed. Do not retain one full
      // Markdown string per keystroke while storage is slow. No receipt is
      // emitted for a superseded snapshot that was never persisted.
      pendingReceipt.draft = draft;
      return pendingReceipt.promise;
    }
    const entry = { draft, promise: Promise.resolve() };
    this.pendingReceipts.set(pane, entry);
    const receipt = this.receipts.then(async () => {
      if (this.pendingReceipts.get(pane) === entry) this.pendingReceipts.delete(pane);
      const draft = entry.draft;
      await this.deps.retainDraft(draft);
      pane.durable = draft; this.dispatchValidationIntent();
      if (!await this.post(pane, { type: 'receipt', paneSessionId: id, draftSeq: draft.draftSeq, editId: draft.editId }) && pane.attached) {
        this.conflict(pane, draft.draftSeq, 'Draft receipt could not be delivered; draft retained.'); return;
      }
      if (this.frozen || pane.locked) { this.conflict(pane, draft.draftSeq, 'Source changed or pane is locked; draft retained.'); return; }
      // Historical drafts without apply remain readable/recoverable, but only
      // explicit validated authorization can enter the canonical apply lane.
      if (draft.apply !== true) return;
      const superseded = this.jobs.findIndex(job => job.pane === pane && job.draft.parentEditId === draft.parentEditId);
      if (superseded >= 0) this.jobs[superseded] = { pane, draft };
      else this.jobs.push({ pane, draft });
      this.start();
    });
    entry.promise = receipt;
    this.receipts = receipt.catch(() => { this.conflict(pane, entry.draft.draftSeq, 'Recovery could not be persisted; draft was not applied.'); });
    return receipt;
  }
  /** The bridge carries identity only; bytes come exclusively from durable staging. */
  async validate(id: string, sequence: number, editId: string, baseVersion: number, baseDigest: string): Promise<void> {
    const value = parseScratchEditorMessage({ type: 'validate-draft', paneSessionId: id, draftSeq: sequence, editId, baseVersion, baseDigest });
    const pane = this.panes.get(id);
    if (!value || value.type !== 'validate-draft' || !pane || !this.currentIntent(pane, value)) return;
    this.validationIntent = value; this.dispatchValidationIntent();
  }
  private currentIntent(pane: Pane, intent: ScratchValidationIntent): boolean {
    return !this.disposed && !this.frozen && pane.attached && !pane.locked && !pane.failure &&
      this.paneSequence(pane) === intent.draftSeq && pane.latest?.draftSeq === intent.draftSeq && pane.latest.editId === intent.editId && pane.appliedSeq < intent.draftSeq;
  }
  private compatibleBase(pane: Pane, draft: ScratchDraftProposal, base: ScratchSnapshot): boolean {
    if (draft.baseVersion === base.version && draft.baseDigest === base.digest) return true;
    const ack = pane.ack;
    // Same retained own-parent rebase permitted by explicit authorization.
    // Preparing it is read-only and still requires fresh checks against base.
    return !!ack && draft.parentEditId === ack.editId &&
      (draft.baseVersion === ack.request.baseVersion && draft.baseDigest === ack.request.baseDigest ||
       draft.baseVersion === ack.baseVersion && draft.baseDigest === ack.baseDigest) &&
      base.version === ack.snapshot.version && base.digest === ack.snapshot.digest;
  }
  private dispatchValidationIntent(): void {
    const intent = this.validationIntent; if (!intent) return;
    const pane = this.panes.get(intent.paneSessionId);
    if (!pane || !this.currentIntent(pane, intent)) { this.validationIntent = undefined; return; }
    const latest = pane.latest!, durable = pane.durable;
    if (!durable || durable.draftSeq !== latest.draftSeq || durable.editId !== latest.editId || durable.markdown !== latest.markdown) return;
    const base = this.read();
    if (base.version !== intent.baseVersion || base.digest !== intent.baseDigest || !this.compatibleBase(pane, durable, base) || !this.compatibleBase(pane, latest, base)) { this.validationIntent = undefined; return; }
    if (this.prepare(pane, latest, base, false)) this.validationIntent = undefined;
  }
  private samePreparation(entry: Preparation, pane: Pane, draft: ScratchDraftProposal, base: ScratchSnapshot): boolean {
    return !entry.cancelled && entry.pane === pane && entry.draft.draftSeq === draft.draftSeq && entry.draft.editId === draft.editId &&
      entry.draft.markdown === draft.markdown && entry.base.version === base.version && entry.base.digest === base.digest && entry.base.markdown === base.markdown;
  }
  private prepare(pane: Pane, draft: ScratchDraftProposal, base: ScratchSnapshot, required: boolean): Preparation | undefined {
    for (const entry of [this.activePreparation, this.queuedPreparation, this.preparation]) {
      if (entry && this.samePreparation(entry, pane, draft, base) && (!entry.settled || this.deps.validation?.available !== false)) {
        entry.required ||= required; return entry;
      }
    }
    // A captured application waiting for its check cannot be evicted by a
    // later read-only intent. Keep only that latest intent metadata for retry.
    if (!required && this.queuedPreparation?.required) return;
    let resolve!: (value: ScratchValidationResult) => void, reject!: (error: Error) => void;
    const promise = new Promise<ScratchValidationResult>((yes, no) => { resolve = yes; reject = no; });
    void promise.catch(() => {}); // read-only preparation has no waiting UI call
    const entry: Preparation = { pane, draft, base, promise, resolve, reject, required, settled: false, cancelled: false };
    if (this.queuedPreparation) this.cancelPreparation(this.queuedPreparation);
    this.preparation = entry; this.queuedPreparation = entry; this.pumpPreparation(); return entry;
  }
  private pumpPreparation(): void {
    if (this.disposed || this.activePreparation || !this.queuedPreparation) return;
    const entry = this.queuedPreparation; this.queuedPreparation = undefined; this.activePreparation = entry;
    if (!this.currentIntent(entry.pane, { type: 'validate-draft', paneSessionId: entry.pane.id, draftSeq: entry.draft.draftSeq, editId: entry.draft.editId, baseVersion: entry.base.version, baseDigest: entry.base.digest })) {
      this.cancelPreparation(entry); this.activePreparation = undefined; this.pumpPreparation(); return;
    }
    const identity = { paneSessionId: entry.pane.id, draftSeq: entry.draft.draftSeq, editId: entry.draft.editId, baseVersion: entry.base.version, baseDigest: entry.base.digest };
    void Promise.resolve().then(() => {
      if (entry.cancelled || this.disposed) throw new Error('Validation preparation cancelled; draft retained.');
      return this.deps.admit(entry.base.markdown, entry.draft.markdown, entry.base, identity);
    }).then(
      result => this.finishPreparation(entry, result),
      error => this.finishPreparation(entry, undefined, error),
    );
  }
  private finishPreparation(entry: Preparation, result?: ScratchValidationResult, error?: unknown): void {
    if (!entry.settled) {
      const current = this.read();
      if (this.disposed || !entry.pane.attached || entry.pane.locked || entry.pane.failure ||
        this.paneSequence(entry.pane) !== entry.draft.draftSeq || current.version !== entry.base.version || current.digest !== entry.base.digest ||
        this.deps.validation?.available === false) this.cancelPreparation(entry);
    }
    if (!entry.settled) {
      entry.settled = true;
      if (error || !result) entry.reject(error instanceof Error ? error : new Error('Independent validation failed; draft retained.'));
      else entry.resolve(result);
      if (!entry.required && this.preparation === entry && !entry.cancelled && !this.disposed && this.paneSequence(entry.pane) === entry.draft.draftSeq &&
        (error || result?.allowed === false)) this.conflict(entry.pane, entry.draft.draftSeq, result?.reason ?? 'Independent validation failed; draft retained.');
    }
    if (this.activePreparation === entry) this.activePreparation = undefined;
    this.pumpPreparation(); this.dispatchValidationIntent();
  }
  private cancelPreparation(entry: Preparation): void {
    entry.cancelled = true;
    if (!entry.settled) { entry.settled = true; entry.reject(new Error('Validation preparation superseded; draft retained.')); }
    if (this.preparation === entry) this.preparation = undefined;
  }
  private cancelPreparations(pane?: Pane): void {
    if (!pane || this.validationIntent?.paneSessionId === pane.id) this.validationIntent = undefined;
    for (const entry of new Set([this.preparation, this.activePreparation, this.queuedPreparation])) {
      if (entry && (!pane || entry.pane === pane)) {
        this.cancelPreparation(entry); if (this.queuedPreparation === entry) this.queuedPreparation = undefined;
      }
    }
  }
  private start(): void {
    if (this.worker) return;
    this.worker = this.run().finally(() => { this.worker = undefined; if (this.jobs.length) this.start(); });
  }
  private async run(): Promise<void> {
    while (this.jobs.length) {
      const { pane, draft } = this.jobs.shift()!;
      const appliedCheckpoint=pane.checkpoint?.draftSeq===draft.draftSeq?pane.checkpoint:undefined;
      try {
        if (this.disposed || !pane.attached || pane.locked) { this.conflict(pane, draft.draftSeq, 'Draft cancelled before application; recovery retained.'); continue; }
        if (this.frozen || pane.failure) { this.conflict(pane, draft.draftSeq, 'Conflicting source; recovery draft retained.'); continue; }
        const base = this.read(), ack = pane.ack;
        const direct = base.version === draft.baseVersion && base.digest === draft.baseDigest;
        if (!direct) { this.conflict(pane, draft.draftSeq, 'Stale source version; draft retained.'); continue; }
        if (draft.parentEditId && ack?.editId !== draft.parentEditId && !(pane.cancelledParent?.editId === draft.parentEditId && pane.cancelledParent.baseVersion === base.version && pane.cancelledParent.baseDigest === base.digest)) { this.conflict(pane, draft.draftSeq, 'Unacknowledged edit parent; draft retained.'); continue; }
        let admission: Awaited<ReturnType<ScratchDocumentControllerDeps['admit']>>;
        try { admission = await this.prepare(pane, draft, base, true)!.promise; }
        catch (error) {
          // An obsolete failure cannot freeze newer typing. A dead executor
          // will reject the new generation visibly when it is submitted.
          if (this.paneSequence(pane) === draft.draftSeq) throw error;
          admission = { allowed: false };
        }
        const current = this.read();
        if (this.frozen || current.version !== base.version || current.digest !== base.digest) { this.conflict(pane, draft.draftSeq, 'Source changed during validation; draft retained.'); continue; }
        if (this.paneSequence(pane) !== draft.draftSeq) {
          this.deps.validation?.discardCandidate(true, pane.id);
          pane.cancelledParent = { editId: draft.editId, baseVersion: base.version, baseDigest: base.digest };
          if (!await this.post(pane, { type: 'admission-superseded', paneSessionId: pane.id, draftSeq: draft.draftSeq, editId: draft.editId, baseVersion: base.version, baseDigest: base.digest }) && pane.attached) this.conflict(pane, draft.draftSeq, 'Validation cancellation could not be confirmed; draft retained.');
          continue;
        }
        if (this.disposed || !pane.attached || pane.locked || pane.failure) { this.conflict(pane, draft.draftSeq, 'Pane closed or locked during validation; draft retained.'); continue; }
        if (!admission.allowed) { this.conflict(pane, draft.draftSeq, admission.reason ?? 'Unsafe Markdown; source and draft retained.'); continue; }
        // No await between the exact source check above and entering the
        // native apply lane. Accepted native application may finish afterward.
        this.deps.validation?.acceptCandidate(admission.ticket);
        this.inFlight = { pane, draft, base };
        if (base.markdown !== draft.markdown && !await this.deps.applyEdit(minimalScratchEdit(base.markdown, draft.markdown, base.version))) throw new Error('Native edit refused');
        const applied = this.read();
        if (this.frozen || applied.markdown !== draft.markdown || applied.version !== base.version + (base.markdown === draft.markdown ? 0 : 1)) throw new Error('Document changed while applying');
        this.known = applied;
        const confirmed = this.read();
        if (this.frozen || confirmed.version !== applied.version || confirmed.digest !== applied.digest) {
          await this.deps.retainDraft(pane.latest ?? draft);
          throw new Error('Document changed before acknowledgement');
        }
        if (this.deps.validation && !this.deps.validation.confirmCandidate(admission.ticket, { paneSessionId: pane.id, draftSeq: draft.draftSeq, editId: draft.editId, ...confirmed })) this.deps.validation.invalidateBase();
        pane.appliedSeq = draft.draftSeq; pane.cancelledParent = undefined;
        pane.ack = { editId: draft.editId, baseVersion: base.version, baseDigest: base.digest, snapshot: applied, request: draft };
        const delivered = await this.post(pane, { type: 'apply-ack', paneSessionId: pane.id, draftSeq: draft.draftSeq, editId: draft.editId, ...applied });
        // Keep the durable draft throughout asynchronous acknowledgement. A
        // closed pane cannot confirm receipt, even when the native edit applied.
        if (!delivered || !pane.attached) {
          await this.deps.retainDraft(pane.latest ?? draft);
          this.conflict(pane, draft.draftSeq, 'Edit applied but acknowledgement could not be delivered; draft retained.');
        } else {
          if(appliedCheckpoint)pane.acknowledgedCheckpoint=appliedCheckpoint;
          await this.deps.draftApplied(draft);
          const afterClear = this.read();
          if (this.frozen || afterClear.version !== applied.version || afterClear.digest !== applied.digest) {
            await this.deps.retainDraft(pane.latest ?? draft);
            throw new Error('Document changed while confirming acknowledgement');
          }
        }
        for (const other of this.panes.values()) if (other !== pane) this.post(other, { type: 'document-state', paneSessionId: other.id, ...applied, locked: other.locked });
      } catch {
        const accepted = this.inFlight?.draft === draft;
        // A clear can fail after unlink (for example directory fsync). Restore
        // the latest snapshot before reporting an unconfirmed operation.
        try { await this.deps.retainDraft(pane.latest ?? draft); }
        catch { this.deps.warn('Scratchpad recovery could not be persisted; keep this pane open and copy the draft before closing.'); }
        // Recovery persistence yields. A peer failure from an older generation
        // cannot acquire authority to freeze text staged during that await.
        const current = this.read();
        if (!accepted && !this.frozen && this.paneSequence(pane) !== draft.draftSeq && current.version === draft.baseVersion && current.digest === draft.baseDigest) {
          pane.cancelledParent = { editId: draft.editId, baseVersion: current.version, baseDigest: current.digest };
          if (!await this.post(pane, { type: 'admission-superseded', paneSessionId: pane.id, draftSeq: draft.draftSeq, editId: draft.editId, baseVersion: current.version, baseDigest: current.digest }) && pane.attached) this.conflict(pane, pane.latest?.draftSeq ?? draft.draftSeq, 'Validation cancellation could not be confirmed; draft retained.');
        } else this.conflict(pane, draft.draftSeq, 'Edit could not be confirmed; source and recovery draft retained where storage is available.');
      }
      finally { this.inFlight = undefined; if (!pane.attached && (this.paneSequence(pane)) <= pane.appliedSeq && !this.jobs.some(job => job.pane === pane)) this.panes.delete(pane.id); }
    }
  }

  /** Called from the real document listener, including our own WorkspaceEdit. */
  documentChanged(): void {
    const next = this.read();
    if (next.version === this.known.version && next.digest === this.known.digest) return;
    const own = this.inFlight && next.version === this.inFlight.base.version + 1 && next.markdown === this.inFlight.draft.markdown;
    this.known = next;
    this.cancelPreparations();
    if (own) { this.deps.validation?.discardCandidate(); return; }
    this.deps.validation?.invalidateBase();
    if (this.hasPending) {
      this.frozen = true;
      for (const pane of this.panes.values()) {
        if ((this.paneSequence(pane)) > pane.appliedSeq) this.conflict(pane, this.paneSequence(pane), 'External change; competing draft retained.');
        else this.post(pane, { type: 'document-state', paneSessionId: pane.id, ...next, locked: pane.locked });
      }
      return;
    }
    for (const pane of this.panes.values()) this.post(pane, { type: 'document-state', paneSessionId: pane.id, ...next, locked: pane.locked });
  }
  async flush(): Promise<ScratchSnapshot> {
    // Receipts can enqueue work, and acknowledgements can promote the latest
    // already-reported draft. Recheck both after each await.
    for (;;) {
      const receipts = this.receipts; await receipts;
      const worker = this.worker; if (worker) await worker;
      if (receipts === this.receipts && !this.worker && !this.jobs.length) return this.read();
    }
  }
  appliedSequence(id: string): number { return this.panes.get(id)?.appliedSeq ?? 0; }
  latestSequence(id: string): number { const pane=this.panes.get(id);return pane?this.paneSequence(pane):0; }
  /** A selection may have been captured before our own acknowledgement reached
   * the renderer. Accept that base only for the latest draft, with either a
   * pending drain or proof that its own apply produced the current snapshot. */
  selectionSourceMatches(id: string, sequence: number, version: number): boolean {
    const pane = this.panes.get(id), current = this.read();
    if (!pane?.attached || this.disposed || this.frozen || pane.failure || sequence !== this.latestSequence(id)) return false;
    if (version === current.version) return true;
    const latest = pane.latest, ack = pane.ack;
    if (!latest || (version !== latest.baseVersion && version !== pane.reportedBaseVersion && !(ack?.request.draftSeq === sequence && version === ack.baseVersion))) return false;
    return sequence > pane.appliedSeq || (ack?.request.draftSeq === sequence && ack.snapshot.version === current.version && ack.snapshot.digest === current.digest);
  }
  /** Save/Send barriers wait for the captured sequence, including a later
   * promotion arriving asynchronously after an acknowledgement was delivered. */
  waitForSequence(id: string, sequence: number, timeoutMs = 20_000, signal?: AbortSignal): Promise<ScratchSnapshot> {
    const pane = this.panes.get(id);
    if (!pane || !Number.isSafeInteger(sequence) || sequence < 0 || sequence > (this.paneSequence(pane))) return Promise.reject(new Error('Unknown draft sequence'));
    return new Promise((resolve, reject) => {
      const finish = (error?: Error): void => { clearTimeout(timer); signal?.removeEventListener('abort', aborted); this.waiters.delete(check); if (error) reject(error); else resolve(this.read()); };
      const aborted = (): void => finish(new Error('Captured action cancelled; recovery is retained.'));
      const check = (): void => {
        if (signal?.aborted) aborted();
        else if (this.disposed || !pane.attached || this.frozen || pane.failure) finish(new Error('Draft could not be confirmed; recovery is retained.'));
        else if(this.paneSequence(pane)!==sequence)finish(new Error('Scratchpad changed while preparing the captured action; retry.'));
        else if (pane.appliedSeq >= sequence) finish();
      };
      const timer = setTimeout(() => finish(new Error('Timed out waiting for draft acknowledgement; recovery is retained.')), timeoutMs);
      this.waiters.add(check); signal?.addEventListener('abort', aborted, {once:true}); check();
    });
  }
  async dispose(): Promise<void> { this.disposed = true; this.cancelPreparations(); this.notify(); await this.flush(); for(const pane of this.panes.values())this.releasePaneJournal(pane); this.panes.clear(); await Promise.all(this.releases); }
}
