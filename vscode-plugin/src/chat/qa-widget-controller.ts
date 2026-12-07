/** Host-only sc3 adapter over an injected sc2 port. No admission or dispatch authority. */
import { createHash } from 'node:crypto';
import { qaCanonicalJson } from '../../../src/shared/chat-qa-validation.js';
import { QaOutcome } from '../../../src/shared/chat-qa.js';
import type { QaIdentity, QaRecord, QaStore, QaMutationResult, QaValidationIssue } from '../../../src/shared/chat-qa.js';
import { parseQaAction, parseQaHostMessage, parseQaTarget, sameQaTarget } from './qa-widget-protocol.js';
import type { QaClientAction, QaDraftAck, QaHostMessage, QaStateMessage, QaViewTarget } from './qa-widget-protocol.js';

type Fault = 'invalid' | 'not-owner' | 'stale' | 'storage' | 'transport' | 'unsupported' | 'busy';
export interface QaWidgetControllerDeps {
  readonly store: QaStore;
  /** Trusted host snapshot used to mount this view; never supplied by a UI action. */
  readonly initialRecord: QaRecord;
  readonly currentTarget: () => QaViewTarget | undefined;
  readonly post: (message: QaHostMessage) => void | Promise<void>;
  /** Codes only: never log action, answer, exception or freeform issue bodies. */
  readonly onFault?: ((code: Fault) => void) | undefined;
  readonly postTimeoutMs?: number | undefined;
  readonly storeTimeoutMs?: number | undefined;
}
export interface QaWidgetController {
  show(): Promise<void>;
  handle(input: unknown): Promise<void>;
  dispose(): void;
}
const identityOf = ({ viewGeneration: _view, ...identity }: QaViewTarget): QaIdentity => identity;
const receiptKey = (a: Extract<QaClientAction, { type: 'qa-draft' }>) => JSON.stringify([a.target.repoKey, a.target.sessionId, a.target.originTurnId, a.target.requestId, a.target.requestHash, a.target.viewGeneration, a.editId]);
function fingerprint(action: QaClientAction): string {
  const hash = createHash('sha256');
  // Canonicalize fields separately: a maximum-size outcome still fits its wrapper.
  for (const key of Object.keys(action).sort()) {
    const part = qaCanonicalJson((action as unknown as Record<string, unknown>)[key]);
    if (!part.ok) throw new Error('Invalid QA field.');
    hash.update(key).update('\0').update(part.value).update('\0');
  }
  return hash.digest('hex');
}
const errorIssue = (code: Fault): readonly QaValidationIssue[] => [{ property: '', code, message:
  code === 'stale' ? 'Answers changed in another view. Your local text is retained.'
    : code === 'transport' ? 'The acknowledgement could not be confirmed. Your local text is retained.'
    : code === 'storage' ? 'The answer state could not be confirmed. Your local text is retained.'
      : code === 'busy' ? 'Too many pending edits. Retry after the current edit finishes.'
        : 'The question update was refused. Your local text is retained.' }];

// A typed no-mutation refusal is settled. Deadlines and thrown writes remain
// uncertain because they may still commit or may have committed before throwing.
const mutationIssues = (result: Extract<QaMutationResult, { ok: false }>): readonly QaValidationIssue[] | undefined =>
  result.code === 'storage' ? [{ property: '', code: 'storage-refused', message: 'The update was not saved. Your local text is retained.' }] : result.issues;

