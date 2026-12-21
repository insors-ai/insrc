// Epic E20261014613abdb3 Story S001 t6 — setting up the repository's chat queue in the extension.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync, readFileSync, readdirSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { createHash } from 'node:crypto';
import { fileURLToPath } from 'node:url';
import {
  CHAT_DISABLED_NEWER_PLUGIN_NOTICE, CHAT_DISABLED_NO_SQLITE_NOTICE, chatDisabledOtherNotice, chatIsOffered, classifyOpenFailure, captureOwnerIdentity, createQueueFactory, defaultIdentityOf, formatOwnerIdentity, parseOwnerIdentity, processAliveCheck, queuePathOf, repoKeyOf, WINDOW_KEY_STATE, windowKeyOf,
} from '../chat-queue-setup.js';
import type { SqliteDatabase } from '../chat-queue-store.js';
import { observeProcess, processDeparted } from '../session-lock.js';

test('process observation distinguishes absence, reuse and unknown identity', () => {
  const observe = (pid?: number) => observeProcess(pid, (p) => {
    if (p === 4) throw Object.assign(new Error('permission denied'), { code: 'EPERM' });
    return p !== 1;
  }, (p) => p === 2 ? 42 : undefined);
  assert.deepEqual(observe(1), { kind: 'absent' });
  assert.deepEqual(observe(2), { kind: 'present', startedAt: 42 });
  assert.equal(processDeparted(observe(2), 41), true);
  assert.equal(processDeparted(observe(2), 42), false);
  assert.equal(processDeparted(observe(2)), false);
  for (const pid of [undefined, 3, 4]) {
    assert.deepEqual(observe(pid), { kind: 'unknown' });
    assert.equal(processDeparted(observe(pid), 41), false);
  }
  assert.equal(processAliveCheck(() => true, () => undefined)(3, 41), true);
});

// ISSUE-056392991699e275 (LLD-ef5bf06eac921582-s1 t1): owner identity bound to its pid.
const MARK = 'linux:70778aaf-5db4-4c4c-b294-bf25dae5387a:6826';

test('processAliveCheck: calls without an identity argument behave exactly as before (CLI start-tick path and bare path)', () => {
  const isAlive = (pid: number) => pid === 7 || pid === 8;
  const startOf = (pid: number) => (pid === 7 ? 100 : pid === 8 ? 200 : undefined);
  const before = (pid: number, startedAt?: number) => !processDeparted(observeProcess(pid, isAlive, startOf), startedAt);
  for (const withReader of [false, true]) {
    const alive = withReader ? processAliveCheck(isAlive, startOf, () => { throw new Error('must not be read'); }) : processAliveCheck(isAlive, startOf);
    for (const [pid, startedAt] of [[7, undefined], [7, 100], [7, 101], [8, 200], [9, undefined], [9, 5]] as const) {
      assert.equal(alive(pid, startedAt), before(pid, startedAt), `pid ${pid} startedAt ${String(startedAt)} (reader ${withReader})`);
    }
  }
});

test('processAliveCheck: identity bound to the same pid decides by identity (absent/different = departed, same = alive)', () => {
  const marks = new Map<number, string>([[9576, 'linux:new-boot:1234'], [12, MARK]]);
  // the bare probe says every pid is alive: only the identity can say departed
  const alive = processAliveCheck(() => true, () => 1, (pid) => marks.get(pid));
  assert.equal(alive(9576, undefined, formatOwnerIdentity(9576, MARK)), false, 'pid reused by another process: departed');
  assert.equal(alive(4242, undefined, formatOwnerIdentity(4242, MARK)), false, 'pid gone: departed');
  assert.equal(alive(12, undefined, formatOwnerIdentity(12, MARK)), true, 'same identity: alive');
});

test('processAliveCheck: an identity reader that throws yields alive', () => {
  const alive = processAliveCheck(() => false, () => undefined, () => { throw new Error('unverifiable'); });
  assert.equal(alive(12, undefined, formatOwnerIdentity(12, MARK)), true);
});

