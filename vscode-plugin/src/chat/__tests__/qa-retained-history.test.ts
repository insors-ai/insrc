/**
 * The earlier chats the Q&A cutover retained: shown read-only from the generation's verified
 * custody copies. Run: npx tsx --test vscode-plugin/src/chat/__tests__/qa-retained-history.test.ts
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { chmodSync, linkSync, readFileSync, unlinkSync, utimesSync, writeFileSync } from 'node:fs';
import { createRequire, syncBuiltinESMExports } from 'node:module';
import { runInNewContext } from 'node:vm';
import { join } from 'node:path';
import { createQaRetainedFs, isQaRetainedChat, loadQaRetainedHistory, readQaRetainedRoots, RETAINED_ROW_PLACEHOLDER, retainedRow, retainedSession } from '../qa-retained-history.js';
import { createFileChatSessionStore } from '../session-file-store.js';
import { createInMemoryChatSessionStore, createMergedChatSessionStore, WriteRefusedError } from '../session-store.js';
import { qaPending, qaScope } from './qa-session-fixture.js';
import { latestAssistantPin } from '../chat-panel.js';
import { renderRegistryWebviewSource } from '../render-registry.js';
import { bodyStub, textNode } from './fake-dom.js';
import { activateRows, appendRow, boundLog, logOver, releaseRows } from '../session-index.js';
import { expandRow } from '../row-expand.js';
import { latestWindow, pageBefore } from '../transcript-window.js';
import type { SegmentedLog } from '../segmented-log.js';
import type { TranscriptLog } from '../session-index.js';
import { buildGeneration, ledgerRows, REPO_KEY, treeHash, userRow } from './qa-retained-fixture.js';

const MUTATORS = ['mkdir', 'copyRange', 'writeText', 'appendText', 'rename', 'remove', 'truncate', 'writeExclusive', 'syncFile', 'syncDirectory'] as const;
const warnings: string[] = [];
const logger = { warn: (m: string) => warnings.push(m), error: (m: string) => warnings.push(m) };
const load = (g: { queuePath: string; chatHome: string }) => loadQaRetainedHistory({ location: g, repoKey: REPO_KEY, logger });

/** Runs with every `readSync` passing through `seen`, as the module under test reads its copies. */
async function watchingReads(seen: (got: number) => void, run: () => unknown): Promise<void> {
  const nodeFs = createRequire(import.meta.url)('node:fs') as { readSync: (...args: unknown[]) => number };
  const real = nodeFs.readSync;
  nodeFs.readSync = (...args) => { const got = real(...args); seen(got); return got; };
  syncBuiltinESMExports();
  try { await run(); } finally { nodeFs.readSync = real; syncBuiltinESMExports(); }
}

test('a ledger whose hash differs from the staged receipt makes the loader refuse and return nothing', async () => {
  const g = buildGeneration({ roots: [{ id: 'r1' }], sessions: [{ root: 'r1', rows: [userRow(1)] }], dropReceiptHash: true });
  await assert.rejects(load(g), /Staged custody ledger changed/);
});

test('a ledger of 300 read-only rows is read completely', async () => {
  const g = buildGeneration({ roots: [{ id: 'r1' }], sessions: [{ root: 'r1', rows: [userRow(1)] }], noise: 300 });
  assert.ok(ledgerRows(g.queuePath) > 300);
  const roots = await readQaRetainedRoots({ location: g, repoKey: REPO_KEY });
  assert.equal(roots.get('r1')!.length, 2); // head and rows
  const history = await load(g);
  assert.equal(history!.store.list().length, 1);
  // 150 sessions are 300 selected ledger rows, past one page of 256: every one is still listed.
  const many = buildGeneration({ roots: [{ id: 'r1' }], sessions: Array.from({ length: 150 }, (_, i) => ({ root: 'r1', rows: [userRow(i)] })) });
  assert.equal((await readQaRetainedRoots({ location: many, repoKey: REPO_KEY })).get('r1')!.length, 300);
  assert.equal((await load(many))!.store.list().length, 150);
});

test('only chat-sessions, workspace and profile roots for the active repo key are selected', async () => {
  const g = buildGeneration({
    roots: [{ id: 'a' }, { id: 'b', kind: 'workspace' }, { id: 'c', kind: 'profile' }, { id: 'd', kind: 'queue' }, { id: 'e', repoKeys: ['other-repo'] }],
    sessions: ['a', 'b', 'c', 'd', 'e'].map(root => ({ root, rows: [userRow(1)] })),
  });
  const roots = await readQaRetainedRoots({ location: g, repoKey: REPO_KEY });
  assert.deepEqual([...roots.keys()].sort(), ['a', 'b', 'c']);
  assert.equal((await load(g))!.store.list().length, 3);
});

test('a snapshot whose hash differs from the receipt yields no roots', async () => {
  const g = buildGeneration({ roots: [{ id: 'r1' }], sessions: [{ root: 'r1', rows: [userRow(1)] }] });
  writeFileSync(join(g.chatHome, 'migration', 'source-snapshot.json'), '{"roots":[{"id":"r1","kind":"chat-sessions","repoKeys":["' + REPO_KEY + '"]}]} ');
  await assert.rejects(load(g), /Retained inventory changed/);
});

test('a repo with no retained roots has no retained history', async () => {
  const g = buildGeneration({ roots: [{ id: 'r1', repoKeys: ['other'] }], sessions: [{ root: 'r1', rows: [userRow(1)] }] });
  assert.equal(await load(g), undefined);
});

test('every mutator including copyRange throws and leaves the custody folder and ledger byte-identical', async () => {
  const g = buildGeneration({ roots: [{ id: 'r1' }], sessions: [{ root: 'r1', rows: [userRow(1)] }] });
  const roots = await readQaRetainedRoots({ location: g, repoKey: REPO_KEY });
  const before = treeHash(g.base);
  const fs = createQaRetainedFs('/d', roots.get('r1')!, g.chatHome, logger);
  for (const m of MUTATORS) assert.throws(() => (fs[m] as (...a: unknown[]) => unknown)('/d/x', '/d/y', 0), (e: unknown) => e instanceof WriteRefusedError, m);
  assert.deepEqual(treeHash(g.base), before);
});

test('head, rows and rows.previous names resolve to the ledger row and an unknown name is not found', async () => {
  const g = buildGeneration({ roots: [{ id: 'r1' }], sessions: [{ root: 'r1', rows: [userRow(1)] }], extraRowsFile: true });
  const roots = await readQaRetainedRoots({ location: g, repoKey: REPO_KEY });
  const fs = createQaRetainedFs('/d', roots.get('r1')!, g.chatHome, logger);
  const names = fs.list('/d');
  assert.equal(names.length, 3);
  assert.deepEqual(names.map((n) => n.slice(n.indexOf('.') + 1)).sort(), ['head.json', 'rows.ndjson', 'rows.previous.ndjson']);
  const copy = (name: string): string => readFileSync(join(g.chatHome, 'migration', 'retained', g.itemKeys.get('r1/' + name)!), 'utf8');
  assert.equal(new Set(names.map(copy)).size, 3, 'the three copies differ, so a swapped name would be caught');
  for (const n of names) {
    assert.equal(fs.readText('/d/' + n), copy(n), n);
    assert.equal(fs.stat('/d/' + n)!.size, Buffer.byteLength(copy(n)), n);
  }
  assert.equal(fs.readText('/d/unknown.head.json'), undefined);
  assert.equal(fs.stat('/other/' + names[0]), undefined);
  assert.deepEqual(fs.list('/elsewhere'), []);
});