export function createQaWidgetController(deps: QaWidgetControllerDeps): QaWidgetController {
  const postTimeoutMs = deps.postTimeoutMs ?? 2000;
  const storeTimeoutMs = deps.storeTimeoutMs ?? 2000;
  if (!Number.isSafeInteger(postTimeoutMs) || postTimeoutMs < 1 || postTimeoutMs > 30000) throw new Error('Invalid QA transport timeout.');
  if (!Number.isSafeInteger(storeTimeoutMs) || storeTimeoutMs < 1 || storeTimeoutMs > 30000) throw new Error('Invalid QA store timeout.');
  let disposed = false, pending = 0;
  let tail: Promise<void> = Promise.resolve();
  let latest: { target: QaViewTarget; record: QaRecord } | undefined;
  let refusedTarget: { target: QaViewTarget; code: 'unsupported' | 'not-owner' } | undefined;
  let notifyStalled: (() => void) | undefined;
  let outsideNotice: Promise<void> | undefined;
  const deadlines = new Set<ReturnType<typeof setTimeout>>();
  const receipts = new Map<string, { fingerprint: string; ack: QaDraftAck }>();
  // One logical edit remains in flight through a reported deadline. Retries
  // join it until the actual operation settles; they cannot become a later write.
  const inFlightDrafts = new Map<string, { fingerprint: string; done: Promise<void> }>();
  const fault = (code: Fault) => { try { deps.onFault?.(code); } catch { /* diagnostics confer no authority */ } };
  const owns = (target: QaViewTarget) => {
    const current = deps.currentTarget();
    return !disposed && current !== undefined && sameQaTarget(current, target);
  };
  const emit = async (message: QaHostMessage, target: QaViewTarget, recover = true): Promise<boolean> => {
    if (!owns(target)) return false;
    let timer: ReturnType<typeof setTimeout> | undefined;
    try {
      await Promise.race([
        Promise.resolve().then(() => deps.post(structuredClone(message))),
        new Promise<never>((_resolve, reject) => { timer = setTimeout(() => reject(new Error('QA transport timeout.')), postTimeoutMs); }),
      ]);
      return true;
    } catch {
      fault('transport');
      // One bounded error publication attempt; never recurse on a dead channel.
      if (recover && latest && sameQaTarget(latest.target, target)) {
        const failed = projection(latest.record, target, errorIssue('transport'), true);
        if (failed) await emit(failed, target, false);
      }
      return false;
    } finally { if (timer !== undefined) clearTimeout(timer); }
  };
  const projection = (record: QaRecord, target: QaViewTarget, issues: readonly QaValidationIssue[] = [], failed = false): QaStateMessage | undefined => {
    const value = parseQaHostMessage({ type: 'qa-state', projection: { target, record, editable: false, saveState: failed ? 'error' : 'saved', issues } });
    if (value?.type !== 'qa-state') return undefined;
    if (!sameQaTarget({ ...value.projection.record.identity, viewGeneration: target.viewGeneration }, target)) return undefined;
    return { ...value, projection: { ...value.projection, editable: value.projection.record.phase === 'pending' && !(refusedTarget && sameQaTarget(refusedTarget.target, target)) } };
  };
  const publish = async (message: QaStateMessage) => {
    const { target, record } = message.projection;
    if (!owns(target)) return false;
    latest = { target: { ...target }, record: structuredClone(record) };
    return emit(message, target);
  };
  const refuse = async (target: QaViewTarget, code: Fault, record?: QaRecord, issues?: readonly QaValidationIssue[]) => {
    fault(code);
    if (code === 'unsupported' || code === 'not-owner') refusedTarget = { target: { ...target }, code };
    const current = record ?? (latest && sameQaTarget(latest.target, target) ? latest.record : undefined);
    if (!current || !owns(target)) return;
    // Never forward malformed/oversized port diagnostics or exception bodies.
    const message = projection(current, target, issues ?? errorIssue(code), true) ?? projection(current, target, errorIssue(code), true);
    if (message) await publish(code === 'unsupported' || code === 'not-owner' ? { ...message, projection: { ...message.projection, editable: false } } : message);
  };
  const storeCall = async <T>(target: QaViewTarget, operation: () => Promise<T>): Promise<T> => {
    const notify = notifyStalled;
    const timer = setTimeout(() => {
      // Report uncertainty, not cancellation. Keep the underlying operation on
      // the serial tail so a timed-out write cannot overlap its successor.
      void refuse(target, 'storage').catch(() => fault('storage')).finally(() => notify?.());
    }, storeTimeoutMs);
    deadlines.add(timer);
    try { return await operation(); }
    finally { clearTimeout(timer); deadlines.delete(timer); }
  };
  const notifyOutsideQueue = (target: QaViewTarget, code: Fault): Promise<void> => {
    // Rejected input cannot create one asynchronous publication/timer per frame.
    outsideNotice ??= refuse(target, code).catch(() => fault('transport')).finally(() => { outsideNotice = undefined; });
    return outsideNotice;
  };
  const read = async (target: QaViewTarget): Promise<QaRecord | undefined> => {
    if (!owns(target)) return undefined;
    const record = await storeCall(target, () => deps.store.read(identityOf(target)));
    if (!owns(target)) return undefined;
    if (!record) { await refuse(target, 'unsupported'); return undefined; }
    const message = projection(record, target);
    if (!message) { await refuse(target, 'unsupported'); return undefined; }
    // Keep a safe pre-write snapshot even when handle() is the first operation.
    latest = { target: { ...target }, record: structuredClone(message.projection.record) };
    return message.projection.record;
  };
  const enqueue = (target: QaViewTarget, work: () => Promise<void>, onSettled?: () => void): Promise<void> => {
    if (!owns(target)) { fault('not-owner'); onSettled?.(); return Promise.resolve(); }
    // A hostile sender cannot retain an unbounded queue of answer bodies.
    if (pending >= 64) { onSettled?.(); return notifyOutsideQueue(target, 'busy'); }
    pending++;
    let stalled!: () => void;
    const reportedStall = new Promise<void>(resolve => { stalled = resolve; });
    const next = tail.then(async () => {
      if (!owns(target)) { fault('not-owner'); return; }
      // A queued retry may have entered before an earlier operation latched
      // this view read-only. Recheck after waiting, before any store access.
      if (refusedTarget && sameQaTarget(refusedTarget.target, target)) { await refuse(target, refusedTarget.code); return; }
      notifyStalled = stalled;
      try { await work(); } catch { await refuse(target, 'storage'); }
      finally { if (notifyStalled === stalled) notifyStalled = undefined; }
    }).finally(() => { pending--; onSettled?.(); });
    tail = next.catch(() => { fault('storage'); });
    return Promise.race([tail, reportedStall]);
  };
  const initial = parseQaHostMessage({ type: 'qa-state', projection: { target: deps.currentTarget(), record: deps.initialRecord, editable: false, saveState: 'saved', issues: [] } });
  if (initial?.type !== 'qa-state') throw new Error('Invalid QA initial snapshot.');
  latest = { target: initial.projection.target, record: initial.projection.record };
  return {
    show() {
      const current = deps.currentTarget(); if (!current || disposed) return Promise.resolve();
      const target = { ...current };
      return enqueue(target, async () => { const record = await read(target); if (record) await publish(projection(record, target)!); });
    },
    handle(input) {
      if (disposed) return Promise.resolve();
      const action = parseQaAction(input);
      if (!action) {
        // Do not let a malformed action from an old view alter the current UI.
        let target: QaViewTarget | undefined;
        try {
          const descriptor = input && typeof input === 'object' ? Object.getOwnPropertyDescriptor(input, 'target') : undefined;
          target = parseQaTarget(descriptor && 'value' in descriptor ? descriptor.value : undefined);
        } catch { /* non-wire objects are refused without reading properties */ }
        if (target && owns(target)) return notifyOutsideQueue(target, 'invalid');
        fault('invalid'); return Promise.resolve();
      }
      if (refusedTarget && sameQaTarget(refusedTarget.target, action.target)) return notifyOutsideQueue(action.target, refusedTarget.code);
      const draftIdentity = action.type === 'qa-draft' ? { key: receiptKey(action), fingerprint: fingerprint(action) } : undefined;
      const priorFlight = draftIdentity ? inFlightDrafts.get(draftIdentity.key) : undefined;
      if (priorFlight) return priorFlight.fingerprint === draftIdentity!.fingerprint ? priorFlight.done : notifyOutsideQueue(action.target, 'stale');
      if (draftIdentity && inFlightDrafts.size >= 64) return notifyOutsideQueue(action.target, 'busy');
      const entry = draftIdentity ? { fingerprint: draftIdentity.fingerprint, done: Promise.resolve() } : undefined;
      if (entry) inFlightDrafts.set(draftIdentity!.key, entry);
      const operation = enqueue(action.target, async () => {
        const record = await read(action.target); if (!record) return;
        if (action.type === 'qa-resolve') {
          const checked = QaOutcome.validate(record.request, action.outcome);
          if (!checked.ok) { await refuse(action.target, 'invalid', record, checked.issues); return; }
          const result = await storeCall(action.target, () => deps.store.mutate({ kind: 'resolve', target: { identity: identityOf(action.target), expectedRevision: action.expectedRevision, viewGeneration: action.target.viewGeneration }, resolutionId: action.resolutionId, outcome: checked.value }));
          if (!owns(action.target)) return;
          if (!result.ok) { await refuse(action.target, result.code, result.current ?? record, mutationIssues(result)); return; }
          const message = projection(result.record, action.target), terminal = message?.projection.record.terminal;
          const actual = terminal ? qaCanonicalJson(terminal.response.outcome) : undefined, expected = qaCanonicalJson(checked.value);
          if (!message || message.projection.record.phase !== 'resolved' || result.savedRevision !== message.projection.record.revision || terminal?.resolutionId !== action.resolutionId || !actual?.ok || !expected.ok || actual.value !== expected.value) {
            await refuse(action.target, 'unsupported', record); return;
          }
          await publish(message); return;
        }
        const { key, fingerprint: digest } = draftIdentity!;
        const prior = receipts.get(key);
        if (prior) {
          if (prior.fingerprint !== digest) { await refuse(action.target, 'stale', record); return; }
          if (await publish(projection(record, action.target)!)) await emit(prior.ack, action.target);
          return;
        }
        if (!owns(action.target)) return;
        const result = await storeCall(action.target, () => deps.store.mutate({ kind: 'patch-draft', target: { identity: identityOf(action.target), expectedRevision: action.expectedRevision, viewGeneration: action.target.viewGeneration }, questionId: action.questionId, answer: action.answer, activeQuestionId: action.activeQuestionId }));
        if (!owns(action.target)) return;
        if (!result.ok) { await refuse(action.target, result.code, result.current ?? record, mutationIssues(result)); return; }
        const message = projection(result.record, action.target);
        if (!message || message.projection.record.phase !== 'pending' || result.savedRevision !== message.projection.record.revision) { await refuse(action.target, 'unsupported', record); return; }
        const ack: QaDraftAck = { type: 'qa-ack', target: action.target, editId: action.editId, savedRevision: result.savedRevision };
        receipts.set(key, { fingerprint: digest, ack });
        if (receipts.size > 64) { const oldest = receipts.keys().next().value; if (oldest !== undefined) receipts.delete(oldest); }
        if (await publish(message)) await emit(ack, action.target);
      }, () => { if (entry && inFlightDrafts.get(draftIdentity!.key) === entry) inFlightDrafts.delete(draftIdentity!.key); });
      if (entry) entry.done = operation;
      return operation;
    },
    dispose() { disposed = true; latest = undefined; refusedTarget = undefined; receipts.clear(); inFlightDrafts.clear(); for (const timer of deadlines) clearTimeout(timer); deadlines.clear(); },
  };
}
