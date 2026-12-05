/** Pane-local derived state. No source, history, native proof or saved index writes. */
import type { Node as ProseNode } from '@milkdown/kit/prose/model';
import { Plugin } from '@milkdown/kit/prose/state';
import type { Transaction } from '@milkdown/kit/prose/state';
import { ReplaceStep } from '@milkdown/kit/prose/transform';
import { ScratchDatedMap, mappedScratchDatedShape, type ScratchDatedMappedChange, type ScratchDatedMapSnapshot } from './scratch-dated-map.js';
import { scanScratchDated, type ScratchDatedShape, type ScratchDatedDay } from './scratch-dated-model.js';

export interface ScratchDatedProjectionState {
  readonly generation: number;
  readonly document: ProseNode | undefined;
  readonly shape: ScratchDatedShape | undefined;
  readonly error?: string | undefined;
  readonly mapping?: ScratchDatedMapSnapshot | undefined;
  readonly mapped?: ScratchDatedMappedChange | undefined;
}
/** Reuse only a single same-paragraph replacement in an already classified
 * entry body. Anything structural, ambiguous or superseded uses the full scan. */
function* mappedBody(base: ScratchDatedShape, tr: Transaction): Generator<void, ScratchDatedShape | undefined, void> {
  if (base.kind !== 'dated' || tr.before !== base.document || tr.steps.length !== 1) return;
  const step = tr.steps[0];
  if (!(step instanceof ReplaceStep) || step.slice.openStart || step.slice.openEnd) return;
  for (let i = 0; i < step.slice.content.childCount; i++) { if (!step.slice.content.child(i).isInline) return; yield; }
  if (tr.before.childCount !== tr.doc.childCount) return;
  // Fragment.findIndex/resolve can walk every preceding root child. Walk one
  // child per yield instead; inline replacements cannot change root structure.
  let at = 0, paragraph = false;
  for (let i = 0; i < tr.before.childCount; i++) {
    const node = tr.before.child(i), to = at + node.nodeSize;
    if (step.from >= at + 1 && step.to <= to - 1) {
      const next = tr.doc.child(i);
      paragraph = node.type.name === 'paragraph' && next.type.name === 'paragraph' &&
        next.nodeSize === node.nodeSize + step.slice.size - (step.to - step.from);
      break;
    }
    at = to; yield;
  }
  if (!paragraph) return;
  let body = false;
  for (const day of base.days) for (const entry of day.entries) {
    if (step.from > entry.headerTo && step.to < entry.to) body = true;
    yield;
  }
  if (!body) return;
  const map = (position: number) => tr.mapping.map(position);
  const days: ScratchDatedDay[] = [];
  for (const day of base.days) {
    const entries = [];
    for (const entry of day.entries) {
      entries.push({ ...entry, from: map(entry.from), headerTo: map(entry.headerTo), to: map(entry.to) }); yield;
    }
    days.push({ ...day, from: map(day.from), headerTo: map(day.headerTo), to: map(day.to), entries }); yield;
  }
  return { kind: 'dated', document: tr.doc, titleTo: map(base.titleTo), days,
    ...(base.undated ? { undated: { ...base.undated, from: map(base.undated.from), headerTo: map(base.undated.headerTo), to: map(base.undated.to) } } : {}) };
}

