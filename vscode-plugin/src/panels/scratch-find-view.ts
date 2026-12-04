import { Plugin, PluginKey } from '@milkdown/kit/prose/state';
import { Decoration, DecorationSet, type EditorView } from '@milkdown/kit/prose/view';
import { SCRATCH_FIND, mapScratchFindRange, type ScratchFindTargetRange, type ScratchFindRange } from './scratch-find.js';
import type { ScratchFindPresentation, ScratchFindOwnerMapping } from './scratch-find-client.js';
import type { Mapping } from '@milkdown/kit/prose/transform';
import { ScratchFindCode } from './scratch-find-code.js';
import { currentScratchDateLabels, scratchDateLabelAt } from './scratch-date-labels.js';
import { scratchRenderedDateLabel } from './scratch-visible-selection.js';

interface FindViewDependencies {
  /** Pane container, outside the editable DOM; owns its overlay. */
  root: HTMLElement;
  scrollport?: HTMLElement | undefined;
  current(presentation: ScratchFindPresentation): boolean;
  canReveal(presentation: ScratchFindPresentation): boolean;
  beforeReveal?: ((p: ScratchFindPresentation, target: ScratchFindTargetRange, signal: AbortSignal, deadline: number) => Promise<boolean>) | undefined;
  hiddenRanges?: (() => readonly ScratchFindRange[]) | undefined;
  deferDocumentScan?: (()=>boolean) | undefined;
  unavailable(): void;
  viewportChanged(): void;
  documentChanged(mapPosition: (position: number) => number, mapOwner: ScratchFindOwnerMapping): void;
  revealed(presentation: ScratchFindPresentation): void;
  painted?(presentation: ScratchFindPresentation): void;
}
interface Mark extends ScratchFindTargetRange { current: boolean }
/** Presentation only. PM steps/selection/history and caption DOM are never
 * changed. The rectangle route is the baseline on every supported host,
 * including hosts without CSS Highlight; no global highlight registry. */
