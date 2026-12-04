/** Pane-owned presentation over the one immutable editor document. */
import { SCRATCH_JOURNAL_BYTES } from './scratch-pending-journal.js';
import { Mapping, type StepMap } from '@milkdown/kit/prose/transform';
import { Plugin, PluginKey } from '@milkdown/kit/prose/state';
import { Decoration, DecorationSet, type EditorView } from '@milkdown/kit/prose/view';
import type { Node as ProseNode } from '@milkdown/kit/prose/model';
import type { ScratchDatedProjectionState } from './scratch-dated-projection.js';
import type { ScratchDatedHiddenRanges } from './scratch-dated-hidden.js';
import { mapScratchDateLabels, scanScratchDateLabels, type ScratchDateLabelProjection } from './scratch-date-labels.js';
import { scratchIcon } from './scratch-icons.js';
interface Group { readonly key: string; readonly at: number; readonly from: number; readonly to: number; readonly count: number; readonly virtual: boolean }
const overlaps = (from: number, to: number, group: Group) => from === to ? from >= group.from && from < group.to : from < group.to && to > group.from;
export class ScratchDatedView {
  private readonly key = new PluginKey('scratchDayView');
  private view: EditorView | undefined;
  private projection: ScratchDatedProjectionState | undefined;
  private ready: ProseNode | undefined;
  private decorations = DecorationSet.empty;
  private labels: ScratchDateLabelProjection | undefined;
  private baseGroups:readonly Group[]=[];
  private readonly groupByKey=new Map<string,Group>();
  private readonly groupMaps:StepMap[]=[];
  private groupBytes=0;
  private mappingRefused=false;
  private readonly groupCache=new Map<string,{prefix:number;group:Group}>();
  private group(key:string):Group|undefined{
    const base=this.groupByKey.get(key);if(!base)return;
    const cached=this.groupCache.get(key);let group=cached?.group??base;
    for(let i=cached?.prefix??0;i<this.groupMaps.length;i++){const map=this.groupMaps[i]!;group={...group,at:map.map(group.at),from:map.map(group.from),to:map.map(group.to)};}
    this.groupCache.set(key,{prefix:this.groupMaps.length,group});return group;
  }
  private get groups():readonly Group[]{return this.groupMaps.length?this.baseGroups.map(group=>this.group(group.key)!):this.baseGroups;}
  private resetGroups(groups:readonly Group[]=[]):void{this.baseGroups=groups;this.groupByKey.clear();for(const group of groups)this.groupByKey.set(group.key,group);this.groupMaps.length=0;this.groupBytes=0;this.groupCache.clear();}
  private collapsed = new Set<string>();
  private readonly buttons = new Map<string, HTMLButtonElement>();
  private readonly dates = new Intl.DateTimeFormat(undefined, { dateStyle: 'full', timeZone: 'UTC' });
  private generation = 0;
  private composing = false;
  private notice = '';
  private stopped = false;
  private failed = false;
  private cancelWork: (() => void) | undefined;
  private cancelReveal: (() => void) | undefined;
  constructor(private readonly deps: { root: HTMLElement; hidden: ScratchDatedHiddenRanges; locked(): boolean; busy(): boolean; changed(): void; labelsChanged?(labels: ScratchDateLabelProjection | undefined): void; mappedBody?():boolean; announce(message: string, kind: 'pending' | 'error' | 'info'): void; clear(message: string): void }) {}
  readonly plugin = new Plugin({
    props: { decorations: state => this.ready === state.doc ? this.decorations : DecorationSet.empty },
    view: view => {
      this.view = view;
      this.deps.root.addEventListener('compositionstart', this.compositionStart, true);
      this.deps.root.addEventListener('compositionend', this.compositionEnd, true);
      this.deps.root.addEventListener('focusin', this.focused, true);
      this.rebuild();
      return { update: (next, previous) => { if (next.state.selection !== previous.selection) this.keepCaretVisible(); }, destroy: () => this.dispose() };
    },
  });
  private publishLabels(labels: ScratchDateLabelProjection | undefined): void {
    if (this.labels === labels) return;
    this.labels = labels; this.deps.labelsChanged?.(labels);
  }
  project(value: ScratchDatedProjectionState): void {
    const previous=this.projection;
    if(this.deps.mappedBody?.()&&value.mapped&&this.mappingRefused){
      this.projection=value;this.failed=true;this.deps.hidden.replace(new Set());return;
    }
    if(!value.mapped)this.mappingRefused=false;
    if(this.deps.mappedBody?.()&&value.mapped&&this.ready===value.mapped.before){
      const snapshot=value.mapped.snapshot;
      const delta=snapshot.byteLength-(previous?.mapping?.baseline===snapshot.baseline?previous.mapping.byteLength:0);
      const within=delta>=0&&this.groupBytes+delta<=SCRATCH_JOURNAL_BYTES;
      const labels=within&&!this.mappingRefused&&this.labels?mapScratchDateLabels(this.labels,value.mapped):undefined;
      if(this.mappingRefused||!within||this.labels&&!labels){
        this.mappingRefused=true;this.generation++;this.cancelWork?.();this.cancelWork=undefined;this.cancelReveal?.();this.cancelReveal=undefined;
        this.projection=value;this.failed=true;this.ready=undefined;this.decorations=DecorationSet.empty;this.resetGroups();this.publishLabels(undefined);this.deps.hidden.replace(new Set());
        this.announce('Day controls are paused while pending edits are retained. Wait for a typing gap or finish the action.','error');
        queueMicrotask(()=>{if(!this.stopped&&this.projection===value)this.paint();});return;
      }
      if(within&&(!this.labels||labels)){
        this.generation++;this.cancelWork?.();this.cancelWork=undefined;this.cancelReveal?.();this.cancelReveal=undefined;
        this.projection=value;this.failed=false;
        this.decorations=this.decorations.map(new Mapping(value.mapped.maps),value.mapped.snapshot.document);
        for(const map of value.mapped.maps)this.groupMaps.push(map);this.groupBytes+=delta;
        this.ready=value.mapped.snapshot.document;this.publishLabels(labels);return;
      }
    }
    this.projection = value; this.failed = false;
    // A yielded idle compaction of this exact Doc keeps the current paint and
    // protected hidden ranges until its replacement is complete.
    if(this.deps.mappedBody?.()&&value.shape&&value.shape.kind!=='invalid'&&this.ready===value.document&&previous?.document===value.document){this.rebuild();return;}
    this.ready = undefined; this.decorations = DecorationSet.empty; this.resetGroups(); this.publishLabels(undefined);
    // Invalidation may run inside state.apply. Repaint only after it completes.
    queueMicrotask(() => { if (!this.stopped && this.projection === value && this.ready === undefined) this.paint(); });
    if (value.error) this.announce(value.error, 'error');
    else if (value.document && !value.shape) this.announce('Preparing day sections. All content remains visible; wait before using day controls.', 'pending');
    else if (!value.document) this.clearNotice();
    if (value.shape?.kind === 'invalid') {
      this.collapsed.clear(); this.buttons.clear();
      this.announce('Dated sections need repair in the text editor. All content remains visible.', 'error');
    }
    this.rebuild();
  }
  documentReplaced(): void { this.failed = false; this.collapsed.clear(); this.buttons.clear(); this.ready = undefined; this.rebuild(); }
  modeChanged(): void { for (const button of this.buttons.values()) button.disabled = this.deps.busy(); }
  expand(key: string): void {
    if (!this.collapsed.delete(key)) return;
    this.deps.hidden.show(key); this.rebuild();
  }
  toggle(key: string): boolean {
    const view = this.view, group = this.group(key);
    if (!view || this.ready !== view.state.doc || this.projection?.shape?.document !== view.state.doc || !group || this.deps.busy()) return false;
    if (this.collapsed.has(key)) this.collapsed.delete(key);
    else {
      if (this.composing || view.composing || this.blocked(group)) { this.announce('Keep this day expanded while it contains the active caret, selection or composition.'); return false; }
      this.collapsed.add(key);
    }
    this.rebuild(); return true;
  }
  /** No preference changes until an authorized expansion actually publishes. */
  async reveal(position: number, document: ProseNode, authorized: () => boolean, signal: AbortSignal, deadline: number): Promise<boolean> {
    const current = () => !this.stopped && !signal.aborted && performance.now() < deadline && this.view?.state.doc === document && authorized();
    const flat = () => this.projection?.document === document && (this.projection.shape?.kind === 'invalid' || !!this.projection.error || this.failed);
    while (current() && (this.deps.busy() || this.ready !== document && !flat())) await this.wait(signal, deadline);
    if (!current()) return false;
    // Invalid/unavailable grouping has already removed hiding. Keep ordinary
    // Find usable over visible source without clearing its repair diagnostic.
    if (flat()) return true;
    const group = this.groups.find(group => position >= group.from && position < group.to);
    if (!group || !this.collapsed.has(group.key)) return true;
    const expanded = await new Promise<boolean>(resolve => {
      const done = (value: boolean) => { clearTimeout(timer); signal.removeEventListener('abort', aborted); resolve(value); };
      const aborted = () => done(false);
      const timer = setTimeout(aborted, Math.max(0, deadline - performance.now()));
      signal.addEventListener('abort', aborted, { once: true });
      this.rebuild({ key: group.key, current, complete: done });
    });
    if (!current() || !expanded && !flat()) return false;
    await this.wait(signal, deadline); if (!current()) return false;
    await this.wait(signal, deadline); return current();
  }
  private wait(signal: AbortSignal, deadline: number): Promise<void> {
    return new Promise(resolve => {
      const done = () => { clearTimeout(timer); signal.removeEventListener('abort', done); resolve(); };
      const timer = setTimeout(done, Math.max(0, Math.min(16, deadline - performance.now())));
      signal.addEventListener('abort', done, { once: true }); if (signal.aborted) done();
    });
  }
  private blocked(group: Group): boolean {
    const view = this.view; if (!view) return true;
    const selection = view.state.selection;
    const active = document.activeElement;
    const editing = !this.deps.locked() && !!active && view.dom.contains(active) && !(active instanceof Element && active.closest('button,input,textarea,select'));
    return (this.composing || view.composing || !selection.empty || editing) && overlaps(selection.from, selection.to, group);
  }
  private readonly compositionStart = (): void => { this.composing = true; this.keepCaretVisible(); };
  private readonly compositionEnd = (): void => { this.composing = false; };
  private readonly focused = (event: FocusEvent): void => {
    if (event.target instanceof Element && !event.target.closest('button,input,textarea,select')) this.keepCaretVisible();
  };
  private keepCaretVisible(): void {
    if (!this.view || this.ready !== this.view.state.doc) return;
    let changed = false;
    const selection = this.view.state.selection;
    for (const key of this.collapsed){const group=this.group(key);if(group&&overlaps(selection.from,selection.to,group)&&this.blocked(group)){this.collapsed.delete(key);changed=true;}}
    if (changed) this.rebuild();
  }
  private rebuild(request?: { key: string; current(): boolean; complete(value: boolean): void }): void {
    this.cancelReveal?.(); this.cancelReveal = undefined;
    this.cancelWork?.(); this.cancelWork = undefined;
    const generation = ++this.generation, view = this.view, value = this.projection, shape = value?.shape;
    if (this.stopped || !view || !shape || shape.kind === 'invalid' || shape.document !== view.state.doc) { request?.complete(false); return; }
    const current = () => !this.stopped && this.generation === generation && this.view === view && this.projection === value && view.state.doc === shape.document && (!request || request.current());
    const collapsed = new Set(this.collapsed); if (request) collapsed.delete(request.key);
    const cancel = () => request?.complete(false); if (request) this.cancelReveal = cancel;
    queueMicrotask(() => { if (!current()) { request?.complete(false); if (this.cancelReveal === cancel) this.cancelReveal = undefined; return; }
      void this.build(shape, current, collapsed).then(() => request?.complete(current() && this.ready === shape.document && !this.collapsed.has(request.key))).catch(() => {
      if (!current()) return;
      this.failed = true; this.ready = undefined; this.decorations = DecorationSet.empty; this.publishLabels(undefined); this.collapsed.clear(); this.deps.hidden.replace(new Set());
      this.announce('Day controls are unavailable. Edit the note or reopen this pane to retry. All content remains visible.', 'error'); this.paint();
      request?.complete(false);
    }).finally(() => { if (this.cancelReveal === cancel) this.cancelReveal = undefined; }); });
  }
  private async build(shape: NonNullable<ScratchDatedProjectionState['shape']>, current: () => boolean, collapsed: Set<string>): Promise<void> {
    if (shape.kind === 'invalid') return;
    const groups: Group[] = [], decorations: Decoration[] = [], keys = new Set<string>(), pendingButtons: { group: Group; button: HTMLButtonElement }[] = [];
    let channel: MessageChannel | undefined, resume: (() => void) | undefined;
    const close = () => { channel?.port1.close(); channel?.port2.close(); const done = resume; resume = undefined; done?.(); };
    this.cancelWork = close;
    let began = performance.now();
    const pause = async () => {
      if (performance.now() - began < 2) return;
      await new Promise<void>(resolve => {
        channel ??= new MessageChannel(); channel.port1.onmessage = () => { const done = resume; resume = undefined; done?.(); };
        resume = resolve; channel.port2.postMessage(null);
      }); began = performance.now();
    };
    try {
      let labels: ScratchDateLabelProjection | undefined;
      if (shape.kind === 'dated') {
        const scan = scanScratchDateLabels(shape.document, shape, this.generation, this.labels);
        for (;;) {
          if (!current()) return;
          const next = scan.next(); if (next.done) { labels = next.value; break; }
          await pause();
        }
        if (!labels) throw new Error('Dated label ownership could not be established.');
        for (const label of labels.labels) {
          if (!current()) return;
          const generation = labels.generation;
          decorations.push(Decoration.inline(label.sourceFrom, label.sourceTo, { class: 'scratch-date-source', 'aria-hidden': 'true' }, { scratchDate: true }));
          decorations.push(Decoration.widget(label.sourceFrom, () => {
            const span = document.createElement('span'); span.className = 'scratch-date-label'; span.contentEditable = 'false';
            span.dataset['scratchDateOwner']=label.ownerId;span.dataset['scratchDateLabel'] = String(label.nodePosition); span.dataset['scratchDateGeneration'] = String(generation);
            span.textContent = label.text; return span;
          }, { key: this.deps.mappedBody?.()?label.ownerId:`scratch-date:${generation}:${label.nodePosition}`, scratchDate: true, side: 1, ignoreSelection: true, stopEvent: event => event.type === 'mousedown' }));
          await pause();
        }
      }
      if (shape.kind === 'dated') for (const day of shape.days) {
        if (!current()) return;
        groups.push({ key: day.day, at: day.from + 1, from: day.headerTo, to: day.to, count: day.entries.length, virtual: false }); await pause();
      }
      if (shape.undated) groups.push({ key: 'Undated', at: shape.kind === 'legacy' ? shape.titleTo : shape.undated.from + 1,
        from: shape.undated.headerTo, to: shape.undated.to, count: shape.undated.count, virtual: shape.kind === 'legacy' });
      for (const group of groups) {
        if (!current()) return;
        keys.add(group.key);
        if (collapsed.has(group.key) && this.blocked(group)) collapsed.delete(group.key);
        const button = this.button(group);
        if (!button.isConnected) this.configureButton(group, button, collapsed);
        else if (button.getAttribute('aria-expanded') !== String(!collapsed.has(group.key)) || button.dataset['count'] !== String(group.count) || button.disabled !== this.deps.busy()) pendingButtons.push({ group, button });
        decorations.push(Decoration.widget(group.at, () => button, { key: `scratch-day:${group.key}`, side: -1, ignoreSelection: true, stopEvent: () => true }));
        await pause();
      }
      const hidden = groups.filter(group => collapsed.has(group.key));
      let at = 0, groupIndex = 0;
      for (let i = 0; i < shape.document.childCount; i++) {
        if (!current()) return;
        const node = shape.document.child(i), to = at + node.nodeSize;
        while (hidden[groupIndex] && at >= hidden[groupIndex]!.to) groupIndex++;
        const group = hidden[groupIndex];
        if (group && at >= group.from && to <= group.to) decorations.push(Decoration.node(at, to, { class: 'scratch-day-hidden', 'aria-hidden': 'true', inert: '' }));
        at = to; await pause();
      }
      if (!current()) return;
      // Selection/focus can change across a yielded slice without changing
      // the document. Recheck immediately before publishing hidden ranges.
      let unsafe = false;
      for (const group of groups) if (collapsed.has(group.key) && this.blocked(group)) { collapsed.delete(group.key); unsafe = true; }
      if (unsafe) { this.rebuild(); return; }
      this.collapsed = new Set([...collapsed].filter(key => keys.has(key)));
      for (const key of this.buttons.keys()) if (!keys.has(key)) this.buttons.delete(key);
      this.resetGroups(groups); this.ready = shape.document; this.decorations = DecorationSet.create(shape.document, decorations); this.publishLabels(labels);
      this.deps.hidden.replace(this.collapsed);
      for (const { group, button } of pendingButtons) this.configureButton(group, button, collapsed);
      this.clearNotice(); this.paint();
    } finally { close(); if (this.cancelWork === close) this.cancelWork = undefined; }
  }
  private announce(message: string, kind: 'pending' | 'error' | 'info' = 'info'): void { if (this.notice === message) return; this.notice = message; this.deps.announce(message, kind); }
  private clearNotice(): void { if (this.notice) this.deps.clear(this.notice); this.notice = ''; }
  private button(group: Group): HTMLButtonElement {
    let button = this.buttons.get(group.key);
    if (!button) {
      button = document.createElement('button'); button.type = 'button'; button.contentEditable = 'false'; button.className = 'scratch-day-toggle scratch-themed-button'; button.dataset['day'] = group.key;
      button.addEventListener('click', event => { event.preventDefault(); event.stopPropagation(); this.toggle(group.key); });
      this.buttons.set(group.key, button);
    }
    return button;
  }
  private configureButton(group: Group, button: HTMLButtonElement, collapsed = this.collapsed): void {
    const expanded = !collapsed.has(group.key);
    button.dataset['count'] = String(group.count);
    const label = group.key === 'Undated' ? 'Undated' : this.dates.format(new Date(`${group.key}T12:00:00Z`));
    button.setAttribute('aria-expanded', String(expanded)); button.setAttribute('aria-label', `${expanded ? 'Collapse' : 'Expand'} ${label}, ${group.count} ${group.count === 1 ? 'entry' : 'entries'}`);
    button.title = button.getAttribute('aria-label')!; button.disabled = this.deps.busy();
    button.replaceChildren(scratchIcon(expanded ? 'expanded' : 'collapsed'), document.createTextNode(`${group.virtual ? 'Undated · ' : ''}${group.count} ${group.count === 1 ? 'entry' : 'entries'}`));
  }
  private paint(): void {
    const view = this.view; if (!view || this.stopped) return;
    view.dispatch(view.state.tr.setMeta(this.key, true).setMeta('addToHistory', false)); this.deps.changed();
  }
  dispose(): void {
    if (this.stopped) return;
    this.stopped = true; this.generation++; this.cancelReveal?.(); this.cancelReveal = undefined; this.cancelWork?.(); this.cancelWork = undefined;
    this.deps.root.removeEventListener('compositionstart', this.compositionStart, true);
    this.deps.root.removeEventListener('compositionend', this.compositionEnd, true);
    this.deps.root.removeEventListener('focusin', this.focused, true);
    this.collapsed.clear(); this.buttons.clear(); this.resetGroups(); this.ready = undefined; this.decorations = DecorationSet.empty; this.publishLabels(undefined); this.view = undefined;
  }
}
