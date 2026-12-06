/** Fixed configured-codec worker mode. Steps mirror in memory; only an explicit
 * compile/recovery request serializes Markdown or derives full document intent. */
import type { Node as ProseNode, Schema } from '@milkdown/kit/prose/model';
import { Step } from '@milkdown/kit/prose/transform';
import { ScratchPendingJournal, parseScratchJournalHeader, parseScratchJournalFrame, parseScratchJournalCheckpoint, sameScratchJournalIdentity, type ScratchJournalCheckpoint } from './scratch-pending-journal.js';
import { scratchJournalCodecFingerprint, scratchIntentDigest, type ScratchConfiguredMarkdownCodec } from './scratch-markdown-codec.js';
import { checkScratchMarkdownEdit, preserveScratchEol } from './scratch-markdown.js';
import { SCRATCH_CODEC_VERSION } from './scratch-validation-client.js';
import { SCRATCH_NOTE_BYTES, scratchUtf8Bytes } from './scratch-editor-protocol.js';

import { SCRATCH_COMPILE_CHANNEL, SCRATCH_RECOVERY_COPY_BYTES, scratchCompileMessageFits, type ScratchCompiledCandidate, type ScratchRecoveryCopy, type ScratchCompilePurpose } from './scratch-compile-protocol.js';
const token = (value: unknown): value is string => typeof value === 'string' && /^[A-Za-z0-9_-]{1,128}$/.test(value);
const digest = (value: unknown): value is string => typeof value === 'string' && /^[a-f0-9]{64}$/.test(value);
const fields = (value: Record<string, unknown>, names: readonly string[]): boolean => Object.keys(value).length === names.length && names.every(name => Object.hasOwn(value, name));
const common = ['channel','workerEpoch','requestId','type'];
async function hash(text: string): Promise<string> { const bytes = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text)); return Array.from(new Uint8Array(bytes), b => b.toString(16).padStart(2, '0')).join(''); }

