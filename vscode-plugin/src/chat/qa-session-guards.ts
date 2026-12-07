/** Ordinary session writers never author Q&A or discard unknown Q&A state. */
import { isDeepStrictEqual } from 'node:util';
import { inspectQaSession, qaIdentityKey } from './qa-session-state.js';
import type { QaSessionScope, QaSessionStateV1 } from './qa-session-state.js';

export class QaSessionWriteRefused extends Error {
  constructor() { super('This session contains protected Q&A state; the ordinary write was refused.'); }
}
export function hasQaState(value: unknown): boolean {
  if (!value || typeof value !== 'object') return false;
  const p = Object.getOwnPropertyDescriptor(value, 'qaState');
  return !!p && (!('value' in p) || p.value !== undefined);
}

/** Disk authority is re-read under the file lock. Caller snapshots can only be stale or equal. */
export function protectedQaState(incoming: unknown, existing: unknown, scope: QaSessionScope | undefined): QaSessionStateV1 | undefined {
  if (!hasQaState(existing)) {
    if (hasQaState(incoming)) throw new QaSessionWriteRefused();
    return undefined;
  }
  if (!scope) throw new QaSessionWriteRefused();
  const current = inspectQaSession(existing, scope);
  if (current.kind !== 'supported') throw new QaSessionWriteRefused();
  if (hasQaState(incoming)) {
    const supplied = inspectQaSession(incoming, scope);
    if (supplied.kind !== 'supported') throw new QaSessionWriteRefused();
    const byId = new Map(current.records.map(r => [qaIdentityKey(r.identity), r]));
    for (const r of supplied.records) {
      const saved = byId.get(qaIdentityKey(r.identity));
      if (!saved || r.revision > saved.revision || r.revision === saved.revision && !isDeepStrictEqual(r, saved)) throw new QaSessionWriteRefused();
    }
  }
  return current.state;
}

export function qaMayEvict(head: unknown, scope: QaSessionScope | undefined): boolean {
  if (!hasQaState(head)) return true;
  if (!scope) return false;
  const inspected = inspectQaSession(head, scope);
  return inspected.kind === 'supported' && inspected.records.every(r => r.phase === 'resolved' && r.delivery?.state === 'completed');
}

/** JSON.parse alone silently overwrites duplicate keys. Check Q&A-bearing raw heads before
 * authorizing writes; legacy-only heads retain the old parsing behavior. No raw text in errors. */
export function parseQaProtectedHead(text: string): unknown {
  let raw: unknown;
  try { raw = JSON.parse(text); } catch { throw new QaSessionWriteRefused(); }
  if (!hasQaState(raw)) return raw;
  const stack: (Set<string> | null)[] = [];
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (c === '{') stack.push(new Set());
    else if (c === '[') stack.push(null);
    else if (c === '}' || c === ']') stack.pop();
    else if (c === '"') {
      const start = i++;
      while (i < text.length && text[i] !== '"') { if (text[i] === '\\') i++; i++; }
      let next = i + 1;
      while (/\s/.test(text[next] ?? '') && next < text.length) next++;
      if (text[next] === ':') {
        const key = JSON.parse(text.slice(start, i + 1)) as string;
        const keys = stack[stack.length - 1];
        if (!keys || keys.has(key)) throw new QaSessionWriteRefused();
        keys.add(key);
      }
    }
  }
  return raw;
}