export class ScratchFindView {
  readonly key = new PluginKey<DecorationSet>('scratchFind');
  readonly plugin: Plugin<DecorationSet>;
  readonly code: ScratchFindCode;
  private view: EditorView | undefined;
  private presentation: ScratchFindPresentation | undefined;
  private marks: Mark[] = [];
  private searching = false;
  private beforeAbort: AbortController | undefined;
  private revealDeadline: { key: string; until: number } | undefined;
  private readonly overlay: HTMLDivElement;
  private frame: number | undefined;
  private resize: ResizeObserver | undefined;
  private disposed = false;
  private mappings: Mapping[] = [];
  private generation = 0;
  private decorationDocument: EditorView['state']['doc'] | undefined;
  private decorationSignature = '';
  private readonly layout = (): void => {
    if (this.frame !== undefined || this.disposed) return;
    this.frame = requestAnimationFrame(() => {
      this.frame = undefined;
      const p = this.presentation;
      try {
        if (!this.beforeAbort && (this.searching || p && this.valid(p))) this.paintCaptions(); else this.clearOverlay();
        // A pending window has already invalidated the previous result. Still
        // record newer viewport changes so only the latest window can paint.
        this.deps.viewportChanged();
      } catch { this.refuse(); }
    });
  };
  constructor(private readonly deps: FindViewDependencies) {
    this.code = new ScratchFindCode({ view: () => this.view, scrollBounds: () => this.scrollBounds(), scrollRect: rect => this.scrollRect(rect), current: p => this.valid(p), canReveal: p => deps.canReveal(p), unavailable: () => this.refuse(), revealed: p => deps.revealed(p), painted: p => deps.painted?.(p) });
    this.overlay = document.createElement('div');
    this.overlay.className = 'scratch-find-overlay'; this.overlay.setAttribute('aria-hidden', 'true');
    deps.root.append(this.overlay);
    this.plugin = new Plugin({ key: this.key,
      state: { init: () => DecorationSet.empty, apply: (tr, previous) => {
        if (tr.docChanged) { this.mappings.push(tr.mapping); return this.deps.deferDocumentScan?.()?DecorationSet.empty:previous.map(tr.mapping, tr.doc); }
        return (tr.getMeta(this.key) as DecorationSet | undefined) ?? previous;
      } },
      // Readonly contenteditable=false surfaces still need a native focus
      // target for whole-note shortcuts and Escape restoration.
      props: { attributes: { tabindex: '0' }, decorations: state => this.key.getState(state) ?? DecorationSet.empty },
      view: view => {
        if (this.disposed) return {};
        this.view = view;
        this.resize = new ResizeObserver(this.layout); this.resize.observe(view.dom);
        window.addEventListener('scroll', this.layout, true); window.addEventListener('resize', this.layout);
        return { update: (next, previous) => {
          if (this.disposed) { this.mappings = []; return; }
          if (next.state.doc !== previous.doc) {
            const mappings = this.mappings; this.mappings = [];
            // Mapping preserves only surviving painted ranges. These are a
            // passive snapshot, never a new result or navigation identity.
            for (const mapping of mappings) this.marks = this.marks.flatMap(mark => {
              if (mark.kind === 'text') {
                const from = mapping.map(mark.from, 1), to = mapping.map(mark.to, -1);
                return to > from ? [{ ...mark, from, to }] : [];
              }
              const owner = mapping.mapResult(mark.nodePosition, 1);
              return owner.deleted ? [] : [{ ...mark, nodePosition: owner.pos }];
            });
            if (this.presentation || this.searching) {if(this.deps.deferDocumentScan?.())this.show(undefined);else this.holdPainted();}
            this.decorationDocument = undefined;
            this.deps.documentChanged(position => mappings.reduce((at, mapping) => mapping.map(at, 1), position), position => {
              let deleted = false;
              for (const mapping of mappings) { const next = mapping.mapResult(position, 1); position = next.pos; deleted ||= next.deleted; }
              return { position, deleted };
            });
          }
        }, destroy: () => { this.view = undefined; this.dispose(); } };
      },
    });
  }
  private holdPainted(): void {
    this.beforeAbort?.abort(); this.beforeAbort = undefined;
    this.presentation = undefined; this.searching = true;
    // Date labels can change without a PM text mapping. Never retain their
    // rectangles across a source/display generation while a new scan is pending.
    this.marks = this.marks.filter(mark => mark.kind !== 'date-label');
    this.deps.root.classList.add('scratch-find-searching');
    this.code.searching(); this.paintCaptions();
  }
  stopReveal(): void { this.beforeAbort?.abort(); this.beforeAbort = undefined; this.revealDeadline = undefined; this.code.stopReveal(); }
  caret(origin: HTMLElement | undefined): number {
    return this.code.caret(origin) ?? this.view?.state.selection.from ?? 0;
  }
  private valid(p: ScratchFindPresentation): boolean {
    return !this.disposed && !!this.view && this.view.state.doc === p.projection.document && this.deps.current(p);
  }
  private clearOverlay(): void { this.overlay.replaceChildren(); }
  /** Public PM coordinate lookup bounds the worker window to visible note
   * positions; the separately returned current match stays navigable outside. */
  viewport(): { from: number; to: number; windows?: readonly ScratchFindRange[] | undefined } {
    const view = this.view; if (!view || this.disposed) return { from: 0, to: 0 };
    const rect = view.dom.getBoundingClientRect(), clip = this.scrollBounds();
    let top = Math.max(clip.top, rect.top + 1);
    for (const control of this.deps.root.querySelectorAll<HTMLElement>(':scope > nav, :scope > .scratch-find-bar')) {
      if (!control.hidden) top = Math.max(top, control.getBoundingClientRect().bottom + 1);
    }
    const bottom = Math.min(clip.bottom, rect.bottom - 1);
    if (bottom < top || rect.right <= 0 || rect.left >= innerWidth) return { from: 0, to: 0 };
    const left = Math.max(clip.left, rect.left + 1), right = Math.min(clip.right, rect.right - 1);
    if (right < left) return { from: 0, to: 0 };
    const pmFrom = view.posAtCoords({ left, top })?.pos ?? 0;
    const pmTo = view.posAtCoords({ left: right, top: bottom })?.pos ?? view.state.doc.content.size;
    const start = this.code.positionAtCoords(pmFrom, left, top) ?? pmFrom;
    const stop = this.code.positionAtCoords(pmTo, right, bottom) ?? pmTo;
    const from = Math.min(start, stop), to = Math.min(view.state.doc.content.size, Math.max(from + 1, stop));
    const windows = this.code.visibleWindows(from, to), hidden = this.deps.hiddenRanges?.() ?? [];
    if (!hidden.length) return { from, to, windows };
    const visible: ScratchFindRange[] = [];
    for (const window of windows) {
      let at = window.from, lo = 0, hi = hidden.length;
      while (lo < hi) { const mid = (lo + hi) >>> 1; if (hidden[mid]!.to <= at) lo = mid + 1; else hi = mid; }
      for (let i = lo; i < hidden.length && hidden[i]!.from < window.to; i++) {
        const range = hidden[i]!; if (range.from > at) visible.push({ from: at, to: Math.min(range.from, window.to) });
        at = Math.max(at, range.to); if (at >= window.to) break;
      }
      if (at < window.to) visible.push({ from: at, to: window.to });
    }
    if (visible.length > SCRATCH_FIND.windowMatches) throw new Error('Find viewport exceeds its supported range count.');
    return { from, to, windows: visible };
  }
  private refuse(): void { this.show(undefined); this.deps.unavailable(); }
  show(presentation: ScratchFindPresentation | undefined, retainPainted = false): void {
    if (this.disposed) return;
    if (!presentation && retainPainted) { if (!this.searching) this.holdPainted(); return; }
    this.beforeAbort?.abort(); this.beforeAbort = undefined;
    if (!presentation) this.revealDeadline = undefined;
    this.searching = false; this.deps.root.classList.remove('scratch-find-searching');
    this.clearOverlay(); this.presentation = undefined; this.marks = [];
    this.code.clear();
    const view = this.view; if (!view) return;
    const decorations: Decoration[] = [], signature: string[] = [];
    if (presentation && this.valid(presentation)) {
      this.presentation = presentation;
      try {
        const { ranges, current } = presentation.result;
        const add = (from: number, to: number, active: boolean): void => {
          const mapped = mapScratchFindRange(presentation.projection, { from, to }); if (!mapped) throw new Error('Invalid Find mapping.');
          for (const target of mapped) this.marks.push({ ...target, current: active });
        };
        for (let i = 0; i < ranges.length; i += 2) {
          if (!current || ranges[i] !== current.from || ranges[i + 1] !== current.to) add(ranges[i]!, ranges[i + 1]!, false);
        }
        if (current) add(current.from, current.to, true);
        for (const mark of this.marks) if (mark.kind === 'text') {
          decorations.push(Decoration.inline(mark.from, mark.to, { class: 'scratch-find-match' }));
          signature.push(`text:${mark.from}:${mark.to}`);
        }
        const owners = new Set(this.marks.filter(mark => mark.kind === 'code').map(mark => mark.nodePosition));
        for (const position of owners) {
          const node = view.state.doc.nodeAt(position); if (!node?.type.spec.code) throw new Error('Invalid code owner.');
          const generation = String(++this.generation);
          decorations.push(Decoration.node(position, position + node.nodeSize, { 'data-scratch-find-generation': generation }));
          signature.push(`code:${position}:${generation}`);
        }
      } catch { this.refuse(); return; }
    }
    // Keep stable normal-match spans while the current prose marker moves in
    // the owned rectangle layer. A metadata-only PM update still re-cuts every
    // decorated fragment and remeasures the virtual cursor on a long paragraph.
    const nextSignature = signature.sort().join(',');
    if (this.decorationDocument !== view.state.doc || this.decorationSignature !== nextSignature) {
      view.dispatch(view.state.tr.setMeta(this.key, DecorationSet.create(view.state.doc, decorations)).setMeta('addToHistory', false));
      this.decorationDocument = view.state.doc; this.decorationSignature = nextSignature;
    }
    const p = this.presentation;
    if (!p || !this.valid(p)) return;
    const render = (deadline?: number): void => {
      if (this.presentation !== p || !this.valid(p)) return;
      const expired = () => deadline !== undefined && performance.now() >= deadline;
      if (expired()) { this.refuse(); return; }
      try {
        this.paintCaptions();
        this.code.show(p, this.marks, deadline);
        try { this.deps.painted?.(p); } catch { /* Diagnostics cannot refuse a valid result. */ }
        if (this.deps.canReveal(p)) {
          const mark = this.marks.find(mark => mark.current);
          if (mark && mark.kind !== 'code') {
            if (expired()) { this.refuse(); return; }
            const rect = mark.kind === 'caption' ? this.captionRange(mark).getBoundingClientRect()
              : mark.kind === 'date-label' ? this.dateLabelRange(mark).getBoundingClientRect() : view.coordsAtPos(mark.from);
            if (!this.valid(p) || !this.deps.canReveal(p)) return;
            if (expired()) { this.refuse(); return; }
            this.scrollRect(rect); if (!this.valid(p) || !this.deps.canReveal(p)) return;
            this.paintCaptions(); this.deps.revealed(p);
          }
        }
      } catch { this.refuse(); }
    };
    const mark = this.marks.find(mark => mark.current);
    if (!this.deps.beforeReveal || !mark || !this.deps.canReveal(p)) { render(); return; }
    const key = `${p.result.session}:${p.result.workerEpoch}:${p.result.docGeneration}:${p.result.queryGeneration}:${p.navigation ?? p.result.requestId}:${p.result.index}`;
    if (this.revealDeadline?.key !== key) this.revealDeadline = { key, until: performance.now() + SCRATCH_FIND.timeoutMs };
    const deadline = this.revealDeadline.until, controller = new AbortController(); this.beforeAbort = controller;
    let expired = false;
    const current = () => !controller.signal.aborted && this.presentation === p && this.valid(p) && this.deps.canReveal(p);
    void (async () => {
      let timer: ReturnType<typeof setTimeout> | undefined;
      try {
        const ready = await Promise.race([this.deps.beforeReveal!(p, mark, controller.signal, deadline), new Promise<never>((_resolve, reject) => {
          timer = setTimeout(() => { expired = true; controller.abort(); reject(new Error('Find reveal deadline expired.')); }, Math.max(0, deadline - performance.now()));
        })]);
        if (!current()) return;
        if (!ready || performance.now() >= deadline) { this.refuse(); return; }
        if (this.beforeAbort === controller) this.beforeAbort = undefined;
        render(deadline);
      } catch { if (this.presentation === p && this.valid(p) && this.deps.canReveal(p) && (!controller.signal.aborted || expired)) this.refuse(); }
      finally { clearTimeout(timer); if (this.beforeAbort === controller) this.beforeAbort = undefined; }
    })();
  }
  private captionRange(mark: Mark): Range {
    const view = this.view!, node = view.state.doc.nodeAt(mark.nodePosition), dom = view.nodeDOM(mark.nodePosition);
    if (!node || !['image', 'image-block'].includes(node.type.name) || !(dom instanceof HTMLElement) ||
      !dom.classList.contains('scratch-owned-image') || !view.dom.contains(dom)) throw new Error('Caption owner is unavailable.');
    const caption = dom.querySelector<HTMLElement>(':scope > figcaption, :scope > span');
    const text = node.attrs['caption'] ?? node.attrs['title'] ?? '';
    if (!caption || caption.hidden || typeof text !== 'string' || caption.textContent !== text ||
      caption.childNodes.length !== 1 || caption.firstChild?.nodeType !== Node.TEXT_NODE || mark.from < 0 || mark.to > text.length) throw new Error('Caption mapping changed.');
    const range = document.createRange(); range.setStart(caption.firstChild, mark.from); range.setEnd(caption.firstChild, mark.to); return range;
  }
  private dateLabelRange(mark: Mark): Range {
    const view = this.view!, table = this.presentation?.projection.dateLabels;
    if (!table || !currentScratchDateLabels(view.state.doc, table)) throw new Error('Date label source changed.');
    const record = scratchDateLabelAt(table, mark.nodePosition), owner = view.nodeDOM(mark.nodePosition);
    if (!record || record.nodePosition !== mark.nodePosition || !(owner instanceof HTMLElement) || !view.dom.contains(owner)) throw new Error('Date label owner is unavailable.');
    const span=scratchRenderedDateLabel(view,table,record);
    if (!span?.firstChild || mark.from < 0 || mark.to > record.text.length) throw new Error('Date label mapping changed.');
    const range = document.createRange(); range.setStart(span.firstChild, mark.from); range.setEnd(span.firstChild, mark.to); return range;
  }
  private paintCaptions(): void {
    const p = this.presentation; if (!this.searching && (!p || !this.valid(p))) { this.clearOverlay(); return; }
    const fragment = document.createDocumentFragment(), clip = this.scrollBounds();
    const overlay = this.overlay.getBoundingClientRect();
    const sx = this.overlay.offsetWidth ? overlay.width / this.overlay.offsetWidth : 1;
    const sy = this.overlay.offsetHeight ? overlay.height / this.overlay.offsetHeight : 1;
    for (const mark of this.marks) if (mark.kind === 'caption' || mark.kind === 'date-label' || mark.kind === 'text' && mark.current) {
      let range: Range;
      if (mark.kind === 'caption' || mark.kind === 'date-label') {
        try { range = mark.kind === 'caption' ? this.captionRange(mark) : this.dateLabelRange(mark); }
        catch (error) { if (this.searching) continue; throw error; }
      }
      else {
        const view = this.view!, from = view.domAtPos(mark.from), to = view.domAtPos(mark.to);
        if (!view.dom.contains(from.node) || !view.dom.contains(to.node)) throw new Error('Prose range owner changed.');
        range = document.createRange(); range.setStart(from.node, from.offset); range.setEnd(to.node, to.offset);
      }
      for (const rect of range.getClientRects()) {
        const left = Math.max(rect.left, clip.left), right = Math.min(rect.right, clip.right), top = Math.max(rect.top, clip.top), bottom = Math.min(rect.bottom, clip.bottom);
        if (right <= left || bottom <= top) continue;
        const box = document.createElement('i'); box.className = mark.kind === 'text' ? 'scratch-find-prose scratch-find-current' : mark.current ? 'scratch-find-caption scratch-find-current' : 'scratch-find-caption';
        if (mark.kind === 'date-label') box.classList.add('scratch-find-date');
        box.style.cssText = `left:${(left - overlay.left) / sx}px;top:${(top - overlay.top) / sy}px;width:${(right - left) / sx}px;height:${(bottom - top) / sy}px;`;
        fragment.append(box);
      }
    }
    if (this.searching || p && this.valid(p)) this.overlay.replaceChildren(fragment);
  }
  private scrollBounds(): { top: number; bottom: number; left: number; right: number } {
    const port = this.deps.scrollport, rect = port?.getBoundingClientRect();
    if (!port || !rect) return { top: 0, bottom: innerHeight - 1, left: 0, right: innerWidth - 1 };
    const sx = port.offsetWidth ? rect.width / port.offsetWidth : 1, sy = port.offsetHeight ? rect.height / port.offsetHeight : 1;
    const left = rect.left + port.clientLeft * sx, top = rect.top + port.clientTop * sy;
    return { top: Math.max(0, top), bottom: Math.min(innerHeight - 1, top + port.clientHeight * sy - 1),
      left: Math.max(0, left), right: Math.min(innerWidth - 1, left + port.clientWidth * sx - 1) };
  }
  private scrollRect(rect: { top: number; bottom: number }): void {
    const bounds = this.scrollBounds(); let top = bounds.top + 8;
    for (const control of this.deps.root.querySelectorAll<HTMLElement>(':scope > nav, :scope > .scratch-find-bar')) {
      if (!control.hidden) top = Math.max(top, control.getBoundingClientRect().bottom + 8);
    }
    const bottom = bounds.bottom - 8;
    const delta = rect.top < top ? rect.top - top : rect.bottom > bottom ? rect.bottom - bottom : 0;
    const port = this.deps.scrollport, scale = port?.offsetHeight ? port.getBoundingClientRect().height / port.offsetHeight : 1;
    if (delta) (port ?? window).scrollBy({ top: delta / (scale || 1), behavior: 'instant' });
  }
  dispose(): void {
    if (this.disposed) return;
    const view = this.view;
    if (view && !view.isDestroyed) view.dispatch(view.state.tr.setMeta(this.key, DecorationSet.empty).setMeta('addToHistory', false));
    this.stopReveal(); this.disposed = true; this.presentation = undefined; this.marks = [];
    this.code.dispose();
    if (this.frame !== undefined) cancelAnimationFrame(this.frame);
    this.resize?.disconnect(); window.removeEventListener('scroll', this.layout, true); window.removeEventListener('resize', this.layout);
    this.deps.root.classList.remove('scratch-find-searching');
    this.overlay.remove(); this.view = undefined; this.decorationDocument = undefined; this.decorationSignature = '';
  }
}
