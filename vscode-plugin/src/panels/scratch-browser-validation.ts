import { ScratchValidationClient, scratchValidationRequestFits } from './scratch-validation-client.js';
import type { ScratchValidator, ScratchValidationRequest, ScratchValidationResult, ScratchValidationTicket, ScratchValidationConfirmation } from './scratch-validation-client.js';

interface Executor { readonly client: ScratchValidator; dispose(): void }
interface Owner extends Executor { readonly generation: number; started: boolean }
interface Job { readonly request: ScratchValidationRequest; resolve(value: ScratchValidationResult): void; reject(error: Error): void }
interface Running { readonly owner: Owner; readonly job: Job }
interface Candidate { readonly owner: Owner; readonly ticket: ScratchValidationTicket; accepted: boolean }
const superseded = (): Error => new Error('Validation superseded by newer typing.');

/** Renderer-only lifetime owner. The fixed client still owns all proof checks.
 * An accepted candidate pins its executor; obsolete unaccepted CPU work does not.
 * Replacement is lazy, so continuous typing creates no workers or proof jobs. */
export class ScratchBrowserValidator implements ScratchValidator {
  readonly ready: Promise<void>;
  private generation = 0;
  private owner: Owner | undefined;
  private active: Running | undefined;
  private queued: Job | undefined;
  private candidate: Candidate | undefined;
  private failure: Error | undefined;
  constructor(private readonly create: (failed: (error: Error) => void) => Executor) {
    const owner = this.open();
    this.ready = owner.client.ready;
    void this.ready.catch(() => {});
  }
  get available(): boolean { return !this.failure && !!this.owner?.client.available; }
  private open(): Owner {
    const generation = ++this.generation;
    const executor = this.create(error => {
      if (this.owner?.generation === generation && !this.failure) this.fail(error);
    });
    const owner = { ...executor, generation, started: false };
    this.owner = owner;
    void owner.client.ready.then(() => {
      if (this.owner === owner && !this.failure) owner.started = true;
    }, error => { if (this.owner === owner && !this.failure) this.fail(error); });
    return owner;
  }
  run(request: ScratchValidationRequest): Promise<ScratchValidationResult> {
    if (this.failure || !scratchValidationRequestFits(request)) return Promise.reject(this.failure ?? new Error('Validation unavailable or draft exceeds its bounds.'));
    return new Promise((resolve, reject) => {
      this.queued?.reject(superseded());
      this.queued = { request: { ...request, ...(request.identity ? { identity: Object.freeze({ ...request.identity }) } : {}) }, resolve, reject };
      this.pump();
    });
  }
  private pump(): void {
    if (this.failure || this.active || this.candidate?.accepted || !this.queued) return;
    const job = this.queued; this.queued = undefined;
    let owner: Owner;
    try { owner = this.owner ?? this.open(); }
    catch (error) { job.reject(this.fail(error)); return; }
    const running = { owner, job }; this.active = running; this.candidate = undefined;
    // run() on the fixed client waits for THIS executor's ready, not our
    // initialization-only public ready promise.
    void Promise.resolve().then(() => {
      if (this.active !== running || this.owner !== owner || this.failure) throw superseded();
      return owner.client.run(job.request);
    }).then(result => {
      if (this.active !== running || this.owner !== owner || this.failure) return;
      this.active = undefined;
      this.candidate = result.ticket ? { owner, ticket: result.ticket, accepted: false } : undefined;
      job.resolve(result); this.pump();
    }, error => {
      if (this.active === running && this.owner === owner && !this.failure) this.fail(error);
    });
  }
  private retire(): void {
    const owner = this.owner, active = this.active;
    // Fence callbacks before any cleanup or promise settlement can re-enter.
    this.owner = undefined; this.active = undefined; this.candidate = undefined; this.generation++;
    active?.job.reject(superseded());
    try { owner?.dispose(); } catch (error) { this.fail(error); }
  }
  private fail(reason: unknown): Error {
    if (this.failure) return this.failure;
    const error = reason instanceof Error ? reason : new Error('Background validation failed; draft retained.');
    this.failure = error;
    const owner = this.owner, active = this.active, queued = this.queued;
    this.owner = undefined; this.active = undefined; this.queued = undefined; this.candidate = undefined; this.generation++;
    active?.job.reject(error); queued?.reject(error);
    try { owner?.dispose(); } catch { /* keep the original error; no replacement after uncertain teardown */ }
    return error;
  }
  private control<T>(action: () => T): T | undefined {
    const owner = this.owner;
    try {
      const result = action();
      // Fixed-client control methods catch delivery errors themselves. Detect
      // their terminal stop too, including void discard/invalidate controls.
      if (owner && this.owner === owner && owner.started && !owner.client.available) {
        this.fail(new Error('Background validation control failed; draft retained.')); return undefined;
      }
      return result;
    } catch (error) { this.fail(error); return undefined; }
  }
  discardCandidate(revokeAccepted = false, paneSessionId?: string): void {
    if (this.failure) return;
    const matches = (identity: { paneSessionId: string } | undefined): boolean => paneSessionId === undefined || identity?.paneSessionId === paneSessionId;
    if (this.queued && matches(this.queued.request.identity)) { const queued = this.queued; this.queued = undefined; queued.reject(superseded()); }
    const candidate = this.candidate && matches(this.candidate.ticket.identity) ? this.candidate : undefined;
    if (this.candidate?.accepted && !revokeAccepted) {
      this.control(() => this.owner?.client.discardCandidate(false, paneSessionId)); return;
    }
    if (this.active && matches(this.active.job.request.identity)) { this.retire(); return; }
    if (candidate) this.candidate = undefined;
    this.control(() => this.owner?.client.discardCandidate(revokeAccepted, paneSessionId));
    this.pump();
  }
  acceptCandidate(ticket: ScratchValidationTicket | undefined): boolean {
    const candidate = this.candidate;
    if (this.failure || !ticket || candidate?.ticket !== ticket || candidate.owner !== this.owner) return false;
    if (!this.control(() => candidate.owner.client.acceptCandidate(ticket))) { this.fail(new Error('Background proof acceptance failed; draft retained.')); return false; }
    candidate.accepted = true; return true;
  }
  confirmCandidate(ticket: ScratchValidationTicket | undefined, confirmation: ScratchValidationConfirmation): boolean {
    const candidate = this.candidate;
    if (this.failure || !ticket || candidate?.ticket !== ticket || !candidate.accepted || candidate.owner !== this.owner) return false;
    const confirmed = this.control(() => candidate.owner.client.confirmCandidate(ticket, confirmation));
    this.candidate = undefined;
    if (!confirmed) { this.invalidateBase(); return false; }
    // A queued immutable request may never be rebound to the just-confirmed base.
    const queued = this.queued;
    if (queued && (queued.request.source !== confirmation.markdown || queued.request.baseKey !== `${confirmation.version}:${confirmation.digest}`)) {
      this.queued = undefined; queued.reject(superseded());
    }
    this.pump(); return true;
  }
  invalidateBase(): void {
    if (this.failure) return;
    this.candidate = undefined;
    const queued = this.queued; this.queued = undefined; queued?.reject(superseded());
    if (this.active) this.retire();
    else this.control(() => this.owner?.client.invalidateBase());
  }
  dispose(): void { this.fail(new Error('Background validation disposed; draft retained.')); }
}

