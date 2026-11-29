/** Qualification-only retained process/group ownership; never discovers PIDs. */
import { spawn, type ChildProcess } from 'node:child_process';
import { mkdirSync, writeFileSync, unlinkSync, appendFileSync } from 'node:fs';
import { join } from 'node:path';
import { randomUUID } from 'node:crypto';
import { observeOwnedProcessDisposal } from '../../../../../src/shared/process-group.js';
export interface ScratchOwnedResult {
  readonly exitCode: number; readonly signal: string | null; readonly stdout: string; readonly stderr: string;
  readonly timedOut: boolean; readonly aborted: boolean; readonly durationMs: number;
  readonly evidenceError?: string | undefined;
  readonly disposal: ReturnType<ReturnType<typeof observeOwnedProcessDisposal>>;
}
export async function startScratchOwnedProcess(command: string, args: readonly string[], options: { cwd: string; env?: NodeJS.ProcessEnv; timeoutMs: number; signal?: AbortSignal; log: string; stdout?: (chunk: Buffer) => void }): Promise<{ child: ChildProcess; result: Promise<ScratchOwnedResult>; stop(): Promise<ScratchOwnedResult> }> {
  const { participantContext } = await import(new URL('../../../../../scripts/test-harness/context.mjs', import.meta.url).href);
  const { registerChild } = await import(new URL('../../../../../scripts/test-harness/process.mjs', import.meta.url).href);
  const context = participantContext();
  writeFileSync(options.log, '', { flag: 'wx', mode: 0o600 });
  const child = spawn(command, [...args], { cwd: options.cwd, env: options.env, detached: process.platform !== 'win32', stdio: ['ignore', 'pipe', 'pipe'] });
  registerChild(child, context);
  const observe = observeOwnedProcessDisposal(child), started = performance.now();
  const directory = join(context.workspace, 'actors'); mkdirSync(directory, { recursive: true });
  const marker = join(directory, `scratch-group-${randomUUID()}.json`);
  writeFileSync(marker, JSON.stringify({ runId: context.runId, kind: 'owned-group', pid: child.pid ?? null }), { flag: 'wx', mode: 0o600 });
  let stdout = '', stderr = '', timedOut = false, aborted = false, groupGone = false, evidenceError: string | undefined, force: ReturnType<typeof setTimeout> | undefined;
  const signal = (name: NodeJS.Signals) => {
    if (!child.pid || groupGone) return;
    try { if (process.platform === 'win32') child.kill(name); else process.kill(-child.pid, name); }
    catch (error) { if ((error as NodeJS.ErrnoException).code === 'ESRCH') groupGone = true; else evidenceError ??= String(error); }
  };
  const stop = () => { signal('SIGTERM'); force ??= setTimeout(() => signal('SIGKILL'), 1000); };
  process.on('SIGTERM', stop); process.on('SIGINT', stop);
  const abort = () => { aborted = true; signal('SIGKILL'); };
  const log = (chunk: Buffer) => { if (evidenceError) return; try { appendFileSync(options.log, chunk); } catch (error) { evidenceError = String(error); stop(); } };
  const deadline = setTimeout(() => { timedOut = true; signal('SIGKILL'); }, options.timeoutMs);
  const result = new Promise<ScratchOwnedResult>((resolveResult, reject) => {
    child.once('error', error => { stderr += String(error); });
    child.stdout?.on('data', (chunk: Buffer) => { log(chunk); stdout = (stdout + chunk.toString()).slice(-16000); options.stdout?.(chunk); });
    child.stderr?.on('data', (chunk: Buffer) => { log(chunk); stderr = (stderr + chunk.toString()).slice(-16000); });
    child.once('exit', stop);
    child.once('close', (code, exitSignal) => { void (async () => {
      process.off('SIGTERM', stop); process.off('SIGINT', stop); clearTimeout(deadline); options.signal?.removeEventListener('abort', abort);
      const end = performance.now() + 5000;
      while (observe().state !== 'confirmed' && performance.now() < end) await new Promise(accept => setTimeout(accept, 10));
      clearTimeout(force); const disposal = observe();
      if (disposal.state === 'confirmed') { groupGone = true; unlinkSync(marker); }
      resolveResult({ exitCode: code ?? -1, signal: exitSignal, stdout, stderr, timedOut, aborted, durationMs: performance.now() - started, disposal, ...(evidenceError ? { evidenceError } : {}) });
    })().catch(reject); });
  });
  options.signal?.addEventListener('abort', abort, { once: true }); if (options.signal?.aborted) abort();
  return { child, result, stop: async () => { stop(); return result; } };
}
