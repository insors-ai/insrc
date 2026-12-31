/**
 * ISSUE-6062cafbcac5d979 t2: the Vibe session-journal reader.
 *
 * fixtures/vibe-3.2.9-journal.jsonl holds the action_intent / action_result records of a
 * vibe 3.2.9 headless turn that ran `sleep 2 && echo ok` (completion, tool, hook, completion;
 * each with its result), copied from the session journal with the local home path replaced.
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { appendFileSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { readFileFrom, readVibeJournalToolStarts, VIBE_STORE_FORMAT, type VibeJournalFs, type VibeToolStart } from '../vibe-journal.js';

const FIXTURE = readFileSync(fileURLToPath(new URL('./fixtures/vibe-3.2.9-journal.jsonl', import.meta.url)), 'utf8')
  .split('\n').filter((l) => l.trim() !== '');
const [COMPLETION_INTENT, COMPLETION_RESULT, TOOL_INTENT] = FIXTURE as [string, string, string];
const TURN = 'turn-890e1a2f833563c1f11d7a4e45de6e8b';
const SESSION = 'f1216690-69ad-8f54-9892-cbe0b7693ab3';
const HOME = '/vh';
const SESSION_DIR = join(HOME, 'logs', 'session', 'unified', SESSION);
const JOURNAL = join(SESSION_DIR, 'journal');
const CURRENT_OK = JSON.stringify({ generation: '0000000000000020', session_id: SESSION, store_format: VIBE_STORE_FORMAT, store_format_minor: 10 });

/** A copy of the tool intent with another call id / action id / turn. */
function intentVariant(callId: string, actionId: string, turnId = TURN): string {
  const rec = JSON.parse(TOOL_INTENT) as { payload: { action_id: string; request: { action_id: string; call_id: string; turn_id: string } } };
  rec.payload.action_id = actionId;
  rec.payload.request.action_id = actionId;
  rec.payload.request.call_id = callId;
  rec.payload.request.turn_id = turnId;
  return JSON.stringify(rec);
}

/** An in-memory Vibe home whose files can grow between polls; records every call. */
function memFs(files: Record<string, string> = {}): VibeJournalFs & { files: Map<string, string>; calls: string[]; failRead?: string | undefined; stall?: boolean } {
  const m = new Map(Object.entries(files));
  const fs = {
    files: m,
    calls: [] as string[],
    failRead: undefined as string | undefined,
    stall: false,
    async readFrom(p: string, offset: number): Promise<Buffer> {
      fs.calls.push(`readFrom ${p} @${offset}`);
      if (fs.stall) return new Promise<Buffer>(() => {}); // a read that never completes
      if (fs.failRead === p) throw Object.assign(new Error('EACCES'), { code: 'EACCES' });
      const v = m.get(p);
      if (v === undefined) throw Object.assign(new Error('ENOENT'), { code: 'ENOENT' });
      return Buffer.from(v, 'utf8').subarray(offset);
    },
    async readFile(p: string): Promise<Buffer> {
      fs.calls.push(`readFile ${p}`);
      if (fs.failRead === p) throw Object.assign(new Error('EACCES'), { code: 'EACCES' });
      const v = m.get(p);
      if (v === undefined) throw Object.assign(new Error('ENOENT'), { code: 'ENOENT' });
      return Buffer.from(v, 'utf8');
    },
    async readdir(p: string): Promise<string[]> {
      fs.calls.push(`readdir ${p}`);
      const prefix = p.endsWith('/') ? p : `${p}/`;
      const names = [...m.keys()].filter((k) => k.startsWith(prefix) && !k.slice(prefix.length).includes('/')).map((k) => k.slice(prefix.length));
      if (names.length === 0 && ![...m.keys()].some((k) => k.startsWith(prefix))) throw Object.assign(new Error('ENOENT'), { code: 'ENOENT' });
      return names;
    },
  };
  return fs;
}

const tick = (ms = 15): Promise<void> => new Promise((r) => setTimeout(r, ms));

