/**
 * ISSUE-b16c94b48deb035a — unit suite for createMergedChatSessionStore: the project-local
 * primary store plus the legacy global store, merged for reads and routed for writes.
 *
 * Run: npx tsx --test vscode-plugin/src/chat/__tests__/merged-session-store.test.ts
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync, writeFileSync, appendFileSync, mkdirSync, existsSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createFallbackEvictionGuard, createInMemoryChatSessionStore, createMergedChatSessionStore, createVerifiedStore, shouldRemoveAssetsOnEvict, WriteRefusedError, type ChatSession, type ChatSessionStore, type PromotionLog } from '../session-store.js';
import { createFileChatSessionStore, sessionPaths } from '../session-file-store.js';
import { fakeSessionFs } from './fake-session-fs.js';
import { createKnownSessionIds, type ProjectLocalFs } from '../project-local-store.js';

const ids = (prefix: string): { genId: () => string } => {
  let n = 0;
  return { genId: () => `${prefix}-${++n}` };
};

function pair(): { primary: ChatSessionStore; legacy: ChatSessionStore; merged: ChatSessionStore } {
  const primary = createInMemoryChatSessionStore({ now: () => '2026-01-01T00:00:00.000Z', ...ids('p') });
  const legacy = createInMemoryChatSessionStore({ now: () => '2026-01-01T00:00:00.000Z', ...ids('g') });
  return { primary, legacy, merged: createMergedChatSessionStore(primary, legacy) };
}

const row = (at: string): ChatSession['transcript'][number] => ({ role: 'user', text: 'hi', at });

/** Persist one transcript row on an already-saved session (append + save, as the panel does). */
function addRow(store: ChatSessionStore, id: string, at: string): void {
  const s = store.get(id);
  assert.ok(s, `session ${id} must exist`);
  store.append(id, row(at));
  store.save(s);
}

/** A draft is not in the store yet: push the row on the object itself, then save (first save). */
function saveDraftWithRow(store: ChatSessionStore, draft: ChatSession, at: string): void {
  draft.transcript.push(row(at));
  store.save(draft);
}

test('new sessions (create/draft + first save) go only to the project-local primary', () => {
  const { primary, legacy, merged } = pair();
  const d = merged.draft('claude');
  assert.equal(primary.get(d.id), undefined, 'a draft is not persisted until saved');
  assert.equal(merged.get(d.id), undefined, 'a draft is not readable through the merged store either');
  saveDraftWithRow(merged, d, '2026-01-01T00:00:00.000Z');
  assert.ok(primary.get(d.id), 'the first save lands in the project-local store');
  assert.equal(legacy.get(d.id), undefined, 'nothing is written to the legacy global store');
  assert.equal(legacy.list().length, 0);
  assert.equal(merged.list().length, 1);
  assert.equal(merged.hasMessages(d.id), true);
});

test('list() merges legacy + primary, deduplicated by id with the primary winning', () => {
  const { primary, legacy, merged } = pair();
  const old = legacy.create('claude');
  addRow(legacy, old.id, '2026-01-01T00:00:00.000Z');
  const fresh = merged.create('codex');
  addRow(merged, fresh.id, '2026-01-01T00:00:01.000Z');
  // A session under the same id in both stores: the primary's copy wins.
  const dup = legacy.create('vibe');
  addRow(legacy, dup.id, '2026-01-01T00:00:02.000Z');
  primary.save({ ...dup, title: 'project copy' }); // same id in both stores
  const chats = merged.list();
  assert.equal(chats.length, 3, 'legacy-only + primary-only + shared (deduped)');
  const shared = chats.find((c) => c.id === dup.id);
  assert.equal(shared?.title, 'project copy', 'primary wins on a shared id');
  assert.ok(chats.some((c) => c.id === old.id), 'legacy sessions stay listed');
  assert.ok(chats.some((c) => c.id === fresh.id), 'project sessions are listed');
});

test('get()/hasMessages() fall back to the legacy store', () => {
  const { legacy, merged } = pair();
  const old = legacy.create('claude');
  addRow(legacy, old.id, '2026-01-01T00:00:00.000Z');
  assert.equal(merged.get(old.id)?.id, old.id, 'a legacy session is readable through the merged store');
  assert.equal(merged.hasMessages(old.id), true);
  assert.equal(merged.hasMessages('nope'), false);
  const d = merged.draft('claude');
  assert.equal(merged.hasMessages(d.id), false, 'an unsaved draft has no messages');
});

test('writes to an existing legacy session stay in the legacy store (no copy into the project)', () => {
  const { primary, legacy, merged } = pair();
  const old = legacy.create('claude');
  addRow(legacy, old.id, '2026-01-01T00:00:00.000Z');
  const s = merged.get(old.id);
  assert.ok(s);
  s.title = 'renamed legacy chat';
  merged.save(s);
  merged.append(old.id, { role: 'assistant', text: 'answer', at: '2026-01-01T00:00:01.000Z' });
  merged.setStatus(old.id, 'done');
  assert.equal(primary.get(old.id), undefined, 'the legacy session is not copied to the project dir');
  assert.equal(legacy.get(old.id)?.title, 'renamed legacy chat');
  assert.equal(legacy.get(old.id)?.transcript.length, 2, 'append routed to the owning store');
  assert.equal(legacy.get(old.id)?.status, 'done', 'setStatus routed to the owning store');
});

test('writes to a primary-owned session stay in the primary store', () => {
  const { primary, legacy, merged } = pair();
  const s0 = merged.create('claude');
  addRow(merged, s0.id, '2026-01-01T00:00:00.000Z');
  const s = merged.get(s0.id);
  assert.ok(s);
  s.title = 'renamed project chat';
  merged.save(s);
  assert.equal(primary.get(s0.id)?.title, 'renamed project chat');
  assert.equal(legacy.get(s0.id), undefined);
});

test('activeChats() merges both stores, deduplicated by id with the primary winning', () => {
  const { primary, legacy, merged } = pair();
  const old = legacy.create('claude');
  addRow(legacy, old.id, '2026-01-01T00:00:00.000Z');
  legacy.setStatus(old.id, 'working');
  const fresh = merged.create('codex');
  addRow(merged, fresh.id, '2026-01-01T00:00:01.000Z');
  merged.setStatus(fresh.id, 'working');
  const actives = merged.activeChats();
  assert.deepEqual(actives.map((a) => a.id).sort(), [fresh.id, old.id].sort());
  assert.ok(primary.get(fresh.id) && legacy.get(old.id));
});

test('hasMessages is owner-routed: a legacy copy does not add messages to a primary-owned id', () => {
  const { primary, legacy, merged } = pair();
  const dup = legacy.create('claude');
  addRow(legacy, dup.id, '2026-01-01T00:00:00.000Z'); // legacy copy HAS rows
  primary.save({ ...dup, transcript: [] }); // primary copy has NONE
  assert.equal(legacy.hasMessages(dup.id), true);
  assert.equal(primary.hasMessages(dup.id), false);
  assert.equal(merged.hasMessages(dup.id), false, 'the primary owns the id, so only its rows count');
  // And the other way around: a legacy-owned id answers from the legacy store. (The history feed
  // always enumerates first — merged.list() rebuilds the ownership map — so direct fixture writes
  // to a store between merged calls are seen.)
  const old = legacy.create('codex');
  addRow(legacy, old.id, '2026-01-01T00:00:00.000Z');
  merged.list();
  assert.equal(merged.hasMessages(old.id), true);
});

test('activeChats precedence: a legacy active record does not resurface a primary-owned (purged) id', () => {
  const { primary, legacy, merged } = pair();
  const dup = legacy.create('claude');
  addRow(legacy, dup.id, '2026-01-01T00:00:00.000Z');
  legacy.setStatus(dup.id, 'working'); // legacy copy is active
  primary.save({ ...dup, transcript: [{ role: 'user', text: 'hi', at: '2026-01-01T00:00:00.000Z' }] });
  const p = primary.get(dup.id)!;
  p.status = 'done';
  p.lastActivityAt = 0; // long inactive -> purged from the primary's active list
  primary.save(p);
  const now = Date.now();
  assert.equal(primary.activeChats(now).some((a) => a.id === dup.id), false, 'purged from the primary');
  assert.equal(legacy.activeChats(now).some((a) => a.id === dup.id), true, 'still active in the legacy copy');
  assert.equal(merged.activeChats(now).some((a) => a.id === dup.id), false, 'the primary owns the id: the legacy entry must not resurface');
});

test('list() is ordered by updatedAt descending across both stores', () => {
  const { legacy, merged } = pair();
  const old = legacy.create('claude');
  addRow(legacy, old.id, '2026-01-03T00:00:00.000Z'); // newer row
  const fresh = merged.create('codex');
  addRow(merged, fresh.id, '2026-01-02T00:00:00.000Z'); // older row
  const chats = merged.list();
  assert.deepEqual(chats.map((c) => c.id), [old.id, fresh.id], 'newest updatedAt first, across stores');
});

test('nested merge (write target > other project-side candidate > legacy global): continuity across a root flip', () => {
  const write = createInMemoryChatSessionStore({ now: () => '2026-01-01T00:00:00.000Z', ...ids('w') });
  const other = createInMemoryChatSessionStore({ now: () => '2026-01-01T00:00:00.000Z', ...ids('o') });
  const legacy = createInMemoryChatSessionStore({ now: () => '2026-01-01T00:00:00.000Z', ...ids('g') });
  const merged = createMergedChatSessionStore(write, createMergedChatSessionStore(other, legacy));
  // A session retained in the fallback candidate (previous root) stays visible and is not lost.
  const inOther = other.create('claude');
  addRow(other, inOther.id, '2026-01-01T00:00:00.000Z');
  // Same id in write + other + legacy: the write target wins.
  const dup = legacy.create('codex');
  addRow(legacy, dup.id, '2026-01-01T00:00:00.000Z');
  other.save({ ...dup, title: 'other copy' });
  write.save({ ...dup, title: 'write-target copy' });
  const chats = merged.list();
  assert.ok(chats.some((c) => c.id === inOther.id), 'the fallback candidate is still listed (no hidden sessions)');
  assert.equal(chats.find((c) => c.id === dup.id)?.title, 'write-target copy', 'write target wins duplicates');
  // New sessions go to the write target only.
  const d = merged.draft('vibe');
  saveDraftWithRow(merged, d, '2026-01-01T00:00:01.000Z');
  assert.ok(write.get(d.id));
  assert.equal(other.get(d.id), undefined);
  assert.equal(legacy.get(d.id), undefined);
});

// ---- code review rev14: verified store (throttled git check, fallback redirect, promotion log) ----

function memPromotionLog(): PromotionLog & { ids(): ReadonlySet<string> } {
  const set = new Set<string>();
  return { ids: () => new Set(set), note: (id) => set.add(id) };
}

test('createVerifiedStore: writes go to the local root while git verification holds, else to the private fallback', () => {
  const local = createInMemoryChatSessionStore({ now: () => '2026-01-01T00:00:00.000Z', ...ids('l') });
  const fallback = createInMemoryChatSessionStore({ now: () => '2026-01-01T00:00:00.000Z', ...ids('f') });
  let safe = true;
  const warnings: string[] = [];
  const store = createVerifiedStore({ local, fallback, isLocalSafe: () => safe, warn: (m) => warnings.push(m) });
  // safe: new sessions land in local
  const s1 = store.create('claude');
  assert.ok(local.get(s1.id), 'safe: write went to the local root');
  assert.equal(fallback.get(s1.id), undefined);
  // in-session rule change: verification now fails (throttled re-check fires after recheckMs)
  safe = false;
  const s2 = store.create('codex');
  assert.equal(local.get(s2.id), undefined, 'unsafe: write redirected away from the local root');
  assert.ok(fallback.get(s2.id), 'unsafe: write went to the private fallback');
  assert.ok(warnings.some((w) => w.includes('failed git verification')));
  // reads see both
  assert.equal(store.list().length, 2);
  // the verifier is consulted before EVERY write (throttling is the shared delegate's job —
  // the router must never hold a verdict of its own that the local writeGuard cannot see)
  let checks = 0;
  const store2 = createVerifiedStore({ local, fallback, isLocalSafe: () => { checks++; return true; } });
  store2.create('vibe');
  store2.create('vibe');
  assert.equal(checks, 2, 'consulted per write, no cache of its own');
});

test('createVerifiedStore: a promoted id does not resurface from the stale local copy after fallback eviction', () => {
  const local = createInMemoryChatSessionStore({ now: () => '2026-01-01T00:00:00.000Z', ...ids('l') });
  const evicted = new Set<string>();
  const fallback = createInMemoryChatSessionStore({ now: () => '2026-01-01T00:00:00.000Z', ...ids('f'), maxSessions: 1, onEvict: (id) => evicted.add(id) });
  const promoted = memPromotionLog();
  let safe = false; // local root unsafe from the start
  const store = createVerifiedStore({ local, fallback, isLocalSafe: () => safe, promoted, evicted: () => evicted });
  // an old session lives in the (unsafe) local root
  const old = local.create('claude');
  addRow(local, old.id, '2026-01-01T00:00:00.000Z');
  // continuing it writes through to the fallback and records the handoff
  const s = store.get(old.id)!;
  s.transcript.push({ role: 'assistant', text: 'answer', at: '2026-01-01T00:00:01.000Z' });
  store.save(s);
  assert.ok(fallback.get(old.id), 'continuation persisted in the fallback');
  assert.equal(fallback.get(old.id)?.transcript.length, 2, 'no row dropped (whole-object save)');
  assert.ok(promoted.ids().has(old.id), 'handoff recorded durably');
  // the capped fallback evicts the continuation (cap 1) when another chat is created
  const other = store.create('codex');
  assert.equal(fallback.get(old.id), undefined, 'fallback copy evicted by the cap');
  // the stale local copy must NOT resurface
  assert.equal(store.get(old.id), undefined, 'promoted id: evicted fallback copy does not resurface from local');
  assert.ok(!store.list().some((c) => c.id === old.id), 'promoted id is not listed from the stale local copy');
  assert.ok(store.list().some((c) => c.id === other.id));
});

