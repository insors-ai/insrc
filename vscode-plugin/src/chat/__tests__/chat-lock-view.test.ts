/**
 * ISSUE-f90ce6f9ae6ea9c2 — the webview of a read-only chat.
 *
 * Run: npx tsx --test vscode-plugin/src/chat/__tests__/chat-lock-view.test.ts
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { OPEN_ELSEWHERE_NOTICE } from '../chat-panel.js';
import { allOf, type BodyStub } from './fake-dom.js';
import { runShell } from './chat-shell.test.js';
import { qaWidgetClientSource } from '../qa-widget-client.js';
import { qaWidgetRendererSource } from '../qa-widget-renderer.js';

const CONTROLS = ['insrc-input', 'insrc-mode', 'insrc-runbtn', 'insrc-effortbtn', 'insrc-attach'];
const AREAS = ['insrc-inputbar', 'insrc-outbox', 'insrc-attachments', 'insrc-runpop', 'insrc-effortpop'];

test('the webview shows the notice and disables chat-changing controls while read-only and restores them', () => {
  const v = runShell({ attach: true, queue: true });
  const prop = (id: string, name: string): unknown => (v.el(id) as unknown as Record<string, unknown>)[name];
  const card = { role: 'assistant', text: 'an answer', at: 't' };

  // A popup left open when the chat turns read-only is closed.
  const popup = (id: string): { contains(c: string): boolean; add(c: string): void } =>
    (v.el(id) as unknown as { classList: { contains(c: string): boolean; add(c: string): void } }).classList;
  popup('insrc-effortpop').add('open');
  v.msg({ type: 'session-restored', sessionId: 's1', viewGeneration: 1, readOnly: OPEN_ELSEWHERE_NOTICE, transcript: [card] });
  assert.equal(v.el('insrc-readonly').textContent, OPEN_ELSEWHERE_NOTICE);
  assert.equal(prop('insrc-readonly', 'hidden'), false);
  for (const id of CONTROLS) assert.equal(prop(id, 'disabled'), true, id);
  for (const id of AREAS) assert.equal(prop(id, 'inert'), true, id);
  assert.equal(popup('insrc-effortpop').contains('open'), false, 'the open popup was closed');
  // New chat, history, older rows and the transcript itself stay usable.
  for (const id of ['insrc-newchat', 'insrc-history', 'insrc-older', 'insrc-term']) {
    assert.ok(prop(id, 'disabled') !== true && prop(id, 'inert') !== true, id);
  }

  // A card that would answer the agent is locked whole, also when it arrives with an older page.
  const row = v.doc['createElement'] as (tag: string) => BodyStub;
  const approval = row('div'); approval.className = 'insrc-approval'; v.term.appendChild(approval);
  v.msg({ type: 'transcript-page', sessionId: 's1', viewGeneration: 1, before: 0, firstIndex: 0, rows: [], total: 1 });
  assert.equal((allOf(v.term).find((n) => n === approval) as unknown as Record<string, unknown>)['inert'], true);

  // A question panel and a recovery panel drawn by a later message are locked too.
  const node = (tag: string, cls: string, parent: BodyStub, attrs: Record<string, string> = {}): BodyStub => {
    const n = row(tag); n.className = cls;
    for (const [k, value] of Object.entries(attrs)) n.setAttribute(k, value);
    parent.appendChild(n);
    return n;
  };
  const locked: BodyStub[] = [];
  const open: BodyStub[] = [];
  for (const cls of ['insrc-qa', 'insrc-qa-recovery']) {
    const panel = node('section', cls, v.term);
    locked.push(node('button', 'qa-icon', panel, { 'aria-label': 'Submit answers' }), node('input', '', panel), node('textarea', '', panel));
    open.push(node('button', '', panel, { role: 'tab' }), node('button', '', panel, { 'aria-label': 'Copy recovery text' }), node('button', '', panel, { 'aria-label': 'Export recovery text' }));
  }
  v.msg({ type: 'qa-history-notice', sessionId: 's1', viewGeneration: 1, text: 'later' });
  const state = (n: BodyStub): Record<string, unknown> => n as unknown as Record<string, unknown>;
  for (const n of locked) assert.equal(state(n)['inert'], true, n.tagName);
  for (const n of open) assert.notEqual(state(n)['inert'], true, n.getAttribute('aria-label') ?? 'tab');
  // A tab click repaints the panel without any host message, and the repaint sets `disabled` again.
  for (const n of locked) state(n)['disabled'] = false;
  for (const n of locked) assert.equal(state(n)['inert'], true, 'still locked after a repaint');
  assert.doesNotMatch(qaWidgetClientSource() + qaWidgetRendererSource(), /inert/, 'the panel never touches what locks it');

  v.msg({ type: 'session-restored', sessionId: 's1', viewGeneration: 2, transcript: [card] });
  assert.equal(prop('insrc-readonly', 'hidden'), true);
  assert.equal(v.el('insrc-readonly').textContent, '');
  for (const id of CONTROLS) assert.equal(prop(id, 'disabled'), false, id);
  for (const id of AREAS) assert.equal(prop(id, 'inert'), false, id);

  // The markup has the notice above the input, styled with theme colours only.
  assert.match(v.html, /id="insrc-readonly"[^>]*hidden><\/div>/);
  assert.ok(v.html.indexOf('id="insrc-readonly"') < v.html.indexOf('id="insrc-inputbar"'), 'notice remains above the composer with migration recovery between them');
  const style = /\.ro-note\{[^}]*\}/.exec(v.html)![0];
  assert.match(style, /color:var\(--warn\)/);
  assert.doesNotMatch(style, /#[0-9a-f]{3}|rgb/i);
});
