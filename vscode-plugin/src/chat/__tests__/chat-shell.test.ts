/**
 * Story E20261012ddc4ede1:S001 — the chat shell's one inline script, run for real.
 *
 * The other shell tests pin the script's text. This one executes the script the host renders,
 * against the shared fake DOM, and drives it with the messages the host posts, so the pager, the
 * registry and the message handler are exercised together as the webview runs them.
 *
 *   npx tsx --test src/chat/__tests__/chat-shell.test.ts
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { runInNewContext } from 'node:vm';
import { createHash } from 'node:crypto';
import { marked } from 'marked';
import { createChatPanelHost, type ChatPanelChannel, type ChatPanelHostDeps } from '../chat-panel.js';
import { createInMemoryChatSessionStore } from '../session-store.js';
import type { ProviderRegistry, StreamAdapter } from '../cli-adapter.js';
import type { TurnEvent } from '../stream-events.js';
import { createAttachmentStore } from '../attachment-store.js';
import { allOf, bodyStub, fire, textNode, textOf, type BodyStub } from './fake-dom.js';
import { fakeAttachmentFs } from './fake-attachment-fs.js';
import { PROVIDER_ICON_SVGS } from '../provider-icons.js';
import { waitFor } from './fixtures.js';

export const ROW_PX = 10;
const VIEW_PX = 100;

type Stub = BodyStub & Record<string, unknown>;

/** The shell script running in its own context over fake elements; `msg` delivers a host message. */
export interface Shell {
  term: BodyStub;
  bar: BodyStub;
  sent: Array<Record<string, unknown>>;
  msg: (payload: Record<string, unknown>) => void;
  maxTop: () => number;
  /** The rendered document. */
  html: string;
  /** The fake element the script got for an id. */
  el: (id: string) => BodyStub;
  /** The script context's document, so a test can set activeElement. */
  doc: Record<string, unknown>;
  /** Runs every interval the script set (its countdown tick). */
  tickIntervals: () => void;
}
/** `attach` gives the host its attachment seams, so the shell has the attach controls. */
export function runShell(opts: { attach?: boolean | undefined; queue?: boolean | undefined; clock?: { t: number } | undefined; store?: ReturnType<typeof createInMemoryChatSessionStore> | undefined; channel?: ChatPanelChannel | undefined; catalog?: unknown; hostDeps?: Partial<ChatPanelHostDeps> | undefined } = {}): Shell {
  let html = '';
  const inner: ChatPanelChannel = opts.channel ?? { setHtml: (h) => { html = h; }, postMessage: () => {}, onMessage: () => {}, onDidDispose: () => {}, reveal: () => {}, dispose: () => {} };
  // keep runShell's own html snapshot in sync when a caller supplies the channel
  const channel: ChatPanelChannel = opts.channel !== undefined ? { ...inner, setHtml: (h) => { html = h; inner.setHtml(h); } } : inner;
  const adapter: StreamAdapter = { async *run(): AsyncIterable<TurnEvent> {}, cancel: () => {}, decide: () => {}, capabilities: { resume: true } };
  const providers: ProviderRegistry = { available: ['claude'], get: () => adapter };
  createChatPanelHost({
    createPanel: () => channel,
    providers,
    store: opts.store ?? createInMemoryChatSessionStore(),
    cwd: () => '/repo',
    genNonce: () => 'N',
    // Epic E20261014613abdb3 Story S002: a queue, so the shell has the outbox (the worker is inert here).
    ...(opts.queue === true
      ? { queue: () => ({ submit: () => ({ ok: false as const, reason: 'unavailable' as const, note: '' }), onChange: () => ({ dispose: () => {} }), liveSessionIds: () => new Set<string>(), running: () => false, act: () => ({ ok: true as const }), dispose: () => {} }) }
      : {}),
    ...(opts.attach === true
      ? { attachments: { store: createAttachmentStore({ root: '/att', fs: fakeAttachmentFs().fs }), pickFiles: async () => [], open: () => {} } }
      : {}),
    ...opts.hostDeps,
  }).open();
  const script = html.slice(html.indexOf('>', html.indexOf('<script nonce=')) + 1, html.lastIndexOf('</script>'));

  // What the shell touches beyond the shared fake DOM's surface, as inert stand-ins.
  const dress = (e: BodyStub): Stub => {
    const s = e as Stub;
    const query = e.querySelector.bind(e);
    const labels = new Map<string, BodyStub>();
    e.querySelector = (sel: string) => {
      if (!['.lbl', '.sub', '.pane-h'].includes(sel)) return query(sel);
      if (!labels.has(sel)) labels.set(sel, bodyStub('span'));
      return labels.get(sel)!;
    };
    s['options'] = [];
    s['dataset'] = {};
    s['remove'] = () => {};
    // Records how it was last focused, so a test can tell a scrolling focus from a non-scrolling one.
    s['focus'] = (opts?: unknown) => { s['focusedWith'] = opts ?? 'scroll'; };
    s['removeAttribute'] = () => {};
    const classes = new Set<string>();
    s['classList'] = { add: (c: string) => classes.add(c), remove: (c: string) => classes.delete(c), toggle: (c: string) => { if (classes.has(c)) classes.delete(c); else classes.add(c); }, contains: (c: string) => classes.has(c) };
    return s;
  };
  const byId = new Map<string, Stub>();
  const getElementById = (id: string): Stub => {
    let e = byId.get(id);
    if (e === undefined) {
      e = dress(bodyStub(id === 'insrc-input' ? 'textarea' : 'div', id));
      // The progress widget's label is one stable element, so the test can read what the page set on it.
      const label = id === 'insrc-progress' ? dress(bodyStub('span')) : undefined;
      const ptext = id === 'insrc-progress' ? dress(bodyStub('span')) : undefined;
      e['querySelector'] = (sel: string) => (label !== undefined && sel === '.plabel' ? label : ptext !== undefined && sel === '.ptext' ? ptext : dress(bodyStub('span')));
      if (id === 'insrc-catalog' && opts.catalog !== undefined) e.setAttribute('data-catalog', JSON.stringify(opts.catalog));
      byId.set(id, e);
    }
    return e;
  };
  // The transcript element: its height follows its rows, and scrollTop is clamped as a browser's is.
  const term = getElementById('insrc-term');
  term.clientHeight = VIEW_PX;
  let top = 0;
  const maxTop = (): number => Math.max(0, term.children.length * ROW_PX - VIEW_PX);
  Object.defineProperty(term, 'scrollHeight', { get: () => term.children.length * ROW_PX });
  Object.defineProperty(term, 'scrollTop', { get: () => Math.min(top, maxTop()), set: (v: number) => { top = Math.max(0, Math.min(v, maxTop())); } });

  const sent: Array<Record<string, unknown>> = [];
  const listeners: Array<(e: unknown) => void> = [];
  const intervals: Array<() => void> = [];
  const context: Record<string, unknown> = {
    window: { addEventListener: (type: string, l: (e: unknown) => void) => { if (type === 'message') listeners.push(l); } },
    document: { getElementById, createElement: (tag: string) => dress(bodyStub(tag)), createTextNode: (t: string) => textNode(t), addEventListener: () => {} },
    // Messages cross from the script's context; copy them into this one so they compare by value.
    acquireVsCodeApi: () => ({ postMessage: (m: { payload: unknown }) => { sent.push(JSON.parse(JSON.stringify(m.payload)) as Record<string, unknown>); } }),
    marked,
    setTimeout, clearTimeout,
    setInterval: (fn: () => void) => { intervals.push(fn); return intervals.length; }, clearInterval: () => {},
    Date: opts.clock !== undefined ? { now: () => opts.clock!.t } : Date,
    // Reads a pasted file at once: the test's file carries the data: URL it would produce.
    FileReader: class {
      result = '';
      onload: (() => void) | undefined;
      readAsDataURL(f: { dataUrl: string }): void { this.result = f.dataUrl; this.onload?.(); }
    },
  };
  runInNewContext(script, context);
  const msg = (payload: Record<string, unknown>): void => { for (const l of listeners) l({ data: { v: 1, payload } }); };
  return { term, bar: getElementById('insrc-older'), sent, msg, maxTop, html, el: getElementById, doc: context.document as Record<string, unknown>, tickIntervals: () => { for (const f of intervals) f(); } };
}

/** Stored rows [from, to): a user row at every multiple of 20, assistant rows between. */
const rows = (from: number, to: number): Array<Record<string, unknown>> =>
  Array.from({ length: to - from }, (_, k) => { const i = from + k; return i % 20 === 0 ? { role: 'user', text: `q${i}`, at: 't' } : { role: 'assistant', text: `a${i}`, at: 't' }; });

test('the shell script runs: a windowed restore shows one page at the bottom with the bar, a page request round-trips and keeps the reader\'s place, a live row does not move a reader who scrolled up, and an old-style restore still works', () => {
  const v = runShell();
  assert.ok(v.sent.some((m) => m['type'] === 'ready'), 'the script ran to the end and announced itself');

  // A long chat opens: one page of rows, at the bottom, with the bar naming the older rows.
  v.msg({ type: 'session-restored', sessionId: 's1', transcript: rows(900, 1000), firstIndex: 900, total: 1000, mode: 'manual' });
  assert.equal(v.term.children.length, 100);
  assert.equal(v.term.scrollTop, v.maxTop(), 'the view ends at the bottom');
  assert.match(v.bar.textContent, /Load earlier messages \(900 older\)/);

  // The reader asks for earlier rows: one request for the first held index.
  fire(v.bar, 'click');
  assert.deepEqual(v.sent.at(-1), { type: 'load-older', sessionId: 's1', before: 900 });
  v.term.scrollTop = 0;
  v.msg({ type: 'transcript-page', sessionId: 's1', before: 900, firstIndex: 800, rows: rows(800, 900), total: 1000 });
  assert.equal(v.term.children.length, 200, 'the page is in the view');
  assert.equal(v.term.scrollTop, 100 * ROW_PX, 'the view moved by the height added: the reader\'s place is kept');
  assert.match(v.bar.textContent, /\(800 older\)/);

  // A page nobody asked for (another session) changes nothing.
  v.msg({ type: 'transcript-page', sessionId: 'other', before: 800, firstIndex: 700, rows: rows(700, 800), total: 1000 });
  assert.equal(v.term.children.length, 200);

  // The reader is up in older rows while a turn streams: rows are added, the view stays put.
  v.msg({ type: 'user-row', text: 'next question', key: 'r1000', rowIndex: 1000 });
  v.msg({ type: 'turn-event', event: { kind: 'assistant-delta', turnId: 't9', text: 'an answer' }, rowIndex: 1001 });
  v.msg({ type: 'turn-event', event: { kind: 'status', turnId: 't9', phase: 'thinking' } });
  assert.equal(v.term.children.length, 202);
  assert.equal(v.term.scrollTop, 100 * ROW_PX, 'a new row does not pull the reader down');

  // Back at the bottom, the next row is followed.
  v.term.scrollTop = v.maxTop();
  v.msg({ type: 'turn-event', event: { kind: 'assistant-delta', turnId: 't9', text: 'more' }, rowIndex: 1002 });
  assert.equal(v.term.scrollTop, v.maxTop(), 'at the bottom, the view follows');

  // A restore that carries the whole transcript and no index (the shape before paging) still works,
  // and a short one shows no bar.
  v.msg({ type: 'session-restored', sessionId: 's3', transcript: rows(0, 40) });
  assert.equal(v.term.children.length, 40);
  assert.equal(v.bar.style['display'], 'none');
  assert.equal(v.term.scrollTop, v.maxTop());
});

test('the shell script bounds the view of a long active session: rows past the limit are trimmed at the bottom and come back on request', () => {
  const v = runShell();
  v.msg({ type: 'session-restored', sessionId: 's1', transcript: [], firstIndex: 0, total: 0 });
  assert.equal(v.bar.style['display'], 'none');
  // 320 live rows in turns of 20, the reader at the bottom throughout.
  for (let i = 0; i < 320; i++) {
    if (i % 20 === 0) v.msg({ type: 'user-row', text: `q${i}`, key: `r${i}`, rowIndex: i });
    else v.msg({ type: 'turn-event', event: { kind: 'assistant-delta', turnId: 't', text: `a${i}` }, rowIndex: i });
  }
  assert.ok(v.term.children.length <= 300, `the view is bounded (${v.term.children.length} rows held)`);
  assert.ok(v.term.children.length >= 200);
  assert.equal(v.term.scrollTop, v.maxTop(), 'still at the bottom');
  const older = Number(/\((\d+) older\)/.exec(v.bar.textContent)?.[1]);
  assert.ok(older > 0 && older % 20 === 0, 'the bar names the trimmed rows, cut at a turn start');
  assert.equal(v.term.children.length, 320 - older);
  // The trimmed rows come back through a page request.
  fire(v.bar, 'click');
  assert.deepEqual(v.sent.at(-1), { type: 'load-older', sessionId: 's1', before: older });
  v.msg({ type: 'transcript-page', sessionId: 's1', before: older, firstIndex: 0, rows: rows(0, older), total: 320 });
  assert.equal(v.term.children.length, 320);
  assert.equal(v.bar.style['display'], 'none');
});

// ---- Story E2026101259da3204:S001 t7: the attach button, the chips and the paste ----

export const ofType = (v: Shell, type: string): Array<Record<string, unknown>> => v.sent.filter((m) => m['type'] === type);
const byClass = (root: BodyStub, cls: string): BodyStub[] => allOf(root).filter((n) => n.className.split(/\s+/).includes(cls));
/** A paste event over clipboard items; counts preventDefault calls. */
function pasteEvent(items: Array<{ kind: string; type: string; file?: { type: string; name: string; dataUrl: string } | undefined }>): { event: Record<string, unknown>; prevented: () => number } {
  let prevented = 0;
  return {
    prevented: () => prevented,
    event: {
      clipboardData: {
        items: items.map((i) => ({ kind: i.kind, type: i.type, getAsFile: () => i.file ?? null })),
        files: items.filter((i) => i.file).map((i) => i.file),
        types: [...new Set(items.map((i) => (i.kind === 'file' ? 'Files' : i.type)))],
      },
      preventDefault: () => { prevented++; },
    },
  };
}
const PNG_URL = 'data:image/png;base64,iVBORw0KGgo=';

test('shell script: the attach button posts pick-attachments, an image paste posts attach-image with its base64 and is prevented, a text paste is untouched, chips render from attachments-pending with a remove control, and a blank box with chips submits', () => {
  const v = runShell({ attach: true });
  v.msg({ type: 'session-restored', sessionId: 's1', transcript: [], firstIndex: 0, total: 0, mode: 'manual' });
  v.msg({ type: 'attachments-pending', sessionId: 's1', items: [] });
  const box = v.el('insrc-input');
  const bar = v.el('insrc-attachments');
  const list = v.el('insrc-attlist');
  const send = v.el('insrc-prompt');
  assert.equal((bar as unknown as { hidden: boolean }).hidden, true, 'no chips: the row is hidden');

  // A blank box with no chips does not submit.
  box.value = '   ';
  fire(send, 'click');
  assert.deepEqual(ofType(v, 'submit-turn'), []);

  // The attach button asks the host for its file dialog.
  fire(v.el('insrc-attach'), 'click');
  assert.deepEqual(ofType(v, 'pick-attachments'), [{ type: 'pick-attachments' }]);

  // A paste with an image: read here, sent as base64 with its mime, and the paste is prevented.
  const image = pasteEvent([
    { kind: 'string', type: 'text/plain' },
    { kind: 'file', type: 'image/png', file: { type: 'image/png', name: 'image.png', dataUrl: PNG_URL } },
  ]);
  fire(box, 'paste', image.event);
  assert.deepEqual(ofType(v, 'attach-image'), [{ type: 'attach-image', mime: 'image/png', dataBase64: 'iVBORw0KGgo=', name: 'image.png', clientId: 'p1' }]);
  assert.equal(image.prevented(), 1);
  // Two images in one paste: one message each, with their own client ids.
  const two = pasteEvent([
    { kind: 'file', type: 'image/jpeg', file: { type: 'image/jpeg', name: '', dataUrl: 'data:image/jpeg;base64,AAAA' } },
    { kind: 'file', type: 'image/gif', file: { type: 'image/gif', name: 'b.gif', dataUrl: 'data:image/gif;base64,BBBB' } },
  ]);
  fire(box, 'paste', two.event);
  assert.deepEqual(ofType(v, 'attach-image').slice(1).map((m) => [m['mime'], m['dataBase64'], m['name'], m['clientId']]), [['image/jpeg', 'AAAA', '', 'p2'], ['image/gif', 'BBBB', 'b.gif', 'p3']]);
  assert.equal(two.prevented(), 1);

  // A paste with no image is left to the browser: text, a non-image file, or no clipboard at all.
  const sentBefore = v.sent.length;
  const text = pasteEvent([{ kind: 'string', type: 'text/plain' }, { kind: 'string', type: 'text/html' }]);
  fire(box, 'paste', text.event);
  assert.equal(v.el('insrc-atterr').textContent, '', 'a text paste says nothing');
  const pdf = pasteEvent([{ kind: 'file', type: 'application/pdf', file: { type: 'application/pdf', name: 'a.pdf', dataUrl: 'data:application/pdf;base64,CCCC' } }]);
  fire(box, 'paste', pdf.event);
  assert.doesNotThrow(() => fire(box, 'paste', { preventDefault: () => { throw new Error('must not be prevented'); } }));
  assert.equal(text.prevented() + pdf.prevented(), 0);
  assert.equal(v.sent.length, sentBefore);
  const errLine = v.el('insrc-atterr') as BodyStub & { hidden?: boolean };
  assert.equal(errLine.textContent, 'The clipboard gave this panel no image to paste (it offered: Files).', 'a file that is not an image is named as such');
  // An image offered only as a file (not as an item) is attached too.
  let filePrevented = 0;
  fire(box, 'paste', { clipboardData: { items: [], files: [{ type: 'image/png', name: 'f.png', dataUrl: 'data:image/png;base64,FFFF' }], types: ['Files'] }, preventDefault: () => { filePrevented++; } });
  assert.deepEqual(ofType(v, 'attach-image').at(-1), { type: 'attach-image', mime: 'image/png', dataBase64: 'FFFF', name: 'f.png', clientId: 'p4' });
  assert.equal(filePrevented, 1);
  // A paste with neither text nor an image says what the clipboard offered, and is not prevented.
  fire(box, 'paste', { clipboardData: { items: [], files: [], types: ['application/x-thing'] }, preventDefault: () => { throw new Error('must not be prevented'); } });
  assert.equal(errLine.textContent, 'The clipboard gave this panel no image to paste (it offered: application/x-thing).');
  assert.equal(errLine.hidden, false);
  fire(box, 'paste', { clipboardData: { items: [], files: [], types: [] }, preventDefault: () => {} });
  assert.equal(errLine.textContent, 'The clipboard gave this panel no image to paste (it offered: nothing).');

  // The host's list is drawn as chips: thumbnail or glyph, name, size and a remove control.
  v.msg({
    type: 'attachments-pending',
    sessionId: 's1',
    items: [
      { id: '1-image.png', name: 'image.png', kind: 'image', size: 2048, clientId: 'p1' },
      { id: '2-notes.txt', name: 'notes <b>.txt', kind: 'file', size: 12 },
      { id: '3-old.png', name: 'old.png', kind: 'image', size: 3 * 1024 * 1024, clientId: 'gone' },
    ],
  });
  assert.equal((bar as unknown as { hidden: boolean }).hidden, false);
  assert.equal(list.children.length, 3);
  const [first, second, third] = list.children as [BodyStub, BodyStub, BodyStub];
  // The pasted image shows the thumbnail the webview kept; the others a glyph. No path is involved.
  assert.equal(first.children[0]!.tagName, 'img');
  assert.equal((first.children[0] as unknown as { src: string }).src, PNG_URL);
  assert.deepEqual(first.children.slice(1).map((c) => c.textContent), ['image.png', '2.0 KB', '×']);
  assert.deepEqual(second.children.map((c) => c.textContent), ['▤', 'notes <b>.txt', '12 B', '×']);
  assert.deepEqual(third.children.map((c) => c.textContent), ['▨', 'old.png', '3.0 MB', '×']);
  for (const n of allOf(bar)) assert.ok(!n.writes.some((w) => w.prop === 'innerHTML'), 'chips are built with textContent');
  const remove = byClass(second, 'attchip__x')[0]!;
  assert.equal(remove.attrs['role'], 'button');
  assert.equal(remove.attrs['aria-label'], 'remove notes <b>.txt');
  fire(remove, 'click');
  assert.deepEqual(ofType(v, 'remove-attachment'), [{ type: 'remove-attachment', attachmentId: '2-notes.txt' }]);

  // A list for a chat that is not shown is not drawn.
  v.msg({ type: 'attachments-pending', sessionId: 'other', items: [] });
  assert.equal(list.children.length, 3);

  // A blank box with chips submits.
  box.value = '';
  fire(send, 'click');
  assert.deepEqual(ofType(v, 'submit-turn'), [{ type: 'submit-turn', text: '' }]);

  // The host clears the list: the row hides, and the sent image's thumbnail is let go.
  v.msg({ type: 'attachments-pending', sessionId: 's1', items: [] });
  assert.equal(list.children.length, 0);
  assert.equal((bar as unknown as { hidden: boolean }).hidden, true);
  v.msg({ type: 'attachments-pending', sessionId: 's1', items: [{ id: '1-image.png', name: 'image.png', kind: 'image', size: 2048, clientId: 'p1' }] });
  assert.equal(list.children[0]!.children[0]!.textContent, '▨', 'a rebuilt chip with no kept thumbnail shows the glyph');
});