/** Only fixed host-supplied bundle bytes; never note text or a dynamic URL. */
export function createScratchBrowserValidator(trustedBundle: string): ScratchValidator {
  return new ScratchBrowserValidator(failed => {
    const url = URL.createObjectURL(new Blob([trustedBundle], { type: 'text/javascript' }));
    let worker: Worker | undefined, detached: (() => void) | undefined, closed = false;
    let cleanupError: Error | undefined;
    const remember = (error: unknown): void => { cleanupError ??= error instanceof Error ? error : new Error('Background validation cleanup failed; draft retained.'); };
    const cleanup = (): void => {
      if (closed) return;
      closed = true;
      try { detached?.(); } finally { try { worker?.terminate(); } finally { URL.revokeObjectURL(url); } }
    };
    try {
      worker = new Worker(url); const owned = worker;
      const client = new ScratchValidationClient({
        post: value => owned.postMessage(value),
        listen: (message, error) => {
          const receive = (event: MessageEvent): void => message(event.data);
          // ready/run alone cannot notify an idle accepted handoff of a crash.
          const failure = (): void => { try { error(); } finally { failed(new Error('Background validation failed; draft retained.')); } };
          let listening = true;
          detached = () => { if (!listening) return; listening = false; try { owned.removeEventListener('message', receive); } finally { try { owned.removeEventListener('error', failure); } finally { owned.removeEventListener('messageerror', failure); } } };
          owned.addEventListener('message', receive); owned.addEventListener('error', failure); owned.addEventListener('messageerror', failure);
          // Never throw into the fixed client's stop(): it must finish
          // rejecting ready/active/queued promises even if cleanup fails.
          return () => { try { detached?.(); } catch (error) { remember(error); } };
        },
        terminate: () => { try { cleanup(); } catch (error) { remember(error); } },
      });
      return { client, dispose: () => {
        try { client.dispose(); } catch (error) { remember(error); }
        try { cleanup(); } catch (error) { remember(error); }
        // The facade fails closed only after the fixed client has settled all
        // of its promises; uncertain teardown never permits a replacement.
        if (cleanupError) throw cleanupError;
      } };
    } catch (error) { try { cleanup(); } catch { /* preserve startup failure */ } throw error; }
  });
}
