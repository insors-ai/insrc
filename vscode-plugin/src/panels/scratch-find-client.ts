import type { Node as ProseNode } from '@milkdown/kit/prose/model';
import { currentScratchDateLabels, sameScratchDateLabels, type ScratchDateLabelProjection } from './scratch-date-labels.js';
import { SCRATCH_FIND, mapScratchFindRange, parseScratchFindReply, projectScratchFind,
  sameScratchFindStamp, scratchFindOffsetAtPosition, scratchFindQueryError,
  type ScratchFindRange, type ScratchFindProjection, type ScratchFindReply, type ScratchFindRequest, type ScratchFindState, type ScratchFindTargetRange } from './scratch-find.js';

export interface ScratchFindPort {
  post(request: ScratchFindRequest): void;
  listen(message: (value: unknown) => void, error: () => void): () => void;
  terminate(): void;
}
export interface ScratchFindPresentation {
  readonly projection: ScratchFindProjection;
  readonly result: Extract<ScratchFindReply, { kind: 'result' }>;
  /** Historical hint only. Effects must also consult the session's live permission. */
  readonly reveal: boolean;
  /** Pane-local navigation identity, retained across viewport-window replies. */
  readonly navigation?: number | undefined;
}
export type ScratchFindOwnerMapping = (position: number) => { position: number; deleted: boolean };
export type ScratchFindObservedPhase = 'scheduled' | 'debounce-fired' | 'projection-start' | 'projection-end' |
  'worker-post' | 'worker-reply' | 'presentation' | 'reveal-check' | 'reveal-complete' | 'paint' | 'cancel' | 'failure';
export interface ScratchFindObservation {
  readonly phase: ScratchFindObservedPhase;
  readonly at: number;
  readonly session: string;
  readonly revision: number;
  readonly workerEpoch: number;
  readonly docGeneration: number;
  readonly queryGeneration: number;
  readonly requestId?: number | undefined;
  readonly due?: number | undefined;
  readonly index?: number | undefined;
  readonly current?: { from: number; to: number } | null | undefined;
  readonly target?: ScratchFindTargetRange | undefined;
}
interface FindDependencies {
  session: string;
  document(): ProseNode | undefined;
  dateLabels?: (() => ScratchDateLabelProjection | undefined) | undefined;
  /** The typing scheduler owns resumption; this starts no independent timer. */
  deferDocumentScan?: (()=>boolean) | undefined;
  caret(): number;
  viewport(): { from: number; to: number; windows?: readonly ScratchFindRange[] | undefined };
  createWorker(): ScratchFindPort;
  changed(state: ScratchFindState, presentation: ScratchFindPresentation | undefined): void;
  /** Private, metadata-only diagnostic seam. Absent in release bootstrap. */
  observe?: ((event: ScratchFindObservation) => void) | undefined;
}
/** Owns only live view state. Never serializes Markdown, validates a draft or
 * calls a host action. A port has one in-flight request and one desired state. */
