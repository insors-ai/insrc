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
import { createHash } from 'node:crypto';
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
  // pollMs: 0 — these fixtures do not exercise background polling, and a live poll
  // timer would keep a bare run's event loop alive after the assertions pass.
  const host = createDocsReviewHost({ createPanel: () => fc.channel, client: fakeClient([]), genNonce: () => nonce, pollMs: 0 });
  host.open();
  const html = fc.html();
  host.dispose();
  return html;
}

// The shell hash pin, duplicated from SHELL_BASELINE in docs-review-panel.test.ts (a test
// file cannot be imported without registering its tests here too). Both are updated in the
// same commit that changes the shell, as that file's header requires.
const SHELL_PIN = {
  nonce: 'FIXED-NONCE',
  chars: 138040,
  bytes: 138106,
  sha256: 'e0371ae908ac77d7a7a1e4e00e06a125122e74801cb7f845a490f1cf59de0c60',
} as const;

test('e48813af5ed4f9e0/s1: the emitted shell matches the pinned baseline (sha256/chars/bytes)', () => {
  const html = renderShellFor(SHELL_PIN.nonce);
  assert.equal(createHash('sha256').update(html, 'utf8').digest('hex'), SHELL_PIN.sha256, 'shell sha256 matches the pin');
  assert.equal(html.length, SHELL_PIN.chars, 'shell length in characters');
  assert.equal(Buffer.byteLength(html, 'utf8'), SHELL_PIN.bytes, 'shell length in UTF-8 bytes');
});

test('e48813af5ed4f9e0/s1: the presented strip is a details/summary disclosure, collapsed by default', () => {
  const html = renderShellFor('FIXED-NONCE');
  assert.ok(html.includes('<details id="insrc-rv-presented" class="rv-presented">'), 'the strip element is a native details disclosure');
  assert.ok(html.includes('<summary id="insrc-rv-presented-sum">'), 'the summary host carries the count label');
  assert.ok(html.includes('<div id="insrc-rv-presented-list"'), 'the button row lives in the disclosure body');
  assert.ok(!/<details id="insrc-rv-presented"[^>]*\sopen[\s>]/.test(html), 'no open attribute is emitted — the panel renders collapsed by default');
  assert.ok(!/presentedEl\.open\s*=/.test(html), 'the renderer never sets .open');
  assert.ok(html.includes("presentedEl.removeAttribute('open')"), 'every rebuild resets the disclosure to closed (collapsed by default on reload or after hiding)');
  assert.ok(html.includes('var hadFocus=presentedEl.contains(document.activeElement)') && html.includes('if(hadFocus)presentedSumEl.focus()'), 'focus inside the disclosure is returned to the summary when it closes on rebuild');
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
  // pollMs: 0 — this fixture does not exercise background polling; a live poll timer
  // would keep a bare run alive after the assertions pass.
  const host = createDocsReviewHost({ createPanel: () => fc.channel, client: fakeClient(pending), pollMs: 0 });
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
  // A non-quiet open (list-row click) of a THIRD, never-presented id does not add to the list.
  pending.push({ id: 'LLD-abc-s7', kind: 'LLD', title: 'LLD', status: 'pending' });
  host.openArtifact({ artifactId: 'LLD-abc-s7', mdPath: 'docs/e/S007/LLD.md' });
  await tick(); await tick();
  const after = fc.posted.filter((p) => p.payload.type === 'docs-content').at(-1)!;
  assert.equal(after.payload.artifactId, 'LLD-abc-s7');
  assert.deepEqual(after.payload['presented'], ['BUILD-abc-s7', 'CR-abc-s7'], 'a list-row open of a new id is not added to the presented list');
  // Dispose clears the presented list: a quiet open afterwards starts from empty.
  host.dispose();
  host.openArtifact({ artifactId: 'CR-abc-s7', mdPath: 'docs/e/S007/CR.md', quiet: true });
  await tick(); await tick();
  const afterDispose = fc.posted.filter((p) => p.payload.type === 'docs-content').at(-1)!;
  assert.deepEqual(afterDispose.payload['presented'], ['CR-abc-s7'], 'after dispose the presented list was cleared and the new quiet open starts fresh');
  host.dispose();
});

test('code review round 5 finding 1: openArtifact with an empty mdPath (a document-less correction target) calls content() with the artifact id, never an empty string', async () => {
  const fc = fakeChannel();
  const contentCalls: string[] = [];
  const client: DocsReviewClient = {
    async pending() { return []; }, // TASK is never on the ordinary pending list
    async content(idOrPath: string): Promise<DocsContent> {
      contentCalls.push(idOrPath);
      return { markdown: '# body', openQuestions: [], blocked: false };
    },
    async decide(): Promise<ReviewDecisionResult> {
      return { artifactId: 'x', decision: 'approve', outcome: 'approved', recorded: 0, entryIds: [], author: 'a' };
    },
  };
  const host = createDocsReviewHost({ createPanel: () => fc.channel, client, pollMs: 0 });
  host.openArtifact({ artifactId: 'TASK-abc-s1-t1', mdPath: '', quiet: true, presentKey: 'TASK-abc-s1-t1#1' });
  await tick(); await tick();
  assert.deepEqual(contentCalls, ['TASK-abc-s1-t1'], 'content() is called with the real artifact id, never the empty mdPath sentinel');
  host.dispose();
});

