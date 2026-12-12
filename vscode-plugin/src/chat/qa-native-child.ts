/** Private capabilities for children actually spawned by the chat host. Restored
 * numeric receipts are observations only; they never become signal authority. */
import { ChildProcess } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { observeOwnedProcessDisposal } from '../../../src/shared/process-disposal.js';
import { observeProcess } from './session-lock.js';
import type { SegmentCursor } from './session-output.js';
export interface QaNativeChild { readonly kind: 'qa-native-child' }
export interface QaChildReceipt { readonly pid: number; readonly startedAt: number; readonly group: boolean; readonly cursor?: SegmentCursor | undefined }
interface Child { child: ChildProcess; receipt: QaChildReceipt; disposal: ReturnType<typeof observeOwnedProcessDisposal> }
const children = new WeakMap<QaNativeChild, Child>();
/** Called only by the native spawner, before handing a process to any consumer. */
export function captureQaNativeChild(child: ChildProcess, group: boolean, cursor?: SegmentCursor): QaNativeChild | undefined {
  if (!(child instanceof ChildProcess) || child.pid === undefined) return undefined;
  const observed = observeProcess(child.pid); if (observed.kind !== 'present') return undefined;
  try {
    const stat = readFileSync(`/proc/${child.pid}/stat`, 'utf8'), fields = stat.slice(stat.lastIndexOf(')') + 1).trim().split(/\s+/);
    if (Number(fields[1]) !== process.pid || group && Number(fields[2]) !== child.pid) return undefined;
  } catch { return undefined; }
  const token = Object.freeze({ kind: 'qa-native-child' as const });
  children.set(token, { child, receipt: { pid: child.pid, startedAt: observed.startedAt, group, ...(cursor ? { cursor: { ...cursor } } : {}) }, disposal: observeOwnedProcessDisposal(child) });
  return token;
}
export function qaNativeChildReceipt(token: QaNativeChild): QaChildReceipt | undefined {
  const record = children.get(token); return record ? structuredClone(record.receipt) : undefined;
}
export function qaNativeChildStatus(token: QaNativeChild): 'live' | 'departed' | 'unknown' {
  const record = children.get(token); if (!record || !record.receipt.group) return 'unknown';
  if (record.disposal().state === 'confirmed') return 'departed';
  const current = observeProcess(record.receipt.pid);
  return current.kind === 'present' && current.startedAt === record.receipt.startedAt ? 'live' : 'unknown';
}
export async function stopQaNativeChild(token: QaNativeChild, owns: () => boolean, graceMs = 1000): Promise<'departed' | 'unknown'> {
  const record = children.get(token); if (!record || !record.receipt.group) return 'unknown';
  for (const signal of ['SIGTERM', 'SIGKILL'] as const) {
    if (qaNativeChildStatus(token) === 'departed') return 'departed';
    const current = observeProcess(record.receipt.pid);
    if (!owns() || current.kind !== 'present' || current.startedAt !== record.receipt.startedAt || record.child.exitCode !== null || record.child.signalCode !== null) return 'unknown';
    try { process.kill(-record.receipt.pid, signal); } catch { return qaNativeChildStatus(token) === 'departed' ? 'departed' : 'unknown'; }
    const until = Date.now() + graceMs;
    while (Date.now() < until) {
      if (qaNativeChildStatus(token) === 'departed') return 'departed';
      await new Promise(resolve => setTimeout(resolve, 10));
    }
  }
  return qaNativeChildStatus(token) === 'departed' ? 'departed' : 'unknown';
}
