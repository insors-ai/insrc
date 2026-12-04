import { spawn } from 'node:child_process';
import type { ChildProcessWithoutNullStreams } from 'node:child_process';
import { createInterface } from 'node:readline';
import { killProcessGroup, observeOwnedProcessDisposal } from '../../../../shared/process-group.js';

/** Interactive test client; owns only its newly-created process group. */
export class NativeRpc {
 readonly child: ChildProcessWithoutNullStreams;
 private serial = 0;
 private pending = new Map<number, { resolve: (value: any) => void; reject: (error: Error) => void; timer: ReturnType<typeof setTimeout> }>();
 readonly notifications: any[] = [];
 private stderr = '';
 private failure: Error | undefined;
 private closing: Promise<void> | undefined;
 readonly closed: Promise<void>;
 private readonly disposal: ReturnType<typeof observeOwnedProcessDisposal>;

 constructor(command: string, args: string[], cwd: string, signal?: AbortSignal) {
  signal?.throwIfAborted();
  this.child = spawn(command, args, { cwd, stdio: 'pipe', detached: process.platform !== 'win32' });
  this.disposal = observeOwnedProcessDisposal(this.child);
  this.child.stderr.on('data', b => { this.stderr = (this.stderr + b.toString()).slice(-10_000); });
  const abort = () => { this.fail(new Error('Native app-server cancelled')); this.kill(); };
  this.closed = new Promise(resolve => {
   this.child.once('close', () => {
    signal?.removeEventListener('abort', abort);
    this.fail(new Error('Native app-server closed: ' + this.stderr));
    resolve();
   });
  });
  // A descendant can keep stdio open after the parent exits. Sweep the group
  // on exit, before waiting for close, exactly as the one-shot runner does.
  this.child.once('exit', () => { this.fail(new Error('Native app-server exited: ' + this.stderr)); this.kill(); });
  this.child.on('error', err => { this.fail(err); this.kill(); });
  this.child.stdin.on('error', err => { this.fail(err); this.kill(); });
  createInterface({ input: this.child.stdout }).on('line', line => {
   let m: any; try { m = JSON.parse(line); } catch { return; }
   if (m.method === undefined && typeof m.id === 'number' && this.pending.has(m.id)) {
    const p = this.pending.get(m.id)!; clearTimeout(p.timer); this.pending.delete(m.id);
    m.error ? p.reject(new Error(JSON.stringify(m.error))) : p.resolve(m.result);
   } else this.notifications.push(m);
  });
  signal?.addEventListener('abort', abort, { once: true });
  if (signal?.aborted) abort();
 }

 private fail(error: Error) {
  this.failure ??= error;
  for (const p of this.pending.values()) { clearTimeout(p.timer); p.reject(error); }
  this.pending.clear();
 }

 private kill() {
  if (this.child.pid !== undefined) killProcessGroup(this.child.pid);
 }

 notify(method: string) {
  if (this.failure !== undefined) throw this.failure;
  this.child.stdin.write(JSON.stringify({ method, params: {} }) + '\n');
 }

 call(method: string, params: unknown): Promise<any> {
  if (this.failure !== undefined) return Promise.reject(this.failure);
  const id = ++this.serial;
  return new Promise((resolve, reject) => {
   const timer = setTimeout(() => { this.pending.delete(id); reject(new Error(`Native RPC ${method} timed out`)); }, 30_000);
   this.pending.set(id, { resolve, reject, timer });
   this.child.stdin.write(JSON.stringify({ id, method, params }) + '\n');
  });
 }

 close(): Promise<void> {
  return this.closing ??= this.dispose();
 }

 private async dispose() {
  this.fail(new Error('Native app-server disposing'));
  this.child.stdin.end();
  this.kill();
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
   await Promise.race([this.closed, new Promise<never>((_, reject) => {
    timer = setTimeout(() => reject(new Error('Native app-server disposal is unconfirmed: child did not close')), 5000);
   })]);
   const disposal = this.disposal();
   if (disposal.state !== 'confirmed') throw new Error(`Native app-server disposal is unconfirmed: ${disposal.reason}`);
  } finally { clearTimeout(timer); }
 }
}