test('a rows file over 16 MB is verified once, read by range and refused once it changes', async () => {
  const big = 'x'.repeat(17 * 1024 * 1024);
  const g = buildGeneration({ roots: [{ id: 'r1' }], sessions: [{ root: 'r1', rows: [{ role: 'user', text: big, at: 'a' }] }] });
  const roots = await readQaRetainedRoots({ location: g, repoKey: REPO_KEY });
  const fs = createQaRetainedFs('/d', roots.get('r1')!, g.chatHome, logger);
  const rowsName = fs.list('/d').find(n => n.endsWith('.rows.ndjson'))!;
  assert.ok(fs.stat('/d/' + rowsName)!.size > 16 * 1024 * 1024);
  const size = fs.stat('/d/' + rowsName)!.size, total = fs.list('/d').reduce((n, name) => n + fs.stat('/d/' + name)!.size, 0);
  let bytes = 0;
  await watchingReads((got) => { bytes += got; }, () => fs.verifyAll());
  assert.equal(bytes, total, 'verifying hashes every copy once');
  bytes = 0;
  await watchingReads((got) => { bytes += got; }, async () => {
    fs.readBytes('/d/' + rowsName, 20, 10); fs.readBytes('/d/' + rowsName, size - 10, 10);
    assert.equal(fs.damaged('/d/' + rowsName), false); fs.list('/d'); await fs.verifyAll();
  });
  assert.equal(bytes, 20, 'after that only the ranges asked for are read: nothing is hashed again');
  assert.equal(Buffer.from(fs.readBytes('/d/' + rowsName, 20, 10)!).toString(), '"x'.repeat(0) + readFileSync(join(g.chatHome, 'migration', 'retained', g.itemKeys.get('r1/' + rowsName)!)).subarray(20, 30).toString());
  assert.equal(fs.readBytes('/d/' + rowsName, fs.stat('/d/' + rowsName)!.size, 10)!.length, 0);
  assert.throws(() => fs.readText('/d/' + rowsName), /read by range only/);
  const file = join(g.chatHome, 'migration', 'retained', g.itemKeys.get('r1/' + rowsName)!);
  writeFileSync(file, readFileSync(file)); // same bytes, new modification time
  assert.throws(() => fs.readBytes('/d/' + rowsName, 0, 10), /changed after verification/);
});

test('a custody copy whose bytes or size differ from its row is refused while other sessions still read', async () => {
  let bad: string | undefined; // the first session's rows file
  const g = buildGeneration({ roots: [{ id: 'r1' }], sessions: [{ root: 'r1', rows: [userRow(1)] }, { root: 'r1', rows: [userRow(2)] }], corrupt: (_k, name) => { if (!name.endsWith('.rows.ndjson')) return false; bad ??= name; return name === bad; } });
  warnings.length = 0;
  const history = (await load(g))!;
  await history.verifyAll(); await history.verifyAll();
  assert.equal(warnings.filter(w => w.includes('failed verification')).length, 1, 'logged once');
  const fed = history.store.list().filter(x => history.store.hasMessages(x.id));
  assert.equal(fed.length, 1, 'the damaged chat leaves the history feed');
  assert.equal(history.store.get(fed[0]!.id)!.transcript.length, 1);
});

test('a file store over this fs refuses save, append and setStatus with WriteRefusedError and a torn rows file is not repaired', async () => {
  const g = buildGeneration({ roots: [{ id: 'r1' }], sessions: [{ root: 'r1', rows: [userRow(1), userRow(2)] }] });
  const history = (await load(g))!, id = g.ids[0]!, before = treeHash(g.base);
  const s = history.store.get(id)!;
  assert.equal(s.transcript.length, 2);
  assert.throws(() => history.store.append(id, userRow(3)), WriteRefusedError);
  assert.equal(history.store.get(id)!.transcript.length, 2);
  assert.throws(() => history.store.save(s), WriteRefusedError);
  assert.throws(() => history.store.setStatus(id, 'done'), WriteRefusedError);
  assert.deepEqual(treeHash(g.base), before);
  const torn = buildGeneration({ roots: [{ id: 'r1' }], sessions: [{ root: 'r1', rows: [userRow(1), userRow(2)] }], tornRows: true });
  const tornBefore = treeHash(torn.base), t = (await load(torn))!;
  assert.equal(t.store.get(torn.ids[0]!)!.transcript.length, 2, 'the rows that parse are shown');
  assert.deepEqual(treeHash(torn.base), tornBefore, 'the torn file is not repaired');
});

test('more sessions than maxSessions are all listed and none is evicted', async () => {
  const sessions = Array.from({ length: 205 }, (_, i) => ({ root: 'r1', rows: [userRow(i)] }));
  const g = buildGeneration({ roots: [{ id: 'r1' }], sessions });
  const history = (await load(g))!;
  assert.equal(history.store.list().length, 205);
  assert.equal(history.sessionCount, 205);
  const fresh = history.store.draft('claude'); fresh.transcript.push(userRow(1));
  assert.throws(() => history.store.save(fresh), WriteRefusedError, 'a save that would evict is refused instead');
  assert.equal(history.store.list().length, 205);
});

test('isRetainedChat is true only when the retained store has the head and no generation store does', async () => {
  const g = buildGeneration({ roots: [{ id: 'r1' }], sessions: [{ root: 'r1', rows: [userRow(1)] }] });
  const history = (await load(g))!, id = g.ids[0]!;
  const current = createInMemoryChatSessionStore({ now: () => '2026-01-01T00:00:00.000Z', genId: () => id });
  const isRetained = (x: string) => isQaRetainedChat(history, [{ hasHead: (i) => current.list().some(c => c.id === i) }], x);
  assert.equal(isRetained(id), true);
  assert.equal(isRetained('nope'), false);
  const c = current.create('claude'); current.append(c.id, userRow(9));
  assert.equal(isRetained(id), false); // the generation copy wins and is an ordinary chat
  const chain = createMergedChatSessionStore(current, history.store);
  assert.equal(chain.get(id)!.transcript[0]!.text, 'row 9');
  assert.equal(chain.list().filter(x => x.id === id).length, 1);
});

test('a retained chat opened twice is read once, and the retained history keeps the newest four opened chats', async () => {
  const g = buildGeneration({ roots: [{ id: 'r1' }], sessions: Array.from({ length: 6 }, (_, i) => ({ root: 'r1', rows: [userRow(i)] })) });
  const history = (await load(g))!;
  const first = history.store.get(g.ids[0]!)!;
  assert.equal(history.store.get(g.ids[0]!)!.transcript, first.transcript, 'the second open hands back the chat opened before');
  for (const id of g.ids.slice(1, 5)) history.store.get(id); // four newer chats push the first out
  const again = history.store.get(g.ids[0]!)!;
  assert.notEqual(again.transcript, first.transcript, 'a chat pushed out of the kept four is read again');
  assert.equal(again.transcript.length, 1);
  assert.equal(history.store.get(g.ids[0]!)!.transcript, again.transcript, 'and is kept again');
});

test('a chat whose rows file holds fewer rows than its head records opens with the rows that parse', async () => {
  const g = buildGeneration({ roots: [{ id: 'r1' }], sessions: [{ root: 'r1', rows: [userRow(1), userRow(2), userRow(3)] }], keepRows: 2 });
  const history = (await load(g))!;
  assert.equal(history.store.hasMessages(g.ids[0]!), true);
  assert.deepEqual(history.store.get(g.ids[0]!)!.transcript.map(r => (r as { text: string }).text), ['row 1', 'row 2']);
});

test('a chat whose rows file is missing opens empty, is left out of the feed, and nothing is created', async () => {
  const g = buildGeneration({ roots: [{ id: 'r1' }], sessions: [{ root: 'r1', rows: [userRow(1), userRow(2)] }], dropRows: true });
  const before = treeHash(g.base);
  const history = (await load(g))!;
  assert.equal(history.store.hasMessages(g.ids[0]!), false);
  assert.equal(history.store.get(g.ids[0]!)!.transcript.length, 0);
  assert.deepEqual(treeHash(g.base), before);
});

test('a damaged current rows copy leaves the chat out of the feed even when an older rows copy exists, and the log names the chat', async () => {
  const g = buildGeneration({ roots: [{ id: 'r1' }], sessions: [{ root: 'r1', rows: [userRow(1), userRow(2)] }], extraRowsFile: true, corrupt: (_k, name) => name.endsWith('.rows.ndjson') });
  warnings.length = 0;
  const history = (await load(g))!;
  await history.verifyAll();
  assert.equal(history.store.hasMessages(g.ids[0]!), false);
  assert.ok(warnings.some(w => w.includes(`chat ${g.ids[0]!}`) && w.includes('is not shown')), 'the warning names the chat: ' + warnings.join(' | '));
});

test('a chat with only a previous rows copy opens with those rows', async () => {
  const g = buildGeneration({ roots: [{ id: 'r1' }], sessions: [{ root: 'r1', rows: [userRow(1), userRow(2)] }], dropRows: true, extraRowsFile: true });
  const history = (await load(g))!;
  assert.equal(history.store.hasMessages(g.ids[0]!), true);
  assert.deepEqual(history.store.get(g.ids[0]!)!.transcript.map(r => (r as { text: string }).text), ['row 1', 'row 2']);
});

