import { execFile, spawn } from 'node:child_process';
import { Duplex } from 'node:stream';
import { fileURLToPath } from 'node:url';
import { MANAGED_TEMP_LAUNCH_MODE, TempOwnershipError, currentManagedTempOwner } from './managed-temp-ownership.js';
import type { LaunchReservation, ManagedTempOwnership, TempOwner } from './managed-temp-ownership.js';
import type { ProcessGroupResult } from './process-group.js';

export interface ManagedTempLaunchOptions {
  readonly cwd?: string;
  readonly env?: NodeJS.ProcessEnv;
  readonly stdin?: string;
  readonly timeoutMs: number;
  readonly signal?: AbortSignal;
  readonly maxOutputBytes?: number;
}

export type ManagedTempLaunchAuthority = Pick<ManagedTempOwnership,
  'launchSupervisor' | 'reserveLaunch' | 'bindBorrower' | 'armBorrower' | 'confirmQuiescence'>;

export function managedTempSupervisorPath(): string {
  const testOverride = process.env['INSRC_TEST_HOOKS'] === '1' ? process.env['INSRC_TEST_MANAGED_TEMP_SUPERVISOR'] : undefined;
  return testOverride ?? fileURLToPath(new URL('../../out/bin/insrc-source-actor', import.meta.url));
}

export function probeManagedTempSupervisor(): Promise<boolean> {
  if (process.platform !== 'linux') return Promise.resolve(false);
  return new Promise(resolve => {
    execFile(managedTempSupervisorPath(), [`${MANAGED_TEMP_LAUNCH_MODE}-probe`], {
      env: {}, timeout: 2000, maxBuffer: 256,
    }, (error, output) => resolve(error === null && output === `SUPPORTED ${MANAGED_TEMP_LAUNCH_MODE}\n`));
  });
}

function waitForGate(channel: Duplex, pid: number, reservation: LaunchReservation): Promise<TempOwner> {
  return new Promise((resolve, reject) => {
    let pending = '';
    const finish = (error: Error | undefined, owner?: TempOwner) => {
      clearTimeout(timer);
      channel.off('data', data);
      channel.off('end', end);
      channel.off('close', end);
      if (error !== undefined) reject(error);
      else if (owner !== undefined) resolve(owner);
    };
    const end = () => finish(new TempOwnershipError('Managed temp supervisor closed before reaching the launch gate'));
    const data = (chunk: Buffer) => {
      pending += chunk.toString('ascii');
      if (pending.length > 512) {
        finish(new TempOwnershipError('Invalid managed temp supervisor handshake'));
        return;
      }
      if (!pending.includes('\n')) return;
      const [state, token, reportedPid, identity, extra] = pending.trim().split(' ');
      if (state !== 'WAITING' || token !== reservation.token || reportedPid !== String(pid)
        || identity === undefined || extra !== undefined) {
        finish(new TempOwnershipError('Managed temp supervisor handshake does not identify the reserved launch'));
      } else {
        finish(undefined, { pid, identity });
      }
    };
    const timer = setTimeout(end, 10_000);
    channel.on('data', data);
    channel.once('end', end);
    channel.once('close', end);
  });
}

function commandEnvironment(env: NodeJS.ProcessEnv): Buffer {
  const values: string[] = [];
  for (const [key, value] of Object.entries(env)) {
    if (value === undefined) continue;
    if (key.length === 0 || key.includes('=') || key.includes('\0') || value.includes('\0')) {
      throw new TempOwnershipError('Invalid managed subprocess environment');
    }
    values.push(`${key}=${value}\0`);
  }
  const bytes = Buffer.from(values.join(''));
  if (bytes.length > 128 * 1024 || values.length > 4096) throw new TempOwnershipError('Managed subprocess environment is too large');
  return Buffer.concat([Buffer.from(`ENV ${bytes.length}\n`), bytes]);
}