/** Runs the reader in the background, collecting starts and warnings until stopped. */
function run(fs: VibeJournalFs, extra: { waitMs?: number; vibeTurnId?: string; vibeHome?: string } = {}) {
  const ac = new AbortController();
  const starts: VibeToolStart[] = [];
  const warnings: string[] = [];
  let ended = false;
  const done = (async () => {
    for await (const s of readVibeJournalToolStarts({ vibeHome: extra.vibeHome ?? HOME, sessionId: SESSION, vibeTurnId: extra.vibeTurnId ?? TURN, pollMs: 5, waitMs: extra.waitMs ?? 1000, signal: ac.signal, fs, log: { warn: (m) => warnings.push(m) } })) starts.push(s);
    ended = true;
  })();
  return { ac, starts, warnings, done, get ended() { return ended; } };
}

test('reader yields tool intents from the 3.2.9 journal and ignores other records', async () => {
  const fs = memFs({ [join(SESSION_DIR, 'CURRENT')]: CURRENT_OK, [join(JOURNAL, '0000000000000001.jsonl')]: `${COMPLETION_INTENT}\n${COMPLETION_RESULT}\n${TOOL_INTENT}\n` });
  const r = run(fs);
  await tick(40);
  assert.deepEqual(r.starts, [{ callId: 'ujboNDU5m', toolName: 'file_system.bash', input: { command: 'sleep 2 && echo ok', timeout_seconds: 30 } }]);
  // the tool finishes, a hook and its result follow: nothing more is yielded
  fs.files.set(join(JOURNAL, '0000000000000001.jsonl'), `${FIXTURE.slice(0, 6).join('\n')}\n`);
  await tick(40);
  r.ac.abort();
  await r.done;
  assert.equal(r.starts.length, 1);
  assert.deepEqual(r.warnings, []);
});

test("reader yields only this turn's intents", async () => {
  const other = intentVariant('otherCall', 'aaaaaaaa-0000-0000-0000-000000000000', 'turn-earlier');
  const fs = memFs({ [join(SESSION_DIR, 'CURRENT')]: CURRENT_OK, [join(JOURNAL, '0000000000000001.jsonl')]: `${other}\n${TOOL_INTENT}\n` });
  const r = run(fs);
  await tick(40);
  r.ac.abort();
  await r.done;
  assert.deepEqual(r.starts.map((s) => s.callId), ['ujboNDU5m']);
});

test('reader skips an intent whose result is already in the journal', async () => {
  // on a real file with reads forced short, the intent and its result are both collected
  // before anything is yielded
  const home = mkdtempSync(join(tmpdir(), 'vibe-journal-short-'));
  try {
    const dir = join(home, 'logs', 'session', 'unified', SESSION, 'journal');
    mkdirSync(dir, { recursive: true });
    writeFileSync(join(home, 'logs', 'session', 'unified', SESSION, 'CURRENT'), CURRENT_OK);
    writeFileSync(join(dir, '0000000000000001.jsonl'), `${FIXTURE.join('\n')}\n`);
    const fsp = await import('node:fs/promises');
    const shortFs: VibeJournalFs = {
      readFile: (p) => fsp.readFile(p),
      readdir: (p) => fsp.readdir(p),
      // the production offset reader, forced to read at most 97 bytes at a time
      readFrom: (p, offset) => readFileFrom(p, offset, 97),
    };
    let reads = 0;
    const counted: VibeJournalFs = { ...shortFs, readFrom: (p, o) => { reads++; return shortFs.readFrom(p, o); } };
    const short = run(counted, { vibeHome: home });
    await tick(60);
    short.ac.abort();
    await short.done;
    assert.ok(reads > 0, 'the journal file was read');
    assert.deepEqual(short.warnings, []);
    assert.deepEqual(short.starts, []);
    // the same file with only the intent: the short reads still deliver it whole
    writeFileSync(join(dir, '0000000000000001.jsonl'), `${COMPLETION_INTENT}\n${TOOL_INTENT}\n`);
    const intentOnly = run(counted, { vibeHome: home });
    await tick(60);
    intentOnly.ac.abort();
    await intentOnly.done;
    assert.deepEqual(intentOnly.starts.map((st) => st.callId), ['ujboNDU5m']);
  } finally {
    rmSync(home, { recursive: true, force: true });
  }

  const fs = memFs({ [join(SESSION_DIR, 'CURRENT')]: CURRENT_OK, [join(JOURNAL, '0000000000000001.jsonl')]: `${FIXTURE.join('\n')}\n` });
  const r = run(fs);
  await tick(40);
  r.ac.abort();
  await r.done;
  assert.deepEqual(r.starts, []);
});

