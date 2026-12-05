/** Structural protection only. Every accepted local edit still passes the
 * configured source observer and independent native proof. */
import type { Node as ProseNode } from '@milkdown/kit/prose/model';
import { Plugin } from '@milkdown/kit/prose/state';
import type { EditorState, Transaction } from '@milkdown/kit/prose/state';
import { ReplaceStep, AddMarkStep, RemoveMarkStep, AttrStep } from '@milkdown/kit/prose/transform';
import { scratchHeadingIdsOnly } from './scratch-presentation-transaction.js';
import type { ScratchDatedProjectionState } from './scratch-dated-projection.js';
import { parseScratchDatedStamp, validScratchDatedDay, type ScratchDatedShape } from './scratch-dated-model.js';
interface Range { readonly from: number; readonly to: number }
const overlap = (from: number, to: number, range: Range) => from === to ? from > range.from && from < range.to : from < range.to && to > range.from;
const label = (node: ProseNode): boolean => {
  if (node.type.name !== 'heading' || node.childCount !== 1 || !node.firstChild!.isText || node.firstChild!.marks.length) return false;
  const text = node.firstChild!.text!;
  return node.attrs['level'] === 2 && (text === 'Undated' || validScratchDatedDay(text)) || node.attrs['level'] === 3 && !!parseScratchDatedStamp(text);
};
function visibleEnd(document: ProseNode, position: number, boundary: number): boolean {
  const end = document.resolve(position);
  if (!end.depth || !end.parent.isTextblock || position !== end.end() || end.after(1) !== boundary) return false;
  for (let depth = 1; depth < end.depth; depth++) if (end.indexAfter(depth) !== end.node(depth).childCount) return false;
  return true;
}
export class ScratchDatedGuard {
  private current: { document: ProseNode; kind: ScratchDatedShape['kind']; undated: number } | undefined;
  private ready: ScratchDatedShape | undefined;
  private prepared = new WeakMap<Transaction, { before: ProseNode; document: ProseNode; steps: number }>();
  constructor(private readonly deps: {
    canonical(transaction: Transaction): boolean;
    creation?: { matches(transaction: Transaction): boolean } | undefined;
    busy?: (() => boolean) | undefined;
    displaySelection?: (() => boolean) | undefined;
    hidden(): readonly Range[];
    rejected(message: string): void;
  }) {}
  projection(value: ScratchDatedProjectionState): void {
    this.ready = value.shape;
    if (value.shape) this.current = { document: value.shape.document, kind: value.shape.kind,
      undated: value.shape.kind === 'dated' ? value.shape.undated?.from ?? Infinity : Infinity };
    else if (!value.document) this.current = undefined;
  }
  readonly plugin = new Plugin({
    filterTransaction: tr => this.accept(tr),
    state: {
      init: () => null,
      apply: tr => {
        if (!tr.docChanged) return null;
        if (this.deps.canonical(tr)) { this.current = undefined; this.ready = undefined; }
        else if (this.current?.document === tr.before) this.current = { ...this.current, document: tr.doc, undated: tr.mapping.map(this.current.undated) };
        return null;
      },
    },
    // Public dispatch interception finishes complete-entry deletion before any
    // filter/observer sees it. The exact operation is one-shot and pane-local.
    view: view => {
      const previous = view.props.dispatchTransaction;
      const dispatch = (original: Transaction) => {
        const tr = this.prepareDeletion(original, view.state);
        try { if (previous) previous.call(view, tr); else view.updateState(view.state.apply(tr)); }
        finally { this.prepared.delete(tr); }
      };
      view.setProps({ dispatchTransaction: dispatch });
      return { destroy: () => { this.current = undefined; this.ready = undefined; this.prepared = new WeakMap();  } };
    },
  });
  private refuse(): false { this.deps.rejected('Expand the day or use the text editor to change dated section boundaries.'); return false; }
  /** Query the same exact whole-block normalization used by dispatch. This
   * does not grant a later transaction any authority. */
  canDeleteSelection(state: EditorState): boolean {
    if (state.selection.empty) return false;
    const candidate = this.prepareDeletion(state.tr.deleteSelection(), state);
    const complete = this.prepared.has(candidate);
    this.prepared.delete(candidate);
    return complete;
  }
  private hiddenEdit(tr: Transaction): boolean {
    let hidden = this.deps.hidden();
    for (const step of tr.steps) {
      const map = step.getMap();
      let hit = false; map.forEach((from, to) => { if (hidden.some(range => overlap(from, to, range))) hit = true; });
      if (step instanceof AddMarkStep || step instanceof RemoveMarkStep) hit ||= hidden.some(range => overlap(step.from, step.to, range));
      if (step instanceof AttrStep) hit ||= hidden.some(range => step.pos >= range.from && step.pos < range.to);
      if (hit) return true;
      hidden = hidden.map(range => ({ from: map.map(range.from), to: map.map(range.to) }));
    }
    return false;
  }
  private prepareDeletion(original: Transaction, state: EditorState): Transaction {
    let tr = original;
    if (this.deps.canonical(tr) || !tr.docChanged || this.hiddenEdit(tr)) return tr;
    const shape = this.ready, step = tr.steps[0];
    if (shape?.kind !== 'dated' || shape.document !== tr.before || tr.steps.length !== 1 || !(step instanceof ReplaceStep) || step.slice.size) return tr;
    if (step.from === 1 && tr.before.firstChild?.isTextblock && visibleEnd(tr.before, step.to, tr.before.content.size)) {
      tr = state.tr.delete(0, tr.before.content.size);
      this.prepared.set(tr, { before: tr.before, document: tr.doc, steps: tr.steps.length }); return tr;
    }
    // Whole-entry deletion is relatively rare, and scans no document text.
    // Stop at the matching day; ordinary typing never enters this loop.
    for (const day of shape.days) {
      if (step.from < day.from || step.from >= day.to) continue;
      const entry = day.entries.find(entry => {
        if (entry.from === step.from && entry.to === step.to) return true;
        if (entry.from + 1 !== step.from) return false;
        if (step.to === entry.to || entry.to < tr.before.content.size && step.to === entry.to + 1) return true;
        // DOM selection endpoints bias toward the final text block, excluding
        // its closing tokens. Prove that nothing after that endpoint in this
        // entry has been left unselected, including nested list/table siblings.
        return visibleEnd(tr.before, step.to, entry.to);
      });
      if (!entry) return tr;
      // A DOM selection from before a heading resolves to its text start in
      // PM. Normalize only exact full-entry visible bounds, never a partial
      // label selection; keep the adjacent entry's complete heading node.
      if (step.from !== entry.from) tr = state.tr.delete(entry.from, entry.to);
      if (day.entries.length === 1) tr.delete(tr.mapping.map(day.from), tr.mapping.map(day.headerTo));
      this.prepared.set(tr, { before: tr.before, document: tr.doc, steps: tr.steps.length }); return tr;
    }
    return tr;
  }
  private accept(tr: Transaction): boolean {
    if (!tr.docChanged || this.deps.canonical(tr) || scratchHeadingIdsOnly(tr)) return true;
    if (this.deps.creation?.matches(tr)) return true;
    if (this.deps.busy?.() || this.hiddenEdit(tr)) return this.refuse();
    const grant = this.prepared.get(tr);
    if (grant?.before === tr.before && grant.document === tr.doc && grant.steps === tr.steps.length) return true;
    if (this.deps.displaySelection?.()) return this.refuse();
    const current = this.current;
    if (current?.document === tr.before && current.kind !== 'dated') return true;
    const only = tr.steps[0];
    if (tr.steps.length === 1 && only instanceof ReplaceStep && only.from === 0 && only.to === tr.before.content.size &&
        tr.doc.childCount === 1 && tr.doc.firstChild?.type.name === 'paragraph' && tr.doc.firstChild.childCount === 0) return true;
    let undated = current?.document === tr.before ? current.undated : Infinity;
    for (let i = 0; i < tr.steps.length; i++) {
      const step = tr.steps[i]!, old = tr.docs[i]!, next = tr.docs[i + 1] ?? tr.doc;
      const ranges: { from: number; to: number; nextFrom: number; nextTo: number }[] = [];
      step.getMap().forEach((from, to, nextFrom, nextTo) => ranges.push({ from, to, nextFrom, nextTo }));
      if (step instanceof AttrStep) ranges.push({ from: step.pos, to: step.pos + 1, nextFrom: step.pos, nextTo: step.pos + 1 });
      if (step instanceof AddMarkStep || step instanceof RemoveMarkStep) ranges.push({ from: step.from, to: step.to, nextFrom: step.from, nextTo: step.to });
      if (!ranges.length) return this.refuse();
      let blocked = false;
      for (const range of ranges) {
        const inspect = (doc: ProseNode, from: number, to: number, boundary: number) => {
          // Include adjacent boundary nodes so Backspace/Enter cannot merge a
          // body with a label. Only root labels before final Undated are guarded.
          doc.nodesBetween(Math.max(0, from - 1), Math.min(doc.content.size, to + 1), (node, at, parent) => {
            if (parent !== doc) return false;
            if (at <= boundary && label(node) && overlap(from, to, { from: at, to: at + node.nodeSize })) blocked = true;
            return false;
          });
        };
        inspect(old, range.from, range.to, undated);
        inspect(next, range.nextFrom, range.nextTo, step.getMap().map(undated));
      }
      if (blocked) return this.refuse();
      undated = step.getMap().map(undated);
    }
    return true;
  }
}
