import { StateEffect, StateField } from '@codemirror/state';
import { Decoration, EditorView, ViewPlugin, type DecorationSet } from '@codemirror/view';
import { foldedRanges, unfoldEffect } from '@codemirror/language';
import type { EditorView as ProseView } from '@milkdown/kit/prose/view';
import type { ScratchFindPresentation } from './scratch-find-client.js';
import { SCRATCH_FIND, type ScratchFindRange, type ScratchFindTargetRange } from './scratch-find.js';

export interface ScratchFindMark extends ScratchFindTargetRange { readonly current: boolean }
/** Public CM extension installed before lazy code views are created. No vendor
 * nodeview fields, document changes, selections or focus operations. */
export class ScratchFindCode {
  private readonly effect = StateEffect.define<readonly ScratchFindMark[]>();
  private readonly field = StateField.define<DecorationSet>({
    create: () => Decoration.none,
    update: (previous, tr) => {
      if (tr.docChanged) return previous.map(tr.changes);
      for (const effect of tr.effects) if (effect.is(this.effect)) return Decoration.set(effect.value.map(mark =>
        Decoration.mark({ class: mark.current ? 'scratch-find-match scratch-find-current' : 'scratch-find-match' }).range(mark.from, mark.to)), true);
      return previous;
    },
    provide: field => EditorView.decorations.from(field),
  });
  private readonly views = new Set<EditorView>();
  private readonly highlighted = new Set<EditorView>();
  readonly extensions = [this.field, ViewPlugin.define(view => {
    if (this.disposed) return {};
    this.views.add(view);
    this.refresh();
    return { update: update => { if (update.docChanged) this.refresh(); },
      destroy: () => { this.views.delete(view); this.highlighted.delete(view); } };
  })];
  private presentation: ScratchFindPresentation | undefined;
  private marks: readonly ScratchFindMark[] = [];
  private disposed = false;
  private revealAbort: AbortController | undefined;
  private refreshTimer: ReturnType<typeof setTimeout> | undefined;
  constructor(private readonly deps: {
    view(): ProseView | undefined;
    scrollBounds?(): { top: number; bottom: number };
    scrollRect?(rect: { top: number; bottom: number }): void;
    current(p: ScratchFindPresentation): boolean;
    canReveal(p: ScratchFindPresentation): boolean;
    unavailable(): void;
    revealed(p: ScratchFindPresentation): void;
    painted?(p: ScratchFindPresentation): void;
  }) {}
  private valid(p: ScratchFindPresentation): boolean {
    return !this.disposed && this.presentation === p && this.deps.current(p) && this.deps.view()?.state.doc === p.projection.document;
  }
  private refresh(): void {
    if (this.disposed || this.refreshTimer !== undefined) return;
    // A rejected inner edit and its PM resynchronization both clear the CM
    // field while the outer Doc remains unchanged. Wait until the rejection
    // microtasks settle, then restore only a still-current, exact-text view.
    this.refreshTimer = setTimeout(() => {
      this.refreshTimer = undefined; const p = this.presentation;
      if (p && this.valid(p)) { try { this.paint(p); } catch { this.deps.unavailable(); } }
    }, 0);
  }
  private owner(position: number): HTMLElement {
    const view = this.deps.view(), node = view?.state.doc.nodeAt(position), dom = view?.nodeDOM(position);
    if (!view || !node?.type.spec.code || !(dom instanceof HTMLElement) || !view.dom.contains(dom)) throw new Error('Code owner is unavailable.');
    return dom;
  }
  private locate(position: number): EditorView | undefined {
    const owner = this.owner(position), element = owner.querySelector<HTMLElement>('.cm-editor');
    if (!element) return undefined;
    const cm = EditorView.findFromDOM(element), node = this.deps.view()!.state.doc.nodeAt(position)!;
    if (!cm || cm.dom !== element || !owner.contains(cm.dom) || !this.views.has(cm) || cm.state.field(this.field, false) === undefined ||
      cm.state.doc.toString() !== node.textContent) throw new Error('Code text or extension ownership changed.');
    return cm;
  }
  /** Translate an opaque PM code position using the owned public CM view. */
  positionAtCoords(position: number, left: number, top: number): number | undefined {
    const view = this.deps.view(); if (!view || this.disposed) return undefined;
    const resolved = view.state.doc.resolve(position);
    if (!resolved.parent.type.spec.code || resolved.depth === 0) return undefined;
    const owner = resolved.before(), cm = this.locate(owner); if (!cm) return undefined;
    const rect = cm.contentDOM.getBoundingClientRect();
    const offset = cm.posAtCoords({ x: Math.max(rect.left + 1, Math.min(rect.right - 1, left)),
      y: Math.max(rect.top + 1, Math.min(rect.bottom - 1, top)) }, false);
    return offset === null ? undefined : owner + 1 + offset;
  }
  /** Replace opaque code spans with actual rendered ranges, excluding folds.
   * Complete counts stay in the worker index; only paint windows are filtered. */
  visibleWindows(from: number, to: number): readonly ScratchFindRange[] {
    const view = this.deps.view(); if (!view || this.disposed || from >= to) return [];
    let windows: ScratchFindRange[] = [{ from, to }];
    for (const cm of this.views) {
      if (!view.dom.contains(cm.dom)) continue;
      const at = view.state.doc.resolve(view.posAtDOM(cm.dom, 0, -1));
      if (!at.parent.type.spec.code || at.depth === 0) continue;
      const owner = at.before(), base = owner + 1, end = base + cm.state.doc.length;
      if (end <= from || base >= to || this.locate(owner) !== cm) continue;
      windows = windows.flatMap(window => {
        if (window.to <= base || window.from >= end) return [window];
        const pieces: ScratchFindRange[] = [];
        if (window.from < base) pieces.push({ from: window.from, to: base });
        for (const range of cm.visibleRanges) {
          const start = Math.max(window.from, base + range.from), stop = Math.min(window.to, base + range.to);
          if (start < stop) pieces.push({ from: start, to: stop });
        }
        if (window.to > end) pieces.push({ from: end, to: window.to });
        return pieces;
      });
    }
    if (windows.length > SCRATCH_FIND.windowMatches) throw new Error('Find viewport exceeds its supported range count.');
    return windows;
  }
  /** Inner selections need not propagate to PM while the note is locked. */
  caret(origin: HTMLElement | undefined): number | undefined {
    const view = this.deps.view();
    if (this.disposed || !view || !origin || !view.dom.contains(origin)) return undefined;
    let position: number | undefined;
    view.state.doc.descendants((node, at) => {
      if (position !== undefined || !node.type.spec.code) return position === undefined;
      const owner = view.nodeDOM(at);
      if (!(owner instanceof HTMLElement) || !owner.contains(origin)) return false;
      const cm = this.locate(at);
      if (cm && cm.dom.contains(origin)) position = at + 1 + cm.state.selection.main.from;
      return false;
    });
    return position;
  }
  private paint(p: ScratchFindPresentation): void {
    if (!this.valid(p)) return;
    const positions = new Set(this.marks.map(mark => mark.nodePosition));
    for (const position of positions) {
      const cm = this.locate(position); if (!cm) continue;
      const marks = this.marks.filter(mark => mark.nodePosition === position);
      if (marks.some(mark => mark.from < 0 || mark.to <= mark.from || mark.to > cm.state.doc.length)) throw new Error('Invalid code range.');
      if (!this.valid(p)) return;
      cm.dispatch({ effects: this.effect.of(marks) }); this.highlighted.add(cm);
    }
    try { this.deps.painted?.(p); } catch { /* Optional observation has no editor authority. */ }
  }
  show(p: ScratchFindPresentation | undefined, marks: readonly ScratchFindMark[], deadline?: number): void {
    if (this.disposed) return;
    this.clear(); this.presentation = p; this.marks = marks.filter(mark => mark.kind === 'code');
    if (!p || !this.valid(p)) return;
    try {
      this.paint(p);
      const current = this.marks.filter(mark => mark.current);
      if (this.deps.canReveal(p) && current.length) {
        this.revealAbort = new AbortController(); void this.reveal(p, current, this.revealAbort.signal, deadline);
      }
    } catch { this.deps.unavailable(); }
  }
  /** Keep only already mounted, transaction-mapped decoration fields. No old
   * presentation may paint a new view or resume an asynchronous reveal. */
  searching(): void {
    this.stopReveal(); clearTimeout(this.refreshTimer); this.refreshTimer = undefined;
    this.presentation = undefined; this.marks = [];
  }
  stopReveal(): void { this.revealAbort?.abort(); this.revealAbort = undefined; }
  private async reveal(p: ScratchFindPresentation, marks: readonly ScratchFindMark[], signal: AbortSignal, deadline?: number): Promise<void> {
    const position = marks[0]!.nodePosition, from = Math.min(...marks.map(mark => mark.from)), to = Math.max(...marks.map(mark => mark.to));
    const until = deadline ?? performance.now() + SCRATCH_FIND.timeoutMs;
    const authorized = (): boolean => !signal.aborted && this.valid(p) && this.deps.canReveal(p);
    const current = (): boolean => authorized() && performance.now() < until;
    try {
      if (marks.some(mark => mark.nodePosition !== position)) throw new Error('Ambiguous current code owner.');
      if (!current()) return;
      const owner = this.owner(position), rect = owner.getBoundingClientRect();
      // A viewport-window reply may replace a pending reveal. Do not recenter
      // an already visible owner on every reply and fight CM's target scroll.
      const bounds = this.deps.scrollBounds?.() ?? { top: 0, bottom: innerHeight };
      if ((!this.locate(position) || rect.bottom < bounds.top || rect.top > bounds.bottom) && current()) owner.scrollIntoView({ block: 'center', behavior: 'instant' });
      let requested = false;
      while (current() && performance.now() < until) {
        const owner = this.owner(position), cm = this.locate(position);
        // A rendered preview can hide its source host even while locked. Use
        // the owning view's standard presentation toggle, never its internals.
        const hidden = owner.querySelector('.codemirror-host.hidden');
        if (hidden) {
          const toggle = owner.querySelector<HTMLButtonElement>('button.preview-toggle-button');
          if (!toggle) throw new Error('Code preview cannot reveal its source.');
          if (!current()) return;
          toggle.click();
        } else if (cm) {
          if (!requested) {
            const effects = [];
            foldedRanges(cm.state).between(0, cm.state.doc.length, (a, b) => { if (a < to && b > from) effects.push(unfoldEffect.of({ from: a, to: b })); });
            effects.push(EditorView.scrollIntoView(from, { y: 'center' }));
            if (!current()) return;
            cm.dispatch({ effects }); this.paint(p); requested = true;
          } else {
            const rect = cm.coordsAtPos(from);
            if (rect) {
              const bounds = this.deps.scrollBounds?.() ?? { top: 0, bottom: innerHeight };
              let top = bounds.top + 8;
              const pane = this.deps.view()!.dom.closest('.scratch-pane');
              for (const control of pane?.querySelectorAll<HTMLElement>(':scope > nav, :scope > .scratch-find-bar') ?? []) {
                if (!control.hidden) top = Math.max(top, control.getBoundingClientRect().bottom + 8);
              }
              if (rect.top >= top && rect.bottom <= bounds.bottom - 8) { if (current()) this.deps.revealed(p); return; }
              if (!current()) return;
              if (this.deps.scrollRect) this.deps.scrollRect(rect);
              else window.scrollBy({ top: rect.top - (top + innerHeight) / 2, behavior: 'instant' });
            }
          }
        }
        // Unlike RAF this wait remains bounded if a pane becomes hidden.
        await new Promise<void>(resolve => {
          const done = (): void => { clearTimeout(timer); signal.removeEventListener('abort', done); resolve(); };
          const timer = setTimeout(done, 16); signal.addEventListener('abort', done, { once: true });
        });
        if (!authorized()) return;
      }
      if (authorized()) this.deps.unavailable();
    } catch { if (authorized()) this.deps.unavailable(); }
  }
  clear(): void {
    clearTimeout(this.refreshTimer); this.refreshTimer = undefined;
    this.revealAbort?.abort(); this.revealAbort = undefined;
    this.presentation = undefined; this.marks = [];
    for (const cm of this.highlighted) if (this.views.has(cm)) cm.dispatch({ effects: this.effect.of([]) });
    this.highlighted.clear();
  }
  dispose(): void { if (!this.disposed) { this.clear(); this.disposed = true; this.views.clear(); } }
}