test('shell: the attach button is icon-only with an aria-label, sits first in the status bar, and the content security policy is unchanged', () => {
  const on = runShell({ attach: true }).html;
  const off = runShell().html;

  // Icon only: an inline drawing, no text, named for assistive technology and on hover.
  const button = /<button id="insrc-attach" type="button" class="attachbtn" aria-label="attach files" title="attach files">(.*?)<\/button>/.exec(on);
  assert.ok(button, 'the attach button is in the shell');
  assert.match(button[1]!, /^<svg [^>]*aria-hidden="true"[^>]*><path [^>]*\/><\/svg>$/);
  assert.equal(button[1]!.replace(/<[^>]*>/g, '').trim(), '', 'no text inside the button');
  // First in the status bar, before the provider select.
  assert.ok(on.includes('<div class="statusbar"><button id="insrc-attach"'));
  assert.ok(on.indexOf('id="insrc-attach"') < on.indexOf('class="runctl"'), 'the attach button precedes the bottom-right run controls');
  // The chip row sits between the input and the status bar, hidden until there is something in it.
  const row = on.indexOf('<div id="insrc-attachments" class="attachbar" hidden>');
  assert.ok(on.indexOf('<div class="inputbar">') < row && row < on.indexOf('<div class="statusbar">'));

  // The policy is the same one, and the document is still one nonce'd inline script.
  const policy = (html: string): string => /Content-Security-Policy" content="([^"]*)"/.exec(html)![1]!;
  assert.equal(policy(on), "default-src 'none'; img-src data:; style-src 'unsafe-inline'; script-src 'nonce-N';");
  assert.equal(policy(on), policy(off));
  assert.equal((on.match(/<script\b/g) ?? []).length, 1);
  assert.match(on, /<script nonce="N">/);
  // Nothing new is written as markup or loaded from elsewhere.
  const count = (html: string, re: RegExp): number => (html.match(re) ?? []).length;
  assert.equal(count(on, /innerHTML/g), count(off, /innerHTML/g));
  assert.equal(count(on, /https?:\/\//g), count(off, /https?:\/\//g));
  assert.equal(count(on, /<(img|link|iframe)\b/g), count(off, /<(img|link|iframe)\b/g));

  // Without the seams: no button, no chip row, no paste handler, and the submit rule as it was.
  for (const absent of ['insrc-attach', 'attachbar', 'renderPending', "'paste'", 'attCount', 'onAttachmentOpen(function']) {
    assert.ok(!off.includes(absent), `the shell without the seams has no ${absent}`);
  }
  assert.ok(off.includes('function doSubmit(){if(!box.value.trim())return;'));
  assert.ok(on.includes('function doSubmit(){if(!box.value.trim()&&attCount===0)return;'));
  assert.ok(off.includes('<div class="statusbar"><span class="seg" id="insrc-modeseg">'), 'without the attach seam the status bar opens with the mode seg');
  assert.ok(off.includes('<span class="runctl">'), 'the bottom-right runctl group is present');
});

test("webview-host.test.ts + chat-shell.test.ts: existing CSP/nonce tests preserved when the shell is extracted to panels/shell.ts (shell output byte-identical, all existing assertions pass unmodified)", async () => {
  // Story E202611134642d49a:S001 t3: the chat panel renders through the SAME shared shell as
  // the other webview panels (panels/shell.ts), so its CSP meta, nonce'd single script and
  // document envelope come from shellHtml — not from a hand-assembled document in chat-panel.
  const { shellHtml } = await import('../../panels/shell.js');
  const html = runShell().html;
  // The chat document IS the shared shell's envelope: doctype, head with charset + CSP meta,
  // one nonce'd script, closing tags — exactly what shellHtml emits (hideTitle: the chat
  // paints its own .chrome header, so no <h2>).
  assert.ok(html.startsWith('<!DOCTYPE html><html><head><meta charset="utf-8"><meta http-equiv="Content-Security-Policy" content="default-src \'none\'; img-src data:; style-src \'unsafe-inline\'; script-src \'nonce-N\';">'), 'the chat document starts with the shared shell frame + the chat-only img-src data: extra');
  assert.ok(html.endsWith('</body></html>'), 'the chat document ends with the shared shell envelope');
  assert.ok(!html.includes('<h2>'), 'hideTitle: the chat paints its own .chrome header, no shell <h2>');
  assert.equal((html.match(/<script\b/g) ?? []).length, 1, 'still exactly one script tag');
  assert.match(html, /<script nonce="N">/, 'the single script carries the render nonce');
  assert.ok(html.includes('<body class="insrc-term">'), 'the body carries only insrc-term');
  // The chat's own styles ride as headExtra AFTER the shell's <style> block, so the shell
  // rules keep their cascade position — the same contract shellHtml documents.
  const shellStyleEnd = html.indexOf('</style>');
  assert.ok(shellStyleEnd > 0 && html.indexOf('<body', shellStyleEnd) > 0 || html.slice(0, html.indexOf('<body')).includes('</style></head>'), 'the shared shell <style> closes the head before the body');
  assert.ok(html.includes('<style>') && html.indexOf('<style>') < html.indexOf('<body'), 'styles are inside the head');
  // Byte-parity of the frame with the extracted module: the same call shellHtml makes.
  const probed = shellHtml('', '<p>probe</p>', 'N', undefined, { cspExtra: ' img-src data:;', hideTitle: true, bodyClass: 'insrc-term' });
  assert.ok(probed.startsWith(html.slice(0, html.indexOf('<style>'))), 'the chat frame is byte-identical to shellHtml\'s envelope for the same nonce + cspExtra');
});

test('shell script: a chip click on a sent message posts open-attachment, and the error sentence is shown and cleared', () => {
  const v = runShell({ attach: true });
  const sentFile = { id: '1-a.png', name: 'a.png', kind: 'image', size: 10, path: '/att/s1/1-a.png' };
  v.msg({ type: 'session-restored', sessionId: 's1', transcript: [{ role: 'user', text: 'see', at: 't', attachments: [sentFile] }], firstIndex: 0, total: 1, mode: 'manual' });
  // A restored message's chip names its file by id.
  const restored = byClass(v.term, 'insrc-attchip');
  assert.equal(restored.length, 1);
  fire(restored[0]!, 'click');
  assert.deepEqual(ofType(v, 'open-attachment'), [{ type: 'open-attachment', attachmentId: '1-a.png' }]);
  // So does the live echo of a message just sent.
  v.msg({ type: 'user-row', text: 'two', key: 'r1', rowIndex: 1, attachments: [{ id: '2-b.pdf', name: 'b.pdf', kind: 'file', size: 2048, path: '/att/s1/2-b.pdf' }] });
  const chips = byClass(v.term, 'insrc-attchip');
  assert.equal(chips.length, 2);
  fire(chips[1]!, 'click');
  assert.deepEqual(ofType(v, 'open-attachment').map((m) => m['attachmentId']), ['1-a.png', '2-b.pdf']);
  // No message carries a path, and the transcript loads no image.
  for (const m of v.sent) assert.ok(!JSON.stringify(m).includes('/att/'));
  assert.deepEqual(allOf(v.term).filter((n) => n.tagName === 'img'), []);

  // A refusal: the sentence is shown under the prompt, even with no chip, and cleared by the next list.
  const bar = v.el('insrc-attachments') as BodyStub & { hidden?: boolean };
  const err = v.el('insrc-atterr') as BodyStub & { hidden?: boolean };
  v.msg({ type: 'attachments-pending', sessionId: 's1', items: [], error: 'big.png is larger than the 20 MB limit.' });
  assert.equal(err.textContent, 'big.png is larger than the 20 MB limit.');
  assert.deepEqual([err.hidden, bar.hidden], [false, false]);
  assert.ok(!err.writes.some((w) => w.prop === 'innerHTML'));
  v.msg({ type: 'attachments-pending', sessionId: 's1', items: [{ id: '3-ok.png', name: 'ok.png', kind: 'image', size: 5 }] });
  assert.equal(err.textContent, '');
  assert.deepEqual([err.hidden, bar.hidden], [true, false]);
  v.msg({ type: 'attachments-pending', sessionId: 's1', items: [] });
  assert.deepEqual([err.hidden, bar.hidden], [true, true]);

  // Without the seams a message's chips are still drawn, a click does nothing, and a pending list is ignored.
  const plain = runShell();
  plain.msg({ type: 'session-restored', sessionId: 's1', transcript: [{ role: 'user', text: 'see', at: 't', attachments: [sentFile] }], firstIndex: 0, total: 1, mode: 'manual' });
  const before = plain.sent.length;
  fire(byClass(plain.term, 'insrc-attchip')[0]!, 'click');
  assert.doesNotThrow(() => plain.msg({ type: 'attachments-pending', sessionId: 's1', items: [{ id: 'x', name: 'x', kind: 'file', size: 1 }] }));
  assert.equal(plain.sent.length, before);
});

// Story E20261013b2e8109f:S001 / t5 — the row message and the diff widget, run in the real shell script.
const diffRowMsg = (over: Record<string, unknown> = {}): Record<string, unknown> =>
  ({ role: 'diff', sid: 'k-0', path: 'src/a.ts', oldStart: 1, oldLines: 2, newStart: 1, newLines: 3, added: 1, removed: 0, lines: [' a', '+b', ' c'], at: 't', ...over });
const widgets = (v: Shell): BodyStub[] => v.term.children.filter((n) => n.className.split(/\s+/).includes('insrc-diffw'));
const rowOf = (n: BodyStub): unknown => (n as unknown as { __row: unknown }).__row;

test('transcript-row: a diff row without replaces appends a widget stamped with its row index; one with replaces redraws the widget of that sid and keeps it open; a withdrawn one hides it; one for an unknown or trimmed sid changes nothing', () => {
  const v = runShell();
  v.msg({ type: 'session-restored', sessionId: 's1', transcript: [{ role: 'user', text: 'go', at: 't' }], firstIndex: 0, total: 1, mode: 'manual' });
  assert.equal(v.term.children.length, 1);

  // A new section: one widget, appended, stamped with the row's index.
  const long = Array.from({ length: 10 }, (_, i) => `+v1 ${i}`);
  v.msg({ type: 'transcript-row', rowIndex: 1, row: diffRowMsg({ lines: long, added: 10 }) });
  v.msg({ type: 'transcript-row', rowIndex: 2, row: diffRowMsg({ sid: 'k-1', path: 'src/b.ts' }) });
  assert.equal(v.term.children.length, 3);
  const [first, second] = widgets(v);
  assert.equal(rowOf(first!), 1);
  assert.equal(rowOf(second!), 2);
  assert.equal(textOf(byClass(first!, 'insrc-diffw__text')[0]!), 'v1 0');

  // The reader opens the first widget; a later version redraws it in place and it stays open.
  fire(byClass(first!, 'insrc-diffw__more')[0]!, 'click');
  assert.ok(first!.className.includes('insrc-diffw--open'));
  v.msg({ type: 'transcript-row', rowIndex: 3, row: diffRowMsg({ sid: undefined, replaces: 'k-0', lines: Array.from({ length: 12 }, (_, i) => `+v2 ${i}`), added: 12 }) });
  assert.equal(v.term.children.length, 3, 'no new node for a later version');
  assert.equal(widgets(v)[0], first, 'the same widget');
  assert.ok(first!.className.includes('insrc-diffw--open'));
  assert.equal(textOf(byClass(first!, 'insrc-diffw__text')[0]!), 'v2 0');
  assert.equal(byClass(first!, 'insrc-diffw__line').length, 12);
  assert.equal(rowOf(first!), 1, 'it keeps its own row index');

  // A withdrawn section is hidden in place.
  v.msg({ type: 'transcript-row', rowIndex: 4, row: diffRowMsg({ sid: undefined, replaces: 'k-1', path: 'src/b.ts', lines: [], withdrawn: true }) });
  assert.equal(v.term.children.length, 3);
  assert.ok(second!.className.split(/\s+/).includes('insrc-diffw--gone'));
  assert.equal(second!.children.length, 0);

  // A later version of a section the view does not hold changes nothing.
  const before = v.term.children.map((n) => n.className).join('|');
  v.msg({ type: 'transcript-row', rowIndex: 5, row: diffRowMsg({ sid: undefined, replaces: 'never-seen' }) });
  assert.equal(v.term.children.length, 3);
  assert.equal(v.term.children.map((n) => n.className).join('|'), before);

  // After the view is reset the remembered widgets are forgotten: a late version of an old section is ignored.
  v.msg({ type: 'session-restored', sessionId: 's2', transcript: [], firstIndex: 0, total: 0, mode: 'manual' });
  v.msg({ type: 'transcript-row', rowIndex: 0, row: diffRowMsg({ sid: undefined, replaces: 'k-0' }) });
  assert.equal(v.term.children.length, 0);

  // A widget the pager trimmed from the view is forgotten too.
  const t = runShell();
  t.msg({ type: 'session-restored', sessionId: 's3', transcript: [{ role: 'user', text: 'q0', at: 't' }], firstIndex: 0, total: 1, mode: 'manual' });
  t.msg({ type: 'transcript-row', rowIndex: 1, row: diffRowMsg() });
  for (let i = 2; i < 420; i++) t.msg({ type: 'turn-event', rowIndex: i, event: i % 20 === 0 ? { kind: 'done', turnId: 't', ok: true } : { kind: 'assistant-delta', turnId: 't', text: `a${i}` } });
  for (let i = 420; i < 440; i++) t.msg({ type: 'user-row', rowIndex: i, text: `q${i}`, key: `u${i}` });
  assert.equal(widgets(t).length, 0, 'the widget was trimmed from the view');
  const held = t.term.children.map((n) => n.className + n.textContent).join('|');
  t.msg({ type: 'transcript-row', rowIndex: 440, row: diffRowMsg({ sid: undefined, replaces: 'k-0', lines: ['+late'] }) });
  assert.equal(t.term.children.map((n) => n.className + n.textContent).join('|'), held, 'a version for a trimmed widget changes nothing');
});

test('transcript-row: a marker row appends the same line a restored marker row draws', () => {
  const marker = { role: 'marker', text: '15 more changed sections in 4 files are not shown', cssClass: 'insrc-term__marker--edit', at: 't' };
  const live = runShell();
  live.msg({ type: 'session-restored', sessionId: 's1', transcript: [{ role: 'user', text: 'go', at: 't' }], firstIndex: 0, total: 1, mode: 'manual' });
  live.msg({ type: 'transcript-row', rowIndex: 1, row: marker });
  const restored = runShell();
  restored.msg({ type: 'session-restored', sessionId: 's1', transcript: [{ role: 'user', text: 'go', at: 't' }, marker], firstIndex: 0, total: 2, mode: 'manual' });
  assert.equal(live.term.children.length, 2);
  assert.equal(restored.term.children.length, 2);
  const a = live.term.children[1]!;
  const b = restored.term.children[1]!;
  assert.equal(a.textContent, marker.text);
  assert.equal(a.className, 'insrc-term__marker--edit');
  assert.deepEqual([a.tagName, a.className, a.textContent, a.children.length], [b.tagName, b.className, b.textContent, b.children.length]);
  assert.equal(rowOf(a), 1);
});

test('diff widget: a diff row in a session-restored window and in a transcript-page is appended as a widget', () => {
  const v = runShell();
  // Rows 100..103 are restored: a first row already in its latest version (as the host cuts it), a
  // later version (draws nothing), a withdrawn first row (draws nothing).
  const window = [
    { role: 'user', text: 'q100', at: 't' },
    diffRowMsg({ sid: 'k-9', lines: ['+latest'] }),
    diffRowMsg({ sid: undefined, replaces: 'k-9', lines: ['+latest'] }),
    diffRowMsg({ sid: 'k-8', path: 'src/gone.ts', lines: [], withdrawn: true }),
  ];
  v.msg({ type: 'session-restored', sessionId: 's1', transcript: window, firstIndex: 100, total: 104, mode: 'manual' });
  assert.equal(v.term.children.length, 2, 'the user row and one widget');
  const [w] = widgets(v);
  assert.ok(w, 'the restored diff row is in the transcript element');
  assert.equal(rowOf(w!), 101);
  assert.equal(textOf(byClass(w!, 'insrc-diffw__text')[0]!), 'latest');
  assert.equal(byClass(w!, 'insrc-diffw__path')[0]!.attrs['title'], 'src/a.ts');
  // A restored widget is remembered too: a live later version redraws it.
  v.msg({ type: 'transcript-row', rowIndex: 104, row: diffRowMsg({ sid: undefined, replaces: 'k-9', lines: ['+newer'] }) });
  assert.equal(textOf(byClass(w!, 'insrc-diffw__text')[0]!), 'newer');

  // An older page: its diff row is drawn above the held rows.
  fire(v.bar, 'click');
  assert.deepEqual(v.sent.at(-1), { type: 'load-older', sessionId: 's1', before: 100 });
  const page = [{ role: 'user', text: 'q98', at: 't' }, diffRowMsg({ sid: 'k-1', path: 'src/older.ts', lines: ['+old page'] })];
  v.msg({ type: 'transcript-page', sessionId: 's1', before: 100, firstIndex: 98, rows: page, total: 105 });
  assert.equal(v.term.children.length, 4);
  const older = widgets(v)[0]!;
  assert.equal(rowOf(older), 99);
  assert.equal(byClass(older, 'insrc-diffw__path')[0]!.attrs['title'], 'src/older.ts');
  assert.equal(v.term.children.indexOf(older), 1, 'above the rows held before');
});

// Epic E20261014613abdb3 Story S002 t6.
test('chat shell: the outbox band is present only with the queue, and the queue hint replaces the input placeholder only with it; an outbox message draws its rows and summary and each action posts its seq; with the queue a submit does not mark the turn running', () => {
  const off = runShell();
  for (const absent of ['insrc-outbox', 'renderOutbox']) assert.ok(!off.html.includes(absent), `no ${absent} without the queue`);
  assert.ok(!off.html.includes('Enter to queue'), 'no queue hint without the queue');
  assert.ok(off.html.includes("setRunning(true);setProgress('working\\u2026');}"), 'without the queue a submit still marks the turn running');

  const v = runShell({ queue: true });
  assert.ok(v.html.includes('id="insrc-outbox"'));
  assert.ok(v.html.indexOf('id="insrc-outbox"') < v.html.indexOf('class="inputbar"'), 'the band sits above the input bar');
  v.msg({ type: 'session-restored', sessionId: 's1', transcript: [], firstIndex: 0, total: 0 });

  // The queue hint replaces the input's placeholder while a turn runs and is restored after.
  const ph = v.el('insrc-input') as BodyStub & { placeholder?: string };
  v.msg({ type: 'turn-running', sessionId: 's1' });
  assert.ok(ph.placeholder?.includes('Enter to queue'));
  v.msg({ type: 'turn-event', event: { kind: 'done', turnId: 't', ok: true } });
  assert.ok(ph.placeholder?.includes('Enter send'));

  // A submit posts the message and does not mark the turn running: it waits in the outbox.
  const box = v.el('insrc-input') as BodyStub & { value: string };
  const send = v.el('insrc-prompt');
  box.value = 'later';
  fire(send, 'click');
  assert.deepEqual(ofType(v, 'submit-turn').map((m) => m['text']), ['later']);
  assert.equal(send.textContent, '\u276f', 'still the send control');
  assert.ok(ph.placeholder?.includes('Enter send'));

  // An outbox for another chat is not drawn; this chat's is.
  const band = v.el('insrc-outbox') as BodyStub & { hidden?: boolean };
  v.msg({ type: 'outbox', view: { sessionId: 'other', rows: [{ seq: 9, position: 1, state: 'queued', text: 'x', attachments: 0, origin: 'typed' }], aheadFromOtherChats: 0 } });
  assert.equal(v.el('insrc-oblist').children.length, 0);
  v.msg({
    type: 'outbox',
    view: {
      sessionId: 's1',
      rows: [
        { seq: 4, position: 2, state: 'queued', text: 'add a test\nwith detail', attachments: 2, origin: 'typed' },
        { seq: 2, state: 'failed', text: 'refactor', attachments: 0, origin: 'typed', error: 'stopped by the user' },
      ],
      aheadFromOtherChats: 1,
      runningChat: { title: 'board search', here: false },
      blockedBy: { chatTitle: 'board search', reason: 'approval' },
    },
  });
  assert.equal(band.hidden, false);
  assert.equal(v.el('insrc-obsum').textContent, '1 message from other chats ahead \u00b7 running: \u201cboard search\u201d \u00b7 waiting for an approval in \u201cboard search\u201d');
  const rowsEl = v.el('insrc-oblist').children;
  assert.equal(rowsEl.length, 2);
  const texts = (n: BodyStub): string[] => n.children.map((c) => c.textContent);
  assert.deepEqual(texts(rowsEl[0]!), ['add a test\nwith detail', '#2', '\u25f7', 'add a test', '\ud83d\udcce2', '\u2715'], 'hidden full-text node, place, icon, preview and the attachment-count chip are all kept');
  assert.deepEqual(texts(rowsEl[1]!), ['refactor', 'failed', '\u2715', 'refactor', 'stopped by the user', '\u21bb', '\u2715']);
  assert.equal(rowsEl[0]!.children[3]!.attrs['title'], 'add a test\nwith detail', 'the full text in the preview tooltip');
  assert.equal(rowsEl[0]!.attrs['aria-label'], 'queued message #2: add a test with detail', 'the row accessible name carries the full text, not the snippet');
  assert.equal(rowsEl[0]!.attrs['title'], 'add a test\nwith detail', 'the row tooltip carries the full text');
  assert.equal(byClass(rowsEl[0]!, 'outbox__full')[0]!.textContent, 'add a test\nwith detail', 'the hidden full-text node');
  assert.equal(byClass(rowsEl[0]!, 'outbox__btn')[0]!.attrs['aria-describedby'], 'insrc-obfull-4', 'actions describe themselves with the full-text node');
  assert.equal(v.el('insrc-obpanel-sum').textContent, '1 queued \u00b7 1 failed \u00b7 next: \u201cadd a test\u201d');
  assert.equal((v.el('insrc-obpanel') as BodyStub & { hidden?: boolean }).hidden, false);

  // Each action posts its type with the row's seq; buttons are named and reachable by keyboard.
  const cancel = byClass(rowsEl[0]!, 'outbox__btn')[0]!;
  assert.equal(cancel.attrs['aria-label'], 'cancel message #2: add a test');
  assert.equal(cancel.attrs['tabindex'], '0');
  fire(cancel, 'click');
  const [resend, dismiss] = byClass(rowsEl[1]!, 'outbox__btn');
  fire(resend!, 'click');
  fire(dismiss!, 'keydown', { key: 'Enter', preventDefault: () => {} });
  assert.deepEqual(v.sent.filter((m) => String(m['type']).startsWith('outbox-')), [
    { type: 'outbox-cancel', seq: 4 }, { type: 'outbox-resend', seq: 2 }, { type: 'outbox-dismiss', seq: 2 },
  ]);

  // A note is shown; an empty outbox hides the band.
  v.msg({ type: 'outbox', view: { sessionId: 's1', rows: [], aheadFromOtherChats: 0, note: 'That message has already started; it is in the chat now.' } });
  assert.equal(band.hidden, false);
  assert.equal(v.el('insrc-obnote').textContent, 'That message has already started; it is in the chat now.');
  v.msg({ type: 'outbox', view: { sessionId: 's1', rows: [], aheadFromOtherChats: 0 } });
  assert.equal(band.hidden, true);
});

test("a retrying row shows 'attempt n of 3', a countdown, a retry-now button and a cancel button, and retry-now posts outbox-retry-now with its seq", () => {
  const clock = { t: 1_000_000 };
  const v = runShell({ queue: true, clock });
  v.msg({ type: 'session-restored', sessionId: 's1', transcript: [], mode: 'manual' });
  v.msg({
    type: 'outbox',
    view: {
      sessionId: 's1',
      rows: [{ seq: 7, position: 1, state: 'retrying', text: 'go', attachments: 0, origin: 'typed', error: 'API Error: 529 overloaded_error', attempt: 2, nextAttemptAt: clock.t + 65_000 }],
      aheadFromOtherChats: 0,
    },
  });
  const rowEl = v.el('insrc-oblist').children[0]!;
  const texts = rowEl.children.map((c) => c.textContent);
  assert.deepEqual(texts, ['go', '#1', '\u27f3', 'go', 'API Error: 529 overloaded_error', 'attempt 2 of 3', 'retrying in 1m 5s', '\u25b6', '\u2715']);
  // The countdown ticks.
  clock.t += 30_000;
  v.tickIntervals();
  assert.equal(rowEl.children[6]!.textContent, 'retrying in 35s');
  clock.t += 40_000;
  v.tickIntervals();
  assert.equal(rowEl.children[6]!.textContent, 'retrying now');
  // The buttons are named and post their seq; cancel is still there.
  const [retryNow, cancel] = byClass(rowEl, 'outbox__btn');
  assert.equal(retryNow!.attrs['aria-label'], 'retry now message #1: go');
  assert.equal(cancel!.attrs['aria-label'], 'cancel message #1: go');
  fire(retryNow!, 'click');
  fire(cancel!, 'click');
  assert.deepEqual(v.sent.filter((m) => String(m['type']).startsWith('outbox-')), [{ type: 'outbox-retry-now', seq: 7 }, { type: 'outbox-cancel', seq: 7 }]);
});

// 2385b826b93bfd27/s1: the queued view sits ABOVE the chat input — the details panel lives
// inside the outbox band, which precedes .inputbar in the .box column.
test('chat shell: the queued panel sits above the chat input — the outbox band (with details#insrc-obpanel inside) precedes .inputbar in the shell', () => {
  const v = runShell({ queue: true });
  const html = v.html;
  const band = html.indexOf('id="insrc-outbox"');
  const panel = html.indexOf('id="insrc-obpanel"');
  const input = html.indexOf('class="inputbar"');
  assert.ok(band !== -1 && panel !== -1 && input !== -1, 'band, panel and input bar all present with the queue');
  assert.ok(band < panel && panel < input, 'outbox band, then the details panel inside it, then the input bar');
  assert.ok(html.includes('<details id="insrc-obpanel"'), 'native details panel');
  assert.ok(!/<details id="insrc-obpanel"[^>]*\sopen/.test(html), 'collapsed on first display (no open attribute)');
  assert.ok(html.includes('<summary id="insrc-obpanel-sum"></summary>'), 'the panel summary element');
});

// 2385b826b93bfd27/s1: one shared progress update path — glyph in an aria-hidden .plabel,
// the phase text as the accessible status (role=status), elapsed aria-hidden, unknown fallback.
test('chat shell: setProgress/setIdle share one update path — per-phase icon glyph in an aria-hidden .plabel, status text via role=status, elapsed aria-hidden, unknown-label fallback', () => {
  const v = runShell({ queue: true });
  v.msg({ type: 'session-restored', sessionId: 's1', viewGeneration: 1, transcript: [], mode: 'manual' });
  const prog = v.el('insrc-progress') as BodyStub & { className?: string; attrs: Record<string, string>; querySelector(s: string): BodyStub };
  const label = prog.querySelector('.plabel');
  const ptext = prog.querySelector('.ptext');
  // The markup declares the semantics: role=status + the idle label + title + the hidden status node;
  // glyph/spin/elapsed decorative.
  assert.ok(v.html.includes('id="insrc-progress" class="progress idle" role="status" aria-label="idle" title="idle"'), 'role=status with the idle label and tooltip in the markup');
  assert.ok(v.html.includes('<span class="ptext" id="insrc-ptext">idle</span>'), 'the hidden status text node is in the markup');
  const checkStatus = (): void => {
    assert.equal(prog.attrs['title'], prog.attrs['aria-label'], 'the tooltip carries the status');
    assert.equal(ptext.textContent, prog.attrs['aria-label'], 'the hidden status node carries the status');
  };
  assert.ok(/class="plabel" aria-hidden="true"/.test(v.html), 'the glyph label is aria-hidden');
  assert.ok(/class="spin" aria-hidden="true"/.test(v.html), 'the spin dots are aria-hidden');
  assert.ok(/id="insrc-elapsed" aria-hidden="true"/.test(v.html), 'the per-second elapsed timer is aria-hidden');
  // Idle after restore goes through the shared path: ○ glyph, 'idle' status.
  assert.equal(prog.className, 'progress idle');
  assert.equal(label.textContent, '\u25cb');
  checkStatus(); assert.equal(prog.attrs['aria-label'], 'idle');
  // Running: ⟳ glyph, the phase text as the accessible status.
  v.msg({ type: 'turn-running', sessionId: 's1' });
  assert.equal(prog.className, 'progress');
  assert.equal(label.textContent, '\u27f3');
  checkStatus(); assert.equal(prog.attrs['aria-label'], 'working\u2026');
  // A waiting phase maps to ⏸ with its label as the status.
  v.msg({ type: 'turn-progress', target: { sessionId: 's1', viewGeneration: 1, turnId: 't1' }, progress: { turnId: 't1', phase: 'waiting-approval', startedAt: 1000 } });
  assert.equal(label.textContent, '\u23f8');
  checkStatus(); assert.equal(prog.attrs['aria-label'], 'waiting for approval\u2026');
  // An unknown phase falls back to ⟳ with the raw custom label as the status — never blank.
  v.msg({ type: 'turn-progress', target: { sessionId: 's1', viewGeneration: 1, turnId: 't1' }, progress: { turnId: 't1', phase: 'mystery', label: 'custom phase text', startedAt: 1000 } });
  assert.equal(label.textContent, '\u27f3');
  checkStatus(); assert.equal(prog.attrs['aria-label'], 'custom phase text');
  // The glyph comes from the PHASE, never the resolved label: a waiting phase with a custom label
  // keeps \u23f8, and an unknown phase labeled 'starting cache' still falls back to \u27f3 (not \u25b6).
  v.msg({ type: 'turn-progress', target: { sessionId: 's1', viewGeneration: 1, turnId: 't1' }, progress: { turnId: 't1', phase: 'waiting-approval', label: 'Review changes', startedAt: 1000 } });
  checkStatus(); assert.equal(prog.attrs['aria-label'], 'Review changes');
  assert.equal(label.textContent, '\u23f8', 'the waiting phase icon survives a custom label');
  v.msg({ type: 'turn-progress', target: { sessionId: 's1', viewGeneration: 1, turnId: 't1' }, progress: { turnId: 't1', phase: 'mystery-2', label: 'starting cache', startedAt: 1000 } });
  checkStatus(); assert.equal(prog.attrs['aria-label'], 'starting cache');
  assert.equal(label.textContent, '\u27f3', 'an unknown phase never shows the starting glyph, whatever its label');
  // done returns to idle through the same path; the elapsed timer is cleared.
  v.msg({ type: 'turn-event', event: { kind: 'done', turnId: 't1', ok: true } });
  assert.equal(prog.className, 'progress idle');
  assert.equal(label.textContent, '\u25cb');
  checkStatus(); assert.equal(prog.attrs['aria-label'], 'idle');
  assert.equal(v.el('insrc-elapsed').textContent, '');
});

// 2385b826b93bfd27/s1: the queued list is a collapsed-by-default details panel whose summary
// carries the count + next snippet; expansion survives same-session refreshes.
test('chat shell: the outbox queued list is a details/summary panel — collapsed on first display, expansion preserved across same-session refreshes, summary shows count + next-message snippet per the mixed-state policy', () => {
  const v = runShell({ queue: true });
  v.msg({ type: 'session-restored', sessionId: 's1', transcript: [] });
  const panel = v.el('insrc-obpanel') as BodyStub & { hidden?: boolean; open?: boolean };
  const sum = v.el('insrc-obpanel-sum');
  // Mixed states: first row failed, one queued, one retrying — count = waiting, failed as suffix,
  // next = the first waiting row (not the failed first row).
  v.msg({ type: 'outbox', view: { sessionId: 's1', rows: [
    { seq: 1, state: 'failed', text: 'old failed', attachments: 0, error: 'x' },
    { seq: 2, position: 1, state: 'queued', text: 'first queued', attachments: 0 },
    { seq: 3, position: 2, state: 'retrying', text: 'retrying one', attachments: 0, attempt: 1, nextAttemptAt: 1e12 },
  ], aheadFromOtherChats: 0 } });
  assert.equal(panel.hidden, false);
  assert.equal(sum.textContent, '2 queued \u00b7 1 failed \u00b7 next: \u201cfirst queued\u201d');
  assert.ok(!panel.open, 'collapsed on first display');
  // The user expands the panel; a same-session refresh keeps the choice (open is never touched).
  panel.open = true;
  v.msg({ type: 'outbox', view: { sessionId: 's1', rows: [{ seq: 2, position: 1, state: 'queued', text: 'first queued', attachments: 0 }], aheadFromOtherChats: 0 } });
  assert.equal(panel.open, true, 'expansion preserved across same-session rebuilds');
  assert.equal(sum.textContent, '1 queued \u00b7 next: \u201cfirst queued\u201d');
  // Failed-only: still discoverable from the collapsed summary — but with NO next snippet
  // (ccaff8742f67c4ff/s1: "next" is queued-only; a failed row is not queued).
  v.msg({ type: 'outbox', view: { sessionId: 's1', rows: [{ seq: 1, state: 'failed', text: 'only failed', attachments: 0 }], aheadFromOtherChats: 0 } });
  assert.equal(sum.textContent, '1 in outbox');
  // No rows but context: the panel hides, the band shows the context line.
  v.msg({ type: 'outbox', view: { sessionId: 's1', rows: [], aheadFromOtherChats: 2 } });
  assert.equal(panel.hidden, true);
  assert.equal((v.el('insrc-outbox') as BodyStub & { hidden?: boolean }).hidden, false);
  assert.equal(v.el('insrc-obsum').textContent, '2 messages from other chats ahead');
  // No rows, no context, no note: the band hides.
  v.msg({ type: 'outbox', view: { sessionId: 's1', rows: [], aheadFromOtherChats: 0 } });
  assert.equal((v.el('insrc-outbox') as BodyStub & { hidden?: boolean }).hidden, true);
  // Session boundary: expansion is preserved only WITHIN a session. Chat A expanded, an
  // intervening hidden (other-session) view, then a real switch to chat B — B's first display
  // is collapsed and the old view is cleared.
  v.msg({ type: 'outbox', view: { sessionId: 's1', rows: [{ seq: 2, position: 1, state: 'queued', text: 'first queued', attachments: 0 }], aheadFromOtherChats: 0 } });
  panel.open = true;
  v.msg({ type: 'outbox', view: { sessionId: 'other', rows: [{ seq: 9, position: 1, state: 'queued', text: 'x', attachments: 0 }], aheadFromOtherChats: 0 } });
  assert.equal(panel.open, true, 'an ignored other-session view does not touch the panel');
  v.msg({ type: 'session-restored', sessionId: 's2', viewGeneration: 2, transcript: [] });
  assert.equal(panel.open, false, 'a real session change closes the disclosure');
  assert.equal(panel.hidden, true, 'and clears the old view');
  assert.equal(v.el('insrc-oblist').children.length, 0);
  assert.equal((v.el('insrc-outbox') as BodyStub & { hidden?: boolean }).hidden, true);
  v.msg({ type: 'outbox', view: { sessionId: 's2', rows: [{ seq: 5, position: 1, state: 'queued', text: 'b message', attachments: 0 }], aheadFromOtherChats: 0 } });
  assert.equal(panel.hidden, false);
  assert.ok(!panel.open, 'the new session\u2019s first display is collapsed');
  // A same-session refresh (viewGeneration bump, same session) still preserves expansion.
  panel.open = true;
  v.msg({ type: 'session-restored', sessionId: 's2', viewGeneration: 3, transcript: [] });
  v.msg({ type: 'outbox', view: { sessionId: 's2', rows: [{ seq: 5, position: 1, state: 'queued', text: 'b message', attachments: 0 }], aheadFromOtherChats: 0 } });
  assert.equal(panel.open, true, 'same-session refresh preserves the expansion choice');
});

// ccaff8742f67c4ff/s1: the current (processing) prompt shows in the progress bar's .pprompt slot
// (snippet, full text in the tooltip) and clears on idle/restore; the outbox panel's "next:"
// snippet appears only when queued (waiting) messages exist.
test('chat shell: the progress bar shows the current prompt and the outbox next is queued-only', () => {
  const v = runShell({ queue: true });
  v.msg({ type: 'session-restored', sessionId: 's1', transcript: [] });
  const pp = v.el('insrc-pprompt') as BodyStub & { attrs: Record<string, string> };
  const panel = v.el('insrc-obpanel') as BodyStub & { hidden?: boolean };
  const sum = v.el('insrc-obpanel-sum');
  assert.ok(v.html.includes('<span class="pprompt" id="insrc-pprompt"></span>'), 'the prompt slot is in the progress markup');
  assert.ok(v.html.indexOf('id="insrc-ptext"') < v.html.indexOf('id="insrc-pprompt"') && v.html.indexOf('id="insrc-pprompt"') < v.html.indexOf('id="insrc-elapsed"'), 'the slot sits between the status node and the elapsed timer');
  // Processing only: the prompt is in the progress bar; the panel shows the count with NO next.
  v.msg({ type: 'outbox', view: { sessionId: 's1', rows: [{ seq: 1, state: 'processing', text: 'current prompt text', attachments: 1, origin: 'typed' }], running: { text: 'current prompt text', attachments: 1 }, aheadFromOtherChats: 0 } });
  assert.equal(pp.textContent, 'current prompt text');
  assert.equal(pp.attrs['title'], 'current prompt text', 'the full text rides in the slot tooltip');
  assert.equal(panel.hidden, false);
  assert.equal(sum.textContent, '1 in outbox', 'processing-only: the count, no next snippet');
  // Queued + processing: the prompt stays in the bar; the panel's next is the first QUEUED row.
  v.msg({ type: 'outbox', view: { sessionId: 's1', rows: [
    { seq: 1, state: 'processing', text: 'current prompt text', attachments: 0, origin: 'typed' },
    { seq: 2, position: 1, state: 'queued', text: 'queued one', attachments: 0, origin: 'typed' },
  ], running: { text: 'current prompt text', attachments: 0 }, aheadFromOtherChats: 0 } });
  assert.equal(pp.textContent, 'current prompt text');
  assert.equal(sum.textContent, '1 queued · next: “queued one”');
  // Another chat is the one running (no own running field): the slot clears; the queued next stays.
  v.msg({ type: 'outbox', view: { sessionId: 's1', rows: [{ seq: 2, position: 1, state: 'queued', text: 'queued one', attachments: 0, origin: 'typed' }], runningChat: { title: 'other chat', here: false }, aheadFromOtherChats: 0 } });
  assert.equal(pp.textContent, '');
  assert.equal(sum.textContent, '1 queued · next: “queued one”');
  // A processing row again, then a session switch: the restore clears the slot.
  v.msg({ type: 'outbox', view: { sessionId: 's1', rows: [{ seq: 1, state: 'processing', text: 'x', attachments: 0, origin: 'typed' }], running: { text: 'x', attachments: 0 }, aheadFromOtherChats: 0 } });
  assert.equal(pp.textContent, 'x');
  v.msg({ type: 'session-restored', sessionId: 's2', viewGeneration: 2, transcript: [] });
  assert.equal(pp.textContent, '', 'session-restored clears the progress prompt');
  // done/error (setIdle) clears it too.
  v.msg({ type: 'outbox', view: { sessionId: 's2', rows: [{ seq: 3, state: 'processing', text: 'y', attachments: 0, origin: 'typed' }], running: { text: 'y', attachments: 0 }, aheadFromOtherChats: 0 } });
  assert.equal(pp.textContent, 'y');
  v.msg({ type: 'turn-event', event: { kind: 'done', turnId: 't', ok: true } });
  assert.equal(pp.textContent, '', 'done (setIdle) clears the progress prompt');
});

// 2385b826b93bfd27/s1: rows are icon + visible preview with per-row-labeled actions; a rebuild
// that removes the focused row moves focus to the summary (or the input when the band hides).
test('chat shell: outbox rows render a state icon + visible preview identifier, with per-row-labeled actions and focus moved to the summary (or input) when a rebuild removes the focused row', () => {
  const v = runShell({ queue: true });
  v.msg({ type: 'session-restored', sessionId: 's1', transcript: [] });
  v.msg({ type: 'outbox', view: { sessionId: 's1', rows: [
    { seq: 4, position: 1, state: 'queued', text: 'alpha prompt', attachments: 0 },
    { seq: 5, position: 2, state: 'queued', text: 'beta prompt', attachments: 0 },
  ], aheadFromOtherChats: 0 } });
  const rowsEl = v.el('insrc-oblist').children;
  assert.equal(rowsEl.length, 2);
  const iconOf = (r: BodyStub) => byClass(r, 'outbox__icon')[0]!;
  const prevOf = (r: BodyStub) => byClass(r, 'outbox__preview')[0]!;
  assert.equal(iconOf(rowsEl[0]!).textContent, '\u25f7');
  assert.equal(iconOf(rowsEl[0]!).attrs['aria-hidden'], 'true', 'the state icon is decorative');
  assert.equal(prevOf(rowsEl[0]!).textContent, 'alpha prompt');
  assert.equal(prevOf(rowsEl[1]!).textContent, 'beta prompt', 'two same-state rows are distinguishable by their previews');
  assert.equal(rowsEl[0]!.attrs['aria-label'], 'queued message #1: alpha prompt');
  const cancel0 = byClass(rowsEl[0]!, 'outbox__btn')[0]!;
  const cancel1 = byClass(rowsEl[1]!, 'outbox__btn')[0]!;
  assert.equal(cancel0.attrs['aria-label'], 'cancel message #1: alpha prompt');
  assert.equal(cancel1.attrs['aria-label'], 'cancel message #2: beta prompt');
  fire(cancel1, 'click');
  assert.deepEqual(v.sent.filter((m) => String(m['type']).startsWith('outbox-')), [{ type: 'outbox-cancel', seq: 5 }]);
  // Focus inside a row that the next rebuild removes: focus lands on the panel summary.
  v.doc['activeElement'] = cancel0;
  const sum = v.el('insrc-obpanel-sum') as BodyStub & { focusedWith?: unknown };
  v.msg({ type: 'outbox', view: { sessionId: 's1', rows: [{ seq: 5, position: 2, state: 'queued', text: 'beta prompt', attachments: 0 }], aheadFromOtherChats: 0 } });
  assert.equal(sum.focusedWith, 'scroll', 'focus moved to the panel summary');
  // The band disappearing while focused inside it: focus falls back to the input below the band.
  v.doc['activeElement'] = v.el('insrc-oblist').children[0];
  const input = v.el('insrc-input') as BodyStub & { focusedWith?: unknown };
  v.msg({ type: 'outbox', view: { sessionId: 's1', rows: [], aheadFromOtherChats: 0 } });
  assert.equal(input.focusedWith, 'scroll', 'focus moved to the input when the band hid');
  // The focused row is removed while only context remains: the panel hides (a hidden panel has no
  // focusable summary), so focus falls back to the input below the still-visible band.
  v.msg({ type: 'outbox', view: { sessionId: 's1', rows: [{ seq: 6, position: 1, state: 'queued', text: 'gamma prompt', attachments: 0 }], aheadFromOtherChats: 0 } });
  v.doc['activeElement'] = v.el('insrc-oblist').children[0];
  sum.focusedWith = undefined;
  input.focusedWith = undefined;
  v.msg({ type: 'outbox', view: { sessionId: 's1', rows: [], aheadFromOtherChats: 2 } });
  assert.equal((v.el('insrc-obpanel') as BodyStub & { hidden?: boolean }).hidden, true, 'the panel hid: no rows');
  assert.equal((v.el('insrc-outbox') as BodyStub & { hidden?: boolean }).hidden, false, 'the band stays: context remains');
  assert.equal(sum.focusedWith, undefined, 'the hidden summary is not focused');
  assert.equal(input.focusedWith, 'scroll', 'focus moved to the input when the panel hid');
  // A multiline prompt longer than the preview cap: the accessible name still carries the full text.
  v.msg({ type: 'outbox', view: { sessionId: 's1', rows: [{ seq: 8, position: 3, state: 'queued', text: 'line one\n' + 'x'.repeat(80) + '\nlast line', attachments: 0 }], aheadFromOtherChats: 0 } });
  const longRow = v.el('insrc-oblist').children[0]!;
  assert.equal(longRow.attrs['aria-label'], 'queued message #3: line one ' + 'x'.repeat(80) + ' last line', 'full text, whitespace-collapsed');
  assert.equal(byClass(longRow, 'outbox__preview')[0]!.textContent, 'line one', 'the visible preview stays the capped snippet');
  assert.equal(byClass(longRow, 'outbox__full')[0]!.textContent, 'line one\n' + 'x'.repeat(80) + '\nlast line', 'the hidden node keeps the raw full text');
  assert.equal(byClass(longRow, 'outbox__btn')[0]!.attrs['aria-describedby'], 'insrc-obfull-8');
});

// 2385b826b93bfd27/s1: the summary/row snippet policy — blank-line skip, attachment/empty
// fallbacks, long-line truncation.
test('chat shell: snippet policy — leading blank lines skipped, attachment-only and empty fallbacks, long-line truncation', () => {
  const v = runShell({ queue: true });
  v.msg({ type: 'session-restored', sessionId: 's1', transcript: [] });
  const sum = () => v.el('insrc-obpanel-sum').textContent;
  const send = (rows: unknown[]) => v.msg({ type: 'outbox', view: { sessionId: 's1', rows, aheadFromOtherChats: 0 } });
  send([{ seq: 1, position: 1, state: 'queued', text: '\n\n  real line here\nsecond', attachments: 0 }]);
  assert.equal(sum(), '1 queued \u00b7 next: \u201creal line here\u201d', 'leading blank lines are skipped and the line is trimmed');
  send([{ seq: 1, position: 1, state: 'queued', text: 'x'.repeat(80), attachments: 0 }]);
  assert.equal(sum(), '1 queued \u00b7 next: \u201c' + 'x'.repeat(47) + '\u2026\u201d', 'long first lines truncate to 48 chars including the ellipsis');
  send([{ seq: 1, position: 1, state: 'queued', text: '', attachments: 3 }]);
  assert.equal(sum(), '1 queued \u00b7 next: \u201c\ud83d\udcce3\u201d', 'attachment-only falls back to the files glyph + count');
  send([{ seq: 1, position: 1, state: 'queued', text: '  \n ', attachments: 0 }]);
  assert.equal(sum(), '1 queued \u00b7 next: \u201c(empty)\u201d', 'whitespace-only falls back to (empty)');
});

test('chat shell: the progress widget is never hidden: idle at the start, working after turn-running, idle after done, error, Stop and session-restored', () => {
  const v = runShell();
  const prog = v.el('insrc-progress') as BodyStub & { hidden?: boolean; className?: string; querySelector(s: string): BodyStub };
  const label = prog.querySelector('.plabel');
  const elapsed = v.el('insrc-elapsed');
  const state = (): string => `${prog.className ?? ''}|${label.textContent}|${prog.attrs['aria-label'] ?? ''}|hidden=${String(prog.hidden === true)}`;

  v.msg({ type: 'session-restored', sessionId: 's1', transcript: [], mode: 'manual' });
  assert.equal(state(), 'progress idle|\u25cb|idle|hidden=false', 'idle after the chat is shown: glyph + idle status');

  // A turn starts: working, with its label and no idle class.
  v.msg({ type: 'turn-running', sessionId: 's1' });
  assert.equal(state(), 'progress|\u27f3|working\u2026|hidden=false');

  // done ends it: idle, the elapsed text empty.
  v.msg({ type: 'turn-event', event: { kind: 'done', turnId: 't1', ok: true } });
  assert.equal(state(), 'progress idle|\u25cb|idle|hidden=false');
  assert.equal(elapsed.textContent, '');

  // error ends it the same way.
  v.msg({ type: 'turn-running', sessionId: 's1' });
  v.msg({ type: 'turn-event', event: { kind: 'error', turnId: 't1', message: 'boom' } });
  assert.equal(state(), 'progress idle|\u25cb|idle|hidden=false');

  // Stop: the prompt posts cancel-turn and the widget goes idle.
  v.msg({ type: 'turn-running', sessionId: 's1' });
  fire(v.el('insrc-prompt'), 'click');
  assert.ok(v.sent.some((m) => m['type'] === 'cancel-turn'));
  assert.equal(state(), 'progress idle|\u25cb|idle|hidden=false');

  // A chat switch while running: idle with the restored view.
  v.msg({ type: 'turn-running', sessionId: 's1' });
  v.msg({ type: 'session-restored', sessionId: 's2', transcript: [], mode: 'manual' });
  assert.equal(state(), 'progress idle|\u25cb|idle|hidden=false');
});

test('session restore uses stored phase and elapsed time without another provider event', () => {
  const clock = { t: 127_000 };
  const shell = runShell({ clock });
  const progress = { turnId: 't2', startedAt: 2_000, phase: 'waiting-choice' };
  shell.msg({ type: 'session-restored', sessionId: 'A', viewGeneration: 3, transcript: [], progress });
  const label = () => shell.el('insrc-progress').querySelector('.plabel')?.textContent;
  const status = () => (shell.el('insrc-progress') as BodyStub).attrs['aria-label'];
  assert.equal(label(), '⏸');
  assert.equal(status(), 'waiting for choice…');
  assert.equal(shell.el('insrc-elapsed').textContent, '2:05');
  for (const target of [
    { sessionId: 'B', viewGeneration: 3, turnId: 't2' },
    { sessionId: 'A', viewGeneration: 2, turnId: 't2' },
    { sessionId: 'A', viewGeneration: 3, turnId: 't1' },
  ]) {
    shell.msg({ type: 'turn-progress', target, progress: null });
    shell.msg({ type: 'turn-event', target, event: { kind: 'done', turnId: target.turnId, ok: true } });
    assert.equal(status(), 'waiting for choice…');
    assert.equal(label(), '⏸');
  }
  shell.msg({ type: 'session-restored', sessionId: 'B', viewGeneration: 2, transcript: [] });
  clock.t += 1_000;
  shell.tickIntervals();
  assert.equal(shell.el('insrc-elapsed').textContent, '2:06');
  shell.msg({ type: 'session-restored', sessionId: 'B', viewGeneration: 4, transcript: [], progress: { turnId: 'old', phase: 'working' } });
  assert.equal(label(), '⟳');
  assert.equal(status(), 'working…');
  assert.equal(shell.el('insrc-elapsed').textContent, '');
});

test('chat shell binds Stop to a pending run before the provider spawns', () => {
  const v = runShell();
  v.msg({ type: 'session-restored', sessionId: 'a', viewGeneration: 1, pendingTurnId: 'pending-a', transcript: [] });
  fire(v.el('insrc-prompt'), 'click');
  assert.deepEqual(v.sent.at(-1), { type: 'cancel-turn', target: { sessionId: 'a', viewGeneration: 1, turnId: 'pending-a' } });
  v.msg({ type: 'session-restored', sessionId: 'b', viewGeneration: 2, pendingTurnId: 'pending-b', transcript: [] });
  fire(v.el('insrc-prompt'), 'click');
  assert.deepEqual(v.sent.at(-1), { type: 'cancel-turn', target: { sessionId: 'b', viewGeneration: 2, turnId: 'pending-b' } });
});

test("chat shell: an informational line's done does not end a running turn, and the turn's own done and error still do", () => {
  const v = runShell();
  const prog = v.el('insrc-progress') as BodyStub & { className?: string };
  const prompt = v.el('insrc-prompt') as BodyStub;
  v.msg({ type: 'session-restored', sessionId: 's1', transcript: [], mode: 'manual' });
  v.msg({ type: 'turn-running', sessionId: 's1' });
  assert.deepEqual([prog.className, prompt.textContent], ['progress', '\u25a0'], 'working, with Stop');

  // An informational line (a retry note) arrives under its own turn id, closed by a marked done: still running.
  v.msg({ type: 'turn-event', event: { kind: 'assistant-delta', turnId: 'queue-retry-x', text: 'the turn failed with overloaded; retrying (attempt 1 of 3)' } });
  v.msg({ type: 'turn-event', event: { kind: 'done', turnId: 'queue-retry-x', ok: true }, info: true });
  assert.deepEqual([prog.className, prompt.textContent], ['progress', '\u25a0'], 'the line did not end the turn');

  // The turn's own done ends it.
  v.msg({ type: 'turn-event', event: { kind: 'done', turnId: 't1', ok: true } });
  assert.deepEqual([prog.className, prompt.textContent], ['progress idle', '\u276f'], "the turn's done ends it");

  // So does the turn's own error, and a done that is not marked, whatever its turn id, is read as a turn's.
  v.msg({ type: 'turn-running', sessionId: 's1' });
  v.msg({ type: 'turn-event', event: { kind: 'error', turnId: 't2', message: 'boom' } });
  assert.deepEqual([prog.className, prompt.textContent], ['progress idle', '\u276f'], "the turn's error ends it");
});

test('E202611031bd72813:S001 t4 (now Story 546198e11c24c1e3/s1): #insrc-active chip sits LEFT of the .right history chip; active-list populates dot-coded menu rows; activating one posts open-chat { chatId }', () => {
  const s = runShell();
  // layout: the active chip precedes the .right (history) span in the chrome
  const chromeAt = s.html.indexOf('class="chrome"');
  const actAt = s.html.indexOf('id="insrc-active"');
  const rightAt = s.html.indexOf('class="right"');
  const histAt = s.html.indexOf('id="insrc-history"');
  assert.ok(chromeAt !== -1 && actAt > chromeAt && actAt < rightAt && histAt > rightAt, 'active chip is left of .right; history stays right-aligned in .right');
  const act = s.el('insrc-active');
  const actMenu = s.el('insrc-actmenu');
  const rowLabel = (r: BodyStub): string => r.querySelector('.lbl')!.textContent;
  const rowDot = (r: BodyStub): string => r.querySelector('.sub')!.getAttribute('data-dot')!;
  s.msg({ type: 'active-list', chats: [
    { id: 'a', title: 'Chat A', status: 'waiting-input', lastActivityAt: 1 },
    { id: 'b', title: 'Chat B', status: 'working', lastActivityAt: 2 },
    { id: 'c', title: 'Chat C', status: 'done', lastActivityAt: 3 },
  ] });
  // open the menu (the trigger's click handler renders + opens it)
  fire(act, 'click');
  const rows = actMenu.children;
  assert.equal(rows.length, 3, 'three entries');
  assert.equal(rowLabel(rows[0]!), 'Chat A', 'label is the title');
  assert.equal(rows[0]!.querySelector('.sub')!.textContent, '●', 'the status-dot sub carries the ● glyph');
  assert.equal(rowLabel(rows[1]!), 'Chat B');
  assert.equal(rowLabel(rows[2]!), 'Chat C');
  // ac1: EACH entry carries its OWN indicator — waiting-input red, working yellow, done green —
  // and the shell CSS consumes data-dot, so the popup paints every row in its status colour
  assert.deepEqual(rows.map(rowDot), ['red', 'yellow', 'green'], 'per-row data-dot: red/yellow/green by status');
  assert.ok(s.html.includes('.popup .item .sub[data-dot="red"]{color:var(--red);}'), 'CSS consumes data-dot=red');
  assert.ok(s.html.includes('.popup .item .sub[data-dot="yellow"]{color:var(--warn);}'), 'CSS consumes data-dot=yellow');
  assert.ok(s.html.includes('.popup .item .sub[data-dot="green"]{color:var(--pass);}'), 'CSS consumes data-dot=green');
  // the dot colour rides on the row's dataset; here the chip glyph carries the aggregate status
  const chip = s.el('insrc-actchip') as unknown as { dataset: Record<string, string> };
  assert.equal(chip.dataset.urgent, 'waiting-input', 'chip glyph shows the most urgent status (red)');
  // activating a row posts the SAME open-chat { chatId } the history dropdown posts
  const bRow = rows.find((r) => rowLabel(r) === 'Chat B')!;
  (bRow as unknown as { onclick: () => void }).onclick();
  assert.deepEqual(s.sent.at(-1), { type: 'open-chat', chatId: 'b' });
  // selecting a differently-ranked row (working) must NOT override the aggregate chip glyph
  assert.equal(chip.dataset.urgent, 'waiting-input', 'the chip keeps the most urgent status, not the selected row');
  // a later active-list re-settles the chip; reopening the menu re-renders it (pickChat closed it).
  s.msg({ type: 'active-list', chats: [{ id: 'c', title: 'Chat C', status: 'done', lastActivityAt: 3 }] });
  assert.equal(chip.dataset.urgent, 'done', 'with only a done chat left, the chip goes green');
  fire(act, 'click');
  assert.equal(actMenu.children.length, 1, 'the menu re-renders to the one remaining chat');
  assert.equal(rowDot(actMenu.children[0]!), 'green', 'the re-rendered row carries data-dot=green');
});

test('E202611031bd72813:S001 t4 (now Story 546198e11c24c1e3/s1): TRUE end-to-end round trip — activating an active-menu row posts open-chat, the real host receives it, and answers session-restored for that chat', () => {
  const posted: unknown[] = [];
  let onMsg: ((m: unknown) => void) | undefined;
  let html = '';
  const channel: ChatPanelChannel = {
    setHtml: (h) => { html = h; },
    postMessage: (m) => { posted.push(m); },
    onMessage: (l) => { onMsg = l as (m: unknown) => void; },
    onDidDispose: () => {},
    reveal: () => {},
    dispose: () => {},
  };
  const store = createInMemoryChatSessionStore();
  const s = runShell({ store, channel });
  const a = store.create('claude' as never);
  const b = store.create('claude' as never);
  store.save(a);
  store.save(b);
  const act = s.el('insrc-active');
  const actMenu = s.el('insrc-actmenu');
  // the host posts the active list; the shell caches it and renders the menu on open
  s.msg({ type: 'active-list', chats: [
    { id: a.id, title: 'Chat A', status: 'done', lastActivityAt: 1 },
    { id: b.id, title: 'Chat B', status: 'done', lastActivityAt: 2 },
  ] });
  // activate Chat B (open the menu, then invoke its row's click handler, like a browser click)
  fire(act, 'click');
  const bRow = actMenu.children.find((r) => r.querySelector('.lbl')!.textContent === 'Chat B')!;
  (bRow as unknown as { onclick: () => void }).onclick();
  const last = s.sent.at(-1) as { type: string; chatId: string };
  assert.deepEqual(last, { type: 'open-chat', chatId: b.id }, 'the shell posted open-chat for the selected chat');
  // forward it through the channel to the REAL host (webview -> host)
  onMsg?.({ v: 1, payload: last });
  // the host must answer session-restored for chat B
  const restored = posted.filter((m) => (m as { payload?: { type?: string } }).payload?.type === 'session-restored').at(-1) as { payload: { sessionId: string } };
  assert.ok(restored !== undefined, 'the host answered session-restored');
  assert.equal(restored.payload.sessionId, b.id, 'the round trip opened chat B end to end (shell selection -> host -> restore)');
});


// ISSUE-3fdb2b75703e6f09: execute the real restore handler and selector callbacks.
const runConfigCatalog = [{ id: 'claude', label: 'Claude CLI', models: [{ id: 'claude-opus', alias: 'opus', name: 'Opus', efforts: ['medium', 'high'] }] }];
const clickControl = (e: BodyStub): void => {
  const handler = (e as Stub)['onclick'] as ((event: { stopPropagation(): void }) => void) | undefined;
  assert.ok(handler, `${e.id} has a working click binding`);
  handler({ stopPropagation() {} });
};

test('history run-config restores provider model and effort across sessions and legacy defaults in the executable shell', () => {
  const v = runShell({ catalog: runConfigCatalog });
  const restore = (provider: string, model: string, effort: string): void => {
    v.msg({ type: 'session-restored', sessionId: provider, transcript: [], total: 0 });
    v.msg({ type: 'run-config', provider, model, effort });
  };
  restore('claude', 'opus', 'high');
  assert.match(v.el('insrc-runbtn').innerHTML, /claude.*opus/);
  assert.equal(v.el('insrc-effortlabel').textContent, 'high');
  restore('codex', 'saved-model-outside-catalog', 'medium');
  assert.match(v.el('insrc-runbtn').innerHTML, /codex.*saved-model-outside-catalog/);
  assert.equal(v.el('insrc-effortlabel').textContent, 'medium');
  restore('claude', 'opus', 'high');
  assert.equal(v.el('insrc-runbtn').getAttribute('data-model'), 'opus');
  assert.equal(v.el('insrc-runbtn').getAttribute('data-provider'), 'claude');
  assert.equal(v.el('insrc-effortlabel').textContent, 'high');
  restore('claude', '<img onerror=alert(1)>', '');
  assert.match(v.el('insrc-runbtn').innerHTML, /&lt;img/);
  assert.doesNotMatch(v.el('insrc-runbtn').innerHTML, /<img/);
  restore('claude', '', '');
  assert.match(v.el('insrc-runbtn').innerHTML, /default/);
  assert.equal(v.el('insrc-effortlabel').textContent, 'default');
});

test('new-session model and effort controls open and apply selections in the executable shell', () => {
  const v = runShell({ catalog: runConfigCatalog });
  v.msg({ type: 'session-restored', sessionId: 'draft', transcript: [], total: 0 });
  v.msg({ type: 'run-config', provider: 'claude', model: '', effort: '' });
  clickControl(v.el('insrc-runbtn'));
  assert.equal(v.el('insrc-runbtn').getAttribute('aria-expanded'), 'true');
  const modelRows = v.el('insrc-modelpane').children;
  assert.ok(modelRows.length >= 2, 'catalog model rows are rendered');
  clickControl(modelRows.at(-1)!);
  assert.deepEqual(v.sent.at(-1), { type: 'set-run-config', model: 'claude-opus' });
  v.msg({ type: 'run-config', provider: 'claude', model: 'claude-opus', effort: '' });
  assert.match(v.el('insrc-runbtn').innerHTML, /opus/);
  clickControl(v.el('insrc-effortbtn'));
  assert.equal(v.el('insrc-runbtn').getAttribute('aria-expanded'), 'false');
  assert.equal(v.el('insrc-effortbtn').getAttribute('aria-expanded'), 'true');
  clickControl(v.el('insrc-notches').children.at(-1)!);
  assert.deepEqual(v.sent.at(-1), { type: 'set-run-config', effort: 'high' });
  v.msg({ type: 'run-config', provider: 'claude', model: 'claude-opus', effort: 'high' });
  assert.equal(v.el('insrc-effortlabel').textContent, 'high');
  assert.ok(v.el('insrc-runpop').listeners['click']?.length, 'menu consumes inside clicks before document dismissal');
  assert.ok(v.el('insrc-effortpop').listeners['click']?.length, 'slider consumes inside clicks before document dismissal');
});

// ---- Story 546198e11c24c1e3/s1: rendered provider icons + trigger/reconcile/keyboard behaviour ----
// These run the REAL shell script and read the RENDERED innerHTML / attributes, so each
// subject below is evidenced by the webview's own output (not by pinning a source string).

const chatEntries = (prov: 'claude' | 'codex'): Array<Record<string, unknown>> => [
  { id: 'a', title: 'Chat A', provider: prov, status: 'done', lastActivityAt: 1 },
  { id: 'b', title: 'Chat B', provider: prov === 'claude' ? 'codex' : 'vibe', status: 'working', lastActivityAt: 2 },
];

test('E202611031bd72813:S001 t4 (now Story 546198e11c24c1e3/s1): a rendered menu row and both triggers inline the REAL provider SVG (not a source string), and the empty active trigger reads "no active work"', () => {
  const v = runShell();
  v.msg({ type: 'active-list', chats: chatEntries('claude') });
  v.msg({ type: 'history-list', chats: chatEntries('claude') });
  const act = v.el('insrc-active');
  const hs = v.el('insrc-history');
  const actMenu = v.el('insrc-actmenu');

  // A rendered active-menu row's innerHTML carries the provider's real inline SVG (mitem -> pico()).
  fire(act, 'click');
  assert.equal(actMenu.children.length, 2, 'two active rows');
  assert.ok(actMenu.children[0]!.innerHTML.includes(PROVIDER_ICON_SVGS.claude), 'row A inlines the Claude SVG');
  assert.ok(actMenu.children[1]!.innerHTML.includes(PROVIDER_ICON_SVGS.codex), 'row B inlines the Codex SVG');

  // The history menu's persisted-chat rows carry the same real per-row SVG (historyRow -> pico()).
  fire(hs, 'click');
  const histMenu = v.el('insrc-histmenu');
  assert.equal(histMenu.children.length, 2, 'two history rows only — Story e0821209d94791d0/s1 moved new-chat to the chrome button');
  assert.ok(histMenu.children[0]!.innerHTML.includes(PROVIDER_ICON_SVGS.claude), 'history row A inlines the Claude SVG');
  assert.ok(histMenu.children[1]!.innerHTML.includes(PROVIDER_ICON_SVGS.codex), 'history row B inlines the Codex SVG');

  // Both triggers render the settled chat's icon + title (chatTrig -> pico(e.provider)).
  v.msg({ type: 'session-restored', sessionId: 'b', transcript: [], firstIndex: 0, total: 0 });
  assert.ok(act.innerHTML.includes(PROVIDER_ICON_SVGS.codex), 'the active trigger inlines the Codex SVG');
  assert.ok(act.innerHTML.includes('Chat B'), 'the active trigger labels the settled chat');
  assert.ok(hs.innerHTML.includes(PROVIDER_ICON_SVGS.codex), 'the history trigger inlines the Codex SVG');
  assert.ok(hs.innerHTML.includes('Chat B'), 'the history trigger labels the settled chat');

  // The empty active trigger (a restored session absent from the active list) reads the new placeholder.
  v.msg({ type: 'session-restored', sessionId: 'gone', transcript: [], firstIndex: 0, total: 0 });
  assert.ok(act.innerHTML.includes('no active work'), "the empty active trigger reads 'no active work'");
  assert.doesNotMatch(act.innerHTML, /active…/, "the old 'active…' placeholder is gone");
});

test('E202611031bd72813:S001 t4 (now Story 546198e11c24c1e3/s1): activating a row writes the selection optimistically (both triggers re-render to the chosen chat before any host reply) and posts open-chat/new-chat', () => {
  const v = runShell();
  v.msg({ type: 'active-list', chats: chatEntries('claude') });
  v.msg({ type: 'history-list', chats: chatEntries('claude') });
  const act = v.el('insrc-active');
  const hs = v.el('insrc-history');
  const actMenu = v.el('insrc-actmenu');

  fire(act, 'click');
  const bRow = actMenu.children.find((r) => r.querySelector('.lbl')!.textContent === 'Chat B')!;
  (bRow as unknown as { onclick: () => void }).onclick();
  assert.deepEqual(v.sent.at(-1), { type: 'open-chat', chatId: 'b' });
  // Optimistic: no session-restored arrived, yet both triggers already show Chat B + its icon.
  assert.ok(act.innerHTML.includes('Chat B'), 'the active trigger re-rendered optimistically');
  assert.ok(act.innerHTML.includes(PROVIDER_ICON_SVGS.codex), 'with the Codex icon');
  assert.ok(hs.innerHTML.includes('Chat B'), 'the history trigger re-rendered optimistically');

  // Story e0821209d94791d0/s1: the history menu has no new… row; the #insrc-newchat chrome button
  // posts new-chat (subject 5 history activation).
  fire(hs, 'click');
  const histMenu = v.el('insrc-histmenu');
  assert.equal(histMenu.children.length, 2, 'persisted rows only — no new… row');
  const nc = v.el('insrc-newchat');
  fire(nc, 'click');
  assert.deepEqual(v.sent.at(-1), { type: 'new-chat', provider: '' });
});

test('ISSUE-0d3939248a956860: opening the history menu on a fresh (draft) chat focuses the TOP row WITHOUT scrolling to it; arrow keys still scroll', () => {
  // Where the menu then sits is layout, which this fake DOM does not model:
  // history-menu-browser.live.test.ts checks it in a real browser.
  const v = runShell();
  v.msg({ type: 'history-list', chats: chatEntries('claude') });
  const hs = v.el('insrc-history');
  const histMenu = v.el('insrc-histmenu');

  fire(hs, 'click');
  const rows = histMenu.children;
  assert.equal(rows.length, 2, 'persisted rows only — Story e0821209d94791d0/s1 removed the new… row');
  const topRow = rows[0]!;
  assert.equal(topRow.getAttribute('tabindex'), '0', 'the top row carries the roving focus');
  // The script runs in its own realm: compare the focus options by value, not by prototype.
  assert.equal(JSON.stringify((topRow as unknown as { focusedWith: unknown }).focusedWith), '{"preventScroll":true}', 'focused without scrolling to it');

  fire(histMenu, 'keydown', { key: 'ArrowDown', preventDefault() {}, stopPropagation() {} });
  assert.equal(rows[1]!.getAttribute('tabindex'), '0', 'ArrowDown moves to the next chat');
  assert.equal((rows[1] as unknown as { focusedWith: unknown }).focusedWith, 'scroll', 'keyboard moves use a scrolling focus');
});

test('E202611031bd72813:S001 t4 (now Story 546198e11c24c1e3/s1): activating a persisted history row posts open-chat (not new-chat) even when that chat is absent from the active list', () => {
  const v = runShell();
  // Chat B is a persisted history chat that is NOT in the active list — the persisted-history
  // path must still open it. The open-chat/new-chat split is by row kind, not active membership.
  v.msg({ type: 'active-list', chats: [{ id: 'a', title: 'Chat A', provider: 'claude', status: 'done', lastActivityAt: 1 }] });
  v.msg({ type: 'history-list', chats: chatEntries('claude') });
  const act = v.el('insrc-active');
  const hs = v.el('insrc-history');

  fire(hs, 'click');
  const histMenu = v.el('insrc-histmenu');
  const bRow = histMenu.children.find((r) => r.querySelector('.lbl')!.textContent === 'Chat B')!;
  (bRow as unknown as { onclick: () => void }).onclick();

  // A persisted history row posts open-chat, never new-chat.
  assert.deepEqual(v.sent.at(-1), { type: 'open-chat', chatId: 'b' });
  // The history trigger optimistically re-renders to the chosen chat with its provider icon.
  assert.ok(hs.innerHTML.includes('Chat B'), 'the history trigger re-rendered to the persisted chat');
  assert.ok(hs.innerHTML.includes(PROVIDER_ICON_SVGS.codex), 'with the Codex icon');
  // Chat B is absent from the active list, so the active trigger stays empty until the host confirms.
  assert.ok(act.innerHTML.includes('no active work'), 'the active trigger does not claim a chat absent from the active list');
});

test('E202611031bd72813:S001 t4 (now Story 546198e11c24c1e3/s1): session-restored settles BOTH triggers on the restored chat (and clears one absent from a list)', () => {
  const v = runShell();
  v.msg({ type: 'active-list', chats: chatEntries('claude') });
  v.msg({ type: 'history-list', chats: chatEntries('claude') });
  const act = v.el('insrc-active');
  const hs = v.el('insrc-history');

  v.msg({ type: 'session-restored', sessionId: 'b', transcript: [], firstIndex: 0, total: 0 });
  assert.ok(act.innerHTML.includes('Chat B'), 'active trigger settled on the restored chat');
  assert.ok(hs.innerHTML.includes('Chat B'), 'history trigger settled on the restored chat');
  assert.ok(act.innerHTML.includes(PROVIDER_ICON_SVGS.codex), 'with its provider icon');

  // A restored session absent from BOTH lists clears both triggers.
  v.msg({ type: 'session-restored', sessionId: 'x', transcript: [], firstIndex: 0, total: 0 });
  assert.ok(act.innerHTML.includes('no active work'), 'an absent restored chat clears the active trigger');
  assert.ok(hs.innerHTML.includes('new…'), 'and the history trigger');
});

test('E202611031bd72813:S001 t4 (now Story 546198e11c24c1e3/s1): a history-list-only response (a rejected open-chat) recovers BOTH triggers to the confirmed session', () => {
  const v = runShell();
  // A confirmed session A; B is cached in BOTH the active and history lists.
  v.msg({ type: 'session-restored', sessionId: 'a', transcript: [], firstIndex: 0, total: 0 });
  v.msg({ type: 'active-list', chats: chatEntries('claude') });
  v.msg({ type: 'history-list', chats: chatEntries('claude') });
  const act = v.el('insrc-active');
  const hs = v.el('insrc-history');
  const actMenu = v.el('insrc-actmenu');

  // The user optimistically opens B (pickChat): both triggers re-render to B before any host reply.
  fire(act, 'click');
  const bRow = actMenu.children.find((r) => r.querySelector('.lbl')!.textContent === 'Chat B')!;
  (bRow as unknown as { onclick: () => void }).onclick();
  assert.deepEqual(v.sent.at(-1), { type: 'open-chat', chatId: 'b' });
  assert.ok(act.innerHTML.includes('Chat B'), 'the active trigger shows the optimistic B');
  assert.ok(hs.innerHTML.includes('Chat B'), 'the history trigger shows the optimistic B');

  // The host REJECTS the open: a history-list WITHOUT B arrives (no session-restored), while B
  // remains cached in actEntries. reconcile() must re-settle BOTH triggers to the confirmed session A.
  v.msg({ type: 'history-list', chats: [{ id: 'a', title: 'Chat A', provider: 'claude', lastActivityAt: 1 }] });
  assert.ok(hs.innerHTML.includes('Chat A'), 'the history trigger recovered to the confirmed session A');
  assert.ok(!hs.innerHTML.includes('Chat B'), 'the rejected B is gone from the history trigger');
  assert.ok(act.innerHTML.includes('Chat A'), 'the active trigger recovered to the confirmed session A (no active-list message)');
  assert.ok(!act.innerHTML.includes('Chat B'), 'the rejected B is gone from the active trigger');
});

test('E202611031bd72813:S001 t4 (now Story 546198e11c24c1e3/s1): active-list reconcile re-settles the active trigger to the confirmed session (dropped from active -> cleared)', () => {
  const v = runShell();
  v.msg({ type: 'active-list', chats: chatEntries('claude') });
  v.msg({ type: 'history-list', chats: chatEntries('claude') });
  const act = v.el('insrc-active');
  const hs = v.el('insrc-history');

  v.msg({ type: 'session-restored', sessionId: 'b', transcript: [], firstIndex: 0, total: 0 });
  assert.ok(act.innerHTML.includes('Chat B'), 'active trigger settled on B');

  // The host re-posts the active list without B (aged out of active work): the active trigger clears,
  // but the history trigger stays (B is still a persisted chat).
  v.msg({ type: 'active-list', chats: [{ id: 'a', title: 'Chat A', provider: 'claude', status: 'done', lastActivityAt: 1 }] });
  assert.ok(act.innerHTML.includes('no active work'), 'the active trigger cleared (B dropped from the active list)');
  assert.ok(hs.innerHTML.includes('Chat B'), 'the history trigger still shows the persisted chat');
});

test('E202611031bd72813:S001 t4 (now Story 546198e11c24c1e3/s1): the menu keyboard moves the roving tabindex (ArrowDown/ArrowUp/Home/End) and Escape closes', () => {
  const v = runShell();
  v.msg({ type: 'active-list', chats: [
    { id: 'a', title: 'Chat A', provider: 'claude', status: 'done', lastActivityAt: 1 },
    { id: 'b', title: 'Chat B', provider: 'codex', status: 'working', lastActivityAt: 2 },
    { id: 'c', title: 'Chat C', provider: 'vibe', status: 'done', lastActivityAt: 3 },
  ] });
  const act = v.el('insrc-active');
  const actMenu = v.el('insrc-actmenu');
  const key = (k: string): Record<string, unknown> => ({ key: k, preventDefault() {}, stopPropagation() {} });

  fire(act, 'click');
  assert.equal(act.getAttribute('aria-expanded'), 'true', 'the menu is open');
  const rows = actMenu.children;
  assert.equal(rows.length, 3, 'three rows');
  assert.equal(rows[0]!.getAttribute('tabindex'), '0', 'open focuses the first row');
  assert.equal(rows[1]!.getAttribute('tabindex'), '-1', 'the rest are -1');
  assert.equal(rows[2]!.getAttribute('tabindex'), '-1', 'the rest are -1');

  fire(actMenu, 'keydown', key('ArrowDown'));
  assert.equal(rows[0]!.getAttribute('tabindex'), '-1', 'ArrowDown unfocuses A');
  assert.equal(rows[1]!.getAttribute('tabindex'), '0', 'and focuses B');
  fire(actMenu, 'keydown', key('ArrowDown'));
  assert.equal(rows[2]!.getAttribute('tabindex'), '0', 'ArrowDown focuses C');
  fire(actMenu, 'keydown', key('ArrowDown'));
  assert.equal(rows[0]!.getAttribute('tabindex'), '0', 'ArrowDown wraps to A');
  fire(actMenu, 'keydown', key('ArrowUp'));
  assert.equal(rows[2]!.getAttribute('tabindex'), '0', 'ArrowUp wraps to C');
  fire(actMenu, 'keydown', key('Home'));
  assert.equal(rows[0]!.getAttribute('tabindex'), '0', 'Home focuses A');
  fire(actMenu, 'keydown', key('End'));
  assert.equal(rows[2]!.getAttribute('tabindex'), '0', 'End focuses C');

  // Enter activates the focused row (C after End) — open-chat + close.
  fire(actMenu, 'keydown', key('Enter'));
  assert.deepEqual(v.sent.at(-1), { type: 'open-chat', chatId: 'c' }, 'Enter activates the focused row');
  assert.equal(act.getAttribute('aria-expanded'), 'false', 'Enter closes the menu');

  fire(act, 'click');
  assert.equal(act.getAttribute('aria-expanded'), 'true', 'menu re-opens for Escape');
  fire(actMenu, 'keydown', key('Escape'));
  assert.equal(act.getAttribute('aria-expanded'), 'false', 'Escape closes the menu');

  // Tab also closes (a roving menu must not trap focus).
  fire(act, 'click');
  assert.equal(act.getAttribute('aria-expanded'), 'true', 'menu re-opens for Tab');
  fire(actMenu, 'keydown', key('Tab'));
  assert.equal(act.getAttribute('aria-expanded'), 'false', 'Tab closes the menu');
});

test('E202611031bd72813:S001 t4 (now Story 546198e11c24c1e3/s1): an unknown provider falls back to an empty .pico (no broken SVG or image)', () => {
  const v = runShell();
  v.msg({ type: 'active-list', chats: [{ id: 'x', title: 'Mystery', provider: 'mystery', status: 'done', lastActivityAt: 1 }] });
  v.msg({ type: 'history-list', chats: [{ id: 'x', title: 'Mystery', provider: 'mystery', lastActivityAt: 1 }] });
  const act = v.el('insrc-active');
  fire(act, 'click');
  const row = v.el('insrc-actmenu').children[0]!;
  // pico('mystery') -> '' — the row still labels itself but carries NO provider SVG or image.
  assert.equal(row.querySelector('.lbl')!.textContent, 'Mystery', 'the row still renders its title');
  assert.ok(!row.innerHTML.includes('<svg'), 'no SVG for an unknown provider');
  assert.ok(!row.innerHTML.includes('<img'), 'and no image tag');
});

test('E202611031bd72813:S001 t4 (now Story 546198e11c24c1e3/s1): session-restored-before-list ordering settles BOTH triggers once the lists arrive', () => {
  const v = runShell();
  const act = v.el('insrc-active');
  const hs = v.el('insrc-history');

  // The session arrives BEFORE either list: neither dropdown knows the id yet.
  v.msg({ type: 'session-restored', sessionId: 'b', transcript: [], firstIndex: 0, total: 0 });
  assert.ok(act.innerHTML.includes('no active work'), 'before the lists, the active trigger is empty');
  assert.ok(hs.innerHTML.includes('new…'), 'before the lists, the history trigger is empty');

  // The lists arrive afterwards: reconcile() settles BOTH triggers on the restored chat.
  v.msg({ type: 'active-list', chats: chatEntries('claude') });
  v.msg({ type: 'history-list', chats: chatEntries('claude') });
  assert.ok(act.innerHTML.includes('Chat B'), 'the active trigger settles on the restored chat once the active list arrives');
  assert.ok(act.innerHTML.includes(PROVIDER_ICON_SVGS.codex), 'with its provider icon');
  assert.ok(hs.innerHTML.includes('Chat B'), 'the history trigger settles on the restored chat once the history list arrives');
});

test("E202611031bd72813:S001 t4 (now Story 546198e11c24c1e3/s1): the 'vibe' provider branch inlines the Vibe SVG too, not just Claude/Codex", () => {
  const v = runShell();
  v.msg({ type: 'active-list', chats: chatEntries('codex') });
  const act = v.el('insrc-active');
  fire(act, 'click');
  const actMenu = v.el('insrc-actmenu');
  assert.equal(actMenu.children.length, 2, 'two active rows (codex/vibe)');
  assert.ok(actMenu.children[1]!.innerHTML.includes(PROVIDER_ICON_SVGS.vibe), 'row B inlines the Vibe SVG');
});

test('E202611031bd72813:S001 t4 (now Story 546198e11c24c1e3/s1; Story e0821209d94791d0/s1): with a run-config provider set, the #insrc-newchat button posts new-chat carrying that provider', () => {
  const v = runShell();
  v.msg({ type: 'active-list', chats: chatEntries('claude') });
  v.msg({ type: 'history-list', chats: chatEntries('claude') });
  v.msg({ type: 'run-config', provider: 'codex', model: '', effort: '' });
  const nc = v.el('insrc-newchat');
  fire(nc, 'click');
  assert.deepEqual(v.sent.at(-1), { type: 'new-chat', provider: 'codex' });
});

// Send chat prompts with Enter (Story d15a24eb41e0771c/s1).
export type Composer = BodyStub & { value: string; selectionStart: number; selectionEnd: number; setRangeText?: (t: string, s: number, e: number, mode: string) => void; focusedWith?: unknown };
export function composer(v: Shell, text: string, start = text.length, end = start): Composer {
  const box = v.el('insrc-input') as Composer;
  box.value = text;
  box.selectionStart = start;
  box.selectionEnd = end;
  box.setRangeText = (t, s, e) => { box.value = box.value.slice(0, s) + t + box.value.slice(e); box.selectionStart = box.selectionEnd = s + t.length; };
  return box;
}
/** Press Enter in the box; true when the handler stopped the browser's own action. */
function pressEnter(box: Composer, modifiers: Record<string, unknown> = {}): boolean {
  let prevented = false;
  fire(box, 'keydown', { key: 'Enter', preventDefault: () => { prevented = true; }, ...modifiers });
  return prevented;
}

test('composer: Enter submits and prevents the line break', () => {
  const v = runShell({ queue: true });
  const box = composer(v, 'hello');
  assert.equal(pressEnter(box), true);
  assert.deepEqual(ofType(v, 'submit-turn').map((m) => m['text']), ['hello']);
  assert.equal(box.value, '');
});

test('composer: Enter while a turn is running still submits', () => {
  const v = runShell({ queue: true });
  v.msg({ type: 'session-restored', sessionId: 's1', transcript: [], firstIndex: 0, total: 0 });
  v.msg({ type: 'turn-running', sessionId: 's1' });
  pressEnter(composer(v, 'next'));
  assert.deepEqual(ofType(v, 'submit-turn').map((m) => m['text']), ['next']);
});

test('composer: Enter on an empty box sends nothing and adds no line break', () => {
  const v = runShell({ queue: true });
  for (const text of ['', '   ']) {
    const box = composer(v, text);
    assert.equal(pressEnter(box), true, 'no line break is left for the browser to add');
    assert.equal(box.value, text);
  }
  assert.deepEqual(ofType(v, 'submit-turn'), []);
});

test('composer: Ctrl+Enter inserts a line at the caret and does not submit', () => {
  const v = runShell({ queue: true });
  const box = composer(v, 'abef', 2);
  assert.equal(pressEnter(box, { ctrlKey: true }), true);
  assert.equal(box.value, 'ab\nef');
  assert.equal(box.selectionStart, 3, 'the caret sits after the new line');
  assert.deepEqual(ofType(v, 'submit-turn'), []);
});

test('composer: Ctrl+Enter replaces a selection with one line', () => {
  const v = runShell({ queue: true });
  const box = composer(v, 'abXXef', 2, 4);
  pressEnter(box, { ctrlKey: true });
  assert.equal(box.value, 'ab\nef');
  assert.equal(box.selectionEnd, 3);
});

test('composer: Cmd+Enter inserts a line and does not submit', () => {
  const v = runShell({ queue: true });
  const box = composer(v, 'ab');
  assert.equal(pressEnter(box, { metaKey: true }), true);
  assert.equal(box.value, 'ab\n');
  assert.deepEqual(ofType(v, 'submit-turn'), []);
});

test('composer: Ctrl+Shift+Enter is a new line, never a send', () => {
  const v = runShell({ queue: true });
  const box = composer(v, 'ab');
  pressEnter(box, { ctrlKey: true, shiftKey: true });
  assert.equal(box.value, 'ab\n');
  assert.deepEqual(ofType(v, 'submit-turn'), []);
});

test("composer: Shift+Enter does not submit and leaves the browser's line break", () => {
  const v = runShell({ queue: true });
  for (const modifiers of [{ shiftKey: true }, { altKey: true }]) {
    const box = composer(v, 'ab');
    assert.equal(pressEnter(box, modifiers), false, 'left to the browser');
    assert.equal(box.value, 'ab');
  }
  assert.deepEqual(ofType(v, 'submit-turn'), []);
});

test('composer: an Enter confirming an IME composition does not submit', () => {
  const v = runShell({ queue: true });
  for (const composing of [{ isComposing: true }, { keyCode: 229 }]) {
    const box = composer(v, 'ni');
    assert.equal(pressEnter(box, composing), false);
    assert.equal(box.value, 'ni');
  }
  assert.deepEqual(ofType(v, 'submit-turn'), []);
});

test('composer: the placeholders state the new keys', () => {
  const v = runShell({ queue: true });
  assert.ok(v.html.includes('Enter send \u00b7 Ctrl+Enter new line'));
  v.msg({ type: 'session-restored', sessionId: 's1', transcript: [], firstIndex: 0, total: 0 });
  v.msg({ type: 'turn-running', sessionId: 's1' });
  assert.ok((v.el('insrc-input') as BodyStub & { placeholder?: string }).placeholder?.includes('Enter to queue \u00b7 Ctrl+Enter new line'));
  assert.ok(!v.html.includes('\u2318'), 'no Cmd shortcut is advertised');
});

test('shell: the jump button sits outside the transcript and a click returns focus to the prompt', () => {
  const v = runShell({ queue: true });
  assert.match(v.html, /<div id="insrc-termwrap" tabindex="-1"><div id="insrc-term" class="term"><\/div><button type="button" id="insrc-jump"[^>]* hidden>/);
  const box = composer(v, '');
  fire(v.el('insrc-jump'), 'click');
  assert.equal(box.focusedWith, 'scroll');
});

test('picker opens in the real webview script and recovers catalog over the host handshake without reloading an active turn', async () => {
  let shell: Shell | undefined;
  let receive: ((message: unknown) => void) | undefined;
  let dispose: (() => void) | undefined;
  let renders = 0;
  let requests = 0;
  let reachable = false;
  let release!: () => void;
  const hold = new Promise<void>(resolve => { release = resolve; });
  const adapter: StreamAdapter = {
    async *run(): AsyncIterable<TurnEvent> {
      yield { kind: 'assistant-delta', turnId: 'active-turn', text: 'working on it' };
      await hold;
      yield { kind: 'done', turnId: 'active-turn', ok: true };
    },
    cancel: () => { release(); }, decide: () => {}, capabilities: { resume: true },
  };
  const definitions = {
    version: 1, defaultFamily: 'cli-claude', families: [
      { id: 'cli-claude', cliKind: 'claude', displayName: 'Claude', models: [
        { id: 'claude-opus', aliases: ['opus'], displayName: 'Opus', efforts: ['high'] },
      ] },
    ],
  } as never;
  const channel: ChatPanelChannel = {
    setHtml: () => { renders += 1; },
    postMessage: message => {
      if (shell !== undefined) shell.msg((message as { payload: Record<string, unknown> }).payload);
    },
    onMessage: callback => { receive = callback; },
    onDidDispose: callback => { dispose = callback; },
    reveal: () => {},
    dispose: () => dispose?.(),
  };
  shell = runShell({
    channel,
    hostDeps: {
      providers: { available: ['claude'], get: () => adapter },
      definitions: async () => {
        requests += 1;
        if (!reachable) throw new Error('offline');
        return definitions;
      },
      catalogReachable: async () => reachable,
      catalogRetryMs: 5,
    },
  });
  let delivered = 0;
  const flush = (): void => {
    for (const payload of shell!.sent.slice(delivered)) receive?.({ v: 1, payload });
    delivered = shell!.sent.length;
  };
  try {
    flush();
    await waitFor(() => requests === 1);
    receive?.({ v: 1, payload: { type: 'submit-turn', text: 'keep this turn' } });
    const hasAnswer = () => allOf(shell!.term).some(node => node.innerHTML.includes('working on it') || node.textContent.includes('working on it'));
    await waitFor(hasAnswer);
    const before = shell.term.children[0];
    (shell.el('insrc-runbtn') as unknown as { onclick: (event: { stopPropagation(): void }) => void }).onclick({ stopPropagation() {} });
    assert.equal(shell.sent.at(-1)?.['type'], 'open-run-picker');
    flush();
    await waitFor(() => requests === 2 && /unavailable/i.test(shell!.el('insrc-popfoot').textContent));
    reachable = true;
    await waitFor(() => requests === 3 && shell!.el('insrc-modelpane').children.length === 2);
    assert.equal(renders, 1);
    assert.equal(shell.term.children[0], before);
    assert.ok(hasAnswer());
    assert.equal(shell.el('insrc-runbtn').getAttribute('aria-expanded'), 'true');
    const opus = shell.el('insrc-modelpane').children[1] as unknown as { onclick: () => void };
    opus.onclick();
    flush();
    assert.equal(shell.el('insrc-runbtn').getAttribute('data-model'), 'claude-opus');
  } finally {
    release();
    channel.dispose();
  }
});

// Story 37ba4df2d254b5ee/s1: session-local prompt history (ArrowUp/ArrowDown recall in the empty prompt).

/** Press a key in the composer; returns true when the handler preventDefault-ed it. */
function pressKey(box: Composer, k: string, modifiers: Record<string, unknown> = {}): boolean {
  let prevented = false;
  fire(box, 'keydown', { key: k, preventDefault: () => { prevented = true; }, ...modifiers });
  return prevented;
}
/** Type `text` into the box and submit it with Enter. */
function submitPrompt(box: Composer, text: string): void {
  box.value = text;
  box.selectionStart = box.selectionEnd = text.length;
  assert.equal(pressKey(box, 'Enter'), true, 'Enter submits');
  assert.equal(box.value, '', 'submit clears the box');
}

test('37ba4df2d254b5ee/s1: submitted prompts are captured and ArrowUp/ArrowDown in the empty box navigate them newest-first, clamped, ending empty (continuous Up-Up-Down-Down)', () => {
  const v = runShell({ queue: true });
  const box = composer(v, '');
  submitPrompt(box, 'first prompt');
  submitPrompt(box, 'second prompt');
  submitPrompt(box, 'second prompt'); // consecutive duplicate: stored once
  submitPrompt(box, 'third');
  assert.deepEqual(ofType(v, 'submit-turn').map((m) => m['text']), ['first prompt', 'second prompt', 'second prompt', 'third']);
  // Empty history edge is covered by the session reset below; here navigate continuously.
  assert.equal(pressKey(box, 'ArrowUp'), true); assert.equal(box.value, 'third'); assert.equal(box.selectionStart, 'third'.length, 'caret at end');
  assert.equal(pressKey(box, 'ArrowUp'), true); assert.equal(box.value, 'second prompt');
  assert.equal(pressKey(box, 'ArrowUp'), true); assert.equal(box.value, 'first prompt', 'clamps at the oldest, no wrap');
  assert.equal(pressKey(box, 'ArrowUp'), true); assert.equal(box.value, 'first prompt', 'still clamped');
  assert.equal(pressKey(box, 'ArrowDown'), true); assert.equal(box.value, 'second prompt');
  assert.equal(pressKey(box, 'ArrowDown'), true); assert.equal(box.value, 'third');
  assert.equal(pressKey(box, 'ArrowDown'), true); assert.equal(box.value, '', 'past the newest empties the box back to idle');
  assert.equal(pressKey(box, 'ArrowDown'), false, 'idle ArrowDown is default (not prevented)');
  // Nothing about history is posted to the host.
  assert.equal(v.sent.filter((m) => JSON.stringify(m).includes('promptHist')).length, 0);
});

test('37ba4df2d254b5ee/s1: recall entry requires an empty box; edits exit recall via the input event; modifier-only and modified arrows never touch recall; programmatic insert-into-input exits recall', () => {
  const v = runShell({ queue: true, hostDeps: { scratchpads: { enabled: true } } });
  const box = composer(v, '');
  submitPrompt(box, 'alpha');
  submitPrompt(box, 'beta');
  // Non-empty idle box: ArrowUp is default caret movement, not recall.
  box.value = 'draft';
  assert.equal(pressKey(box, 'ArrowUp'), false, 'ArrowUp in a non-empty idle box is not intercepted');
  assert.equal(box.value, 'draft');
  // Enter recall from the empty box, then a real edit exits recall.
  box.value = '';
  assert.equal(pressKey(box, 'ArrowUp'), true); assert.equal(box.value, 'beta');
  assert.equal(pressKey(box, 'Shift'), false, 'modifier-only key does not fire input and must not exit recall');
  assert.equal(pressKey(box, 'ArrowDown'), true, 'still recalling after a modifier-only key'); assert.equal(box.value, '');
  assert.equal(pressKey(box, 'ArrowUp'), true); assert.equal(box.value, 'beta');
  fire(box, 'input', {}); // real edit
  box.value = 'beta!';
  assert.equal(pressKey(box, 'ArrowUp'), false, 'after an edit the box is user-authored: no recall until emptied');
  // Modified arrows are never intercepted, even while recalling.
  box.value = '';
  assert.equal(pressKey(box, 'ArrowUp'), true); assert.equal(box.value, 'beta');
  assert.equal(pressKey(box, 'ArrowUp', { shiftKey: true }), false, 'shift+ArrowUp keeps selection behavior');
  assert.equal(pressKey(box, 'ArrowUp', { ctrlKey: true }), false, 'ctrl+ArrowUp keeps word-jump behavior');
  assert.equal(pressKey(box, 'ArrowDown', { metaKey: true }), false);
  assert.equal(box.value, 'beta', 'recall state survived the modified arrows');
  // IME composition skips recall: back in idle first (a real clear fires input).
  fire(box, 'input', {});
  box.value = '';
  fire(box, 'keydown', { key: 'ArrowUp', isComposing: true, preventDefault: () => { throw new Error('must not preventDefault during IME'); } });
  assert.equal(box.value, '', 'IME-composed ArrowUp neither recalls nor is prevented');
  // Programmatic insertion (scratchpad Send-to-chat) splices as before AND exits recall explicitly
  // (it fires no input event): the next ArrowUp in the now non-empty box is default again.
  assert.equal(pressKey(box, 'ArrowUp'), true); assert.equal(box.value, 'beta');
  v.msg({ type: 'insert-into-input', text: '!' });
  assert.equal(box.value, 'beta\n!', 'insert appends with one separating newline at the end, as before');
  assert.equal(pressKey(box, 'ArrowUp'), false, 'the programmatic insertion exited recall: no navigation in a non-empty box');
  // Re-entering from empty works again afterwards.
  box.value = '';
  assert.equal(pressKey(box, 'ArrowUp'), true); assert.equal(box.value, 'beta');
});

test('37ba4df2d254b5ee/s1: an accepted session-restored resets history and clears a recalling composer, but preserves an authored draft; a stale restore changes nothing', () => {
  const v = runShell({ queue: true });
  const box = composer(v, '');
  submitPrompt(box, 'old session prompt');
  // Switch while a recalled prompt is visible: the history-derived text must not survive.
  assert.equal(pressKey(box, 'ArrowUp'), true); assert.equal(box.value, 'old session prompt');
  v.msg({ type: 'session-restored', sessionId: 's2', viewGeneration: 1, transcript: [], firstIndex: 0, total: 0 });
  assert.equal(box.value, '', 'recalling composer cleared on session switch');
  assert.equal(pressKey(box, 'ArrowUp'), false, 'history was reset: ArrowUp in the empty box does nothing');
  // Stale restore (older viewGeneration) changes nothing.
  submitPrompt(box, 'new session prompt');
  v.msg({ type: 'session-restored', sessionId: 's3', viewGeneration: 1, transcript: [], firstIndex: 0, total: 0 });
  assert.equal(pressKey(box, 'ArrowUp'), true); assert.equal(box.value, 'new session prompt', 'new session history intact after a stale restore');
  assert.equal(pressKey(box, 'ArrowDown'), true); assert.equal(box.value, '');
  // Accepted same-session restore with an authored (non-recalled) draft: draft preserved, history reset.
  submitPrompt(box, 'p1');
  submitPrompt(box, 'p2');
  box.value = 'my draft';
  v.msg({ type: 'session-restored', sessionId: 's2', viewGeneration: 2, transcript: [], firstIndex: 0, total: 0 });
  assert.equal(box.value, 'my draft', 'authored draft survives an accepted restore (pre-existing behavior)');
  assert.equal(pressKey(box, 'ArrowUp'), false, 'idle non-empty box: no recall');
  box.value = '';
  assert.equal(pressKey(box, 'ArrowUp'), false, 'history was reset by the accepted restore');
});

test('37ba4df2d254b5ee/s1: Ctrl+Enter exits recall after inserting its newline, and an attachment-only (blank-box) submit posts but is not captured in history', () => {
  const v = runShell({ queue: true, attach: true });
  v.msg({ type: 'session-restored', sessionId: 's1', transcript: [], firstIndex: 0, total: 0, mode: 'manual' });
  const box = composer(v, '');
  submitPrompt(box, 'real prompt');
  // Enter recall, then Ctrl+Enter: newline inserted at the caret AND recall exits.
  assert.equal(pressKey(box, 'ArrowUp'), true); assert.equal(box.value, 'real prompt');
  assert.equal(pressKey(box, 'Enter', { ctrlKey: true }), true, 'ctrl+Enter is prevented (newline, not submit)');
  assert.equal(box.value, 'real prompt\n', 'newline inserted via the setRangeText fallback');
  assert.equal(ofType(v, 'submit-turn').length, 1, 'ctrl+Enter did not submit');
  assert.equal(pressKey(box, 'ArrowUp'), false, 'the newline insertion exited recall: non-empty box, no navigation');
  // Attachment-only submit: blank box + one chip posts submit-turn with empty text and stores nothing.
  box.value = '';
  v.msg({ type: 'attachments-pending', sessionId: 's1', items: [{ clientId: 'a1', name: 'a.png', mime: 'image/png' }] });
  assert.equal(pressKey(box, 'Enter'), true, 'blank box with a chip submits');
  assert.equal(ofType(v, 'submit-turn').length, 2);
  assert.equal(ofType(v, 'submit-turn')[1]!['text'], '', 'the attachment-only submit posts the empty text as before');
  assert.equal(box.value, '');
  assert.equal(pressKey(box, 'ArrowUp'), true); assert.equal(box.value, 'real prompt', 'the blank attachment-only submit was NOT captured: recall still lands on the real prompt');
});

test('37ba4df2d254b5ee/s1 source: the rendered shell is one nonce’d script containing the promptHist/histPos state machine — doSubmit capture, unmodified-arrow recall branch, input listener, session-restored reset', () => {
  const v = runShell({ queue: true, hostDeps: { scratchpads: { enabled: true } } }); // scratch on: the insert-into-input branch is in the script
  const html = v.html;
  assert.equal((html.match(/<script\b/g) ?? []).length, 1, 'still exactly one inline script');
  assert.match(html, /<script nonce="N">/);
  const script = html.slice(html.indexOf('>', html.indexOf('<script nonce=')) + 1, html.lastIndexOf('</script>'));
  assert.ok(script.includes('var promptHist=[],histPos=0;'), 'history state declared');
  assert.ok(script.includes('if(_pt.trim()&&promptHist[promptHist.length-1]!==_pt)promptHist.push(_pt);histPos=promptHist.length;'), 'doSubmit captures non-empty submits and returns to idle');
  assert.ok(script.includes("if((e.key==='ArrowUp'||e.key==='ArrowDown')&&!e.ctrlKey&&!e.metaKey&&!e.altKey&&!e.shiftKey)"), 'recall branch intercepts only unmodified arrows');
  assert.ok(script.includes("if(histPos<promptHist.length)"), 'recalling state drives navigation');
  assert.ok(script.includes("e.key==='ArrowUp'&&box.value===''&&promptHist.length>0"), 'idle entry requires an empty box');
  assert.ok(script.includes("box.addEventListener('input',function(){histPos=promptHist.length;})"), 'input listener exits recall');
  assert.ok(script.includes('box.focus();histPos=promptHist.length;}'), 'insert-into-input exits recall');
  assert.ok(script.includes('if(histPos<promptHist.length&&box)box.value=\'\';promptHist=[];histPos=0;'), 'accepted session-restored resets history and clears a recalling composer');
  // Enter semantics preserved in source: plain Enter submits, shift/alt Enter does not.
  assert.ok(script.includes("if(e.shiftKey||e.altKey)return;e.preventDefault();doSubmit();"), 'plain Enter still submits');
});


// Epic 475c05cb4d0b796a/s1: the pinned latest-agent-response band (#insrc-pinned, between
// #insrc-termwrap and #insrc-progress). Helpers read the band through the fake DOM.
const pinOf = (v: Shell): BodyStub => v.el('insrc-pinned');
const pinText = (v: Shell): string => {
  // marked renders into innerHTML, which the fake DOM keeps separate from textContent
  const pin = pinOf(v);
  return [textOf(pin), ...allOf(pin).map((n) => n.innerHTML).filter((h) => h !== '')].join(' ');
};
const pinToggles = (v: Shell): BodyStub[] => allOf(pinOf(v)).filter((e) => (' ' + e.className + ' ').includes(' insrc-collapse '));
const pinCollapsed = (v: Shell): boolean => pinToggles(v).some((e) => (' ' + e.className + ' ').includes(' insrc-collapse--collapsed '));
const pinTarget = (turnId: string, viewGeneration: number, rowIndex?: number): Record<string, unknown> =>
  ({ sessionId: 's1', viewGeneration, turnId, ...(rowIndex !== undefined ? { rowIndex } : {}) });

test('chat shell: the pinned band sits between #insrc-termwrap and #insrc-progress and renders the pinned response through one stable collapsed wrapper (toggle count 1 for short and long answers)', () => {
  const v = runShell({});
  const twAt = v.html.indexOf('id="insrc-termwrap"');
  const pinAt = v.html.indexOf('id="insrc-pinned"');
  const progAt = v.html.indexOf('id="insrc-progress"');
  assert.ok(twAt !== -1 && pinAt > twAt && progAt > pinAt, 'the band markup sits between the transcript and the progress widget');
  assert.ok(v.html.includes('tabindex="-1" role="complementary" aria-label="latest agent response"'), 'band is a complementary, focusable-fallback slot');
  assert.equal(pinOf(v).hidden, true, 'hidden before any response');
  v.msg({ type: 'session-restored', sessionId: 's1', viewGeneration: 1, transcript: [], mode: 'manual', pin: { text: 'short answer', at: 't', turnId: 't0', lastRowIndex: 3 } });
  assert.equal(pinOf(v).hidden, false, 'shown on restore with a pin');
  assert.ok(pinText(v).includes('short answer'), 'the response text renders in the band');
  assert.equal(pinToggles(v).length, 1, 'exactly one toggle for a short answer');
  assert.ok(pinCollapsed(v), 'collapsed by default');
  v.msg({ type: 'session-restored', sessionId: 's2', viewGeneration: 2, transcript: [], mode: 'manual', pin: { text: 'x'.repeat(500), turnId: 't9', lastRowIndex: 9 } });
  assert.equal(pinToggles(v).length, 1, 'exactly one toggle for a long answer');
  assert.ok(pinCollapsed(v), 'a long answer is also collapsed by default');
});

test('chat shell: the pin tracks one host-authorized response identity — pinLive initialised only on an authorized new turnId, deltas join across tool events, queued submit never truncates, done commits, all-tool/error keeps the previous response, unauthorized/replayed deltas skipped', () => {
  const v = runShell({ queue: true });
  v.msg({ type: 'session-restored', sessionId: 's1', viewGeneration: 1, transcript: [], mode: 'manual', pin: { text: 'previous answer', turnId: 't0', lastRowIndex: 0 } });
  assert.ok(pinText(v).includes('previous answer'), 'restore pins the latest response');
  v.msg({ type: 'turn-running', sessionId: 's1', pendingTurnId: 't1' });
  // a delta whose turnId the host never authorized is not pinned
  v.msg({ type: 'turn-event', event: { kind: 'assistant-delta', turnId: 'ghost', text: 'GHOST' }, rowIndex: 1, target: pinTarget('ghost', 1, 1) });
  assert.ok(!pinText(v).includes('GHOST'), 'unauthorized turnId never pinned');
  // the authorized turn's first delta starts the live pin
  v.msg({ type: 'turn-event', event: { kind: 'assistant-delta', turnId: 't1', text: 'Hello' }, rowIndex: 2, target: pinTarget('t1', 1, 2) });
  assert.ok(pinText(v).includes('Hello'), 'the live delta pins');
  // a tool event in the same turn does not split the response
  v.msg({ type: 'turn-event', event: { kind: 'tool-call', turnId: 't1', text: 'read file' }, rowIndex: 3, target: pinTarget('t1', 1, 3) });
  // a queued submit (the draft only joins the outbox) must not truncate the active buffer
  const box = composer(v, 'queued draft');
  fire(box, 'keydown', { key: 'Enter', preventDefault: () => {} });
  assert.ok(v.sent.some((m) => m['type'] === 'submit-turn'), 'the submit posted');
  v.msg({ type: 'turn-event', event: { kind: 'assistant-delta', turnId: 't1', text: ' world' }, rowIndex: 4, target: pinTarget('t1', 1, 4) });
  assert.ok(pinText(v).includes('Hello world'), 'the queued submit did not truncate the live pin');
  // an informational notice is never pinned
  v.msg({ type: 'turn-event', event: { kind: 'assistant-delta', turnId: 'note', text: 'NOTICE' }, info: true, rowIndex: 5, target: pinTarget('note', 1, 5) });
  assert.ok(!pinText(v).includes('NOTICE'), 'an info notice is not pinned');
  // done commits the response
  v.msg({ type: 'turn-event', event: { kind: 'done', turnId: 't1', ok: true }, target: pinTarget('t1', 1) });
  assert.ok(pinText(v).includes('Hello world'), 'done keeps the committed response');
  // a late delta arriving after the turn's done is never spliced into the committed pin
  v.msg({ type: 'turn-event', event: { kind: 'assistant-delta', turnId: 't1', text: ' LATE' }, rowIndex: 7, target: pinTarget('t1', 1, 7) });
  assert.ok(!pinText(v).includes('LATE'), 'a late delta after done is not pinned');
  assert.ok(pinText(v).includes('Hello world'), 'the committed pin is unchanged by the late delta');
  // a later all-tool turn that ends in error keeps the previous response
  v.msg({ type: 'turn-running', sessionId: 's1', pendingTurnId: 't2' });
  v.msg({ type: 'turn-event', event: { kind: 'tool-call', turnId: 't2', text: 'ls' }, rowIndex: 6, target: pinTarget('t2', 1, 6) });
  v.msg({ type: 'turn-event', event: { kind: 'error', turnId: 't2', message: 'boom' }, target: pinTarget('t2', 1) });
  assert.ok(pinText(v).includes('Hello world'), 'an all-tool/errored turn keeps the previous response');
  // restore-mid-turn splice: a replayed fragment (rowIndex <= lastRowIndex) is skipped, a newer one appends
  v.msg({ type: 'session-restored', sessionId: 's1', viewGeneration: 2, transcript: [], mode: 'manual', pendingTurnId: 't9', pin: { text: 'AB', turnId: 't9', lastRowIndex: 41 } });
  assert.ok(pinText(v).includes('AB'), 'restore-mid-turn seeds the pin from the host payload');
  v.msg({ type: 'turn-event', event: { kind: 'assistant-delta', turnId: 't9', text: 'AB' }, rowIndex: 40, target: pinTarget('t9', 2, 40) });
  assert.ok(!pinText(v).includes('ABAB'), 'a replayed fragment already in the restore pin is skipped');
  v.msg({ type: 'turn-event', event: { kind: 'assistant-delta', turnId: 't9', text: 'C' }, rowIndex: 42, target: pinTarget('t9', 2, 42) });
  assert.ok(pinText(v).includes('ABC'), 'a newer fragment appends to the seeded pin');
});

test('chat shell: session-restored pins the host-supplied turnId group (stamped notices excluded), seeds pinLive with lastRowIndex on restore-mid-turn, and transcript pages never replace it', () => {
  const v = runShell({});
  v.msg({ type: 'session-restored', sessionId: 's1', viewGeneration: 1, transcript: rows(900, 905), firstIndex: 900, total: 1000, mode: 'manual', pin: { text: 'the response', turnId: 't3', lastRowIndex: 904 } });
  assert.ok(pinText(v).includes('the response'), 'the host-supplied pin is authoritative');
  const childrenBefore = v.term.children.length;
  // an ACCEPTED older page (before === current firstIndex, firstIndex < first) prepends assistant rows
  v.msg({ type: 'transcript-page', sessionId: 's1', before: 900, firstIndex: 895, rows: [{ role: 'assistant', text: 'OLDER', at: 't' }], total: 1000 });
  assert.ok(v.term.children.length > childrenBefore, 'the older page was accepted and prepended');
  assert.ok(!pinText(v).includes('OLDER'), 'a transcript-page never writes pin state');
  assert.ok(pinText(v).includes('the response'), 'the pin is unchanged after paging');
  v.msg({ type: 'session-restored', sessionId: 's2', viewGeneration: 2, transcript: [], mode: 'manual', pin: null });
  assert.equal(pinOf(v).hidden, true, 'pin:null hides the band');
  v.msg({ type: 'session-restored', sessionId: 's3', viewGeneration: 3, transcript: [], mode: 'manual', pendingTurnId: 't7', pin: { text: 'streaming…', turnId: 't7', lastRowIndex: 9 } });
  assert.equal(pinOf(v).hidden, false, 'restore-mid-turn shows the band');
  assert.ok(pinText(v).includes('streaming…'), 'restore-mid-turn pins the in-flight response');
  // the restore pin is applied BEFORE the pager's final positioning, so the band's layout space is
  // accounted for when the transcript is anchored at the bottom (code-review finding 2)
  assert.ok(v.html.includes('pinEvent(m,null);pager.reset('), 'pin state is applied before the pager positions the transcript');
});

test('chat shell: status/tool/replay events with unchanged pin text keep the rendered pin subtree (selection preserved); a real delta still grafts into the same wrapper', () => {
  const v = runShell({});
  v.msg({ type: 'session-restored', sessionId: 's1', viewGeneration: 1, transcript: [], mode: 'manual', pendingTurnId: 't1', pin: { text: 'the answer', turnId: 't1', lastRowIndex: 0 } });
  const boxOf = (): BodyStub => allOf(pinOf(v)).find((e) => (' ' + e.className + ' ').includes(' insrc-pinned__content '))!;
  const innerOf = (): BodyStub | undefined => boxOf().children[0];
  const firstBox = boxOf();
  const firstInner = innerOf();
  assert.ok(firstInner !== undefined, 'the pin content has a rendered markdown node');
  v.msg({ type: 'turn-event', event: { kind: 'status', turnId: 't1', phase: 'tool' }, rowIndex: 1, target: pinTarget('t1', 1, 1) });
  assert.equal(boxOf(), firstBox, 'a status event keeps the content container');
  assert.equal(innerOf(), firstInner, 'a status event keeps the rendered markdown subtree (selection preserved)');
  v.msg({ type: 'turn-event', event: { kind: 'tool-call', turnId: 't1', text: 'ls' }, rowIndex: 2, target: pinTarget('t1', 1, 2) });
  assert.equal(innerOf(), firstInner, 'a tool event keeps the rendered markdown subtree');
  v.msg({ type: 'turn-event', event: { kind: 'assistant-delta', turnId: 't1', text: 'the answer' }, rowIndex: 0, target: pinTarget('t1', 1, 0) });
  assert.equal(innerOf(), firstInner, 'a replayed fragment keeps the rendered markdown subtree');
  assert.ok(!pinText(v).includes('the answerthe answer'), 'the replay is not double-counted');
  v.msg({ type: 'turn-event', event: { kind: 'assistant-delta', turnId: 't1', text: ' plus more' }, rowIndex: 3, target: pinTarget('t1', 1, 3) });
  assert.ok(pinText(v).includes('the answer plus more'), 'a real delta updates the pin text');
  assert.equal(pinToggles(v).length, 1, 'the disclosure wrapper is still the single stable one');
});

test('chat shell: the stable wrapper survives the short/long threshold with expansion, focus and inner scroll preserved; focus falls back to the band or #insrc-termwrap; expansion resets on session switch', () => {
  const v = runShell({});
  v.msg({ type: 'session-restored', sessionId: 's1', viewGeneration: 1, transcript: [], mode: 'manual', pendingTurnId: 't1', pin: { text: 'short', turnId: 't1', lastRowIndex: 0 } });
  assert.equal(pinToggles(v).length, 1, 'one toggle');
  const chev = pinToggles(v)[0]!.children.find((c) => (' ' + c.className + ' ').includes(' insrc-collapse__chevron '))!;
  assert.equal(chev.getAttribute('tabindex'), '0', 'the chevron is keyboard-focusable');
  assert.equal(chev.getAttribute('aria-expanded'), 'false', 'collapsed by default, reflected in aria-expanded');
  // keyboard: Enter on the chevron expands the pin (the pin flips the stable wrapper itself)
  fire(pinOf(v), 'keydown', { key: 'Enter', target: chev, preventDefault: () => {} });
  assert.ok(!pinCollapsed(v), 'Enter on the chevron expanded the pin');
  assert.equal(chev.getAttribute('aria-expanded'), 'true', 'aria-expanded follows the keyboard toggle');
  fire(pinOf(v), 'keydown', { key: ' ', target: chev, preventDefault: () => {} });
  assert.ok(pinCollapsed(v), 'Space on the chevron collapses it again');
  fire(pinOf(v), 'keydown', { key: 'Enter', target: chev, preventDefault: () => {} });
  assert.ok(!pinCollapsed(v), 'Enter re-expands it');
  // a delta crossing the long threshold: same identity -> in-place graft, toggle count stays 1, expansion preserved
  v.msg({ type: 'turn-event', event: { kind: 'assistant-delta', turnId: 't1', text: 'y'.repeat(500) }, rowIndex: 1, target: pinTarget('t1', 1, 1) });
  assert.equal(pinToggles(v).length, 1, 'still exactly one toggle after crossing the long threshold');
  assert.ok(!pinCollapsed(v), 'the expansion survived the shape change');
  assert.ok(pinText(v).includes('yyyy'), 'the grown content is grafted in place');
  // inner scroll of the wrapper body is preserved across a same-identity graft (same element, same scrollTop)
  const body = pinToggles(v)[0]!.children.find((c) => (' ' + c.className + ' ').includes(' insrc-collapse__body '))! as BodyStub & { scrollTop?: number };
  body.scrollTop = 37;
  v.msg({ type: 'turn-event', event: { kind: 'assistant-delta', turnId: 't1', text: 'w'.repeat(200) }, rowIndex: 2, target: pinTarget('t1', 1, 2) });
  const bodyAfter = pinToggles(v)[0]!.children.find((c) => (' ' + c.className + ' ').includes(' insrc-collapse__body '))! as BodyStub & { scrollTop?: number };
  assert.equal(bodyAfter, body, 'the wrapper body is the same element across grafts');
  assert.equal(bodyAfter.scrollTop, 37, 'the inner scroll position is preserved');
  // focus inside the replaced content falls back to the band
  const pin = pinOf(v) as BodyStub & Record<string, unknown>;
  const inner = allOf(pin).find((e) => (' ' + e.className + ' ').includes(' insrc-pinned__content '))!;
  (v.doc as Record<string, unknown>)['activeElement'] = inner;
  v.msg({ type: 'turn-event', event: { kind: 'assistant-delta', turnId: 't1', text: 'z' }, rowIndex: 3, target: pinTarget('t1', 1, 3) });
  assert.ok(pin['focusedWith'] !== undefined, 'focus moved to the band when the content was grafted');
  // focus on the RETAINED chevron is not stolen by a graft
  delete pin['focusedWith'];
  (v.doc as Record<string, unknown>)['activeElement'] = chev;
  v.msg({ type: 'turn-event', event: { kind: 'assistant-delta', turnId: 't1', text: 'q' }, rowIndex: 4, target: pinTarget('t1', 1, 4) });
  assert.equal(pin['focusedWith'], undefined, 'a graft does not move focus off the retained chevron');
  // a same-identity restore resets the expansion AND actively collapses the existing wrapper
  assert.ok(!pinCollapsed(v), 'still expanded before the restore');
  v.msg({ type: 'session-restored', sessionId: 's1', viewGeneration: 2, transcript: [], mode: 'manual', pin: { text: 'short', turnId: 't1', lastRowIndex: 0 } });
  assert.ok(pinCollapsed(v), 'a same-identity session restore collapses the existing wrapper');
  // the toggle still works after that restore (no stale disclosure state)
  const chev2 = pinToggles(v)[0]!.children.find((c) => (' ' + c.className + ' ').includes(' insrc-collapse__chevron '))!;
  fire(pinOf(v), 'keydown', { key: 'Enter', target: chev2, preventDefault: () => {} });
  assert.ok(!pinCollapsed(v), 'the chevron toggles again after a same-identity restore');
  // session switch resets the expansion (a fresh, higher viewGeneration so the switch is accepted)
  v.msg({ type: 'session-restored', sessionId: 's2', viewGeneration: 3, transcript: [], mode: 'manual', pin: { text: 'other', turnId: 't2', lastRowIndex: 1 } });
  assert.ok(pinCollapsed(v), 'expansion resets on session switch (collapsed again)');
  // hiding the band while focused moves focus to the visible transcript fallback
  const innerNow = allOf(pin).find((e) => (' ' + e.className + ' ').includes(' insrc-pinned__content '))!;
  (v.doc as Record<string, unknown>)['activeElement'] = innerNow;
  v.msg({ type: 'session-restored', sessionId: 's3', viewGeneration: 4, transcript: [], mode: 'manual', pin: null });
  assert.equal(pin.hidden, true, 'band hidden');
  const tw = v.el('insrc-termwrap') as BodyStub & Record<string, unknown>;
  assert.ok(tw['focusedWith'] !== undefined, 'focus fell back to #insrc-termwrap');
});

test('chat shell: the pinned band takes layout space (flex:0 0 auto) and the transcript still scrolls', () => {
  const v = runShell({});
  assert.ok(v.html.includes('#insrc-pinned{flex:0 0 auto;max-height:96px;overflow-y:auto;'), 'the band is a fixed flex slot with its own scroll');
  assert.ok(v.html.includes('#insrc-pinned[hidden]{display:none;}'), 'hidden means display:none');
  v.msg({ type: 'session-restored', sessionId: 's1', viewGeneration: 1, transcript: rows(900, 1000), firstIndex: 900, total: 1000, mode: 'manual', pin: { text: 'pinned response', turnId: 't', lastRowIndex: 999 } });
  assert.equal(v.term.children.length, 100, 'the transcript still pages as before');
  assert.equal(v.term.scrollTop, v.maxTop(), 'the transcript still ends at the bottom');
  assert.equal(pinOf(v).hidden, false, 'the pin shows alongside the full transcript');
  // the transcript keeps following its own rows while the pin grows (the pager owns scrollTop)
  v.msg({ type: 'turn-event', event: { kind: 'assistant-delta', turnId: 't', text: 'more' }, rowIndex: 1000, target: pinTarget('t', 1, 1000) });
  assert.equal(v.term.scrollTop, v.maxTop(), 'the transcript still follows its own rows at the bottom');
  assert.ok(pinText(v).includes('pinned response'), 'the committed pin is unchanged by an unauthorized delta');
  assert.ok(!pinText(v).includes('more'), 'the unauthorized delta is not pinned');
});

// Story 37ba4df2d254b5ee/s1: the chat shell's own hash pin (the chat counterpart of the
// docs-review SHELL_BASELINE) — any change to the rendered shell must move this pin in the
// same commit, with a reason comment.
const CHAT_SHELL_PIN = { chars: 245182, bytes: 245295, sha256: '17a9b86151de484ef9c4777dcb269d670477810e35d98753a47c1436199677b6' }; // 2737080fb55fb7d5/s1 t3: 'Start new chat' in a read-only chat (the button's row, its style and script, the handover-state message). Before it: 04c4bdff/s1 T19: audited exact T8-to-current delta is `if(!m.note)`, suppressing a duplicate generic expanded-row notice when migration supplies its own recovery note. See T19-SHELL-PIN-AUDIT.json.

test('37ba4df2d254b5ee/s1 pin: the default rendered chat shell matches the pinned hash (sha256/chars/bytes)', () => {
  const v = runShell({});
  assert.equal(v.html.length, CHAT_SHELL_PIN.chars, 'shell length in characters');
  assert.equal(Buffer.byteLength(v.html, 'utf8'), CHAT_SHELL_PIN.bytes, 'shell length in UTF-8 bytes');
  assert.equal(createHash('sha256').update(v.html).digest('hex'), CHAT_SHELL_PIN.sha256, 'shell sha256');
});

// ISSUE-516707441b5dc636 t6: the running label of a live tool row.
const statusChips = (v: Shell): BodyStub[] => allOf(v.term).filter((n) => /(^|\s)insrc-toolrow__status(\s|$)/.test(String(n.className ?? '')));
const liveCall = (callId: string, command: string, rowIndex: number) => ({ type: 'turn-event', event: { kind: 'tool-call', turnId: 't1', tool: 'Bash', command, callId }, rowIndex });

test('ISSUE-516707441b5dc636 t6: live tool row shows a running chip whose elapsed time advances each second', () => {
  const clock = { t: 5_000_000 };
  const v = runShell({ clock });
  v.msg({ type: 'user-row', text: 'go', key: 'r0', rowIndex: 0 });
  v.msg(liveCall('toolu_1', 'sleep 600', 1));
  const [chip] = statusChips(v);
  assert.ok(chip, 'a live tool row carries a status chip');
  assert.match(String(chip!.className), /insrc-toolrow__status--running/);
  assert.equal(textOf(chip!), '● running · 0:00');
  clock.t += 65_000;
  v.tickIntervals(); // no provider event arrives
  assert.equal(textOf(chip!), '● running · 1:05', 'the elapsed time advances on the 1-second tick alone');
});

test('ISSUE-516707441b5dc636 t6: paired result replaces the running chip with the final duration and stops ticking', () => {
  const clock = { t: 5_000_000 };
  const v = runShell({ clock });
  v.msg({ type: 'user-row', text: 'go', key: 'r0', rowIndex: 0 });
  v.msg(liveCall('toolu_1', 'make a', 1));
  v.msg(liveCall('toolu_2', 'make b', 2));
  clock.t += 7_000;
  v.tickIntervals();
  // results pair by call id, in any order — pairing is unchanged
  v.msg({ type: 'turn-event', event: { kind: 'tool-result', turnId: 't1', callId: 'toolu_2', command: 'make b', output: 'b ok' }, rowIndex: 3 });
  const chips = statusChips(v);
  assert.equal(chips.length, 2);
  assert.equal(textOf(chips[1]!), '✓ took 0:07', 'the paired row shows its final duration');
  assert.match(String(chips[1]!.className), /insrc-toolrow__status--done/);
  assert.match(textOf(chips[0]!), /running · 0:07/, 'the other call keeps running');
  assert.ok(textOf(allOf(v.term).find((n) => textOf(n) === 'b ok')!).length > 0, 'the result output is inside the paired row');
  clock.t += 10_000;
  v.tickIntervals();
  assert.equal(textOf(chips[1]!), '✓ took 0:07', 'a finished row no longer ticks');
  assert.match(textOf(chips[0]!), /running · 0:17/);
});

test('ISSUE-516707441b5dc636 t6: turn end stops a still-running row and replayed rows never show a chip', () => {
  const clock = { t: 5_000_000 };
  const v = runShell({ clock });
  v.msg({ type: 'user-row', text: 'go', key: 'r0', rowIndex: 0 });
  v.msg(liveCall('toolu_1', 'sleep 600', 1));
  clock.t += 3_000;
  v.msg({ type: 'turn-event', event: { kind: 'done', turnId: 't1', ok: true }, rowIndex: 2 });
  const [chip] = statusChips(v);
  assert.equal(textOf(chip!), '○ no result · 0:03', 'the turn ended before the result arrived');
  assert.match(String(chip!.className), /insrc-toolrow__status--ended/);
  clock.t += 30_000;
  v.tickIntervals();
  assert.equal(textOf(chip!), '○ no result · 0:03', 'it stops ticking');
  // a new user row also clears any row still running
  v.msg(liveCall('toolu_2', 'sleep 1', 3));
  v.msg({ type: 'user-row', text: 'next', key: 'r4', rowIndex: 4 });
  assert.match(textOf(statusChips(v)[1]!), /no result/);
  // a restored transcript replays the persisted tool row without any running chip
  const r = runShell({ clock });
  r.msg({ type: 'session-restored', sessionId: 's1', transcript: [{ role: 'user', text: 'go', at: 't' }, { role: 'marker', text: 'sleep 600', cssClass: 'insrc-term__marker--tool', at: 't' }], firstIndex: 0, total: 2, mode: 'manual' });
  assert.ok(allOf(r.term).some((n) => /insrc-toolrow(\s|$)/.test(String(n.className ?? ''))), 'the replayed tool row is drawn');
  assert.equal(statusChips(r).length, 0, 'a replayed row never shows a running chip');
});

test('ISSUE-516707441b5dc636 t6: an informational notice during a turn does not end a live running row', () => {
  const clock = { t: 5_000_000 };
  const v = runShell({ clock });
  v.msg({ type: 'user-row', text: 'go', key: 'r0', rowIndex: 0 });
  v.msg(liveCall('toolu_1', 'sleep 600', 1));
  v.msg({ type: 'turn-event', event: { kind: 'done', turnId: 'note', ok: true }, info: true });
  clock.t += 4_000;
  v.tickIntervals();
  assert.equal(textOf(statusChips(v)[0]!), '● running · 0:04', 'the notice leaves the live row running');
  v.msg({ type: 'turn-event', event: { kind: 'tool-result', turnId: 't1', callId: 'toolu_1', command: 'sleep 600', output: 'ok' }, rowIndex: 2 });
  assert.equal(textOf(statusChips(v)[0]!), '✓ took 0:04', 'and its result still pairs with it after the notice');
});

// ISSUE-516707441b5dc636 t7: tool-progress events reach their row.
const progressEv = (callId: string, state: string, extra: Record<string, unknown> = {}) => ({ type: 'turn-event', event: { kind: 'tool-progress', turnId: 't1', callId, state, ...extra } });

test('ISSUE-516707441b5dc636 t7: tool-progress corrects a row\'s elapsed time and shows the description; unknown callId draws nothing', () => {
  const clock = { t: 5_000_000 };
  const v = runShell({ clock });
  v.msg({ type: 'user-row', text: 'go', key: 'r0', rowIndex: 0 });
  v.msg(liveCall('toolu_1', 'curl -s -m 580 http://127.0.0.1:11435/api/chat', 1));
  clock.t += 2_000;
  // the window joined late: the provider says the tool has run for 90 s
  v.msg(progressEv('toolu_1', 'running', { elapsedMs: 90_000, description: 'Load Qwen 4 and measure its memory use' }));
  const [chip] = statusChips(v);
  assert.equal(textOf(chip!), '● running · 1:30 · Load Qwen 4 and measure its memory use');
  clock.t += 5_000;
  v.tickIntervals();
  assert.equal(textOf(chip!), '● running · 1:35 · Load Qwen 4 and measure its memory use', 'the corrected start keeps ticking with the description');
  const before = v.term.children.length;
  v.msg(progressEv('unknown', 'running', { elapsedMs: 1_000, description: 'nobody' }));
  assert.equal(v.term.children.length, before, 'an unknown call id draws no row');
  assert.equal(allOf(v.term).some((n) => textOf(n).includes('nobody')), false);
});

test('ISSUE-516707441b5dc636 t7: background task chip on a paired row ticks until completed progress and stops at turn end', () => {
  const clock = { t: 5_000_000 };
  const v = runShell({ clock });
  v.msg({ type: 'user-row', text: 'go', key: 'r0', rowIndex: 0 });
  // a run_in_background Bash: the call returns at once, then its task keeps running
  v.msg(liveCall('toolu_bg', 'ollama serve', 1));
  v.msg({ type: 'turn-event', event: { kind: 'tool-result', turnId: 't1', callId: 'toolu_bg', command: 'ollama serve', output: 'Command running in background' }, rowIndex: 2 });
  v.msg(progressEv('toolu_bg', 'running', { description: 'Run new Ollama server on port 11435', background: true }));
  let chips = statusChips(v);
  assert.equal(chips.length, 2, 'the paired row keeps its final duration and gains a background chip');
  assert.match(textOf(chips[0]!), /took/);
  assert.equal(textOf(chips[1]!), '◌ background · running · 0:00 · Run new Ollama server on port 11435');
  clock.t += 42_000;
  v.tickIntervals();
  assert.match(textOf(chips[1]!), /background · running · 0:42/, 'the background chip ticks');
  // a completed progress for the paired foreground call never reopens it
  v.msg(progressEv('toolu_bg', 'completed', {}));
  chips = statusChips(v);
  assert.match(textOf(chips[0]!), /took/, 'the paired row is not reopened');
  assert.equal(textOf(chips[1]!), '✓ background done · 0:42', 'the background task completed');
  clock.t += 10_000;
  v.tickIntervals();
  assert.equal(textOf(chips[1]!), '✓ background done · 0:42', 'and stopped ticking');
  // a second background task still running when the turn ends stops ticking with its last state
  v.msg(liveCall('toolu_bg2', 'npm test', 3));
  v.msg({ type: 'turn-event', event: { kind: 'tool-result', turnId: 't1', callId: 'toolu_bg2', command: 'npm test', output: 'started' }, rowIndex: 4 });
  v.msg(progressEv('toolu_bg2', 'running', { description: 'Run the test sweep', background: true }));
  clock.t += 3_000;
  v.msg({ type: 'turn-event', event: { kind: 'done', turnId: 't1', ok: true }, rowIndex: 5 });
  const bg2 = statusChips(v)[3]!;
  assert.equal(textOf(bg2), '◌ background · still running when the turn ended · 0:03');
  clock.t += 30_000;
  v.tickIntervals();
  assert.equal(textOf(bg2), '◌ background · still running when the turn ended · 0:03', 'it stops ticking at turn end');
  // its completion, arriving later, still reaches the row
  v.msg(progressEv('toolu_bg2', 'failed', {}));
  assert.match(textOf(bg2), /background failed/);
});
