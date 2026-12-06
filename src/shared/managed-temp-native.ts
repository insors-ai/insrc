import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const binary = fileURLToPath(new URL('../../out/bin/insrc-managed-temp-removal', import.meta.url));

/** Retain the inherited descriptor and wait for exact helper closure before returning. */
export function managedTempNativeAt(args: readonly string[], fd: number, input?: string): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    const child = spawn(binary, [...args], {
      env: {}, stdio: ['pipe', 'pipe', 'pipe', fd], timeout: 10_000, killSignal: 'SIGKILL',
    });
    const chunks: Buffer[] = [];
    let length = 0, errorText = '', failure: Error | undefined;
    if (!child.stdin || !child.stdout || !child.stderr) {
      failure = new Error('Managed temp native helper has no bounded I/O channel');
      child.kill('SIGKILL');
    }
    child.once('error', error => { failure = error; });
    child.stdout?.on('data', (chunk: Buffer) => {
      length += chunk.length;
      if (length > 8 * 1024 * 1024 + 1024) {
        failure = new Error('Managed temp native response exceeded its bound');
        child.kill('SIGKILL');
      } else chunks.push(chunk);
    });
    child.stderr?.on('data', (chunk: Buffer) => { errorText = (errorText + chunk.toString('utf8')).slice(0, 1024); });
    child.stdin?.on('error', () => {});
    child.stdin?.end(input ?? '');
    child.once('close', (code, signal) => {
      if (failure || code !== 0 || signal !== null) reject(failure ?? new Error(`Managed temp native operation failed: ${code ?? signal}: ${errorText}`));
      else resolve(Buffer.concat(chunks));
    });
  });
}

export function darwinControlPath(path: string): { fd: number; name: string } | undefined {
  if (process.platform !== 'darwin') return undefined;
  const match = /^\/dev\/fd\/(\d+)\/([^/]+)$/.exec(path);
  if (match?.[1] === undefined || match[2] === undefined || !Number.isSafeInteger(Number(match[1]))) return undefined;
  return { fd: Number(match[1]), name: match[2] };
}
