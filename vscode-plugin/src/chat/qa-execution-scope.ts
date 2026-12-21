/** One host-owned launch lifetime. Reserve before allowing spawn; seal before
 * proving no child. Lost native ownership never reconstructs signal authority. */
import { randomUUID } from 'node:crypto';
import { qaNativeChildReceipt, qaNativeChildStatus, stopQaNativeChild } from './qa-native-child.js';
import type { QaChildReceipt, QaNativeChild } from './qa-native-child.js';
export interface QaScopeState {
  readonly id: string; readonly sessionId: string; readonly turnId: string; readonly epoch: string;
  readonly sealed: boolean; readonly pending: readonly string[]; readonly children: readonly QaChildReceipt[];
}
export interface QaProcessProof { readonly kind: 'qa-process-proof' }
interface Proof { state: QaScopeState; disposition: 'exit-proven' | 'no-child-proven' }
const proofs = new WeakMap<QaProcessProof, Proof>();
export function readQaProcessProof(proof: QaProcessProof): Proof | undefined { const p = proofs.get(proof); return p ? structuredClone(p) : undefined; }
export interface QaExecutionScope {
  reserveLaunch(turnId?: string): string | undefined;
  shouldSpawn(ticket: string): boolean;
  attach(ticket: string, child: QaNativeChild): boolean;
  seal(): void;
  revokeUnissued(ticket: string): boolean;
  snapshot(): QaScopeState;
  status(): { readonly state: 'live' | 'departed' | 'no-child' | 'unknown'; readonly proof?: QaProcessProof | undefined };
  stop(ownsControl: () => boolean): Promise<ReturnType<QaExecutionScope['status']>>;
}
export function createQaExecutionScope(initial: QaScopeState, current: () => boolean, persist: (state: QaScopeState) => void): QaExecutionScope {
  let state = structuredClone(initial);
  const native = new Map<number, QaNativeChild>(), granted = new Set<string>(), turns = new Map<string, string>();
  const save = (next: QaScopeState) => { persist(next); state = next; };
  const status = (): ReturnType<QaExecutionScope['status']> => {
    if (!state.sealed || state.pending.length) return { state: state.children.some(r => native.has(r.pid) && qaNativeChildStatus(native.get(r.pid)!) === 'live') ? 'live' : 'unknown' };
    if (state.children.some(r => !native.has(r.pid) || qaNativeChildStatus(native.get(r.pid)!) !== 'departed')) return {
      state: state.children.some(r => native.has(r.pid) && qaNativeChildStatus(native.get(r.pid)!) === 'live') ? 'live' : 'unknown' };
    const proof = Object.freeze({ kind: 'qa-process-proof' as const });
    proofs.set(proof, { state: structuredClone(state), disposition: state.children.length ? 'exit-proven' : 'no-child-proven' });
    return { state: state.children.length ? 'departed' : 'no-child', proof };
  };
  const scope: QaExecutionScope = {
    reserveLaunch(turnId = state.turnId) {
      if (!current() || state.sealed || state.pending.length >= 16 || !turnId || turnId.length > 1024) return undefined;
      const ticket = randomUUID(); turns.set(ticket, turnId); save({ ...state, pending: [...state.pending, ticket] }); return ticket;
    },
    shouldSpawn(ticket) { const allowed = current() && !state.sealed && state.pending.includes(ticket); if (allowed) granted.add(ticket); return allowed; },
    revokeUnissued(ticket) { if (!state.sealed || granted.has(ticket) || !state.pending.includes(ticket)) return false; save({ ...state, pending: state.pending.filter(t => t !== ticket) }); return true; },
    attach(ticket, child) {
      const receipt = qaNativeChildReceipt(child);
      if (!receipt || !state.pending.includes(ticket) || receipt.cursor?.sessionId !== state.sessionId || receipt.cursor.turnId !== (turns.get(ticket) ?? state.turnId) || state.children.some(r => r.pid === receipt.pid)) return false;
      // Keep the real child even if DB persistence fails after spawn. No proof can
      // be generated while its persisted pending reservation remains uncertain.
      native.set(receipt.pid, child);
      const next = { ...state, pending: state.pending.filter(t => t !== ticket), children: [...state.children, receipt] };
      try { save(next); } catch { void stopQaNativeChild(child, () => true); throw Error('Q&A process receipt could not be saved; execution remains occupied'); }
      if (!current() || state.sealed) void stopQaNativeChild(child, () => true);
      return current() && !state.sealed;
    },
    seal() { if (!state.sealed) save({ ...state, sealed: true }); },
    status,
    snapshot: () => structuredClone(state),
    async stop(ownsControl) {
      scope.seal();
      for (const child of native.values()) {
        if (!ownsControl()) return { state: 'unknown' };
        await stopQaNativeChild(child, ownsControl);
      }
      return status();
    },
  };
  return scope;
}