test('reader waits for complete lines and keeps per-file offsets', async () => {
  const first = join(JOURNAL, '0000000000000001.jsonl');
  const second = join(JOURNAL, '0000000000000002.jsonl');
  const fs = memFs({ [join(SESSION_DIR, 'CURRENT')]: CURRENT_OK, [first]: `${COMPLETION_INTENT}\n${TOOL_INTENT.slice(0, 200)}` });
  const r = run(fs);
  await tick(40);
  assert.deepEqual(r.starts, [], 'a line cut off mid-write is not parsed');
  fs.files.set(first, `${COMPLETION_INTENT}\n${TOOL_INTENT}\n`);
  await tick(40);
  assert.deepEqual(r.starts.map((s) => s.callId), ['ujboNDU5m'], 'parsed once its newline arrives');
  // Vibe rolls to a new sequence file: it is read from its own start, the first from its saved offset
  fs.files.set(second, `${intentVariant('secondCall', 'bbbbbbbb-0000-0000-0000-000000000000')}\n`);
  await tick(40);
  fs.files.set(first, `${COMPLETION_INTENT}\n${TOOL_INTENT}\n${intentVariant('thirdCall', 'cccccccc-0000-0000-0000-000000000000')}\n`);
  await tick(40);
  r.ac.abort();
  await r.done;
  assert.deepEqual(r.starts.map((s) => s.callId), ['ujboNDU5m', 'secondCall', 'thirdCall'], 'each start once, in journal order');
  // reads start at each file's saved offset (the byte after its last complete line), never at 0 again
  const firstReads = fs.calls.filter((c) => c.startsWith(`readFrom ${first} `)).map((c) => Number(c.split('@')[1]));
  const afterCompletion = Buffer.byteLength(`${COMPLETION_INTENT}\n`);
  const afterTool = afterCompletion + Buffer.byteLength(`${TOOL_INTENT}\n`);
  assert.equal(firstReads[0], 0);
  assert.ok(firstReads.includes(afterCompletion), 'the partial line is re-read from its own start');
  assert.ok(firstReads.includes(afterTool), 'later polls start after the last complete line');
  assert.ok(firstReads.slice(firstReads.indexOf(afterCompletion)).every((o) => o >= afterCompletion), 'never re-read from the top');
  const secondReads = fs.calls.filter((c) => c.startsWith(`readFrom ${second} `)).map((c) => Number(c.split('@')[1]));
  assert.equal(secondReads[0], 0);
  assert.ok(secondReads.slice(1).every((o) => o === Buffer.byteLength(`${intentVariant('secondCall', 'bbbbbbbb-0000-0000-0000-000000000000')}\n`)));

  // the same on a real disk with the production file reader: a growing file, partial tail first
  const home = mkdtempSync(join(tmpdir(), 'vibe-journal-'));
  try {
    const dir = join(home, 'logs', 'session', 'unified', SESSION, 'journal');
    mkdirSync(dir, { recursive: true });
    writeFileSync(join(home, 'logs', 'session', 'unified', SESSION, 'CURRENT'), CURRENT_OK);
    const file = join(dir, '0000000000000001.jsonl');
    writeFileSync(file, `${COMPLETION_INTENT}\n${TOOL_INTENT.slice(0, 100)}`);
    const ac = new AbortController();
    const got: string[] = [];
    const done = (async () => {
      for await (const st of readVibeJournalToolStarts({ vibeHome: home, sessionId: SESSION, vibeTurnId: TURN, pollMs: 5, signal: ac.signal, log: { warn: () => {} } })) got.push(st.callId);
    })();
    await tick(40);
    assert.deepEqual(got, []);
    appendFileSync(file, `${TOOL_INTENT.slice(100)}\n`);
    await tick(40);
    appendFileSync(file, `${intentVariant('diskCall', 'dddddddd-0000-0000-0000-000000000000')}\n`);
    await tick(40);
    ac.abort();
    await done;
    assert.deepEqual(got, ['ujboNDU5m', 'diskCall']);
  } finally {
    rmSync(home, { recursive: true, force: true });
  }
});

