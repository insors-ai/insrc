import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { NativeRpc } from './helpers/native-codex-rpc.js';

test('NativeRpc rejects pending calls and closes on cancellation', { timeout: 10_000 }, async t => {
 const controller = new AbortController();
 const rpc = new NativeRpc(process.execPath, ['-e', 'process.stdin.resume()'], process.cwd(), AbortSignal.any([controller.signal, t.signal]));
 const pending = assert.rejects(rpc.call('never-replies', {}), /cancelled/);
 controller.abort();
 try {
  await pending;
  await rpc.close();
  await assert.rejects(rpc.call('after-cancel', {}), /cancelled/);
  assert.strictEqual(rpc.close(), rpc.close(), 'disposal is idempotent');
 } finally { await rpc.close(); }
});

test('NativeRpc refuses pre-cancelled startup without spawning', () => {
 const controller = new AbortController(); controller.abort();
 assert.throws(() => new NativeRpc(process.execPath, [], process.cwd(), controller.signal), { name: 'AbortError' });
});

test('NativeRpc handles spawn failure without waiting for an RPC timeout', { timeout: 10_000 }, async t => {
 const rpc = new NativeRpc('/insrc-nonexistent-native-rpc-binary', [], process.cwd(), t.signal);
 try { await assert.rejects(rpc.call('initialize', {}), /ENOENT/); }
 finally { await rpc.close(); }
});

test('NativeRpc disposes descendants retaining stdio after parent exit', { skip: process.platform !== 'linux', timeout: 10_000 }, async t => {
 const root = mkdtempSync(join(tmpdir(), 'insrc-native-rpc-exit-'));
 const pidfile = join(root, 'pid');
 const child = `require('node:fs').writeFileSync(${JSON.stringify(pidfile)},String(process.pid));process.send('ready');setInterval(()=>{},1000)`;
 const parent = `const p=require('node:child_process').spawn(process.execPath,['-e',${JSON.stringify(child)}],{stdio:['ignore',1,2,'ipc']});p.on('message',()=>process.exit(0));`;
 const rpc = new NativeRpc(process.execPath, ['-e', parent], process.cwd(), t.signal);
 let descendant: number | undefined;
 try {
  // The parent's exit-time group sweep must release the inherited pipes.
  await rpc.closed;
  descendant = Number(readFileSync(pidfile, 'utf8'));
  let state: string | undefined;
  try { const stat = readFileSync(`/proc/${descendant}/stat`, 'utf8'); state = stat.slice(stat.lastIndexOf(')') + 2).split(' ')[0]; }
  catch (err) { if ((err as NodeJS.ErrnoException).code !== 'ENOENT') throw err; }
  assert.ok(state === undefined || state === 'Z', `owned descendant must no longer execute; observed ${state}`);
  // Some container init processes do not reap orphan zombies promptly. Such
  // a group is explicitly unconfirmed, never silently declared disposed.
  try { await rpc.close(); }
  catch (err) { assert.match((err as Error).message, /disposal is unconfirmed: group_not_empty/); }
 } finally {
  if (descendant !== undefined) { try { process.kill(descendant, 'SIGKILL'); } catch {} }
  await rpc.close().catch(() => {});
  rmSync(root, { recursive: true, force: true });
 }
});