test('a damaged history over 16 MB opens with its newest rows instead of being refused', async () => {
  const big = 'x'.repeat(6 * 1024 * 1024);
  const g = buildGeneration({ roots: [{ id: 'r1' }], sessions: [{ root: 'r1', rows: [{ ...userRow(1), text: big }, { ...userRow(2), text: big }, { ...userRow(3), text: big }, { ...userRow(4), text: big }] }], keepRows: 3 });
  warnings.length = 0;
  const history = (await load(g))!;
  const opened = history.store.get(g.ids[0]!)!;
  assert.equal(opened.transcript.length, 3);
  assert.equal(history.store.hasMessages(g.ids[0]!), true);
});

test('a user row with malformed attachments becomes a marker and one with well-formed attachments is shown as it is', () => {
  const at = '2026-01-01T00:00:00.000Z';
  assert.equal(retainedRow({ role: 'user', text: 'x', at, attachments: [null] } as never).role, 'marker');
  assert.equal(retainedRow({ role: 'user', text: 'x', at, attachments: 'nope' } as never).role, 'marker');
  const good = { role: 'user', text: 'x', at, attachments: [{ id: 'a' }] } as never;
  assert.equal(retainedRow(good), good);
});

test('the retained store holds no Q&A authority, so a retained chat never wins over a generation chat of the same id', async () => {
  const g = buildGeneration({ roots: [{ id: 'r1' }], sessions: [{ root: 'r1', rows: [userRow(1)] }] });
  const history = (await load(g))!;
  assert.equal(history.store.qa?.presence(g.ids[0]!), 'absent');
});

test('a retained chat carrying Q&A state is still read through the checks, with one root or two and as the app composes it', async () => {
  for (const rootCount of [1, 2]) {
    const g = buildGeneration({ roots: [{ id: 'r1' }, { id: 'r2' }].slice(0, rootCount),
      sessions: [{ root: 'r1', rows: [userRow(1), userRow(2)], qaState: true, rawLines: { 1: '{"role":7,"text":"bad"}' } },
        ...(rootCount === 2 ? [{ root: 'r2', rows: [userRow(3)] }] : [])] });
    const history = (await load(g))!;
    const app = createMergedChatSessionStore(createInMemoryChatSessionStore(), history.store);
    for (const store of [history.store, app]) {
      assert.equal(store.qa?.presence(g.ids[0]!), 'absent', `roots=${rootCount}`);
      assert.deepEqual([...store.get(g.ids[0]!)!.transcript].map(r => (r as { text: string }).text), ['row 1', RETAINED_ROW_PLACEHOLDER], `roots=${rootCount}`);
      assert.throws(() => store.append(g.ids[0]!, userRow(9)), WriteRefusedError, `roots=${rootCount}`);
    }
  }
});

test('a long retained chat is shown lazily: opening reads no more than the file store needs, and older rows are read when asked for', async () => {
  const g = buildGeneration({ roots: [{ id: 'r1' }], sessions: [{ root: 'r1', rows: Array.from({ length: 350 }, (_, i) => userRow(i)) }] });
  const roots = await readQaRetainedRoots({ location: g, repoKey: REPO_KEY });
  /** A file store of its own over the same copies, with everything it reads recorded. */
  const counted = () => {
    const base = createQaRetainedFs('/d', roots.get('r1')!, g.chatHome, logger);
    const reads: string[] = [];
    const counting = { ...base,
      readBytes: (p: string, o: number, l: number) => { reads.push(`${p}@${o}+${l}`); return base.readBytes(p, o, l); },
      readText: (p: string) => { reads.push(p); return base.readText(p); } };
    return { reads, store: createFileChatSessionStore({ root: '/d', fs: counting, repoKey: REPO_KEY, writeGuard: () => false, repairOnRead: () => false }) };
  };
  const alone = counted();
  assert.ok(alone.store.get(g.ids[0]!) !== undefined);
  const wrapped = counted();
  const opened = retainedSession(wrapped.store.get(g.ids[0]!), REPO_KEY)!;
  assert.deepEqual(wrapped.reads, alone.reads, 'opening the retained chat reads what the file store reads on its own, and nothing more');
  const reads = () => wrapped.reads.length;
  const afterOpen = reads();
  assert.equal(opened.transcript.length, 350);
  assert.equal(reads(), afterOpen, 'asking for the length reads nothing');
  assert.equal((opened.transcript[0] as { text: string }).text, 'row 0');
  assert.ok(reads() > afterOpen, 'an older row is read from the file when asked for');
  assert.equal(opened.transcript.filter(r => r.role === 'user').length, 350);
});

test('a damaged long chat keeps every row that parses, not only the newest', async () => {
  const g = buildGeneration({ roots: [{ id: 'r1' }], sessions: [{ root: 'r1', rows: Array.from({ length: 400 }, (_, i) => userRow(i)) }], keepRows: 350 });
  const history = (await load(g))!;
  const opened = history.store.get(g.ids[0]!)!;
  assert.equal(opened.transcript.length, 350);
  assert.equal((opened.transcript[0] as { text: string }).text, 'row 0');
  assert.equal((opened.transcript[349] as { text: string }).text, 'row 349');
});

test('a damaged copy is never listed, even before anything calls verifyAll', async () => {
  let bad: string | undefined;
  const g = buildGeneration({ roots: [{ id: 'r1' }], sessions: [{ root: 'r1', rows: [userRow(1)] }, { root: 'r1', rows: [userRow(2)] }], corrupt: (_k, name) => { if (!name.endsWith('.rows.ndjson')) return false; bad ??= name; return name === bad; } });
  const history = (await load(g))!;
  const damaged = g.ids.filter((id) => bad!.startsWith(encodeURIComponent(id)));
  assert.equal(damaged.length, 1);
  assert.deepEqual(history.store.list().map(x => x.id), g.ids.filter((id) => id !== damaged[0]), 'the damaged chat is not listed at all');
  assert.equal(history.sessionCount, 1, 'nor counted');
  assert.equal(history.store.list().filter(x => history.store.hasMessages(x.id)).length, 1);
});

test('a segmented chat checks the rows its slice hands out, not only the rows read by index', async () => {
  const rows: unknown[] = Array.from({ length: 350 }, (_, i) => userRow(i));
  rows[300] = { role: 'widget', at: '2026-01-01T00:00:00.000Z' };
  const g = buildGeneration({ roots: [{ id: 'r1' }], sessions: [{ root: 'r1', rows }] });
  const roots = await readQaRetainedRoots({ location: g, repoKey: REPO_KEY });
  const fs = createQaRetainedFs('/d', roots.get('r1')!, g.chatHome, logger);
  const store = createFileChatSessionStore({ root: '/d', fs, repoKey: REPO_KEY, writeGuard: () => false, repairOnRead: () => false });
  const opened = retainedSession(store.get(g.ids[0]!), REPO_KEY)!;
  assert.equal(opened.transcript[300]!.role, 'marker');
  assert.deepEqual(opened.transcript.slice(299, 302).map(r => r.role), ['user', 'marker', 'user']);
  assert.equal(opened.transcript.slice(-1)[0]!.role, 'user');
});

test('append and setStatus on a chat opened by salvage are refused, not silently dropped', async () => {
  const g = buildGeneration({ roots: [{ id: 'r1' }], sessions: [{ root: 'r1', rows: [userRow(1), userRow(2), userRow(3)] }], keepRows: 2 });
  const history = (await load(g))!;
  const id = g.ids[0]!;
  assert.equal(history.store.get(id)!.transcript.length, 2);
  assert.throws(() => history.store.append(id, userRow(9)), WriteRefusedError);
  assert.throws(() => history.store.setStatus(id, 'done' as never), WriteRefusedError);
  assert.equal(history.store.get(id)!.transcript.length, 2);
});

test('roots are returned in snapshot order, so the first listed root wins a shared id', async () => {
  const g = buildGeneration({ roots: [{ id: 'zz-first' }, { id: 'aa-second' }, { id: 'mm-third' }], sessions: [{ root: 'aa-second', rows: [userRow(1)] }, { root: 'mm-third', rows: [userRow(2)] }, { root: 'zz-first', rows: [userRow(3)] }] });
  const roots = await readQaRetainedRoots({ location: g, repoKey: REPO_KEY });
  assert.deepEqual([...roots.keys()], ['zz-first', 'aa-second', 'mm-third']);
});

