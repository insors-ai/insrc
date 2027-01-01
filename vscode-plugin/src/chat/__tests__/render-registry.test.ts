/**
 * Story E20260926f9563bf5:S001 / t1 — the sc1 render registry + collapse primitive.
 *
 * The webview factory (renderRegistryWebviewSource) is CSP-safe pure JS, so the tests
 * eval it and drive it against a minimal fake `document` + fake `line` — verifying the
 * render logic without a real DOM (the same eval'd-source pattern as markers.test.ts).
 *
 * Run: npx tsx --test vscode-plugin/src/chat/__tests__/render-registry.test.ts
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { marked } from 'marked';
import { renderRegistryWebviewSource, RENDER_REGISTRY_STYLE, toViewModel } from '../render-registry.js';
import type { RowViewModel } from '../render-registry.js';
import { rowExpandWebviewSource } from '../row-expand.js';
import type { TranscriptEntry } from '../session-store.js';
import type { TurnEvent } from '../stream-events.js';

// S001 (bugfix): the webview render now delegates assistant markdown to the bundled `marked`
// (global in the real webview). Provide it to the eval'd source so renderAssistantMd runs the
// real library; the fake node stores the resulting HTML as its `innerHTML` string property, which
// the tests assert on (guardMd's querySelectorAll no-ops on the fake node, wrapped in try/catch).
(globalThis as unknown as { marked: unknown }).marked = marked;

/** A tiny DOM stand-in: records className/textContent/children + click listeners. */
interface FakeNode {
  tag: string;
  className: string;
  textContent: string;
  innerHTML?: string; // S001: renderAssistantMd assigns marked's HTML here (asserted by the md tests)
  attrs: Record<string, string>;
  children: FakeNode[];
  parentNode?: FakeNode; // S003: set on appendChild so removeChild can detach (the approval resolve path)
  listeners: Record<string, Array<() => void>>;
  appendChild(c: FakeNode): void;
  removeChild(c: FakeNode): void; // S003: the resolved approval card removes its .insrc-approval__actions
  setAttribute(k: string, v: string): void;
  addEventListener(ev: string, fn: () => void): void;
  click(): void;
}
function makeNode(tag: string): FakeNode {
  const n: FakeNode = {
    tag,
    className: '',
    textContent: '',
    attrs: {},
    children: [],
    listeners: {},
    appendChild(c) { c.parentNode = this; this.children.push(c); },
    removeChild(c) { const i = this.children.indexOf(c); if (i >= 0) this.children.splice(i, 1); c.parentNode = undefined; },
    setAttribute(k, v) { this.attrs[k] = v; },
    addEventListener(ev, fn) { (this.listeners[ev] ??= []).push(fn); },
    click() { (this.listeners['click'] ?? []).forEach((f) => f()); },
  };
  return n;
}
function fakeDocument(): { document: { createElement(tag: string): FakeNode } } {
  return { document: { createElement: (tag: string) => makeNode(tag) } };
}

interface Registry {
  register(kind: string, fn: (vm: unknown, host: unknown) => unknown): void;
  renderRow(vm: unknown): FakeNode | null;
  collapsible(el: FakeNode, opts: { defaultCollapsed: boolean }): FakeNode;
  toViewModel(entry: unknown): RowViewModel;
  appendKeyed(vm: unknown, key: string | null): FakeNode | null;
  resetKeys(): void;
  onExpand(cb: (rowIndex: number) => void): void;
  onApprovalDecision(cb: (requestId: string, decision: 'approve' | 'deny') => void): void;
  onSelectionDecision(cb: (requestId: string, selected: string[]) => void): void;
  onAttachmentOpen(cb: (attachmentId: string) => void): void;
  forgetKeysBefore(index: number): void;
  withIsolatedPending<T>(fn: () => T): T;
  forgetPendingIn(nodes: FakeNode[]): void;
  redrawDiff(row: unknown): boolean;
  setRunIdentity(provider: string, model: string): void;
}
function makeRegistry(): { reg: Registry; appended: FakeNode[] } {
  const { document } = fakeDocument();
  const appended: FakeNode[] = [];
  // The real bootstrap's line(s,cls): create a div, set class/text, append, RETURN it.
  const line = (s: string, cls?: string): FakeNode => {
    const d = document.createElement('div');
    if (cls) d.className = cls;
    d.textContent = s;
    appended.push(d);
    return d;
  };
  // eslint-disable-next-line no-eval
  const factory = eval(`(${renderRegistryWebviewSource()})`) as (doc: unknown, line: unknown) => Registry;
  return { reg: factory(document, line), appended };
}

// Recursive helpers over the fake node tree (the fake DOM's textContent does NOT aggregate children).
function findByClass(node: FakeNode, cls: string): FakeNode | undefined {
  if (node.className && node.className.split(/\s+/).includes(cls)) return node;
  for (const c of node.children) { const hit = findByClass(c, cls); if (hit) return hit; }
  return undefined;
}
function findByTag(node: FakeNode, tag: string): FakeNode | undefined {
  if (node.tag === tag) return node;
  for (const c of node.children) { const hit = findByTag(c, tag); if (hit) return hit; }
  return undefined;
}
function allText(node: FakeNode): string {
  return (node.textContent || '') + node.children.map(allText).join('');
}
// S001 (bugfix): a message row now nests its text in a bordered .insrc-bubble under a .insrc-who
// role label; the plain text lives on the bubble (or a widget/collapse under it), not the row.
function msgText(row: FakeNode): string {
  const b = findByClass(row, 'insrc-bubble');
  return b ? (b.textContent || '') : (row.textContent || '');
}
// S001 (bugfix): assistant messages render via marked -> the .insrc-md div's innerHTML (HTML string).
function mdHtml(row: FakeNode): string {
  return findByClass(row, 'insrc-md')?.innerHTML ?? '';
}
function mdText(row: FakeNode): string {
  return mdHtml(row).replace(/<[^>]+>/g, '').trim();
}

test('renderRow dispatches to a registered renderer for its kind', () => {
  const { reg } = makeRegistry();
  let seen: unknown;
  const sentinel = { sentinel: true };
  reg.register('user', (vm) => { seen = vm; return sentinel as unknown as FakeNode; });
  const vm = { kind: 'user', text: 'hello', collapsible: false };
  const out = reg.renderRow(vm);
  assert.equal(out, sentinel, 'renderRow returned the registered renderer output');
  assert.deepEqual(seen, vm, 'the registered renderer received the view-model');
});

test("renderRow falls back to line() for an unmapped kind (incl. the reserved 'approval-request')", () => {
  const { reg, appended } = makeRegistry();
  const out = reg.renderRow({ kind: 'approval-request', text: 'pending approval', collapsible: false });
  assert.equal(appended.length, 1, 'fallback wrote exactly one row via line()');
  assert.equal(appended[0]!.textContent, 'pending approval', 'fallback used the vm text');
  assert.equal(out, appended[0], "renderRow returned line()'s node");
});

test('the fallback renderer applies the vm cssClass (byte-identical to line(s,cls))', () => {
  const { reg, appended } = makeRegistry();
  reg.renderRow({ kind: 'fallback', text: 'done', cssClass: 'insrc-term__marker--done', collapsible: false });
  assert.equal(appended[0]!.className, 'insrc-term__marker--done');
  assert.equal(appended[0]!.textContent, 'done');
});

test('a renderer that throws is caught and the row falls back to line() (per-row isolation)', () => {
  const { reg, appended } = makeRegistry();
  reg.register('assistant-text', () => { throw new Error('boom'); });
  assert.doesNotThrow(() => reg.renderRow({ kind: 'assistant-text', text: 'oops', collapsible: false }));
  assert.equal(appended.length, 1, 'the throwing renderer fell back to line()');
  assert.equal(appended[0]!.textContent, 'oops');
});

test('collapsible: default-collapsed wraps with the collapsed class + a ▸ icon-only chevron', () => {
  const { reg } = makeRegistry();
  const inner = makeNode('div');
  inner.textContent = 'a very long tool result';
  const wrap = reg.collapsible(inner, { defaultCollapsed: true });
  assert.match(wrap.className, /insrc-collapse--collapsed/, 'starts collapsed (3-line clamp via CSS)');
  const chevron = wrap.children.find((c) => c.className === 'insrc-collapse__chevron')!;
  assert.ok(chevron, 'has a chevron toggle');
  assert.equal(chevron.textContent, '▸', 'collapsed chevron is the ▸ glyph, icon only (no label text)');
  assert.equal(chevron.attrs['role'], 'button', 'the chevron is an accessible toggle');
  const body = wrap.children.find((c) => c.className === 'insrc-collapse__body')!;
  assert.ok(body.children.includes(inner), 'the content is wrapped in the collapse body');
});

test('collapsible: clicking the chevron toggles collapsed<->expanded and swaps ▸/▾', () => {
  const { reg } = makeRegistry();
  const wrap = reg.collapsible(makeNode('div'), { defaultCollapsed: true });
  const chevron = wrap.children.find((c) => c.className === 'insrc-collapse__chevron')!;
  chevron.click();
  assert.doesNotMatch(wrap.className, /insrc-collapse--collapsed/, 'expanded after first click');
  assert.equal(chevron.textContent, '▾', 'expanded chevron is ▾');
  chevron.click();
  assert.match(wrap.className, /insrc-collapse--collapsed/, 'collapsed again after second click');
  assert.equal(chevron.textContent, '▸', 'collapsed chevron is ▸');
});

test('collapsible: defaultCollapsed=false starts expanded with a ▾ chevron', () => {
  const { reg } = makeRegistry();
  const wrap = reg.collapsible(makeNode('div'), { defaultCollapsed: false });
  assert.doesNotMatch(wrap.className, /insrc-collapse--collapsed/);
  const chevron = wrap.children.find((c) => c.className === 'insrc-collapse__chevron')!;
  assert.equal(chevron.textContent, '▾');
});

