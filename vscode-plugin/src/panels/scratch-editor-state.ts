/** Browser-safe state: exactly one apply authorization in flight; every local
 * draft is still reported immediately for recovery. Older acks never replace
 * newer typing. DOM rendering/selection belongs to the webview adapter (t6). */
import { ScratchPendingJournal, parseScratchJournalCheckpoint, parseScratchJournalReceipt, sameScratchJournalIdentity, type ScratchJournalHeader, type ScratchJournalCheckpoint, type ScratchJournalFrame } from './scratch-pending-journal.js';
import { parseScratchEditorMessage, parseScratchHostMessage, scratchEditId, sameScratchDraft, type ScratchDraftProposal } from './scratch-editor-protocol.js';

export interface ScratchSnapshot { readonly version: number; readonly digest: string; readonly markdown: string }
export type ScratchAdmissionPhase = 'applied' | 'waiting-idle' | 'validating' | 'authorized' | 'conflict';
export interface ScratchViewUpdate { readonly replace?: string | undefined; readonly conflict?: string | undefined; readonly revalidate?: boolean | undefined }

export class ScratchRendererState {
  private sequence = 0;
  private acknowledged = 0;
  private inFlight: ScratchDraftProposal | undefined;
  private inFlightDigest: string | undefined;
  private provisional: { readonly version: number; readonly digest: string } | undefined;
  private latest: ScratchDraftProposal | undefined;
  private checkedDraft: ScratchDraftProposal | undefined;
  private frozen = false;
  private value: string;
  private canonical: ScratchSnapshot;
  private admission: ScratchAdmissionPhase = 'applied';
  private journal: ScratchPendingJournal | undefined;
  private pendingMode = false;
  private pendingDocument: object | undefined;
  private durableSequence = 0;
  private compiledSequence = 0;

  constructor(readonly paneSessionId: string, snapshot: ScratchSnapshot, private readonly post: (draft: ScratchDraftProposal) => void) {
    if (!parseScratchHostMessage({ ...snapshot, paneSessionId, type: 'document-state', locked: true })) throw new Error('Invalid initial editor state');
    this.canonical = snapshot; this.value = snapshot.markdown;
  }
  get markdown(): string { return this.value; }
  get draftSeq(): number { return this.sequence; }
  get snapshot(): ScratchSnapshot { return this.canonical; }
  get hasPending(): boolean { return this.sequence > this.acknowledged; }
  get conflicted(): boolean { return this.frozen; }
  get phase(): ScratchAdmissionPhase { return this.admission; }
  get journalHeader(): ScratchJournalHeader | undefined { return this.journal?.header; }
  get durableThroughSeq(): number { return this.durableSequence; }
  /** Callers must not present the previous string as current recovery text. */
  get compiledMarkdown(): string | undefined { return !this.hasPending || this.compiledSequence === this.sequence ? this.value : undefined; }
  get pendingDoc(): object | undefined { return this.pendingDocument; }

  get pendingCheckpoint(): ScratchJournalCheckpoint | undefined {
    const journal=this.journal;if(!journal||!this.hasPending)return;
    const {type:_type,markdown:_markdown,startSeq:_startSeq,...identity}=journal.header;
    return {...identity,type:'journal-checkpoint',draftSeq:this.sequence,editId:scratchEditId(this.sequence),admissionVersion:this.canonical.version,admissionDigest:this.canonical.digest};
  }
  /** Explicit recovery capture only, never called by ordinary input. */
  capturePendingJournal(): {header:ScratchJournalHeader;frames:readonly ScratchJournalFrame[];throughSeq:number;durableThroughSeq:number}|undefined {
    const journal=this.journal;if(!journal||!this.hasPending)return;
    const frames:ScratchJournalFrame[]=[];
    for(let seq=journal.header.startSeq+1;seq<=this.sequence;seq++){const frame=journal.getFrame(seq);if(!frame)throw new Error('Pending journal prefix is incomplete');frames.push(frame);}
    return {header:journal.header,frames:Object.freeze(frames),throughSeq:this.sequence,durableThroughSeq:this.durableSequence};
  }