test('reader ends quietly on unknown format, missing folder and read error', async () => {
  // unknown store format
  const bad = run(memFs({ [join(SESSION_DIR, 'CURRENT')]: JSON.stringify({ store_format: 'mistral.vibe.unified-session-store/v2' }) }));
  await bad.done;
  assert.equal(bad.ended, true);
  assert.equal(bad.warnings.length, 1);
  assert.match(bad.warnings[0]!, /unknown store format "mistral\.vibe\.unified-session-store\/v2"/);
  // a store_format that is not a string (here deeply nested) still ends with one warning, no throw
  const nestedText = `{"store_format":${'['.repeat(20_000)}"x"${']'.repeat(20_000)}}`;
  const nested = run(memFs({ [join(SESSION_DIR, 'CURRENT')]: nestedText }));
  await nested.done;
  assert.equal(nested.ended, true);
  assert.equal(nested.warnings.length, 1);
  assert.match(nested.warnings[0]!, /unknown store format object/);
  // CURRENT not JSON
  const garbled = run(memFs({ [join(SESSION_DIR, 'CURRENT')]: 'not json' }));
  await garbled.done;
  assert.equal(garbled.warnings.length, 1);
  // missing session folder after the bounded wait
  const missing = run(memFs(), { waitMs: 30 });
  await missing.done;
  assert.equal(missing.ended, true);
  assert.equal(missing.warnings.length, 1);
  assert.match(missing.warnings[0]!, /session folder not found/);
  // a session folder that appears only after the wait is not admitted, even with a long poll interval
  const late = memFs();
  const lateAc = new AbortController();
  const lateWarnings: string[] = [];
  const lateStarts: VibeToolStart[] = [];
  const lateDone = (async () => {
    for await (const st of readVibeJournalToolStarts({ vibeHome: HOME, sessionId: SESSION, vibeTurnId: TURN, pollMs: 200, waitMs: 40, signal: lateAc.signal, fs: late, log: { warn: (m) => lateWarnings.push(m) } })) lateStarts.push(st);
  })();
  setTimeout(() => {
    late.files.set(join(SESSION_DIR, 'CURRENT'), CURRENT_OK);
    late.files.set(join(JOURNAL, '0000000000000001.jsonl'), `${TOOL_INTENT}\n`);
  }, 60);
  await lateDone;
  assert.deepEqual(lateStarts, []);
  assert.equal(lateWarnings.length, 1);
  assert.match(lateWarnings[0]!, /session folder not found/);
  lateAc.abort();
  // a journal file that cannot be read
  const fs = memFs({ [join(SESSION_DIR, 'CURRENT')]: CURRENT_OK, [join(JOURNAL, '0000000000000001.jsonl')]: `${TOOL_INTENT}\n` });
  fs.failRead = join(JOURNAL, '0000000000000001.jsonl');
  const unreadable = run(fs);
  await unreadable.done;
  assert.equal(unreadable.ended, true);
  assert.deepEqual(unreadable.starts, []);
  assert.equal(unreadable.warnings.length, 1);
  assert.match(unreadable.warnings[0]!, /unreadable: EACCES/);
  // a session folder whose journal never appears within the wait
  const noJournal = run(memFs({ [join(SESSION_DIR, 'CURRENT')]: CURRENT_OK }), { waitMs: 30 });
  await noJournal.done;
  assert.equal(noJournal.ended, true);
  assert.equal(noJournal.warnings.length, 1);
  assert.match(noJournal.warnings[0]!, /no \.jsonl file/);
  // the journal folder disappears after a line was read
  const gone = memFs({ [join(SESSION_DIR, 'CURRENT')]: CURRENT_OK, [join(JOURNAL, '0000000000000001.jsonl')]: `${COMPLETION_INTENT}\n` });
  const removed = run(gone);
  await tick(30);
  gone.files.delete(join(JOURNAL, '0000000000000001.jsonl'));
  await removed.done;
  assert.equal(removed.ended, true);
  assert.equal(removed.warnings.length, 1);
  assert.match(removed.warnings[0]!, /journal folder removed/);
  // the last journal file disappears while the folder stays
  const lastGone = memFs({ [join(SESSION_DIR, 'CURRENT')]: CURRENT_OK, [join(JOURNAL, '0000000000000001.jsonl')]: `${COMPLETION_INTENT}\n`, [join(JOURNAL, 'notes.txt')]: 'x' });
  const fileRemoved = run(lastGone);
  await tick(30);
  lastGone.files.delete(join(JOURNAL, '0000000000000001.jsonl'));
  await fileRemoved.done;
  assert.equal(fileRemoved.ended, true);
  assert.equal(fileRemoved.warnings.length, 1);
  assert.match(fileRemoved.warnings[0]!, /journal file 0000000000000001\.jsonl removed/);
  // a CURRENT read that never completes is bounded by the startup wait
  const hung = memFs();
  hung.readFile = () => new Promise<Buffer>(() => {});
  const stuck = run(hung, { waitMs: 30 });
  await stuck.done;
  assert.equal(stuck.ended, true);
  assert.equal(stuck.warnings.length, 1);
  assert.match(stuck.warnings[0]!, /CURRENT read did not complete/);
  // a CURRENT read that starts in time but completes after the wait is not admitted either
  const slow = memFs({ [join(SESSION_DIR, 'CURRENT')]: CURRENT_OK, [join(JOURNAL, '0000000000000001.jsonl')]: `${TOOL_INTENT}\n` });
  const realRead = slow.readFile.bind(slow);
  slow.readFile = async (p: string) => { const b = await realRead(p); const until = Date.now() + 50; while (Date.now() < until) { /* resolve after the deadline */ } return b; };
  const lateRead = run(slow, { waitMs: 20 });
  await tick(80);
  lateRead.ac.abort();
  await lateRead.done;
  assert.deepEqual(lateRead.starts, []);
  assert.equal(lateRead.warnings.length, 1);
});