export function scratchCompileEngine(createCodec: () => Promise<ScratchConfiguredMarkdownCodec>, post: (value: unknown) => void,
  intent: (document: ProseNode, schema: Schema) => Promise<string> = scratchIntentDigest): (value: unknown) => Promise<void> {
  let workerEpoch: string | undefined, codec: ScratchConfiguredMarkdownCodec | undefined, fingerprint: string | undefined;
  let legacyFingerprint: string | undefined, purpose: ScratchCompilePurpose | undefined;
  let journal: ScratchPendingJournal | undefined, document: ProseNode | undefined, active = false;
  let initializing = false, opening = false;
  const send = (requestId: number, type: string, value: Record<string, unknown> = {}): void => {
    const message = { channel: SCRATCH_COMPILE_CHANNEL, workerEpoch, requestId, type, ...value };
    if (!scratchCompileMessageFits(message)) throw new Error('Compiler reply exceeds its transport bound');
    post(message);
  };
  const currentCheckpoint = (value: unknown): ScratchJournalCheckpoint => {
    const checkpoint = parseScratchJournalCheckpoint(value);
    if (!checkpoint || !journal || !document || !sameScratchJournalIdentity(checkpoint, journal.header) || checkpoint.draftSeq !== journal.throughSeq ||
      checkpoint.admissionVersion < journal.header.baseVersion || checkpoint.admissionVersion === journal.header.baseVersion && checkpoint.admissionDigest !== journal.header.baseDigest) throw new Error('Compilation checkpoint is not the exact mirrored candidate');
    return checkpoint;
  };
  return async value => {
    if (!value || typeof value !== 'object' || Array.isArray(value) || !scratchCompileMessageFits(value)) throw new Error('Invalid compiler envelope');
    const message = value as Record<string, unknown>;
    if (message.channel !== SCRATCH_COMPILE_CHANNEL || !token(message.workerEpoch) || !Number.isSafeInteger(message.requestId) || Number(message.requestId) < 0) throw new Error('Invalid compiler identity');
    const requestId = Number(message.requestId);
    if (message.type === 'init') {
      if (workerEpoch || initializing || requestId !== 0 || !fields(message, [...common,'codecVersion']) || message.codecVersion !== SCRATCH_CODEC_VERSION) throw new Error('Invalid compiler startup');
      initializing = true; workerEpoch = message.workerEpoch;
      codec = await createCodec(); fingerprint = await scratchJournalCodecFingerprint(codec.schema);
      legacyFingerprint = await scratchJournalCodecFingerprint(codec.schema,2);
      initializing = false; send(0,'ready',{codecVersion:SCRATCH_CODEC_VERSION,fingerprint,recoveryFingerprints:[legacyFingerprint]}); return;
    }
    if (!codec || !fingerprint || initializing || message.workerEpoch !== workerEpoch || requestId < 1) throw new Error('Compiler is not ready');
    try {
      if (message.type === 'begin') {
        if (active || !fields(message,[...common,'header','purpose'])) throw new Error('Compiler epoch cannot reset during compilation');
        if(message.purpose!=='editing'&&message.purpose!=='recovery')throw new Error('Invalid compiler purpose');
        if (opening) throw new Error('Compiler epoch is already opening');
        opening = true;
        try {
          const header = parseScratchJournalHeader(message.header);
          if (!header || (header.codecFingerprint !== fingerprint && !(message.purpose==='recovery'&&header.codecFingerprint===legacyFingerprint)) || await hash(header.markdown) !== header.baseDigest) throw new Error('Compiler base or codec fingerprint mismatch');
          if(journal?.header.epoch===header.epoch&&purpose!==message.purpose)throw new Error('Compiler purpose is immutable within an epoch');
          const next = codec.parse(header.markdown); // one explicit epoch initialization
          if (next.type.schema !== codec.schema) throw new Error('Foreign configured base schema');
          journal = new ScratchPendingJournal(header); document = next; purpose = message.purpose;
          send(requestId,'begun',{epoch:header.epoch,throughSeq:header.startSeq,purpose}); return;
        } finally { opening = false; }
      }
      if (opening) throw new Error('Compiler epoch is not ready');
      if (message.type === 'mirror') {
        if (!fields(message,[...common,'frame']) || !journal || !document) throw new Error('Invalid mirror request');
        const frame = parseScratchJournalFrame(message.frame);
        if (!frame) throw new Error('Unsupported or oversized mirror frame');
        const status = journal.check(frame);
        if (status !== 'duplicate') {
          let next = document;
          for (const json of frame.steps) {
            const step = Step.fromJSON(codec.schema, json), applied = step.apply(next);
            if (!applied.doc || applied.failed) throw new Error('Step cannot replay against the exact configured document');
            next = applied.doc;
          }
          journal.admit(frame); document = next;
        }
        // No Markdown parse/serialize, full intent/roundtrip, or Doc JSON here.
        send(requestId,'mirrored',{epoch:journal.header.epoch,throughSeq:journal.throughSeq}); return;
      }
      if (!['compile','recover'].includes(String(message.type)) || !fields(message, [...common,'checkpoint', ...(message.type === 'recover' ? ['format'] : Object.hasOwn(message,'preferredMarkdown')?['preferredMarkdown']:[])])) throw new Error('Unknown compiler operation');
      if(message.type==='compile'&&purpose==='recovery')throw new Error('Recovery-only compiler cannot compile live candidates');
      if(Object.hasOwn(message,'preferredMarkdown')&&(typeof message.preferredMarkdown!=='string'||scratchUtf8Bytes(message.preferredMarkdown)>SCRATCH_NOTE_BYTES))throw new Error('Invalid explicit Markdown');
      if (active) throw new Error('Only one compiler job may be active');
      const checkpoint = currentCheckpoint(message.checkpoint), capturedDoc = document!, capturedJournal = journal!, executingCodec = codec;
      if (message.type === 'recover' && !['markdown','plain-text'].includes(String(message.format))) throw new Error('Unknown recovery format');
      active = true;
      const current = (): boolean => journal === capturedJournal && document === capturedDoc && journal.throughSeq === checkpoint.draftSeq;
      try {
        if (message.type === 'recover') {
          // Plain-text recovery is an explicit escape from oversized or failed
          // Markdown compilation; formatting remains in the durable journal.
          const format = message.format as ScratchRecoveryCopy['format'];
          const text = format === 'plain-text' ? capturedDoc.textBetween(0, capturedDoc.content.size, '\n', '\n')
            : preserveScratchEol(capturedJournal.header.markdown, executingCodec.serialize(capturedDoc));
          if (scratchUtf8Bytes(text) > SCRATCH_RECOVERY_COPY_BYTES) throw new Error('Recovery copy exceeds its bound; journal retained. Try plain-text recovery.');
          if (format === 'markdown') {
            const checked = checkScratchMarkdownEdit(capturedJournal.header.markdown, text, executingCodec, capturedDoc);
            if (!checked.allowed) throw new Error(checked.reason);
          }
          if (!current()) { send(requestId,'superseded'); return; }
          const bytes = new TextEncoder().encode(text), checksum = await hash(text);
          if (!current()) { send(requestId,'superseded'); return; }
          const decoder = new TextDecoder('utf-8',{fatal:true,ignoreBOM:true}); let ordinal = 0;
          for (let start = 0; start < bytes.length;) {
            let end = Math.min(bytes.length, start + 160_000);
            while (end < bytes.length && (bytes[end]! & 0xc0) === 0x80) end--;
            send(requestId,'recovery-part',{checkpoint,ordinal:ordinal++,text:decoder.decode(bytes.subarray(start,end))}); start = end;
          }
          send(requestId,'recovered',{checkpoint,format,chunks:ordinal,bytes:bytes.length,checksum}); return;
        }
        const markdown = typeof message.preferredMarkdown==='string'?message.preferredMarkdown:preserveScratchEol(capturedJournal.header.markdown, executingCodec.serialize(capturedDoc));
        if(message.preferredMarkdown!==undefined){const checked=checkScratchMarkdownEdit(capturedJournal.header.markdown,markdown,executingCodec,capturedDoc);if(!checked.allowed)throw new Error(checked.reason);}
        if (scratchUtf8Bytes(markdown) > SCRATCH_NOTE_BYTES) {
          if (current()) send(requestId,'compiled',{result:{allowed:false,checkpoint,reason:'Compiled note exceeds the rich editor note limit; journal and local text retained.'}});
          else send(requestId,'superseded'); return;
        }
        const expectedIntent = await intent(capturedDoc, executingCodec.schema);
        if (!digest(expectedIntent)) throw new Error('Invalid configured document intent');
        if (!current()) { send(requestId,'superseded'); return; }
        const result: ScratchCompiledCandidate = {allowed:true,checkpoint,markdown,expectedIntent};
        if (!scratchCompileMessageFits({channel:SCRATCH_COMPILE_CHANNEL,workerEpoch,requestId,type:'compiled',result})) send(requestId,'compiled',{result:{allowed:false,checkpoint,reason:'Compiled note exceeds the rich editor transport limit; journal retained.'}});
        else send(requestId,'compiled',{result});
      } finally { active = false; }
    } catch (error) {
      send(requestId,'failure',{reason:(error instanceof Error ? error.message : 'Configured compilation failed; journal retained.').slice(0,1024)});
    }
  };
}
