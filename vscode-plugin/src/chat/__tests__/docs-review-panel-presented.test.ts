/**
 * STORY-e48813af5ed4f9e0/s1 — the presented strip as a collapsible panel.
 *
 * Gate-mapped tests for the docs-review panel's #insrc-rv-presented disclosure live in
 * THIS file (not docs-review-panel.test.ts) because that file also carries harness-only
 * compile-probe tests that refuse a bare run; the build gate's pinned command runs files
 * bare, so a mapped file must exit 0 without the harness. The fakes here are the minimal
 * local copies of the ones in docs-review-panel.test.ts.
 *
 * Run: npm test -- vscode-plugin/src/chat/__tests__/docs-review-panel-presented.test.ts
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createDocsReviewHost } from '../docs-review-panel.js';
import type { ChatPanelChannel } from '../chat-panel.js';
import type { DocsReviewClient, DocsContent, ReviewDecisionResult } from '../docs-review-client.js';
import type { DocsArtifactSummary } from '../protocol.js';

interface FakeChannel {
  channel: ChatPanelChannel;
  posted: Array<{ v: number; payload: { type: string; [k: string]: unknown } }>;
  send(message: unknown): void;
  html(): string;
}
function fakeChannel(): FakeChannel {
  const posted: FakeChannel['posted'] = [];
  let onMsg: ((m: unknown) => void) | undefined;
  let html = '';
  return {
    posted,
    html: () => html,
    send: (m) => onMsg?.(m),
    channel: {
      setHtml: (h) => { html = h; },
      postMessage: (m) => { posted.push(m as FakeChannel['posted'][number]); },
      onMessage: (l) => { onMsg = l; },
      onDidDispose: () => {},
      reveal: () => {},
      dispose: () => {},
    },
  };
}

const tick = () => new Promise((r) => setTimeout(r, 0));

function fakeClient(pendingList: DocsArtifactSummary[]): DocsReviewClient {
  return {
    async pending() { return pendingList; },
    async content(): Promise<DocsContent> { return { markdown: '# body', openQuestions: [], blocked: false }; },
    async decide(): Promise<ReviewDecisionResult> {
      return { artifactId: 'x', decision: 'approve', outcome: 'approved', recorded: 0, entryIds: [], author: 'a' };
    },
  };
}

function renderShellFor(nonce: string): string {
  const fc = fakeChannel();
  createDocsReviewHost({ createPanel: () => fc.channel, client: fakeClient([]), genNonce: () => nonce }).open();
  return fc.html();
}

test('e48813af5ed4f9e0/s1: the presented strip is a details/summary disclosure, collapsed by default', () => {
  const html = renderShellFor('FIXED-NONCE');
  assert.ok(html.includes('<details id="insrc-rv-presented" class="rv-presented">'), 'the strip element is a native details disclosure');
  assert.ok(html.includes('<summary id="insrc-rv-presented-sum">'), 'the summary host carries the count label');
  assert.ok(html.includes('<div id="insrc-rv-presented-list"'), 'the button row lives in the disclosure body');
  assert.ok(!/<details id="insrc-rv-presented"[^>]*\sopen[\s>]/.test(html), 'no open attribute is emitted — the panel renders collapsed by default');
  assert.ok(!/presentedEl\.open\s*=/.test(html), 'the renderer never sets .open');
  assert.ok(html.includes("presentedEl.removeAttribute('open')"), 'every rebuild resets the disclosure to closed (collapsed by default on reload or after hiding)');
  assert.ok(html.includes("presentedSumEl.textContent='Presented for review ('+list.length+'):'"), 'the count label moved into the summary');
  assert.ok(html.includes('function rvPresented(list)') && html.includes('list.length<2'), 'the >1 guard is unchanged: one or zero presented documents show no strip');
  assert.ok(html.includes("type:'open-doc',artifactId:id"), 'strip buttons still re-open through the list-row open path');
});

test('e48813af5ed4f9e0/s1: the presented list rides on docs-content, list-row opens are not presentations, and dispose drops it', async () => {
  const fc = fakeChannel();
  const pending: DocsArtifactSummary[] = [
    { id: 'BUILD-abc-s7', kind: 'BUILD', title: 'Build', status: 'pending' },
    { id: 'CR-abc-s7', kind: 'CR', title: 'Code review', status: 'pending' },
  ];
  const host = createDocsReviewHost({ createPanel: () => fc.channel, client: fakeClient(pending) });
  host.open();
  await tick(); await tick();
  // Present two documents (quiet opens accumulate on the presented list).
  host.openArtifact({ artifactId: 'BUILD-abc-s7', mdPath: 'docs/e/S007/BUILD.md', quiet: true });
  await tick(); await tick();
  host.openArtifact({ artifactId: 'CR-abc-s7', mdPath: 'docs/e/S007/CR.md', quiet: true });
  await tick(); await tick();
  const contents = fc.posted.filter((p) => p.payload.type === 'docs-content');
  const last = contents.at(-1)!;
  assert.equal(last.payload.artifactId, 'CR-abc-s7', 'the last presented document is the one shown');
  assert.deepEqual(last.payload['presented'], ['BUILD-abc-s7', 'CR-abc-s7'], 'every presented document stays on the strip record');
  // A non-quiet open (list-row click) does not add to the presented list.
  host.openArtifact({ artifactId: 'BUILD-abc-s7', mdPath: 'docs/e/S007/BUILD.md' });
  await tick(); await tick();
  const after = fc.posted.filter((p) => p.payload.type === 'docs-content').at(-1)!;
  assert.deepEqual(after.payload['presented'], ['BUILD-abc-s7', 'CR-abc-s7'], 'list-row opens are not presentations');
  // Dispose clears the presented list: a quiet open afterwards starts from empty.
  host.dispose();
  host.openArtifact({ artifactId: 'CR-abc-s7', mdPath: 'docs/e/S007/CR.md', quiet: true });
  await tick(); await tick();
  const afterDispose = fc.posted.filter((p) => p.payload.type === 'docs-content').at(-1)!;
  assert.notDeepEqual(afterDispose.payload['presented'], ['BUILD-abc-s7', 'CR-abc-s7'], 'after dispose the presented list was cleared, not carried over');
});
