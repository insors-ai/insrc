import { spawn } from 'node:child_process';
import type { Socket } from 'node:net';
import { fileURLToPath } from 'node:url';
import type { TempOwner } from '../shared/managed-temp-ownership.js';

export function managedTempSupervisorPath(): string {
  const testOverride = process.env['INSRC_TEST_HOOKS'] === '1' ? process.env['INSRC_TEST_MANAGED_TEMP_SUPERVISOR'] : undefined;
  return testOverride ?? fileURLToPath(new URL('../../out/bin/insrc-source-actor', import.meta.url));
}

/** The Unix peer is observed on a duplicate of the live descriptor, never from wire metadata. */
export async function managedTempSocketPeer(socket: Socket): Promise<TempOwner | null> {
  if (process.platform !== 'linux') return null;
  const fd = (socket as Socket & { _handle?: { fd?: number } })._handle?.fd;
  if (fd === undefined || fd < 0) return null;
  try {
    const observer = spawn(managedTempSupervisorPath(), ['managed-temp-peer'], {
      env: {}, stdio: ['ignore', 'pipe', 'ignore', fd], timeout: 2000,
    });
    const response = await new Promise<string | undefined>(resolve => {
      let output = '';
      observer.stdout?.on('data', (chunk: Buffer) => {
        output += chunk.toString('ascii');
        if (output.length > 256) { observer.kill(); resolve(undefined); }
      });
      observer.once('error', () => resolve(undefined));
      observer.once('close', code => resolve(code === 0 ? output : undefined));
    });
    const match = /^PEER ([1-9]\d*) (linux:[a-f0-9-]{36}:\d+)\n$/.exec(response ?? '');
    if (match?.[1] === undefined || match[2] === undefined || !Number.isSafeInteger(Number(match[1]))) return null;
    return { pid: Number(match[1]), identity: match[2] };
  } catch {
    return null;
  }
}
