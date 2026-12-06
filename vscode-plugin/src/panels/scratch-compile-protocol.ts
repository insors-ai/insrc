/** Private configured compiler results. They grant no source/apply authority. */
import { SCRATCH_JOURNAL_BYTES, sameScratchJournalIdentity, type ScratchJournalCheckpoint } from './scratch-pending-journal.js';
import { SCRATCH_MESSAGE_BYTES, SCRATCH_NOTE_BYTES, scratchUtf8Bytes } from './scratch-editor-protocol.js';
export const SCRATCH_COMPILE_CHANNEL = 'scratch-compile-v2';
export const SCRATCH_RECOVERY_COPY_BYTES = SCRATCH_JOURNAL_BYTES + SCRATCH_NOTE_BYTES;
export interface ScratchCompiledCandidate {
  readonly allowed: true;
  readonly checkpoint: ScratchJournalCheckpoint;
  readonly markdown: string;
  readonly expectedIntent: string;
}
export type ScratchCompileResult = ScratchCompiledCandidate | { readonly allowed: false; readonly checkpoint: ScratchJournalCheckpoint; readonly reason: string };
export interface ScratchRecoveryCopy { readonly checkpoint: ScratchJournalCheckpoint; readonly format: 'markdown' | 'plain-text'; readonly text: string }
/** Inner journal frames retain their exact 2MiB cap. Worker RPC adds only a
 * closed, bounded request-id/epoch envelope; it does not enlarge frame payloads. */
export function scratchCompileMessageFits(value: unknown): boolean {
  try { return scratchUtf8Bytes(JSON.stringify(value)) <= SCRATCH_MESSAGE_BYTES + 1024; } catch { return false; }
}
export function sameScratchCompileCheckpoint(a: ScratchJournalCheckpoint, b: ScratchJournalCheckpoint): boolean {
  return sameScratchJournalIdentity(a,b) && a.draftSeq === b.draftSeq && a.editId === b.editId && a.admissionVersion === b.admissionVersion && a.admissionDigest === b.admissionDigest;
}
/** Immutable purpose of one private compiler epoch. Recovery returns copies only. */
export type ScratchCompilePurpose = 'editing' | 'recovery';
