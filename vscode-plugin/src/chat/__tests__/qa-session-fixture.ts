/** Test-only persisted records; production admission always uses the host mutation port. */
import { createHash } from 'node:crypto';
import { QaRequestV1 } from '../../../../src/shared/chat-qa.js';
import type { QaOutcome, QaRecord } from '../../../../src/shared/chat-qa.js';

export const qaScope = { repoKey: '/repo', sessionId: 'session' };
export function qaPending(scope = qaScope): QaRecord {
  const request = { version: 1 as const, id: 'request', title: 'Questions', questions: [{ id: 'q', title: 'Proceed', prompt: '?', required: true, type: 'boolean' as const, feedback: 'none' as const }] };
  return { identity: { ...scope, originTurnId: 'origin', requestId: request.id, requestHash: createHash('sha256').update(QaRequestV1.canonical(request)).digest('hex') },
    request, revision: 1, phase: 'pending', draft: { answers: [], activeQuestionId: 'q' } };
}
export function qaResolved(record = qaPending(), outcome: QaOutcome = { kind: 'cancelled' }): QaRecord {
  const resolutionId = 'resolution';
  return { ...record, revision: record.revision + 1, phase: 'resolved', terminal: { resolutionId, at: '2026-12-07T00:00:00.000Z',
    response: { version: 1, requestId: record.identity.requestId, requestHash: record.identity.requestHash, resolutionId, outcome } }, delivery: { state: 'ready', resolutionId } };
}
export const qaState = (records: readonly QaRecord[]) => ({ version: 1 as const, minimumQaReader: 1 as const, records });