test('a custody copy changed without changing its size is still refused', async () => {
  const g = buildGeneration({ roots: [{ id: 'r1' }], sessions: [{ root: 'r1', rows: [userRow(1), userRow(2)] }], corruptSameSize: (_k, name) => name.endsWith('.rows.ndjson') });
  const history = (await load(g))!;
  assert.equal(history.store.hasMessages(g.ids[0]!), false);
  assert.equal(history.store.get(g.ids[0]!), undefined);
});

test('a chat held in memory no longer opens once its custody copy is deleted or replaced', async () => {
  for (const how of ['delete', 'replace'] as const) {
    const g = buildGeneration({ roots: [{ id: 'r1' }], sessions: [{ root: 'r1', rows: [userRow(1), userRow(2)] }] });
    const history = (await load(g))!;
    const id = g.ids[0]!;
    assert.ok(history.store.get(id), 'it opens first, and is kept');
    const key = [...g.itemKeys.entries()].find(([n]) => n.endsWith('.rows.ndjson'))![1];
    const file = join(g.chatHome, 'migration', 'retained', key);
    if (how === 'delete') unlinkSync(file); else { const same = readFileSync(file); unlinkSync(file); writeFileSync(file, Buffer.from(same)); }
    assert.equal(history.store.hasMessages(id), false, how);
    assert.equal(history.store.get(id), undefined, how);
  }
});

test('the newest four opened chats are kept over all roots together, not four for each root', async () => {
  const g = buildGeneration({ roots: [{ id: 'r1' }, { id: 'r2' }], sessions: [...Array.from({ length: 3 }, (_, i) => ({ root: 'r1', rows: [userRow(i)] })), ...Array.from({ length: 3 }, (_, i) => ({ root: 'r2', rows: [userRow(i)] }))] });
  const history = (await load(g))!;
  const first = history.store.get(g.ids[0]!)!;
  for (const id of [g.ids[1]!, g.ids[2]!, g.ids[3]!, g.ids[4]!]) history.store.get(id);
  assert.notEqual(history.store.get(g.ids[0]!)!.transcript, first.transcript, 'the first is pushed out although its own root holds only three');
  // A chat with no messages is kept like any other.
  const bare = buildGeneration({ roots: [{ id: 'r1' }], sessions: [{ root: 'r1', rows: [userRow(1)] }], dropRows: true });
  const empty = (await load(bare))!;
  assert.equal(empty.store.hasMessages(bare.ids[0]!), false);
  assert.equal(empty.store.get(bare.ids[0]!)!.transcript, empty.store.get(bare.ids[0]!)!.transcript, 'the second open hands back the empty chat opened before');
});

test('a chat held by two roots opens from the root the snapshot lists first', async () => {
  const g = buildGeneration({ roots: [{ id: 'first' }, { id: 'second' }], sessions: [{ root: 'second', rows: [userRow(1)] }, { root: 'first', rows: [], sameAs: 0 }] });
  const history = (await load(g))!;
  const id = g.ids[0]!;
  assert.equal(g.ids[1], id, 'the same chat id sits in both roots');
  assert.equal((history.store.get(id)!.transcript[0] as { text: string }).text, 'dup 1', 'the first listed root wins');
});

test('a damaged head leaves the chat without messages and unopenable, whatever the rows hold', async () => {
  const g = buildGeneration({ roots: [{ id: 'r1' }], sessions: [{ root: 'r1', rows: [userRow(1), userRow(2)] }], corruptSameSize: (_k, name) => name.endsWith('.head.json') });
  const history = (await load(g))!;
  const id = g.ids[0]!;
  assert.equal(history.store.hasMessages(id), false);
  assert.equal(history.store.get(id), undefined);
  assert.deepEqual(history.store.list().map((s) => s.id), []);
});

test('a row whose role is not a string becomes a marker instead of throwing', () => {
  assert.equal(retainedRow({ role: { toString: 'x' }, text: 'a', at: 'x' } as never).role, 'marker');
  assert.equal(retainedRow({ role: ['user'], text: 'a', at: 'x' } as never).role, 'marker');
});

test('a retained chat never opens in place of a generation chat of the same id, even when the generation one cannot be read', async () => {
  const g = buildGeneration({ roots: [{ id: 'r1' }], sessions: [{ root: 'r1', rows: [userRow(1), userRow(2)] }] });
  const id = g.ids[0]!;
  const history = (await loadQaRetainedHistory({ location: g, repoKey: REPO_KEY, logger, ownedElsewhere: (x) => x === id }))!;
  const damaged = { ...createInMemoryChatSessionStore({ now: () => '2026-01-01T00:00:00.000Z' }), get: () => undefined, hasHead: (x: string) => x === id };
  const chain = createMergedChatSessionStore(damaged, history.store);
  assert.equal(chain.get(id), undefined, 'the retained transcript does not open');
  assert.equal(chain.hasMessages(id), false);
  assert.equal(history.store.get(id), undefined);
  assert.deepEqual(history.store.list().map((s) => s.id), [], 'it is not listed');
  assert.equal(history.sessionCount, 0, 'and not counted');
  const direct = history.store as unknown as { listHeads?: unknown; historyFile?: unknown; log(id: string): unknown };
  assert.equal(direct.listHeads, undefined, 'no head list past the ownership check');
  assert.equal(direct.historyFile, undefined, 'no history file past the ownership check');
  assert.equal(direct.log(id), undefined);
});

test('a retained chat is never active, even when its head was left as working', async () => {
  const g = buildGeneration({ roots: [{ id: 'r1' }], sessions: [{ root: 'r1', rows: [userRow(1)] }], working: true });
  const history = (await load(g))!;
  const roots = await readQaRetainedRoots({ location: g, repoKey: REPO_KEY });
  const plain = createFileChatSessionStore({ root: '/d', fs: createQaRetainedFs('/d', roots.get('r1')!, g.chatHome, logger), repoKey: REPO_KEY, writeGuard: () => false, repairOnRead: () => false });
  assert.equal(plain.activeChats().length, 1, 'the head says working, so a plain store over the copies reports it active');
  assert.deepEqual(history.store.activeChats(), []);
});

test('copies are verified on a platform with no process.getuid', async () => {
  let bad: string | undefined; // the first session's rows file, changed without changing its size
  const g = buildGeneration({ roots: [{ id: 'r1' }], sessions: [{ root: 'r1', rows: [userRow(1)] }, { root: 'r1', rows: [userRow(2)] }],
    corruptSameSize: (_k, name) => { if (!name.endsWith('.rows.ndjson')) return false; bad ??= name; return name === bad; } });
  const original = process.getuid;
  (process as { getuid?: unknown }).getuid = undefined;
  warnings.length = 0;
  try {
    const history = (await load(g))!;
    assert.deepEqual(history.store.list().filter(x => history.store.hasMessages(x.id)).map(x => x.id), [g.ids[1]], 'the intact copies are shown');
    assert.equal(history.store.get(g.ids[0]!), undefined, 'and the changed one is not');
    assert.equal(warnings.filter(w => w.includes('failed verification') && w.includes(g.ids[0]!)).length, 1, warnings.join(' | '));
  } finally { process.getuid = original; }
});

test('a selection-outcome row whose choices are not all strings becomes a marker', () => {
  const at = '2026-01-01T00:00:00.000Z';
  assert.equal(retainedRow({ role: 'selection-outcome', chosen: [{ toString: 'x' }], at } as never).role, 'marker');
  const good = { role: 'selection-outcome', chosen: ['a'], at } as never;
  assert.equal(retainedRow(good), good);
});

test('a damaged previous rows copy leaves the chat out of the feed even when the current copy is intact', async () => {
  const g = buildGeneration({ roots: [{ id: 'r1' }], sessions: [{ root: 'r1', rows: [userRow(1), userRow(2)] }], extraRowsFile: true, corrupt: (_k, name) => name.endsWith('.rows.previous.ndjson') });
  const history = (await load(g))!;
  assert.equal(history.store.hasMessages(g.ids[0]!), false);
  assert.equal(history.store.get(g.ids[0]!), undefined, 'it does not open either');
});

