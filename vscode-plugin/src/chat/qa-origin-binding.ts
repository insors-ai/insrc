/** Host-owned producer evidence. No tool grant or mutable chat selection is retained. */
import { createHash } from 'node:crypto';
import { isAbsolute } from 'node:path';
import { qaCanonicalJson } from '../../../src/shared/chat-qa-validation.js';
import { qaGateId } from './qa-queue-gates.js';
import type { SegmentCursor } from './session-output.js';
export interface QaProducerIntent {
  readonly provider: 'claude' | 'codex' | 'vibe';
  readonly cwd: string;
  readonly runConfig: { readonly model?: string; readonly effort?: string };
  readonly permissionMode: 'manual' | 'edit-auto' | 'auto';
  readonly resumeSessionId?: string;
}
export interface QaOriginBinding {
  readonly intent: QaProducerIntent;
  readonly nativeSessionId: string;
  readonly producerEpoch: string;
  readonly cursor: SegmentCursor;
}
/** Bounded host aggregate; request/draft/response validation retains its own 256KiB limit. */
export function qaMetadataJson(value: unknown): string {
  const result = qaCanonicalJson(value, true, 4 * 1024 * 1024);
  if (!result.ok) throw Error('Invalid Q&A metadata');
  return result.value;
}
export const qaMetadataHash = (value: unknown): string => createHash('sha256').update(qaMetadataJson(value)).digest('hex');
export function readQaProducerIntent(value: unknown): QaProducerIntent | undefined {
  try {
    const json = qaMetadataJson(value); if (json.length > 16384) return undefined;
    const v = JSON.parse(json) as QaProducerIntent;
    if (!v || !['claude', 'codex', 'vibe'].includes(v.provider) || !qaGateId(v.cwd) || !isAbsolute(v.cwd) ||
        !['manual', 'edit-auto', 'auto'].includes(v.permissionMode) || !v.runConfig || typeof v.runConfig !== 'object' || Array.isArray(v.runConfig) ||
        Object.keys(v).some(k => !['provider', 'cwd', 'runConfig', 'permissionMode', 'resumeSessionId'].includes(k)) ||
        Object.keys(v.runConfig).some(k => !['model', 'effort'].includes(k)) || Object.values(v.runConfig).some(x => !qaGateId(x)) ||
        v.resumeSessionId !== undefined && !qaGateId(v.resumeSessionId)) return undefined;
    return v;
  } catch { return undefined; }
}
export function readQaOriginBinding(value: unknown): QaOriginBinding | undefined {
  try {
    const v = JSON.parse(qaMetadataJson(value)) as QaOriginBinding;
    if (!v || Object.keys(v).sort().join(',') !== 'cursor,intent,nativeSessionId,producerEpoch' || !readQaProducerIntent(v.intent) ||
        !qaGateId(v.nativeSessionId) || !qaGateId(v.producerEpoch) || v.intent.resumeSessionId !== undefined && v.intent.resumeSessionId !== v.nativeSessionId ||
        !v.cursor || Object.keys(v.cursor).sort().join(',') !== 'generation,offset,sessionId,turnId' || !qaGateId(v.cursor.sessionId) || !qaGateId(v.cursor.turnId) ||
        !Number.isSafeInteger(v.cursor.generation) || v.cursor.generation < 0 || !Number.isSafeInteger(v.cursor.offset) || v.cursor.offset < 0) return undefined;
    return v;
  } catch { return undefined; }
}