/** Run a child under a reservation and the Linux subreaper's durable drain proof. */
export async function runManagedTempProcess(
  ownership: ManagedTempLaunchAuthority, launch: string | LaunchReservation,
  command: string, args: readonly string[], options: ManagedTempLaunchOptions,
): Promise<ProcessGroupResult> {
  if (!Number.isSafeInteger(options.timeoutMs) || options.timeoutMs <= 0) throw new TempOwnershipError('Managed temp launch requires a bounded timeout');
  if (options.maxOutputBytes !== undefined && (!Number.isSafeInteger(options.maxOutputBytes) || options.maxOutputBytes <= 0)) {
    throw new TempOwnershipError('Managed temp launch output limit must be positive');
  }
  const start = Date.now();
  const owner = currentManagedTempOwner();
  if (options.signal?.aborted === true) {
    return { stdout: '', stderr: '', exitCode: -1, timedOut: false, durationMs: 0, aborted: true };
  }
  const environment = commandEnvironment(options.env ?? process.env);
  const reservation = typeof launch === 'string' ? await ownership.reserveLaunch(launch, owner) : launch;
  const child = spawn(ownership.launchSupervisor, [
    MANAGED_TEMP_LAUNCH_MODE, reservation.receiptDirectory, reservation.token, String(owner.pid), command, ...args,
  ], { cwd: options.cwd, env: {}, stdio: ['pipe', 'pipe', 'pipe', 'pipe'] });
  let stdout = '', stderr = '', timedOut = false, aborted = false, spawnError: Error | undefined;
  let remainingOutput = options.maxOutputBytes ?? Infinity;
  let truncated = false;
  const capture = (chunk: Buffer): string => {
    const accepted = Math.min(remainingOutput, chunk.length);
    remainingOutput -= accepted;
    truncated ||= accepted < chunk.length;
    return chunk.subarray(0, accepted).toString('utf8');
  };
  child.stdout?.on('data', (chunk: Buffer) => { stdout += capture(chunk); });
  child.stderr?.on('data', (chunk: Buffer) => { stderr += capture(chunk); });
  child.on('error', error => { spawnError = error; });
  child.stdin?.on('error', () => {});
  const exited = new Promise<number>(resolve => child.once('close', code => resolve(code ?? -1)));
  const channel = child.stdio[3];
  if (!(channel instanceof Duplex) || child.pid === undefined) {
    if (channel instanceof Duplex) { channel.on('error', () => {}); channel.destroy(); }
    await exited;
    throw new TempOwnershipError('Qualified managed temp launch supervisor is unavailable', { cause: spawnError });
  }
  channel.on('error', () => channel.destroy());
  const onAbort = () => { aborted = true; channel.destroy(); };
  const timer = setTimeout(() => { timedOut = true; channel.destroy(); }, options.timeoutMs);
  options.signal?.addEventListener('abort', onAbort, { once: true });
  try {
    const ready = waitForGate(channel, child.pid, reservation);
    if (options.signal?.aborted) onAbort();
    const monitor = await ready;
    const proof = { owner, monitor };
    await ownership.bindBorrower(reservation.reservationId, proof);
    if (!channel.destroyed) {
      const arm = await ownership.armBorrower(reservation.reservationId, proof);
      if (!channel.destroyed) channel.write(Buffer.concat([Buffer.from(`GO ${arm}\n`), environment]));
    }
    child.stdin?.end(options.stdin ?? '');
    const exitCode = await exited;
    await ownership.confirmQuiescence(reservation.reservationId);
    if (truncated) stderr += '\n[managed launch output truncated]';
    return { stdout, stderr, exitCode, timedOut, durationMs: Date.now() - start, ...(aborted ? { aborted: true } : {}) };
  } catch (error) {
    channel.destroy();
    child.stdin?.end();
    await exited;
    throw error;
  } finally {
    clearTimeout(timer);
    options.signal?.removeEventListener('abort', onAbort);
  }
}