export class ScratchDatedProjection {
  private version = 0;
  private stopped = false;
  private bodyMap: ScratchDatedMap | undefined;
  private timer: ReturnType<typeof setTimeout> | undefined;
  private cancelWork: (() => void) | undefined;
  private value: ScratchDatedProjectionState = { generation: 0, document: undefined, shape: undefined };
  readonly plugin = new Plugin({
    state: {
      init: (_, state) => { this.update(state.doc); return null; },
      apply: tr => { if (tr.docChanged) this.update(tr.doc, tr); return null; },
    },
    view: () => ({ destroy: () => this.clear() }),
  });
  constructor(private readonly changed: (state: ScratchDatedProjectionState) => void = () => {},
    private readonly timing: { now?: (() => number) | undefined; delayMs?: number | undefined; mappedBody?: (()=>boolean)|undefined; deferRebuild?:((transaction:Transaction)=>boolean)|undefined; slice?: ((milliseconds: number) => void) | undefined } = {}) {}
  get state(): ScratchDatedProjectionState { return this.value; }
  get mappingReady():boolean{return this.bodyMap!==undefined;}
  /** The single typing-idle owner calls this; mapping starts no second timer. */
  async compact():Promise<void>{
    const document=this.value.document;if(this.stopped||!document)return;
    this.cancel();const generation=++this.version;
    this.value={...this.value,generation};
    await this.run(document,generation).catch(()=>{
      if(!this.stopped&&this.version===generation){this.value={generation,document,shape:undefined,error:'Day sections could not be prepared. All content remains visible.'};this.changed(this.value);}
    });
  }
  /** Listeners must not dispatch from this synchronous invalidation. Consumers
   * of view decorations additionally check exact state.doc ownership. */
  update(document: ProseNode, transaction?: Transaction): void {
    if (this.stopped || this.value.document === document) return;
    const base = this.value.shape;
    if(this.timing.mappedBody?.()&&transaction&&this.bodyMap){
      const mapped=this.bodyMap.append(transaction);
      if(mapped){
        this.cancel();const generation=++this.version;
        this.value={generation,document,shape:mappedScratchDatedShape(mapped.snapshot),mapping:mapped.snapshot,mapped};this.changed(this.value);return;
      }
    }
    this.bodyMap=undefined;
    this.cancel();
    const generation = ++this.version;
    this.value = { generation, document, shape: undefined }; this.changed(this.value);
    if(transaction&&this.timing.deferRebuild?.(transaction))return;
    this.timer = setTimeout(() => {
      this.timer = undefined;
      void this.run(document, generation, base, transaction).catch(() => {
        // Publish failure for this exact current generation. Never leave an
        // unexplained pending state or report an obsolete scan's failure.
        if (!this.stopped && this.version === generation && this.value.document === document) {
          this.value = { generation, document, shape: undefined, error: 'Day sections could not be prepared. Edit the note or reopen this pane to retry. All content remains visible.' };
          this.changed(this.value);
        }
      });
    }, this.timing.delayMs ?? 100);
  }
  clear(): void {
    this.cancel(); this.bodyMap=undefined; this.value = { generation: ++this.version, document: undefined, shape: undefined }; this.changed(this.value);
  }
  dispose(): void { this.stopped = true; this.clear(); }
  private cancel(): void { clearTimeout(this.timer); this.timer = undefined; this.cancelWork?.(); this.cancelWork = undefined; }
  private async run(document: ProseNode, generation: number, base?: ScratchDatedShape, transaction?: Transaction): Promise<void> {
    const current = () => !this.stopped && this.version === generation && this.value.document === document;
    const now = this.timing.now ?? (() => performance.now());
    let channel: MessageChannel | undefined, resume: (() => void) | undefined;
    const close = () => { channel?.port1.close(); channel?.port2.close(); const done = resume; resume = undefined; done?.(); };
    this.cancelWork = close;
    const pause = () => new Promise<void>(resolve => {
      channel ??= new MessageChannel();
      channel.port1.onmessage = () => { const done = resume; resume = undefined; done?.(); };
      resume = resolve; channel.port2.postMessage(null);
    });
    let began = now();
    const consume = async <T>(scan: Generator<void, T, void>): Promise<T | undefined> => {
      while (current()) {
        const next = scan.next(); if (next.done) return next.value;
        // Half of the 4ms slice is reserved for the final bounded operation.
        if (now() - began >= 2) { this.timing.slice?.(now() - began); await pause(); began = now(); }
      }
      scan.return(undefined as T); return undefined;
    };
    try {
      let shape = base && transaction?.doc === document ? await consume(mappedBody(base, transaction)) : undefined;
      if (!shape && current()) shape = await consume(scanScratchDated(document));
      let mapping:ScratchDatedMap|undefined;
      if(shape&&shape.kind!=='invalid'&&current()&&this.timing.mappedBody?.())mapping=await consume(ScratchDatedMap.scan(shape));
      if (shape && current()) { this.bodyMap=mapping;this.value = { generation, document, shape,...(mapping?{mapping:mapping.snapshot()}:{} ) }; this.changed(this.value); }
    } finally { this.timing.slice?.(now() - began); close(); if (this.cancelWork === close) this.cancelWork = undefined; }
  }
}