test('reader stops on abort', async () => {
  const fs = memFs({ [join(SESSION_DIR, 'CURRENT')]: CURRENT_OK, [join(JOURNAL, '0000000000000001.jsonl')]: `${TOOL_INTENT}\n` });
  const ac = new AbortController();
  const starts: VibeToolStart[] = [];
  const done = (async () => {
    // a long poll interval: abort must end the reader without waiting it out
    for await (const s of readVibeJournalToolStarts({ vibeHome: HOME, sessionId: SESSION, vibeTurnId: TURN, pollMs: 60_000, signal: ac.signal, fs, log: { warn: () => {} } })) starts.push(s);
  })();
  await tick(30);
  const t0 = Date.now();
  ac.abort();
  await done;
  assert.ok(Date.now() - t0 < 500, 'ends promptly after abort');
  assert.deepEqual(starts.map((s) => s.callId), ['ujboNDU5m']);
  // the reader only ever reads under vibeHome
  assert.ok(fs.calls.every((c) => /^(readFile|readdir|readFrom) \/vh\//.test(c)), fs.calls.join('\n'));
  // abort while a file read is stalled: the reader ends without waiting for the read
  const stalled = memFs({ [join(SESSION_DIR, 'CURRENT')]: CURRENT_OK, [join(JOURNAL, '0000000000000001.jsonl')]: `${TOOL_INTENT}\n` });
  stalled.stall = true;
  const sac = new AbortController();
  let stalledEnded = false;
  const stalledDone = (async () => {
    for await (const _ of readVibeJournalToolStarts({ vibeHome: HOME, sessionId: SESSION, vibeTurnId: TURN, pollMs: 5, signal: sac.signal, fs: stalled, log: { warn: () => {} } })) { /* none */ }
    stalledEnded = true;
  })();
  await tick(30);
  assert.ok(stalled.calls.some((c) => c.startsWith('readFrom ')), 'the reader is inside the stalled read');
  const t1 = Date.now();
  sac.abort();
  await stalledDone;
  assert.equal(stalledEnded, true);
  assert.ok(Date.now() - t1 < 500, 'ends promptly during a stalled read');
  // an already-aborted signal yields nothing
  const pre = new AbortController();
  pre.abort();
  const none: VibeToolStart[] = [];
  for await (const s of readVibeJournalToolStarts({ vibeHome: HOME, sessionId: SESSION, vibeTurnId: TURN, signal: pre.signal, fs, log: { warn: () => {} } })) none.push(s);
  assert.deepEqual(none, []);
});
