/** Browser-only adapter: the live editor's configured schema, not a lookalike. */
import { serializerCtx, editorViewCtx, type Editor } from '@milkdown/kit/core';
import type { Ctx } from '@milkdown/kit/ctx';
import type { Node as ProseNode, Schema } from '@milkdown/kit/prose/model';
import type { ScratchMarkdownCodec } from './scratch-markdown.js';
import { preserveScratchEol } from './scratch-markdown.js';
import { $prose } from '@milkdown/kit/utils';
import { Plugin, PluginKey, type Transaction } from '@milkdown/kit/prose/state';
import {ReplaceStep,ReplaceAroundStep} from '@milkdown/kit/prose/transform';
import { Decoration, DecorationSet, type EditorView } from '@milkdown/kit/prose/view';
import { scratchHeadingIdsOnly } from './scratch-presentation-transaction.js';
import { trailing } from '@milkdown/kit/plugin/trailing';
import { scratchConfiguredCodec, scratchIntentDigest } from './scratch-markdown-codec.js';
import type { ScratchSnapshot, ScratchRendererState } from './scratch-editor-state.js';
import type { ScratchCompileClient } from './scratch-compile-client.js';
import { parseScratchJournalFrame, type ScratchJournalFrame } from './scratch-pending-journal.js';
import { ScratchIdleValidation } from './scratch-idle-validation.js';
import { scratchEditId,SCRATCH_NOTE_BYTES,scratchUtf8Bytes } from './scratch-editor-protocol.js';
import type { ScratchValidator, ScratchValidationTicket } from './scratch-validation-client.js';

export const SCRATCH_HOST_TRANSACTION = 'insrcScratchHostSnapshot';
function hostTransaction(transaction: Transaction, canonical: ((transaction: Transaction) => boolean) | undefined): boolean {
  // Appended metadata is caller-writable. Only the exact canonical operation
  // is exempt; independently appended source edits must still be captured.
  return !!canonical?.(transaction);
}
export interface ScratchObservedDraft {
  readonly kind: 'proposal' | 'refused'; readonly draft: string; readonly draftSeq: number;
  readonly baseVersion: number; readonly baseDigest: string; readonly reason?: string | undefined; readonly ticket?: ScratchValidationTicket | undefined;
}
interface Candidate { readonly draft?: string|undefined; readonly draftSeq: number; readonly document: ProseNode; readonly schema: Schema }
export interface ScratchObservationOptions {
  readonly source: () => ScratchSnapshot;
  readonly creation?: { take(transaction: Transaction): string | undefined } | undefined;
  readonly canonical?: ((transaction: Transaction) => boolean) | undefined;
  readonly prepare: (sequence: number, base: ScratchSnapshot) => void;
  readonly paneSessionId?: string | undefined;
  readonly stage: (draft: string) => number;
  readonly canStage: (draft: string) => boolean;
  readonly rejected: (message: string) => void;
  readonly eligible: (sequence: number, base: ScratchSnapshot) => boolean;
  readonly validator: ScratchValidator;
  readonly pending?: {
    readonly state:ScratchRendererState;
    readonly compiler:ScratchCompileClient;
    ready():boolean;
    frame(frame:ScratchJournalFrame):void;
    mirror(frame:ScratchJournalFrame):Promise<void>;
    staged():void;
    idle(document:ProseNode):void;
  }|undefined;
  readonly failed: (message: string) => void;
  readonly timing?: ((phase: 'capture' | 'intent' | 'validation', milliseconds: number) => void) | undefined;
}
export function scratchMilkdownCodec(ctx: Ctx): ScratchMarkdownCodec<ProseNode> { return scratchConfiguredCodec(ctx); }

/** Install before create(), activate after opening admission. Input dispatch
 * captures one immutable document and serializes once for recovery. Parsing,
 * roundtrip and inventories run only after a real typing gap, in the worker. */