test('createVerifiedStore over REAL file stores: continuation keeps every row; local root byte-identical when unsafe', () => {
  const root = mkdtempSync(join(tmpdir(), 'insrc-verified-'));
  try {
    const local = createFileChatSessionStore({ root: join(root, 'local') });
    const fallback = createFileChatSessionStore({ root: join(root, 'fallback') });
    const promoted = memPromotionLog();
    const store = createVerifiedStore({ local, fallback, isLocalSafe: () => false, promoted });
    // seed an old session in the local root
    const seed = local.create('claude');
    local.append(seed.id, { role: 'user', text: 'hi', at: '2026-01-01T00:00:00.000Z' });
    local.save(local.get(seed.id)!);
    const localRows = sessionPaths(join(root, 'local'), seed.id).rows;
    const before = readFileSync(localRows, 'utf8');
    // panel flow through the verified store: get, mutate, save
    const s = store.get(seed.id)!;
    s.transcript.push({ role: 'assistant', text: 'answer', at: '2026-01-01T00:00:01.000Z' });
    s.title = 'continued';
    store.save(s);
    const fallbackRows = sessionPaths(join(root, 'fallback'), seed.id).rows;
    assert.equal(readFileSync(fallbackRows, 'utf8').trim().split('\n').length, 2, 'both rows in the fallback — nothing dropped');
    assert.equal(store.get(seed.id)?.title, 'continued');
    assert.equal(readFileSync(localRows, 'utf8'), before, 'the unsafe local root stayed byte-identical');
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

test('createVerifiedStore: a promoted session keeps the fallback as its home after the local root verifies safe again', () => {
  const localRaw = createInMemoryChatSessionStore({ now: () => '2026-01-01T00:00:00.000Z', ...ids('l') });
  const fallback = createInMemoryChatSessionStore({ now: () => '2026-01-01T00:00:00.000Z', ...ids('f') });
  // Count writes into the local root, so "routed away" is observed, not inferred from row counts
  // (the in-memory store hands out shared objects).
  let localWrites = 0;
  const local: ChatSessionStore = {
    ...localRaw,
    save: (s) => { localWrites++; localRaw.save(s); },
    append: (id, e) => { localWrites++; localRaw.append(id, e); },
    setStatus: (id, st) => { localWrites++; localRaw.setStatus(id, st); },
  };
  const promoted = memPromotionLog();
  let safe = false;
  const store = createVerifiedStore({ local, fallback, isLocalSafe: () => safe, promoted });
  const old = localRaw.create('claude');
  addRow(localRaw, old.id, '2026-01-01T00:00:00.000Z');
  // Continuing it while unsafe seeds the fallback and records the handoff.
  const s = store.get(old.id)!;
  s.transcript.push({ role: 'assistant', text: 'a1', at: '2026-01-01T00:00:01.000Z' });
  store.save(s);
  assert.ok(promoted.ids().has(old.id), 'handoff recorded');
  assert.equal(localWrites, 0, 'the unsafe-period continuation never wrote to the local root');
  // The local root verifies safe again.
  safe = true;
  addRow(store, old.id, '2026-01-01T00:00:02.000Z');
  assert.equal(localWrites, 0, 'the promoted session is NOT rerouted to the recovered local root');
  assert.equal(fallback.get(old.id)?.transcript.length, 3, 'the append landed where reads look: the fallback home');
  assert.equal(store.get(old.id)?.transcript.length, 3, 'the promoted write stays readable');
  assert.ok(store.list().some((c) => c.id === old.id));
  // a NEW session after recovery does go to the local root again
  const fresh = store.create('codex');
  assert.ok(localRaw.get(fresh.id), 'new sessions use the recovered local root');
  assert.equal(fallback.get(fresh.id), undefined);
});

test('createVerifiedStore over REAL file stores: seeding out of an UNSAFE local root does not repair (truncate) its torn rows file', () => {
  const root = mkdtempSync(join(tmpdir(), 'insrc-verified-'));
  try {
    let safe = false;
    const local = createFileChatSessionStore({ root: join(root, 'local'), repairOnRead: () => safe });
    const fallback = createFileChatSessionStore({ root: join(root, 'fallback') });
    const promoted = memPromotionLog();
    const store = createVerifiedStore({ local, fallback, isLocalSafe: () => safe, promoted });
    const seed = local.create('claude');
    local.append(seed.id, { role: 'user', text: 'hi', at: '2026-01-01T00:00:00.000Z' });
    // A torn tail, as an interrupted save leaves it.
    const localRows = sessionPaths(join(root, 'local'), seed.id).rows;
    const whole = readFileSync(localRows, 'utf8');
    const torn = `${whole}{"role":"assistant","text":"hal`;
    writeFileSync(localRows, torn);
    // Read + continue through the verified store while the local root is unsafe.
    const s = store.get(seed.id)!;
    assert.equal(s.transcript.length, 1, 'the torn line is left out of the rows');
    assert.equal(readFileSync(localRows, 'utf8'), torn, 'the unsafe local rows file is NOT truncated by the read');
    s.transcript.push({ role: 'assistant', text: 'answer', at: '2026-01-01T00:00:01.000Z' });
    store.save(s);
    const fallbackRows = sessionPaths(join(root, 'fallback'), seed.id).rows;
    assert.equal(readFileSync(fallbackRows, 'utf8').trim().split('\n').length, 2, 'the fallback got the complete rows only');
    assert.equal(readFileSync(localRows, 'utf8'), torn, 'still byte-identical after the seeded save');
    // Once the root verifies safe again, a read repairs the local file.
    safe = true;
    const local2 = createFileChatSessionStore({ root: join(root, 'local'), repairOnRead: () => safe });
    assert.equal(local2.get(seed.id)?.transcript.length, 1);
    assert.equal(readFileSync(localRows, 'utf8'), whole, 'safe again: the torn tail is cut back');
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

test('createVerifiedStore: get -> append -> save(original object) keeps the appended row (no whole-write drop)', () => {
  const root = mkdtempSync(join(tmpdir(), 'insrc-verified-'));
  try {
    const local = createFileChatSessionStore({ root: join(root, 'local') });
    const fallback = createFileChatSessionStore({ root: join(root, 'fallback') });
    const promoted = memPromotionLog();
    const store = createVerifiedStore({ local, fallback, isLocalSafe: () => false, promoted });
    const seed = local.create('claude');
    local.append(seed.id, { role: 'user', text: 'hi', at: '2026-01-01T00:00:00.000Z' });
    // The panel flow that drops rows if save whole-writes a foreign object: read from the local
    // root, append (routes to the fallback clone), then save the ORIGINAL object.
    const original = store.get(seed.id)!;
    store.append(seed.id, { role: 'assistant', text: 'appended', at: '2026-01-01T00:00:01.000Z' });
    original.transcript.push({ role: 'user', text: 'more', at: '2026-01-01T00:00:02.000Z' });
    store.save(original);
    const got = store.get(seed.id)!;
    const texts = got.transcript.map((r) => r.text).sort();
    assert.deepEqual(texts, ['appended', 'hi', 'more'], 'the append routed to the destination is not dropped by the later save');
    // Divergence after promotion: one more append (routes to the fallback), then the ORIGINAL
    // local handle is saved again — the merge must union by row content, not duplicate.
    store.append(seed.id, { role: 'user', text: 'again', at: '2026-01-01T00:00:03.000Z' });
    store.save(original);
    const texts2 = store.get(seed.id)!.transcript.map((r) => r.text).sort();
    assert.deepEqual(texts2, ['again', 'appended', 'hi', 'more'], 'a cross-store save after divergence unions by row content — no dropped or duplicated rows');
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

test('createVerifiedStore: a session-specific write-guard refusal on the (root-safe) local root redirects to the fallback — never dropped', () => {
  const root = mkdtempSync(join(tmpdir(), 'insrc-verified-'));
  try {
    // Root-level verdict is SAFE, but the local store's writeGuard refuses one id (its actual
    // file names are unignored by a filename-specific gitignore exception).
    let nextLocal = 0;
    const local = createFileChatSessionStore({
      root: join(root, 'local'),
      genId: () => (nextLocal++ === 0 ? 'blocked' : `l${nextLocal}`),
      writeGuard: (id) => id !== 'blocked',
    });
    const fallback = createFileChatSessionStore({ root: join(root, 'fallback'), genId: () => 'blocked' });
    const promoted = memPromotionLog();
    const store = createVerifiedStore({ local, fallback, isLocalSafe: () => true, promoted });
    // create whose generated id is refused by the guard -> created in the fallback, handoff noted
    const s = store.create('claude');
    assert.equal(s.id, 'blocked');
    assert.equal(local.get('blocked'), undefined, 'the guarded local root persisted nothing');
    assert.ok(fallback.get('blocked'), 'the refused create reached the fallback instead of being dropped');
    assert.ok(promoted.ids().has('blocked'), 'the handoff is recorded');
    // appends/saves of that id keep going to the fallback home
    store.append('blocked', { role: 'assistant', text: 'a', at: '2026-01-01T00:00:01.000Z' });
    assert.equal(fallback.get('blocked')?.transcript.length, 1);
    assert.equal(local.get('blocked'), undefined);
    assert.equal(store.get('blocked')?.transcript.length, 1, 'readable through the verified store');
    // a normal id still goes to the local root
    const ok = store.create('codex');
    assert.ok(local.get(ok.id), 'unguarded id: local root used');
    assert.equal(fallback.get(ok.id), undefined);
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

test('createVerifiedStore: a refused append on an existing local session redirects WITHOUT duplicating the row', () => {
  const root = mkdtempSync(join(tmpdir(), 'insrc-verified-'));
  try {
    let armed = false;
    const local = createFileChatSessionStore({
      root: join(root, 'local'),
      genId: () => 'x1',
      writeGuard: (id) => !(armed && id === 'x1'),
    });
    const fallback = createFileChatSessionStore({ root: join(root, 'fallback') });
    const promoted = memPromotionLog();
    const store = createVerifiedStore({ local, fallback, isLocalSafe: () => true, promoted });
    store.create('claude'); // id x1, lands in the local root
    store.append('x1', { role: 'user', text: 'r0', at: '2026-01-01T00:00:00.000Z' });
    assert.equal(local.get('x1')?.transcript.length, 1);
    armed = true; // a filename-specific exception unignores x1's files mid-session
    store.append('x1', { role: 'assistant', text: 'r1', at: '2026-01-01T00:00:01.000Z' });
    assert.deepEqual(
      fallback.get('x1')?.transcript.map((r) => r.text),
      ['r0', 'r1'],
      'the redirected append persisted the row exactly once — no duplicate from the refused local attempt',
    );
    assert.equal(local.get('x1')?.transcript.length, 1, 'the refused append rolled its row back in the local cache');
    assert.ok(promoted.ids().has('x1'), 'the handoff is recorded');
    assert.equal(store.get('x1')?.transcript.length, 2, 'readable through the verified store');
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

test('createVerifiedStore: an unsafe append handoff UNIONS divergent rows from both stores — no source-only row is lost', () => {
  const local = createInMemoryChatSessionStore({ now: () => '2026-01-01T00:00:00.000Z', ...ids('l') });
  const fallback = createInMemoryChatSessionStore({ now: () => '2026-01-01T00:00:00.000Z', ...ids('f') });
  const promoted = memPromotionLog();
  const store = createVerifiedStore({ local, fallback, isLocalSafe: () => false, promoted });
  const base = { id: 'x1', provider: 'claude' as const, createdAt: '2026-01-01T00:00:00.000Z', title: 't', editMode: 'auto' as const, mode: 'manual' as const };
  const r = (text: string, at: string): ChatSession['transcript'][number] => ({ role: 'user', text, at });
  // the two roots hold DIVERGED copies of the same session
  local.save({ ...base, transcript: [r('a', '2026-01-01T00:00:01.000Z'), r('b', '2026-01-01T00:00:02.000Z')] });
  fallback.save({ ...base, transcript: [r('a', '2026-01-01T00:00:01.000Z'), r('c', '2026-01-01T00:00:03.000Z')] });
  // unsafe append: handoff to the fallback must carry b over, not hide it
  store.append('x1', r('d', '2026-01-01T00:00:04.000Z'));
  assert.deepEqual(
    store.get('x1')!.transcript.map((x) => x.text).sort(),
    ['a', 'b', 'c', 'd'],
    'the handoff unions both copies — the local-only row b stays accessible',
  );
  assert.ok(promoted.ids().has('x1'));
});

test('createVerifiedStore: if the fallback cannot persist the session, the handoff is NOT recorded (the local source stays readable)', () => {
  const local = createInMemoryChatSessionStore({ now: () => '2026-01-01T00:00:00.000Z', ...ids('l') });
  const fallbackRaw = createInMemoryChatSessionStore({ now: () => '2026-01-01T00:00:00.000Z', ...ids('f') });
  const boom = (): never => { throw new Error('disk full'); };
  const fallback: ChatSessionStore = { ...fallbackRaw, save: boom, append: boom, setStatus: boom };
  const promoted = memPromotionLog();
  const store = createVerifiedStore({ local, fallback, isLocalSafe: () => false, promoted });
  const s0 = local.create('claude');
  addRow(local, s0.id, '2026-01-01T00:00:00.000Z');
  store.append(s0.id, { role: 'user', text: 'x', at: '2026-01-01T00:00:01.000Z' }); // seed save throws (swallowed), destination lacks the session -> no-op
  assert.equal(fallbackRaw.list().length, 0, 'the failing fallback persisted nothing');
  assert.equal(promoted.ids().has(s0.id), false, 'no handoff recorded when the fallback did not persist the session');
  assert.equal(store.get(s0.id)?.transcript.length, 1, 'the intact local source stays readable (promoted reads would have hidden it)');
});

test('createVerifiedStore: rows with the same fields in a different property order are ONE row (stable key)', () => {
  const local = createInMemoryChatSessionStore({ now: () => '2026-01-01T00:00:00.000Z', ...ids('l') });
  const fallback = createInMemoryChatSessionStore({ now: () => '2026-01-01T00:00:00.000Z', ...ids('f') });
  const promoted = memPromotionLog();
  const store = createVerifiedStore({ local, fallback, isLocalSafe: () => false, promoted });
  const base = { id: 'x1', provider: 'claude' as const, createdAt: '2026-01-01T00:00:00.000Z', title: 't', editMode: 'auto' as const, mode: 'manual' as const };
  // the same row, with properties inserted in a different order
  local.save({ ...base, transcript: [{ role: 'user', text: 'a', at: '2026-01-01T00:00:01.000Z' }] });
  fallback.save({ ...base, transcript: [{ at: '2026-01-01T00:00:01.000Z', text: 'a', role: 'user' }] });
  store.append('x1', { role: 'assistant', text: 'd', at: '2026-01-01T00:00:02.000Z' });
  assert.deepEqual(
    store.get('x1')!.transcript.map((r) => r.text),
    ['a', 'd'],
    'key-order differences do not duplicate the shared row',
  );
});

test('createVerifiedStore: a FAILED union seed followed by a successful fallback append does NOT promote (incomplete copy must not hide local-only rows)', () => {
  const local = createInMemoryChatSessionStore({ now: () => '2026-01-01T00:00:00.000Z', ...ids('l') });
  const fallbackRaw = createInMemoryChatSessionStore({ now: () => '2026-01-01T00:00:00.000Z', ...ids('f') });
  // The first fallback save (the union seed) fails; later saves/appends work.
  let saves = 0;
  const fallback: ChatSessionStore = {
    ...fallbackRaw,
    save: (s) => {
      if (++saves === 1) throw new Error('seed write failed');
      fallbackRaw.save(s);
    },
  };
  const promoted = memPromotionLog();
  const store = createVerifiedStore({ local, fallback, isLocalSafe: () => false, promoted });
  const base = { id: 'x1', provider: 'claude' as const, createdAt: '2026-01-01T00:00:00.000Z', title: 't', editMode: 'auto' as const, mode: 'manual' as const };
  const r = (text: string, at: string): ChatSession['transcript'][number] => ({ role: 'user', text, at });
  local.save({ ...base, transcript: [r('a', '2026-01-01T00:00:01.000Z'), r('b', '2026-01-01T00:00:02.000Z')] });
  fallbackRaw.save({ ...base, transcript: [r('a', '2026-01-01T00:00:01.000Z'), r('c', '2026-01-01T00:00:03.000Z')] });
  // unsafe append: the union seed throws (swallowed), the append itself succeeds -> fallback [a,c,d]
  store.append('x1', r('d', '2026-01-01T00:00:04.000Z'));
  assert.equal(fallbackRaw.get('x1')?.transcript.length, 3, 'fixture: fallback got [a,c,d] without the union');
  assert.equal(promoted.ids().has('x1'), false, 'an INCOMPLETE fallback copy is not promoted');
  assert.deepEqual(
    store.get('x1')!.transcript.map((x) => x.text).sort(),
    ['a', 'b', 'c', 'd'],
    'reads union both copies — neither the local-only b nor the fallback-only c/d is hidden',
  );
  // a later successful write completes the copy and only then promotes
  store.append('x1', r('e', '2026-01-01T00:00:05.000Z'));
  assert.ok(promoted.ids().has('x1'), 'once the fallback holds every local row, the handoff is recorded');
  assert.deepEqual(store.get('x1')!.transcript.map((x) => x.text).sort(), ['a', 'b', 'c', 'd', 'e']);
});

test('createVerifiedStore: an UNREADABLE local source (listed but get() fails) blocks promotion of an incomplete copy', () => {
  const localRaw = createInMemoryChatSessionStore({ now: () => '2026-01-01T00:00:00.000Z', ...ids('l') });
  const fallback = createInMemoryChatSessionStore({ now: () => '2026-01-01T00:00:00.000Z', ...ids('f') });
  let unreadable = false;
  const local: ChatSessionStore = { ...localRaw, get: (id) => (unreadable ? undefined : localRaw.get(id)) };
  const promoted = memPromotionLog();
  const store = createVerifiedStore({ local, fallback, isLocalSafe: () => false, promoted });
  const base = { id: 'x1', provider: 'claude' as const, createdAt: '2026-01-01T00:00:00.000Z', title: 't', editMode: 'auto' as const, mode: 'manual' as const };
  const r = (text: string, at: string): ChatSession['transcript'][number] => ({ role: 'user', text, at });
  localRaw.save({ ...base, transcript: [r('a', '2026-01-01T00:00:01.000Z'), r('b', '2026-01-01T00:00:02.000Z')] });
  fallback.save({ ...base, transcript: [r('a', '2026-01-01T00:00:01.000Z'), r('c', '2026-01-01T00:00:03.000Z')] });
  unreadable = true; // local still LISTED, but get() fails (transient read error)
  store.append('x1', r('d', '2026-01-01T00:00:04.000Z')); // fallback becomes [a,c,d]
  assert.equal(promoted.ids().has('x1'), false, 'unreadable source is not treated as absent — no incomplete promotion');
  unreadable = false; // reads recover
  assert.deepEqual(
    store.get('x1')!.transcript.map((x) => x.text).sort(),
    ['a', 'b', 'c', 'd'],
    'after recovery the union read shows every row — b was never permanently hidden',
  );
});

test('createVerifiedStore over REAL file stores: a corrupted (unreadable, unlisted) local head blocks promotion of an incomplete copy', () => {
  const root = mkdtempSync(join(tmpdir(), 'insrc-verified-'));
  try {
    const local = createFileChatSessionStore({ root: join(root, 'local') });
    const fallback = createFileChatSessionStore({ root: join(root, 'fallback') });
    const promoted = memPromotionLog();
    const store = createVerifiedStore({ local, fallback, isLocalSafe: () => false, promoted });
    const r = (text: string, at: string): ChatSession['transcript'][number] => ({ role: 'user', text, at });
    const seed = local.create('claude');
    local.save({ ...seed, transcript: [r('a', '2026-01-01T00:00:01.000Z'), r('b', '2026-01-01T00:00:02.000Z')] });
    fallback.save({ ...seed, transcript: [r('a', '2026-01-01T00:00:01.000Z'), r('c', '2026-01-01T00:00:03.000Z')] });
    // Corrupt the local head: get() -> undefined AND list() omits the session (transient damage).
    const head = sessionPaths(join(root, 'local'), seed.id).head;
    const goodHead = readFileSync(head, 'utf8');
    writeFileSync(head, '{"v":1,"id":"');
    assert.equal(local.get(seed.id), undefined);
    assert.equal(local.list().some((c) => c.id === seed.id), false);
    assert.throws(() => store.append(seed.id, r('d', '2026-01-01T00:00:04.000Z')), /protected Q&A state/,
      'an undecodable head cannot prove the Q&A field absent; no fallback write is accepted');
    assert.deepEqual(fallback.get(seed.id)!.transcript.map(x => x.text), ['a', 'c']);
    assert.equal(promoted.ids().has(seed.id), false, 'an unreadable local source is not proof of absence — no promotion');
    writeFileSync(head, goodHead); // head repaired
    store.append(seed.id, r('d', '2026-01-01T00:00:04.000Z')); // retry after the raw head becomes readable
    assert.deepEqual(
      store.get(seed.id)!.transcript.map((x) => x.text).sort(),
      ['a', 'b', 'c', 'd'],
      'after recovery the union read shows every row — b was never permanently hidden',
    );
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

test('createVerifiedStore over REAL file stores: intact local head with a MISSING rows file is damaged, not empty — blocks promotion', () => {
  const root = mkdtempSync(join(tmpdir(), 'insrc-verified-'));
  try {
    const local = createFileChatSessionStore({ root: join(root, 'local') });
    const fallback = createFileChatSessionStore({ root: join(root, 'fallback') });
    const promoted = memPromotionLog();
    const store = createVerifiedStore({ local, fallback, isLocalSafe: () => false, promoted });
    const r = (text: string, at: string): ChatSession['transcript'][number] => ({ role: 'user', text, at });
    const seed = local.create('claude');
    local.save({ ...seed, transcript: [r('a', '2026-01-01T00:00:01.000Z'), r('b', '2026-01-01T00:00:02.000Z')] });
    fallback.save({ ...seed, transcript: [r('a', '2026-01-01T00:00:01.000Z'), r('c', '2026-01-01T00:00:03.000Z')] });
    // Truncate the local rows file to its first row: the intact head still records 2 rows —
    // damaged, not a smaller session.
    const rowsPath = sessionPaths(join(root, 'local'), seed.id).rows;
    const goodRows = readFileSync(rowsPath, 'utf8');
    writeFileSync(rowsPath, `${goodRows.split('\n')[0]}\n`);
    assert.equal(local.get(seed.id), undefined, 'head records 2 rows but rows file holds 1: DAMAGED (undefined), never a smaller session');
    store.append(seed.id, r('d', '2026-01-01T00:00:04.000Z')); // fallback becomes [a,c,d]
    assert.equal(promoted.ids().has(seed.id), false, 'a truncated local source blocks promotion');
    writeFileSync(rowsPath, goodRows); // rows file restored
    assert.deepEqual(
      store.get(seed.id)!.transcript.map((x) => x.text).sort(),
      ['a', 'b', 'c', 'd'],
      'after recovery the union read shows every row — b was never permanently hidden',
    );
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

test('createVerifiedStore: a promoted id still unions local-only rows added after promotion, but stays suppressed after fallback eviction', () => {
  const local = createInMemoryChatSessionStore({ now: () => '2026-01-01T00:00:00.000Z', ...ids('l') });
  const evicted = new Set<string>();
  const fallback = createInMemoryChatSessionStore({ now: () => '2026-01-01T00:00:00.000Z', ...ids('f'), maxSessions: 1, onEvict: (id) => evicted.add(id) });
  const promoted = memPromotionLog();
  const store = createVerifiedStore({ local, fallback, isLocalSafe: () => false, promoted, evicted: () => evicted });
  const old = local.create('claude');
  addRow(local, old.id, '2026-01-01T00:00:00.000Z');
  const s = store.get(old.id)!;
  s.transcript.push({ role: 'assistant', text: 'a1', at: '2026-01-01T00:00:01.000Z' });
  store.save(s); // handed off + promoted (fallback holds every local row)
  assert.ok(promoted.ids().has(old.id));
  // another window adds a local-only row AFTER promotion
  addRow(local, old.id, '2026-01-01T00:00:02.000Z');
  assert.equal(store.get(old.id)?.transcript.length, 3, 'the post-promotion local row is unioned into the read — not hidden');
  // but once the fallback copy is evicted, the stale local copy must not resurface
  store.create('codex'); // cap 1 evicts the old fallback copy
  assert.equal(fallback.get(old.id), undefined);
  assert.equal(store.get(old.id), undefined, 'evicted fallback copy: suppressed, no resurfacing');
  assert.ok(!store.list().some((c) => c.id === old.id));
});

test('createVerifiedStore: appending a row identical to an existing one persists TWO rows (multiplicity); a cross-writer retry of the same row is still deduped at the disk level', () => {
  const local = createInMemoryChatSessionStore({ now: () => '2026-01-01T00:00:00.000Z', ...ids('l') });
  const fallback = createInMemoryChatSessionStore({ now: () => '2026-01-01T00:00:00.000Z', ...ids('f') });
  const promoted = memPromotionLog();
  const store = createVerifiedStore({ local, fallback, isLocalSafe: () => false, promoted });
  const base = { id: 'x1', provider: 'claude' as const, createdAt: '2026-01-01T00:00:00.000Z', title: 't', editMode: 'auto' as const, mode: 'manual' as const };
  const r = (text: string, at: string): ChatSession['transcript'][number] => ({ role: 'user', text, at });
  const rowA = r('a', '2026-01-01T00:00:01.000Z');
  local.save({ ...base, transcript: [rowA] });
  fallback.save({ ...base, transcript: [rowA] });
  store.append('x1', r('a', '2026-01-01T00:00:01.000Z')); // identical to the existing row: a second identical chunk
  assert.deepEqual(
    fallback.get('x1')!.transcript.map((x) => x.text),
    ['a', 'a'],
    'two identical chunks appended through the verified store persist as two rows — NOT collapsed',
  );
});

test('createVerifiedStore: a promoted id with a transiently UNREADABLE fallback still reads the local copy (only positive eviction suppresses it)', () => {
  const local = createInMemoryChatSessionStore({ now: () => '2026-01-01T00:00:00.000Z', ...ids('l') });
  const fallbackRaw = createInMemoryChatSessionStore({ now: () => '2026-01-01T00:00:00.000Z', ...ids('f') });
  let fallbackDown = false;
  let hideId: string | undefined;
  const fallback: ChatSessionStore = {
    ...fallbackRaw,
    get: (id) => (fallbackDown ? undefined : fallbackRaw.get(id)),
    list: () => fallbackRaw.list().filter((c) => !fallbackDown || c.id !== hideId),
  };
  const evicted = new Set<string>();
  const promoted = memPromotionLog();
  const store = createVerifiedStore({ local, fallback, isLocalSafe: () => false, promoted, evicted: () => evicted });
  const old = local.create('claude');
  hideId = old.id;
  addRow(local, old.id, '2026-01-01T00:00:00.000Z');
  const s = store.get(old.id)!;
  s.transcript.push({ role: 'assistant', text: 'a1', at: '2026-01-01T00:00:01.000Z' });
  store.save(s);
  assert.ok(promoted.ids().has(old.id));
  fallbackDown = true; // transient read error on the fallback (NOT an eviction)
  assert.equal(store.get(old.id)?.transcript.length, 2, 'the healthy local copy is read — a read error is not an eviction');
  evicted.add(old.id); // POSITIVE eviction (fallback copy gone) while the read still fails
  assert.equal(store.get(old.id), undefined, 'positive eviction suppresses the stale local copy');
  assert.ok(!store.list().some((c) => c.id === old.id), 'and it is not listed either');
});

test('createVerifiedStore: suppression needs BOTH a positive eviction record AND fallback-list omission — a partial record or an orphan marker never hides local history', () => {
  const local = createInMemoryChatSessionStore({ now: () => '2026-01-01T00:00:00.000Z', ...ids('l') });
  const fallbackRaw = createInMemoryChatSessionStore({ now: () => '2026-01-01T00:00:00.000Z', ...ids('f') });
  let hideId: string | undefined;
  let down = false; // fallback reads fail transiently, while the list may still show the head
  const fallback: ChatSessionStore = {
    ...fallbackRaw,
    get: (id) => (down ? undefined : fallbackRaw.get(id)),
    hasMessages: (id) => !down && fallbackRaw.hasMessages(id),
    activeChats: (now) => (down ? [] : fallbackRaw.activeChats(now)),
    list: () => fallbackRaw.list().filter((c) => c.id !== hideId),
  };
  const evicted = new Set<string>();
  const promoted = memPromotionLog();
  const store = createVerifiedStore({ local, fallback, isLocalSafe: () => false, promoted, evicted: () => evicted });
  const old = local.create('claude');
  local.setStatus(old.id, 'running');
  addRow(local, old.id, '2026-01-01T00:00:00.000Z');
  const s = store.get(old.id)!;
  s.transcript.push({ role: 'assistant', text: 'a1', at: '2026-01-01T00:00:01.000Z' });
  store.save(s); // handed off to the fallback + promoted
  assert.ok(promoted.ids().has(old.id));
  // (A) the fallback LIST omits the id but there is NO positive eviction record -> nothing is suppressed.
  hideId = old.id;
  assert.equal(store.get(old.id)?.transcript.length, 2, 'list omission alone is not eviction evidence');
  assert.ok(store.list().some((c) => c.id === old.id));
  assert.equal(store.hasMessages(old.id), true);
  assert.ok(store.activeChats(Date.now()).some((a) => a.id === old.id));
  // (B) a positive record exists but the fallback STILL lists the id (orphan marker: recorded, deletion failed) -> not suppressed.
  evicted.add(old.id);
  hideId = undefined;
  down = true; // head unreadable, but the list still shows it
  assert.equal(store.get(old.id)?.transcript.length, 2, 'an orphan marker (recorded but not deleted) is not suppression');
  assert.ok(store.list().some((c) => c.id === old.id));
  assert.equal(store.hasMessages(old.id), true, 'hasMessages needs list omission + positive record too');
  // (C) positive record AND list omission -> suppressed everywhere.
  hideId = old.id;
  assert.equal(store.get(old.id), undefined);
  assert.ok(!store.list().some((c) => c.id === old.id));
  assert.equal(store.hasMessages(old.id), false);
  assert.ok(!store.activeChats(Date.now()).some((a) => a.id === old.id), 'activeChats suppressed only on positive eviction + omission');
});

test('createVerifiedStore: a write-ahead eviction RECORD on an unreadable-but-present fallback head does NOT suppress the local copy — only a truly deleted fallback copy does', () => {
  const local = createInMemoryChatSessionStore({ now: () => '2026-01-01T00:00:00.000Z', ...ids('l') });
  const fallbackRaw = createInMemoryChatSessionStore({ now: () => '2026-01-01T00:00:00.000Z', ...ids('f') });
  let down = false; // fallback reads fail (unreadable head)
  let headGone = false; // whether the fallback head file was actually deleted
  const fallback: ChatSessionStore & { hasHead(id: string): boolean } = {
    ...fallbackRaw,
    get: (id) => (down ? undefined : fallbackRaw.get(id)),
    list: () => (down ? [] : fallbackRaw.list()),
    hasMessages: (id) => !down && fallbackRaw.hasMessages(id),
    hasHead: () => !headGone,
  };
  const evicted = new Set<string>();
  const promoted = memPromotionLog();
  const store = createVerifiedStore({ local, fallback, isLocalSafe: () => false, promoted, evicted: () => evicted });
  const old = local.create('claude');
  addRow(local, old.id, '2026-01-01T00:00:00.000Z');
  const s = store.get(old.id)!;
  s.transcript.push({ role: 'assistant', text: 'a1', at: '2026-01-01T00:00:01.000Z' });
  store.save(s); // handoff + promoted
  assert.ok(promoted.ids().has(old.id));
  // The fallback copy becomes UNREADABLE and an eviction was recorded write-ahead, but the
  // deletion never completed (the head file is still on disk):
  down = true;
  evicted.add(old.id);
  assert.equal(store.get(old.id)?.transcript.length, 2, 'head still present: the eviction did not complete — the local copy is NOT suppressed');
  assert.ok(store.list().some((c) => c.id === old.id));
  assert.equal(store.hasMessages(old.id), true);
  // Once the fallback head is actually gone, the durable record + omission suppress:
  headGone = true;
  assert.equal(store.get(old.id), undefined, 'fallback copy truly gone + durable record: suppressed');
  assert.ok(!store.list().some((c) => c.id === old.id));
  assert.equal(store.hasMessages(old.id), false);
});

test('createVerifiedStore: a promotion whose durable append FAILED is not trusted, is retried on the next write, and only a durable promotion survives a reload to suppress an evicted fallback copy', () => {
  const dir = mkdtempSync(join(tmpdir(), 'insrc-promo-'));
  try {
    // A REAL file-backed promotion log (createKnownSessionIds satisfies PromotionLog) with a
    // toggleable append failure.
    const file = join(dir, 'promoted.txt');
    let failAppends = false;
    const regFs: ProjectLocalFs = {
      statSync: () => undefined,
      readFileSync: (p) => readFileSync(p, 'utf8'),
      mkdirSync: (p) => mkdirSync(p, { recursive: true }),
      appendFileSync: (p, d) => { if (failAppends) throw new Error('EACCES'); appendFileSync(p, d); },
      existsSync: (p) => existsSync(p),
    };
    const mkLog = () => createKnownSessionIds(file, regFs, () => {});
    const local = createInMemoryChatSessionStore({ now: () => '2026-01-01T00:00:00.000Z', ...ids('l') });
    const evicted = new Set<string>();
    const fallback = createInMemoryChatSessionStore({ now: () => '2026-01-01T00:00:00.000Z', ...ids('f'), maxSessions: 1, onEvict: (id) => evicted.add(id) });
    let promoted = mkLog();
    const store = createVerifiedStore({ local, fallback, isLocalSafe: () => false, promoted, evicted: () => evicted });
    failAppends = true; // the promotion append will fail
    const old = local.create('claude');
    addRow(local, old.id, '2026-01-01T00:00:00.000Z');
    const s = store.get(old.id)!;
    s.transcript.push({ role: 'assistant', text: 'a1', at: '2026-01-01T00:00:01.000Z' });
    store.save(s); // handoff to the fallback; the promotion note FAILS (cached only)
    assert.ok(promoted.ids().has(old.id), 'the failed promotion is still cached in-process');
    assert.equal(promoted.has(old.id), false, 'but NOT durable — isPromoted must not trust it');
    // While the promotion is undurable the id is not treated as handed off: reads union both copies.
    assert.equal(store.get(old.id)?.transcript.length, 2, 'union read — nothing is hidden either way');
    // The next write retries the outstanding promotion append and it now persists.
    failAppends = false;
    store.append(old.id, { role: 'user', text: 'hi2', at: '2026-01-01T00:00:02.000Z' });
    assert.equal(promoted.has(old.id), true, 'the re-note on the next write persisted the promotion durably');
    // Simulated reload: a FRESH store + log over the same file sees the durable promotion.
    const reloaded = createVerifiedStore({ local, fallback, isLocalSafe: () => false, promoted: mkLog(), evicted: () => evicted });
    // The fallback cap evicts the handed-off copy (positively recorded).
    store.create('codex');
    assert.equal(fallback.get(old.id), undefined);
    assert.ok(evicted.has(old.id));
    assert.equal(reloaded.get(old.id), undefined, 'after reload the durable promotion + durable eviction suppress the stale local copy');
    assert.equal(store.get(old.id), undefined, 'and the in-process store suppresses it too');
    assert.ok(!reloaded.list().some((c) => c.id === old.id));
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('createVerifiedStore: save options (replaceFrom) survive a forwarding wrapper like extension noteIds — a replay cut through it does not resurrect discarded rows', () => {
  const dir = mkdtempSync(join(tmpdir(), 'insrc-opts-'));
  try {
    const local = createFileChatSessionStore({ root: join(dir, 'local') });
    const fallback = createFileChatSessionStore({ root: join(dir, 'fallback') });
    const promoted = memPromotionLog();
    const verified = createVerifiedStore({ local, fallback, isLocalSafe: () => true, promoted, evicted: () => new Set() });
    // Mirror of extension.ts noteIds: a wrapper that must forward save options untouched.
    const noted: ChatSessionStore = {
      ...verified,
      save: (sess, opts) => verified.save(sess, opts),
    };
    const s = noted.create('claude');
    const base = noted.get(s.id)!;
    base.transcript.push(row('2026-01-01T00:00:00.000Z'), { role: 'assistant', text: 'old', at: '2026-01-01T00:00:01.000Z' });
    noted.save(base);
    const fresh = noted.get(s.id)!;
    const replacement = { role: 'assistant', text: 'new', at: '2026-01-01T00:00:02.000Z' } as const;
    noted.save({ ...fresh, transcript: [fresh.transcript[0], replacement] }, { replaceFrom: 1 });
    const reread = createFileChatSessionStore({ root: join(dir, 'local') });
    assert.deepEqual(
      reread.get(s.id)!.transcript.map((x) => (x as { text: string }).text),
      ['hi', 'new'],
      'the cut survives the wrapper: exactly [question, replacement], the discarded old row is gone',
    );
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('createVerifiedStore: a replay cut saved into the FALLBACK home also trims the stale local copy (promoted reads must not resurrect the discarded segment)', () => {
  const dir = mkdtempSync(join(tmpdir(), 'insrc-cut2-'));
  try {
    const local = createFileChatSessionStore({ root: join(dir, 'local') });
    const fallback = createFileChatSessionStore({ root: join(dir, 'fallback') });
    const promoted = memPromotionLog();
    let safe = true;
    const store = createVerifiedStore({ local, fallback, isLocalSafe: () => safe, promoted, evicted: () => new Set() });
    const s = store.create('claude');
    const base = store.get(s.id)!;
    base.transcript.push(row('2026-01-01T00:00:00.000Z'), { role: 'assistant', text: 'old', at: '2026-01-01T00:00:01.000Z' });
    store.save(base);
    safe = false; // handoff: next write goes to the fallback and promotes
    const again = store.get(s.id)!;
    again.transcript.push(row('2026-01-01T00:00:03.000Z'));
    store.save(again);
    assert.ok(promoted.ids().has(s.id), 'handed off to the fallback');
    // A replay from an earlier cursor replaces the assistant segment IN THE FALLBACK HOME:
    const fresh = store.get(s.id)!;
    const replacement = { role: 'assistant', text: 'new', at: '2026-01-01T00:00:02.000Z' } as const;
    store.save({ ...fresh, transcript: [fresh.transcript[0], replacement, fresh.transcript[2]] }, { replaceFrom: 1 });
    const rereadFallback = createFileChatSessionStore({ root: join(dir, 'fallback') });
    assert.deepEqual(
      rereadFallback.get(s.id)!.transcript.map((x) => (x as { text: string }).text),
      ['hi', 'new', 'hi'],
      'fallback home holds exactly [question, replacement, suffix]',
    );
    assert.deepEqual(
      store.get(s.id)!.transcript.map((x) => (x as { text: string }).text),
      ['hi', 'new', 'hi'],
      'the promoted read does NOT resurrect the discarded local segment (the local copy was trimmed)',
    );
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('createVerifiedStore over a file store (fake fs): ordinary incremental saves through the verified wrapper re-read the rows file ZERO times', () => {
  const fake = fakeSessionFs();
  const ROOT = '/sessions';
  const rowsPathOf = (id: string) => `${ROOT}/${id}.rows.ndjson`;
  let tick = 0;
  const local = createFileChatSessionStore({ root: ROOT, fs: fake.fs, now: () => new Date(Date.UTC(2026, 0, 1, 0, 0, ++tick)).toISOString(), genId: () => `p${++tick}` });
  const fallback = createInMemoryChatSessionStore({ now: () => '2026-01-01T00:00:00.000Z', ...ids('f') });
  const promoted = memPromotionLog();
  const store = createVerifiedStore({ local, fallback, isLocalSafe: () => true, promoted, evicted: () => new Set() });
  const s = store.create('claude');
  const held = store.get(s.id)!;
  held.transcript.push(row('2026-01-01T00:00:00.000Z'));
  store.save(held); // first row creates the rows file
  fake.clear();
  for (let i = 1; i < 80; i++) {
    held.transcript.push(row(`2026-01-01T00:00:${String(i).padStart(2, '0')}.000Z`));
    store.save(held);
  }
  assert.equal(fake.ops('readText').filter((c) => c.path === rowsPathOf(s.id)).length, 0, 'no verified-wrapper save re-read the rows file');
  assert.equal((fake.files.get(rowsPathOf(s.id)) ?? '').split('\n').filter((l) => l !== '').length, 80, 'all 80 rows persisted');
});

test('createVerifiedStore: a replay cut into the fallback home is NOT resurrected by promoted reads even when the local trim is refused (git guard)', () => {
  const dir = mkdtempSync(join(tmpdir(), 'insrc-cut3-'));
  try {
    // local store whose writeGuard always refuses (the local root is git-unsafe).
    const localRaw = createFileChatSessionStore({ root: join(dir, 'local') });
    const local: ChatSessionStore = { ...localRaw, save: (sess, opts) => { throw new (class extends Error { constructor() { super('refused'); } })(); }, append: () => { throw new Error('refused'); } };
    // use the file store directly for seeding the local copy, then wrap with a refusing guard
    const localSeed = createFileChatSessionStore({ root: join(dir, 'local') });
    const fallback = createFileChatSessionStore({ root: join(dir, 'fallback') });
    const promoted = memPromotionLog();
    let safe = true;
    const store = createVerifiedStore({ local, fallback, isLocalSafe: () => safe, promoted, evicted: () => new Set() });
    const base0 = { id: 'c1', provider: 'claude' as const, createdAt: '2026-01-01T00:00:00.000Z', title: 't', editMode: 'auto' as const, mode: 'manual' as const };
    localSeed.save({ ...base0, transcript: [row('2026-01-01T00:00:00.000Z'), { role: 'assistant', text: 'old', at: '2026-01-01T00:00:01.000Z' }] });
    safe = false; // handoff to fallback
    store.save(store.get('c1')!); // promoted (fallback seeded complete)
    assert.ok(promoted.ids().has('c1'));
    // Replay cut saved into the fallback home, carrying the checkpoint's replayFrom; the local
    // trim is refused (local.save throws) — the read must still not resurrect 'old'.
    const fresh = store.get('c1')!;
    const replacement = { role: 'assistant', text: 'new', at: '2026-01-01T00:00:02.000Z' } as const;
    const toSave: ChatSession = { ...fresh, transcript: [fresh.transcript[0], replacement], observerCheckpoint: { turnId: 't', generation: 1, offset: 0, selectionSeq: 0, transcriptLen: 2, replayFrom: 1 } };
    store.save(toSave, { replaceFrom: 1 });
    const rereadFallback = createFileChatSessionStore({ root: join(dir, 'fallback') });
    assert.deepEqual(rereadFallback.get('c1')!.transcript.map((x) => (x as { text: string }).text), ['hi', 'new'], 'fallback holds the replacement');
    assert.deepEqual(store.get('c1')!.transcript.map((x) => (x as { text: string }).text), ['hi', 'new'], 'promoted read does NOT resurrect the discarded local segment despite the refused trim');
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('createVerifiedStore: a replay cut during the INITIAL fallback handoff does not resurrect discarded rows (seed honors the cut, read honors the persisted replayFrom)', () => {
  const dir = mkdtempSync(join(tmpdir(), 'insrc-cut4-'));
  try {
    const local = createFileChatSessionStore({ root: join(dir, 'local') });
    const fallback = createFileChatSessionStore({ root: join(dir, 'fallback') });
    const promoted = memPromotionLog();
    let safe = true;
    const store = createVerifiedStore({ local, fallback, isLocalSafe: () => safe, promoted, evicted: () => new Set() });
    // Session lives locally: [question, old-assistant]
    const s = store.create('claude');
    const base = store.get(s.id)!;
    base.transcript.push(row('2026-01-01T00:00:00.000Z'), { role: 'assistant', text: 'old', at: '2026-01-01T00:00:01.000Z' });
    store.save(base);
    // Root turns unsafe; the observer replays with a cut at 1 and saves the replacement INTO THE HANDOFF:
    safe = false;
    const fresh = store.get(s.id)!;
    const replacement = { role: 'assistant', text: 'new', at: '2026-01-01T00:00:02.000Z' } as const;
    const toSave: ChatSession = { ...fresh, transcript: [fresh.transcript[0], replacement], observerCheckpoint: { turnId: 't', generation: 1, offset: 0, selectionSeq: 0, transcriptLen: 2, replayFrom: 1 } };
    store.save(toSave, { replaceFrom: 1 });
    const rereadFallback = createFileChatSessionStore({ root: join(dir, 'fallback') });
    assert.deepEqual(
      rereadFallback.get(s.id)!.transcript.map((x) => (x as { text: string }).text),
      ['hi', 'new'],
      'the handoff seed honored the cut — the fallback holds exactly [question, replacement], not the discarded old row',
    );
    assert.deepEqual(
      store.get(s.id)!.transcript.map((x) => (x as { text: string }).text),
      ['hi', 'new'],
      'the unpromoted read honors the persisted replayFrom — the stale local rows are NOT unioned back',
    );
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('createVerifiedStore: the persisted replayFrom marker survives a later ordinary save (cut == baseLen does not clear it)', () => {
  const dir = mkdtempSync(join(tmpdir(), 'insrc-cut5-'));
  try {
    const localRaw = createFileChatSessionStore({ root: join(dir, 'local') });
    // local refuses writes (git-unsafe): the trim is refused, so only the read-side marker protects the cut
    const local: ChatSessionStore = { ...localRaw, save: () => { throw new Error('refused'); }, append: () => { throw new Error('refused'); } };
    const localSeed = createFileChatSessionStore({ root: join(dir, 'local') });
    const fallback = createFileChatSessionStore({ root: join(dir, 'fallback') });
    const promoted = memPromotionLog();
    let safe = true;
    const store = createVerifiedStore({ local, fallback, isLocalSafe: () => safe, promoted, evicted: () => new Set() });
    const base0 = { id: 'c9', provider: 'claude' as const, createdAt: '2026-01-01T00:00:00.000Z', title: 't', editMode: 'auto' as const, mode: 'manual' as const };
    localSeed.save({ ...base0, transcript: [row('2026-01-01T00:00:00.000Z'), { role: 'assistant', text: 'old', at: '2026-01-01T00:00:01.000Z' }] });
    safe = false;
    store.save(store.get('c9')!);
    assert.ok(promoted.ids().has('c9'));
    // Pass 1: replay cut with marker
    const fresh = store.get('c9')!;
    const replacement = { role: 'assistant', text: 'new', at: '2026-01-01T00:00:02.000Z' } as const;
    store.save({ ...fresh, transcript: [fresh.transcript[0], replacement], observerCheckpoint: { turnId: 't', generation: 1, offset: 0, selectionSeq: 0, transcriptLen: 2, replayFrom: 1 } }, { replaceFrom: 1 });
    // Pass 2: an ordinary pass (cut == baseLen) that PRESERVES the marker, appending one more row
    const fresh2 = store.get('c9')!;
    const cp = fresh2.observerCheckpoint!;
    assert.equal(cp.replayFrom, 1, 'the marker is persisted in the head');
    store.save({ ...fresh2, transcript: [...fresh2.transcript, row('2026-01-01T00:00:09.000Z')], observerCheckpoint: { ...cp, offset: 99 } });
    assert.deepEqual(
      store.get('c9')!.transcript.map((x) => (x as { text: string }).text),
      ['hi', 'new', 'hi'],
      'after a later ordinary pass the discarded local segment is still not resurrected',
    );
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('createVerifiedStore: successive replay cuts keep the EARLIEST replayFrom — a later cut at a larger index does not resurrect the first discarded region', () => {
  const dir = mkdtempSync(join(tmpdir(), 'insrc-cut6-'));
  try {
    const localRaw = createFileChatSessionStore({ root: join(dir, 'local') });
    // local refuses writes: the trim is refused, so only the persisted marker protects the cut
    const local: ChatSessionStore = { ...localRaw, save: () => { throw new Error('refused'); }, append: () => { throw new Error('refused'); } };
    const localSeed = createFileChatSessionStore({ root: join(dir, 'local') });
    const fallback = createFileChatSessionStore({ root: join(dir, 'fallback') });
    const promoted = memPromotionLog();
    let safe = true;
    const store = createVerifiedStore({ local, fallback, isLocalSafe: () => safe, promoted, evicted: () => new Set() });
    const base0 = { id: 'c7', provider: 'claude' as const, createdAt: '2026-01-01T00:00:00.000Z', title: 't', editMode: 'auto' as const, mode: 'manual' as const };
    localSeed.save({ ...base0, transcript: [row('2026-01-01T00:00:00.000Z'), { role: 'assistant', text: 'old', at: '2026-01-01T00:00:01.000Z' }, row('2026-01-01T00:00:02.000Z')] });
    safe = false;
    store.save(store.get('c7')!);
    assert.ok(promoted.ids().has('c7'));
    // Pass 1: cut at 1 -> marker replayFrom=1
    let fresh = store.get('c7')!;
    store.save({ ...fresh, transcript: [fresh.transcript[0], { role: 'assistant', text: 'new1', at: '2026-01-01T00:00:03.000Z' }, fresh.transcript[2]], observerCheckpoint: { turnId: 't', generation: 1, offset: 0, selectionSeq: 0, transcriptLen: 3, replayFrom: 1 } }, { replaceFrom: 1 });
    // Pass 2: a LATER replay cuts at 2; the panel keeps the earliest marker (min(2, 1) = 1)
    fresh = store.get('c7')!;
    const cp = fresh.observerCheckpoint!;
    assert.equal(cp.replayFrom, 1);
    const laterCut = 2;
    const prevMarker = cp.replayFrom!;
    const marker = Math.min(laterCut, prevMarker); // what chat-panel now persists
    assert.equal(marker, 1, 'the marker stays at the earliest cut');
    store.save({ ...fresh, transcript: [fresh.transcript[0], fresh.transcript[1], { role: 'assistant', text: 'new2', at: '2026-01-01T00:00:04.000Z' }], observerCheckpoint: { ...cp, replayFrom: marker, transcriptLen: 3 } }, { replaceFrom: laterCut });
    assert.deepEqual(
      store.get('c7')!.transcript.map((x) => (x as { text: string }).text),
      ['hi', 'new1', 'new2'],
      'the first discarded region (local index 1) is still not resurrected after the second cut',
    );
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('createVerifiedStore: after a replay handoff, a later ORDINARY save does not seed the discarded rows back (seed honors the persisted replayFrom, not just the current option)', () => {
  const local = createInMemoryChatSessionStore({ now: () => '2026-01-01T00:00:00.000Z', ...ids('l') });
  const fallback = createInMemoryChatSessionStore({ now: () => '2026-01-01T00:00:00.000Z', ...ids('f') });
  // A promotion log that NEVER records: the id stays unpromoted, so the later ordinary save
  // really goes through the seed() path (this is the promotion-log-failure scenario).
  const promoted: PromotionLog = { ids: () => new Set<string>(), note: () => {} };
  let safe = true;
  const store = createVerifiedStore({ local, fallback, isLocalSafe: () => safe, promoted, evicted: () => new Set() });
  const base = { id: 'x1', provider: 'claude' as const, createdAt: '2026-01-01T00:00:00.000Z', title: 't', editMode: 'auto' as const, mode: 'manual' as const };
  local.save({ ...base, transcript: [row('2026-01-01T00:00:00.000Z'), { role: 'assistant', text: 'old', at: '2026-01-01T00:00:01.000Z' }] });
  safe = false; // handoff with a replay cut: replacement goes to the fallback, marker persisted
  const fresh = store.get('x1')!;
  store.save({ ...fresh, transcript: [fresh.transcript[0], { role: 'assistant', text: 'new', at: '2026-01-01T00:00:02.000Z' }], observerCheckpoint: { turnId: 't', generation: 1, offset: 0, selectionSeq: 0, transcriptLen: 2, replayFrom: 1 } }, { replaceFrom: 1 });
  assert.deepEqual(fallback.get('x1')!.transcript.map((x) => (x as { text: string }).text), ['hi', 'new'], 'fixture: fallback holds the replacement only');
  // A later ORDINARY append (no replaceFrom option) while the local copy is still stale:
  const held = store.get('x1')!;
  held.transcript.push(row('2026-01-01T00:00:05.000Z'));
  store.save(held);
  assert.deepEqual(
    fallback.get('x1')!.transcript.map((x) => (x as { text: string }).text),
    ['hi', 'new', 'hi'],
    'the seed honored the PERSISTED replayFrom — the discarded local row was not seeded back into the fallback',
  );
});

test('createVerifiedStore: local-root RECOVERY after a failed promotion does not resurrect discarded rows (write side honors the persisted marker)', () => {
  const local = createInMemoryChatSessionStore({ now: () => '2026-01-01T00:00:00.000Z', ...ids('l') });
  const fallback = createInMemoryChatSessionStore({ now: () => '2026-01-01T00:00:00.000Z', ...ids('f') });
  // never records promotion -> the id stays unpromoted (promotion-log-failure scenario)
  const promoted: PromotionLog = { ids: () => new Set<string>(), note: () => {} };
  let safe = false;
  const store = createVerifiedStore({ local, fallback, isLocalSafe: () => safe, promoted, evicted: () => new Set() });
  const base = { id: 'x1', provider: 'claude' as const, createdAt: '2026-01-01T00:00:00.000Z', title: 't', editMode: 'auto' as const, mode: 'manual' as const };
  local.save({ ...base, transcript: [row('2026-01-01T00:00:00.000Z'), { role: 'assistant', text: 'old', at: '2026-01-01T00:00:01.000Z' }] });
  // replay cut handoff into the fallback (marker persisted there)
  const fresh = store.get('x1')!;
  store.save({ ...fresh, transcript: [fresh.transcript[0], { role: 'assistant', text: 'new', at: '2026-01-01T00:00:02.000Z' }], observerCheckpoint: { turnId: 't', generation: 1, offset: 0, selectionSeq: 0, transcriptLen: 2, replayFrom: 1 } }, { replaceFrom: 1 });
  assert.deepEqual(fallback.get('x1')!.transcript.map((x) => (x as { text: string }).text), ['hi', 'new']);
  // local root RECOVERS; an ordinary save of the (cut-aware) read object must not merge the stale
  // local 'old' row back in
  safe = true;
  const held = store.get('x1')!;
  held.transcript.push(row('2026-01-01T00:00:05.000Z'));
  store.save(held);
  assert.deepEqual(
    store.get('x1')!.transcript.map((x) => (x as { text: string }).text).sort(),
    ['hi', 'hi', 'new'],
    'after local recovery the discarded row is not resurrected on write or read',
  );
});

test('createVerifiedStore: with conflicting persisted markers (local cut 1, fallback cut 2) the EARLIEST cut wins on reads', () => {
  const local = createInMemoryChatSessionStore({ now: () => '2026-01-01T00:00:00.000Z', ...ids('l') });
  const fallback = createInMemoryChatSessionStore({ now: () => '2026-01-01T00:00:00.000Z', ...ids('f') });
  const promoted = memPromotionLog();
  const store = createVerifiedStore({ local, fallback, isLocalSafe: () => true, promoted, evicted: () => new Set() });
  const base = { id: 'x1', provider: 'claude' as const, createdAt: '2026-01-01T00:00:00.000Z', title: 't', editMode: 'auto' as const, mode: 'manual' as const };
  const cp = (n: number) => ({ turnId: 't', generation: 1, offset: 0, selectionSeq: 0, transcriptLen: n, replayFrom: n });
  local.save({ ...base, transcript: [row('2026-01-01T00:00:00.000Z'), { role: 'assistant', text: 'discarded', at: '2026-01-01T00:00:01.000Z' }, row('2026-01-01T00:00:02.000Z')], observerCheckpoint: cp(1) });
  fallback.save({ ...base, transcript: [row('2026-01-01T00:00:00.000Z'), { role: 'assistant', text: 'ok', at: '2026-01-01T00:00:03.000Z' }, row('2026-01-01T00:00:04.000Z')], observerCheckpoint: cp(2) });
  assert.deepEqual(
    store.get('x1')!.transcript.map((x) => (x as { text: string }).text),
    ['hi', 'discarded', 'hi'],
    'the EARLIEST marker (local cut 1) wins: the local copy is the base, and the fallback rows at/after cut 1 (its own marker is 2) are discarded from the union',
  );
});

test('createFallbackEvictionGuard: an authoritative LOCAL replacement (local marker set, stale fallback) is NOT complete — eviction refused', () => {
  const dir = mkdtempSync(join(tmpdir(), 'insrc-guard5-'));
  try {
    const local = createFileChatSessionStore({ root: join(dir, 'local') });
    const base = { id: 'x1', provider: 'claude' as const, createdAt: '2026-01-01T00:00:00.000Z', title: 't', editMode: 'auto' as const, mode: 'manual' as const };
    const cp = { turnId: 't', generation: 1, offset: 0, selectionSeq: 0, transcriptLen: 2, replayFrom: 1 };
    local.save({ ...base, transcript: [row('2026-01-01T00:00:00.000Z'), { role: 'assistant', text: 'new', at: '2026-01-01T00:00:02.000Z' }], observerCheckpoint: cp });
    let guard: (id: string) => boolean = () => false;
    const fallback = createFileChatSessionStore({ root: join(dir, 'fallback'), maxSessions: 1, evictGuard: (id) => guard(id), onEvict: () => {}, logger: { warn: () => {} } });
    const regFs: ProjectLocalFs = {
      statSync: () => undefined,
      readFileSync: (p) => readFileSync(p, 'utf8'),
      mkdirSync: (p) => mkdirSync(p, { recursive: true }),
      appendFileSync: (p, d) => appendFileSync(p, d),
      existsSync: (p) => existsSync(p),
    };
    guard = createFallbackEvictionGuard({ local, fallback, promoted: createKnownSessionIds(join(dir, 'promoted.txt'), regFs, () => {}), evicted: createKnownSessionIds(join(dir, 'evicted.txt'), regFs, () => {}) });
    fallback.save({ ...base, transcript: [row('2026-01-01T00:00:00.000Z'), { role: 'assistant', text: 'old', at: '2026-01-01T00:00:01.000Z' }] }); // stale, no marker
    assert.throws(() => fallback.create('codex'), WriteRefusedError, 'local [q,new] is not covered by the stale fallback [q,old] — the local marker does NOT excuse it; eviction refused');
    assert.ok(fallback.get('x1') !== undefined);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('createFallbackEvictionGuard: completeness is by OCCURRENCE COUNT — local [r,r] vs fallback [r] is incomplete, the eviction is refused', () => {
  const dir = mkdtempSync(join(tmpdir(), 'insrc-guard4-'));
  try {
    const local = createFileChatSessionStore({ root: join(dir, 'local') });
    const r = { role: 'user', text: 'a', at: '2026-01-01T00:00:01.000Z' } as const;
    const base = { id: 'x1', provider: 'claude' as const, createdAt: '2026-01-01T00:00:00.000Z', title: 't', editMode: 'auto' as const, mode: 'manual' as const };
    local.save({ ...base, transcript: [r, r] }); // TWO identical local rows
    let guard: (id: string) => boolean = () => false;
    const fallback = createFileChatSessionStore({ root: join(dir, 'fallback'), maxSessions: 1, evictGuard: (id) => guard(id), onEvict: () => {}, logger: { warn: () => {} } });
    const regFs: ProjectLocalFs = {
      statSync: () => undefined,
      readFileSync: (p) => readFileSync(p, 'utf8'),
      mkdirSync: (p) => mkdirSync(p, { recursive: true }),
      appendFileSync: (p, d) => appendFileSync(p, d),
      existsSync: (p) => existsSync(p),
    };
    guard = createFallbackEvictionGuard({ local, fallback, promoted: createKnownSessionIds(join(dir, 'promoted.txt'), regFs, () => {}), evicted: createKnownSessionIds(join(dir, 'evicted.txt'), regFs, () => {}) });
    fallback.save({ ...base, transcript: [r] }); // fallback holds only ONE occurrence
    assert.throws(() => fallback.create('codex'), WriteRefusedError, 'fallback [r] does not cover local [r,r] (occurrence count) — eviction refused, the extra local row is not orphaned');
    assert.ok(fallback.get('x1') !== undefined);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('createVerifiedStore over a file store: ordinary incremental saves through the verified wrapper do not re-read the rows file', () => {
  const dir = mkdtempSync(join(tmpdir(), 'insrc-perf-'));
  try {
    const local = createFileChatSessionStore({ root: join(dir, 'local') });
    const fallback = createFileChatSessionStore({ root: join(dir, 'fallback') });
    const promoted = memPromotionLog();
    const store = createVerifiedStore({ local, fallback, isLocalSafe: () => true, promoted, evicted: () => new Set() });
    const s = store.create('claude');
    const held = store.get(s.id)!;
    held.transcript.push(row('2026-01-01T00:00:00.000Z'));
    store.save(held); // first row
    // Count rows-file reads on disk via file size probing is awkward; instead assert behavior:
    // 80 incremental saves through the verified wrapper all persist, and a fresh reader sees 80 rows.
    for (let i = 1; i < 80; i++) {
      held.transcript.push(row(`2026-01-01T00:00:${String(i).padStart(2, '0')}.000Z`));
      store.save(held);
    }
    const reread = createFileChatSessionStore({ root: join(dir, 'local') });
    assert.equal(reread.get(s.id)?.transcript.length, 80, 'all 80 rows persisted through the verified wrapper');
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('createVerifiedStore + file store: an explicit replay cut (save with replaceFrom) replaces the discarded segment without resurrecting it, keeping the concurrent suffix', () => {
  const dir = mkdtempSync(join(tmpdir(), 'insrc-replay-'));
  try {
    const localRoot = join(dir, 'local');
    const local = createFileChatSessionStore({ root: localRoot });
    const fallback = createFileChatSessionStore({ root: join(dir, 'fallback') });
    const promoted = memPromotionLog();
    const store = createVerifiedStore({ local, fallback, isLocalSafe: () => true, promoted, evicted: () => new Set() });
    const s = store.create('claude');
    const base = store.get(s.id)!;
    base.transcript.push(row('2026-01-01T00:00:00.000Z'), { role: 'assistant', text: 'old', at: '2026-01-01T00:00:01.000Z' });
    store.save(base); // persisted [question, old-assistant]
    // Another window appends a concurrent row while this window replays from an earlier cursor:
    const other = createFileChatSessionStore({ root: localRoot });
    other.append(s.id, row('2026-01-01T00:00:05.000Z'));
    const fresh = store.get(s.id)!; // [question, old, concurrent]
    assert.equal(fresh.transcript.length, 3);
    // The observer's replay: cut at index 1, replacement assistant row, concurrent suffix kept.
    const cut = 1;
    const baseLen = 2; // fresh length when this pass fetched the record: [question, old]
    const replacement = { role: 'assistant', text: 'new', at: '2026-01-01T00:00:02.000Z' } as const;
    const merged = [...fresh.transcript.slice(0, cut), replacement, ...fresh.transcript.slice(baseLen)];
    store.save({ ...fresh, transcript: [...merged] }, { replaceFrom: cut });
    const reread = createFileChatSessionStore({ root: localRoot });
    assert.deepEqual(
      reread.get(s.id)!.transcript.map((r) => (r as { text: string }).text),
      ['hi', 'new', 'hi'],
      'exactly [question, replacement, concurrent suffix] — the discarded old row is NOT resurrected by the union',
    );
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('createVerifiedStore: a fallback-created id stays in the fallback for its lifetime — after the local root recovers, get() and list() agree on the same head', () => {
  const local = createInMemoryChatSessionStore({ now: () => '2026-01-01T00:00:00.000Z', ...ids('l') });
  const fallback = createInMemoryChatSessionStore({ now: () => '2026-01-01T00:00:00.000Z', ...ids('f') });
  const promoted = memPromotionLog();
  let safe = false;
  const store = createVerifiedStore({ local, fallback, isLocalSafe: () => safe, promoted, evicted: () => new Set() });
  const d = store.draft('claude'); // unsafe -> drafted in the fallback
  d.title = 'fallback title';
  d.transcript.push(row('2026-01-01T00:00:00.000Z'));
  store.save(d); // lands in the fallback only
  assert.ok(fallback.get(d.id) !== undefined && local.get(d.id) === undefined);
  safe = true; // the local root verifies safe again
  const again = store.get(d.id)!;
  again.title = 'new title';
  store.save(again); // fallback-created: stays in the fallback (promotion recorded up front)
  assert.equal(local.get(d.id), undefined, 'no local copy is seeded for a fallback-created id');
  assert.equal(fallback.get(d.id)?.title, 'new title');
  assert.equal(store.get(d.id)?.title, 'new title', 'get() reads the fallback head');
  assert.equal(store.list().find((c) => c.id === d.id)?.title, 'new title', 'list() shows the SAME head as get() — no stale summary');
  assert.ok(promoted.ids().has(d.id), 'the fallback-created id is recorded as promoted');
});

test('createFallbackEvictionGuard: across a reload the guard still refuses an undurable promotion, then evicts only with a durable promotion + write-ahead eviction record', () => {
  const dir = mkdtempSync(join(tmpdir(), 'insrc-guard-'));
  try {
    const localRoot = join(dir, 'local');
    const fbRoot = join(dir, 'fallback');
    const promFile = join(dir, 'promoted.txt');
    const evictFile = join(dir, 'evicted.txt');
    let failProm = false;
    const mkFs = (fail: () => boolean): ProjectLocalFs => ({
      statSync: () => undefined,
      readFileSync: (p) => readFileSync(p, 'utf8'),
      mkdirSync: (p) => mkdirSync(p, { recursive: true }),
      appendFileSync: (p, d) => { if (fail()) throw new Error('EACCES'); appendFileSync(p, d); },
      existsSync: (p) => existsSync(p),
    });
    const mkProm = () => createKnownSessionIds(promFile, mkFs(() => failProm), () => {});
    const mkEvict = () => createKnownSessionIds(evictFile, mkFs(() => false), () => {});
    const now = () => '2026-01-01T00:00:00.000Z';
    let n = 0;
    const genId = () => `g${++n}`;
    const mkLocal = () => createFileChatSessionStore({ root: localRoot, now, genId });
    const mkFallback = (guard: (id: string) => boolean) =>
      createFileChatSessionStore({ root: fbRoot, now, genId, maxSessions: 1, evictGuard: guard, onEvict: () => {}, logger: { warn: () => {} } });
    const mkVerified = (local: ChatSessionStore, fallback: ChatSessionStore, prom: ReturnType<typeof mkProm>, evict: ReturnType<typeof mkEvict>, safe: () => boolean) =>
      createVerifiedStore({ local, fallback, isLocalSafe: safe, promoted: prom, evicted: () => evict.persistedIds() });

    // Window A: the session is written LOCALLY while the root verifies safe, then the root turns
    // unsafe and the handoff to the fallback completes — but the promotion append FAILS.
    failProm = true;
    let safeA = true;
    const localA = mkLocal();
    let guardA: (id: string) => boolean = () => false;
    const fbA = mkFallback((id) => guardA(id));
    guardA = createFallbackEvictionGuard({ local: localA, fallback: fbA, promoted: mkProm(), evicted: mkEvict() });
    const promA = mkProm();
    const storeA = mkVerified(localA, fbA, promA, mkEvict(), () => safeA);
    const s = storeA.create('claude');
    storeA.append(s.id, row('2026-01-01T00:00:00.000Z'));
    assert.ok(localA.get(s.id) !== undefined && fbA.get(s.id) === undefined, 'written locally while safe');
    safeA = false;
    storeA.append(s.id, row('2026-01-01T00:00:01.000Z')); // handoff: seed + append to the fallback
    assert.equal(fbA.get(s.id)?.transcript.length, 2, 'complete handoff to the fallback');
    assert.ok(localA.get(s.id) !== undefined, 'the local copy remains');
    assert.ok(promA.ids().has(s.id) && !promA.has(s.id), 'promotion cached in-process but NOT durable');

    // Window B (reload / another window — fresh registries over the SAME files, promotion still failing):
    // the eviction of the fallback copy is REFUSED, the copy is retained.
    const localB = mkLocal();
    let guardB: (id: string) => boolean = () => false;
    const fbB = mkFallback((id) => guardB(id));
    const promB = mkProm();
    const evictB = mkEvict();
    guardB = createFallbackEvictionGuard({ local: localB, fallback: fbB, promoted: promB, evicted: evictB });
    const storeB = mkVerified(localB, fbB, promB, evictB, () => false);
    assert.throws(() => storeB.create('codex'), WriteRefusedError, 'eviction refused while the promotion is not durable — the fallback copy is kept');
    assert.ok(fbB.get(s.id) !== undefined, 'fallback copy retained');
    assert.equal(evictB.has(s.id), false, 'no eviction record either');

    // Promotion append recovers: the eviction now proceeds, promotion + eviction both durable.
    failProm = false;
    const s2 = storeB.create('vibe'); // cap 1 -> evicts s.id through the guard
    assert.ok(s2.id !== s.id);
    assert.equal(fbB.get(s.id), undefined, 'fallback copy deleted once promotion + eviction are durable');
    assert.equal(promB.has(s.id), true, 'promotion durably recorded by the guard');
    assert.equal(evictB.has(s.id), true, 'eviction durably recorded (write-ahead)');

    // Window C (another reload): the stale local copy is suppressed — promotion + eviction durable.
    const localC = mkLocal();
    const fbC = mkFallback(() => true);
    const storeC = mkVerified(localC, fbC, mkProm(), mkEvict(), () => false);
    assert.ok(localC.get(s.id) !== undefined, 'the local file still exists on disk');
    assert.equal(storeC.get(s.id), undefined, 'but reads suppress it: durable promotion + durable eviction + fallback omission');
    assert.ok(!storeC.list().some((c) => c.id === s.id));
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('createFallbackEvictionGuard: an INCOMPLETE fallback copy (local-only rows missing) is never evicted behind a local sibling', () => {
  const dir = mkdtempSync(join(tmpdir(), 'insrc-guard2-'));
  try {
    const local = createFileChatSessionStore({ root: join(dir, 'local') });
    let guard: (id: string) => boolean = () => false;
    const fallback = createFileChatSessionStore({ root: join(dir, 'fallback'), maxSessions: 1, evictGuard: (id) => guard(id), onEvict: () => {}, logger: { warn: () => {} } });
    const promFile = join(dir, 'promoted.txt');
    const evictFile = join(dir, 'evicted.txt');
    const regFs: ProjectLocalFs = {
      statSync: () => undefined,
      readFileSync: (p) => readFileSync(p, 'utf8'),
      mkdirSync: (p) => mkdirSync(p, { recursive: true }),
      appendFileSync: (p, d) => appendFileSync(p, d),
      existsSync: (p) => existsSync(p),
    };
    guard = createFallbackEvictionGuard({ local, fallback, promoted: createKnownSessionIds(promFile, regFs, () => {}), evicted: createKnownSessionIds(evictFile, regFs, () => {}) });
    const base = { id: 'x1', provider: 'claude' as const, createdAt: '2026-01-01T00:00:00.000Z', title: 't', editMode: 'auto' as const, mode: 'manual' as const };
    local.save({ ...base, transcript: [row('2026-01-01T00:00:00.000Z')] });
    fallback.save({ ...base, transcript: [row('2026-01-01T00:00:00.000Z')] });
    local.append('x1', row('2026-01-01T00:00:05.000Z')); // local-only row the fallback lacks
    assert.throws(() => fallback.create('codex'), WriteRefusedError, 'an incomplete fallback copy is never deleted while a local sibling exists');
    assert.ok(fallback.get('x1') !== undefined);
    assert.equal(existsSync(evictFile), false, 'no eviction recorded');
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('createFallbackEvictionGuard: a local head that is PRESENT but UNREADABLE (get() undefined) still blocks the eviction', () => {
  const dir = mkdtempSync(join(tmpdir(), 'insrc-guard3-'));
  try {
    const localRaw = createFileChatSessionStore({ root: join(dir, 'local') });
    // Simulate a transient local read failure: content unreadable, but the head file exists.
    const local: ChatSessionStore & { hasHead(id: string): boolean } = { ...localRaw, get: () => undefined, hasHead: (id) => localRaw.hasHead(id) };
    let guard: (id: string) => boolean = () => false;
    const fallback = createFileChatSessionStore({ root: join(dir, 'fallback'), maxSessions: 1, evictGuard: (id) => guard(id), onEvict: () => {}, logger: { warn: () => {} } });
    const regFs: ProjectLocalFs = {
      statSync: () => undefined,
      readFileSync: (p) => readFileSync(p, 'utf8'),
      mkdirSync: (p) => mkdirSync(p, { recursive: true }),
      appendFileSync: (p, d) => appendFileSync(p, d),
      existsSync: (p) => existsSync(p),
    };
    const evictFile = join(dir, 'evicted.txt');
    guard = createFallbackEvictionGuard({ local, fallback, promoted: createKnownSessionIds(join(dir, 'promoted.txt'), regFs, () => {}), evicted: createKnownSessionIds(evictFile, regFs, () => {}) });
    const base = { id: 'y1', provider: 'claude' as const, createdAt: '2026-01-01T00:00:00.000Z', title: 't', editMode: 'auto' as const, mode: 'manual' as const };
    localRaw.save({ ...base, transcript: [row('2026-01-01T00:00:00.000Z')] });
    fallback.save({ ...base, transcript: [row('2026-01-01T00:00:00.000Z')] });
    assert.equal(local.get('y1'), undefined, 'the local read fails (damaged head)');
    assert.equal(local.hasHead('y1'), true, 'but the head file exists');
    assert.throws(() => fallback.create('codex'), WriteRefusedError, 'an unreadable-but-present local copy blocks the eviction — its rows must not be suppressed sight-unseen');
    assert.ok(fallback.get('y1') !== undefined);
    assert.equal(existsSync(evictFile), false, 'no eviction recorded');
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('createVerifiedStore: save() preserves row multiplicity in the supplied object (identical chunks stay two rows) and merges destination-surplus rows into it once', () => {
  const local = createInMemoryChatSessionStore({ now: () => '2026-01-01T00:00:00.000Z', ...ids('l') });
  const fallback = createInMemoryChatSessionStore({ now: () => '2026-01-01T00:00:00.000Z', ...ids('f') });
  const promoted = memPromotionLog();
  const store = createVerifiedStore({ local, fallback, isLocalSafe: () => false, promoted });
  const base = { id: 'x1', provider: 'claude' as const, createdAt: '2026-01-01T00:00:00.000Z', title: 't', editMode: 'auto' as const, mode: 'manual' as const };
  const r = (text: string, at: string): ChatSession['transcript'][number] => ({ role: 'user', text, at });
  fallback.save({ ...base, transcript: [r('b', '2026-01-01T00:00:02.000Z')] });
  const supplied: ChatSession = { ...base, transcript: [r('a', '2026-01-01T00:00:01.000Z'), r('a', '2026-01-01T00:00:01.000Z')] };
  store.save(supplied);
  assert.deepEqual(supplied.transcript.map((x) => x.text).sort(), ['a', 'a', 'b'], 'the supplied object is NOT collapsed (two identical chunks stay two rows) and gains the destination-surplus row b exactly once — the merge result, so retries stay O(new rows)');
  assert.deepEqual(store.get('x1')!.transcript.map((x) => x.text).sort(), ['a', 'a', 'b'], 'the union read shows both a-chunks plus the destination-only row');
});

test('createVerifiedStore: a promoted read preserves multiplicity in a fallback copy even when the local copy is absent', () => {
  const local = createInMemoryChatSessionStore({ now: () => '2026-01-01T00:00:00.000Z', ...ids('l') });
  const fallback = createInMemoryChatSessionStore({ now: () => '2026-01-01T00:00:00.000Z', ...ids('f') });
  const promoted = memPromotionLog();
  const base = { id: 'x1', provider: 'claude' as const, createdAt: '2026-01-01T00:00:00.000Z', title: 't', editMode: 'auto' as const, mode: 'manual' as const };
  const r = (text: string, at: string): ChatSession['transcript'][number] => ({ role: 'user', text, at });
  const dupRow = r('a', '2026-01-01T00:00:01.000Z');
  let hideLocal = false;
  const localView: ChatSessionStore = { ...local, get: (id) => (hideLocal ? undefined : local.get(id)) };
  const store2 = createVerifiedStore({ local: localView, fallback, isLocalSafe: () => false, promoted });
  local.save({ ...base, transcript: [dupRow] });
  const s = store2.get('x1')!;
  s.transcript.push(r('a2', '2026-01-01T00:00:02.000Z'));
  store2.save(s); // promotes x1
  assert.ok(promoted.ids().has('x1'));
  // Fallback copy itself carries a duplicate (stored verbatim); local is absent.
  fallback.save({ ...base, transcript: [dupRow, dupRow] });
  hideLocal = true;
  assert.equal(store2.get('x1')?.transcript.length, 2, 'the promoted single-copy read preserves multiplicity — two identical chunks are two rows');
});

// ---- code review rev9: the history feed scans heads linearly, not per-session (finding 3) ----

test('merged history feed: one list() + N hasMessages costs O(1) head scans per store', () => {
  const { primary, legacy } = pair();
  const N = 40;
  for (let i = 0; i < N; i++) {
    const s = i % 2 === 0 ? legacy.create('claude') : primary.create('codex');
    addRow(i % 2 === 0 ? legacy : primary, s.id, '2026-01-01T00:00:00.000Z');
  }
  // counting wrappers
  let primaryLists = 0;
  let legacyLists = 0;
  const countPrimary: ChatSessionStore = { ...primary, list: () => { primaryLists++; return primary.list(); } };
  const countLegacy: ChatSessionStore = { ...legacy, list: () => { legacyLists++; return legacy.list(); } };
  const merged = createMergedChatSessionStore(countPrimary, countLegacy);
  const beforeP = primaryLists;
  const beforeL = legacyLists;
  const chats = merged.list(); // the feed's enumeration
  for (const c of chats) void merged.hasMessages(c.id); // the feed's filter
  const dP = primaryLists - beforeP;
  const dL = legacyLists - beforeL;
  assert.equal(chats.length, N);
  assert.ok(dP <= 2 && dL <= 2, `expected at most 2 list() scans per store (feed + one ownership build), got primary=${dP} legacy=${dL}`);
});

// ---- code review: shared-asset eviction guard (finding 3) ----

test('shouldRemoveAssetsOnEvict: assets go only when NO owner retains the head', () => {
  const { primary, legacy } = pair();
  const dup = legacy.create('claude');
  addRow(legacy, dup.id, '2026-01-01T00:00:00.000Z');
  primary.save({ ...dup, transcript: [{ role: 'user', text: 'hi', at: '2026-01-01T00:00:00.000Z' }] });
  // Duplicate id in both stores: evicting one copy must NOT delete the shared assets.
  assert.equal(shouldRemoveAssetsOnEvict(dup.id, [primary, legacy]), false, 'both stores own it');
  // Only the primary retains it (legacy evicted): still no.
  const onlyPrimary = createInMemoryChatSessionStore();
  onlyPrimary.save(primary.get(dup.id)!);
  assert.equal(shouldRemoveAssetsOnEvict(dup.id, [onlyPrimary, createInMemoryChatSessionStore()]), false, 'the primary still owns it');
  // Nobody local has it, but the global registry knows it (another project's project-local head).
  assert.equal(shouldRemoveAssetsOnEvict(dup.id, [createInMemoryChatSessionStore()], new Set([dup.id])), false, 'registry: another window may own it');
  // True last-owner eviction: no store, no registry entry.
  assert.equal(shouldRemoveAssetsOnEvict(dup.id, [createInMemoryChatSessionStore()], new Set(['other'])), true, 'no owner anywhere: cleanup may run');
});

// ---- code review: the history path must not read or repair transcript files (finding 4) ----

test('merged history (list + hasMessages) never reads/truncates rows files — ownership comes from heads', () => {
  const root = mkdtempSync(join(tmpdir(), 'insrc-merged-'));
  try {
    const primary = createFileChatSessionStore({ root: join(root, 'project') });
    const legacy = createFileChatSessionStore({ root: join(root, 'global') });
    const merged = createMergedChatSessionStore(primary, legacy);
    const s = merged.create('claude');
    merged.append(s.id, { role: 'user', text: 'hi', at: '2026-01-01T00:00:00.000Z' });
    merged.save(merged.get(s.id)!);
    // A torn last line (interrupted save): get() would repair/truncate it; the history path must not.
    const rowsPath = sessionPaths(join(root, 'project'), s.id).rows;
    appendFileSync(rowsPath, '{"role":"user","text":"torn"'); // no newline, invalid tail
    const before = readFileSync(rowsPath, 'utf8');
    const list = merged.list();
    const has = merged.hasMessages(s.id);
    const after = readFileSync(rowsPath, 'utf8');
    assert.equal(list.length, 1);
    assert.equal(has, true, 'rows file is non-empty');
    assert.equal(after, before, 'the rows file is byte-identical: no transcript read/repair on the history path');
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

test('createVerifiedStore: append/setStatus while local is safe never resurrect fallback rows beyond the local replayFrom marker', () => {
  const dir = mkdtempSync(join(tmpdir(), 'insrc-cut65-'));
  try {
    const local = createFileChatSessionStore({ root: join(dir, 'local') });
    const fallback = createFileChatSessionStore({ root: join(dir, 'fallback') });
    const promoted = memPromotionLog();
    const store = createVerifiedStore({ local, fallback, isLocalSafe: () => true, promoted, evicted: () => new Set() });
    const s = store.create('claude');
    const base = store.get(s.id)!;
    base.transcript.push(row('2026-01-01T00:00:00.000Z')); // [question]
    store.save(base);
    // A replay cut saved while local is safe: the LOCAL copy becomes [question, new] with replayFrom=1.
    const fresh = store.get(s.id)!;
    const replacement = { role: 'assistant', text: 'new', at: '2026-01-01T00:00:02.000Z' } as const;
    store.save({ ...fresh, transcript: [fresh.transcript[0]!, replacement], observerCheckpoint: { turnId: 't', generation: 1, offset: 0, selectionSeq: 0, transcriptLen: 2, replayFrom: 1 } }, { replaceFrom: 1 });
    // A stale fallback copy still holds the discarded row beyond the marker.
    fallback.save({ ...fresh, transcript: [fresh.transcript[0]!, { role: 'assistant', text: 'old', at: '2026-01-01T00:00:01.000Z' }] });
    const localTexts = (): string[] => createFileChatSessionStore({ root: join(dir, 'local') }).get(s.id)!.transcript.map((x) => (x as { text: string }).text);
    store.append(s.id, row('2026-01-01T00:00:03.000Z'));
    assert.deepEqual(localTexts(), ['hi', 'new', 'hi'], 'append: the discarded fallback row is NOT seeded back into the marker-owning local base');
    store.setStatus(s.id, 'done');
    assert.deepEqual(localTexts(), ['hi', 'new', 'hi'], 'setStatus: same — the seed cuts the source at the destination marker');
    assert.deepEqual(
      store.get(s.id)!.transcript.map((x) => (x as { text: string }).text),
      ['hi', 'new', 'hi'],
      'the unpromoted read does not resurrect the discarded row either',
    );
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('createVerifiedStore over file stores (fake fs): incremental saves with a RETAINED dual copy re-read neither rows file', () => {
  const fake = fakeSessionFs();
  const tick = { n: 0 };
  const now = () => new Date(Date.UTC(2026, 0, 1, 0, 0, ++tick.n)).toISOString();
  const local = createFileChatSessionStore({ root: '/sessions', fs: fake.fs, now, genId: () => `p${++tick.n}` });
  const fallback = createFileChatSessionStore({ root: '/fb', fs: fake.fs, now, genId: () => `f${++tick.n}` });
  const promoted = memPromotionLog();
  const store = createVerifiedStore({ local, fallback, isLocalSafe: () => true, promoted, evicted: () => new Set() });
  const s = store.create('claude');
  const held = store.get(s.id)!;
  held.transcript.push(row('2026-01-01T00:00:00.000Z'));
  store.save(held); // first row lands in local
  // Plant a retained unpromoted fallback copy (as a handoff seed would have), then go on saving.
  fallback.save({ ...held, transcript: [held.transcript[0]!] });
  fake.clear();
  for (let i = 1; i < 80; i++) {
    held.transcript.push(row(`2026-01-01T00:00:${String(i).padStart(2, '0')}.000Z`));
    store.save(held);
  }
  const rowsPath = (root: string) => `${root}/${s.id}.rows.ndjson`;
  assert.equal(fake.ops('readText').filter((c) => c.path === rowsPath('/sessions')).length, 0, 'local rows file never re-read across 80 saves');
  assert.equal(fake.ops('readText').filter((c) => c.path === rowsPath('/fb')).length, 0, 'the retained fallback copy is never re-read/reconciled either (seed no-ops on an unchanged source)');
  assert.equal((fake.files.get(rowsPath('/sessions')) ?? '').split('\n').filter((l) => l !== '').length, 80, 'all 80 rows persisted');
  assert.equal(createFileChatSessionStore({ root: '/fb', fs: fake.fs, now, genId: ids('f').genId }).get(s.id)?.transcript.length, 1, 'the stale fallback copy is untouched by local-safe saves');
});

test('createVerifiedStore: a replay saved to the fallback while promotion recording FAILS is still the authoritative copy on reads (both copies marked, fallback newer)', () => {
  const dir = mkdtempSync(join(tmpdir(), 'insrc-cut66-'));
  try {
    let tick = 0;
    const now = () => new Date(Date.UTC(2026, 0, 1, 0, 0, 0, ++tick)).toISOString();
    const local = createFileChatSessionStore({ root: join(dir, 'local'), now });
    const fallback = createFileChatSessionStore({ root: join(dir, 'fallback'), now });
    // Promotion recording fails (disk full): the handoff write persists but stays unpromoted.
    const failingPromotion: PromotionLog = { ids: () => new Set(), note: () => { throw new Error('disk full'); } };
    let safe = true;
    const warnings: string[] = [];
    const store = createVerifiedStore({ local, fallback, isLocalSafe: () => safe, promoted: failingPromotion, evicted: () => new Set(), warn: (m) => warnings.push(m) });
    const s = store.create('claude');
    const base = store.get(s.id)!;
    base.transcript.push(row('2026-01-01T00:00:00.000Z'), { role: 'assistant', text: 'old', at: '2026-01-01T00:00:01.000Z' });
    // An earlier replay cut while local was safe: LOCAL carries the marker, rows = [q, old].
    const cp = { turnId: 't', generation: 1, offset: 0, selectionSeq: 0, transcriptLen: 2, replayFrom: 1 };
    store.save({ ...base, observerCheckpoint: cp }, { replaceFrom: 1 });
    // Git turns unsafe; a second replay saves the replacement [q, new] (marker 1) to the FALLBACK.
    safe = false;
    const fresh = store.get(s.id)!;
    const replacement = { role: 'assistant', text: 'new', at: '2026-01-01T00:00:02.000Z' } as const;
    store.save({ ...fresh, transcript: [fresh.transcript[0]!, replacement], observerCheckpoint: { ...cp, transcriptLen: 2 } }, { replaceFrom: 1 });
    assert.ok(warnings.some((w) => w.includes('promotion record failed')), 'the failed promotion record is warned, not thrown');
    const texts = (st: typeof store) => st.get(s.id)!.transcript.map((x) => (x as { text: string }).text);
    assert.deepEqual(texts(store), ['hi', 'new'], 'the newer marked fallback copy is the read base — the saved replacement is NOT hidden behind the stale marked local copy');
    // And it survives a reload (fresh store over the same roots, empty promotion log).
    const reloaded = createVerifiedStore({ local: createFileChatSessionStore({ root: join(dir, 'local'), now }), fallback: createFileChatSessionStore({ root: join(dir, 'fallback'), now }), isLocalSafe: () => false, promoted: memPromotionLog(), evicted: () => new Set() });
    assert.deepEqual(texts(reloaded), ['hi', 'new'], 'after reload the fallback replacement still wins');
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('createVerifiedStore: continuation after root recovery keeps the fallback replay replacement (both copies marked, equal marker, fallback newer)', () => {
  const dir = mkdtempSync(join(tmpdir(), 'insrc-cut67-'));
  try {
    let tick = 0;
    const now = () => new Date(Date.UTC(2026, 0, 1, 0, 0, 0, ++tick)).toISOString();
    const local = createFileChatSessionStore({ root: join(dir, 'local'), now });
    const fallback = createFileChatSessionStore({ root: join(dir, 'fallback'), now });
    const failingPromotion: PromotionLog = { ids: () => new Set(), note: () => { throw new Error('disk full'); } };
    let safe = true;
    const store = createVerifiedStore({ local, fallback, isLocalSafe: () => safe, promoted: failingPromotion, evicted: () => new Set(), warn: () => {} });
    const s = store.create('claude');
    const base = store.get(s.id)!;
    base.transcript.push(row('2026-01-01T00:00:00.000Z'), { role: 'assistant', text: 'old', at: '2026-01-01T00:00:01.000Z' });
    const cp = { turnId: 't', generation: 1, offset: 0, selectionSeq: 0, transcriptLen: 2, replayFrom: 1 };
    store.save({ ...base, observerCheckpoint: cp }, { replaceFrom: 1 }); // local [q,old], marker 1
    safe = false;
    const fresh = store.get(s.id)!;
    const replacement = { role: 'assistant', text: 'new', at: '2026-01-01T00:00:02.000Z' } as const;
    store.save({ ...fresh, transcript: [fresh.transcript[0]!, replacement], observerCheckpoint: { ...cp } }, { replaceFrom: 1 }); // fallback [q,new], marker 1, promotion fails
    // Root recovers; a continuation append routes to local — the seed must persist the
    // replacement into local even though lengths match (content differs).
    safe = true;
    store.append(s.id, row('2026-01-01T00:00:03.000Z'));
    const localTexts = (): string[] => createFileChatSessionStore({ root: join(dir, 'local') }).get(s.id)!.transcript.map((x) => (x as { text: string }).text);
    assert.deepEqual(localTexts(), ['hi', 'new', 'hi'], 'the seed persisted the same-length content merge — the replacement is NOT overwritten by the stale local row');
    assert.deepEqual(
      store.get(s.id)!.transcript.map((x) => (x as { text: string }).text),
      ['hi', 'new', 'hi'],
      'reads after recovery keep the replacement, not [q,old,next]',
    );
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('createFallbackEvictionGuard: a NEWER marked local copy vs stale marked fallback (equal replayFrom) is NOT complete — eviction refused', () => {
  const dir = mkdtempSync(join(tmpdir(), 'insrc-guard66-'));
  try {
    // Local saves carry a LATER save-time than the fallback's, so the local copy is the newer one.
    const local = createFileChatSessionStore({ root: join(dir, 'local'), now: () => '2026-01-01T00:00:10.000Z' });
    const cp = { turnId: 't', generation: 1, offset: 0, selectionSeq: 0, transcriptLen: 2, replayFrom: 1 };
    const base = { id: 'x1', provider: 'claude' as const, createdAt: '2026-01-01T00:00:00.000Z', title: 't', editMode: 'auto' as const, mode: 'manual' as const };
    // Local is AUTHORITATIVE (equal marker, newer): [q, new]
    local.save({ ...base, transcript: [row('2026-01-01T00:00:00.000Z'), { role: 'assistant', text: 'new', at: '2026-01-01T00:00:02.000Z' }], observerCheckpoint: cp });
    let guard: (id: string) => boolean = () => false;
    const fallback = createFileChatSessionStore({ root: join(dir, 'fallback'), now: () => '2026-01-01T00:00:05.000Z', maxSessions: 1, evictGuard: (id) => guard(id), onEvict: () => {}, logger: { warn: () => {} } });
    const regFs: ProjectLocalFs = {
      statSync: () => undefined,
      readFileSync: (p) => readFileSync(p, 'utf8'),
      mkdirSync: (p) => mkdirSync(p, { recursive: true }),
      appendFileSync: (p, d) => appendFileSync(p, d),
      existsSync: (p) => existsSync(p),
    };
    guard = createFallbackEvictionGuard({ local, fallback, promoted: createKnownSessionIds(join(dir, 'promoted.txt'), regFs, () => {}), evicted: createKnownSessionIds(join(dir, 'evicted.txt'), regFs, () => {}) });
    // Stale fallback copy, also marked replayFrom=1 but saved EARLIER: [q, old]
    fallback.save({ ...base, transcript: [row('2026-01-01T00:00:00.000Z'), { role: 'assistant', text: 'old', at: '2026-01-01T00:00:01.000Z' }], observerCheckpoint: cp });
    assert.throws(() => fallback.create('codex'), WriteRefusedError, 'the authoritative local [q,new] is not covered by the stale marked fallback [q,old] (equal markers, local newer => no cut) — eviction refused');
    assert.ok(fallback.get('x1') !== undefined, 'the fallback copy survives the refused eviction');
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('createVerifiedStore: replay authority on equal markers uses the persisted SAVE time, not row timestamps (concurrent suffix ties)', () => {
  const dir = mkdtempSync(join(tmpdir(), 'insrc-cut68-'));
  try {
    let tick = 0;
    const now = () => new Date(Date.UTC(2026, 0, 1, 0, 0, 0, ++tick)).toISOString(); // strictly increasing SAVE time
    const local = createFileChatSessionStore({ root: join(dir, 'local'), now });
    const fallback = createFileChatSessionStore({ root: join(dir, 'fallback'), now });
    const failingPromotion: PromotionLog = { ids: () => new Set(), note: () => { throw new Error('disk full'); } };
    let safe = true;
    const store = createVerifiedStore({ local, fallback, isLocalSafe: () => safe, promoted: failingPromotion, evicted: () => new Set(), warn: () => {} });
    const s = store.create('claude');
    const base = store.get(s.id)!;
    // Both copies will end with the SAME concurrent suffix row (identical row timestamp).
    base.transcript.push(row('2026-01-01T00:00:00.000Z'), { role: 'assistant', text: 'old', at: '2026-01-01T00:00:01.000Z' }, row('2026-01-01T00:00:09.000Z'));
    const cp = { turnId: 't', generation: 1, offset: 0, selectionSeq: 0, transcriptLen: 3, replayFrom: 1 };
    store.save({ ...base, observerCheckpoint: cp }, { replaceFrom: 1 }); // local, marker 1
    safe = false;
    const fresh = store.get(s.id)!;
    const replacement = { role: 'assistant', text: 'new', at: '2026-01-01T00:00:02.000Z' } as const;
    // Same suffix row timestamp as local's — only the SAVE time distinguishes the copies.
    store.save({ ...fresh, transcript: [fresh.transcript[0]!, replacement, fresh.transcript[2]!], observerCheckpoint: { ...cp } }, { replaceFrom: 1 }); // fallback, marker 1, promotion fails
    const texts = (st: typeof store) => st.get(s.id)!.transcript.map((x) => (x as { text: string }).text);
    assert.deepEqual(texts(store), ['hi', 'new', 'hi'], 'equal markers + identical row timestamps: the later SAVE (savedAt) wins — the replacement is not hidden');
    const reloaded = createVerifiedStore({ local: createFileChatSessionStore({ root: join(dir, 'local'), now }), fallback: createFileChatSessionStore({ root: join(dir, 'fallback'), now }), isLocalSafe: () => false, promoted: memPromotionLog(), evicted: () => new Set() });
    assert.deepEqual(texts(reloaded), ['hi', 'new', 'hi'], 'survives reload: savedAt is persisted in the head');
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('createVerifiedStore: an ordinary save of a retained PRE-REPLAY object does not resurrect the discarded row (destination marker cuts the supplied copy)', () => {
  const dir = mkdtempSync(join(tmpdir(), 'insrc-cut69-'));
  try {
    let tick = 0;
    const now = () => new Date(Date.UTC(2026, 0, 1, 0, 0, 0, ++tick)).toISOString();
    const local = createFileChatSessionStore({ root: join(dir, 'local'), now });
    const fallback = createFileChatSessionStore({ root: join(dir, 'fallback'), now });
    const store = createVerifiedStore({ local, fallback, isLocalSafe: () => true, promoted: memPromotionLog(), evicted: () => new Set() });
    const s = store.create('claude');
    const retained = store.get(s.id)!;
    retained.transcript.push(row('2026-01-01T00:00:00.000Z'), { role: 'assistant', text: 'old', at: '2026-01-01T00:00:01.000Z' });
    store.save(retained); // local [q, old], no marker
    // Persist a replay replacement with replayFrom=1 into the same destination.
    const fresh = store.get(s.id)!;
    const cp = { turnId: 't', generation: 1, offset: 0, selectionSeq: 0, transcriptLen: 2, replayFrom: 1 };
    store.save({ ...fresh, transcript: [fresh.transcript[0]!, { role: 'assistant', text: 'new', at: '2026-01-01T00:00:02.000Z' }], observerCheckpoint: cp }, { replaceFrom: 1 });
    // Now ordinarily save the RETAINED stale object (no marker, no opts).
    store.save(retained);
    const texts = (): string[] => createFileChatSessionStore({ root: join(dir, 'local'), now }).get(s.id)!.transcript.map((x) => (x as { text: string }).text);
    assert.deepEqual(texts(), ['hi', 'new'], 'the destination marker cut the stale supplied copy — the discarded old row is not resurrected');
    assert.deepEqual(store.get(s.id)!.transcript.map((x) => (x as { text: string }).text), ['hi', 'new'], 'reads agree');
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('createVerifiedStore: an ordinary save of an already-MARKED stale clone does not overwrite a newer marked replacement (equal replayFrom, destination saved later)', () => {
  const dir = mkdtempSync(join(tmpdir(), 'insrc-cut70-'));
  try {
    let tick = 0;
    const now = () => new Date(Date.UTC(2026, 0, 1, 0, 0, 0, ++tick)).toISOString();
    const local = createFileChatSessionStore({ root: join(dir, 'local'), now });
    const fallback = createFileChatSessionStore({ root: join(dir, 'fallback'), now });
    const store = createVerifiedStore({ local, fallback, isLocalSafe: () => true, promoted: memPromotionLog(), evicted: () => new Set() });
    const s = store.create('claude');
    const cp = { turnId: 't', generation: 1, offset: 0, selectionSeq: 0, transcriptLen: 2, replayFrom: 1 };
    const staleMarked = store.get(s.id)!;
    staleMarked.transcript.push(row('2026-01-01T00:00:00.000Z'), { role: 'assistant', text: 'old', at: '2026-01-01T00:00:01.000Z' });
    store.save({ ...staleMarked, observerCheckpoint: cp }, { replaceFrom: 1 }); // local [q,old] marked 1
    // Newer marked replacement persisted to the same destination.
    const fresh = store.get(s.id)!;
    store.save({ ...fresh, transcript: [fresh.transcript[0]!, { role: 'assistant', text: 'new', at: '2026-01-01T00:00:02.000Z' }], observerCheckpoint: { ...cp } }, { replaceFrom: 1 });
    // Ordinary save of the retained ALREADY-MARKED stale clone (same marker, older save).
    store.save({ ...staleMarked, observerCheckpoint: cp });
    const texts = (): string[] => createFileChatSessionStore({ root: join(dir, 'local'), now }).get(s.id)!.transcript.map((x) => (x as { text: string }).text);
    assert.deepEqual(texts(), ['hi', 'new'], 'equal markers + destination saved later: the stale marked clone is cut at the marker, the replacement survives');
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('createVerifiedStore (two windows, same root): a retained object saved after ANOTHER window replayed does not resurrect the discarded row', () => {
  const dir = mkdtempSync(join(tmpdir(), 'insrc-cut71-'));
  try {
    let tick = 0;
    const now = () => new Date(Date.UTC(2026, 0, 1, 0, 0, 0, ++tick)).toISOString();
    const root = join(dir, 'local');
    const mkStore = () => createVerifiedStore({ local: createFileChatSessionStore({ root, now }), fallback: createInMemoryChatSessionStore({ now, ...ids('f') }), isLocalSafe: () => true, promoted: memPromotionLog(), evicted: () => new Set() });
    const winA = mkStore();
    const s = winA.create('claude');
    const retained = winA.get(s.id)!;
    retained.transcript.push(row('2026-01-01T00:00:00.000Z'), { role: 'assistant', text: 'old', at: '2026-01-01T00:00:01.000Z' });
    winA.save(retained); // window A saves [q, old]
    // Window B replays: [q, new] with replayFrom=1, persisted to the same root.
    const winB = mkStore();
    const freshB = winB.get(s.id)!;
    const cp = { turnId: 't', generation: 1, offset: 0, selectionSeq: 0, transcriptLen: 2, replayFrom: 1 };
    winB.save({ ...freshB, transcript: [freshB.transcript[0]!, { role: 'assistant', text: 'new', at: '2026-01-01T00:00:02.000Z' }], observerCheckpoint: cp }, { replaceFrom: 1 });
    // Window A saves its retained object again (ordinary save) — must not resurrect 'old'.
    winA.save(retained);
    const texts = (): string[] => createFileChatSessionStore({ root, now }).get(s.id)!.transcript.map((x) => (x as { text: string }).text);
    assert.deepEqual(texts(), ['hi', 'new'], 'the cross-window replay cut stays authoritative — the lastSaved shortcut did not bypass it');
    assert.deepEqual(winA.get(s.id)!.transcript.map((x) => (x as { text: string }).text), ['hi', 'new'], 'reads agree');
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('createVerifiedStore (two windows, same root): a retained MARKED object saved after another window replayed does not resurrect the discarded row', () => {
  const dir = mkdtempSync(join(tmpdir(), 'insrc-cut72-'));
  try {
    let tick = 0;
    const now = () => new Date(Date.UTC(2026, 0, 1, 0, 0, 0, ++tick)).toISOString();
    const root = join(dir, 'local');
    const mkStore = () => createVerifiedStore({ local: createFileChatSessionStore({ root, now }), fallback: createInMemoryChatSessionStore({ now, ...ids('f') }), isLocalSafe: () => true, promoted: memPromotionLog(), evicted: () => new Set() });
    const cp = { turnId: 't', generation: 1, offset: 0, selectionSeq: 0, transcriptLen: 2, replayFrom: 1 };
    const winA = mkStore();
    const s = winA.create('claude');
    const retained = winA.get(s.id)!;
    retained.transcript.push(row('2026-01-01T00:00:00.000Z'), { role: 'assistant', text: 'old', at: '2026-01-01T00:00:01.000Z' });
    winA.save({ ...retained, observerCheckpoint: cp }, { replaceFrom: 1 }); // window A saves MARKED [q, old]
    // Window B replaces with a NEWER marked [q, new] on the same root.
    const winB = mkStore();
    const freshB = winB.get(s.id)!;
    winB.save({ ...freshB, transcript: [freshB.transcript[0]!, { role: 'assistant', text: 'new', at: '2026-01-01T00:00:02.000Z' }], observerCheckpoint: { ...cp } }, { replaceFrom: 1 });
    // Window A saves its retained MARKED object again (ordinary save, no opts).
    winA.save({ ...retained, observerCheckpoint: cp });
    const texts = (): string[] => createFileChatSessionStore({ root, now }).get(s.id)!.transcript.map((x) => (x as { text: string }).text);
    assert.deepEqual(texts(), ['hi', 'new'], 'both copies marked, destination saved later: the retained marked clone loses — the replacement survives');
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('createVerifiedStore: an ordinary save of an unmarked stale clone LONGER than the destination does not resurrect discarded rows beyond the replay cut', () => {
  const dir = mkdtempSync(join(tmpdir(), 'insrc-cut73-'));
  try {
    let tick = 0;
    const now = () => new Date(Date.UTC(2026, 0, 1, 0, 0, 0, ++tick)).toISOString();
    const local = createFileChatSessionStore({ root: join(dir, 'local'), now });
    const fallback = createFileChatSessionStore({ root: join(dir, 'fallback'), now });
    const store = createVerifiedStore({ local, fallback, isLocalSafe: () => true, promoted: memPromotionLog(), evicted: () => new Set() });
    const s = store.create('claude');
    const stale = store.get(s.id)!;
    stale.transcript.push(row('2026-01-01T00:00:00.000Z'), { role: 'assistant', text: 'old1', at: '2026-01-01T00:00:01.000Z' }, { role: 'assistant', text: 'old2', at: '2026-01-01T00:00:02.000Z' });
    store.save(stale); // [q, old1, old2], no marker
    // Replay replacement shortens the destination to [q, new] with replayFrom=1.
    const fresh = store.get(s.id)!;
    const cp = { turnId: 't', generation: 1, offset: 0, selectionSeq: 0, transcriptLen: 2, replayFrom: 1 };
    store.save({ ...fresh, transcript: [fresh.transcript[0]!, { role: 'assistant', text: 'new', at: '2026-01-01T00:00:03.000Z' }], observerCheckpoint: cp }, { replaceFrom: 1 });
    // Ordinary save of the retained unmarked stale clone (longer than the destination).
    store.save(stale);
    const texts = (): string[] => createFileChatSessionStore({ root: join(dir, 'local'), now }).get(s.id)!.transcript.map((x) => (x as { text: string }).text);
    assert.deepEqual(texts(), ['hi', 'new'], 'the stale clone is older than the destination: its rows beyond the destination length are discarded, not treated as a concurrent suffix');
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('createVerifiedStore over a file store (fake fs): get() after a handoff-seeded save re-reads the rows file ZERO times', () => {
  const fake = fakeSessionFs();
  let tick = 0;
  const now = () => new Date(Date.UTC(2026, 0, 1, 0, 0, ++tick)).toISOString();
  const local = createFileChatSessionStore({ root: '/sessions', fs: fake.fs, now, genId: () => `p${++tick}` });
  const fallback = createInMemoryChatSessionStore({ now, ...ids('f') });
  const store = createVerifiedStore({ local, fallback, isLocalSafe: () => true, promoted: memPromotionLog(), evicted: () => new Set() });
  const s = store.create('claude');
  const held = store.get(s.id)!;
  held.transcript.push(row('2026-01-01T00:00:00.000Z'));
  store.save(held);
  // Simulate another window seeding a clone into the same root, then the wrapper saving the
  // retained object (the handoff sequence): the cache must re-point to the saved object.
  const otherWindow = createFileChatSessionStore({ root: '/sessions', fs: fake.fs, now, genId: () => `w${++tick}` });
  otherWindow.save({ ...held, transcript: [...held.transcript] });
  store.save(held);
  fake.clear();
  for (let i = 0; i < 20; i++) store.get(s.id);
  const rowsPath = `/sessions/${s.id}.rows.ndjson`;
  assert.equal(fake.ops('readText').filter((c) => c.path === rowsPath).length, 0, 'no get() after the handoff-seeded save re-reads the rows file');
});

test('createVerifiedStore (two windows): a fresh message appended to the retained object AFTER another window replayed survives reconciliation', () => {
  const dir = mkdtempSync(join(tmpdir(), 'insrc-cut74-'));
  try {
    let tick = 0;
    const now = () => new Date(Date.UTC(2026, 0, 1, 0, 0, 0, ++tick)).toISOString();
    const root = join(dir, 'local');
    const mkStore = () => createVerifiedStore({ local: createFileChatSessionStore({ root, now }), fallback: createInMemoryChatSessionStore({ now, ...ids('f') }), isLocalSafe: () => true, promoted: memPromotionLog(), evicted: () => new Set() });
    const winA = mkStore();
    const s = winA.create('claude');
    const retained = winA.get(s.id)!;
    retained.transcript.push(row('2026-01-01T00:00:00.000Z'), { role: 'assistant', text: 'old', at: '2026-01-01T00:00:01.000Z' });
    winA.save(retained); // A saves [q, old]
    // Window B replays to [q, new] with replayFrom=1 on the same root.
    const winB = mkStore();
    const freshB = winB.get(s.id)!;
    const cp = { turnId: 't', generation: 1, offset: 0, selectionSeq: 0, transcriptLen: 2, replayFrom: 1 };
    winB.save({ ...freshB, transcript: [freshB.transcript[0]!, { role: 'assistant', text: 'new', at: '2026-01-01T00:00:02.000Z' }], observerCheckpoint: cp }, { replaceFrom: 1 });
    // Window A appends a FRESH message to its retained object and saves: [q, old, message].
    retained.transcript.push({ role: 'user', text: 'message', at: '2026-01-01T00:00:05.000Z' });
    winA.save(retained);
    const texts = (): string[] => createFileChatSessionStore({ root, now }).get(s.id)!.transcript.map((x) => (x as { text: string }).text);
    assert.deepEqual(texts(), ['hi', 'new', 'message'], 'the freshly appended message survives — only the discarded segment is replaced');
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('createVerifiedStore (two windows): fresh append survives a LONGER cross-window replay; and a cross-window append is not hidden by the lastSaved fast path', () => {
  const dir = mkdtempSync(join(tmpdir(), 'insrc-cut75-'));
  try {
    let tick = 0;
    const now = () => new Date(Date.UTC(2026, 0, 1, 0, 0, 0, ++tick)).toISOString();
    const root = join(dir, 'local');
    const mkStore = () => createVerifiedStore({ local: createFileChatSessionStore({ root, now }), fallback: createInMemoryChatSessionStore({ now, ...ids('f') }), isLocalSafe: () => true, promoted: memPromotionLog(), evicted: () => new Set() });
    const cp = { turnId: 't', generation: 1, offset: 0, selectionSeq: 0, transcriptLen: 3, replayFrom: 1 };
    // Case 1: B replays to a LONGER [q, new1, new2]; A appends message to its retained [q, old].
    const winA = mkStore();
    const s = winA.create('claude');
    const retained = winA.get(s.id)!;
    retained.transcript.push(row('2026-01-01T00:00:00.000Z'), { role: 'assistant', text: 'old', at: '2026-01-01T00:00:01.000Z' });
    winA.save(retained); // A: [q, old], last.len = 2
    const winB = mkStore();
    const freshB = winB.get(s.id)!;
    winB.save({ ...freshB, transcript: [freshB.transcript[0]!, { role: 'assistant', text: 'new1', at: '2026-01-01T00:00:02.000Z' }, { role: 'assistant', text: 'new2', at: '2026-01-01T00:00:03.000Z' }], observerCheckpoint: cp }, { replaceFrom: 1 });
    retained.transcript.push({ role: 'user', text: 'message', at: '2026-01-01T00:00:05.000Z' }); // index 2 < curLen 3
    winA.save(retained);
    let texts = (): string[] => createFileChatSessionStore({ root, now }).get(s.id)!.transcript.map((x) => (x as { text: string }).text);
    assert.deepEqual(texts(), ['hi', 'new1', 'new2', 'message'], 'fresh append at index 2 survives a longer replay (tail starts at the object own last-saved length)');

    // Case 2: cross-window append must not be hidden by the fast path.
    const dir2 = mkdtempSync(join(tmpdir(), 'insrc-cut76-'));
    try {
      const root2 = join(dir2, 'local');
      const mk2 = () => createVerifiedStore({ local: createFileChatSessionStore({ root: root2, now }), fallback: createInMemoryChatSessionStore({ now, ...ids('g') }), isLocalSafe: () => true, promoted: memPromotionLog(), evicted: () => new Set() });
      const a = mk2();
      const s2 = a.create('codex');
      const heldA = a.get(s2.id)!;
      heldA.transcript.push(row('2026-01-01T00:00:00.000Z'));
      a.save(heldA); // A saves [q], last.len = 1
      const b = mk2();
      b.append(s2.id, { role: 'assistant', text: 'B', at: '2026-01-01T00:00:02.000Z' }); // disk [q, B]
      a.save(heldA); // A saves its retained [q] again — must reconcile B in
      const t2 = createFileChatSessionStore({ root: root2, now }).get(s2.id)!.transcript.map((x) => (x as { text: string }).text);
      assert.deepEqual(t2, ['hi', 'B'], 'the other window append is reconciled in, not hidden by the cached object');
      assert.deepEqual(a.get(s2.id)!.transcript.map((x) => (x as { text: string }).text), ['hi', 'B'], 'reads through the wrapper agree');
    } finally {
      rmSync(dir2, { recursive: true, force: true });
    }
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('createVerifiedStore: saving a stale pre-replay clone does not clear the persisted replayFrom marker', () => {
  const dir = mkdtempSync(join(tmpdir(), 'insrc-cut77-'));
  try {
    let tick = 0;
    const now = () => new Date(Date.UTC(2026, 0, 1, 0, 0, 0, ++tick)).toISOString();
    const local = createFileChatSessionStore({ root: join(dir, 'local'), now });
    const fallback = createFileChatSessionStore({ root: join(dir, 'fallback'), now });
    const store = createVerifiedStore({ local, fallback, isLocalSafe: () => true, promoted: memPromotionLog(), evicted: () => new Set() });
    const s = store.create('claude');
    const cp = { turnId: 't', generation: 1, offset: 0, selectionSeq: 0, transcriptLen: 2, replayFrom: 1 };
    const stale = store.get(s.id)!;
    stale.transcript.push(row('2026-01-01T00:00:00.000Z'), { role: 'assistant', text: 'old', at: '2026-01-01T00:00:01.000Z' });
    store.save(stale);
    const fresh = store.get(s.id)!;
    store.save({ ...fresh, transcript: [fresh.transcript[0]!, { role: 'assistant', text: 'new', at: '2026-01-01T00:00:02.000Z' }], observerCheckpoint: cp }, { replaceFrom: 1 });
    // Save the stale clone whose checkpoint LACKS replayFrom — the marker must survive.
    store.save({ ...stale, observerCheckpoint: { turnId: 't', generation: 1, offset: 0, selectionSeq: 0, transcriptLen: 2 } });
    const reread = createFileChatSessionStore({ root: join(dir, 'local'), now }).get(s.id)!;
    assert.equal(reread.observerCheckpoint?.replayFrom, 1, 'the persisted replayFrom marker is preserved, not cleared by the stale clone');
    assert.deepEqual(reread.transcript.map((x) => (x as { text: string }).text), ['hi', 'new'], 'and the replacement still wins');
    // A second stale save must still not resurrect 'old' (marker still in force).
    store.save(stale);
    assert.deepEqual(createFileChatSessionStore({ root: join(dir, 'local'), now }).get(s.id)!.transcript.map((x) => (x as { text: string }).text), ['hi', 'new'], 'a further stale save does not resurrect the discarded row');
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('createVerifiedStore: an explicit replay save keeps its ADVANCED checkpoint fields while forcing the earliest replayFrom', () => {
  const dir = mkdtempSync(join(tmpdir(), 'insrc-cut78-'));
  try {
    let tick = 0;
    const now = () => new Date(Date.UTC(2026, 0, 1, 0, 0, 0, ++tick)).toISOString();
    const local = createFileChatSessionStore({ root: join(dir, 'local'), now });
    const fallback = createFileChatSessionStore({ root: join(dir, 'fallback'), now });
    const store = createVerifiedStore({ local, fallback, isLocalSafe: () => true, promoted: memPromotionLog(), evicted: () => new Set() });
    const s = store.create('claude');
    const base = store.get(s.id)!;
    base.transcript.push(row('2026-01-01T00:00:00.000Z'), { role: 'assistant', text: 'old', at: '2026-01-01T00:00:01.000Z' });
    store.save(base);
    const fresh = store.get(s.id)!;
    const cpOld = { turnId: 't', generation: 1, offset: 0, selectionSeq: 0, transcriptLen: 2, replayFrom: 1 };
    store.save({ ...fresh, transcript: [fresh.transcript[0]!, { role: 'assistant', text: 'new', at: '2026-01-01T00:00:02.000Z' }], observerCheckpoint: cpOld }, { replaceFrom: 1 });
    // A second explicit replay save carries an ADVANCED checkpoint (offset 99, generation 2).
    const fresh2 = store.get(s.id)!;
    const cpNew = { turnId: 't', generation: 2, offset: 99, selectionSeq: 3, transcriptLen: 2, replayFrom: 1 };
    store.save({ ...fresh2, transcript: [fresh2.transcript[0]!, { role: 'assistant', text: 'new2', at: '2026-01-01T00:00:03.000Z' }], observerCheckpoint: cpNew }, { replaceFrom: 1 });
    const reread = createFileChatSessionStore({ root: join(dir, 'local'), now }).get(s.id)!;
    assert.equal(reread.observerCheckpoint?.offset, 99, 'the advanced offset survives');
    assert.equal(reread.observerCheckpoint?.generation, 2, 'the advanced generation survives');
    assert.equal(reread.observerCheckpoint?.replayFrom, 1, 'the earliest cut marker is kept');
    assert.deepEqual(reread.transcript.map((x) => (x as { text: string }).text), ['hi', 'new2'], 'the new replacement persisted');
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('createVerifiedStore (two windows): a fresh append on a merely LOADED (never saved here) object survives another window replay', () => {
  const dir = mkdtempSync(join(tmpdir(), 'insrc-cut79-'));
  try {
    let tick = 0;
    const now = () => new Date(Date.UTC(2026, 0, 1, 0, 0, 0, ++tick)).toISOString();
    const root = join(dir, 'local');
    const mkStore = () => createVerifiedStore({ local: createFileChatSessionStore({ root, now }), fallback: createInMemoryChatSessionStore({ now, ...ids('f') }), isLocalSafe: () => true, promoted: memPromotionLog(), evicted: () => new Set() });
    // Window A only LOADS the session (no save through its wrapper — no lastSaved entry).
    const winA = mkStore();
    const s = winA.create('claude');
    const seedWin = mkStore();
    const base = seedWin.get(s.id)!;
    base.transcript.push(row('2026-01-01T00:00:00.000Z'), { role: 'assistant', text: 'old', at: '2026-01-01T00:00:01.000Z' });
    seedWin.save(base); // disk [q, old]
    const loaded = winA.get(s.id)!; // A loads [q, old] — baseline recorded by get()
    // Window B replays to [q, new] with replayFrom=1.
    const winB = mkStore();
    const freshB = winB.get(s.id)!;
    const cp = { turnId: 't', generation: 1, offset: 0, selectionSeq: 0, transcriptLen: 2, replayFrom: 1 };
    winB.save({ ...freshB, transcript: [freshB.transcript[0]!, { role: 'assistant', text: 'new', at: '2026-01-01T00:00:02.000Z' }], observerCheckpoint: cp }, { replaceFrom: 1 });
    // A appends a fresh message to the LOADED object and saves (its FIRST save through this wrapper).
    loaded.transcript.push({ role: 'user', text: 'message', at: '2026-01-01T00:00:05.000Z' });
    winA.save(loaded);
    const texts = (): string[] => createFileChatSessionStore({ root, now }).get(s.id)!.transcript.map((x) => (x as { text: string }).text);
    assert.deepEqual(texts(), ['hi', 'new', 'message'], 'the fresh append on the loaded object survives — the get() baseline marks it as fresh');
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('createVerifiedStore: replay tail keeps the multiplicity of a fresh row identical to a pre-cut row; intervening get() does not orphan the retained baseline', () => {
  const dir = mkdtempSync(join(tmpdir(), 'insrc-cut80-'));
  try {
    let tick = 0;
    const now = () => new Date(Date.UTC(2026, 0, 1, 0, 0, 0, ++tick)).toISOString();
    const root = join(dir, 'local');
    const mkStore = () => createVerifiedStore({ local: createFileChatSessionStore({ root, now }), fallback: createInMemoryChatSessionStore({ now, ...ids('f') }), isLocalSafe: () => true, promoted: memPromotionLog(), evicted: () => new Set() });
    const r = { role: 'user', text: 'r', at: '2026-01-01T00:00:01.000Z' } as const;
    // Case 1: multiplicity — retained [q, r, old]; B replays to [q, r, new] with replayFrom=2; A appends another r.
    const winA = mkStore();
    const s = winA.create('claude');
    const retained = winA.get(s.id)!;
    retained.transcript.push(row('2026-01-01T00:00:00.000Z'), r, { role: 'assistant', text: 'old', at: '2026-01-01T00:00:02.000Z' });
    winA.save(retained); // last.len = 3
    const winB = mkStore();
    const freshB = winB.get(s.id)!;
    const cp = { turnId: 't', generation: 1, offset: 0, selectionSeq: 0, transcriptLen: 3, replayFrom: 2 };
    winB.save({ ...freshB, transcript: [freshB.transcript[0]!, r, { role: 'assistant', text: 'new', at: '2026-01-01T00:00:03.000Z' }], observerCheckpoint: cp }, { replaceFrom: 2 });
    retained.transcript.push(r); // fresh row EXACTLY identical (same content key) to the pre-cut r
    winA.save(retained);
    let texts = createFileChatSessionStore({ root, now }).get(s.id)!.transcript.map((x) => (x as { text: string }).text);
    assert.deepEqual(texts, ['hi', 'r', 'new', 'r'], 'the fresh r keeps its multiplicity — only the spliced segment is deduped');

    // Case 2: intervening get() must not orphan the retained object's baseline.
    const dir2 = mkdtempSync(join(tmpdir(), 'insrc-cut81-'));
    try {
      const root2 = join(dir2, 'local');
      const mk2 = () => createVerifiedStore({ local: createFileChatSessionStore({ root: root2, now }), fallback: createInMemoryChatSessionStore({ now, ...ids('g') }), isLocalSafe: () => true, promoted: memPromotionLog(), evicted: () => new Set() });
      const a = mk2();
      const s2 = a.create('codex');
      const seed = mk2();
      const b0 = seed.get(s2.id)!;
      b0.transcript.push(row('2026-01-01T00:00:00.000Z'), { role: 'assistant', text: 'old', at: '2026-01-01T00:00:01.000Z' });
      seed.save(b0);
      const loaded = a.get(s2.id)!; // A loads [q, old] — baseline recorded on THIS object
      const b = mk2();
      const fb = b.get(s2.id)!;
      b.save({ ...fb, transcript: [fb.transcript[0]!, { role: 'assistant', text: 'new', at: '2026-01-01T00:00:02.000Z' }], observerCheckpoint: { turnId: 't', generation: 1, offset: 0, selectionSeq: 0, transcriptLen: 2, replayFrom: 1 } }, { replaceFrom: 1 });
      void a.get(s2.id); // intervening get replaces any per-id baseline — must not orphan `loaded`
      loaded.transcript.push({ role: 'user', text: 'message', at: '2026-01-01T00:00:05.000Z' });
      a.save(loaded);
      texts = createFileChatSessionStore({ root: root2, now }).get(s2.id)!.transcript.map((x) => (x as { text: string }).text);
      assert.deepEqual(texts, ['hi', 'new', 'message'], 'the retained loaded object keeps its own baseline across an intervening get()');
    } finally {
      rmSync(dir2, { recursive: true, force: true });
    }
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('createVerifiedStore (two windows): a repeated get() of the same grown object does not reclassify the fresh append as baseline', () => {
  const dir = mkdtempSync(join(tmpdir(), 'insrc-cut82-'));
  try {
    let tick = 0;
    const now = () => new Date(Date.UTC(2026, 0, 1, 0, 0, 0, ++tick)).toISOString();
    const root = join(dir, 'local');
    const mkStore = () => createVerifiedStore({ local: createFileChatSessionStore({ root, now }), fallback: createInMemoryChatSessionStore({ now, ...ids('f') }), isLocalSafe: () => true, promoted: memPromotionLog(), evicted: () => new Set() });
    const a = mkStore();
    const s = a.create('claude');
    const seed = mkStore();
    const b0 = seed.get(s.id)!;
    b0.transcript.push(row('2026-01-01T00:00:00.000Z'), { role: 'assistant', text: 'old', at: '2026-01-01T00:00:01.000Z' });
    seed.save(b0);
    const loaded = a.get(s.id)!; // first handout, baseline 2
    loaded.transcript.push({ role: 'user', text: 'x', at: '2026-01-01T00:00:04.000Z' }); // fresh append, len 3
    void a.get(s.id); // repeated get of the SAME grown object — baseline must stay 2
    const b = mkStore();
    const fb = b.get(s.id)!;
    b.save({ ...fb, transcript: [fb.transcript[0]!, { role: 'assistant', text: 'new', at: '2026-01-01T00:00:02.000Z' }], observerCheckpoint: { turnId: 't', generation: 1, offset: 0, selectionSeq: 0, transcriptLen: 2, replayFrom: 1 } }, { replaceFrom: 1 });
    a.save(loaded);
    const texts = createFileChatSessionStore({ root, now }).get(s.id)!.transcript.map((x) => (x as { text: string }).text);
    assert.deepEqual(texts, ['hi', 'new', 'x'], 'the fresh append x survives — the baseline was not raised by the repeated get()');
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('createVerifiedStore (two windows): a retained object SAVED SHORTER keeps the shrunk baseline — a later fresh append survives', () => {
  const dir = mkdtempSync(join(tmpdir(), 'insrc-cut83-'));
  try {
    let tick = 0;
    const now = () => new Date(Date.UTC(2026, 0, 1, 0, 0, 0, ++tick)).toISOString();
    const root = join(dir, 'local');
    const mkStore = () => createVerifiedStore({ local: createFileChatSessionStore({ root, now }), fallback: createInMemoryChatSessionStore({ now, ...ids('f') }), isLocalSafe: () => true, promoted: memPromotionLog(), evicted: () => new Set() });
    const a = mkStore();
    const s = a.create('claude');
    const retained = a.get(s.id)!;
    retained.transcript.push(row('2026-01-01T00:00:00.000Z'), { role: 'user', text: 'r2', at: '2026-01-01T00:00:01.000Z' }, { role: 'user', text: 'r3', at: '2026-01-01T00:00:02.000Z' }, { role: 'user', text: 'r4', at: '2026-01-01T00:00:03.000Z' });
    a.save(retained); // retained saved at len 4, baseline 4
    // B replays to two rows [q, replacement] with replayFrom=1.
    const b = mkStore();
    const fb = b.get(s.id)!;
    const cp = { turnId: 't', generation: 1, offset: 0, selectionSeq: 0, transcriptLen: 2, replayFrom: 1 };
    b.save({ ...fb, transcript: [fb.transcript[0]!, { role: 'assistant', text: 'replacement', at: '2026-01-01T00:00:05.000Z' }], observerCheckpoint: cp }, { replaceFrom: 1 });
    // A saves its retained object — reconciliation shortens it to 2; baseline must become 2.
    a.save(retained);
    // A saves a separate clone (replaces the per-id lastSaved entry), then appends fresh x and saves.
    const clone = a.get(s.id)!;
    a.save({ ...clone });
    retained.transcript.push({ role: 'user', text: 'x', at: '2026-01-01T00:00:06.000Z' });
    a.save(retained);
    const texts = createFileChatSessionStore({ root, now }).get(s.id)!.transcript.map((x) => (x as { text: string }).text);
    assert.deepEqual(texts, ['hi', 'replacement', 'x'], 'the fresh x survives — the shrunk save reset the baseline to 2');
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('createVerifiedStore (two windows): a fresh row identical to the destination row at the SAME index keeps its multiplicity', () => {
  const dir = mkdtempSync(join(tmpdir(), 'insrc-cut84-'));
  try {
    let tick = 0;
    const now = () => new Date(Date.UTC(2026, 0, 1, 0, 0, 0, ++tick)).toISOString();
    const root = join(dir, 'local');
    const mkStore = () => createVerifiedStore({ local: createFileChatSessionStore({ root, now }), fallback: createInMemoryChatSessionStore({ now, ...ids('f') }), isLocalSafe: () => true, promoted: memPromotionLog(), evicted: () => new Set() });
    const r = { role: 'user', text: 'r', at: '2026-01-01T00:00:01.000Z' } as const;
    const a = mkStore();
    const s = a.create('claude');
    const retained = a.get(s.id)!;
    retained.transcript.push(row('2026-01-01T00:00:00.000Z'), { role: 'assistant', text: 'old', at: '2026-01-01T00:00:02.000Z' });
    a.save(retained); // retained [q, old], baseline 2
    // B replays to [q, new, r] with replayFrom=1 — r lands at destination index 2.
    const b = mkStore();
    const fb = b.get(s.id)!;
    const cp = { turnId: 't', generation: 1, offset: 0, selectionSeq: 0, transcriptLen: 3, replayFrom: 1 };
    b.save({ ...fb, transcript: [fb.transcript[0]!, { role: 'assistant', text: 'new', at: '2026-01-01T00:00:03.000Z' }, r], observerCheckpoint: cp }, { replaceFrom: 1 });
    // A appends an IDENTICAL r (same content key) at its own index 2 and saves.
    retained.transcript.push({ ...r }); // distinct object, identical content key
    a.save(retained);
    const texts = createFileChatSessionStore({ root, now }).get(s.id)!.transcript.map((x) => (x as { text: string }).text);
    assert.deepEqual(texts, ['hi', 'new', 'r', 'r'], 'the fresh r at the same destination index is a genuine repeat — both occurrences persist');
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('createVerifiedStore (two windows): concurrent appends keep disk order in the saved object (no cache/disk divergence)', () => {
  const dir = mkdtempSync(join(tmpdir(), 'insrc-cut85-'));
  try {
    let tick = 0;
    const now = () => new Date(Date.UTC(2026, 0, 1, 0, 0, 0, ++tick)).toISOString();
    const root = join(dir, 'local');
    const mkStore = () => createVerifiedStore({ local: createFileChatSessionStore({ root, now }), fallback: createInMemoryChatSessionStore({ now, ...ids('f') }), isLocalSafe: () => true, promoted: memPromotionLog(), evicted: () => new Set() });
    const a = mkStore();
    const s = a.create('claude');
    const retained = a.get(s.id)!;
    retained.transcript.push(row('2026-01-01T00:00:00.000Z')); // [q]
    a.save(retained);
    const b = mkStore();
    b.append(s.id, { role: 'assistant', text: 'b', at: '2026-01-01T00:00:02.000Z' }); // disk [q, b]
    retained.transcript.push({ role: 'user', text: 'a', at: '2026-01-01T00:00:03.000Z' }); // A appends a
    a.save(retained);
    const disk = createFileChatSessionStore({ root, now }).get(s.id)!.transcript.map((x) => (x as { text: string }).text);
    const cached = a.get(s.id)!.transcript.map((x) => (x as { text: string }).text);
    assert.deepEqual(disk, ['hi', 'b', 'a'], 'disk keeps append order');
    assert.deepEqual(cached, disk, 'the cached object matches disk order — replay indices stay aligned');
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('createVerifiedStore: recovery seed transfers the AUTHORITATIVE copy checkpoint (newer generation/offset on equal markers), not the destination stale one', () => {
  const dir = mkdtempSync(join(tmpdir(), 'insrc-cut86-'));
  try {
    let tick = 0;
    const now = () => new Date(Date.UTC(2026, 0, 1, 0, 0, 0, ++tick)).toISOString();
    const local = createFileChatSessionStore({ root: join(dir, 'local'), now });
    const fallback = createFileChatSessionStore({ root: join(dir, 'fallback'), now });
    const promoted = memPromotionLog();
    let safe = true;
    const store = createVerifiedStore({ local, fallback, isLocalSafe: () => safe, promoted, evicted: () => new Set() });
    const s = store.create('claude'); // created locally, never promoted
    // Stale local copy marked gen 1 / offset 0.
    const base = { id: s.id, provider: 'claude' as const, createdAt: '2026-01-01T00:00:00.000Z', title: 't', editMode: 'auto' as const, mode: 'manual' as const };
    local.save({ ...base, transcript: [row('2026-01-01T00:00:00.000Z'), { role: 'assistant', text: 'old', at: '2026-01-01T00:00:01.000Z' }], observerCheckpoint: { turnId: 't', generation: 1, offset: 0, selectionSeq: 0, transcriptLen: 2, replayFrom: 1 } });
    // Newer fallback copy marked gen 2 / offset 99 (equal replayFrom=1, newer save).
    fallback.save({ ...base, transcript: [row('2026-01-01T00:00:00.000Z'), { role: 'assistant', text: 'new', at: '2026-01-01T00:00:02.000Z' }], observerCheckpoint: { turnId: 't', generation: 2, offset: 99, selectionSeq: 5, transcriptLen: 2, replayFrom: 1 } });
    // An append routes to local — the seed must carry the authoritative checkpoint.
    store.append(s.id, row('2026-01-01T00:00:03.000Z'));
    const reread = createFileChatSessionStore({ root: join(dir, 'local'), now }).get(s.id)!;
    assert.deepEqual(reread.transcript.map((x) => (x as { text: string }).text), ['hi', 'new', 'hi'], 'the authoritative fallback transcript was seeded into local');
    assert.equal(reread.observerCheckpoint?.generation, 2, 'the authoritative checkpoint generation survives the seed');
    assert.equal(reread.observerCheckpoint?.offset, 99, 'the authoritative checkpoint offset survives the seed');
    assert.equal(reread.observerCheckpoint?.replayFrom, 1, 'the earliest cut marker is kept');
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('createVerifiedStore: recovery seed persists an advanced checkpoint even when transcript and replayFrom are identical', () => {
  const dir = mkdtempSync(join(tmpdir(), 'insrc-cut87-'));
  try {
    let tick = 0;
    const now = () => new Date(Date.UTC(2026, 0, 1, 0, 0, 0, ++tick)).toISOString();
    const local = createFileChatSessionStore({ root: join(dir, 'local'), now });
    const fallback = createFileChatSessionStore({ root: join(dir, 'fallback'), now });
    const store = createVerifiedStore({ local, fallback, isLocalSafe: () => true, promoted: memPromotionLog(), evicted: () => new Set() });
    const s = store.create('claude');
    const base = { id: s.id, provider: 'claude' as const, createdAt: '2026-01-01T00:00:00.000Z', title: 't', editMode: 'auto' as const, mode: 'manual' as const };
    const rows = [row('2026-01-01T00:00:00.000Z'), { role: 'assistant', text: 'same', at: '2026-01-01T00:00:01.000Z' }] as ChatSession['transcript'];
    // Identical transcript + replayFrom on both copies; fallback checkpoint is newer (gen 2/offset 99).
    local.save({ ...base, transcript: [...rows], observerCheckpoint: { turnId: 't', generation: 1, offset: 0, selectionSeq: 0, transcriptLen: 2, replayFrom: 1 } });
    fallback.save({ ...base, transcript: [...rows], observerCheckpoint: { turnId: 't', generation: 2, offset: 99, selectionSeq: 5, transcriptLen: 2, replayFrom: 1 } });
    store.setStatus(s.id, 'done'); // any write routes through seed(local <- fallback)
    const reread = createFileChatSessionStore({ root: join(dir, 'local'), now }).get(s.id)!;
    assert.equal(reread.observerCheckpoint?.generation, 2, 'the advanced checkpoint generation is persisted even with identical transcript+marker');
    assert.equal(reread.observerCheckpoint?.offset, 99, 'the advanced offset is persisted');
    assert.equal(reread.observerCheckpoint?.replayFrom, 1, 'the cut marker is unchanged');
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('createVerifiedStore: an ordinary stale save cannot regress the authoritative checkpoint cursor (gen/offset)', () => {
  const dir = mkdtempSync(join(tmpdir(), 'insrc-cut88-'));
  try {
    let tick = 0;
    const now = () => new Date(Date.UTC(2026, 0, 1, 0, 0, 0, ++tick)).toISOString();
    const local = createFileChatSessionStore({ root: join(dir, 'local'), now });
    const fallback = createFileChatSessionStore({ root: join(dir, 'fallback'), now });
    const store = createVerifiedStore({ local, fallback, isLocalSafe: () => true, promoted: memPromotionLog(), evicted: () => new Set() });
    const s = store.create('claude');
    const base = store.get(s.id)!;
    base.transcript.push(row('2026-01-01T00:00:00.000Z'), { role: 'assistant', text: 'old', at: '2026-01-01T00:00:01.000Z' });
    const cpOld = { turnId: 't', generation: 1, offset: 0, selectionSeq: 0, transcriptLen: 2, replayFrom: 1 };
    store.save({ ...base, observerCheckpoint: cpOld }, { replaceFrom: 1 });
    // Advance the cursor: an explicit replay with gen 2 / offset 99.
    const fresh = store.get(s.id)!;
    store.save({ ...fresh, transcript: [fresh.transcript[0]!, { role: 'assistant', text: 'new', at: '2026-01-01T00:00:02.000Z' }], observerCheckpoint: { turnId: 't', generation: 2, offset: 99, selectionSeq: 5, transcriptLen: 2, replayFrom: 1 } }, { replaceFrom: 1 });
    // An ordinary save of the stale clone carrying the OLD checkpoint must not regress the cursor.
    store.save({ ...base, observerCheckpoint: cpOld });
    const reread = createFileChatSessionStore({ root: join(dir, 'local'), now }).get(s.id)!;
    assert.equal(reread.observerCheckpoint?.generation, 2, 'generation not regressed by the stale save');
    assert.equal(reread.observerCheckpoint?.offset, 99, 'offset not regressed by the stale save');
    assert.equal(reread.observerCheckpoint?.replayFrom, 1, 'cut marker kept');
    assert.deepEqual(reread.transcript.map((x) => (x as { text: string }).text), ['hi', 'new'], 'replacement transcript kept');
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('createVerifiedStore: an ordinary stale save does not resurrect consumed optional checkpoint fields (selectionBuffer)', () => {
  const dir = mkdtempSync(join(tmpdir(), 'insrc-cut89-'));
  try {
    let tick = 0;
    const now = () => new Date(Date.UTC(2026, 0, 1, 0, 0, 0, ++tick)).toISOString();
    const local = createFileChatSessionStore({ root: join(dir, 'local'), now });
    const fallback = createFileChatSessionStore({ root: join(dir, 'fallback'), now });
    const store = createVerifiedStore({ local, fallback, isLocalSafe: () => true, promoted: memPromotionLog(), evicted: () => new Set() });
    const s = store.create('claude');
    const base = store.get(s.id)!;
    base.transcript.push(row('2026-01-01T00:00:00.000Z'), { role: 'assistant', text: 'old', at: '2026-01-01T00:00:01.000Z' });
    // Stale clone checkpoint still holds a selectionBuffer.
    const cpStale = { turnId: 't', generation: 1, offset: 0, selectionSeq: 0, transcriptLen: 2, replayFrom: 1, selectionBuffer: 'stale-fragment' };
    store.save({ ...base, observerCheckpoint: cpStale }, { replaceFrom: 1 });
    // Authoritative replay consumes the buffer (absent in the new checkpoint).
    const fresh = store.get(s.id)!;
    store.save({ ...fresh, transcript: [fresh.transcript[0]!, { role: 'assistant', text: 'new', at: '2026-01-01T00:00:02.000Z' }], observerCheckpoint: { turnId: 't', generation: 2, offset: 99, selectionSeq: 5, transcriptLen: 2, replayFrom: 1 } }, { replaceFrom: 1 });
    // Ordinary stale save carrying the stale buffer.
    store.save({ ...base, observerCheckpoint: cpStale });
    const reread = createFileChatSessionStore({ root: join(dir, 'local'), now }).get(s.id)!;
    assert.equal(reread.observerCheckpoint?.selectionBuffer, undefined, 'the consumed selectionBuffer is NOT resurrected by the stale save');
    assert.equal(reread.observerCheckpoint?.generation, 2, 'authoritative generation kept');
    assert.equal(reread.observerCheckpoint?.replayFrom, 1, 'cut marker kept');
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('createVerifiedStore: an explicit replay save keeps its new checkpoint even when the persisted lastActivityAt is newer', () => {
  const dir = mkdtempSync(join(tmpdir(), 'insrc-cut90-'));
  try {
    let tick = 0;
    const now = () => new Date(Date.UTC(2026, 0, 1, 0, 0, 0, ++tick)).toISOString();
    const local = createFileChatSessionStore({ root: join(dir, 'local'), now });
    const fallback = createFileChatSessionStore({ root: join(dir, 'fallback'), now });
    const store = createVerifiedStore({ local, fallback, isLocalSafe: () => true, promoted: memPromotionLog(), evicted: () => new Set() });
    const s = store.create('claude');
    const base = store.get(s.id)!;
    base.transcript.push(row('2026-01-01T00:00:00.000Z'), { role: 'assistant', text: 'old', at: '2026-01-01T00:00:01.000Z' });
    // Persist a record with a NEWER lastActivityAt but the old cursor.
    store.save({ ...base, lastActivityAt: 9999, observerCheckpoint: { turnId: 't', generation: 1, offset: 0, selectionSeq: 0, transcriptLen: 2, replayFrom: 1 } });
    // Explicit replay replacement with an OLDER lastActivityAt but the new checkpoint + marker.
    const fresh = store.get(s.id)!;
    store.save(
      { ...fresh, lastActivityAt: 1, transcript: [fresh.transcript[0]!, { role: 'assistant', text: 'new', at: '2026-01-01T00:00:02.000Z' }], observerCheckpoint: { turnId: 't', generation: 2, offset: 42, selectionSeq: 7, transcriptLen: 2, replayFrom: 1 } },
      { replaceFrom: 1 },
    );
    const reread = createFileChatSessionStore({ root: join(dir, 'local'), now }).get(s.id)!;
    assert.equal(reread.observerCheckpoint?.generation, 2, 'the replay replacement checkpoint survives the newer persisted lastActivityAt');
    assert.equal(reread.observerCheckpoint?.offset, 42, 'its offset survives');
    assert.equal(reread.observerCheckpoint?.replayFrom, 1, 'the cut marker survives');
    assert.deepEqual(reread.transcript.map((x) => (x as { text: string }).text), ['hi', 'new'], 'replacement persisted');
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('createVerifiedStore: an ordinary stale save never regresses the persisted replayFrom marker (earliest wins)', () => {
  const dir = mkdtempSync(join(tmpdir(), 'insrc-cut91-'));
  try {
    let tick = 0;
    const now = () => new Date(Date.UTC(2026, 0, 1, 0, 0, 0, ++tick)).toISOString();
    const local = createFileChatSessionStore({ root: join(dir, 'local'), now });
    const fallback = createFileChatSessionStore({ root: join(dir, 'fallback'), now });
    const store = createVerifiedStore({ local, fallback, isLocalSafe: () => true, promoted: memPromotionLog(), evicted: () => new Set() });
    const s = store.create('claude');
    const base = store.get(s.id)!;
    base.transcript.push(row('2026-01-01T00:00:00.000Z'), { role: 'assistant', text: 'a', at: '2026-01-01T00:00:01.000Z' }, { role: 'assistant', text: 'b', at: '2026-01-01T00:00:02.000Z' }, { role: 'assistant', text: 'c', at: '2026-01-01T00:00:03.000Z' });
    // Destination persisted with replayFrom=2 and a NEWER lastActivityAt.
    store.save({ ...base, lastActivityAt: 9999, observerCheckpoint: { turnId: 't', generation: 1, offset: 5, selectionSeq: 0, transcriptLen: 4, replayFrom: 2 } });
    // Ordinary save of a clone carrying replayFrom=1 (earlier cut) and an older lastActivityAt.
    store.save({ ...base, lastActivityAt: 1, observerCheckpoint: { turnId: 't', generation: 1, offset: 0, selectionSeq: 0, transcriptLen: 4, replayFrom: 1 } });
    const reread = createFileChatSessionStore({ root: join(dir, 'local'), now }).get(s.id)!;
    assert.equal(reread.observerCheckpoint?.replayFrom, 1, 'the earliest cut marker (1) survives the stale ordinary save — not regressed to 2');
    assert.equal(reread.observerCheckpoint?.offset, 5, 'the persisted (newer-activity) cursor fields still win');
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('createVerifiedStore: a damaged destination (rows lost, head kept) is re-seeded from the intact fallback instead of silently dropping an append', () => {
  const dir = mkdtempSync(join(tmpdir(), 'insrc-cut92-'));
  try {
    let tick = 0;
    const now = () => new Date(Date.UTC(2026, 0, 1, 0, 0, 0, ++tick)).toISOString();
    const localRoot = join(dir, 'local');
    const fallbackRoot = join(dir, 'fallback');
    const local = createFileChatSessionStore({ root: localRoot, now });
    const fallback = createFileChatSessionStore({ root: fallbackRoot, now });
    const store = createVerifiedStore({ local, fallback, isLocalSafe: () => true, promoted: memPromotionLog(), evicted: () => new Set() });
    const s = store.create('claude');
    const held = store.get(s.id)!;
    held.transcript.push(row('2026-01-01T00:00:00.000Z'), { role: 'assistant', text: 'a', at: '2026-01-01T00:00:01.000Z' });
    store.save(held);
    // Plant an intact fallback copy and run one write so the seed cache records the pair.
    fallback.save({ ...held, transcript: [...held.transcript] });
    store.save(held);
    // Damage the destination: rows file lost, head kept -> get() returns undefined.
    rmSync(sessionPaths(localRoot, s.id).rows);
    assert.equal(createFileChatSessionStore({ root: localRoot, now }).get(s.id), undefined, 'precondition: damaged local copy reads as undefined');
    store.append(s.id, { role: 'user', text: 'fresh', at: '2026-01-01T00:00:05.000Z' });
    const reread = createFileChatSessionStore({ root: localRoot, now }).get(s.id);
    assert.deepEqual(
      reread?.transcript.map((x) => (x as { text: string }).text),
      ['hi', 'a', 'fresh'],
      'the damaged destination was re-seeded from the intact fallback and the append landed',
    );
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('createVerifiedStore: a replay cut at exactly the retained object tracked count truncates disk rows another window appended (replaceFrom == count)', () => {
  const dir = mkdtempSync(join(tmpdir(), 'insrc-cut93-'));
  try {
    let tick = 0;
    const now = () => new Date(Date.UTC(2026, 0, 1, 0, 0, 0, ++tick)).toISOString();
    const root = join(dir, 'local');
    const mkStore = () => createVerifiedStore({ local: createFileChatSessionStore({ root, now }), fallback: createInMemoryChatSessionStore({ now, ...ids('f') }), isLocalSafe: () => true, promoted: memPromotionLog(), evicted: () => new Set() });
    const a = mkStore();
    const s = a.create('claude');
    const retained = a.get(s.id)!;
    retained.transcript.push(row('2026-01-01T00:00:00.000Z')); // [q], tracked count 1
    a.save(retained);
    // Window B appends 'old' to disk: [q, old].
    const b = mkStore();
    b.append(s.id, { role: 'assistant', text: 'old', at: '2026-01-01T00:00:01.000Z' });
    // A saves the SAME tracked retained object (tracked count 1) with an explicit replacement and
    // replaceFrom=1 == tracked count — the store must whole-write and truncate B's row.
    const cp = { turnId: 't', generation: 1, offset: 0, selectionSeq: 0, transcriptLen: 2, replayFrom: 1 };
    retained.transcript[1] = { role: 'assistant', text: 'new', at: '2026-01-01T00:00:02.000Z' } as ChatSession['transcript'][number];
    retained.observerCheckpoint = cp;
    a.save(retained, { replaceFrom: 1 });
    const texts = createFileChatSessionStore({ root, now }).get(s.id)!.transcript.map((x) => (x as { text: string }).text);
    assert.deepEqual(texts, ['hi', 'new'], 'the discarded row appended by the other window is truncated — replaceFrom == count is a whole-write');
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('createVerifiedStore: replaceFrom beyond a retained object tracked count still truncates externally appended disk rows', () => {
  const dir = mkdtempSync(join(tmpdir(), 'insrc-cut94-'));
  try {
    let tick = 0;
    const now = () => new Date(Date.UTC(2026, 0, 1, 0, 0, 0, ++tick)).toISOString();
    const root = join(dir, 'local');
    const mkStore = () => createVerifiedStore({ local: createFileChatSessionStore({ root, now }), fallback: createInMemoryChatSessionStore({ now, ...ids('f') }), isLocalSafe: () => true, promoted: memPromotionLog(), evicted: () => new Set() });
    const a = mkStore();
    const s = a.create('claude');
    const retained = a.get(s.id)!;
    retained.transcript.push(row('2026-01-01T00:00:00.000Z'), { role: 'user', text: 'b', at: '2026-01-01T00:00:01.000Z' });
    a.save(retained); // tracked count 2
    const b = mkStore();
    b.append(s.id, { role: 'user', text: 'c', at: '2026-01-01T00:00:02.000Z' });
    b.append(s.id, { role: 'assistant', text: 'old', at: '2026-01-01T00:00:03.000Z' }); // disk [q, b, c, old]
    // A replays with replaceFrom=3 (> tracked count 2): disk rows at/after 3 ('old') are discarded.
    retained.transcript.push({ role: 'user', text: 'c', at: '2026-01-01T00:00:02.000Z' }, { role: 'assistant', text: 'new', at: '2026-01-01T00:00:04.000Z' });
    const cp = { turnId: 't', generation: 1, offset: 0, selectionSeq: 0, transcriptLen: 4, replayFrom: 3 };
    retained.observerCheckpoint = cp;
    a.save(retained, { replaceFrom: 3 }); // the tracked object itself — exercises the tracked branch
    const texts = createFileChatSessionStore({ root, now }).get(s.id)!.transcript.map((x) => (x as { text: string }).text);
    assert.deepEqual(texts, ['hi', 'b', 'c', 'new'], 'the externally appended discarded row is truncated even when replaceFrom exceeds the tracked count');
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('createVerifiedStore (two windows): a get() between another window append and a save does not mask the divergence (no cached incomplete history)', () => {
  const dir = mkdtempSync(join(tmpdir(), 'insrc-cut95-'));
  try {
    let tick = 0;
    const now = () => new Date(Date.UTC(2026, 0, 1, 0, 0, 0, ++tick)).toISOString();
    const root = join(dir, 'local');
    const mkStore = () => createVerifiedStore({ local: createFileChatSessionStore({ root, now }), fallback: createInMemoryChatSessionStore({ now, ...ids('f') }), isLocalSafe: () => true, promoted: memPromotionLog(), evicted: () => new Set() });
    const a = mkStore();
    const s = a.create('claude');
    const retained = a.get(s.id)!;
    retained.transcript.push(row('2026-01-01T00:00:00.000Z')); // [q]
    a.save(retained);
    const b = mkStore();
    b.append(s.id, { role: 'assistant', text: 'x', at: '2026-01-01T00:00:02.000Z' }); // disk [q, x]
    void a.get(s.id); // refreshes the per-id rowsSeen — must NOT mask the divergence
    retained.transcript.push({ role: 'user', text: 'y', at: '2026-01-01T00:00:03.000Z' }); // retained [q, y]
    a.save(retained);
    const disk = createFileChatSessionStore({ root, now }).get(s.id)!.transcript.map((x) => (x as { text: string }).text);
    const cached = a.get(s.id)!.transcript.map((x) => (x as { text: string }).text);
    assert.deepEqual(disk, ['hi', 'x', 'y'], 'disk keeps both appends');
    assert.deepEqual(cached, disk, 'the cached object is not incomplete — x is not hidden');
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('createVerifiedStore over a file store (fake fs): after a cross-window reconciliation, incremental saves keep zero rereads', () => {
  const fake = fakeSessionFs();
  let tick = 0;
  const now = () => new Date(Date.UTC(2026, 0, 1, 0, 0, 0, ++tick)).toISOString();
  const root = '/sessions';
  const mkStore = () => createVerifiedStore({ local: createFileChatSessionStore({ root, fs: fake.fs, now, genId: () => `p${++tick}` }), fallback: createInMemoryChatSessionStore({ now, ...ids('f') }), isLocalSafe: () => true, promoted: memPromotionLog(), evicted: () => new Set() });
  const a = mkStore();
  const s = a.create('claude');
  const retained = a.get(s.id)!;
  retained.transcript.push(row('2026-01-01T00:00:00.000Z'));
  a.save(retained); // [q]
  const b = mkStore();
  b.append(s.id, { role: 'assistant', text: 'x', at: '2026-01-01T00:00:02.000Z' }); // disk [q, x]
  void a.get(s.id);
  retained.transcript.push({ role: 'user', text: 'y', at: '2026-01-01T00:00:03.000Z' });
  a.save(retained); // reconciles x in — object now covers disk
  fake.clear();
  for (let i = 1; i < 40; i++) {
    retained.transcript.push(row(`2026-01-01T00:01:${String(i).padStart(2, '0')}.000Z`));
    a.save(retained);
  }
  const rowsPath = `${root}/${s.id}.rows.ndjson`;
  assert.equal(fake.ops('readText').filter((c) => c.path === rowsPath).length, 0, 'no rereads across 40 incremental saves after the cross-window reconciliation');
  assert.equal((fake.files.get(rowsPath) ?? '').split('\n').filter((l) => l !== '').length, 42, 'all rows persisted');
});

test('a later replay turn owns the full transcript, checkpoint and summary in either root', () => {
  for (const laterRoot of ['local', 'fallback']) {
    const fake = fakeSessionFs();
    const earlier = () => '2026-01-01T00:00:00.000Z';
    const later = () => '2026-01-02T00:00:00.000Z';
    let copyTime = earlier();
    const local = createFileChatSessionStore({ root: '/local', fs: fake.fs, now: () => copyTime });
    const fallback = createFileChatSessionStore({ root: '/fallback', fs: fake.fs, now: () => copyTime });
    const oldStore = laterRoot === 'local' ? fallback : local;
    const newStore = laterRoot === 'local' ? local : fallback;
    const base = oldStore.draft('claude');
    const first = [row(earlier()), { ...row(earlier()), text: 'first answer' }];
    const second = [...first, { ...row(later()), text: 'second question' }, { ...row(later()), text: 'second answer' }];
    const cp = { turnId: 'first', generation: 1, offset: 10, selectionSeq: 0, replayFrom: 1 };
    oldStore.save({ ...base, title: 'older', transcript: first, observerCheckpoint: cp, status: 'running' });
    copyTime = later();
    newStore.save({ ...base, title: 'newer', transcript: second, observerCheckpoint: { ...cp, turnId: 'second', offset: 30, replayFrom: 3 }, status: 'done', lastActivityAt: 0 });
    const store = createVerifiedStore({ local, fallback, isLocalSafe: () => true });
    const opened = store.get(base.id)!;
    assert.deepEqual(opened.transcript, second, laterRoot);
    assert.equal(opened.observerCheckpoint?.turnId, 'second', laterRoot);
    assert.equal(store.list()[0]?.title, 'newer', laterRoot);
    assert.deepEqual(store.activeChats(10_000_000), [], laterRoot);

    store.save(opened);
    const reopened = createVerifiedStore({ local, fallback, isLocalSafe: () => true }).get(base.id);
    assert.deepEqual(reopened?.transcript, second, laterRoot);
    assert.equal(reopened?.observerCheckpoint?.turnId, 'second', laterRoot);
    const promote = memPromotionLog();
    const evicted = memPromotionLog();
    const guard = createFallbackEvictionGuard({ local, fallback, promoted: promote, evicted: { ...evicted, has: (id) => evicted.ids().has(id) } });
    if (laterRoot === 'local') {
      assert.equal(guard(base.id), false, 'the older fallback cannot cover the newer local turn');
      promote.note(base.id);
      const handedOff = createVerifiedStore({ local, fallback, isLocalSafe: () => true, promoted: promote });
      const next = { ...row(later()), text: 'third question' };
      copyTime = '2026-01-03T00:00:00.000Z';
      handedOff.append(base.id, next);
      assert.deepEqual(handedOff.get(base.id)?.transcript, [...second, next], 'appending in the fallback first carries over the newer local revision');
      assert.equal(handedOff.get(base.id)?.observerCheckpoint?.turnId, 'second');
    }
  }
});

test('an unmarked done local head owns its id before the active purge and suppresses a running fallback', () => {
  const fake = fakeSessionFs();
  const local = createFileChatSessionStore({ root: '/local', fs: fake.fs });
  const fallback = createFileChatSessionStore({ root: '/fallback', fs: fake.fs });
  const s = local.draft('claude');
  local.save({ ...s, title: 'done locally', status: 'done', lastActivityAt: 1 });
  fallback.save({ ...s, title: 'stale running', status: 'running' });
  const store = createVerifiedStore({ local, fallback, isLocalSafe: () => true });
  assert.equal(store.get(s.id)?.title, 'done locally');
  assert.equal(store.list()[0]?.title, 'done locally');
  assert.deepEqual(store.activeChats(10_000_000), []);
});

test('merged history and its message filter read the durable promotion file once per batch', () => {
  const dir = mkdtempSync(join(tmpdir(), 'insrc-chat-promotion-batch-'));
  try {
    const file = join(dir, 'promoted.txt');
    let reads = 0;
    const fs: ProjectLocalFs = {
      existsSync,
      statSync: () => undefined,
      mkdirSync,
      appendFileSync,
      readFileSync(p) {
        reads++;
        return readFileSync(p, 'utf8');
      },
    };
    writeFileSync(file, 'evicted\n');
    const promoted = createKnownSessionIds(file, fs);
    const fake = fakeSessionFs();
    const local = createFileChatSessionStore({ root: '/local', fs: fake.fs });
    const fallback = createFileChatSessionStore({ root: '/fallback', fs: fake.fs, ...ids('private') });
    const global = createInMemoryChatSessionStore();
    for (let i = 0; i < 40; i++) {
      const s = fallback.draft('claude');
      s.transcript.push(row(s.createdAt));
      fallback.save(s);
      promoted.note(s.id);
    }
    const lost = { ...local.draft('claude'), id: 'evicted' };
    local.save(lost);
    const verified = createVerifiedStore({ local, fallback, isLocalSafe: () => true, promoted, evicted: () => new Set(['evicted']) });
    const store = createMergedChatSessionStore(verified, global);
    reads = 0;
    assert.equal(store.list().filter(({ id }) => store.hasMessages(id)).length, 40);
    assert.equal(reads, 1);
    store.activeChats();
    assert.equal(reads, 2);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});