test('renderRegistryWebviewSource() is CSP-safe: no import/remote/vscode; innerHTML only via guarded marked', () => {
  const src = renderRegistryWebviewSource();
  assert.doesNotMatch(src, /\bimport\b/, 'no import');
  assert.doesNotMatch(src, /https?:\/\//, 'no remote origin');
  assert.doesNotMatch(src, /asWebviewUri/, 'no asWebviewUri');
  assert.doesNotMatch(src, /\bvscode\b/, 'no vscode reference');
  // S001 (bugfix): innerHTML is used ONLY for the marked render, and every assignment is paired
  // with guardMd sanitization in the same statement (marked escapes text; the CSP blocks scripts).
  assert.equal((src.match(/\.innerHTML=/g) ?? []).length, 1, 'exactly one innerHTML assignment (the marked render)');
  assert.match(src, /\.innerHTML=[^;]*marked\.parse[^;]*;guardMd\(/, 'the innerHTML render is marked + guardMd');
});

test('RENDER_REGISTRY_STYLE clamps the collapsed body to a 3-line preview', () => {
  assert.match(RENDER_REGISTRY_STYLE, /-webkit-line-clamp:3/, '3-line clamp (k6 b)');
  assert.match(RENDER_REGISTRY_STYLE, /\.insrc-collapse__chevron\{[^}]*cursor:pointer/, 'the chevron is a clickable icon');
});

// ---- t4: toViewModel mapping + the registered renderers -------------------------

test('toViewModel maps transcript rows: user/assistant/marker to the right kind + role', () => {
  const user: TranscriptEntry = { role: 'user', text: 'hi there', at: 't' };
  // Story e4ce70ad1ae43d31/s1: user/assistant rows surface their `at` on meta.
  assert.deepEqual(toViewModel(user), { kind: 'user', role: 'user', text: 'hi there', collapsible: true, meta: { at: 't' } });
  const asst: TranscriptEntry = { role: 'assistant', text: 'hello', at: 't' };
  assert.deepEqual(toViewModel(asst), { kind: 'assistant-text', role: 'assistant', text: 'hello', collapsible: true, meta: { at: 't' } });
  const marker: TranscriptEntry = { role: 'marker', text: 'done', cssClass: 'insrc-term__marker--done', at: 't' };
  assert.deepEqual(toViewModel(marker), { kind: 'fallback', text: 'done', cssClass: 'insrc-term__marker--done', collapsible: false });
});

test('toViewModel maps live events: assistant-delta -> assistant-text (ac2), tool-call -> tool-command (ac3)', () => {
  const delta: TurnEvent = { kind: 'assistant-delta', turnId: 't', text: 'step output' };
  // Story e4ce70ad1ae43d31/s1: a live delta has no `at`, so the delta branch stamps one at render time.
  const vm = toViewModel(delta);
  assert.equal(vm.kind, 'assistant-text');
  const at = (vm.meta as { at?: unknown } | undefined)?.at;
  assert.equal(typeof at, 'string');
  assert.ok(!Number.isNaN(new Date(at as string).getTime()), 'delta branch stamps a parseable at');
  // command-bearing -> the command is the row text.
  const withCmd: TurnEvent = { kind: 'tool-call', turnId: 't', tool: 'Bash', command: 'npm test' };
  assert.deepEqual(toViewModel(withCmd), { kind: 'tool-command', text: 'npm test', collapsible: false });
  // command-less -> the tool name.
  const noCmd: TurnEvent = { kind: 'tool-call', turnId: 't', tool: 'Read' };
  assert.deepEqual(toViewModel(noCmd), { kind: 'tool-command', text: 'Read', collapsible: false });
  // mcp, command-less -> `${server} · ${name}`.
  const mcp: TurnEvent = { kind: 'tool-call', turnId: 't', tool: 'x', mcp: { server: 'insrc', name: 'insrc_analyze_step' } };
  assert.deepEqual(toViewModel(mcp), { kind: 'tool-command', text: 'insrc · insrc_analyze_step', collapsible: false });
});

test('toViewModel is total: an unrecognised event maps to a fallback row', () => {
  const status: TurnEvent = { kind: 'status', turnId: 't', phase: 'thinking' };
  assert.deepEqual(toViewModel(status), { kind: 'fallback', text: '', collapsible: false });
  const unknown = { kind: 'reasoning', turnId: 't' } as unknown as TurnEvent;
  assert.deepEqual(toViewModel(unknown), { kind: 'fallback', text: '', collapsible: false });
});

test('parity: eval(webview toViewModel) equals host toViewModel for every sample (drift fails build)', () => {
  const { reg } = makeRegistry();
  const samples: Array<TranscriptEntry | TurnEvent> = [
    { role: 'user', text: 'hi', at: 't' },
    { role: 'assistant', text: 'yo', at: 't' },
    { role: 'marker', text: 'done', cssClass: 'insrc-term__marker--done', at: 't' },
    { role: 'marker', text: 'plain', at: 't' },
    // Story E20261013b2e8109f:S001: a diff row, a later version of one and a withdrawn one.
    { role: 'diff', sid: 'k-0', path: 'src/a.ts', oldStart: 1, oldLines: 2, newStart: 1, newLines: 3, added: 1, removed: 0, lines: [' a', '+b', ' c'], at: 't' },
    { role: 'diff', replaces: 'k-0', path: 'src/a.ts', oldStart: 1, oldLines: 2, newStart: 1, newLines: 2, added: 1, removed: 1, lines: ['-a', '+b', ' c'], omitted: 3, fileState: 'new', at: 't' },
    { role: 'diff', replaces: 'k-0', path: 'i.png', oldStart: 0, oldLines: 0, newStart: 0, newLines: 0, added: 0, removed: 0, lines: [], binary: true, withdrawn: true, at: 't' },
    // ISSUE-1163888072faa9f2: a persisted tool-call marker replays as the tool row.
    { role: 'marker', text: 'Bash', cssClass: 'insrc-term__marker--tool', at: 't' },
    { kind: 'assistant-delta', turnId: 't', text: 'd' },
    { kind: 'tool-call', turnId: 't', tool: 'Bash', command: 'ls' },
    { kind: 'tool-call', turnId: 't', tool: 'Read' },
    { kind: 'tool-call', turnId: 't', tool: 'Bash', command: 'ls', callId: 'tu-1' },
    { kind: 'tool-result', turnId: 't', command: 'ls', output: 'a', callId: 'tu-1' },
    { kind: 'tool-call', turnId: 't', tool: 'x', mcp: { server: 'insrc', name: 'n' } },
    { kind: 'status', turnId: 't', phase: 'thinking' },
    // S001 (ux polish): tool-result — live event (with + without command) and its replayed twin.
    { kind: 'tool-result', turnId: 't', command: 'npm test', output: 'ok' },
    { kind: 'tool-result', turnId: 't', output: 'no cmd' },
    { role: 'tool-result', command: 'ls', output: 'a\nb', at: 't' },
    { role: 'tool-result', output: 'orphan', at: 't' },
    // S003 (ux polish): permission-outcome — live event (approved/rejected) and its replayed twin.
    { kind: 'permission-outcome', turnId: 't', toolName: 'Bash', decision: 'approved' },
    { kind: 'permission-outcome', turnId: 't', toolName: 'Write', decision: 'rejected' },
    { role: 'permission-outcome', toolName: 'Bash', decision: 'approved', at: 't' },
    { role: 'permission-outcome', toolName: 'Write', decision: 'rejected', at: 't' },
    // S004 (ux polish): selection-request (single + multi) live events, and selection-outcome
    // live event + its replayed twin.
    { kind: 'selection-request', turnId: 't', requestId: 's1', prompt: 'Pick', options: [{ id: 'a', label: 'A' }, { id: 'b', label: 'B' }] },
    { kind: 'selection-request', turnId: 't', requestId: 's2', prompt: 'Pick many', options: [{ id: 'a', label: 'A' }], multi: true },
    { kind: 'selection-outcome', turnId: 't', chosen: ['A'] },
    { role: 'selection-outcome', chosen: ['A', 'B'], at: 't' },
    // Story E2026101259da3204:S001: a user row with files, with blank text, and with an empty list.
    { role: 'user', text: 'see', at: 't', attachments: [{ id: '1-a.png', name: 'a.png', kind: 'image', size: 10, path: '/d/1-a.png' }] },
    { role: 'user', text: '', at: 't', attachments: [{ id: '2-b.pdf', name: 'b.pdf', kind: 'file', size: 2048, path: '/d/2-b.pdf' }] },
    { role: 'user', text: 'none', at: 't', attachments: [] },
  ];
  for (const s of samples) {
    assert.deepEqual(reg.toViewModel(s), toViewModel(s), `webview/host toViewModel drift on ${JSON.stringify(s)}`);
  }
});

test('integration: an assistant multi-step turn renders each step\'s actual text (ac2)', () => {
  const { reg, appended } = makeRegistry();
  const steps: TurnEvent[] = [
    { kind: 'assistant-delta', turnId: 't', text: 'first step' },
    { kind: 'assistant-delta', turnId: 't', text: 'second step' },
  ];
  for (const ev of steps) reg.renderRow(reg.toViewModel(ev));
  assert.deepEqual(appended.map((n) => mdText(n)), ['first step', 'second step']);
});

test('integration: a command-bearing tool-call renders the command; a command-less one renders the tool name (ac3)', () => {
  const { reg, appended } = makeRegistry();
  reg.renderRow(reg.toViewModel({ kind: 'tool-call', turnId: 't', tool: 'Bash', command: 'grep -rn foo' } as TurnEvent));
  reg.renderRow(reg.toViewModel({ kind: 'tool-call', turnId: 't', tool: 'Read' } as TurnEvent));
  // S001 (bugfix): a tool-call now renders the mock's bordered .toolrow under a '▸ tool' label.
  assert.match(appended[0]!.className, /insrc-msg--tool/, 'the tool row carries the tool role tone');
  assert.ok(findByClass(appended[0]!, 'insrc-toolrow'), 'the command sits in the bordered toolrow');
  assert.ok(allText(appended[0]!).includes('grep -rn foo'), 'the command is shown inline');
  assert.ok(allText(appended[1]!).includes('Read'), 'command-less falls back to the tool name');
});

test('the tool-command renderer never wraps its content in the collapse primitive (k6 d)', () => {
  const { reg, appended } = makeRegistry();
  const node = reg.renderRow(reg.toViewModel({ kind: 'tool-call', turnId: 't', tool: 'Bash', command: 'x' } as TurnEvent));
  // The rendered node is the flat line() div, never an .insrc-collapse wrapper.
  assert.equal(node, appended[0], 'renderRow returned the flat row node');
  assert.doesNotMatch(node!.className, /insrc-collapse/, 'the tool-command row is not collapsible');
});

// ---- t5: keyed append reconciliation (lc1) --------------------------------------

test('lc1: appendKeyed renders once per key — a live echo and its replay twin reconcile to one row', () => {
  const { reg, appended } = makeRegistry();
  const vm = reg.toViewModel({ role: 'user', text: 'hello', at: 't' } as TranscriptEntry);
  const first = reg.appendKeyed(vm, 'r0');
  const second = reg.appendKeyed(vm, 'r0'); // the session-restored twin of the same row
  assert.equal(appended.length, 1, 'the same key rendered exactly one row (no double-render)');
  assert.equal(second, first, 'the second append returns the already-rendered node');
});

test('lc1: distinct keys render distinct rows (two identical prompts -> two rows)', () => {
  const { reg, appended } = makeRegistry();
  const vm = reg.toViewModel({ role: 'user', text: 'same', at: 't' } as TranscriptEntry);
  reg.appendKeyed(vm, 'r0');
  reg.appendKeyed(vm, 'r1');
  assert.equal(appended.length, 2, 'two distinct keys -> two rows');
});

test('lc1: resetKeys() clears the map so a fresh replay re-renders (restore after a live echo)', () => {
  const { reg, appended } = makeRegistry();
  const vm = reg.toViewModel({ role: 'user', text: 'hello', at: 't' } as TranscriptEntry);
  reg.appendKeyed(vm, 'r0'); // live echo
  reg.resetKeys(); // session-restored clears the terminal + the reconciliation map
  reg.appendKeyed(vm, 'r0'); // fresh replay after the clear
  assert.equal(appended.length, 2, 'after resetKeys the same key renders again (fresh replay)');
});

test('appendKeyed(vm, null) always renders (unkeyed rows are never reconciled)', () => {
  const { reg, appended } = makeRegistry();
  const vm = reg.toViewModel({ kind: 'assistant-delta', turnId: 't', text: 'x' } as TurnEvent);
  reg.appendKeyed(vm, null);
  reg.appendKeyed(vm, null);
  assert.equal(appended.length, 2, 'unkeyed appends are never deduped');
});

// ---- S003 t2: role differentiation + collapse-when-long ----

test('S003 ac1: the user and assistant-text renderers emit distinct role tones', () => {
  const { reg } = makeRegistry();
  const u = reg.renderRow({ kind: 'user', role: 'user', text: 'hi', collapsible: true });
  const a = reg.renderRow({ kind: 'assistant-text', role: 'assistant', text: 'yo', collapsible: true });
  assert.match(u!.className, /insrc-msg--user/, 'user row carries the user tone');
  assert.match(a!.className, /insrc-msg--assistant/, 'assistant row carries the assistant tone');
  assert.notEqual(u!.className, a!.className, 'the two roles are visually distinct');
});

// ISSUE-b1c7c1bc: this case originally used an ASSISTANT row, which directly contradicted S001 ac3
// ('the assistant-text renderer is NOT default-collapsed'). Both criteria were accepted and both
// tests passed — only because ac3's test used a SHORT message and so never exercised the conflict.
// ac3 supersedes for the assistant; the long-message collapse behaviour asserted here is real and
// still owned by the USER row, so the case is retargeted rather than deleted.
test('S003 ac2: a >3-line USER message is wrapped in the collapse primitive (default-collapsed); a short one is not', () => {
  const { reg } = makeRegistry();
  const longText = 'l1\nl2\nl3\nl4\nl5';
  const longRow = reg.renderRow({ kind: 'user', role: 'user', text: longText, collapsible: true });
  // S001 (bugfix): the collapse now lives inside the .insrc-bubble, not as a direct child of the row.
  const wrap = findByClass(longRow!, 'insrc-collapse');
  assert.ok(wrap, 'a long message is wrapped in the collapse primitive');
  assert.match(wrap!.className, /insrc-collapse--collapsed/, 'default-collapsed (3-line preview)');
  const chevron = wrap!.children.find((c) => c.className === 'insrc-collapse__chevron');
  assert.equal(chevron!.textContent, '▸', 'icon-only chevron, collapsed glyph');
  const shortRow = reg.renderRow({ kind: 'user', role: 'user', text: 'just one line', collapsible: true });
  assert.ok(!findByClass(shortRow!, 'insrc-collapse'), 'a short message is NOT wrapped');
  assert.equal(msgText(shortRow!), 'just one line', 'short message keeps its plain text');
});

test('S003 k6 d: the tool-command renderer stays inline, never wrapped in collapse', () => {
  const { reg, appended } = makeRegistry();
  const node = reg.renderRow({ kind: 'tool-command', text: 'grep -rn foo', collapsible: false });
  assert.equal(node, appended[0], 'tool-command is the row node');
  assert.match(node!.className, /insrc-msg--tool/, 'the tool role tone');
  assert.doesNotMatch(node!.className, /insrc-collapse/, 'never collapsed');
  assert.ok(allText(node!).includes('grep -rn foo'), 'the command is shown inline in the toolrow');
});

// ---- S003 t3: assistant content-type widgets ----

test('S001 (bugfix): a top-level JSON value renders as a formatted json code block (via marked)', () => {
  const { reg } = makeRegistry();
  const row = reg.renderRow({ kind: 'assistant-text', role: 'assistant', text: '{"a":1,"b":"x"}', collapsible: true })!;
  const html = mdHtml(row);
  assert.match(html, /<pre>/, 'rendered as a code block');
  assert.match(html, /language-json/, 'tagged as json');
  const decoded = html.replace(/&quot;/g, '"'); // marked HTML-escapes code content
  assert.ok(decoded.includes('"a"') && decoded.includes('"b"'), 'the JSON content is present (pretty-printed)');
});

test('S001 (bugfix): markdown renders via marked (heading + list + inline code) as HTML', () => {
  const { reg } = makeRegistry();
  const md = '# Title\n\n- item one\n- item two\n\nsome `code` here';
  const row = reg.renderRow({ kind: 'assistant-text', role: 'assistant', text: md, collapsible: true })!;
  const html = mdHtml(row); // marked HTML lives on the .insrc-md div's innerHTML
  assert.match(html, /<h1[^>]*>Title<\/h1>/, 'heading rendered');
  assert.match(html, /<ul>[\s\S]*<li>item one<\/li>/, 'list rendered');
  assert.match(html, /<code>code<\/code>/, 'inline code rendered');
});

test('S001 (bugfix): plain prose renders as a paragraph (marked), text preserved', () => {
  const { reg } = makeRegistry();
  const row = reg.renderRow({ kind: 'assistant-text', role: 'assistant', text: 'just some prose without markers', collapsible: true })!;
  assert.ok(findByClass(row, 'insrc-md'), 'wrapped in the marked container');
  assert.ok(mdText(row).includes('just some prose without markers'), 'the prose text is preserved');
});

test('S001 (bugfix): malformed JSON does not throw — it renders as markdown text', () => {
  const { reg } = makeRegistry();
  let row: FakeNode | null = null;
  assert.doesNotThrow(() => { row = reg.renderRow({ kind: 'assistant-text', role: 'assistant', text: '{not valid json', collapsible: true }); });
  assert.ok(mdText(row!).includes('not valid json'), 'the raw text survives as markdown');
});

test('S001 (bugfix): the render source uses marked + sanitizes with guardMd (no unsanitized innerHTML)', () => {
  const src = renderRegistryWebviewSource();
  assert.match(src, /marked\.parse\(/, 'delegates to the marked library');
  assert.match(src, /function guardMd\(/, 'defines the sanitizer');
  // Every innerHTML assignment is immediately followed (in the same statement) by guardMd(...).
  assert.match(src, /\.innerHTML=[^;]*;guardMd\(/, 'innerHTML is always paired with guardMd sanitization');
});

// ---- S003 t4: collapsible inline-diff + tool-result renderers (k6 c) ----

test('S003 k6 c: inline-diff wraps its body in the collapse primitive with a caption', () => {
  const { reg } = makeRegistry();
  const row = reg.renderRow({ kind: 'inline-diff', text: 'line a\nline b', collapsible: true } as unknown as RowViewModel)!;
  const cap = findByClass(row, 'insrc-caption');
  assert.ok(cap, 'inline-diff has a caption');
  const wrap = findByClass(row, 'insrc-collapse');
  assert.ok(wrap, 'inline-diff wraps its body in the collapse primitive');
  assert.match(wrap!.className, /insrc-collapse--collapsed/, 'inline-diff is default-collapsed (collapsed to caption)');
});

// ---- S001 (ux polish): structured tool-result row (command + separator + collapsed output) ----

test('S001 (ux polish): toViewModel maps a live tool-result event and its replayed twin to the SAME view-model (dual-input)', () => {
  const live: TurnEvent = { kind: 'tool-result', turnId: 't', command: 'npm test', output: 'ok\nfine' };
  const replayed: TranscriptEntry = { role: 'tool-result', command: 'npm test', output: 'ok\nfine', at: 't' };
  // A short output does not fold (Story E20261013b2e8109f:S001); a long one does.
  const expected = { kind: 'tool-result', text: 'npm test', collapsible: false, meta: { command: 'npm test', output: 'ok\nfine' } };
  assert.equal(toViewModel({ kind: 'tool-result', turnId: 't', output: 'l1\nl2\nl3\nl4' }).collapsible, true);
  assert.deepEqual(toViewModel(live), expected, 'live event -> structured tool-result vm');
  assert.deepEqual(toViewModel(replayed), expected, 'replayed entry -> the identical vm');
  // A command-less pair: text is '' and meta.command is undefined, consistent across both inputs.
  const liveNoCmd: TurnEvent = { kind: 'tool-result', turnId: 't', output: 'x' };
  const replayNoCmd: TranscriptEntry = { role: 'tool-result', output: 'x', at: 't' };
  assert.deepEqual(toViewModel(liveNoCmd), toViewModel(replayNoCmd), 'command-less live/replayed agree');
  assert.equal(toViewModel(liveNoCmd).text, '', 'command-less row has empty command text');
});

test('S001 (ux polish): the tool-result renderer shows the command + a separator, and collapses ONLY the output', () => {
  const { reg, appended } = makeRegistry();
  const vm = reg.toViewModel({ kind: 'tool-result', turnId: 't', command: 'npm test', output: 'l1\nl2\nl3\nl4' } as TurnEvent);
  const row = reg.renderRow(vm)!;
  assert.equal(row, appended[0], 'the tool-result row self-appends via line() (like tool-command)');
  // The command line is present and visible (NOT inside the collapse wrapper).
  const cmd = findByClass(row, 'insrc-toolresult__cmd');
  assert.ok(cmd, 'the command line is rendered');
  assert.ok(allText(cmd!).includes('npm test'), 'the command text is shown');
  assert.ok(allText(cmd!).includes('$'), 'a shell $ prompt precedes the command');
  // A visual separator element sits between the command and the output.
  assert.ok(findByClass(row, 'insrc-toolresult__sep'), 'a separator element is rendered');
  // ONLY the output is wrapped in the collapse primitive (default-collapsed 3-line preview).
  const wrap = findByClass(row, 'insrc-collapse');
  assert.ok(wrap, 'the output is wrapped in the collapse primitive');
  assert.match(wrap!.className, /insrc-collapse--collapsed/, 'the output is default-collapsed');
  const out = findByClass(wrap!, 'insrc-toolresult__out');
  assert.ok(out, 'the output element sits inside the collapse body');
  assert.ok(allText(out!).includes('l1\nl2\nl3\nl4'), 'the full output is present (collapsed via CSS clamp)');
  // The command must NOT be inside the collapse wrapper (it stays always-visible).
  assert.ok(!findByClass(wrap!, 'insrc-toolresult__cmd'), 'the command line is OUTSIDE the collapse (always visible)');
});

test('S001 (ux polish): a command-less tool-result renders no command line and its output', () => {
  const { reg } = makeRegistry();
  const row = reg.renderRow(reg.toViewModel({ kind: 'tool-result', turnId: 't', output: 'just output' } as TurnEvent))!;
  assert.ok(!findByClass(row, 'insrc-toolresult__cmd'), 'no command line when the command is empty');
  assert.ok(allText(row).includes('just output'), 'the output text is present');
});

// Story E20261013b2e8109f:S001 / t5 — only output long enough to fold gets the chevron.
test('tool result: a short output is drawn with no chevron and a long one folds', () => {
  const LONG = 'l1\nl2\nl3\nl4';
  for (const output of ['The file a.ts has been updated.', 'one\ntwo\nthree', '']) {
    const { reg } = makeRegistry();
    // standalone row
    const alone = reg.renderRow(reg.toViewModel({ kind: 'tool-result', turnId: 't', output } as TurnEvent))!;
    assert.equal(findByClass(alone, 'insrc-collapse'), undefined, `no fold for ${JSON.stringify(output)}`);
    assert.equal(findByClass(alone, 'insrc-collapse__chevron'), undefined);
    assert.equal(findByClass(alone, 'insrc-toolresult__out')!.textContent, output);
    // attached to its tool row
    const tool = reg.renderRow(reg.toViewModel({ kind: 'tool-call', turnId: 't', tool: 'Bash', command: 'ls', callId: 'c1' } as TurnEvent))!;
    reg.renderRow(reg.toViewModel({ kind: 'tool-result', turnId: 't', command: 'ls', output, callId: 'c1' } as TurnEvent));
    assert.equal(findByClass(tool, 'insrc-collapse'), undefined);
    assert.equal(findByClass(tool, 'insrc-toolresult__out')!.textContent, output);
  }
  for (const output of [LONG, 'x'.repeat(241)]) {
    const { reg } = makeRegistry();
    const alone = reg.renderRow(reg.toViewModel({ kind: 'tool-result', turnId: 't', output } as TurnEvent))!;
    const wrap = findByClass(alone, 'insrc-collapse');
    assert.ok(wrap && /insrc-collapse--collapsed/.test(wrap.className), 'a long output folds');
    assert.ok(findByClass(wrap!, 'insrc-toolresult__out'));
    const tool = reg.renderRow(reg.toViewModel({ kind: 'tool-call', turnId: 't', tool: 'Bash', command: 'ls', callId: 'c1' } as TurnEvent))!;
    reg.renderRow(reg.toViewModel({ kind: 'tool-result', turnId: 't', command: 'ls', output, callId: 'c1' } as TurnEvent));
    assert.ok(findByClass(tool, 'insrc-collapse'));
  }
  // The replayed row folds by the same rule, in the host and in the webview.
  assert.equal(toViewModel({ role: 'tool-result', output: 'short', at: 't' }).collapsible, false);
  assert.equal(toViewModel({ role: 'tool-result', output: LONG, at: 't' }).collapsible, true);
});

// ISSUE-b1c7c1bc: this test replaces one that rendered a 16-character assistant message. isLong()
// is false for that, so the collapse branch was unreachable and the assertion could not fail — the
// criterion read 'NEVER collapsed' while only the short case was ever proven, and long answers
// shipped collapsed for two releases. Every case below is now LONG by isLong()'s own definition
// (>3 newlines or >240 chars), and the tool case guards the other side: exempting the assistant
// must not quietly disable the collapse affordance that tool output depends on.
const LONG_LINES = 'line one\nline two\nline three\nline four\nline five';
const LONG_CHARS = 'x'.repeat(300);

test('S001 (ux polish) / ISSUE-b1c7c1bc: a LONG assistant row is NEVER default-collapsed — many lines; it has the chevron and the user can fold it', () => {
  const { reg } = makeRegistry();
  assert.ok(LONG_LINES.split('\n').length > 3, 'precondition: isLong() classifies this as long (>3 lines)');
  const row = reg.renderRow({ kind: 'assistant-text', role: 'assistant', text: LONG_LINES, collapsible: true })!;
  // It has the chevron so the user can fold it by hand, and it starts expanded.
  const wrap = findByClass(row, 'insrc-collapse')!;
  assert.ok(wrap, 'a long assistant message has the collapse control');
  assert.doesNotMatch(wrap.className, /insrc-collapse--collapsed/, 'it starts expanded');
  const chevron = findByClass(wrap, 'insrc-collapse__chevron')!;
  assert.equal(chevron.textContent, '\u25be', 'the chevron shows the expanded state');
  // One click folds it, a second opens it again; the text is in the row throughout.
  chevron.click();
  assert.match(wrap.className, /insrc-collapse--collapsed/, 'the user folded it');
  assert.equal(chevron.textContent, '\u25b8');
  chevron.click();
  assert.doesNotMatch(wrap.className, /insrc-collapse--collapsed/, 'and opened it again');
  assert.ok(mdText(row).includes('line five'), 'the whole answer renders, down to the last line');
});

test('S001 (ux polish) / ISSUE-b1c7c1bc: a LONG assistant row is NEVER default-collapsed — long single line', () => {
  const { reg } = makeRegistry();
  assert.ok(LONG_CHARS.length > 240, 'precondition: isLong() classifies this as long (>240 chars)');
  const row = reg.renderRow({ kind: 'assistant-text', role: 'assistant', text: LONG_CHARS, collapsible: true })!;
  const wrap = findByClass(row, 'insrc-collapse')!;
  assert.ok(wrap, 'a long single-line assistant message has the collapse control');
  assert.doesNotMatch(wrap.className, /insrc-collapse--collapsed/, 'it starts expanded');
  assert.ok(mdText(row).includes(LONG_CHARS), 'the full text renders');
});

test('S001 (ux polish): a short assistant row still renders in full, uncollapsed', () => {
  const { reg } = makeRegistry();
  const row = reg.renderRow({ kind: 'assistant-text', role: 'assistant', text: 'a concise answer', collapsible: true })!;
  assert.ok(!findByClass(row, 'insrc-collapse'), 'a short assistant message is not wrapped in the collapse primitive');
  assert.ok(mdText(row).includes('a concise answer'), 'the assistant text renders in full');
});

test('ISSUE-b1c7c1bc (counterpart): the assistant carve-out does NOT disable collapsing for tool rows', () => {
  const { reg } = makeRegistry();
  // Same LONG input, tool side: a long command must still collapse via the sc1 chevron. If this ever
  // goes green-by-vacuity too, the affordance has been lost rather than scoped.
  const toolRow = reg.renderRow({ kind: 'tool-command', text: LONG_LINES, collapsible: false })!;
  assert.ok(findByClass(toolRow, 'insrc-collapse'), 'a long tool command is still wrapped in the collapse primitive');
  // And a long USER row keeps collapsing — the narrowing is assistant-only, by design (see the ISSUE).
  const userRow = reg.renderRow({ kind: 'user', role: 'user', text: LONG_LINES, collapsible: true })!;
  assert.ok(findByClass(userRow, 'insrc-collapse'), 'a long user message still collapses (deliberate scope)');
});

// ---- S004 t6: the approval-card renderer -------------------------------------

test("S004 t6: the 'approval' renderer builds an icon-only approve/deny card via className/textContent", () => {
  const { reg } = makeRegistry();
  const vm = {
    kind: 'approval',
    text: 'Permission request',
    collapsible: false,
    meta: { requestId: 'perm-1', title: 'Run a shell command', detail: 'rm -rf build', toolName: 'Bash' },
  };
  const card = reg.renderRow(vm);
  assert.ok(card, 'rendered a node');
  assert.ok(card!.className.split(' ').includes('insrc-approval'), 'card carries the insrc-approval class');
  assert.equal(card!.attrs['data-request-id'], 'perm-1', 'card carries the correlation id');
  // Title + detail come from meta, via textContent (no innerHTML).
  assert.equal(findByClass(card!, 'insrc-approval__title')?.textContent, 'Run a shell command');
  assert.equal(findByClass(card!, 'insrc-approval__detail')?.textContent, 'rm -rf build');
  // Icon-only buttons: glyphs only, no text label (k6 i).
  const approve = findByClass(card!, 'insrc-approval__btn--approve')!;
  const deny = findByClass(card!, 'insrc-approval__btn--deny')!;
  assert.equal(approve.tag, 'button');
  assert.equal(deny.tag, 'button');
  assert.equal(approve.textContent, '✓', 'approve is an icon-only check');
  assert.equal(deny.textContent, '✗', 'deny is an icon-only cross');
  assert.equal(approve.attrs['aria-label'], 'approve', 'a11y label present since the button is icon-only');
  assert.equal(deny.attrs['aria-label'], 'deny');
});

test('S004 t6: card buttons invoke the registered decision sink with (requestId, decision)', () => {
  const { reg } = makeRegistry();
  const decisions: Array<[string, string]> = [];
  reg.onApprovalDecision((requestId, decision) => decisions.push([requestId, decision]));
  // S003 (ux polish) ac1: a decided card resolves + drops its buttons, so approve and deny are
  // exercised on SEPARATE cards (a real card is single-use).
  const approveCard = reg.renderRow({ kind: 'approval', text: '', collapsible: false, meta: { requestId: 'perm-9', title: 'x' } })!;
  findByClass(approveCard, 'insrc-approval__btn--approve')!.click();
  const denyCard = reg.renderRow({ kind: 'approval', text: '', collapsible: false, meta: { requestId: 'perm-9', title: 'x' } })!;
  findByClass(denyCard, 'insrc-approval__btn--deny')!.click();
  assert.deepEqual(decisions, [['perm-9', 'approve'], ['perm-9', 'deny']]);
});

// ---- S003 (dev-chat ux polish) ac1: the approval card resolves + drops its buttons on decision ----

test('S003 ac1: approving the card adds the resolved (approved) class and REMOVES the actions element', () => {
  const { reg } = makeRegistry();
  const card = reg.renderRow({ kind: 'approval', text: '', collapsible: false, meta: { requestId: 'perm-a', title: 'Run', detail: 'x' } })!;
  assert.ok(findByClass(card, 'insrc-approval__actions'), 'buttons present before the decision');
  findByClass(card, 'insrc-approval__btn--approve')!.click();
  assert.match(card.className, /insrc-approval--approved/, 'card stamped with the approved resolved class');
  assert.doesNotMatch(card.className, /insrc-approval--rejected/);
  assert.ok(!findByClass(card, 'insrc-approval__actions'), 'the actions element (buttons) is removed once decided');
});

test('S003 ac1: denying the card adds the resolved (rejected) class and REMOVES the actions element', () => {
  const { reg } = makeRegistry();
  const card = reg.renderRow({ kind: 'approval', text: '', collapsible: false, meta: { requestId: 'perm-r', title: 'Run', detail: 'x' } })!;
  findByClass(card, 'insrc-approval__btn--deny')!.click();
  assert.match(card.className, /insrc-approval--rejected/, 'card stamped with the rejected resolved class');
  assert.ok(!findByClass(card, 'insrc-approval__actions'), 'the actions element is removed on deny too');
});

// ---- S003 (dev-chat ux polish) t1: the resolved permission-outcome chip ----

test('S003 t1: toViewModel maps a live permission-outcome event and its replayed twin to the SAME vm (dual-input)', () => {
  const live: TurnEvent = { kind: 'permission-outcome', turnId: 't', toolName: 'Bash', decision: 'approved' };
  const replayed: TranscriptEntry = { role: 'permission-outcome', toolName: 'Bash', decision: 'approved', at: 't' };
  const expected = { kind: 'permission-outcome', text: 'Bash', collapsible: false, meta: { toolName: 'Bash', decision: 'approved' } };
  assert.deepEqual(toViewModel(live), expected, 'live event -> resolved-chip vm');
  assert.deepEqual(toViewModel(replayed), expected, 'replayed entry -> the identical vm');
  const reject: TranscriptEntry = { role: 'permission-outcome', toolName: 'Write', decision: 'rejected', at: 't' };
  assert.deepEqual(toViewModel(reject).meta, { toolName: 'Write', decision: 'rejected' });
});

test('S003 t1: the permission-outcome renderer draws a non-actionable tool + decided badge chip (green approved)', () => {
  const { reg, appended } = makeRegistry();
  const vm = reg.toViewModel({ kind: 'permission-outcome', turnId: 't', toolName: 'Bash', decision: 'approved' } as TurnEvent);
  const row = reg.renderRow(vm)!;
  assert.equal(row, appended[0], 'the chip self-appends via line() (like tool-result)');
  const chip = findByClass(row, 'insrc-permoutcome');
  assert.ok(chip, 'the chip is rendered');
  assert.ok(allText(row).includes('Bash'), 'the tool name is shown');
  const badge = findByClass(row, 'insrc-permoutcome__badge')!;
  assert.match(badge.className, /insrc-approval__btn--approve/, 'approved badge reuses the green approve tint');
  assert.ok(badge.textContent.includes('approved'), 'the badge reads approved');
  // Non-actionable: no buttons, no click listeners anywhere on the chip.
  assert.ok(!findByTag(row, 'button'), 'the chip has no buttons (non-actionable)');
});

test('S003 t1: a rejected permission-outcome reuses the red deny tint', () => {
  const { reg } = makeRegistry();
  const row = reg.renderRow(reg.toViewModel({ role: 'permission-outcome', toolName: 'Write', decision: 'rejected', at: 't' } as TranscriptEntry))!;
  const badge = findByClass(row, 'insrc-permoutcome__badge')!;
  assert.match(badge.className, /insrc-approval__btn--deny/, 'rejected badge reuses the red deny tint');
  assert.ok(badge.textContent.includes('rejected'), 'the badge reads rejected');
});

test('S004 t6: an approval card with no decision sink registered does not throw on click', () => {
  const { reg } = makeRegistry();
  const card = reg.renderRow({ kind: 'approval', text: '', collapsible: false, meta: { requestId: 'perm-2', title: 'y' } })!;
  assert.doesNotThrow(() => findByClass(card, 'insrc-approval__btn--approve')!.click());
});

// ---- S001 (bugfix): markdown tables + ordered lists + blockquotes (were raw pipes/text) ----

test('S001 (bugfix): marked renders GFM tables (thead/tbody/th/td), ordered lists, and blockquotes', () => {
  const { reg } = makeRegistry();
  const md = '# Title\n\n| A | B |\n|---|---|\n| 1 | 2 |\n| 3 | 4 |\n\n1. first\n2. second\n\n> a quoted line\n\ntail paragraph';
  const row = reg.renderRow({ kind: 'assistant-text', role: 'assistant', text: md, collapsible: true })!;
  const html = mdHtml(row);
  assert.match(html, /<table>[\s\S]*<thead>[\s\S]*<tbody>/, 'a real table (thead + tbody), not raw pipes');
  assert.equal((html.match(/<th[\s>]/g) ?? []).length, 2, 'two header cells');
  assert.equal((html.match(/<td[\s>]/g) ?? []).length, 4, 'four body cells (2 rows x 2 cols)');
  assert.ok(!/\| A \| B \|/.test(html), 'the raw pipe row did not leak through');
  assert.match(html, /<ol>[\s\S]*<li>first<\/li>/, 'ordered list rendered as <ol>');
  assert.match(html, /<blockquote>/, 'blockquote rendered');
});

test('S001 (bugfix): a table-only response still renders as a table (marked GFM)', () => {
  const { reg } = makeRegistry();
  const md = '| Col1 | Col2 |\n| --- | --- |\n| x | y |';
  const row = reg.renderRow({ kind: 'assistant-text', role: 'assistant', text: md, collapsible: true })!;
  assert.match(mdHtml(row), /<table>/, 'a bare table renders as <table>');
});

// ---- S004 (dev-chat ux polish): the interactive selection widget + resolved chip ----

test('S004 (ux polish): toViewModel maps a live selection-request event to the card view-model (prompt/options/multi/requestId on meta)', () => {
  const live: TurnEvent = { kind: 'selection-request', turnId: 't', requestId: 's1', prompt: 'Pick one', options: [{ id: 'a', label: 'A' }, { id: 'b', label: 'B' }] };
  assert.deepEqual(toViewModel(live), {
    kind: 'selection-request',
    text: 'Pick one',
    collapsible: false,
    meta: { prompt: 'Pick one', options: [{ id: 'a', label: 'A' }, { id: 'b', label: 'B' }], requestId: 's1', multi: false },
  });
  const multi: TurnEvent = { kind: 'selection-request', turnId: 't', requestId: 's2', prompt: 'Pick many', options: [{ id: 'x', label: 'X' }], multi: true };
  assert.equal(toViewModel(multi).meta?.['multi'], true, 'multi:true is carried on meta');
});

test('S004 (ux polish): toViewModel maps a live selection-outcome event and its replayed twin to the SAME vm (dual-input)', () => {
  const liveEv: TurnEvent = { kind: 'selection-outcome', turnId: 't', chosen: ['A', 'C'] };
  const replayed: TranscriptEntry = { role: 'selection-outcome', chosen: ['A', 'C'], at: 't' };
  const expected = { kind: 'selection-outcome', text: 'A, C', collapsible: false, meta: { chosen: ['A', 'C'] } };
  assert.deepEqual(toViewModel(liveEv), expected, 'live event -> resolved-chip vm');
  assert.deepEqual(toViewModel(replayed), expected, 'replayed entry -> the identical vm');
});

test('S004 (ux polish): the selection-request renderer draws radio controls for single-select', () => {
  const { reg } = makeRegistry();
  const vm = reg.toViewModel({ kind: 'selection-request', turnId: 't', requestId: 's1', prompt: 'Choose', options: [{ id: 'a', label: 'Alpha' }, { id: 'b', label: 'Beta' }] } as TurnEvent);
  const row = reg.renderRow(vm)!;
  const card = findByClass(row, 'insrc-select')!;
  assert.ok(card, 'the widget card is rendered');
  assert.equal(card.attrs['data-request-id'], 's1', 'the card carries the correlation id');
  assert.ok(allText(row).includes('Choose'), 'the prompt is shown');
  // Two option rows, each control is role=radio (single-select).
  const ctls: FakeNode[] = [];
  (function walk(n: FakeNode) { if (n.className.split(/\s+/).includes('insrc-select__ctl')) ctls.push(n); n.children.forEach(walk); })(row);
  assert.equal(ctls.length, 2, 'one control per option');
  assert.ok(ctls.every((c) => c.attrs['role'] === 'radio'), 'single-select uses radio controls');
  assert.ok(allText(row).includes('Alpha') && allText(row).includes('Beta'), 'both labels are shown');
});

test('S004 (ux polish): the selection-request renderer draws checkbox controls for multi-select', () => {
  const { reg } = makeRegistry();
  const vm = reg.toViewModel({ kind: 'selection-request', turnId: 't', requestId: 's2', prompt: 'Choose many', options: [{ id: 'a', label: 'A' }, { id: 'b', label: 'B' }], multi: true } as TurnEvent);
  const row = reg.renderRow(vm)!;
  const ctls: FakeNode[] = [];
  (function walk(n: FakeNode) { if (n.className.split(/\s+/).includes('insrc-select__ctl')) ctls.push(n); n.children.forEach(walk); })(row);
  assert.equal(ctls.length, 2);
  assert.ok(ctls.every((c) => c.attrs['role'] === 'checkbox'), 'multi-select uses checkbox controls');
});

test('S004 (ux polish): confirm is disabled until >=1 is chosen; a single pick posts exactly one selection-decision with the id', () => {
  const { reg } = makeRegistry();
  const posted: Array<[string, string[]]> = [];
  reg.onSelectionDecision((requestId, selected) => posted.push([requestId, selected]));
  const row = reg.renderRow(reg.toViewModel({ kind: 'selection-request', turnId: 't', requestId: 's1', prompt: 'Pick', options: [{ id: 'a', label: 'A' }, { id: 'b', label: 'B' }] } as TurnEvent))!;
  const confirm = findByClass(row, 'insrc-select__confirm')!;
  assert.equal(confirm.disabled, true, 'confirm starts disabled (nothing chosen)');
  // Clicking confirm while disabled posts nothing.
  confirm.click();
  assert.equal(posted.length, 0, 'a disabled confirm is a no-op');
  // Pick the first option, then confirm.
  const opts: FakeNode[] = [];
  (function walk(n: FakeNode) { if (n.className.split(/\s+/).includes('insrc-select__opt')) opts.push(n); n.children.forEach(walk); })(row);
  opts[0]!.click();
  assert.equal(confirm.disabled, false, 'confirm enables once an option is chosen');
  confirm.click();
  assert.deepEqual(posted, [['s1', ['a']]], 'exactly one selection-decision with the chosen id');
});

test('S004 (ux polish): single-select — picking a second option replaces the first (radio semantics)', () => {
  const { reg } = makeRegistry();
  const posted: Array<[string, string[]]> = [];
  reg.onSelectionDecision((r, s) => posted.push([r, s]));
  const row = reg.renderRow(reg.toViewModel({ kind: 'selection-request', turnId: 't', requestId: 's1', prompt: 'Pick', options: [{ id: 'a', label: 'A' }, { id: 'b', label: 'B' }] } as TurnEvent))!;
  const opts: FakeNode[] = [];
  (function walk(n: FakeNode) { if (n.className.split(/\s+/).includes('insrc-select__opt')) opts.push(n); n.children.forEach(walk); })(row);
  opts[0]!.click();
  opts[1]!.click(); // switching selection deselects the first
  findByClass(row, 'insrc-select__confirm')!.click();
  assert.deepEqual(posted, [['s1', ['b']]], 'only the last-picked id is submitted');
});

test('S004 (ux polish): multi-select — two checkboxes both submit; a zero-chosen confirm posts nothing', () => {
  const { reg } = makeRegistry();
  const posted: Array<[string, string[]]> = [];
  reg.onSelectionDecision((r, s) => posted.push([r, s]));
  const row = reg.renderRow(reg.toViewModel({ kind: 'selection-request', turnId: 't', requestId: 's2', prompt: 'Pick many', options: [{ id: 'a', label: 'A' }, { id: 'b', label: 'B' }], multi: true } as TurnEvent))!;
  const confirm = findByClass(row, 'insrc-select__confirm')!;
  // Zero chosen -> confirm disabled -> no post.
  confirm.click();
  assert.equal(posted.length, 0, 'multi confirm with zero chosen posts nothing');
  const opts: FakeNode[] = [];
  (function walk(n: FakeNode) { if (n.className.split(/\s+/).includes('insrc-select__opt')) opts.push(n); n.children.forEach(walk); })(row);
  opts[0]!.click();
  opts[1]!.click(); // multi keeps both
  confirm.click();
  assert.deepEqual(posted, [['s2', ['a', 'b']]], 'both chosen ids are submitted');
});

test('S004 (ux polish): duplicate option ids still render distinctly (keyed by index) and both are selectable', () => {
  const { reg } = makeRegistry();
  const posted: Array<[string, string[]]> = [];
  reg.onSelectionDecision((r, s) => posted.push([r, s]));
  const row = reg.renderRow(reg.toViewModel({ kind: 'selection-request', turnId: 't', requestId: 's3', prompt: 'Dup', options: [{ id: 'dup', label: 'First' }, { id: 'dup', label: 'Second' }], multi: true } as TurnEvent))!;
  const opts: FakeNode[] = [];
  (function walk(n: FakeNode) { if (n.className.split(/\s+/).includes('insrc-select__opt')) opts.push(n); n.children.forEach(walk); })(row);
  assert.equal(opts.length, 2, 'both duplicate-id options render as distinct rows');
  assert.ok(allText(row).includes('First') && allText(row).includes('Second'), 'both distinct labels render');
  opts[0]!.click();
  opts[1]!.click();
  findByClass(row, 'insrc-select__confirm')!.click();
  assert.deepEqual(posted, [['s3', ['dup', 'dup']]], 'each selected index contributes its id');
});

test('S004 (ux polish): a selection-request card with no decision sink registered does not throw on confirm', () => {
  const { reg } = makeRegistry();
  const row = reg.renderRow(reg.toViewModel({ kind: 'selection-request', turnId: 't', requestId: 's1', prompt: 'Pick', options: [{ id: 'a', label: 'A' }] } as TurnEvent))!;
  const opts: FakeNode[] = [];
  (function walk(n: FakeNode) { if (n.className.split(/\s+/).includes('insrc-select__opt')) opts.push(n); n.children.forEach(walk); })(row);
  opts[0]!.click();
  assert.doesNotThrow(() => findByClass(row, 'insrc-select__confirm')!.click());
});

test('S004 (ux polish): the selection-outcome renderer draws a non-actionable chip listing the chosen labels', () => {
  const { reg, appended } = makeRegistry();
  const vm = reg.toViewModel({ kind: 'selection-outcome', turnId: 't', chosen: ['Option A', 'Option C'] } as TurnEvent);
  const row = reg.renderRow(vm)!;
  assert.equal(row, appended[0], 'the chip self-appends via line() (like permission-outcome)');
  const chip = findByClass(row, 'insrc-selectoutcome');
  assert.ok(chip, 'the chip is rendered');
  assert.ok(allText(row).includes('Option A') && allText(row).includes('Option C'), 'the chosen labels are shown');
  // Non-actionable: no buttons anywhere on the chip.
  assert.ok(!findByTag(row, 'button'), 'the resolved chip has no controls');
});

test('S004 (ux polish): a session-restored replay renders the resolved chip; the pending selection-request card does NOT re-surface', () => {
  // On restore, the transcript carries only the resolved selection-outcome row (the live-only
  // selection-request is never persisted — markerFor maps it to null). Replaying the stored
  // transcript therefore renders the chip, never the interactive card.
  const { reg, appended } = makeRegistry();
  const transcript: TranscriptEntry[] = [
    { role: 'user', text: 'which option?', at: 't1' },
    { role: 'selection-outcome', chosen: ['A'], at: 't2' },
  ];
  transcript.forEach((x, i) => reg.appendKeyed(reg.toViewModel(x), 'r' + i));
  assert.equal(appended.length, 2, 'two rows replayed (user + resolved chip)');
  assert.ok(!appended.some((n) => findByClass(n, 'insrc-select')), 'no interactive selection card re-surfaces on replay');
  assert.ok(appended.some((n) => findByClass(n, 'insrc-selectoutcome')), 'the resolved chip is rendered');
});

// ---- ISSUE-1163888072faa9f2: one row per tool invocation + collapsible long commands ----

function countByClass(n: FakeNode, cls: string): number {
  return (n.className.split(' ').includes(cls) ? 1 : 0) + n.children.reduce((a, c) => a + countByClass(c, cls), 0);
}

test('ISSUE-1163888072faa9f2: a tool-result attaches to its tool row — the command is drawn ONCE', () => {
  const { reg, appended } = makeRegistry();
  reg.renderRow(reg.toViewModel({ kind: 'tool-call', turnId: 't', tool: 'Bash', command: 'npm test' } as TurnEvent));
  const row = reg.renderRow(reg.toViewModel({ kind: 'tool-result', turnId: 't', command: 'npm test', output: 'l1\nl2\nl3\nl4' } as TurnEvent))!;
  assert.equal(appended.length, 1, 'no second row is appended for the result');
  assert.equal(row, appended[0], 'the result returns the existing tool row');
  assert.equal(countByClass(row, 'insrc-toolrow__cmd'), 1, 'the command is rendered exactly once');
  assert.ok(!findByClass(row, 'insrc-toolresult__cmd'), 'no repeated result command line');
  const box = findByClass(row, 'insrc-toolrow')!;
  assert.match(box.className, /insrc-toolrow--result/, 'the tool row switches to the stacked result layout');
  assert.ok(findByClass(box, 'insrc-toolresult__sep'), 'a separator sits inside the tool row');
  const wrap = findByClass(box, 'insrc-collapse')!;
  assert.match(wrap.className, /insrc-collapse--collapsed/, 'the output is default-collapsed');
  assert.ok(allText(findByClass(wrap, 'insrc-toolresult__out')!).includes('l1\nl2\nl3\nl4'), 'the output sits inside the collapse');
});

test('ISSUE-1163888072faa9f2: results pair by command; a command-less result takes the oldest pending row', () => {
  const { reg, appended } = makeRegistry();
  reg.renderRow(reg.toViewModel({ kind: 'tool-call', turnId: 't', tool: 'Bash', command: 'ls' } as TurnEvent));
  reg.renderRow(reg.toViewModel({ kind: 'tool-call', turnId: 't', tool: 'Bash', command: 'pwd' } as TurnEvent));
  reg.renderRow(reg.toViewModel({ kind: 'tool-call', turnId: 't', tool: 'Read' } as TurnEvent));
  reg.renderRow(reg.toViewModel({ kind: 'tool-result', turnId: 't', command: 'pwd', output: '/w' } as TurnEvent));
  reg.renderRow(reg.toViewModel({ kind: 'tool-result', turnId: 't', command: 'ls', output: 'a b' } as TurnEvent));
  reg.renderRow(reg.toViewModel({ kind: 'tool-result', turnId: 't', output: 'file body' } as TurnEvent));
  assert.equal(appended.length, 3, 'three tool rows, no extra result rows');
  assert.ok(allText(appended[0]!).includes('a b'), 'ls output attaches to the ls row');
  assert.ok(allText(appended[1]!).includes('/w'), 'pwd output attaches to the pwd row');
  assert.ok(allText(appended[2]!).includes('file body'), 'the command-less output attaches to the Read row');
});

test('ISSUE-1163888072faa9f2: an unpaired tool-result (no pending row) still renders its standalone row', () => {
  const { reg, appended } = makeRegistry();
  reg.renderRow(reg.toViewModel({ kind: 'tool-result', turnId: 't', command: 'npm test', output: 'ok' } as TurnEvent));
  assert.equal(appended.length, 1);
  assert.ok(findByClass(appended[0]!, 'insrc-toolresult__cmd'), 'the standalone row keeps its command line');
});

test('ISSUE-1163888072faa9f2: a long command collapses via the chevron; a short one stays inline', () => {
  const { reg } = makeRegistry();
  const long = 'cd /x\necho a\necho b\necho c\necho d';
  const row = reg.renderRow(reg.toViewModel({ kind: 'tool-call', turnId: 't', tool: 'Bash', command: long } as TurnEvent))!;
  const wrap = findByClass(findByClass(row, 'insrc-toolrow')!, 'insrc-collapse');
  assert.ok(wrap && /insrc-collapse--collapsed/.test(wrap.className), 'the long command is default-collapsed');
  assert.ok(findByClass(wrap!, 'insrc-toolrow__cmd'), 'the command sits inside the collapse body');
  const short = reg.renderRow(reg.toViewModel({ kind: 'tool-call', turnId: 't', tool: 'Bash', command: 'ls' } as TurnEvent))!;
  assert.ok(!findByClass(short, 'insrc-collapse'), 'a short command is not collapsible');
});

test('ISSUE-1163888072faa9f2: a replayed tool marker + tool-result reconcile to ONE row showing the real command', () => {
  const { reg, appended } = makeRegistry();
  const transcript: TranscriptEntry[] = [
    { role: 'marker', text: 'Bash', cssClass: 'insrc-term__marker--tool', at: 't' },
    { role: 'tool-result', command: 'npm test', output: 'ok', at: 't' },
  ];
  transcript.forEach((x, i) => reg.appendKeyed(reg.toViewModel(x), 'r' + i));
  assert.equal(appended.length, 1, 'the replay draws a single tool row');
  const row = appended[0]!;
  assert.equal(countByClass(row, 'insrc-toolrow__cmd'), 1, 'one command line');
  assert.ok(allText(row).includes('npm test'), 'the real command replaces the tool-name label');
  assert.ok(!allText(row).includes('Bash'), 'the tool-name label is gone');
  assert.ok(allText(row).includes('ok'), 'the output is attached');
});

test('ISSUE-1163888072faa9f2: resetKeys drops pending tool rows so a new replay never attaches to a cleared row', () => {
  const { reg, appended } = makeRegistry();
  reg.renderRow(reg.toViewModel({ kind: 'tool-call', turnId: 't', tool: 'Bash', command: 'ls' } as TurnEvent));
  reg.resetKeys();
  reg.renderRow(reg.toViewModel({ kind: 'tool-result', turnId: 't', command: 'ls', output: 'x' } as TurnEvent));
  assert.equal(appended.length, 2, 'the result renders its own row after a reset');
});

test('ISSUE-1163888072faa9f2: an id-carrying result pairs ONLY with its call — an Edit result (no tool row) stays standalone', () => {
  const { reg, appended } = makeRegistry();
  reg.renderRow(reg.toViewModel({ kind: 'tool-call', turnId: 't', tool: 'Read', callId: 'tu-read' } as TurnEvent));
  // An Edit tool_use emits file-edit (no tool row); its command-less result arrives first.
  reg.renderRow(reg.toViewModel({ kind: 'tool-result', turnId: 't', output: 'file updated', callId: 'tu-edit' } as TurnEvent));
  reg.renderRow(reg.toViewModel({ kind: 'tool-result', turnId: 't', output: 'read body', callId: 'tu-read' } as TurnEvent));
  assert.equal(appended.length, 2, 'the Read row + a standalone Edit result row');
  assert.ok(allText(appended[0]!).includes('read body'), 'the Read output attaches to the Read row');
  assert.ok(!allText(appended[0]!).includes('file updated'), 'the Edit output does NOT attach under the Read row');
  assert.ok(allText(appended[1]!).includes('file updated'), 'the Edit output renders standalone');
});

test('ISSUE-1163888072faa9f2: a done/error marker settles pending rows so a later turn\'s result never attaches upstream', () => {
  for (const cls of ['insrc-term__marker--done', 'insrc-term__marker--error']) {
    const { reg, appended } = makeRegistry();
    reg.renderRow(reg.toViewModel({ kind: 'tool-call', turnId: 't1', tool: 'Read' } as TurnEvent)); // never answered
    reg.renderRow({ kind: 'fallback', text: 'done', cssClass: cls, collapsible: false });
    reg.renderRow(reg.toViewModel({ kind: 'tool-result', turnId: 't2', output: 'late' } as TurnEvent));
    assert.equal(appended.length, 3, `after a ${cls} marker the result draws its own row`);
    assert.ok(!allText(appended[0]!).includes('late'), 'the stale row is untouched');
  }
});

test('ISSUE-1163888072faa9f2: the stacked-result rule outranks the base .insrc-toolrow rule emitted after it', () => {
  assert.match(RENDER_REGISTRY_STYLE, /\.insrc-toolrow\.insrc-toolrow--result\{[^}]*align-items:stretch/, 'doubled-class selector wins align-items/gap');
});

test('ISSUE-1163888072faa9f2: a user row settles pending rows (cancelled turn, replay) so results never attach across turns', () => {
  const { reg, appended } = makeRegistry();
  const transcript: TranscriptEntry[] = [
    { role: 'marker', text: 'Read', cssClass: 'insrc-term__marker--tool', at: 't' }, // cancelled: no result, no done
    { role: 'user', text: 'next', at: 't' },
    { role: 'tool-result', output: 'late', at: 't' },
  ];
  transcript.forEach((x, i) => reg.appendKeyed(reg.toViewModel(x), 'r' + i));
  assert.equal(appended.length, 3, 'the result draws its own row');
  assert.ok(!allText(appended[0]!).includes('late'), 'the cancelled turn\'s row is untouched');
});

// ---- ISSUE-6a811b8a: the approval card shows its place in the queue ----

test("approval renderer: with position/total and total > 1 the card shows '1 of 3'; without them it renders exactly as before", () => {
  const { reg } = makeRegistry();
  const plain = reg.renderRow({ kind: 'approval', text: '', collapsible: false, meta: { requestId: 'p0', title: 'Run', detail: 'x' } })!;
  assert.equal(findByClass(plain, 'insrc-approval__pos'), undefined, 'no position label without position/total');
  assert.equal(findByClass(plain, 'insrc-approval__title')!.children.length, 0, 'the title is just its text, as before');
  const single = reg.renderRow({ kind: 'approval', text: '', collapsible: false, meta: { requestId: 'p1', title: 'Run', position: 1, total: 1 } })!;
  assert.equal(findByClass(single, 'insrc-approval__pos'), undefined, 'a total of 1 shows no label');
  const queued = reg.renderRow({ kind: 'approval', text: '', collapsible: false, meta: { requestId: 'p2', title: 'Run', position: 1, total: 3 } })!;
  assert.equal(findByClass(queued, 'insrc-approval__pos')?.textContent, '1 of 3');
  assert.equal(findByClass(queued, 'insrc-approval__title')?.textContent, 'Run', 'the title text is unchanged');

  // In place: a shown card gains / updates its label; an unknown id changes nothing.
  const r = reg as unknown as { approvalPosition(id: string, p: number, n: number): boolean };
  assert.equal(r.approvalPosition('p0', 1, 2), true);
  assert.equal(findByClass(plain, 'insrc-approval__pos')?.textContent, '1 of 2', 'a card posted alone gains the label when the queue grows');
  assert.equal(r.approvalPosition('p2', 1, 4), true);
  assert.equal(findByClass(queued, 'insrc-approval__pos')?.textContent, '1 of 4');
  assert.equal(r.approvalPosition('nope', 1, 9), false, 'an unknown id is ignored');
  assert.equal(findByClass(queued, 'insrc-approval__pos')?.textContent, '1 of 4', 'and changes no card');
});

// ---- Story E20261012ddc4ede1:S001 t4: the registry's paging companions ----

const assistantVm = (text: string) => ({ kind: 'assistant-text', role: 'assistant', text, collapsible: true });
const toolVm = (cmd: string) => ({ kind: 'tool-command', text: cmd, collapsible: false });
const resultVm = (cmd: string, output: string) => ({ kind: 'tool-result', text: cmd, collapsible: true, meta: { command: cmd, output } });

test('registry forgetKeysBefore drops only the r<n> keys below the index; withIsolatedPending runs a render with an empty pending-tool list and restores the live list afterwards', () => {
  const { reg, appended } = makeRegistry();
  const n3 = reg.appendKeyed(assistantVm('three'), 'r3');
  const n10 = reg.appendKeyed(assistantVm('ten'), 'r10');
  const other = reg.appendKeyed(assistantVm('other'), 'x1');
  const odd = reg.appendKeyed(assistantVm('odd'), 'r2b');
  reg.forgetKeysBefore(10);
  // r3 is forgotten: the same key renders a new node. r10 (not below), x1 and r2b (not r<n>) are kept.
  const again = reg.appendKeyed(assistantVm('three'), 'r3');
  assert.notEqual(again, n3, 'a forgotten key renders again');
  assert.equal(reg.appendKeyed(assistantVm('ten'), 'r10'), n10, 'a key at the index is kept');
  assert.equal(reg.appendKeyed(assistantVm('other'), 'x1'), other, 'a key that is not r<n> is kept');
  assert.equal(reg.appendKeyed(assistantVm('odd'), 'r2b'), odd, 'a key that only starts like r<n> is kept');
  assert.ok(n3 !== null && n3.textContent !== undefined, 'the forgotten node itself is untouched');

  // A live tool row is pending. A render inside withIsolatedPending neither sees it nor leaves its own behind.
  const live = reg.renderRow(toolVm('npm test'))!;
  const before = appended.length;
  const out = reg.withIsolatedPending(() => {
    const standalone = reg.renderRow(resultVm('npm test', 'older output'))!;
    assert.notEqual(standalone, live, 'inside: the live pending row is not visible, so the result is its own row');
    reg.renderRow(toolVm('ls')); // a pending row created inside, left unanswered
    return 'returned';
  });
  assert.equal(out, 'returned', 'the callback\'s value is returned');
  assert.equal(appended.length, before + 2, 'the isolated render appended its own two rows');
  // Afterwards the live list is back: a result for the live row attaches to it, and the one
  // created inside is gone, so its result renders standalone.
  assert.equal(reg.renderRow(resultVm('npm test', 'live output')), live, 'the live pending row is restored');
  const count = appended.length;
  const lsResult = reg.renderRow(resultVm('ls', 'x'))!;
  assert.equal(appended.length, count + 1, 'the pending row created inside did not survive');
  assert.ok(lsResult.className.includes('insrc-msg--toolresult'));

  // The live list is restored also when the render throws.
  const live2 = reg.renderRow(toolVm('make'))!;
  assert.throws(() => reg.withIsolatedPending(() => { throw new Error('boom'); }), /boom/);
  assert.equal(reg.renderRow(resultVm('make', 'done')), live2, 'restored after a throw');
});

test('registry forgetPendingIn drops the pending tool entries whose node is given, and a later result for one renders as its own row', () => {
  const { reg, appended } = makeRegistry();
  // Call ids pair a result with exactly its own tool row (an id-less result falls back to the oldest row).
  const tool = (cmd: string, callId: string) => ({ kind: 'tool-command', text: cmd, collapsible: false, meta: { callId } });
  const result = (cmd: string, callId: string) => ({ kind: 'tool-result', text: cmd, collapsible: true, meta: { command: cmd, output: `out ${cmd}`, callId } });
  const a = reg.renderRow(tool('cmd-a', 'id-a'))!;
  const b = reg.renderRow(tool('cmd-b', 'id-b'))!;
  const c = reg.renderRow(tool('cmd-c', 'id-c'))!;
  reg.forgetPendingIn([a, c]);
  const count = appended.length;
  const ra = reg.renderRow(result('cmd-a', 'id-a'))!;
  assert.notEqual(ra, a, 'the dropped entry no longer captures its result');
  assert.ok(ra.className.includes('insrc-msg--toolresult'), 'the result renders as its own row');
  assert.equal(appended.length, count + 1);
  assert.equal(reg.renderRow(result('cmd-b', 'id-b')), b, 'an entry that was not given is kept');
  const rc = reg.renderRow(result('cmd-c', 'id-c'))!;
  assert.notEqual(rc, c);
  assert.ok(rc.className.includes('insrc-msg--toolresult'));
  reg.forgetPendingIn([]); // nothing given: nothing dropped, no throw
});

// ---- Story E2026101259da3204:S001 t4: attachment chips on the user row ----

/** Every node of a tree, in document order. */
function allNodes(node: FakeNode): FakeNode[] {
  return [node, ...node.children.flatMap(allNodes)];
}

test("render registry: a user row with attachments renders a chip per attachment with textContent only, a click calls the open sink with the attachment's id, and a row without attachments renders as today", () => {
  const image = { id: '1-shot.png', name: 'shot <b>.png', kind: 'image' as const, size: 2048, path: '/d/1-shot.png' };
  const doc = { id: '2-n.pdf', name: 'né (v2).pdf', kind: 'file' as const, size: 5 * 1024 * 1024, path: '/d/2-n.pdf' };
  const tiny = { id: '3-t.txt', name: 't.txt', kind: 'file' as const, size: 12, path: '/d/3-t.txt' };
  const withFiles: TranscriptEntry = { role: 'user', text: 'look at these', at: 't', attachments: [image, doc, tiny] };

  // The view-model carries the attachments + the `at` on meta; one without them keeps the
  // pre-story shape (meta omitted entirely — no `at` key at all).
  assert.deepEqual(toViewModel(withFiles), { kind: 'user', role: 'user', text: 'look at these', collapsible: true, meta: { at: 't', attachments: [image, doc, tiny] } });
  assert.deepEqual(toViewModel({ role: 'user', text: 'hi' }), { kind: 'user', role: 'user', text: 'hi', collapsible: true });
  assert.deepEqual(toViewModel({ role: 'user', text: 'hi', attachments: [] }), { kind: 'user', role: 'user', text: 'hi', collapsible: true });

  const { reg } = makeRegistry();
  assert.deepEqual(reg.toViewModel(withFiles), toViewModel(withFiles));
  const row = reg.renderRow(toViewModel(withFiles))!;
  const bubble = findByClass(row, 'insrc-bubble')!;

  // The text, then one chip per attachment: glyph, name and size, each set as text.
  assert.equal(findByClass(bubble, 'insrc-bubble__text')!.textContent, 'look at these');
  const chips = findByClass(bubble, 'insrc-attchips')!.children;
  assert.equal(chips.length, 3);
  assert.deepEqual(chips.map((c) => c.children.map((x) => x.textContent)), [
    ['\u25a8', 'shot <b>.png', '2.0 KB'],
    ['\u25a4', 'né (v2).pdf', '5.0 MB'],
    ['\u25a4', 't.txt', '12 B'],
  ]);
  assert.match(chips[0]!.className, /insrc-attchip--image/);
  assert.match(chips[1]!.className, /insrc-attchip--file/);
  // Nothing in the row is built from markup, loads an image, or shows a path.
  for (const n of allNodes(row)) {
    assert.equal(n.innerHTML, undefined, 'no innerHTML on a user row');
    assert.notEqual(n.tag, 'img');
    assert.equal(n.attrs['src'], undefined);
    assert.ok(!(n.textContent || '').includes('/d/'), 'the stored path is not shown');
  }

  // A click names the attachment by its id; before a sink is set it does nothing.
  assert.doesNotThrow(() => chips[0]!.click());
  const opened: string[] = [];
  reg.onAttachmentOpen((id) => opened.push(id));
  chips[1]!.click();
  chips[0]!.click();
  assert.deepEqual(opened, ['2-n.pdf', '1-shot.png']);

  // Blank text with a file: the chips alone, no empty text element.
  const blank = reg.renderRow(toViewModel({ role: 'user', text: '', at: 't', attachments: [image] }))!;
  assert.equal(findByClass(blank, 'insrc-bubble__text'), undefined);
  assert.equal(findByClass(blank, 'insrc-attchips')!.children.length, 1);

  // A long message with files still collapses its text, and the chips stay outside the collapse.
  const long = reg.renderRow(toViewModel({ role: 'user', text: 'a\nb\nc\nd\ne', at: 't', attachments: [image] }))!;
  const collapse = findByClass(long, 'insrc-collapse')!;
  assert.ok(findByClass(collapse, 'insrc-bubble__text'));
  assert.equal(findByClass(collapse, 'insrc-attchips'), undefined);
  assert.ok(findByClass(long, 'insrc-attchips'));

  // A row without attachments is rendered as before: the text on the bubble, no chip row.
  const shape = (n: FakeNode): unknown => ({ tag: n.tag, className: n.className, textContent: n.textContent, children: n.children.map(shape) });
  const plain = reg.renderRow({ kind: 'user', role: 'user', text: 'hi', collapsible: true })!;
  assert.deepEqual(shape(plain), {
    tag: 'div',
    className: 'insrc-msg insrc-msg--user',
    textContent: '',
    children: [
      { tag: 'div', className: 'insrc-who insrc-who--user', textContent: '', children: [
        { tag: 'span', className: 'insrc-wholabel', textContent: 'you', children: [] },
        { tag: 'span', className: 'insrc-glyph', textContent: '\u276f', children: [] },
      ] },
      { tag: 'div', className: 'insrc-bubble insrc-bubble--user', textContent: 'hi', children: [] },
    ],
  });
  // Story e4ce70ad1ae43d31/s1: a row WITH a parseable `at` gains the time span on the same
  // who-row line (first child = left end of the right-aligned user row); `at:'t'` is invalid
  // so this still renders exactly like `plain`.
  assert.deepEqual(shape(reg.renderRow(toViewModel({ role: 'user', text: 'hi', at: 't', attachments: [] }))!), shape(plain));
  // An assistant row never shows chips, whatever its meta holds.
  const assistant = reg.renderRow({ kind: 'assistant-text', role: 'assistant', text: 'yo', collapsible: true, meta: { attachments: [image] } })!;
  assert.equal(findByClass(assistant, 'insrc-attchips'), undefined);
});

// Story E20261013b2e8109f:S001 / t4 — the diff row's view-model.
test('toViewModel: a diff row maps to the diff kind in the host and in the webview mirror', () => {
  const row: TranscriptEntry = { role: 'diff', sid: 'k-3', path: 'src/x y.ts', oldStart: 4, oldLines: 2, newStart: 4, newLines: 3, added: 1, removed: 0, lines: [' a', '+b', ' c'], at: 't' };
  const vm = toViewModel(row);
  assert.deepEqual(vm, { kind: 'diff', text: 'src/x y.ts', collapsible: false, meta: row });
  const { reg } = makeRegistry();
  assert.deepEqual(reg.toViewModel(row), vm);
  // A later version and a withdrawn one keep their fields for the renderer to act on.
  const later: TranscriptEntry = { ...row, sid: undefined, replaces: 'k-3', withdrawn: true, lines: [] } as TranscriptEntry;
  assert.deepEqual(reg.toViewModel(later), toViewModel(later));
  assert.equal((toViewModel(later).meta as { replaces: string }).replaces, 'k-3');
});

// Story E20261013b2e8109f:S001 / t5 — the diff widget.
const diffRow = (over: Record<string, unknown> = {}): TranscriptEntry =>
  ({ role: 'diff', sid: 'k-0', path: 'src/chat/a.ts', oldStart: 41, oldLines: 3, newStart: 41, newLines: 4, added: 2, removed: 1, lines: [' keep', '-old', '+new', '+more', ' tail'], at: 't', ...over }) as TranscriptEntry;
const byClassAll = (node: FakeNode, cls: string): FakeNode[] => [
  ...(node.className.split(/\s+/).includes(cls) ? [node] : []),
  ...node.children.flatMap((c) => byClassAll(c, cls)),
];
const lineOf = (n: FakeNode): string[] => [findByClass(n, 'insrc-diffw__num')!.textContent, findByClass(n, 'insrc-diffw__sign')!.textContent, findByClass(n, 'insrc-diffw__text')!.textContent];

test('diff widget: header, line numbers, signs and classes are drawn from a diff row; 8 lines show until the header or the button is used', () => {
  const { reg, appended } = makeRegistry();
  const lines = [' c1', '-gone', '+a1', '+a2', ' c2', ' c3', '+a3', ' c4', ' c5', '-g2', '+a4', '\\ No newline at end of file'];
  const box = reg.renderRow(reg.toViewModel(diffRow({ lines, added: 4, removed: 2 })))!;
  assert.equal(box, appended[0], 'the widget is built through line(), so it is appended like every saved row');
  assert.deepEqual(box.className.split(' '), ['insrc-term-diff', 'insrc-diffw']);
  // Header: chevron, glyph, path (with a title), counts.
  const head = findByClass(box, 'insrc-diffw__head')!;
  assert.equal(findByClass(head, 'insrc-diffw__chev')!.textContent, '\u25b8');
  assert.equal(findByClass(head, 'insrc-diffw__glyph')!.textContent, '\u270e');
  const path = findByClass(head, 'insrc-diffw__path')!;
  assert.equal(path.attrs['title'], 'src/chat/a.ts');
  assert.equal(path.children[0]!.tag, 'bdi');
  assert.equal(path.children[0]!.textContent, 'src/chat/a.ts');
  assert.equal(findByClass(head, 'insrc-diffw__a')!.textContent, '+4');
  assert.equal(findByClass(head, 'insrc-diffw__d')!.textContent, '\u22122');
  assert.equal(findByClass(head, 'insrc-diffw__kind'), undefined, 'an edit of an existing file has no kind label');
  // Lines: the old number for a removed line, the new number otherwise; the sign; the text without its prefix.
  const rows = byClassAll(box, 'insrc-diffw__line');
  assert.equal(rows.length, 12);
  assert.deepEqual(rows.map(lineOf), [
    ['41', '', 'c1'], ['42', '\u2212', 'gone'], ['42', '+', 'a1'], ['43', '+', 'a2'], ['44', '', 'c2'], ['45', '', 'c3'],
    ['46', '+', 'a3'], ['47', '', 'c4'], ['48', '', 'c5'], ['47', '\u2212', 'g2'], ['49', '+', 'a4'], ['', '', '\\ No newline at end of file'],
  ]);
  const kindOf = (n: FakeNode): string => /insrc-diffw__line--(add|del|ctx|note)/.exec(n.className)![1]!;
  assert.deepEqual(rows.map(kindOf), ['ctx', 'del', 'add', 'add', 'ctx', 'ctx', 'add', 'ctx', 'ctx', 'del', 'add', 'note']);
  // Folded: the lines after the first 8 carry the class the style hides.
  const more = (n: FakeNode): boolean => n.className.includes('insrc-diffw__line--more');
  assert.deepEqual(rows.map(more), [false, false, false, false, false, false, false, false, true, true, true, true]);
  const button = findByClass(box, 'insrc-diffw__more')!;
  assert.equal(button.tag, 'button');
  assert.equal(button.textContent, 'show 4 more lines');
  assert.equal(head.attrs['role'], 'button');
  // The button opens it; the header closes it again.
  button.click();
  assert.ok(box.className.split(' ').includes('insrc-diffw--open'));
  assert.equal(button.textContent, 'show less');
  assert.equal(findByClass(head, 'insrc-diffw__chev')!.textContent, '\u25be');
  head.click();
  assert.ok(!box.className.includes('insrc-diffw--open'));
  assert.equal(button.textContent, 'show 4 more lines');
  // One hidden line reads in the singular.
  const nine = makeRegistry().reg.renderRow(reg.toViewModel(diffRow({ sid: 'k-1', lines: Array.from({ length: 9 }, (_, i) => `+l${i}`) })))!;
  assert.equal(findByClass(nine, 'insrc-diffw__more')!.textContent, 'show 1 more line');
  // The style hides the folded lines and shows them when open; nothing is hidden by an inline style.
  assert.match(RENDER_REGISTRY_STYLE, /\.insrc-diffw__line--more\{display:none;\}/);
  assert.match(RENDER_REGISTRY_STYLE, /\.insrc-diffw--open \.insrc-diffw__line--more\{display:flex;\}/);
  assert.doesNotMatch(renderRegistryWebviewSource(), /\.style\./, 'the renderers set no inline style');
});

test('diff widget: 8 lines or fewer has no chevron and no button; a binary row, a new file, a deleted file and an omitted count are labelled; a row with replaces or withdrawn appends nothing', () => {
  // Exactly 8 lines: everything shows, nothing to open.
  const eight = makeRegistry();
  const small = eight.reg.renderRow(eight.reg.toViewModel(diffRow({ lines: Array.from({ length: 8 }, (_, i) => `+l${i}`) })))!;
  assert.equal(findByClass(small, 'insrc-diffw__more'), undefined);
  assert.equal(findByClass(small, 'insrc-diffw__chev')!.textContent, '');
  assert.equal(findByClass(small, 'insrc-diffw__head')!.attrs['role'], undefined);
  assert.equal(byClassAll(small, 'insrc-diffw__line--more').length, 0);

  const label = (over: Record<string, unknown>): FakeNode => {
    const r = makeRegistry();
    return r.reg.renderRow(r.reg.toViewModel(diffRow(over)))!;
  };
  assert.equal(findByClass(label({ fileState: 'new' }), 'insrc-diffw__kind')!.textContent, 'new file');
  assert.equal(findByClass(label({ fileState: 'deleted' }), 'insrc-diffw__kind')!.textContent, 'deleted');
  // A binary file: no lines, its own body text, nothing to open.
  const bin = label({ binary: true, lines: [], added: 0, removed: 0, fileState: 'new' });
  assert.equal(findByClass(bin, 'insrc-diffw__kind')!.textContent, 'binary file');
  assert.equal(findByClass(bin, 'insrc-diffw__body')!.textContent, 'binary file changed');
  assert.ok(bin.className.split(' ').includes('insrc-diffw--empty'));
  assert.equal(findByClass(bin, 'insrc-diffw__more'), undefined);
  // Lines left out of the saved row are named after the last line; the style shows the note only when open.
  const cut = label({ lines: Array.from({ length: 400 }, (_, i) => `+l${i}`), omitted: 500, added: 900 });
  assert.equal(findByClass(cut, 'insrc-diffw__omitted')!.textContent, '500 more lines not saved');
  assert.equal(findByClass(cut, 'insrc-diffw__a')!.textContent, '+900', 'the header counts the whole section');
  assert.equal(findByClass(cut, 'insrc-diffw__more')!.textContent, 'show 392 more lines');
  assert.match(RENDER_REGISTRY_STYLE, /\.insrc-diffw__omitted\{display:none;/);
  assert.match(RENDER_REGISTRY_STYLE, /\.insrc-diffw--open \.insrc-diffw__omitted\{display:block;\}/);
  assert.equal(findByClass(label({ lines: Array.from({ length: 9 }, () => '+x'), omitted: 1 }), 'insrc-diffw__omitted')!.textContent, '1 more line not saved');

  // A later version of a section and a withdrawn section draw nothing at their own place.
  const none = makeRegistry();
  assert.equal(none.reg.renderRow(none.reg.toViewModel(diffRow({ sid: undefined, replaces: 'k-0' }))), null);
  assert.equal(none.reg.renderRow(none.reg.toViewModel(diffRow({ withdrawn: true, lines: [] }))), null);
  assert.equal(none.reg.appendKeyed(none.reg.toViewModel(diffRow({ sid: undefined, replaces: 'k-0', withdrawn: true })), 'r7'), null);
  assert.deepEqual(none.appended, []);

  // redrawDiff rebuilds the widget remembered under the sid, keeps it open, hides it when withdrawn.
  const live = makeRegistry();
  const box = live.reg.renderRow(live.reg.toViewModel(diffRow({ lines: Array.from({ length: 10 }, (_, i) => `+v1 ${i}`) })))!;
  findByClass(box, 'insrc-diffw__more')!.click();
  assert.equal(live.reg.redrawDiff(diffRow({ sid: undefined, replaces: 'k-0', lines: Array.from({ length: 12 }, (_, i) => `+v2 ${i}`), added: 12 })), true);
  assert.equal(live.appended.length, 1, 'no second widget');
  assert.ok(box.className.includes('insrc-diffw--open'), 'an open widget stays open');
  assert.equal(byClassAll(box, 'insrc-diffw__line').length, 12);
  assert.equal(findByClass(box, 'insrc-diffw__text')!.textContent, 'v2 0');
  assert.equal(findByClass(box, 'insrc-diffw__a')!.textContent, '+12');
  assert.equal(byClassAll(box, 'insrc-diffw__head').length, 1, 'the old content is gone');
  assert.equal(live.reg.redrawDiff(diffRow({ sid: undefined, replaces: 'nope' })), false, 'an unknown sid changes nothing');
  assert.equal(live.reg.redrawDiff(diffRow({ sid: undefined, replaces: 'k-0', withdrawn: true, lines: [] })), true);
  assert.deepEqual(box.className.split(' '), ['insrc-term-diff', 'insrc-diffw', 'insrc-diffw--gone']);
  assert.equal(box.children.length, 0);
  assert.match(RENDER_REGISTRY_STYLE, /\.insrc-diffw--gone\{display:none;\}/);
  // The registry forgets a widget whose node the pager dropped, and every widget on a reset.
  const drop = makeRegistry();
  const gone = drop.reg.renderRow(drop.reg.toViewModel(diffRow()))!;
  drop.reg.forgetPendingIn([gone]);
  assert.equal(drop.reg.redrawDiff(diffRow({ sid: undefined, replaces: 'k-0' })), false);
  drop.reg.renderRow(drop.reg.toViewModel(diffRow()));
  drop.reg.resetKeys();
  assert.equal(drop.reg.redrawDiff(diffRow({ sid: undefined, replaces: 'k-0' })), false);
});

// Story e4ce70ad1ae43d31/s1 — the who-row time span (.insrc-when).
// whenText renders in LOCAL time (the panel shows the user's wall clock), so the expected
// string is computed from the fixture with the same local getters — timezone-independent.
const FIX_AT = '2026-11-11T04:18:13.568Z';
function expectedWhen(at: string): string {
  const d = new Date(at);
  const wd = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'][d.getDay()]!;
  const p = (n: number) => (n < 10 ? '0' : '') + n;
  return `${wd}, ${p(d.getDate())}/${p(d.getMonth() + 1)} ${p(d.getHours())}:${p(d.getMinutes())}`;
}
test('who-row shows span.insrc-when with the formatted time for a user row (span is the FIRST child — left end)', () => {
  const { reg } = makeRegistry();
  // 2026-11-11T04:18:13.568Z is a Wednesday (in UTC; the span shows local time).
  const row = reg.renderRow(reg.toViewModel({ role: 'user', text: 'hi', at: FIX_AT }))!;
  const who = findByClass(row, 'insrc-who')!;
  const when = findByClass(who, 'insrc-when')!;
  assert.equal(when.textContent, expectedWhen(FIX_AT));
  assert.equal(who.children[0]!.className, 'insrc-when', 'user row: the time is the FIRST child (left end of the right-aligned row)');
  assert.deepEqual(who.children.slice(1).map(c => c.className), ['insrc-wholabel', 'insrc-glyph'], 'the label keeps its end');
  // Host parity: the host toViewModel carries the same meta.at.
  assert.equal((toViewModel({ role: 'user', text: 'hi', at: FIX_AT }).meta as { at: string }).at, FIX_AT);
});

test('who-row shows span.insrc-when for an assistant row (span is the LAST child — right end via margin-left:auto)', () => {
  const { reg } = makeRegistry();
  const row = reg.renderRow(reg.toViewModel({ role: 'assistant', text: 'yo', at: FIX_AT }))!;
  const who = findByClass(row, 'insrc-who')!;
  const when = findByClass(who, 'insrc-when')!;
  assert.equal(when.textContent, expectedWhen(FIX_AT));
  assert.equal(who.children[who.children.length - 1]!.className, 'insrc-when', 'assistant row: the time is the LAST child (right end)');
  // Placement is CSS-driven (no inline style): the assistant who-row class pins margin-left:auto.
  assert.match(RENDER_REGISTRY_STYLE, /\.insrc-who--assistant \.insrc-when\{margin-left:auto;/);
  assert.deepEqual(who.children.slice(0, -1).map(c => c.className), ['insrc-glyph', 'insrc-wholabel'], 'the label keeps its end');
});

test('NAMED live-row test — a live user-row entry ({role:user,text,at}) via toViewModel renders span.insrc-when (webview user-row path)', () => {
  const { reg } = makeRegistry();
  // chat-panel.ts:2677 builds exactly this entry from the posted user-row message (which now carries `at`).
  const entry = { role: 'user', text: 'live prompt', attachments: undefined, at: FIX_AT } as unknown as TranscriptEntry;
  const row = reg.renderRow(reg.toViewModel(entry))!;
  const when = findByClass(findByClass(row, 'insrc-who')!, 'insrc-when')!;
  assert.equal(when.textContent, expectedWhen(FIX_AT));
});

test('NAMED live-row test — a live assistant-delta TurnEvent (no at) through the delta branch stamps at=now() and renders span.insrc-when', () => {
  const { reg } = makeRegistry();
  const before = Date.now();
  const row = reg.renderRow(reg.toViewModel({ kind: 'assistant-delta', turnId: 't', text: 'streaming' }))!;
  const after = Date.now();
  const when = findByClass(findByClass(row, 'insrc-who')!, 'insrc-when')!;
  assert.ok(when.textContent.length > 0, 'the delta branch stamped a time');
  const vm = reg.toViewModel({ kind: 'assistant-delta', turnId: 't', text: 'x' });
  const at = (vm.meta as { at: string }).at;
  const t = new Date(at).getTime();
  assert.ok(t >= before - 1000 && t <= after + 1000, `stamped at is the render time (${at})`);
});

test('invalid/empty `at` renders no span.insrc-when and the who-row markup is unchanged (fallback test)', () => {
  const { reg } = makeRegistry();
  for (const at of ['', 'not-a-date', undefined]) {
    const entry = { role: 'user', text: 'hi', at } as unknown as TranscriptEntry;
    const row = reg.renderRow(reg.toViewModel(entry))!;
    const who = findByClass(row, 'insrc-who')!;
    assert.equal(findByClass(who, 'insrc-when'), undefined, `at=${String(at)} renders no span`);
    assert.deepEqual(who.children.map(c => c.className), ['insrc-wholabel', 'insrc-glyph'], 'pre-story markup');
  }
});

test('far-future `at` (e.g. 9999-12-31) renders no span — the future-window bound (d <= now+60s) suppresses it', () => {
  const { reg } = makeRegistry();
  // `new Date('9999-12-31T00:00:00.000Z')` parses fine; only the bound catches it.
  assert.ok(!Number.isNaN(new Date('9999-12-31T00:00:00.000Z').getTime()));
  const row = reg.renderRow(reg.toViewModel({ role: 'assistant', text: 'yo', at: '9999-12-31T00:00:00.000Z' }))!;
  assert.equal(findByClass(findByClass(row, 'insrc-who')!, 'insrc-when'), undefined);
});

test('.insrc-when CSS present in RENDER_REGISTRY_STYLE, smaller than .insrc-who', () => {
  assert.match(RENDER_REGISTRY_STYLE, /\.insrc-when\{font-size:10px;opacity:\.65;/);
});

test('non-message rows (marker / tool-result / permission-outcome / diff) render no time span', () => {
  const { reg } = makeRegistry();
  const rows = [
    { role: 'marker', text: 'done', cssClass: 'insrc-term__marker--done', at: FIX_AT },
    { role: 'tool-result', command: 'ls', output: 'a', at: FIX_AT },
    { role: 'permission-outcome', toolName: 'Bash', decision: 'approved', at: FIX_AT },
    diffRow(),
  ] as unknown as TranscriptEntry[];
  for (const r of rows) {
    const row = reg.renderRow(reg.toViewModel(r))!;
    assert.equal(findByClass(row, 'insrc-when'), undefined, `${r.role} row has no time span`);
  }
});

test('parity: host toViewModel meta.at === webview toViewModel meta.at, including the delta branch', () => {
  const { reg } = makeRegistry();
  for (const s of [
    { role: 'user', text: 'hi', at: FIX_AT },
    { role: 'assistant', text: 'yo', at: FIX_AT },
  ] as TranscriptEntry[]) {
    assert.deepEqual(reg.toViewModel(s).meta, toViewModel(s).meta);
  }
  const d: TurnEvent = { kind: 'assistant-delta', turnId: 't', text: 'x' };
  const hostAt = (toViewModel(d).meta as { at: string }).at;
  const webAt = (reg.toViewModel(d).meta as { at: string }).at;
  assert.equal(typeof hostAt, 'string');
  assert.equal(typeof webAt, 'string');
  assert.ok(Math.abs(new Date(hostAt).getTime() - new Date(webAt).getTime()) < 5000, 'both mirrors stamp the delta at render time');
});

// Story c760757cc9077508/s1 — the assistant who-label is the composed run identity
// '<PROVIDER>/<model>' from setRunIdentity (the webview's echoed run-config state).
const whoLabel = (row: FakeNode): string => findByClass(findByClass(row, 'insrc-who')!, 'insrc-wholabel')!.textContent;

test('s1: msgRow assistant label composes PROVIDER/model-lowercased from setRunIdentity (per provider)', () => {
  const { reg } = makeRegistry();
  for (const [provider, model, expected] of [
    ['claude', 'opus-4.5', 'CLAUDE/opus-4.5'],
    ['codex', 'gpt-5.2', 'CODEX/gpt-5.2'],
    ['ollama', 'Qwen3.6:35B-A3B', 'OLLAMA/qwen3.6:35b-a3b'], // colons/dashes kept, only case lowered
  ] as const) {
    reg.setRunIdentity(provider, model);
    const row = reg.renderRow(reg.toViewModel({ role: 'assistant', text: 'yo', at: FIX_AT }))!;
    assert.equal(whoLabel(row), expected, `${provider}/${model}`);
  }
});

test("s1: empty model ('') is the CLI default — the label is the bare provider, no trailing '/'", () => {
  const { reg } = makeRegistry();
  reg.setRunIdentity('codex', '');
  const row = reg.renderRow(reg.toViewModel({ role: 'assistant', text: 'yo' }))!;
  assert.equal(whoLabel(row), 'CODEX');
  assert.ok(!whoLabel(row).endsWith('/'));
});

test("s1: no run identity yet ('' provider) falls back to the neutral 'assistant' — never the literal 'claude'", () => {
  const { reg } = makeRegistry();
  const row = reg.renderRow(reg.toViewModel({ role: 'assistant', text: 'yo' }))!;
  const label = whoLabel(row);
  assert.equal(label, 'assistant');
  assert.notEqual(label, 'claude');
  // Once the run-config echo lands, the next rendered row composes the real identity.
  reg.setRunIdentity('claude', 'opus-4.5');
  assert.equal(whoLabel(reg.renderRow(reg.toViewModel({ role: 'assistant', text: 'again' }))!), 'CLAUDE/opus-4.5');
});

test('s1: a session-restored replay assistant row and a live assistant-delta row render the SAME composed label (both through msgRow)', () => {
  const { reg } = makeRegistry();
  reg.setRunIdentity('codex', 'gpt-5.2');
  const replay = reg.renderRow(reg.toViewModel({ role: 'assistant', text: 'restored', at: FIX_AT }))!;
  const live = reg.renderRow(reg.toViewModel({ kind: 'assistant-delta', turnId: 't', text: 'streaming' } as TurnEvent))!;
  assert.equal(whoLabel(replay), 'CODEX/gpt-5.2');
  assert.equal(whoLabel(live), 'CODEX/gpt-5.2');
  assert.equal(whoLabel(replay), whoLabel(live));
});

test("s1: the webview source no longer contains the literal 'claude' who-label and exposes setRunIdentity", () => {
  const src = renderRegistryWebviewSource();
  assert.doesNotMatch(src, /'claude'/, 'no hardcoded claude label in the renderer');
  assert.match(src, /function setRunIdentity\(/);
  assert.match(src, /setRunIdentity:setRunIdentity/);
});

test('ISSUE-516707441b5dc636 t6: the running ticker is cleared when no live row runs, a row evicted past the 32-row bound is ended, and a session restore ends every run', () => {
  const realSet = globalThis.setInterval, realClear = globalThis.clearInterval;
  const live = new Set<number>();
  let next = 1;
  (globalThis as unknown as { setInterval: unknown }).setInterval = (() => { const id = next++; live.add(id); return id; }) as unknown;
  (globalThis as unknown as { clearInterval: unknown }).clearInterval = ((id: number) => { live.delete(id); }) as unknown;
  try {
    const { reg } = makeRegistry();
    const call = (i: number) => { const vm = reg.toViewModel({ kind: 'tool-call', turnId: 't', tool: 'Bash', command: `c${i}`, callId: `id${i}` } as TurnEvent); (vm as { meta?: Record<string, unknown> }).meta = { ...(vm as { meta?: Record<string, unknown> }).meta, live: true }; return reg.renderRow(vm)!; };
    const chipOf = (row: FakeNode) => findByClass(row, 'insrc-toolrow__status')!;
    const rows = Array.from({ length: 33 }, (_, i) => call(i));
    assert.equal(live.size, 1, 'one shared interval while rows run');
    assert.match(chipOf(rows[0]!).textContent, /no result/, 'the row evicted past the bound is ended, not left frozen as running');
    assert.match(chipOf(rows[32]!).textContent, /running/);
    reg.resetKeys(); // session-restored
    assert.equal(live.size, 0, 'a restore stops the ticker');
    const row = call(99);
    assert.equal(live.size, 1);
    reg.renderRow(reg.toViewModel({ kind: 'tool-result', turnId: 't', callId: 'id99', command: 'c99', output: 'ok' } as TurnEvent));
    assert.match(chipOf(row).textContent, /took/);
    assert.equal(live.size, 0, 'the interval is cleared once no row runs');
  } finally {
    globalThis.setInterval = realSet;
    globalThis.clearInterval = realClear;
  }
});

test('ISSUE-516707441b5dc636 t6: rendering an older page (its user and done rows) does not end a live running row, which still shows its final duration when its result pairs', () => {
  const { reg } = makeRegistry();
  const vm = reg.toViewModel({ kind: 'tool-call', turnId: 't', tool: 'Bash', command: 'sleep 60', callId: 'live1' } as TurnEvent);
  (vm as { meta?: Record<string, unknown> }).meta = { ...(vm as { meta?: Record<string, unknown> }).meta, live: true };
  const row = reg.renderRow(vm)!;
  reg.withIsolatedPending(() => {
    reg.renderRow(reg.toViewModel({ role: 'user', text: 'an older question', at: 't' } as TranscriptEntry));
    reg.renderRow({ kind: 'fallback', text: 'done', cssClass: 'insrc-term__marker--done' } as unknown as RowViewModel);
  });
  const chip = findByClass(row, 'insrc-toolrow__status')!;
  assert.match(chip.textContent, /running/, 'the page load leaves the live row running');
  reg.renderRow(reg.toViewModel({ kind: 'tool-result', turnId: 't', callId: 'live1', command: 'sleep 60', output: 'ok' } as TurnEvent));
  assert.match(chip.textContent, /took/, 'its result still ends it with the final duration');
});

test('a previewed diff or command row carries a control that asks for the whole row by its place, and a whole row carries none', () => {
  const { reg } = makeRegistry();
  const asked: number[] = [];
  reg.onExpand((i) => asked.push(i));
  const lines = [' a', '+b'];
  const preview = reg.appendKeyed(reg.toViewModel({ ...diffRow({ lines }), preview: true }), 'r41')!;
  const cmd = reg.appendKeyed(reg.toViewModel({ role: 'tool-result', command: 'ls', output: 'a', at: 't', preview: true }), 'r42')!;
  const whole = reg.appendKeyed(reg.toViewModel(diffRow({ sid: 'other', lines })), 'r43')!;
  const plain = reg.appendKeyed(reg.toViewModel({ role: 'tool-result', command: 'ls', output: 'a', at: 't' }), 'r44')!;
  assert.equal(preview.attrs['data-row'], '41');
  assert.equal(cmd.attrs['data-row'], '42');
  byClassAll(preview, 'insrc-expand')[0]!.click();
  byClassAll(cmd, 'insrc-expand')[0]!.click();
  assert.deepEqual(asked, [41, 42]);
  assert.equal(byClassAll(whole, 'insrc-expand').length + byClassAll(plain, 'insrc-expand').length, 0);
  // the host's view model and the webview's agree on a previewed command
  assert.deepEqual(toViewModel({ role: 'tool-result', command: 'ls', output: 'a', at: 't', preview: true } as TranscriptEntry), reg.toViewModel({ role: 'tool-result', command: 'ls', output: 'a', at: 't', preview: true }));
});

test('a previewed command result that pairs with its tool row still carries the show-all control', () => {
  const { reg, appended } = makeRegistry();
  const asked: number[] = [];
  reg.onExpand((i) => asked.push(i));
  const rows = [
    { role: 'marker', text: 'Bash', cssClass: 'insrc-term__marker--tool', at: 't' },
    { role: 'tool-result', command: 'npm test', output: 'ok', at: 't', preview: true },
  ];
  rows.forEach((x, i) => reg.appendKeyed(reg.toViewModel(x), 'r' + i));
  assert.equal(appended.length, 1, 'one row');
  assert.equal(appended[0]!.attrs['data-row'], '1');
  byClassAll(appended[0]!, 'insrc-expand')[0]!.click();
  assert.deepEqual(asked, [1]);
});

test('a diff row of a file with a patch over 16 MB carries an open-diff control that asks for the diff view, not for the row', () => {
  const { reg } = makeRegistry();
  const expanded: number[] = [];
  const opened: number[] = [];
  reg.onExpand((i) => expanded.push(i));
  reg.onOpenDiff((i) => opened.push(i));
  const big = { fileDiffBytes: 17 * 1024 * 1024, oldBlob: 'a'.repeat(40), newBlob: 'b'.repeat(40) };
  const node = reg.appendKeyed(reg.toViewModel({ ...diffRow({ lines: [' a', '+b'] }), preview: true, ...big }), 'r7')!;
  const button = byClassAll(node, 'insrc-expand')[0]!;
  assert.equal(button.textContent, '\u2197', 'an icon only');
  assert.equal(button.attrs['aria-label'], 'Open this diff in the diff view');
  button.click();
  assert.deepEqual([opened, expanded], [[7], []]);
  // a smaller patch, or a row without the ids, keeps the show-all control
  const small = reg.appendKeyed(reg.toViewModel({ ...diffRow({ sid: 's', lines: [' a'] }), preview: true, ...big, fileDiffBytes: 1000 }), 'r8')!;
  const old = reg.appendKeyed(reg.toViewModel({ ...diffRow({ sid: 'o', lines: [' a'] }), preview: true, fileDiffBytes: 17 * 1024 * 1024 }), 'r9')!;
  assert.equal(byClassAll(small, 'insrc-expand')[0]!.attrs['aria-label'], 'Show the whole row');
  assert.equal(byClassAll(old, 'insrc-expand')[0]!.textContent, '\u2922', 'an icon only');
});

test('the open-diff control is on a replayed diff without a preview (only its counts are kept), on a live one, and on a live one after it is redrawn', () => {
  const { reg } = makeRegistry();
  const opened: number[] = [];
  reg.onOpenDiff((i) => opened.push(i));
  const big = { fileDiffBytes: 67108864, oldBlob: 'a'.repeat(40), newBlob: 'b'.repeat(40), omitted: 10000, lines: [] as string[] };
  // replayed: a counts-only row is not a preview, and still has its place
  const replayed = reg.appendKeyed(reg.toViewModel({ ...diffRow({ sid: 'p' }), ...big }), 'r3')!;
  byClassAll(replayed, 'insrc-expand')[0]!.click();
  // live: the row arrives with its place, and a later version redraws the same widget
  const live = reg.renderRow(reg.toViewModel({ ...diffRow({ sid: 'q' }), ...big, rowIndex: 5 }))!;
  byClassAll(live, 'insrc-expand')[0]!.click();
  assert.equal(reg.redrawDiff({ ...diffRow({ sid: undefined, replaces: 'q' }), ...big, rowIndex: 9 }), true);
  const buttons = byClassAll(live, 'insrc-expand');
  assert.equal(buttons.length, 1);
  buttons[0]!.click();
  assert.deepEqual(opened, [3, 5, 5]);
  // a section that shrank below the limit has no control after the redraw
  reg.redrawDiff({ ...diffRow({ sid: undefined, replaces: 'q' }), fileDiffBytes: 100, oldBlob: big.oldBlob, newBlob: big.newBlob, rowIndex: 9 });
  assert.equal(byClassAll(live, 'insrc-expand').length, 0);
});

test('a diff of a file with a patch over 16 MB keeps only its first lines in the chat and has no control that shows more of them inline', () => {
  const { reg } = makeRegistry();
  const lines = Array.from({ length: 30 }, (_, i) => `+line ${i}`);
  const big = { fileDiffBytes: 67108864, oldBlob: 'a'.repeat(40), newBlob: 'b'.repeat(40) };
  const node = reg.appendKeyed(reg.toViewModel({ ...diffRow({ sid: 'z', lines }), ...big }), 'r2')!;
  assert.equal(byClassAll(node, 'insrc-diffw__line').length, 8, 'the first 8 lines only');
  assert.equal(byClassAll(node, 'insrc-diffw__more').length, 0, 'no show-more button');
  assert.equal(byClassAll(node, 'insrc-expand').map((b) => b.attrs['aria-label']).join(), 'Open this diff in the diff view');
  // the header does not toggle anything either
  const head = byClassAll(node, 'insrc-diffw__head')[0]!;
  head.click();
  assert.equal(byClassAll(node, 'insrc-diffw__line').length, 8);
  // a diff under the limit still expands inline as before
  const small = reg.appendKeyed(reg.toViewModel(diffRow({ sid: 'y', lines })), 'r3')!;
  assert.equal(byClassAll(small, 'insrc-diffw__more').length, 1);
});

test('a short diff restored from the history gets the open-diff control when a later version of it grows over 16 MB', () => {
  const { reg } = makeRegistry();
  const opened: number[] = [];
  reg.onOpenDiff((i) => opened.push(i));
  const small = reg.appendKeyed(reg.toViewModel(diffRow({ sid: 'g', lines: [' a', '+b'] })), 'r12')!;
  assert.equal(byClassAll(small, 'insrc-expand').length, 0, 'short: no control');
  const big = { fileDiffBytes: 20 * 1024 * 1024, oldBlob: 'a'.repeat(40), newBlob: 'b'.repeat(40) };
  assert.equal(reg.redrawDiff({ ...diffRow({ sid: undefined, replaces: 'g', lines: [' a', '+b', '+c'] }), ...big }), true);
  const buttons = byClassAll(small, 'insrc-expand');
  assert.equal(buttons.length, 1, 'it grew: the control appears');
  buttons[0]!.click();
  assert.deepEqual(opened, [12]);
});

test('an expanded row is drawn as the chat draws it: a diff with every line in the themed widget, a command result unfolded', () => {
  const { reg } = makeRegistry();
  const lines = Array.from({ length: 30 }, (_, i) => `+line ${i}`);
  const diffNode = reg.expanded(diffRow({ sid: 'e', lines }))!;
  assert.equal(byClassAll(diffNode, 'insrc-diffw__line').length, 30, 'every line');
  assert.ok(diffNode.className.includes('insrc-diffw'), 'the diff widget class');
  const long = Array.from({ length: 40 }, (_, i) => `out ${i}`).join('\n');
  const result = reg.expanded({ role: 'tool-result', command: 'ls', output: long, at: 't' } as never)!;
  assert.equal(byClassAll(result, 'insrc-toolresult__out').length, 1);
  assert.equal(result.className.includes('collapsed'), false);
  assert.equal(byClassAll(result, 'insrc-collapsed').length + byClassAll(result, 'insrc-collapse--collapsed').length, 0, 'the output is not folded');
  assert.equal(byClassAll(result, 'insrc-expand').length, 0, 'it carries no show-all control itself');
});

test('pressing the row\'s own button twice opens its expansion and then closes it, through the real expander', () => {
  type N = FakeNode & { querySelector(sel: string): N | null; insertBefore(n: N, ref: N | null): void; nextSibling: N | null };
  const find = (n: FakeNode, want: (x: FakeNode) => boolean): N | null => {
    for (const c of n.children) { if (want(c)) return c as N; const hit = find(c, want); if (hit) return hit; }
    return null;
  };
  const make = (tag: string): N => {
    const n = makeNode(tag) as N;
    n.querySelector = (sel: string) => sel === '.insrc-expand'
      ? find(n, (x) => x.className === 'insrc-expand')
      : find(n, (x) => `[data-row="${x.attrs['data-row']}"]` === sel);
    n.insertBefore = (c: N, ref: N | null) => { c.parentNode = n; n.children.splice(ref ? n.children.indexOf(ref) : n.children.length, 0, c); };
    Object.defineProperty(n, 'nextSibling', { get: () => { const p = n.parentNode; return p ? ((p.children[p.children.indexOf(n) + 1] as N | undefined) ?? null) : null; } });
    return n;
  };
  const document = { createElement: (tag: string) => make(tag) };
  const host = make('div');
  const line = (s: string, cls?: string): N => { const d = make('div'); if (cls) d.className = cls; d.textContent = s; host.appendChild(d); return d; };
  const reg = (eval(`(${renderRegistryWebviewSource()})`) as (doc: unknown, line: unknown) => Registry & { expanded(row: unknown): FakeNode | null })(document, line);
  const expander = (new Function('document', `return (${rowExpandWebviewSource()});`)(document) as (h: N, r: () => unknown) => { show(m: unknown): void; toggle(i: number, ask: (j: number) => void): void })(host, () => reg);
  const asked: number[] = [];
  // the wiring the panel's page uses
  reg.onExpand((i) => expander.toggle(i, (j) => asked.push(j)));
  const lines = Array.from({ length: 30 }, (_, i) => `+line ${i}`);
  const row = reg.appendKeyed(reg.toViewModel({ ...diffRow({ sid: 'p', lines: lines.slice(0, 5) }), preview: true }), 'r4')!;
  const button = byClassAll(row, 'insrc-expand')[0]!;
  assert.equal(button.textContent, '\u2922');
  button.click(); // first press: asks the host for the whole row
  assert.deepEqual(asked, [4]);
  expander.show({ rowIndex: 4, row: { ...diffRow({ sid: 'p', lines }) } }); // the host's answer
  assert.ok(find(host, (x) => x.className.startsWith('insrc-expanded')), 'the expansion is there');
  assert.equal(button.textContent, '\u2921', 'the button shows it is open');
  button.click(); // second press: closes it, asks nothing
  assert.deepEqual(asked, [4], 'the host is not asked again');
  assert.equal(find(host, (x) => x.className.startsWith('insrc-expanded')), null, 'the expansion is gone');
  assert.equal(button.textContent, '\u2922', 'the button is as before');
  button.click(); // and a third press asks again
  assert.deepEqual(asked, [4, 4]);
});