export class ScratchFindSession {
  private value: ScratchFindState = { phase: 'closed', query: '' };
  private disposed = false;
  private revision = 0;
  private epoch = 0;
  private docGeneration = 1;
  private queryGeneration = 1;
  private sequence = 0;
  private port: ScratchFindPort | undefined;
  private unlisten: (() => void) | undefined;
  private timer: ReturnType<typeof setTimeout> | undefined;
  private deadline: ReturnType<typeof setTimeout> | undefined;
  private inflight: ScratchFindRequest | undefined;
  private preparing = false;
  private desired = false;
  private deferred = false;
  private deferredMove: -1|1|undefined;
  private needsScan = true;
  private projection: ScratchFindProjection | undefined;
  private observedLabels: ScratchDateLabelProjection | undefined;
  private labels: ScratchDateLabelProjection | undefined;
  private announcedLabels: ScratchDateLabelProjection | undefined;
  private presentation: ScratchFindPresentation | undefined;
  private target = -1;
  private anchor = 0;
  private captionAnchor: { position: number; from: number; to: number; owner: ProseNode } | undefined;
  private reveal = false;
  private navigation = 0;
  constructor(private readonly deps: FindDependencies) {
    if (!/^[A-Za-z0-9_-]{1,128}$/.test(deps.session)) throw new Error('Invalid Find session.');
  }
  get state(): ScratchFindState { return this.value; }
  get current(): ScratchFindPresentation | undefined { return this.presentation; }
  /** Normalize equivalent table allocations once, not on every paint/reveal. */
  private currentLabels(): ScratchDateLabelProjection | undefined {
    const document = this.deps.document(), value = this.deps.dateLabels?.();
    const next = document && currentScratchDateLabels(document, value) ? value : undefined;
    if (next !== this.observedLabels) {
      this.observedLabels = next;
      if (!sameScratchDateLabels(this.labels, next)) this.labels = next;
    }
    return this.labels;
  }
  /** Call atomically with publication/removal of the pane's visible labels. */
  dateLabelsChanged(): void {
    const next = this.currentLabels();
    if (sameScratchDateLabels(this.announcedLabels, next)) return;
    this.announcedLabels = next;
    if (!this.active()) return;
    this.docGeneration++;
    // A display-only fallback may occur during an authorized reveal. Keep
    // that unfinished intent; stopReveal/document changes already revoke it.
    this.schedule(this.deps.deferDocumentScan?.()?undefined:SCRATCH_FIND.documentDelayMs, this.deps.deferDocumentScan?.()?false:this.reveal);
  }
  private publish(state = this.value, presentation = this.presentation): void {
    this.value = state; this.presentation = presentation; this.deps.changed(state, presentation);
  }
  private active(): boolean { return !this.disposed && this.value.phase !== 'closed'; }
  observe(phase: ScratchFindObservedPhase, presentation?: ScratchFindPresentation, due?: number): void {
    if (!this.deps.observe) return;
    const result = presentation?.result;
    try { const target = phase === 'paint' && presentation && result?.current ? mapScratchFindRange(presentation.projection, result.current)?.[0] : undefined;
    this.deps.observe({ phase, at: performance.now(), session: this.deps.session, revision: this.revision,
      workerEpoch: result?.workerEpoch ?? this.epoch, docGeneration: result?.docGeneration ?? this.docGeneration,
      queryGeneration: result?.queryGeneration ?? this.queryGeneration, requestId: result?.requestId ?? this.inflight?.requestId,
      due, index: result?.index, current: result?.current ? { from: result.current.from, to: result.current.to } : result?.current,
      target: target ? { ...target } : undefined }); } catch { /* Observation never changes Find behavior. */ }
  }
  /** Guard again after every asynchronous layout/reveal boundary. */
  isCurrent(presentation: ScratchFindPresentation): boolean {
    return this.active() && this.presentation === presentation &&
      this.projection === presentation.projection && this.deps.document() === presentation.projection.document &&
      presentation.projection.dateLabels === this.currentLabels() &&
      presentation.result.workerEpoch === this.epoch && presentation.result.docGeneration === this.docGeneration &&
      presentation.result.queryGeneration === this.queryGeneration && presentation.result.requestId === this.sequence;
  }
  canReveal(presentation: ScratchFindPresentation): boolean { this.observe('reveal-check', presentation); return this.reveal && presentation.reveal && this.isCurrent(presentation); }
  revealed(presentation: ScratchFindPresentation): void { if (this.canReveal(presentation)) { this.reveal = false; this.observe('reveal-complete', presentation); } }
  open(): void {
    if (this.disposed || this.active()) return;
    this.announcedLabels = this.currentLabels();
    this.value = { phase: 'empty', query: this.value.query };
    this.captionAnchor = undefined; this.anchor = this.deps.caret(); this.schedule(SCRATCH_FIND.queryDelayMs);
  }
  setQuery(query: string): void {
    if (!this.active()) return;
    if(query===this.value.query){if(this.deferred)this.schedule(0);return;}
    this.queryGeneration++; this.captionAnchor = undefined; this.anchor = this.deps.caret();
    this.value = { phase: 'searching', query }; this.schedule(SCRATCH_FIND.queryDelayMs);
  }
  /** Called only for a changed Doc; callers may map the old current PM anchor
   * through their transaction mapping without creating a selection. */
  documentChanged(mapPosition: (position: number) => number = position => position,
    mapOwner: ScratchFindOwnerMapping = position => ({ position: mapPosition(position), deleted: false })): void {
    if (!this.active()) return;
    const document = this.deps.document();
    if (this.projection?.document === document) return;
    // This logical anchor outlives the old presentation during coalesced edits.
    // A caption has no interior PM positions: retain its local UTF16 offset
    // only while the mapped owner and complete content still agree.
    const caption = this.captionAnchor;
    this.anchor = Math.max(0, Math.min(document?.content.size ?? 0, mapPosition(this.anchor)));
    if (caption) {
      const mapped = mapOwner(caption.position), owner = document?.nodeAt(mapped.position);
      if (!mapped.deleted && owner?.eq(caption.owner)) this.captionAnchor = { ...caption, position: mapped.position, owner };
      else { this.captionAnchor = undefined; this.anchor = Math.max(0, Math.min(document?.content.size ?? 0, mapped.position)); }
    }
    this.docGeneration++; this.schedule(this.deps.deferDocumentScan?.()?undefined:SCRATCH_FIND.documentDelayMs, false, !this.deps.deferDocumentScan?.());
  }
  /** Called by the shared typing-idle owner, after current labels publish. */
  typingIdle():void{if(this.active()&&this.deferred)this.schedule(0,false);}
  /** Source interaction owns scrolling until another explicit Find action. */
  stopReveal(): void { this.reveal = false; this.observe('cancel'); }
  private schedule(delay: number|undefined, reveal = true, retainPainted = false): void {
    const previous = retainPainted ? (this.value.phase === 'ready' || this.value.phase === 'no-match'
      ? { total: this.value.total, index: this.value.index } : this.value.phase === 'searching' ? this.value.previous : undefined) : undefined;
    this.revision++; clearTimeout(this.timer); this.timer = undefined;
    if (reveal) this.navigation++;
    this.desired = false; this.needsScan = true; this.projection = undefined; this.presentation = undefined; this.reveal = reveal;
    this.deferred=delay===undefined;
    this.deferredMove=undefined;
    if(this.deferred&&this.port)this.stopWorker();
    const query = this.value.query, error = scratchFindQueryError(query);
    if (!query) { this.deferred=false;this.stopWorker(); this.publish({ phase: 'empty', query }); return; }
    if (error) { this.fail(error); return; }
    this.publish({ phase: 'searching', query, previous });
    if(delay===undefined)return;
    this.observe('scheduled', undefined, performance.now() + delay);
    this.timer = setTimeout(() => { this.timer = undefined; this.observe('debounce-fired'); this.desired = true; void this.pump(); }, delay);
  }
  move(delta: -1 | 1): void {
    if (!this.active()) return;
    if(this.deferred){this.schedule(0,true);this.deferredMove=delta;return;}
    if(this.value.phase!=='ready')return;
    this.target = (this.target + delta + this.value.total) % this.value.total;
    this.navigation++; this.reveal = true; this.presentation = undefined;
    // Keep the last painted count/window together until the latest worker
    // window arrives. Publishing an empty presentation here needlessly joins
    // and splits a full long text node on every navigation. Identity is still
    // invalidated immediately, so stale async reveal/replies cannot repaint.
    this.desired = true; void this.pump();
  }
  viewportChanged(): void {
    if (!this.active() || !this.projection || this.needsScan) return;
    this.desired = true; void this.pump();
  }
  retry(): void {
    if (!this.active()) return;
    this.stopWorker(); this.schedule(SCRATCH_FIND.queryDelayMs);
  }
  unavailable(message = 'Find could not reveal this match. Retry Find.'): void { if (this.active()) this.fail(message); }
  private stopWorker(): void {
    this.epoch++; clearTimeout(this.deadline); this.deadline = undefined;
    this.unlisten?.(); this.unlisten = undefined;
    this.port?.terminate(); this.port = undefined; this.inflight = undefined;
  }
  private fail(message = 'Find is unavailable. Retry Find.'): void {
    this.observe('failure');
    this.revision++; clearTimeout(this.timer); this.timer = undefined;
    this.stopWorker(); this.desired = false; this.deferred=false; this.projection = undefined; this.presentation = undefined; this.captionAnchor = undefined; this.needsScan = true;
    this.publish({ phase: 'unavailable', query: this.value.query, message });
  }
  close(): void {
    if (this.disposed) return;
    this.revision++; clearTimeout(this.timer); this.timer = undefined;
    this.stopWorker(); this.desired = false; this.deferred=false; this.projection = undefined; this.presentation = undefined; this.captionAnchor = undefined; this.needsScan = true;
    this.publish({ phase: 'closed', query: this.value.query });
  }
  dispose(): void { if (!this.disposed) { this.close(); this.disposed = true; this.labels = this.observedLabels = this.announcedLabels = undefined; this.publish({ phase: 'closed', query: '' }); } }
  private ensureWorker(): void {
    if (this.port) return;
    const epoch = ++this.epoch, port = this.deps.createWorker();
    this.port = port;
    this.unlisten = port.listen(value => { if (epoch === this.epoch && this.active()) this.receive(value); },
      () => { if (epoch === this.epoch && this.active()) this.fail(); });
  }
  private identity(): Pick<ScratchFindRequest, 'channel' | 'session' | 'workerEpoch' | 'docGeneration' | 'queryGeneration' | 'requestId'> {
    return { channel: SCRATCH_FIND.channel, session: this.deps.session, workerEpoch: this.epoch,
      docGeneration: this.docGeneration, queryGeneration: this.queryGeneration, requestId: ++this.sequence };
  }
  private send(request: ScratchFindRequest): void {
    this.inflight = request;
    this.observe('worker-post');
    this.deadline = setTimeout(() => this.fail('Find timed out. Retry Find.'), SCRATCH_FIND.timeoutMs);
    this.port!.post(request);
  }
  private async pump(): Promise<void> {
    if (!this.active() || !this.desired || this.inflight || this.preparing || this.timer) return;
    this.desired = false;
    const revision = this.revision;
    try {
      this.ensureWorker();
      if (this.needsScan) {
        const document = this.deps.document(); if (!document) throw new Error('Editor is unavailable.');
        const dateLabels = this.currentLabels();
        this.preparing = true;
        let projection: ScratchFindProjection;
        this.observe('projection-start');
        try { projection = await projectScratchFind(document, { dateLabels,
          current: () => this.active() && revision === this.revision && this.deps.document() === document && this.currentLabels() === dateLabels }); }
        finally { this.preparing = false; }
        if (!this.active() || revision !== this.revision || this.deps.document() !== document || this.currentLabels() !== dateLabels) return;
        this.observe('projection-end');
        this.projection = projection;
        const caption = this.captionAnchor;
        this.send({ ...this.identity(), kind: 'scan', text: projection.text, query: this.value.query,
          anchor: scratchFindOffsetAtPosition(projection, caption?.position ?? this.anchor) + (caption?.from ?? 0) });
      } else if (this.projection) {
        const viewport = this.deps.viewport();
        this.send({ ...this.identity(), kind: 'window', from: scratchFindOffsetAtPosition(this.projection, viewport.from),
          to: scratchFindOffsetAtPosition(this.projection, Math.max(viewport.from, viewport.to), 'end'), index: this.target,
          ...(viewport.windows ? { windows: viewport.windows.map(range => ({
            from: scratchFindOffsetAtPosition(this.projection!, range.from),
            to: scratchFindOffsetAtPosition(this.projection!, range.to, 'end'),
          })).filter(range => range.from < range.to) } : {}) });
      }
    } catch {
      if (this.active() && revision === this.revision) this.fail();
    } finally {
      if (this.desired && !this.inflight && !this.preparing) void this.pump();
    }
  }
  private receive(value: unknown): void {
    const reply = parseScratchFindReply(value), pending = this.inflight;
    if (!reply) { this.fail(); return; }
    // Same-port delayed duplicates are inert. A future/foreign identity is a
    // protocol failure; an obsolete reply must not change even error state.
    if (reply.session === this.deps.session && reply.workerEpoch === this.epoch &&
      (reply.requestId < (pending?.requestId ?? this.sequence + 1) ||
        reply.docGeneration < this.docGeneration || reply.queryGeneration < this.queryGeneration)) {
      // A superseded in-flight scan still owns the slot until its reply.
      if (pending && sameScratchFindStamp(reply, pending) && reply.requestId === pending.requestId) {
        clearTimeout(this.deadline); this.deadline = undefined; this.inflight = undefined; void this.pump();
      }
      return;
    }
    if (!pending || !sameScratchFindStamp(reply, pending) || reply.requestId !== pending.requestId) {
      this.fail(); return;
    }
    this.observe('worker-reply');
    clearTimeout(this.deadline); this.deadline = undefined; this.inflight = undefined;
    if (reply.docGeneration !== this.docGeneration || reply.queryGeneration !== this.queryGeneration) { void this.pump(); return; }
    const projection = this.projection;
    if (reply.kind === 'error' || !projection || projection.document !== this.deps.document()) { this.fail(reply.kind === 'error' ? reply.message : undefined); return; }
    if (projection.dateLabels !== this.currentLabels()) { this.dateLabelsChanged(); return; }
    if (reply.current && !mapScratchFindRange(projection, reply.current)) { this.fail(); return; }
    for (let i = 0; i < reply.ranges.length; i += 2) {
      if (!mapScratchFindRange(projection, { from: reply.ranges[i]!, to: reply.ranges[i + 1]! })) { this.fail(); return; }
    }
    if (pending.kind === 'scan') {
      this.needsScan = false; this.target = reply.index;
      if(reply.total&&this.deferredMove!==undefined)this.target=(this.target+this.deferredMove+reply.total)%reply.total;
      this.deferredMove=undefined;
      // The initial scan's window is not necessarily the visible viewport.
      if (reply.total) { this.desired = true; void this.pump(); return; }
    }
    // A rapid move/scroll requested while this response was running owns the
    // next publication; do not briefly paint or reveal this older window.
    if (this.desired) { void this.pump(); return; }
    this.target = reply.index;
    const target = reply.current && mapScratchFindRange(projection, reply.current)?.[0];
    this.captionAnchor = undefined;
    if (target) {
      this.anchor = target.kind === 'text' ? target.from : target.nodePosition + (target.kind === 'code' ? 1 + target.from : 0);
      if (target.kind === 'caption') {
        const owner = projection.document.nodeAt(target.nodePosition);
        if (owner) this.captionAnchor = { position: target.nodePosition, from: target.from, to: target.to, owner };
      }
    }
    this.publish(reply.total ? { phase: 'ready', query: this.value.query, total: reply.total, index: reply.index }
      : { phase: 'no-match', query: this.value.query, total: 0, index: -1 },
      { projection, result: reply, reveal: this.reveal, navigation: this.navigation });
    this.observe('presentation', this.presentation);
  }
}

/** Only trusted, packaged fixed bytes enter this factory. Queries/notes are
 * messages after bootstrap, never executable source or HTML. */
export function createScratchFindWorker(trustedBundle: string): ScratchFindPort {
  const url = URL.createObjectURL(new Blob([trustedBundle], { type: 'text/javascript' }));
  let worker: Worker;
  try { worker = new Worker(url); } catch (error) { URL.revokeObjectURL(url); throw error; }
  let closed = false;
  return {
    post: request => { if (closed) throw new Error('Find worker is closed.'); worker.postMessage(request); },
    listen: (message, error) => {
      const receive = (event: MessageEvent): void => message(event.data);
      worker.addEventListener('message', receive); worker.addEventListener('error', error); worker.addEventListener('messageerror', error);
      return () => { worker.removeEventListener('message', receive); worker.removeEventListener('error', error); worker.removeEventListener('messageerror', error); };
    },
    terminate: () => { if (!closed) { closed = true; worker.terminate(); URL.revokeObjectURL(url); } },
  };
}