test('processAliveCheck: an identity bound to a different pid is ignored (legacy path) (ac6)', () => {
  let read = 0;
  const reader = () => { read += 1; return 'linux:other:1'; };
  // a pre-fix window claimed the turn: pid 31 written beside the previous owner's identity (pid 30)
  assert.equal(processAliveCheck(() => true, () => undefined, reader)(31, undefined, formatOwnerIdentity(30, MARK)), true, 'live bare probe decides: alive, never departed');
  assert.equal(processAliveCheck(() => false, () => undefined, reader)(31, undefined, formatOwnerIdentity(30, MARK)), false, 'absent bare probe decides');
  assert.equal(read, 0, 'the mismatched identity is never consulted');
});

test("owner identity: format/parse round-trips 'linux:<boot>:<ticks>', splits on first '@', malformed -> no identity", () => {
  assert.deepEqual(parseOwnerIdentity(formatOwnerIdentity(9576, MARK)), { pid: 9576, startedAt: MARK });
  assert.deepEqual(parseOwnerIdentity('12@darwin-utc:Fri Dec 11 20:09:03 2026@x'), { pid: 12, startedAt: 'darwin-utc:Fri Dec 11 20:09:03 2026@x' });
  for (const bad of [undefined, null, '', '@x', '12@', 'x@y', '0@m', '-1@m', '1.5@m', '99999999999999999999@m', MARK]) {
    assert.equal(parseOwnerIdentity(bad), undefined, String(bad));
  }
  // a malformed identity is no identity: the bare path decides
  assert.equal(processAliveCheck(() => true, () => undefined, () => 'other')(5, undefined, 'garbage'), true);
});

const here = fileURLToPath(new URL('.', import.meta.url));
const read = (...p: string[]): string => readFileSync(join(here, ...p), 'utf8');
const code = (src: string): string => src.replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '');