test('a save that would evict an old chat is refused before anything is removed, over a store with a small cap', async () => {
  const g = buildGeneration({ roots: [{ id: 'r1' }], sessions: Array.from({ length: 4 }, (_, i) => ({ root: 'r1', rows: [userRow(i)] })) });
  const roots = await readQaRetainedRoots({ location: g, repoKey: REPO_KEY });
  const fs = createQaRetainedFs('/d', roots.get('r1')!, g.chatHome, logger);
  const store = createFileChatSessionStore({ root: '/d', fs, repoKey: REPO_KEY, maxSessions: 2 });
  const before = treeHash(g.base);
  assert.equal(store.list().length, 4);
  const fresh = store.draft('claude'); fresh.transcript.push(userRow(9));
  assert.throws(() => store.save(fresh), /read-only/);
  assert.equal(store.list().length, 4, 'no chat was evicted');
  assert.deepEqual(treeHash(g.base), before);
});

test('a merged chain with an empty generation store lists, opens and counts the retained sessions in the history feed', async () => {
  const sessions = [...Array.from({ length: 15 }, (_, i) => ({ root: 'a', rows: [userRow(i)] })), ...Array.from({ length: 2 }, (_, i) => ({ root: 'b', rows: [userRow(i)] }))];
  const g = buildGeneration({ roots: [{ id: 'a' }, { id: 'b', kind: 'workspace' }], sessions });
  const history = (await load(g))!;
  const current = createInMemoryChatSessionStore({ now: () => '2026-01-01T00:00:00.000Z' });
  const chain = createMergedChatSessionStore(current, history.store);
  assert.equal(chain.list().length, 17);
  assert.equal(g.ids.filter(id => chain.hasMessages(id)).length, 17);
  for (const id of g.ids) assert.equal(chain.get(id)!.transcript.length, 1);
  const before = chain.get(g.ids[0]!)!.transcript.length;
  assert.throws(() => chain.append(g.ids[0]!, userRow(5)), WriteRefusedError);
  assert.equal(chain.get(g.ids[0]!)!.transcript.length, before, 'the transcript in memory is unchanged by the refused write');
  assert.equal(chain.get(g.ids[0]!)!.transcript.at(-1)!.text, 'row 0');
});

test('a retained row of an unsupported kind becomes a labelled marker in its place and supported rows are unchanged', () => {
  const ok = userRow(1);
  assert.equal(retainedRow(ok), ok);
  const odd = retainedRow({ role: 'widget', at: '2026-01-01T00:00:00.000Z', data: {} } as never);
  assert.equal(odd.role, 'marker');
  assert.equal((odd as { text: string }).text, RETAINED_ROW_PLACEHOLDER);
  assert.equal(retainedRow(null as never).role, 'marker');
  assert.equal(retainedRow({ role: 'qa', at: 'x' } as never).role, 'marker', 'a qa row with no identity');
  const loose = { role: 'qa', identity: { requestId: 'r' }, at: '2026-01-01T00:00:00.000Z' } as never;
  assert.equal(retainedRow(loose, qaScope).role, 'marker', 'an identity with no request snapshot is not a valid reference');
  assert.equal(retainedRow(loose).role, 'marker', 'and without a scope no qa row is trusted');
  const pending = qaPending();
  const valid = { role: 'qa', at: '2026-01-01T00:00:00.000Z', identity: pending.identity, requestSnapshot: pending.request } as never;
  assert.equal(retainedRow(valid, qaScope), valid, 'a valid reference is shown as it is');
  assert.equal(retainedRow({ role: 'user', at: 'x' } as never).role, 'marker');
});

test('building and reading the retained stores leaves queue rows and every file byte-identical', async () => {
  const g = buildGeneration({ roots: [{ id: 'r1' }], sessions: [{ root: 'r1', rows: [userRow(1)] }, { root: 'r1', rows: [{ role: 'widget', at: 'x' }] }] });
  const before = treeHash(g.base), rows = ledgerRows(g.queuePath);
  const history = (await load(g))!;
  for (const s of history.store.list()) history.store.get(s.id);
  assert.deepEqual(treeHash(g.base), before);
  assert.equal(ledgerRows(g.queuePath), rows);
});

