/** Migration-only entry. Normal daemon boot does not import this module. */
import { dirname, join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { InstallerError } from '../installer/contracts.js';
import type { UpgradeHook } from '../installer/contracts.js';
import { inspectController } from '../installer/controller-store.js';
import { assertLocalControlRoot } from '../installer/location.js';
import {
  initialMigrationJournal, migrationJournalScope, readPriorMigrationJournal, resumedMigrationJournal, writeMigrationJournal,
} from '../installer/migration-journal.js';
import type { JournalHook, MigrationJournal } from '../installer/migration-journal.js';
import { controlBinding } from '../installer/native.js';
import { BUNDLE_LIMITS, digest } from '../installer/release-descriptor.js';
import { readBoundedFile } from '../installer/safe-zip.js';
import { parseInstaller } from '../installer/schemas.js';
import { takeMigrationCandidate } from './managed-boot.js';
import type { ManagedDaemonBoot } from './managed-boot.js';

type Disposer = () => void | Promise<void>;
let disposers: Disposer[] | undefined;

/** Register an application resource opened by an admitted hook for orderly closure. */
export function registerUpgradeResource(close: Disposer): void {
  if (!disposers) throw new InstallerError('migration-admission-invalid', 'Hook resources require a running migration');
  disposers.push(close);
}

async function closeUpgradeResources(owned: Disposer[]): Promise<void> {
  const failures: unknown[] = [];
  while (owned.length) {
    try { await owned.pop()!(); }
    catch (cause) { failures.push(cause); }
  }
  if (failures.length) throw new AggregateError(failures, 'Migration resource closure failed');
}

async function loadHook(path: string, expected: string): Promise<UpgradeHook> {
  assertLocalControlRoot(dirname(path), process.platform === 'win32' ? directory => controlBinding().localVolume(directory) : undefined);
  const bytes = await readBoundedFile(path, 16 * 1024 * 1024);
  if (digest(bytes) !== expected) throw new InstallerError('migration-hook-invalid', 'Hook bytes do not match the admitted candidate inventory');
  const hook = await import(pathToFileURL(path).href) as Partial<UpgradeHook>;
  if (typeof hook.check !== 'function' || typeof hook.run !== 'function' || typeof hook.test !== 'function') {
    throw new InstallerError('migration-hook-invalid', 'Hook must export check, run and test');
  }
  return { check: hook.check, run: hook.run, test: hook.test };
}

function diagnostic(cause: unknown): string {
  const message = cause instanceof Error ? cause.message : typeof cause === 'string' ? cause : 'Migration failed';
  return Buffer.from(message.replace(/[\x00-\x1f\x7f]/g, ' ').slice(0, 2048)).subarray(0, 2045).toString('utf8').trim() || 'Migration failed';
}

/** Execute the configured upgrade hooks exactly in manifest order. */
export async function runUpgradeHooks(boot: ManagedDaemonBoot): Promise<void> {
  const candidate = takeMigrationCandidate(boot);
  const { location, admission, lease } = boot;
  const inspection = inspectController(location);
  const predecessor = inspection.kind === 'present' ? inspection.snapshot.operation?.predecessorId : undefined;
  if (!predecessor) throw new InstallerError('migration-admission-invalid', 'Upgrade hooks require the original managed predecessor');
  const inventory = await readBoundedFile(join(candidate.directory, 'inventory.json'), BUNDLE_LIMITS.inventoryBytes);
  const scope = migrationJournalScope(location, candidate, inventory, admission, predecessor);
  const context = Object.freeze(parseInstaller('migrationContext', { installationId: location.installationId,
    operationId: admission.operationId, fromReleaseId: predecessor, toReleaseId: candidate.releaseId, dataHome: location.home }));
  const previous = readPriorMigrationJournal(scope);
  let journal = writeMigrationJournal(scope, lease, previous ? resumedMigrationJournal(scope, previous) : initialMigrationJournal(scope), previous);
  function record(patch: Partial<Pick<MigrationJournal, 'status' | 'hooks' | 'detail'>>): void {
    journal = writeMigrationJournal(scope, lease, { ...journal, ...patch, revision: journal.revision + 1 }, journal);
  }
  function advance(entry: JournalHook, stage: JournalHook['stage']): JournalHook {
    const next = { ...entry, stage, runStarted: entry.runStarted || stage === 'run', testPassed: stage === 'passed' };
    const hooks = journal.hooks.slice();
    hooks[entry.index] = next;
    record({ hooks });
    return next;
  }
  const owned: Disposer[] = [];
  disposers = owned;
  let failure: { detail: string; cause: unknown } | undefined;
  try {
    for (let entry of journal.hooks) {
      if (entry.stage === 'passed' || entry.stage === 'skipped') continue;
      if (entry.stage !== 'check') entry = advance(entry, 'check');
      const reference = scope.hooks[entry.index]!;
      const hook = await loadHook(join(candidate.directory, reference.module), reference.moduleDigest);
      const decision = parseInstaller('hookDecision', await hook.check(context));
      if (decision.needed) {
        entry = advance(entry, 'run');
        await hook.run(context);
      } else if (!entry.runStarted) {
        advance(entry, 'skipped');
        continue;
      }
      entry = advance(entry, 'test');
      const validation = parseInstaller('hookValidation', await hook.test(context));
      if (!validation.passed) throw new InstallerError('migration-hook-failed', validation.detail);
      advance(entry, 'passed');
    }
  } catch (cause) {
    failure = { detail: diagnostic(cause), cause };
  } finally {
    disposers = undefined;
  }
  let closureConfirmed = true;
  try { await lease.closeResources(() => closeUpgradeResources(owned)); }
  catch (cause) {
    closureConfirmed = false;
    failure = failure
      ? { detail: diagnostic(failure.detail + ' | ' + diagnostic(cause)), cause: new AggregateError([failure.cause, cause]) }
      : { detail: diagnostic(cause), cause };
  }
  if (failure) {
    record({ status: closureConfirmed ? 'blocked' : 'closure-uncertain', detail: failure.detail });
    throw new InstallerError('migration-hook-failed', failure.detail, { cause: failure.cause });
  }
  record({ status: 'validated' });
}
