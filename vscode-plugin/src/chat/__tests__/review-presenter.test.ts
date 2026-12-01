// Story E20261013e62a9269:S001 — a document a chat turn presents for approval is opened in
// the review pane: the presenter's rule, and the review host's quiet open.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createReviewPresenter, type PendingDocument } from '../review-presenter.js';
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createDocsReviewHost } from '../docs-review-panel.js';
import type { DocsReviewClient } from '../docs-review-client.js';
import type { ChatPanelChannel } from '../chat-panel.js';

const ROOT = '/home/dev/repo';
/** A pending document with the absolute path the daemon gives. */
const doc = (id: string, rel = `docs/standalone/x/${id}.md`): PendingDocument => ({ id, mdPath: `${ROOT}/${rel}` });
/** The text of a workflow tool's done response naming a document, as the chat host sees it. */
const presenting = (mdPath: string, extra: Record<string, unknown> = {}): string =>
  JSON.stringify({ next: 'done', markdown: '# A long document\n'.repeat(50), pendingApproval: { artifactPath: mdPath, guidance: 'Present and ask.' }, ...extra });
const settle = (): Promise<void> => new Promise((r) => setTimeout(r, 15));

interface Kit {
  /** What the pending list holds now. */
  list: PendingDocument[];
  opened: string[];
  presentKeys: string[];
  reads: number;
  logged: string[];
  failReads: boolean;
  presenter: ReturnType<typeof createReviewPresenter>;
}
function kit(initial: PendingDocument[] = [], o: { open?: (id: string) => void; gate?: () => Promise<void> } = {}): Kit {
  const k: Kit = {
    list: [...initial], opened: [], presentKeys: [], reads: 0, logged: [], failReads: false,
    presenter: createReviewPresenter({
      pendingDocuments: async () => {
        k.reads += 1;
        const now = [...k.list];
        const fail = k.failReads;
        if (o.gate !== undefined) await o.gate();
        if (fail) throw new Error('daemon down');
        return now;
      },
      open: (t) => {
        k.opened.push(`${t.artifactId}@${t.mdPath}`);
        k.presentKeys.push(t.presentKey);
        o.open?.(t.artifactId);
      },
      log: { warn: (m) => void k.logged.push(m), error: (m) => void k.logged.push(m) },
    }),
  };
  return k;
}
const ids = (k: Kit): string[] => k.opened.map((x) => x.slice(0, x.indexOf('@')));

test('a turn with no declaration opens nothing at its end, and a tool result carrying a pendingApproval block opens nothing', async () => {
  const A = doc('LLD-aaa-S001');
  const B = doc('PLAN-bbb-S001');
  const k = kit([A]);
  const turn = k.presenter.begin();
  await settle();
  // The turn's work makes a document pending and a result names it, as a workflow's done response does.
  k.list.push(B);
  const handle = turn as unknown as Record<string, unknown>;
  assert.equal(handle['toolResult'], undefined, 'the handle takes no tool result');
  assert.equal(typeof handle['declared'], 'function');
  assert.equal(typeof handle['end'], 'function');
  // Even a result that is handed over by a caller still on the old contract is not read.
  (handle['toolResult'] as ((o: string) => void) | undefined)?.(presenting(B.mdPath));
  turn.end();
  turn.end(); // a second call does nothing
  await settle();
  assert.deepEqual(k.opened, [], 'nothing opens: not for the result, not for what became pending, not at the end');
  assert.equal(k.reads, 0, 'the pending list is not even read without a declaration');

  // A later turn is as fresh: a document pending before it began is opened only when declared.
  const next = k.presenter.begin();
  next.end();
  await settle();
  assert.deepEqual(k.opened, []);
  assert.deepEqual(ids(k), []);
  const out = await k.presenter.begin().declared([B.id]);
  assert.deepEqual(out.opened, [B.id]);
  assert.deepEqual(ids(k), [B.id]);
});