test('the retained-history module only reads through the migration IO module and imports no publication or maintenance module', () => {
  const src = readFileSync(new URL('../qa-retained-history.ts', import.meta.url), 'utf8');
  const imports = [...src.matchAll(/from '(\.[^']+)'/g)].map(m => m[1]);
  assert.deepEqual([...new Set(imports)].sort(), ['./qa-custody-ledger.js', './qa-migration-files.js', './qa-session-routing.js', './qa-session-state.js', './segmented-log.js', './session-file-store.js', './session-index.js', './session-row-backup.js', './session-store.js']);
  // From the migration IO module, which can also write, only the file class is taken, and only its reads and close are called.
  assert.deepEqual(src.split('\n').filter(l => l.includes("'./qa-migration-files.js'")), ["import { QaNativeFiles } from './qa-migration-files.js';"]);
  const code = src.replace(/^import .*$/gm, '').replace(/\/\/.*$/gm, '');
  assert.equal([...code.matchAll(/\bQaNativeFiles\b/g)].length, 1, 'constructed once, and not otherwise referred to');
  assert.match(code, /const files = new QaNativeFiles\(\);/);
  assert.deepEqual([...new Set([...code.matchAll(/\bfiles\.(\w+)/g)].map(m => m[1]))].sort(), ['close', 'read']);
  assert.equal([...code.matchAll(/\bfiles\b(?!\.\w)/g)].length, 1, 'the instance is not handed on: its only bare use is where it is declared');
  assert.deepEqual([...src.matchAll(/\bimport\(\s*'([^']*)'/g)].map(m => m[1]).filter(m => !m.startsWith('node:')), [], 'and nothing local is imported while running');
});

const keyOf = (root: string, name: string) => createHash('sha256').update(`${root}/${encodeURIComponent(name)}`).digest('hex');

test('a chat whose copy in the first-listed root is damaged does not open from a later root', async () => {
  const g = buildGeneration({ roots: [{ id: 'first' }, { id: 'second' }], sessions: [{ root: 'second', rows: [userRow(1)] }, { root: 'first', rows: [], sameAs: 0 }],
    corruptSameSize: (key, name) => name.endsWith('.rows.ndjson') && key === keyOf('first', name) });
  const history = (await load(g))!;
  const id = g.ids[0]!;
  assert.equal(g.ids[1], id, 'the same chat id sits in both roots');
  assert.equal(history.store.hasMessages(id), false);
  assert.equal(history.store.get(id), undefined, 'the second root does not stand in for the first');
  assert.deepEqual(history.store.list().filter((x) => history.store.hasMessages(x.id)), [], 'and the feed does not show it from the second root either');
});

test('a copy with a second hard link is refused', async () => {
  const g = buildGeneration({ roots: [{ id: 'r1' }], sessions: [{ root: 'r1', rows: [userRow(1)] }, { root: 'r1', rows: [userRow(2)] }] });
  const rows = [...g.itemKeys.entries()].filter(([n]) => n.endsWith('.rows.ndjson')).map(([, k]) => k)[0]!;
  const file = join(g.chatHome, 'migration', 'retained', rows);
  linkSync(file, join(g.base, 'alias'));
  warnings.length = 0;
  const history = (await load(g))!;
  assert.equal(history.store.list().filter((x) => history.store.hasMessages(x.id)).length, 1, 'only the other chat is shown');
  assert.equal(warnings.filter((w) => w.includes('failed verification')).length, 1);
});

test('a copy owned by another user is refused, and says so', async () => {
  const g = buildGeneration({ roots: [{ id: 'r1' }], sessions: [{ root: 'r1', rows: [userRow(1)] }] });
  const listed = async () => { const h = (await load(g))!; return h.store.list().filter((x) => h.store.hasMessages(x.id)).map((x) => x.id); };
  assert.deepEqual(await listed(), g.ids, 'the same copies are shown to their owner');
  const roots = await readQaRetainedRoots({ location: g, repoKey: REPO_KEY });
  const original = process.getuid;
  (process as { getuid?: unknown }).getuid = () => (original!() + 1);
  try {
    const fs = createQaRetainedFs('/d', roots.get('r1')!, g.chatHome, logger);
    for (const [name] of g.itemKeys) {
      const path = '/d/' + name.slice(name.indexOf('/') + 1);
      assert.throws(() => fs.readText(path), /failed verification/, name);
      assert.equal(fs.stat(path), undefined, name);
    }
    warnings.length = 0;
    assert.deepEqual(await listed(), []);
    for (const key of g.itemKeys.values()) assert.ok(warnings.some((w) => w.includes(`retained item ${key} failed verification`) && w.includes(g.ids[0]!)), key + ': ' + warnings.join(' | '));
  } finally { process.getuid = original; }
});

test('a copy that changes after verification is damaged on stat, list and damaged, with one warning naming its chat', async () => {
  for (const how of ['delete', 'replace'] as const) {
    const g = buildGeneration({ roots: [{ id: 'r1' }], sessions: [{ root: 'r1', rows: [userRow(1)] }] });
    const rows = (await readQaRetainedRoots({ location: g, repoKey: REPO_KEY })).get('r1')!;
    const fs = createQaRetainedFs('/d', rows, g.chatHome, logger);
    await fs.verifyAll();
    const name = [...g.itemKeys.keys()].find((n) => n.endsWith('.rows.ndjson'))!.slice('r1/'.length), path = join('/d', name);
    assert.ok(fs.stat(path) !== undefined && !fs.damaged(path) && fs.list('/d').includes(name), 'intact first');
    const file = join(g.chatHome, 'migration', 'retained', g.itemKeys.get(`r1/${name}`)!);
    if (how === 'delete') unlinkSync(file); else { const same = readFileSync(file); unlinkSync(file); writeFileSync(file, Buffer.from(same)); }
    warnings.length = 0;
    assert.equal(fs.stat(path), undefined, how);
    assert.ok(!fs.list('/d').includes(name), how);
    assert.equal(fs.damaged(path), true, how);
    assert.equal(warnings.filter((w) => w.includes('changed after verification') && w.includes(g.ids[0]!)).length, 1, `${how}: one warning, naming the chat`);
  }
});

test('a copy that changes under a read is damaged and the read says so once', async () => {
  for (const how of ['delete', 'replace'] as const) {
    const g = buildGeneration({ roots: [{ id: 'r1' }], sessions: [{ root: 'r1', rows: [userRow(1)] }] });
    const rows = (await readQaRetainedRoots({ location: g, repoKey: REPO_KEY })).get('r1')!;
    const fs = createQaRetainedFs('/d', rows, g.chatHome, logger);
    const name = [...g.itemKeys.keys()].find((n) => n.endsWith('.rows.ndjson'))!.slice('r1/'.length), path = join('/d', name);
    assert.ok(fs.readBytes(path, 0, 4), 'reads once, which verifies the copy');
    const file = join(g.chatHome, 'migration', 'retained', g.itemKeys.get(`r1/${name}`)!);
    if (how === 'delete') unlinkSync(file); else { const same = readFileSync(file); unlinkSync(file); writeFileSync(file, Buffer.from(same)); }
    warnings.length = 0;
    assert.throws(() => fs.readBytes(path, 0, 4), how);
    assert.throws(() => fs.readBytes(path, 0, 4), how);
    assert.equal(fs.damaged(path), true, how);
    assert.equal(warnings.filter((w) => w.includes(g.ids[0]!) && w.includes('is not shown')).length, 1, `${how}: one warning`);
  }
  // A change that lands while the bytes are being read: the copy passed the check before the read.
  const g = buildGeneration({ roots: [{ id: 'r1' }], sessions: [{ root: 'r1', rows: [userRow(1)] }] });
  const rows = (await readQaRetainedRoots({ location: g, repoKey: REPO_KEY })).get('r1')!;
  const fs = createQaRetainedFs('/d', rows, g.chatHome, logger);
  const name = [...g.itemKeys.keys()].find((n) => n.endsWith('.rows.ndjson'))!.slice('r1/'.length), path = join('/d', name);
  await fs.verifyAll();
  const file = join(g.chatHome, 'migration', 'retained', g.itemKeys.get(`r1/${name}`)!);
  warnings.length = 0;
  let changed = false;
  await watchingReads(() => { if (!changed) { changed = true; utimesSync(file, new Date(0), new Date(0)); } },
    () => assert.throws(() => fs.readBytes(path, 0, 4), /changed during the read/));
  assert.ok(changed, 'the change was made during the read');
  assert.equal(fs.damaged(path), true);
  assert.equal(warnings.filter((w) => w.includes(g.ids[0]!) && w.includes('changed during a read')).length, 1, warnings.join(' | '));
  assert.equal(warnings.length, 1, 'one warning: ' + warnings.join(' | '));
});

test('a copy that gains a hard link or changes its mode while it is being hashed is refused', async () => {
  const big = 'x'.repeat(9 * 1024 * 1024); // over the hashing slice, so verification yields part-way
  for (const how of ['none', 'link', 'mode'] as const) {
    const g = buildGeneration({ roots: [{ id: 'r1' }], sessions: [{ root: 'r1', rows: [{ role: 'user', text: big, at: 'a' }] }] });
    const rows = (await readQaRetainedRoots({ location: g, repoKey: REPO_KEY })).get('r1')!.filter((r) => r.source.endsWith('.rows.ndjson'));
    const name = decodeURIComponent(rows[0]!.source.slice('r1/'.length)), path = join('/d', name);
    const file = join(g.chatHome, 'migration', 'retained', rows[0]!.key);
    const fs = createQaRetainedFs('/d', rows, g.chatHome, logger);
    await new Promise((r) => setTimeout(r, 20)); // so the change lands at a later time than the write
    warnings.length = 0;
    const done = fs.verifyAll(); // runs to the first yield before returning
    if (how === 'link') linkSync(file, join(g.base, 'alias'));
    if (how === 'mode') chmodSync(file, 0o400);
    await done;
    assert.equal(fs.stat(path) === undefined, how !== 'none', how);
    assert.equal(fs.damaged(path), how !== 'none', how);
    assert.equal(warnings.filter((w) => w.includes('failed verification')).length, how === 'none' ? 0 : 1, how);
  }
});

/** Runs `run` and counts the JSON documents parsed, which here are rows read from a history file. */
function parsedDuring<T>(run: () => T): { value: T; parsed: number } {
  const real = JSON.parse;
  let parsed = 0;
  JSON.parse = ((text: string, reviver?: (this: unknown, k: string, v: unknown) => unknown) => { parsed++; return real(text, reviver) as unknown; }) as typeof JSON.parse;
  try { return { value: run(), parsed }; } finally { JSON.parse = real; }
}

for (const salvaged of [false, true]) {
  test(`showing, paging and expanding a long retained chat${salvaged ? ' opened by salvage' : ''} reads only the rows asked for`, async () => {
    const rows: unknown[] = Array.from({ length: 1000 }, (_, i) => i % 2 === 0 ? userRow(i) : { role: 'assistant', text: `reply ${i}`, turnId: `t${i}`, at: userRow(i).at });
    rows[5] = { role: 'tool-result', output: 'old output', at: userRow(5).at };
    rows[950] = { role: 'widget', at: '2026-01-01T00:00:00.000Z' };
    const g = buildGeneration({ roots: [{ id: 'r1' }], sessions: [{ root: 'r1', rows }], ...(salvaged ? { keepRows: 999 } : {}) });
    const history = (await load(g))!;
    const opened = history.store.get(g.ids[0]!)!;
    const total = salvaged ? 999 : 1000;
    activateRows(opened.transcript); // as the panel does for the chat it shows
    const shown = parsedDuring(() => { const log = logOver(opened.transcript); return { total: log.totalRows, hasQa: log.index.hasQa, window: latestWindow(log), pin: latestAssistantPin(log) }; });
    assert.equal(shown.value.total, total);
    assert.equal(shown.value.pin?.text, salvaged ? 'reply 997' : 'reply 999');
    assert.equal(shown.value.window.rows[950 - shown.value.window.firstIndex]!.role, 'marker', 'the rows the log hands out are checked');
    assert.ok(shown.parsed <= 100, `showing the chat parsed ${shown.parsed} rows`);
    const older = parsedDuring(() => pageBefore(logOver(opened.transcript), 900));
    assert.ok(older.value.rows.length >= 100 && older.parsed <= 300, `an older page parsed ${older.parsed} rows`);
    assert.equal(parsedDuring(() => pageBefore(logOver(opened.transcript), 900)).parsed, 0, 'the chat on screen keeps the segments it read');
    const expanded = parsedDuring(() => expandRow(opened.transcript, 5));
    assert.equal((expanded.value.row as { output: string }).output, 'old output');
    assert.ok(expanded.parsed <= 100, `expanding one row parsed ${expanded.parsed} rows`);
    const warned = warnings.length;
    releaseRows(opened.transcript);
    assert.ok((boundLog(opened.transcript) as SegmentedLog).heldSegments().length <= 1, 'leaving the screen drops the older segments');
    assert.equal(warnings.length, warned, 'leaving the screen does not try to save the chat');
  });
}

test('a chat whose head records another chat id does not open, with rows or through salvage', async () => {
  for (const salvaged of [false, true]) {
    const g = buildGeneration({ roots: [{ id: 'r1' }], sessions: [{ root: 'r1', rows: [userRow(1)], headId: 'another-chat' }], ...(salvaged ? { dropRows: true } : {}) });
    warnings.length = 0;
    const history = (await load(g))!;
    assert.deepEqual(history.store.list(), [], 'it is not listed under the id it records');
    assert.equal(warnings.length, 1, 'loading names it, without anything asking to open it: ' + warnings.join(' | '));
    assert.ok(warnings[0]!.includes(g.ids[0]!) && warnings[0]!.includes('another chat'), warnings[0]);
    for (let i = 0; i < 3; i++) assert.equal(history.store.get(g.ids[0]!), undefined);
    assert.equal(history.store.get('another-chat'), undefined);
    assert.equal(history.store.hasMessages(g.ids[0]!), false, 'a chat that does not open has no messages');
    assert.equal(warnings.length, 1, 'named once: ' + warnings.join(' | '));
  }
  // The id it records is another chat's: that chat is listed once, as itself.
  const g = buildGeneration({ roots: [{ id: 'r1' }], sessions: [{ root: 'r1', rows: [userRow(1)] }, { root: 'r1', rows: [userRow(2)], headIdOf: 0 }] });
  warnings.length = 0;
  const history = (await load(g))!;
  assert.deepEqual(history.store.list().map((x) => x.id), [g.ids[0]]);
  assert.equal(warnings.length, 1, warnings.join(' | '));
  assert.ok(warnings[0]!.includes(g.ids[1]!), warnings[0]);
  assert.equal(history.sessionCount, 1);
  assert.equal((history.store.get(g.ids[0]!)!.transcript[0] as { text: string }).text, 'row 1');
});

test('a chat whose head cannot be read does not open, and one warning names it', async () => {
  const g = buildGeneration({ roots: [{ id: 'r1' }], sessions: [{ root: 'r1', rows: [userRow(1)], rawHead: '{"v":1}' }] });
  warnings.length = 0;
  const history = (await load(g))!;
  assert.deepEqual(history.store.list(), []);
  assert.equal(warnings.length, 1, 'loading names it, without anything asking to open it: ' + warnings.join(' | '));
  assert.ok(warnings[0]!.includes(g.ids[0]!) && warnings[0]!.includes('cannot be read'), warnings[0]);
  for (let i = 0; i < 3; i++) assert.equal(history.store.get(g.ids[0]!), undefined);
  assert.equal(history.store.hasMessages(g.ids[0]!), false, 'a chat that does not open has no messages');
  assert.equal(warnings.length, 1, 'named once: ' + warnings.join(' | '));
  // A head that passes verification but is too large to read whole is named once as well, and the rest load.
  const big = buildGeneration({ roots: [{ id: 'r1' }], sessions: [{ root: 'r1', rows: [userRow(1)], rawHead: `{"v":1,"pad":"${'x'.repeat(17 * 1024 * 1024)}"}` }, { root: 'r1', rows: [userRow(2)] }] });
  warnings.length = 0;
  const loaded = (await load(big))!;
  assert.deepEqual(loaded.store.list().map((x) => x.id), [big.ids[1]]);
  for (let i = 0; i < 3; i++) { assert.equal(loaded.store.get(big.ids[0]!), undefined); assert.equal(loaded.store.hasMessages(big.ids[0]!), false); }
  assert.ok(loaded.store.get(big.ids[1]!), 'the other chat opens');
  assert.equal(warnings.length, 1, 'named once: ' + warnings.join(' | '));
  assert.ok(warnings[0]!.includes(big.ids[0]!) && warnings[0]!.includes('cannot be read'), warnings[0]);
});

test('the first line of a previous rows copy is never read as a row, even when it parses', async () => {
  // Digits alone are a JSON number, and this hash belongs to no head.
  const rows = [userRow(0), userRow(1), userRow(2)];
  const g = buildGeneration({ roots: [{ id: 'r1' }], sessions: [{ root: 'r1', rows }], extraRowsFile: true, dropRows: true, previousHash: '1'.repeat(64) });
  const opened = (await load(g))!.store.get(g.ids[0]!)!;
  assert.equal(opened.transcript.length, 3);
  assert.deepEqual(opened.transcript.map((r) => (r as { text: string }).text), ['row 0', 'row 1', 'row 2']);
});

for (const salvaged of [false, true]) {
  test(`a long retained chat with badly formed rows${salvaged ? ', opened by salvage,' : ''} opens and shows each as a marker`, async () => {
    const at = '2026-01-01T00:00:00.000Z';
    const rawLines = {
      10: 'null', 11: '5', 12: '[]',
      360: 'null', 361: JSON.stringify({ role: 'user', text: 'x', attachments: [null], at }), 362: JSON.stringify({ role: 'user', text: 'x', attachments: 5, at }),
      363: JSON.stringify({ role: 7, text: 'x', at }), 364: JSON.stringify({ role: 'assistant', at }),
      365: JSON.stringify({ role: 'marker', text: 'x', cssClass: { toString: 'x', valueOf: 'y' }, at }),
      366: JSON.stringify({ role: 'permission-outcome', toolName: 'n', decision: 'maybe', at }),
      367: `{"role":"assistant","text":"x","at":"${at}","deep":${'['.repeat(100_000)}${']'.repeat(100_000)}}`,
      368: JSON.stringify({ role: 'user', text: 'x', attachments: [{ id: 'a1', name: 42 }], at }),
    };
    const bad = Object.keys(rawLines).map(Number);
    const g = buildGeneration({ roots: [{ id: 'r1' }], sessions: [{ root: 'r1', rows: Array.from({ length: 400 }, (_, i) => userRow(i)), rawLines }], ...(salvaged ? { keepRows: 399 } : {}) });
    const history = (await load(g))!;
    const opened = history.store.get(g.ids[0]!);
    assert.ok(opened !== undefined, 'the chat opens');
    assert.equal(opened.transcript.length, salvaged ? 399 : 400);
    activateRows(opened.transcript);
    const log = logOver(opened.transcript);
    assert.deepEqual(bad.map((i) => log.row(i)?.role), bad.map(() => 'marker'));
    const served = (history.store as unknown as { log(id: string): TranscriptLog | undefined }).log(g.ids[0]!)!;
    assert.deepEqual(bad.map((i) => served.row(i)?.role), bad.map(() => 'marker'), "the store's own log of the chat is checked too");
    const window = latestWindow(log);
    assert.equal(window.rows[360 - window.firstIndex]!.role, 'marker');
    assert.equal(latestAssistantPin(log), null);
    assert.equal(pageBefore(log, window.firstIndex).rows.length > 0, true);
    for (const i of bad) assert.doesNotThrow(() => expandRow(opened.transcript, i));
    assert.equal(log.index.hasAttachments, false);
  });
}

for (const current of [false, true]) {
  test(`a long retained chat read from its previous rows copy${current ? ', which its head committed over a newer current one,' : ''} is read by segment`, async () => {
    const rows = Array.from({ length: 1000 }, (_, i) => userRow(i));
    const newer = JSON.stringify({ ...userRow(999), text: 'not committed' });
    const g = buildGeneration({ roots: [{ id: 'r1' }], sessions: [{ root: 'r1', rows, ...(current ? { rawLines: { 999: newer } } : {}) }], extraRowsFile: true, ...(current ? {} : { dropRows: true }) });
    const history = (await load(g))!;
    const opened = history.store.get(g.ids[0]!)!;
    assert.equal(opened.transcript.length, 1000, 'the line naming the head is not a row');
    const file = boundLog(opened.transcript) as SegmentedLog | undefined;
    assert.ok(file !== undefined, 'the chat is read by segment, not held whole');
    assert.ok(file.heldSegments().length <= 2, `held ${file.heldSegments().length} segments of ${file.segmentCount}`);
    assert.equal((opened.transcript[0] as { text: string }).text, 'row 0');
    assert.equal((opened.transcript[999] as { text: string }).text, 'row 999', 'the rows the head committed');
  });
}

for (const long of [false, true]) {
  test(`an opened retained chat${long ? ', read by segment,' : ''} cannot be changed in its rows, and a change to its fields is not seen by the next open`, async () => {
    const rows = Array.from({ length: long ? 400 : 3 }, (_, i) => userRow(i));
    const g = buildGeneration({ roots: [{ id: 'r1' }], sessions: [{ root: 'r1', rows, qaState: true }] });
    const history = (await load(g))!;
    const id = g.ids[0]!;
    const opened = history.store.get(id)!;
    const t = opened.transcript;
    const last = t.length - 1;
    const before = JSON.stringify([...t]);
    const title = opened.title;
    const row = userRow(999);
    const changes: Record<string, () => unknown> = {
      push: () => t.push(row), pop: () => t.pop(), splice: () => t.splice(0, 1), shift: () => t.shift(), unshift: () => t.unshift(row),
      reverse: () => t.reverse(), sort: () => t.sort(), fill: () => t.fill(row), copyWithin: () => t.copyWithin(0, 1),
      appendRow: () => appendRow(t, row), assign: () => { t[0] = row; }, length: () => { t.length = 0; },
      delete: () => { delete (t as unknown as Record<string, unknown>)['0']; }, define: () => Object.defineProperty(t, '0', { value: row }),
    };
    for (const [name, change] of Object.entries(changes)) assert.throws(change, WriteRefusedError, name);
    const edit = (r: unknown) => () => { (r as { text: string }).text = 'changed'; };
    assert.throws(edit(t[last]), TypeError, 'a row read by index');
    assert.throws(edit(t.slice(last)[0]), TypeError, 'a row from a slice');
    assert.throws(edit(Object.getOwnPropertyDescriptor(t, '0')!.value), TypeError, 'a row read from its descriptor');
    const log = logOver(t) as SegmentedLog;
    assert.throws(edit(log.row(last)), TypeError, 'a row from the log');
    assert.throws(edit(log.slice(last, last + 1)[0]), TypeError, 'a row from the log slice');
    if (long) {
      assert.throws(() => log.append(row), WriteRefusedError);
      assert.throws(() => log.truncate(0), WriteRefusedError);
    }
    const state = (chat: unknown) => (chat as { qaState: { records: unknown[] } }).qaState;
    state(opened).records.push('changed');
    opened.title = 'changed';
    opened.transcript = [];
    const again = history.store.get(id)!;
    assert.equal(again.title, title);
    assert.deepEqual(state(again).records, [], 'a nested field');
    assert.equal(JSON.stringify([...again.transcript]), before);
  });
}

test('a row with a field the display cannot convert becomes a marker, and every row that passes is drawn in full', () => {
  const at = '2026-01-01T00:00:00.000Z';
  // Parsed JSON can hold an object that nothing can turn into text or a number.
  const bad = (): unknown => JSON.parse('{"toString":"x","valueOf":"y"}');
  const attachment = { id: 'a1', name: 'n', kind: 'file', size: 1, path: '/p' };
  const decided = { role: 'permission-outcome', toolName: 'n', decision: 'approved', at };
  const change = { role: 'diff', sid: 's', path: 'a.ts', oldStart: 1, oldLines: 1, newStart: 1, newLines: 1, added: 1, removed: 0, lines: ['+x'], omitted: 0, at };
  const rows: Record<string, unknown>[] = [
    { role: 'user', text: 't', at, attachments: [attachment] }, { role: 'assistant', text: 't', at }, { role: 'marker', text: 't', at, cssClass: 'c' },
    { role: 'tool-result', output: 'o', command: 'c', at }, decided, { ...decided, decision: 'rejected' },
    { role: 'selection-outcome', chosen: ['a'], at }, change, { ...change, sid: undefined, replaces: 's' },
    { ...change, binary: true, fileState: 'new' }, { ...change, fileState: 'deleted' }, { ...change, withdrawn: true },
    { role: 'assistant', text: 't', at, turnId: 'n', info: true },
  ];
  const fields = ['at', 'text', 'cssClass', 'output', 'command', 'decision', 'toolName', 'turnId', 'sid', 'replaces', 'path', 'oldStart', 'oldLines', 'newStart', 'newLines', 'added', 'removed', 'omitted', 'binary', 'withdrawn', 'fileState', 'info', 'lines', 'chosen', 'attachments'];
  const variants = [...rows];
  for (const row of rows) for (const key of fields) variants.push({ ...row, [key]: bad() }, { ...row, [key]: [bad()] });
  for (const key of Object.keys(attachment)) variants.push({ ...rows[0]!, attachments: [{ ...attachment, [key]: bad() }] });

  // The script draws a plain line when a row's renderer throws; the hook records that it did.
  const caught: unknown[] = [];
  const source = renderRegistryWebviewSource();
  const hooked = source.replace('catch(e){try{return REG.fallback', 'catch(e){__caught(e);try{return REG.fallback');
  assert.notEqual(hooked, source, 'the hook is in place');
  const draw = (row: TranscriptEntry): void => {
    const made: ReturnType<typeof bodyStub>[] = [];
    const element = (tag: string) => { const node = bodyStub(tag); made.push(node); return node; };
    const document = { createElement: element, createTextNode: (t: string) => textNode(String(t)), addEventListener: () => {} };
    // The panel's own line writer: the text and the class of a plain line are the row's values.
    const line = (s: unknown, cls: unknown) => { const d = element('div'); if (cls) d.className = String(cls); d.textContent = String(s ?? ''); return d; };
    const registry = (runInNewContext(`(${hooked})`, { document, __caught: (e: unknown) => caught.push(e) }) as (d: unknown, line: unknown) => {
      toViewModel(entry: unknown): unknown; appendKeyed(vm: unknown, key: string): unknown; redrawDiff(row: unknown): boolean;
    })(document, line);
    if (row.role === 'diff' && row.replaces !== undefined) { registry.appendKeyed(registry.toViewModel(change), 'r0'); registry.redrawDiff(row); }
    else registry.appendKeyed(registry.toViewModel(row), 'r0');
    // The real DOM turns everything assigned to a node into text; the fake keeps the value, so it is turned here.
    for (const node of made) for (const write of node.writes) void String(write.value);
  };
  for (const row of rows) assert.equal(retainedRow(row as unknown as TranscriptEntry), row, `a well-formed ${String(row['role'])} row is shown as it is`);
  let markers = 0;
  for (const variant of variants) {
    const shown = retainedRow(variant as unknown as TranscriptEntry);
    if (shown !== (variant as unknown)) markers++;
    const seen = caught.length;
    draw(shown);
    assert.equal(caught.length, seen, `drawn in full: ${String(variant['role'])} with ${Object.keys(variant).filter((k) => typeof variant[k] === 'object').join(', ')}`);
  }
  assert.ok(markers > 0);
  const deep = JSON.parse(`{"role":"assistant","text":"t","at":"${at}","deep":${'['.repeat(100_000)}${']'.repeat(100_000)}}`) as unknown;
  for (const broken of [{ ...decided, decision: 'maybe' }, { ...decided, decision: undefined }, { ...rows[2]!, cssClass: bad() }, { ...change, fileState: 'gone' },
    { ...rows[0]!, attachments: [{ ...attachment, kind: 'video' }] }]) {
    assert.equal((retainedRow(broken as unknown as TranscriptEntry) as { text?: string }).text, RETAINED_ROW_PLACEHOLDER, JSON.stringify(broken));
  }
  assert.equal((retainedRow(deep as TranscriptEntry) as { text?: string }).text, RETAINED_ROW_PLACEHOLDER, 'a row nested far deeper than any the app writes');
  for (const broken of [{ ...change, lines: [bad()] }, { ...change, added: bad() }, { ...change, replaces: bad() }, { ...rows[3]!, command: bad() }, { ...rows[0]!, attachments: [{ ...attachment, name: bad() }] }]) {
    assert.equal((retainedRow(broken as unknown as TranscriptEntry) as { text?: string }).text, RETAINED_ROW_PLACEHOLDER, JSON.stringify(broken));
  }
});