test('code review round 7 finding 2/3, round 8 finding 3: openArtifact with isCorrection:true and correctionContent uses that content DIRECTLY (never content()), and always posts readOnly:true even when the SAME id is also on the ordinary pending list', async () => {
  const fc = fakeChannel();
  const contentCalls: string[] = [];
  const client: DocsReviewClient = {
    // The id IS also on the ordinary pending list -- the overlap finding 3 (round 7) reproduces.
    async pending() { return [{ id: 'DEF-abc-s1', kind: 'DEF', title: 'DEF', status: 'pending' }]; },
    async content(idOrPath: string): Promise<DocsContent> {
      contentCalls.push(idOrPath);
      return { markdown: '# ordinary', openQuestions: [], blocked: false };
    },
    async decide(): Promise<ReviewDecisionResult> {
      return { artifactId: 'x', decision: 'approve', outcome: 'approved', recorded: 0, entryIds: [], author: 'a' };
    },
  };
  const frozen: DocsContent = { markdown: '# frozen preview', openQuestions: [], blocked: true, correctionHeadHash: 'deadbeef' };
  const host = createDocsReviewHost({ createPanel: () => fc.channel, client, pollMs: 0 });
  host.openArtifact({ artifactId: 'DEF-abc-s1', mdPath: '', quiet: true, presentKey: 'DEF-abc-s1#1', isCorrection: true, correctionContent: frozen });
  await tick(); await tick();
  assert.deepEqual(contentCalls, [], 'content() was never called -- the supplied correctionContent is used directly, isCorrection always wins over the ordinary pending-list match');
  const posted = fc.posted.find((p) => p.payload.type === 'docs-content')!;
  assert.equal(posted.payload['markdown'], '# frozen preview');
  assert.equal(posted.payload['readOnly'], true, 'readOnly is forced even though the id is also pending -- disables BOTH Approve and Reject in the webview');
  host.dispose();
});

test('code review round 7 finding 2: an ORDINARY open (no isCorrection) of the SAME id never reads the frozen correction content, even while a correction for that id is conceptually live elsewhere', async () => {
  const fc = fakeChannel();
  const contentCalls: string[] = [];
  const client: DocsReviewClient = {
    async pending() { return [{ id: 'DEF-abc-s1', kind: 'DEF', title: 'DEF', status: 'pending' }]; },
    async content(idOrPath: string): Promise<DocsContent> {
      contentCalls.push(idOrPath);
      return { markdown: '# ordinary, now approvable again', openQuestions: [], blocked: false };
    },
    async decide(): Promise<ReviewDecisionResult> {
      return { artifactId: 'x', decision: 'approve', outcome: 'approved', recorded: 0, entryIds: [], author: 'a' };
    },
  };
  const host = createDocsReviewHost({ createPanel: () => fc.channel, client, pollMs: 0 });
  // A plain pending-list open: isCorrection/correctionContent omitted entirely, as an ordinary list-row click would.
  host.openArtifact({ artifactId: 'DEF-abc-s1', mdPath: 'docs/e/S001/DEF.md' });
  await tick(); await tick();
  assert.deepEqual(contentCalls, ['DEF-abc-s1'], 'content() took the ordinary (pending-list, by-id) path');
  host.dispose();
});

test('code review round 8 finding 2: a webview boot ping (empty-id open-doc) on a correction panel re-posts the SAME frozen content, never falling through to the ordinary by-id path', async () => {
  const fc = fakeChannel();
  const contentCalls: string[] = [];
  let pendingList: DocsArtifactSummary[] = [{ id: 'DEF-abc-s1', kind: 'DEF', title: 'DEF', status: 'pending' }];
  const client: DocsReviewClient = {
    async pending() { return pendingList; },
    async content(idOrPath: string): Promise<DocsContent> {
      contentCalls.push(idOrPath);
      return { markdown: '# ordinary, now approvable again', openQuestions: [], blocked: false };
    },
    async decide(): Promise<ReviewDecisionResult> {
      return { artifactId: 'x', decision: 'approve', outcome: 'approved', recorded: 0, entryIds: [], author: 'a' };
    },
  };
  const frozen: DocsContent = { markdown: '# frozen preview', openQuestions: [], blocked: true, correctionHeadHash: 'deadbeef' };
  const host = createDocsReviewHost({ createPanel: () => fc.channel, client, pollMs: 0 });
  host.openArtifact({ artifactId: 'DEF-abc-s1', mdPath: '', quiet: true, presentKey: 'DEF-abc-s1#1', isCorrection: true, correctionContent: frozen });
  await tick(); await tick();
  // The artifact's pending-list entry disappears (as if it got corrected and un-pended, or anything else
  // about the ordinary list changed) -- a plausible trigger for a watch tick / membership-change reopen.
  pendingList = [];
  // The webview's own boot ping (empty artifactId) on a rebuilt shell.
  fc.send({ v: 1, payload: { type: 'open-doc', artifactId: '' } });
  await tick(); await tick(); await tick();
  assert.deepEqual(contentCalls, [], 'content() was never called on reopen -- the panel stayed in its own frozen correction mode');
  const last = fc.posted.filter((p) => p.payload.type === 'docs-content').at(-1)!;
  assert.equal(last.payload['markdown'], '# frozen preview', 'the SAME frozen preview was re-posted, not the ordinary document');
  assert.equal(last.payload['readOnly'], true, 'still read-only after reopen -- correction mode was not lost');
  host.dispose();
});
