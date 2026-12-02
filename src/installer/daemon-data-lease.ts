/** Daemon-owned OS lease; deliberately separate from the manager operation lock. */
import { join } from 'node:path';
import { lstatSync } from 'node:fs';
import { InstallerError } from './contracts.js';
import type { InstallationLocation } from './contracts.js';
import { controlBinding } from './native.js';
import { assertPrivateLifecycleRoot } from './lifecycle-root.js';
import { assertRelativeFile, assertToken } from './location.js';

// Native external handles finalize on GC. Losing an application reference must
// never release its stores' lease. Retain through the daemon's actual exit:
// the legacy native close(void) cannot attest OS-handle release on every target.
const retained = new Set<DaemonDataLease>();

export function probeDataLease(location: InstallationLocation, existingOnly = false): 'absent' | 'held' | 'released' | 'unknown' {
  try {
    assertPrivateLifecycleRoot(location);
    const path = join(location.home, 'install', 'daemon-data.lock');
    let before;
    try { before = lstatSync(path, { bigint: true }); }
    catch (error) { if ((error as NodeJS.ErrnoException).code === 'ENOENT') return 'absent'; throw error; }
    const native = controlBinding();
    if (!native.safePath(path, false, true)) return 'unknown';
    const acquire = existingOnly ? native.acquireExisting : native.acquire;
    if (!acquire) return 'unknown';
    let handle: object;
    try { handle = acquire(path); }
    catch (error) { if ((error as { code?: string }).code === 'busy') return 'held'; throw error; }
    try {
      const current = lstatSync(path, { bigint: true });
      return native.held(handle) && current.dev === before.dev && current.ino === before.ino ? 'released' : 'unknown';
    } finally { native.close(handle); }
  } catch { return 'unknown'; }
}

export class DaemonDataLease {
  readonly #handle: object;
  readonly #location: InstallationLocation;
  #resourcesClosed = false;
  #closing: Promise<void> | undefined;
  private constructor(location: InstallationLocation, handle: object) {
    this.#location = structuredClone(location); this.#handle = handle;
  }
  /** No mkdir/enrollment, DB access, inherited handle, PID or age policy. */
  static acquire(location: InstallationLocation): DaemonDataLease {
    assertPrivateLifecycleRoot(location);
    const lease = new DaemonDataLease(location, controlBinding().acquire(join(location.home, 'install', 'daemon-data.lock')));
    retained.add(lease); return lease;
  }
  assertHeld(): void {
    if (!controlBinding().held(this.#handle)) throw new InstallerError('data-lease-lost', 'Original daemon data lease is unavailable; store ownership is uncertain');
    assertPrivateLifecycleRoot(this.#location);
  }
  assertHeldFor(location: InstallationLocation): void {
    this.assertHeld();
    if (location.home !== this.#location.home || location.installationId !== this.#location.installationId
      || location.daemonEndpoint.kind !== this.#location.daemonEndpoint.kind || location.daemonEndpoint.address !== this.#location.daemonEndpoint.address
      || location.daemonEndpoint.installationId !== this.#location.installationId) {
      throw new InstallerError('data-lease-lost', 'Daemon data lease does not belong to the selected installation');
    }
  }
  replaceMigrationJournal(operationId: string, stagedName: string): void {
    this.assertHeld();
    assertToken(operationId);
    assertRelativeFile(operationId);
    if (!/^\.migration-[a-f0-9-]{36}\.tmp$/.test(stagedName)) throw new InstallerError('path-invalid', 'Invalid migration journal stage');
    const operations = join(this.#location.home, 'install', 'operations');
    const directory = join(operations, operationId);
    const staged = join(directory, stagedName);
    const binding = controlBinding();
    if (!binding.safePath(operations, true, true) || !binding.safePath(directory, true, true)
      || !binding.safePath(staged, false, true)) throw new InstallerError('path-invalid', 'Migration journal must use private operation paths');
    binding.replace(this.#handle, staged, join(directory, 'migration-journal.json'));
  }
  /** Complete only the application's real store/worker close barrier, never a
   * wire boolean. Success and failure both retain the native lease until exit.
   * We deliberately never call close(void) and mistake its return for proof.
   * Only the wrapper's observed actual exit can establish released ownership. */
  closeResources(closeOwnedResources: () => Promise<void>): Promise<void> {
    if (this.#resourcesClosed) return Promise.resolve();
    if (this.#closing) return this.#closing;
    const closing = (async () => {
      try {
        this.assertHeld();
        await closeOwnedResources();
        this.assertHeld();
        this.#resourcesClosed = true;
      } catch (cause) {
        throw new InstallerError('data-lease-release-uncertain', 'Owned store/worker closure is unconfirmed; retain the lease until exit', { cause });
      }
    })();
    this.#closing = closing;
    void closing.finally(() => { this.#closing = undefined; }).catch(() => {});
    return closing;
  }
}