  /** Internal readiness hook, deliberately unused by the production pane until
   * store, worker and native capability negotiation are all implemented. */
  beginPendingEpoch(value: ScratchJournalHeader): void {
    if (this.hasPending || this.inFlight || this.frozen) throw new Error('Cannot replace a pending journal epoch');
    const journal = new ScratchPendingJournal(value), header = journal.header;
    if (header.paneSessionId !== this.paneSessionId || header.startSeq !== this.sequence || header.baseVersion !== this.canonical.version || header.baseDigest !== this.canonical.digest || header.markdown !== this.canonical.markdown) throw new Error('Pending journal base does not match the canonical source');
    this.journal = journal; this.pendingMode = true; this.durableSequence = this.sequence; this.pendingDocument = undefined;
  }
  checkFrame(value:unknown):void{
    if(!this.journal||this.frozen||this.journal.check(value)!=='accepted')throw new Error('Pending journal is unavailable or frame is not new');
  }
  canCompile(sequence:number,baseVersion:number,baseDigest:string):boolean{
    return !this.frozen&&!this.inFlight&&this.hasPending&&sequence===this.sequence&&baseVersion===this.canonical.version&&baseDigest===this.canonical.digest;
  }
  retargetPendingDoc(before:object,after:object):void{if(this.hasPending&&this.pendingDocument===before)this.pendingDocument=after;}
  /** Reserve identity immediately, with the exact immutable live Doc reference.
   * No Markdown compilation, snapshot hashing or source application occurs. */
  reserve(frame: unknown, document: object): number {
    if (!this.journal || this.frozen || !document) throw new Error('Pending journal is unavailable');
    const admitted = this.journal.admit(frame);
    if (admitted === 'duplicate') return this.sequence;
    this.sequence = this.journal.throughSeq; this.pendingDocument = document;
    this.latest = undefined; this.checkedDraft = undefined; this.admission = 'waiting-idle';
    return this.sequence;
  }
  receipt(value: unknown): boolean {
    const receipt = parseScratchJournalReceipt(value), journal = this.journal;
    if (!receipt || !journal || !sameScratchJournalIdentity(receipt, journal.header) || receipt.durableThroughSeq < this.durableSequence || receipt.durableThroughSeq > journal.throughSeq) return false;
    this.durableSequence = receipt.durableThroughSeq; return true;
  }
  /** A result can fill only its reserved candidate, never create another edit.
   * Native/browser proof and exact apply acknowledgement remain separate. */
  checkpoint(identity: unknown, document: object, markdown: string): boolean {
    const checkpoint = parseScratchJournalCheckpoint(identity), journal = this.journal;
    if (!checkpoint || !journal || this.frozen || !this.hasPending || !sameScratchJournalIdentity(checkpoint, journal.header) || checkpoint.draftSeq !== this.sequence || this.pendingDocument !== document || checkpoint.admissionVersion !== this.canonical.version || checkpoint.admissionDigest !== this.canonical.digest) return false;
    if (this.latest?.draftSeq === this.sequence && this.latest.baseVersion === this.canonical.version && this.latest.baseDigest === this.canonical.digest) return this.latest.markdown === markdown;
    const draft: ScratchDraftProposal = { type: 'draft', paneSessionId: this.paneSessionId, draftSeq: this.sequence, editId: scratchEditId(this.sequence), baseVersion: this.canonical.version, baseDigest: this.canonical.digest, markdown, apply: false, ...(this.inFlight ? { parentEditId: this.inFlight.editId } : {}) };
    if (!parseScratchEditorMessage(draft)) return false;
    this.value = markdown; this.latest = draft; this.compiledSequence = this.sequence; this.post(draft); return true;
  }

  /** Immediate recovery staging is never a claim of fidelity or application. */
  private draft(markdown: string): ScratchDraftProposal {
    const sequence = this.sequence + 1;
    return { type: 'draft', paneSessionId: this.paneSessionId, draftSeq: sequence,
      editId: scratchEditId(sequence), baseVersion: this.canonical.version, baseDigest: this.canonical.digest,
      markdown, apply: false, ...(this.inFlight ? { parentEditId: this.inFlight.editId } : {}) };
  }
  canStage(markdown: string): boolean {
    if (this.pendingMode) return false;
    const draft = this.draft(markdown);
    this.checkedDraft = !this.frozen && parseScratchEditorMessage(draft) ? draft : undefined;
    return this.checkedDraft !== undefined;
  }
  stage(markdown: string): number {
    if (this.pendingMode) throw new Error('Cannot mix full-string staging with a pending journal epoch');
    if (this.frozen) throw new Error('Resolve the conflicting draft before editing.');
    const draft = this.draft(markdown);
    const checked = this.checkedDraft; this.checkedDraft = undefined;
    if (!(checked && sameScratchDraft(checked, draft)) && !parseScratchEditorMessage(draft)) throw new Error('Draft exceeds editor transport limits; the previous draft is retained.');
    this.value = markdown; this.sequence = draft.draftSeq; this.compiledSequence = this.sequence;
    this.latest = draft;
    this.admission = 'waiting-idle';
    this.post(draft);
    return this.sequence;
  }

