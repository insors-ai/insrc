/** Read-only view derivation. References/projections never create canonical records or intent. */
import type { QaIdentity, QaRecord } from '../../../src/shared/chat-qa.js';
import type { TranscriptEntry } from './session-store.js';
import type { QaProjection } from './qa-widget-protocol.js';
import type { QaSessionInspection, QaSessionScope, QaTranscriptRef } from './qa-session-state.js';
import { readQaTranscriptRef } from './qa-session-state.js';
import { qaHistoryKey } from './qa-history-key.js';

export const QA_HISTORY_UNAVAILABLE = 'Question state is unavailable. The saved data has been left unchanged.';
const diagnostic = (): TranscriptEntry => ({ role: 'marker', text: QA_HISTORY_UNAVAILABLE, at: '1970-01-01T00:00:00.000Z' });
export const unavailableQaHistory = (): QaSessionInspection => ({ kind: 'unsupported', capability: { supportedVersion: 1, safeToMutate: false, reason: 'storage' }, reason: 'storage', records: [] });

/** Keep row count/indexes unchanged. Unvalidated Q&A JSON never crosses into the webview. */
export function qaHistoryRows(rows: readonly TranscriptEntry[], scope: QaSessionScope): TranscriptEntry[] {
  return rows.map(row => row?.role === 'qa' ? readQaTranscriptRef(row, scope) ?? diagnostic() : row);
}
function snapshot(reference: QaTranscriptRef): QaRecord {
  return { identity: reference.identity, request: reference.requestSnapshot, revision: 0,
    phase: reference.terminalSnapshot ? 'resolved' : 'blocked',
    draft: { answers: [], activeQuestionId: reference.requestSnapshot.questions[0]!.id },
    ...(reference.terminalSnapshot ? { terminal: reference.terminalSnapshot,
      delivery: { state: 'blocked', resolutionId: reference.terminalSnapshot.resolutionId, reason: 'unsupported', message: QA_HISTORY_UNAVAILABLE } } : {}) };
}
export function qaHistoryProjections(rows: readonly TranscriptEntry[], scope: QaSessionScope, inspection: QaSessionInspection,
  viewGeneration: number, options: { readonly includeUnresolved?: boolean | undefined; readonly deferIdentity?: QaIdentity | undefined } = {}): QaProjection[] {
  const canonical = new Map(inspection.records.map(record => [qaHistoryKey(record.identity), record]));
  const projections = new Map<string, QaProjection>(), deferred = qaHistoryKey(options.deferIdentity);
  const add = (record: QaRecord, confirmed: boolean) => {
    const key = qaHistoryKey(record.identity); if (!key || key === deferred || projections.has(key)) return;
    projections.set(key, { target: { ...record.identity, viewGeneration }, record: structuredClone(record), editable: false,
      saveState: confirmed ? 'saved' : 'error', issues: confirmed ? [] : [{ property: '', code: 'snapshot-only', message: QA_HISTORY_UNAVAILABLE }] });
  };
  for (const row of rows) {
    if (row?.role !== 'qa') continue;
    const reference = readQaTranscriptRef(row, scope); if (!reference) continue;
    const record = canonical.get(qaHistoryKey(reference.identity));
    add(record ?? snapshot(reference), record !== undefined && inspection.capability.safeToMutate);
  }
  if (options.includeUnresolved) for (const record of inspection.records) {
    if (record.phase !== 'resolved') add(record, inspection.capability.safeToMutate);
  }
  return [...projections.values()];
}
export function qaHistoryNotice(inspection: QaSessionInspection): string | undefined {
  return inspection.kind !== 'legacy' && !inspection.capability.safeToMutate ? QA_HISTORY_UNAVAILABLE : undefined;
}