test('extension wiring: the repo key hashes the real path of the git top-level of the chat folder, the window key is kept in workspaceState, the store opens under ~/.insrc/chat-queue, engines.vscode is ^1.141.0 and engines.node >=22.13, isAlive combines the pid and start-time checks, and when node:sqlite cannot load the chat is disabled and the notice is shown once', () => {
  // THE REPO KEY: two folders of one working tree (its root and a subfolder) share it; the real path counts.
  const tops: Record<string, string> = { '/w/repo': '/w/repo\n', '/w/repo/vscode-plugin': '/w/repo\n', '/w/link/sub': '/w/link\n' };
  const real: Record<string, string> = { '/w/repo': '/w/repo', '/w/link': '/w/repo' };
  const deps = { gitTopLevel: (cwd: string) => tops[cwd], realpath: (p: string) => real[p] ?? p };
  const sha = (p: string): string => createHash('sha256').update(p).digest('hex').slice(0, 16);
  assert.equal(repoKeyOf('/w/repo', deps), sha('/w/repo'));
  assert.equal(repoKeyOf('/w/repo/vscode-plugin', deps), repoKeyOf('/w/repo', deps), 'a subfolder shares the queue');
  assert.equal(repoKeyOf('/w/link/sub', deps), repoKeyOf('/w/repo', deps), 'through a symlink too (real path)');
  assert.match(repoKeyOf('/w/repo', deps), /^[0-9a-f]{16}$/);
  // Outside git (git fails or answers nothing): the folder itself.
  assert.equal(repoKeyOf('/w/plain', { gitTopLevel: () => { throw new Error('not a git repository'); }, realpath: (p) => p }), sha('/w/plain'));
  assert.equal(repoKeyOf('/w/plain', { gitTopLevel: () => undefined, realpath: () => { throw new Error('ENOENT'); } }), sha('/w/plain'));

  // THE WINDOW KEY: created once, kept in the workspace's state, the same after a reload.
  const state = new Map<string, string>();
  const ws = { get: (k: string) => state.get(k), update: (k: string, v: string) => void state.set(k, v) };
  let n = 0;
  const first = windowKeyOf(ws, () => `id-${++n}`);
  assert.equal(first, 'id-1');
  assert.equal(state.get(WINDOW_KEY_STATE), 'id-1');
  assert.equal(windowKeyOf(ws, () => `id-${++n}`), 'id-1', 'a reload reads the same key');

  // THE STORE PATH.
  assert.equal(queuePathOf('/home/u/.insrc', 'abcd'), '/home/u/.insrc/chat-queue/abcd.sqlite');

  // isAlive: the pid alive, and when a start time is given, the same process.
  const alive = processAliveCheck((pid) => pid === 7 || pid === 8, (pid) => (pid === 7 ? 100 : 200));
  assert.equal(alive(7), true);
  assert.equal(alive(7, 100), true);
  assert.equal(alive(7, 101), false, 'a reused pid is not the same process');
  assert.equal(alive(9), false);

  // THE FACTORY: a working runtime gives a worker factory; one without node:sqlite gives none and one notice.
  const dir = mkdtempSync(join(tmpdir(), 'insrc-queue-setup-'));
  try {
    const notices: string[] = [];
    const base = { now: () => Date.now(), pluginVersion: 't', claim: { windowKey: 'w', pid: process.pid }, isAlive: () => false, log: { warn: () => {}, error: () => {} }, notify: (m: string) => void notices.push(m) };
    const ok = createQueueFactory({ ...base, path: queuePathOf(dir, 'k1'), openDatabase: (p) => new DatabaseSync(p) as unknown as SqliteDatabase });
    assert.equal(typeof ok, 'function');
    const worker = ok!({ run: async () => ({ kind: 'done' }) });
    worker.dispose();
    assert.deepEqual(notices, []);
    const none = createQueueFactory({ ...base, path: queuePathOf(dir, 'k2'), openDatabase: () => { throw new Error("Cannot find module 'node:sqlite'"); } });
    assert.equal(none, undefined, 'no queue: the chat is disabled');
    assert.deepEqual(notices, [CHAT_DISABLED_NO_SQLITE_NOTICE], 'said once, plainly');
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }

  // THE WIRING in extension.ts, and the engines.
  const ext = code(read('..', '..', 'extension.ts'));
  assert.match(ext, /const chatQueue = chatSelection\.kind === 'recovery' \? undefined : createQueueFactory\(\{/);
  assert.match(ext, /path: selectedPaths\?\.queuePath \?\? queuePathOf\(PATHS\.insrc, chatRepoKey\)/, 'verified generations route explicitly; unmigrated queues keep the native legacy path');
  assert.match(ext, /gitTopLevel: \(?cwd\)? => execFileSync\('git', \['-C', cwd, 'rev-parse', '--show-toplevel'\]/);
  assert.match(ext, /createRequire\(import\.meta\.url\)\('node:sqlite'\)/, 'node:sqlite is loaded lazily, inside openDatabase');
  assert.doesNotMatch(ext, /from 'node:sqlite'/, 'never imported at the top (that would fail the whole extension)');
  assert.match(ext, /windowKey: windowKeyOf\(\s*\{ get: \(k\) => context\.workspaceState\.get<string>\(k\), update: \(k, v\) => context\.workspaceState\.update\(k, v\) \}/);
  assert.match(ext, /isAlive: processAliveCheck\(defaultIsAlive, defaultProcessStartTime\),/);
  assert.match(ext, /notify: \(message\) => void vscode\.window\.showWarningMessage\(message\),/);
  assert.match(ext, /\.\.\.\(chatQueue !== undefined \? \{ queue: chatQueue \} : \{\}\),/, 'the host is built with the queue when there is one');
  const pkg = JSON.parse(read('..', '..', '..', 'package.json')) as { engines: Record<string, string> };
  assert.deepEqual(pkg.engines, { vscode: '^1.141.0', node: '>=22.13' });
});

test('when the queue cannot be opened the chat is disabled with a notice chosen by cause (node:sqlite cannot load, newer plugin, any other failure), each saying the chat is disabled, shown once', async () => {
  const { StoreUnavailable } = await import('../chat-queue-store.js');
  const dir = mkdtempSync(join(tmpdir(), 'insrc-queue-causes-'));
  const base = { now: () => Date.now(), pluginVersion: 't', claim: { windowKey: 'w', pid: process.pid }, isAlive: () => false };
  const cases: Array<[string, () => never, string]> = [
    ['node:sqlite cannot load (message)', () => { throw new Error("Cannot find module 'node:sqlite'"); }, CHAT_DISABLED_NO_SQLITE_NOTICE],
    ['node:sqlite cannot load (code)', () => { throw Object.assign(new Error('No such built-in module: node:sqlite'), { code: 'ERR_UNKNOWN_BUILTIN_MODULE' }); }, CHAT_DISABLED_NO_SQLITE_NOTICE],
    ['newer plugin', () => { throw new StoreUnavailable('the queue was made by a newer plugin (schema 9)'); }, CHAT_DISABLED_NEWER_PLUGIN_NOTICE],
    ['any other failure', () => { throw new Error('disk image is malformed'); }, chatDisabledOtherNotice('disk image is malformed')],
  ];
  for (const [label, open, expected] of cases) {
    const notices: string[] = [];
    const factory = createQueueFactory({ ...base, path: join(dir, 'q.sqlite'), openDatabase: open, log: { warn: () => {}, error: () => {} }, notify: (m) => void notices.push(m) });
    assert.equal(factory, undefined, `${label}: no queue`);
    assert.equal(chatIsOffered(factory), false, `${label}: the chat is not offered`);
    assert.deepEqual(notices, [expected], `${label}: one notice, for its cause`);
    assert.match(notices[0]!, /^The chat is disabled in this window: /, `${label}: it says the chat is disabled`);
  }
  assert.deepEqual(
    [CHAT_DISABLED_NO_SQLITE_NOTICE, CHAT_DISABLED_NEWER_PLUGIN_NOTICE, chatDisabledOtherNotice('x')].map((n) => /Messages run as before/.test(n)),
    [false, false, false],
    'no notice still promises a direct path',
  );
  rmSync(dir, { recursive: true, force: true });
  assert.equal(classifyOpenFailure(new Error('weird')), 'other');
  assert.equal(chatIsOffered(() => undefined), true, 'with a queue factory the chat is offered');
});

// ISSUE-056392991699e275 (LLD-ef5bf06eac921582-s1 t6): this window's identity at activation.
test('owner identity capture: a throwing reader yields undefined and one warning', () => {
  const warnings: string[] = [];
  assert.equal(captureOwnerIdentity(77, (m) => warnings.push(m), () => { throw new Error('unsupported platform'); }), undefined);
  assert.equal(warnings.length, 1, 'one warning');
  assert.match(warnings[0]!, /pid 77.*could not be read.*unsupported platform/);
  const quiet: string[] = [];
  assert.equal(captureOwnerIdentity(77, (m) => quiet.push(m), () => undefined), undefined, 'an unreadable identity is no identity');
  assert.equal(quiet.length, 1);
  const none: string[] = [];
  assert.equal(captureOwnerIdentity(77, (m) => none.push(m), () => 'linux:boot:9'), formatOwnerIdentity(77, 'linux:boot:9'));
  assert.deepEqual(none, [], 'no warning when the identity is read');
});

test('extension wiring: hostStartedAt is passed wherever hostPid: process.pid is passed, with the identity-aware isAlive', () => {
  const ext = code(read('..', '..', 'extension.ts'));
  assert.match(ext, /const chatHostStartedAt = captureOwnerIdentity\(process\.pid, \(m\) => panelLog\.warn\(m\)\);/, 'captured once at activation, warning through the panel log');
  assert.match(ext, /const chatOwnerIsAlive = processAliveCheck\(defaultIsAlive, defaultProcessStartTime, defaultIdentityOf\);/);
  const sites = [...ext.matchAll(/hostPid: process\.pid,[^\n]*\n?[^\n]*/g)].map((m) => m[0]);
  assert.equal(sites.length, 3, 'the chat host, the chat locks and the file session locks');
  for (const site of sites) assert.match(site, /hostStartedAt: chatHostStartedAt/, `identity beside hostPid in: ${site}`);
  assert.match(ext, /hostPid: process\.pid,\s*\.\.\.\(chatHostStartedAt !== undefined \? \{ hostStartedAt: chatHostStartedAt \} : \{\}\),\s*isAlive: chatOwnerIsAlive,/, 'chat host');
  assert.match(ext, /createChatLocks\(\{[^}]*hostPid: process\.pid, \.\.\.\(chatHostStartedAt !== undefined \? \{ hostStartedAt: chatHostStartedAt \} : \{\}\), isAlive: chatOwnerIsAlive,/, 'chat locks');
  assert.match(ext, /createFileSessionLocks\(\{[^}]*hostPid: process\.pid, \.\.\.\(chatHostStartedAt !== undefined \? \{ hostStartedAt: chatHostStartedAt \} : \{\}\), isAlive: chatOwnerIsAlive,/, 'file session locks');
});

// ISSUE-056392991699e275 (LLD-99660481453d1482-s1 t1): the chat-side owner marker reader.
const BOOT = '70778aaf-5db4-4c4c-b294-bf25dae5387a';
/** A /proc/<pid>/stat line whose command name has ')' and spaces; field 3 = state, field 22 = start ticks. */
const statLine = (pid: number, state: string, ticks: number, comm = 'kworker/0:1) x (events') =>
  `${pid} (${comm}) ${state} 2 0 0 0 -1 69238880 0 0 0 0 0 0 0 0 0 20 1 0 ${ticks} 0 0 18446744073709551615`;
const enoent = (path: string) => Object.assign(new Error(`ENOENT: ${path}`), { code: 'ENOENT' });
function linuxFs(files: Record<string, string | Error | (() => string)>) {
  const reads: string[] = [];
  const readFile = (path: string): string => {
    reads.push(path);
    const f = files[path];
    if (f === undefined) throw enoent(path);
    if (f instanceof Error) throw f;
    return typeof f === 'function' ? f() : f;
  };
  return { reads, deps: { platform: 'linux' as const, readFile } };
}

test('owner marker reader: linux reads only stat and boot_id; a kernel thread (empty cmdline) yields its own start marker', () => {
  const fs = linuxFs({ '/proc/4/stat': statLine(4, 'I', 22), '/proc/4/cmdline': '', '/proc/sys/kernel/random/boot_id': `${BOOT}\n` });
  assert.equal(defaultIdentityOf(4, fs.deps), `linux:${BOOT}:22`);
  assert.ok(fs.reads.every((path) => path === '/proc/4/stat' || path === '/proc/sys/kernel/random/boot_id'), `reads: ${fs.reads.join(', ')}`);
  assert.ok(!fs.reads.some((path) => path.endsWith('/cmdline')), 'never reads the command line');
});

test('owner marker reader: linux ENOENT and zombie yield undefined; EACCES, blank boot_id and a tick change between reads throw', () => {
  assert.equal(defaultIdentityOf(5, linuxFs({ '/proc/sys/kernel/random/boot_id': BOOT }).deps), undefined, 'ENOENT: absent');
  assert.equal(defaultIdentityOf(5, linuxFs({ '/proc/5/stat': statLine(5, 'Z', 9), '/proc/sys/kernel/random/boot_id': BOOT }).deps), undefined, 'zombie');
  const eacces = Object.assign(new Error('EACCES'), { code: 'EACCES' });
  assert.throws(() => defaultIdentityOf(5, linuxFs({ '/proc/5/stat': eacces, '/proc/sys/kernel/random/boot_id': BOOT }).deps), /EACCES/);
  assert.throws(() => defaultIdentityOf(5, linuxFs({ '/proc/5/stat': statLine(5, 'S', 9), '/proc/sys/kernel/random/boot_id': '  \n' }).deps), /boot id/);
  let n = 0;
  const changing = () => statLine(5, 'S', n++ === 0 ? 9 : 10);
  assert.throws(() => defaultIdentityOf(5, linuxFs({ '/proc/5/stat': changing, '/proc/sys/kernel/random/boot_id': BOOT }).deps), /changed during identity capture/);
});

test("owner marker reader: darwin runs ps with TZ=UTC and LC_ALL=C and returns 'darwin-utc:<lstart>'; absent yields undefined; unparsable while present throws", () => {
  const calls: number[] = [];
  const darwin = (out: string | Error, probe: 'present' | 'absent' | 'unknown' = 'present') => ({
    platform: 'darwin' as const,
    runPs: (pid: number) => { calls.push(pid); if (out instanceof Error) throw out; return out; },
    probe: () => probe,
  });
  assert.equal(defaultIdentityOf(42, darwin('Fri Dec 11  20:09:03 2026     Ss\n')), 'darwin-utc:Fri Dec 11 20:09:03 2026');
  assert.deepEqual(calls, [42]);
  assert.equal(defaultIdentityOf(42, darwin('Fri Dec 11 20:09:03 2026 Z')), undefined, 'zombie');
  assert.equal(defaultIdentityOf(42, darwin(new Error('exit 1'), 'absent')), undefined, 'ps failed and the pid is gone');
  assert.equal(defaultIdentityOf(42, darwin('', 'absent')), undefined);
  assert.throws(() => defaultIdentityOf(42, darwin('garbage', 'present')), /cannot verify/);
  assert.throws(() => defaultIdentityOf(42, darwin(new Error('timeout'), 'unknown')), /cannot verify/);
  // the production ps runner pins the time zone and locale
  const src = readFileSync(fileURLToPath(new URL('../chat-queue-setup.ts', import.meta.url)), 'utf8');
  assert.match(src, /execFileSync\('ps', \['-p', String\(pid\), '-o', 'lstart=,stat='\][^\n]*env: \{ \.\.\.process\.env, TZ: 'UTC', LC_ALL: 'C' \}/);
});

test('owner marker reader: other platforms and invalid pids throw', () => {
  assert.throws(() => defaultIdentityOf(42, { platform: 'win32' }), /unsupported on win32/);
  for (const pid of [0, -1, 1.5, Number.NaN]) assert.throws(() => defaultIdentityOf(pid, { platform: 'linux', readFile: () => '' }), /invalid process id/);
});

test('owner marker reader live: this process and a real kernel thread pid yield linux markers on this host', { skip: process.platform !== 'linux' }, () => {
  const boot = readFileSync('/proc/sys/kernel/random/boot_id', 'utf8').trim();
  const ownStat = readFileSync(`/proc/${process.pid}/stat`, 'utf8');
  const ticks = ownStat.slice(ownStat.lastIndexOf(')') + 2).split(' ')[19];
  assert.equal(defaultIdentityOf(process.pid), `linux:${boot}:${ticks}`);
  // a kernel thread: its /proc/<pid>/cmdline is empty
  const kthread = readdirSync('/proc').filter((n) => /^\d+$/.test(n)).map(Number).sort((a, b) => a - b).find((pid) => {
    try { return readFileSync(`/proc/${pid}/cmdline`, 'utf8') === '' && !readFileSync(`/proc/${pid}/stat`, 'utf8').includes(') Z'); } catch { return false; }
  });
  assert.ok(kthread !== undefined, 'a kernel thread is visible in /proc');
  assert.match(defaultIdentityOf(kthread) ?? '', new RegExp(`^linux:${boot}:\\d+$`));
});

// ISSUE-056392991699e275 (LLD-99660481453d1482-s1 t2): only the marker kinds the reader produces are usable.
test("owner identity: parse accepts linux: and darwin-utc: markers and rejects a superseded 'darwin:' marker", () => {
  assert.deepEqual(parseOwnerIdentity(`7@linux:${BOOT}:22`), { pid: 7, startedAt: `linux:${BOOT}:22` });
  assert.deepEqual(parseOwnerIdentity('7@darwin-utc:Fri Dec 11 20:09:03 2026'), { pid: 7, startedAt: 'darwin-utc:Fri Dec 11 20:09:03 2026' });
  for (const bad of ['7@darwin:Fri Dec 11 20:09:03 2026', '7@linux:boot', '7@linux::22', '7@linux:boot:2x', '7@darwin-utc:', '7@win32:1', '7@other']) {
    assert.equal(parseOwnerIdentity(bad), undefined, bad);
  }
});

test('processAliveCheck: an identity whose marker kind is rejected behaves as no identity', () => {
  let read = 0;
  const reader = () => { read++; return 'darwin-utc:Sat Dec 12 01:00:00 2026'; };
  const old = '9@darwin:Fri Dec 11 20:09:03 2026';
  for (const bare of [true, false]) {
    const withIdentity = processAliveCheck(() => bare, () => undefined, reader)(9, undefined, old);
    const without = processAliveCheck(() => bare, () => undefined, reader)(9);
    assert.equal(withIdentity, without, `bare probe ${bare}`);
    assert.equal(withIdentity, bare);
  }
  assert.equal(read, 0, 'a rejected identity is never compared');
});

test('owner marker reader: a kernel thread (empty cmdline) yields its own start marker, so a recorded owner identity on that pid reads departed', () => {
  // the crashed window was pid 4 started at tick 5322357; pid 4 is now a kernel thread started at tick 22
  const fs = linuxFs({ '/proc/4/stat': statLine(4, 'I', 22), '/proc/4/cmdline': '', '/proc/sys/kernel/random/boot_id': BOOT });
  const alive = processAliveCheck(() => true, () => undefined, (pid) => defaultIdentityOf(pid, fs.deps));
  assert.equal(alive(4, undefined, formatOwnerIdentity(4, `linux:${BOOT}:5322357`)), false, 'departed');
  assert.equal(alive(4, undefined, formatOwnerIdentity(4, `linux:${BOOT}:22`)), true, 'the same kernel thread would match');
});