  validating(sequence: number, baseVersion: number, baseDigest: string): boolean {
    if (this.frozen || sequence <= this.acknowledged || sequence !== this.latest?.draftSeq || this.inFlight || baseVersion !== this.canonical.version || baseDigest !== this.canonical.digest) return false;
    this.admission = 'validating'; return true;
  }
  /** The caller has freshly validated this exact generation against this base. */
  authorize(sequence: number, baseVersion: number, baseDigest: string, candidateDigest?: string): boolean {
    const latest = this.latest;
    if (this.frozen || sequence <= this.acknowledged || !latest || sequence !== latest.draftSeq || this.inFlight || baseVersion !== this.canonical.version || baseDigest !== this.canonical.digest) return false;
    const authorized: ScratchDraftProposal = { ...latest, apply: true, baseVersion, baseDigest };
    if (!parseScratchEditorMessage(authorized)) return false;
    this.inFlightDigest = candidateDigest; this.provisional = undefined;
    this.latest = authorized; this.inFlight = authorized; this.admission = 'authorized'; this.post(authorized); return true;
  }
  refuse(sequence: number, _reason: string): void {
    if (sequence !== this.sequence || sequence <= this.acknowledged) return;
    this.frozen = true; this.admission = 'conflict';
  }

  /** Returns text only when the owning adapter should replace the view. */
  receive(value: unknown): ScratchViewUpdate {
    const msg = parseScratchHostMessage(value);
    if (!msg || msg.paneSessionId !== this.paneSessionId) return {};
    if (msg.type === 'conflict') {
      if (msg.draftSeq <= this.acknowledged && msg.draftSeq !== 0) return {};
      this.frozen = true; this.admission = 'conflict'; return { conflict: msg.message };
    }
    if (msg.type === 'document-state') {
      if (msg.version < this.canonical.version) return {};
      if (msg.version === this.canonical.version && msg.digest === this.canonical.digest) return {};
      if (msg.version === this.canonical.version) { this.frozen = true; this.admission = 'conflict'; return { conflict: 'Conflicting document version; local text retained.' }; }
      if (this.hasPending && this.inFlight && !this.frozen && msg.markdown === this.inFlight.markdown &&
        msg.version === this.inFlight.baseVersion + (this.inFlight.markdown === this.canonical.markdown ? 0 : 1) &&
        (this.inFlightDigest === undefined || msg.digest === this.inFlightDigest) &&
        (!this.provisional || this.provisional.version === msg.version && this.provisional.digest === msg.digest)) {
        // A matching change notification is provisional, never an acknowledgement
        // or proof adoption. Only the exact own apply-ack advances the base.
        this.provisional = { version: msg.version, digest: msg.digest }; return {};
      }
      if (this.hasPending) { this.frozen = true; this.admission = 'conflict'; return { conflict: 'Source changed; local draft retained.' }; }
      this.journal = undefined; this.pendingDocument = undefined;
      this.canonical = msg; this.value = msg.markdown; this.admission = 'applied';
      return { replace: msg.markdown };
    }
    if (msg.type === 'admission-superseded') {
      if (!this.inFlight || this.sequence <= msg.draftSeq || msg.draftSeq !== this.inFlight.draftSeq || msg.editId !== this.inFlight.editId ||
        msg.baseVersion !== this.canonical.version || msg.baseDigest !== this.canonical.digest ||
        msg.baseVersion !== this.inFlight.baseVersion || msg.baseDigest !== this.inFlight.baseDigest) return {};
      this.inFlight = undefined; this.inFlightDigest = undefined; this.provisional = undefined; // no native edit or acknowledgement is claimed
      if (this.frozen) return {};
      this.admission = 'waiting-idle'; return { revalidate: true };
    }
    if (msg.type !== 'apply-ack' || msg.draftSeq <= this.acknowledged) return {};
    if (!this.inFlight || msg.editId !== this.inFlight.editId || msg.draftSeq !== this.inFlight.draftSeq ||
      msg.markdown !== this.inFlight.markdown || msg.version < this.canonical.version ||
      this.inFlightDigest !== undefined && (msg.digest !== this.inFlightDigest || msg.version !== this.inFlight.baseVersion + (this.inFlight.markdown === this.canonical.markdown ? 0 : 1)) ||
      this.provisional && (this.provisional.version !== msg.version || this.provisional.digest !== msg.digest)) {
      this.frozen = true; this.admission = 'conflict'; return { conflict: 'Unexpected acknowledgement; local draft retained.' };
    }
    this.canonical = msg; this.acknowledged = msg.draftSeq; this.inFlight = undefined; this.inFlightDigest = undefined; this.provisional = undefined;
    if (this.sequence === msg.draftSeq) { this.pendingDocument = undefined; this.value = msg.markdown; this.admission = this.frozen ? 'conflict' : 'applied'; return {}; }
    // A newer draft was checked against the old base (or is still unchecked).
    // Neither an ack nor a receipt grants admission against the new source.
    if (this.frozen) return {};
    this.admission = 'waiting-idle'; return { revalidate: true };
  }
}