test('the output-parsing path is gone: presentedPathOf and the end-of-turn guess no longer exist', async () => {
  const here = dirname(fileURLToPath(import.meta.url));
  const mod = (await import('../review-presenter.js')) as Record<string, unknown>;
  assert.deepEqual(Object.keys(mod).sort(), ['createReviewPresenter'], 'the module exports only the presenter factory (and types)');
  for (const file of ['review-presenter.ts', 'chat-panel.ts']) {
    const text = readFileSync(join(here, '..', file), 'utf8');
    assert.ok(!text.includes('presentedPathOf'), `${file} no longer names presentedPathOf`);
    assert.ok(!text.includes('pendingApproval'), `${file} no longer looks for a pendingApproval block`);
    assert.ok(!/\.toolResult\(/.test(text), `${file} no longer passes a tool result to the presenter`);
  }
  const presenter = readFileSync(join(here, '..', 'review-presenter.ts'), 'utf8');
  assert.ok(!/state\.before|before:\s|became pending/.test(presenter.replace(/\/\*[\s\S]*?\*\//g, '')), 'no start list, so no end-of-turn guess');
});

interface PaneKit {
  host: ReturnType<typeof createDocsReviewHost>;
  /** One entry per pane created: the options it was created with. */
  created: Array<Record<string, unknown>>;
  /** One entry per reveal of an existing pane: its argument. */
  reveals: unknown[];
  posted: Array<Record<string, unknown>>;
  close(): void;
}
function pane(): PaneKit {
  const created: Array<Record<string, unknown>> = [];
  const reveals: unknown[] = [];
  const posted: Array<Record<string, unknown>> = [];
  let onClose: (() => void) | undefined;
  const channel: ChatPanelChannel = {
    setHtml: () => {},
    postMessage: (m) => { posted.push((m as { payload: Record<string, unknown> }).payload); },
    onMessage: () => {},
    onDidDispose: (l) => { onClose = l; },
    reveal: (opts) => { reveals.push(opts); },
    dispose: () => {},
  };
  const client = {
    pending: async () => [{ id: 'LLD-abc-s7', kind: 'LLD', title: 'Docs review pane', status: 'pending' }],
    pendingDocuments: async () => [],
    content: async () => ({ markdown: '# Doc', openQuestions: [], blocked: false }),
    decide: async () => { throw new Error('not used'); },
  } as unknown as DocsReviewClient;
  const host = createDocsReviewHost({ createPanel: (opts) => { created.push({ ...opts }); return channel; }, client });
  return { host, created, reveals, posted, close: () => onClose?.() };
}
const TARGET = { artifactId: 'LLD-abc-s7', mdPath: '/home/dev/repo/docs/epics/x/S007/LLD.md' };
const contents = (p: PaneKit): Array<Record<string, unknown>> => p.posted.filter((m) => m['type'] === 'docs-content');


// Shared vector: src/mcp/__tests__/present-dispatch.test.ts applies the same rule to the same two documents.
test('a name that matches more than one pending document opens nothing and is reported, and a full repo-relative path or an id opens one', async () => {
  const A = doc('PLAN-aaa-S001', 'docs/standalone/a/S001/PLAN.md');
  const B = doc('PLAN-bbb-S001', 'docs/standalone/b/S001/PLAN.md');
  const k = kit([A, B]);
  const outcome = await k.presenter.begin().declared(['PLAN.md', 'S001/PLAN.md', 'docs/standalone/a/S001/PLAN.md', 'plan-bbb-s001']);
  assert.deepEqual(outcome, { opened: ['docs/standalone/a/S001/PLAN.md', 'plan-bbb-s001'], notPending: ['PLAN.md', 'S001/PLAN.md'], unreadable: false });
  assert.deepEqual(ids(k), ['PLAN-aaa-S001', 'PLAN-bbb-S001'], 'only the unambiguous names opened, by their own documents');
});

test('docs review host: openArtifact with quiet creates the pane with quiet when there is none and reveals an existing one without taking focus; without quiet both are as before', async () => {
  // QUIET, no pane yet: created with quiet, not revealed; the document is opened with reveal.
  const q = pane();
  q.host.openArtifact({ ...TARGET, quiet: true });
  await settle();
  assert.deepEqual(q.created, [{ viewType: 'insrc.docsReviewPanel', title: 'insrc docs review', quiet: true }]);
  assert.deepEqual(q.reveals, []);
  assert.equal(contents(q).length, 1);
  assert.equal(contents(q)[0]!['artifactId'], 'LLD-abc-s7');
  assert.equal(contents(q)[0]!['reveal'], true, "the pane's document view shows it");
  // QUIET, the pane exists (perhaps as a background tab): brought forward without focus, not created again.
  q.host.openArtifact({ ...TARGET, quiet: true });
  await settle();
  assert.equal(q.created.length, 1);
  assert.deepEqual(q.reveals, [{ preserveFocus: true }]);
  assert.equal(contents(q).length, 2);

  // NOT QUIET on the same pane (the delivery board): revealed as before, with no argument.
  q.host.openArtifact(TARGET);
  q.host.openArtifact({ ...TARGET, quiet: false });
  q.host.open();
  await settle();
  assert.deepEqual(q.reveals.slice(1), [undefined, undefined, undefined]);
  assert.equal(q.created.length, 1);

  // NOT QUIET, no pane: created exactly as before, with no quiet key at all.
  const b = pane();
  b.host.openArtifact(TARGET);
  await settle();
  assert.deepEqual(b.created, [{ viewType: 'insrc.docsReviewPanel', title: 'insrc docs review' }]);
  const c = pane();
  c.host.open();
  assert.deepEqual(c.created, [{ viewType: 'insrc.docsReviewPanel', title: 'insrc docs review' }]);
  // A pane the user closed is created again by the next quiet open.
  q.close();
  q.host.openArtifact({ ...TARGET, quiet: true });
  await settle();
  assert.deepEqual(q.created.at(-1), { viewType: 'insrc.docsReviewPanel', title: 'insrc docs review', quiet: true });
});

// ---- Story E20261015067b05b6:S001: the turn declares the documents it presents ----

test('a declared artifact id and a declared path each open the matching pending document once, in order', async () => {
  const A = doc('LLD-aaa-S001');
  const B = doc('PLAN-bbb-S001', 'docs/standalone/x/S001/PLAN.md');
  const C = doc('BUILD-ccc-S001');
  const k = kit([A, B, C]);
  const turn = k.presenter.begin();
  const outcome = await turn.declared(['PLAN-bbb-S001', 'docs/standalone/x/S001/PLAN.md', 'LLD-aaa-S001', B.mdPath]);
  // The id and the repo-relative path both name B, which opens once; then A; the absolute path is B again.
  assert.deepEqual(ids(k), ['PLAN-bbb-S001', 'LLD-aaa-S001']);
  assert.deepEqual(k.opened[0], `PLAN-bbb-S001@${B.mdPath}`, 'opened with the path the list gives');
  assert.deepEqual(outcome.opened, ['PLAN-bbb-S001', 'docs/standalone/x/S001/PLAN.md', 'LLD-aaa-S001', B.mdPath]);
  assert.deepEqual(outcome.notPending, []);
  // C is pending but was never declared: it is not opened.
  assert.ok(!ids(k).includes('BUILD-ccc-S001'));
});

test('a declared name that is not pending opens nothing and is reported by name', async () => {
  const A = doc('LLD-aaa-S001');
  const k = kit([A]);
  const turn = k.presenter.begin();
  const outcome = await turn.declared(['LLD-zzz-S001', 'docs/nowhere/LLD.md', 'LLD-aaa-S001']);
  assert.deepEqual(outcome, { opened: ['LLD-aaa-S001'], notPending: ['LLD-zzz-S001', 'docs/nowhere/LLD.md'], unreadable: false });
  assert.deepEqual(ids(k), ['LLD-aaa-S001']);
  // A path that is only a tail of a file name does not match (a name must be a whole path segment run).
  const partial = await k.presenter.begin().declared(['LLD.md']);
  assert.deepEqual(partial.notPending, ['LLD.md']);
});

test('E202611031bd72813:S001 t7: dedup is PER DECLARATION — the same document declared twice in one insrc_present opens once, but a second declaration opens again under a fresh presentKey; keys are host-wide unique', async () => {
  const A = doc('LLD-aaa-S001');
  const k = kit([A]);
  const turn = k.presenter.begin();
  const first = await turn.declared(['LLD-aaa-S001']);
  const second = await turn.declared(['lld-aaa-s001', 'LLD-aaa-S001']); // same doc twice in ONE declaration
  assert.equal(k.opened.length, 2, 'once per declaration: the duplicate inside the second declaration did not re-open');
  assert.deepEqual(first.opened, ['LLD-aaa-S001']);
  assert.deepEqual(second.opened, ['lld-aaa-s001', 'LLD-aaa-S001'], 'both names shown, none re-opened');
  const third = await turn.declared(['LLD-aaa-S001']); // a LATER declaration
  assert.deepEqual(third.opened, ['LLD-aaa-S001'], 'the later declaration opened again');
  assert.equal(k.opened.length, 3, 'three opens total: one per declaration');
  assert.deepEqual(k.presentKeys, ['LLD-aaa-S001#1', 'LLD-aaa-S001#2', 'LLD-aaa-S001#3'], 'each open carries its own presentKey');
  // host-wide uniqueness: another turn (another chat session, same host presenter) gets the next key
  const turn2 = k.presenter.begin();
  await turn2.declared(['LLD-aaa-S001']);
  assert.deepEqual(k.presentKeys, ['LLD-aaa-S001#1', 'LLD-aaa-S001#2', 'LLD-aaa-S001#3', 'LLD-aaa-S001#4'], 'two chat sessions presenting the same artifact get distinct keys');
});

test('an unreadable pending list and a failing open are logged and never thrown', async () => {
  const A = doc('LLD-aaa-S001');
  const B = doc('PLAN-bbb-S001');
  const k = kit([A, B], { open: (id) => { if (id === 'LLD-aaa-S001') throw new Error('pane gone'); } });
  const turn = k.presenter.begin();
  await settle();
  // A failing open: logged, the other document still opens, and the failed one is left out of the outcome.
  const outcome = await turn.declared(['LLD-aaa-S001', 'PLAN-bbb-S001']);
  assert.deepEqual(outcome, { opened: ['PLAN-bbb-S001'], notPending: [], unreadable: false });
  assert.ok(k.logged.some((m) => m.includes('LLD-aaa-S001 could not be opened') && m.includes('pane gone')), k.logged.join('\n'));
  // The failed one is not tried again in the turn.
  await turn.declared(['LLD-aaa-S001']);
  assert.equal(ids(k).filter((i) => i === 'LLD-aaa-S001').length, 1);

  // An unreadable list: nothing opens, no name is classified, it is logged, nothing is thrown.
  const k2 = kit([A]);
  const turn2 = k2.presenter.begin();
  await settle();
  k2.failReads = true;
  const down = await turn2.declared(['LLD-aaa-S001']);
  assert.deepEqual(down, { opened: [], notPending: [], unreadable: true });
  assert.deepEqual(k2.opened, []);
  assert.ok(k2.logged.some((m) => m.includes('pending list could not be read') && m.includes('daemon down')), k2.logged.join('\n'));
  // The turn goes on: a later declaration, once the list reads again, opens.
  k2.failReads = false;
  assert.deepEqual((await turn2.declared(['LLD-aaa-S001'])).opened, ['LLD-aaa-S001']);
});

test('declared answers an outcome naming what opened, which names were not pending, and whether the pending list was unreadable', async () => {
  const k = kit([doc('LLD-aaa-S001')]);
  const turn = k.presenter.begin();
  const outcome = await turn.declared(['LLD-aaa-S001', 'nope']);
  assert.deepEqual(Object.keys(outcome).sort(), ['notPending', 'opened', 'unreadable']);
  assert.deepEqual(outcome, { opened: ['LLD-aaa-S001'], notPending: ['nope'], unreadable: false });
  // An empty declaration opens nothing and says so.
  assert.deepEqual(await turn.declared([]), { opened: [], notPending: [], unreadable: false });
});

test("a declared artifact id matches the pending list's id without regard to the case of its story part", async () => {
  // The daemon lists LLD-<hash>-s5 for some records and LLD-<hash>-S001 for others.
  const lower = doc('LLD-abc123-s5');
  const upper = doc('LLD-def456-S001');
  const k = kit([lower, upper]);
  const turn = k.presenter.begin();
  const outcome = await turn.declared(['LLD-abc123-S5', 'LLD-def456-s001']);
  assert.deepEqual(ids(k), ['LLD-abc123-s5', 'LLD-def456-S001'], 'opened by the id the list holds');
  assert.deepEqual(outcome, { opened: ['LLD-abc123-S5', 'LLD-def456-s001'], notPending: [], unreadable: false });
});

test('a declared name the pending list does not carry falls back to correctionPresentable, and opens it (code review round 2 finding 1)', async () => {
  const opened: string[] = [];
  const fallbackCalls: (readonly string[])[] = [];
  const presenter = createReviewPresenter({
    pendingDocuments: async () => [doc('LLD-aaa-S001')],
    correctionPresentable: async (names) => {
      fallbackCalls.push(names);
      return names.includes('TASK-abc-s1-t1') ? [{ requestedName: 'TASK-abc-s1-t1', id: 'TASK-abc-s1-t1', mdPath: '' as const }] : [];
    },
    open: (t) => void opened.push(`${t.artifactId}@${t.mdPath}`),
    log: { warn: () => {}, error: () => {} },
  });
  const turn = presenter.begin();
  const out = await turn.declared(['LLD-aaa-S001', 'TASK-abc-s1-t1', 'TASK-abc-s1-t9']);
  assert.deepEqual(out.opened, ['LLD-aaa-S001', 'TASK-abc-s1-t1']);
  assert.deepEqual(out.notPending, ['TASK-abc-s1-t9']);
  assert.deepEqual(opened, [`LLD-aaa-S001@${ROOT}/docs/standalone/x/LLD-aaa-S001.md`, 'TASK-abc-s1-t1@']);
  // Code review round 4 finding 2: correction eligibility is checked for EVERY declared name up front,
  // not only what the primary lookup leaves unresolved (a draft artifact can be on the pending list AND
  // genuinely hash-mismatched at once, and the correction answer must win over the ordinary ones).
  assert.deepEqual(fallbackCalls, [['LLD-aaa-S001', 'TASK-abc-s1-t1', 'TASK-abc-s1-t9']]);
});

test("a name BOTH on the ordinary pending list AND genuinely hash-mismatched opens through correctionPresentable, never the ordinary (possibly stale) document (code review round 4 finding 2)", async () => {
  const opened: { artifactId: string; mdPath: string }[] = [];
  const presenter = createReviewPresenter({
    pendingDocuments: async () => [doc('DEF-aaa-S001')], // a draft, never-approved artifact: still on the pending list
    correctionPresentable: async (names) =>
      names.includes('DEF-aaa-S001') ? [{ requestedName: 'DEF-aaa-S001', id: 'DEF-aaa-S001', mdPath: '' as const }] : [],
    open: (t) => void opened.push({ artifactId: t.artifactId, mdPath: t.mdPath }),
    log: { warn: () => {}, error: () => {} },
  });
  const out = await presenter.begin().declared(['DEF-aaa-S001']);
  assert.deepEqual(out.opened, ['DEF-aaa-S001']);
  // The ordinary pending-document match (a real .md path) never wins: the correction answer (mdPath: '',
  // read from the canonical head) is what actually opens, since the ordinary rendered document can be
  // exactly as stale as the hash-mismatch it is part of.
  assert.deepEqual(opened, [{ artifactId: 'DEF-aaa-S001', mdPath: '' }]);
});

test('correctionPresentable: the open call uses the RESOLVED canonical id, never the declared path alias (code review round 3 finding 1)', async () => {
  const opened: { artifactId: string; mdPath: string }[] = [];
  const presenter = createReviewPresenter({
    pendingDocuments: async () => [],
    correctionPresentable: async (names) =>
      names.includes('docs/standalone/x/TASK.json')
        ? [{ requestedName: 'docs/standalone/x/TASK.json', id: 'TASK-abc-s1-t1', mdPath: '' as const }]
        : [],
    open: (t) => void opened.push({ artifactId: t.artifactId, mdPath: t.mdPath }),
    log: { warn: () => {}, error: () => {} },
  });
  const out = await presenter.begin().declared(['docs/standalone/x/TASK.json']);
  assert.deepEqual(out.opened, ['docs/standalone/x/TASK.json']);
  // The declared name was a path alias; the real open must carry the resolved canonical id, not that alias --
  // a path cannot itself be used for the evidence read content() needs for a document-less record.
  assert.deepEqual(opened, [{ artifactId: 'TASK-abc-s1-t1', mdPath: '' }]);
});

test('correctionPresentable is called for every declared name (code review round 4 finding 2), but a name it does not resolve still opens through the ordinary pending-document match', async () => {
  let fallbackCalled = false;
  const presenter = createReviewPresenter({
    pendingDocuments: async () => [doc('LLD-aaa-S001')],
    correctionPresentable: async () => { fallbackCalled = true; return []; },
    open: () => {},
    log: { warn: () => {}, error: () => {} },
  });
  const out = await presenter.begin().declared(['LLD-aaa-S001']);
  assert.deepEqual(out.opened, ['LLD-aaa-S001']);
  assert.equal(fallbackCalled, true);
});

test('a missing correctionPresentable dep, and one that throws, both leave the name notPending rather than failing the declaration', async () => {
  const noFallback = createReviewPresenter({
    pendingDocuments: async () => [],
    open: () => {},
    log: { warn: () => {}, error: () => {} },
  });
  const out1 = await noFallback.begin().declared(['TASK-abc-s1-t1']);
  assert.deepEqual(out1, { opened: [], notPending: ['TASK-abc-s1-t1'], unreadable: false });

  const throwingFallback = createReviewPresenter({
    pendingDocuments: async () => [],
    correctionPresentable: async () => { throw new Error('daemon too old'); },
    open: () => {},
    log: { warn: () => {}, error: () => {} },
  });
  const out2 = await throwingFallback.begin().declared(['TASK-abc-s1-t1']);
  assert.deepEqual(out2, { opened: [], notPending: ['TASK-abc-s1-t1'], unreadable: false });
});

test('code review round 8 finding 3: two overlapping declarations of the SAME correction target, through the REAL presenter and REAL panel host, each keep their own independent snapshot -- a later declaration never overwrites what an earlier one already opened', async () => {
  // Per-panel posted messages, keyed by presentKey (the fake createPanel extracts it from the title,
  // the same convention docs-review-panel.ts itself uses to key its panels map).
  const postedByKey = new Map<string, Array<Record<string, unknown>>>();
  const channelFor = (presentKey: string): ChatPanelChannel => {
    const posted: Array<Record<string, unknown>> = [];
    postedByKey.set(presentKey, posted);
    return {
      setHtml: () => {},
      postMessage: (m) => { posted.push((m as { payload: Record<string, unknown> }).payload); },
      onMessage: () => {},
      onDidDispose: () => {},
      reveal: () => {},
      dispose: () => {},
    };
  };
  // pending() is gated so the FIRST declaration's own openArtifactFrom is suspended mid-flight,
  // exactly the window round 8's own fixture exploited.
  let releaseFirstPending: (() => void) | undefined;
  let pendingCalls = 0;
  const client = {
    pending: async () => {
      pendingCalls += 1;
      if (pendingCalls === 1) await new Promise<void>((res) => { releaseFirstPending = res; });
      return [];
    },
    pendingDocuments: async () => [],
    content: async () => { throw new Error('content() must not be called for a correction target'); },
    decide: async () => { throw new Error('not used'); },
  } as unknown as DocsReviewClient;
  const host = createDocsReviewHost({
    createPanel: (opts) => channelFor(String(opts.title).split(' — ').at(-1)),
    client,
  });

  const presenter = createReviewPresenter({
    pendingDocuments: async () => [],
    correctionPresentable: async (names) => {
      // Each call answers with ITS OWN generation's content -- exactly what docs-review-client.ts's
      // real correctionPresentable() does (a fresh daemon read per call, never a shared cache).
      const gen = names[0] === 'req-A' ? 'A' : 'B';
      return [{
        requestedName: names[0]!, id: 'DEF-abc-s1', mdPath: '' as const,
        content: { markdown: `# snapshot ${gen}`, openQuestions: [], blocked: true, correctionHeadHash: `hash-${gen}` },
      }];
    },
    open: (t) => host.openArtifact({ ...t, quiet: true }),
    log: { warn: () => {}, error: () => {} },
  });

  // Declaration 1 (name "req-A") opens the first panel with snapshot A; its own openArtifactFrom is
  // now suspended in pending() -- presentKeyOf gives it "DEF-abc-s1#1" (the host-wide open sequence,
  // not the declared name, which is why the two are named differently here).
  void presenter.begin().declared(['req-A']);
  await settle();
  assert.ok(releaseFirstPending !== undefined, 'the first open is suspended mid-flight, as intended');

  // Declaration 2 (name "req-B"), a SEPARATE turn opening a SECOND panel ("DEF-abc-s1#2") for the SAME
  // underlying artifact, resolves fully BEFORE declaration 1's own pending() ever returns -- the exact
  // interleaving round 8's own fixture reproduced.
  await presenter.begin().declared(['req-B']);
  await settle();

  // NOW let declaration 1's suspended pending() resolve.
  releaseFirstPending?.();
  await settle();

  const panel1 = postedByKey.get('DEF-abc-s1#1')?.filter((p) => p['type'] === 'docs-content') ?? [];
  const panel2 = postedByKey.get('DEF-abc-s1#2')?.filter((p) => p['type'] === 'docs-content') ?? [];
  assert.equal(panel1.length, 1, Array.from(postedByKey.keys()).join(','));
  assert.equal(panel2.length, 1);
  assert.equal(panel1[0]!['markdown'], '# snapshot A', "panel 1 shows its OWN declaration's snapshot, never the later one");
  assert.equal(panel2[0]!['markdown'], '# snapshot B');
});
