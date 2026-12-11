/** One lock identity shared by ordinary synchronous saves and conditional Q&A writes. */
import { createHash } from 'node:crypto';
import { realpathSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { acquireVibeConfigLock, nodeVibeConfigFs } from '../../../src/shared/vibe-config-access.js';
import { sessionFileName } from './session-output.js';

const lockWait = new Int32Array(new SharedArrayBuffer(4));
export function acquireSessionFileLock(lockRoot: string, root: string, id: string, waitMs: number): (() => void) | undefined {
  let canonical: string;
  try { canonical = realpathSync(root); } catch { canonical = resolve(root); }
  const lockPath = join(lockRoot, createHash('sha256').update(join(canonical, sessionFileName(id))).digest('hex'));
  const deadline = performance.now() + waitMs;
  for (;;) {
    const lock = acquireVibeConfigLock(lockPath, nodeVibeConfigFs);
    if ('release' in lock) return lock.release;
    const remaining = deadline - performance.now();
    if (remaining <= 0) return undefined;
    Atomics.wait(lockWait, 0, 0, Math.min(5, remaining));
  }
}

/** Q&A never blocks the host event loop while another window holds this lock. */
export async function waitForSessionFileLock(lockRoot: string, root: string, id: string, waitMs = 250): Promise<(() => void) | undefined> {
  if (!lockRoot) return undefined;
  const deadline = performance.now() + waitMs;
  for (;;) {
    const release = acquireSessionFileLock(lockRoot, root, id, 0);
    if (release) return release;
    const remaining = deadline - performance.now();
    if (remaining <= 0) return undefined;
    await new Promise(resolve => setTimeout(resolve, Math.min(5, remaining)));
  }
}