export async function observeScratchMarkdown(editor: Editor, options: ScratchObservationOptions, onDraft: (draft: ScratchObservedDraft) => void): Promise<{ activate(): void; deactivate(): void; refresh(): void; expedite(sequence: number): boolean; reject(message: string): void }> {
  let active = false;
  let textBytes=0;
  const bytesIn=(document:ProseNode,from:number,to:number):number=>{
    if(from===to)return 0;
    let bytes=0;document.nodesBetween(from,to,(node,position)=>{if(node.isText)bytes+=scratchUtf8Bytes(node.text!.slice(Math.max(0,from-position),Math.min(node.nodeSize,to-position)));});return bytes;
  };
  let rejectEdit: ((message: string) => void) | undefined;
  const scheduler = new ScratchIdleValidation<Candidate, Awaited<ReturnType<ScratchValidator['run']>>>({
    source: options.source,
    delayMs:options.pending?2000:300,
    eligible: (candidate, base) => active && (!options.pending||options.pending.state.pendingDoc===candidate.document&&options.pending.state.durableThroughSeq>=candidate.draftSeq&&options.pending.compiler.throughSeq>=candidate.draftSeq) && options.eligible(candidate.draftSeq, base),
    validate: async (candidate, base, current) => {
      let draft=candidate.draft,expectedIntent:string;
      if(options.pending){
        const pending=options.pending,checkpoint=pending.state.pendingCheckpoint;
        if(!checkpoint||!current()||pending.state.pendingDoc!==candidate.document)throw new Error('Compilation capture changed');
        pending.idle(candidate.document);
        const compiled=await pending.compiler.compile(checkpoint,candidate.draft);
        if(!current()||pending.state.pendingDoc!==candidate.document)throw new Error('Compilation superseded');
        if(!compiled.allowed)throw new Error(compiled.reason);
        draft=compiled.markdown;expectedIntent=compiled.expectedIntent;
        if(!pending.state.checkpoint(checkpoint,candidate.document,draft)||!pending.state.validating(candidate.draftSeq,base.version,base.digest))throw new Error('Compiled checkpoint cannot be admitted');
      }else{
        const start=performance.now();expectedIntent=await scratchIntentDigest(candidate.document,candidate.schema);options.timing?.('intent',performance.now()-start);
      }
      if(draft===undefined||!current())throw new Error('Validation superseded by newer typing.');
      options.prepare(candidate.draftSeq, base);
      let start = performance.now();
      const result = await options.validator.run({ source: base.markdown, draft,
        baseKey: `${base.version}:${base.digest}`, expectedIntent, ...(options.paneSessionId ? { identity: { paneSessionId: options.paneSessionId, draftSeq: candidate.draftSeq, editId: scratchEditId(candidate.draftSeq), baseVersion: base.version, baseDigest: base.digest } } : {}) });
      options.timing?.('validation', performance.now() - start);
      return result;
    },
    complete: (candidate, base, result) => onDraft({ kind: result.allowed ? 'proposal' : 'refused', draft: options.pending?.state.compiledMarkdown??candidate.draft!,
      draftSeq: candidate.draftSeq, baseVersion: base.version, baseDigest: base.digest, reason: result.reason, ticket: result.ticket }),
    failed: (_candidate, error) => options.failed(error instanceof Error ? error.message : 'Background validation failed; draft retained.'),
    dispose: () => options.validator.dispose(),
  });
  await editor.remove(trailing); // presentation-only initialization is not an edit
  editor.use($prose(ctx => {
    const captured = new WeakMap<ProseNode, string>();
    const prepared = new WeakMap<Transaction,{frame:ScratchJournalFrame;draft?:string|undefined;textBytes:number}>();
    const rejectionKey = new PluginKey<DecorationSet>('scratchCaptureRejection');
    let view: EditorView | undefined, rejection = 0;
    const reject = (message: string): void => {
      queueMicrotask(() => {
        if (!active || !view) return;
        // A CodeMirror node view has already changed its internal document
        // when it forwards a transaction. Refresh its outer decoration after
        // that update finishes so it resynchronizes to the retained PM node.
        view.dispatch(view.state.tr.setMeta(rejectionKey, true));
        options.rejected(message);
      });
    };
    rejectEdit = reject;
    return new Plugin<DecorationSet>({
      key: rejectionKey,
      state: {
        init: () => DecorationSet.empty,
        apply: (transaction, previous) => {
          if(options.pending&&transaction.docChanged&&hostTransaction(transaction,options.canonical))textBytes=bytesIn(transaction.doc,0,transaction.doc.content.size);
          if(active&&options.pending&&transaction.docChanged&&!hostTransaction(transaction,options.canonical)){
            const pending=options.pending;
            if(scratchHeadingIdsOnly(transaction)){
              pending.state.retargetPendingDoc(transaction.before,transaction.doc);
              scheduler.retarget(candidate=>candidate.document===transaction.before,candidate=>({...candidate,document:transaction.doc}));
            }else{
              const capture=prepared.get(transaction);
              if(!capture){queueMicrotask(()=>options.failed('Accepted edit has no bounded journal capture; local text retained.'));}
              else{
                const draftSeq=pending.state.reserve(capture.frame,transaction.doc);
                textBytes=capture.textBytes;
                pending.staged();pending.frame(capture.frame);
                void pending.mirror(capture.frame).then(()=>scheduler.refresh(),error=>{if(active)options.failed(error instanceof Error?error.message:'Step mirror failed; local text retained.');});
                scheduler.stage({draft:capture.draft,draftSeq,document:transaction.doc,schema:transaction.doc.type.schema});
              }
            }
          }
          if (transaction.getMeta(rejectionKey)) {
            const decorations: Decoration[] = [], generation = String(++rejection);
            transaction.doc.descendants((node, position) => {
              if (node.isBlock && node.type.spec.code) decorations.push(Decoration.node(position, position + node.nodeSize, { 'data-scratch-capture-rejected': generation }));
            });
            return DecorationSet.create(transaction.doc, decorations);
          }
          return transaction.docChanged ? DecorationSet.empty : previous;
        },
      },
      props: { decorations: state => rejectionKey.getState(state) },
      view: current => {
        view = current;
        // Capture before a CodeMirror node view's stopEvent can consume IME
        // events; both prose and nested editors share the same idle owner.
        const start=()=>{if(active)scheduler.compositionStart();},end=()=>{if(active)scheduler.compositionEnd();};
        current.dom.addEventListener('compositionstart',start,true);current.dom.addEventListener('compositionend',end,true);
        return { destroy: () => { current.dom.removeEventListener('compositionstart',start,true);current.dom.removeEventListener('compositionend',end,true);view = undefined; } };
      },
      filterTransaction: transaction => {
        if (!active || !transaction.docChanged || hostTransaction(transaction, options.canonical)) return true;
        if (scratchHeadingIdsOnly(transaction)) {
          const draft = captured.get(transaction.before);
          if (draft !== undefined) captured.set(transaction.doc, draft);
          return true;
        }
        const start = performance.now();
        try {
          if(options.pending){
            if(!options.pending.ready())throw new Error('Pending capture is not ready');
            // One inserted literal larger than the entire note allowance can
            // never be represented faithfully. Bound that changed fragment
            // before PM/CodeMirror tries to lay it out; do not walk the Doc.
            for(const step of transaction.steps)if(step instanceof ReplaceStep||step instanceof ReplaceAroundStep){
              let oversized=false;step.slice.content.descendants(node=>{if(node.isText&&scratchUtf8Bytes(node.text!)>SCRATCH_NOTE_BYTES)oversized=true;return !oversized;});
              if(oversized)throw new Error('Inserted literal exceeds the note bound');
            }
            let nextBytes=textBytes;
            for(const [index,step] of transaction.steps.entries())step.getMap().forEach((from,to,nextFrom,nextTo)=>{
              nextBytes-=bytesIn(transaction.docs[index]!,from,to);nextBytes+=bytesIn(transaction.docs[index+1]??transaction.doc,nextFrom,nextTo);
            });
            if(nextBytes>SCRATCH_NOTE_BYTES)throw new Error('Inserted text cannot fit the note allowance');
            const state=options.pending.state,header=state.journalHeader;
            if(!header)throw new Error('Journal epoch is unavailable');
            const {type:_type,markdown:_markdown,startSeq:_startSeq,...identity}=header;
            const frame=parseScratchJournalFrame({...identity,type:'journal-frame',fromSeq:state.draftSeq,toSeq:state.draftSeq+1,editId:scratchEditId(state.draftSeq+1),steps:transaction.steps.map(step=>step.toJSON())});
            if(!frame)throw new Error('Changed steps exceed their bound');
            state.checkFrame(frame);prepared.set(transaction,{frame,draft:options.creation?.take(transaction),textBytes:nextBytes});return true;
          }
          const draft = options.creation?.take(transaction) ?? preserveScratchEol(options.source().markdown, ctx.get(serializerCtx)(transaction.doc));
          if (!options.canStage(draft)) {
            reject('Edit exceeds the note or transport limits and was not inserted. The previous text is retained.');
            return false;
          }
          captured.set(transaction.doc, draft); return true;
        } catch {
          reject('Edit could not be captured and was not inserted. The previous text is retained.');
          return false;
        } finally { options.timing?.('capture', performance.now() - start); }
      },
      appendTransaction: (transactions, _old, next) => {
        if(options.pending)return null;
        if (!active || !transactions.some(tr => tr.docChanged && !hostTransaction(tr, options.canonical) && !scratchHeadingIdsOnly(tr))) return null;
        const start = performance.now();
        try {
          const draft = captured.get(next.doc) ?? preserveScratchEol(options.source().markdown, ctx.get(serializerCtx)(next.doc));
          const draftSeq = options.stage(draft);
          scheduler.stage({ draft, draftSeq, document: next.doc, schema: next.schema });
        } catch { queueMicrotask(() => { if (active) options.failed('Draft capture failed. Local editor text is retained; keep this pane open.'); }); }
        finally { options.timing?.('capture', performance.now() - start); }
        return null;
      },
    });
  }));
  return { activate: () => { if(options.pending)textBytes=editor.action(ctx=>{const doc=ctx.get(editorViewCtx).state.doc;return bytesIn(doc,0,doc.content.size);});active = true; }, deactivate: () => { active = false; scheduler.dispose(); }, refresh: () => scheduler.refresh(), expedite: sequence => scheduler.expedite(candidate => candidate.draftSeq === sequence), reject: message => rejectEdit?.(message) };
}
