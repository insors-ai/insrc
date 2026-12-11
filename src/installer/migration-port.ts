/** Manager-side evidence only. Hook execution and data stores belong to the daemon. */
import { lstatSync } from 'node:fs';
import { join } from 'node:path';
import { setTimeout as delay } from 'node:timers/promises';
import type { PreparedCandidate } from './bundle.js';
import { InstallerError } from './contracts.js';
import type { InstallationLocation, OperationRecord } from './contracts.js';
import { inspectController, resolveInstalledReleaseDirectory } from './controller-store.js';
import { probeDataLease } from './daemon-data-lease.js';
import { migrationReceiptPath, parseLaunchAdmission } from './lifecycle-evidence.js';
import { readMigrationExit } from './lifetime-receipts.js';
import { assertRelativeFile, assertToken } from './location.js';
import { readMigrationCompletion } from './migration-completion.js';
import {
  migrationJournalScope, observeMigrationJournal, readMigrationJournal, readMigrationOperationData,
} from './migration-journal.js';
import type { MigrationJournal } from './migration-journal.js';
import { operationTimeBudgets } from './operation-time-budgets.mjs';
import type { LaunchAdmission, MigrationEvidence, MigrationPort } from './peer-contracts.js';
import { BUNDLE_LIMITS, canonicalJson, digest } from './release-descriptor.js';
import { readBoundedFile } from './safe-zip.js';
import { parseInstaller } from './schemas.js';

export class MigrationPeerError extends InstallerError {
  readonly hookId: string | undefined;
  readonly hookVersion: string | undefined;
  readonly hookStage: OperationRecord['hookStage'];

  constructor(code: string, message: string, journal?: MigrationJournal) {
    super(code, message);
    const current = journal?.hooks.find(hook => hook.stage === 'check' || hook.stage === 'run' || hook.stage === 'test');
    this.hookId = current?.id;
    this.hookVersion = current?.version;
    if (current?.stage === 'check' || current?.stage === 'run' || current?.stage === 'test') this.hookStage = current.stage;
  }
}

const successful = (exit: { exitCode: number | null; signal: string | null }): boolean => exit.exitCode === 0 && exit.signal === null;
const uncertain = (detail: string, journal?: MigrationJournal) => new MigrationPeerError('recovery-uncertain', detail, journal);

function evidence(admission: LaunchAdmission, journal?: MigrationJournal): MigrationEvidence {
  const { installationId, operationId, candidateReleaseId, candidateInventorySha256, sessionId } = admission;
  const exact = journal?.admission.sessionId === sessionId ? journal : undefined;
  return { installationId, operationId, candidateReleaseId, candidateInventorySha256, sessionId,
    validated: exact?.status === 'validated', journalSha256: exact ? digest(canonicalJson(exact)) : undefined,
    performedWork: exact?.hooks.some(hook => hook.runStarted),
    hooks: exact?.hooks.map(({ id, version, stage }) => ({ id, version, passed: stage === 'skipped' || stage === 'passed' })) ?? [] };
}

export function migrationPort(location: InstallationLocation, waitMs = operationTimeBudgets().manager.fileMs): MigrationPort {
  async function scopeFor(candidate: PreparedCandidate, admission: LaunchAdmission, fromReleaseId: string) {
    assertToken(admission.candidateReleaseId); assertRelativeFile(admission.candidateReleaseId);
    const { directory } = resolveInstalledReleaseDirectory(location, admission.candidateReleaseId);
    if (candidate.directory !== directory) throw uncertain('Migration evidence must use the exact installed candidate directory');
    const bytes = await readBoundedFile(join(directory, 'inventory.json'), BUNDLE_LIMITS.inventoryBytes);
    return migrationJournalScope(location, candidate, bytes, admission, fromReleaseId);
  }
  function activePredecessor(admission: LaunchAdmission): string {
    const state = inspectController(location);
    if (state.kind !== 'present' || state.snapshot.operation?.operationId !== admission.operationId
      || state.snapshot.operation.candidateId !== admission.candidateReleaseId
      || !state.snapshot.operation.predecessorId || state.snapshot.installation.activeReleaseId !== state.snapshot.operation.predecessorId
      || (state.snapshot.operation.phase !== 'migrating' && state.snapshot.operation.phase !== 'blocked')) {
      throw uncertain('Cannot bind the journal to the original upgrade operation and predecessor');
    }
    parseLaunchAdmission(readMigrationOperationData(location, admission.operationId, 'admission'), location, admission);
    return state.snapshot.operation.predecessorId;
  }
  function observedExit(admission: LaunchAdmission) {
    try {
      // The wrapper first links its flushed temp file, then removes that alias.
      if (lstatSync(migrationReceiptPath(location, admission)).nlink === 2) return undefined;
    }
    catch (error) { if ((error as NodeJS.ErrnoException).code === 'ENOENT') return undefined; throw error; }
    const receipt = readMigrationExit(location, admission);
    return probeDataLease(location) === 'released' ? receipt : undefined;
  }
  function firstInstallMatches(candidate: PreparedCandidate, operationId: string): boolean {
    const intent = parseInstaller('managerRequest', readMigrationOperationData(location, operationId, 'intent'));
    const originalCandidate = readMigrationOperationData(location, operationId, 'candidate');
    return intent.action === 'install' && intent.operationId === operationId && intent.installationId === location.installationId
      && canonicalJson(originalCandidate ?? null) === canonicalJson({ releaseId: candidate.releaseId, descriptorSha256: candidate.descriptorSha256,
        payloadSha256: candidate.payloadSha256, inventorySha256: candidate.inventorySha256 });
  }
  return {
    async waitForJournal(candidate, admission) {
      const deadline = performance.now() + waitMs;
      const scope = await scopeFor(candidate, admission, activePredecessor(admission));
      while (true) {
        // A confirmed exit precedes the journal read so a last-moment final
        // write cannot be mistaken for an interrupted running snapshot.
        const exit = observedExit(admission);
        const journal = observeMigrationJournal(scope);
        if (exit) {
          if (!journal || journal.admission.sessionId !== admission.sessionId) throw uncertain('The migration process exited without an exact journal');
          if (successful(exit) && journal.status === 'validated') return evidence(admission, journal);
          if (journal.status === 'closure-uncertain') throw new MigrationPeerError('data-lease-release-uncertain', journal.detail, journal);
          throw new MigrationPeerError('migration-hook-failed', journal.detail || 'Migration exited before validating every applicable hook', journal);
        }
        const remaining = deadline - performance.now();
        if (remaining <= 0) throw uncertain('Migration exit or data ownership remains unconfirmed',
          journal?.admission.sessionId === admission.sessionId ? journal : undefined);
        await delay(Math.min(remaining, 30));
      }
    },
    async reconcileJournal(candidate, admission) {
      const scope = await scopeFor(candidate, admission, activePredecessor(admission));
      const receipt = observedExit(admission);
      const journal = observeMigrationJournal(scope);
      if (!receipt) throw uncertain('Migration exit or data ownership remains unconfirmed',
        journal?.admission.sessionId === admission.sessionId ? journal : undefined);
      if (!journal) throw uncertain('No durable journal was found for the interrupted migration');
      const proof = evidence(admission, journal);
      return { ...proof, validated: proof.validated && successful(receipt) };
    },
    async allowRetry(candidate, admission) {
      const scope = await scopeFor(candidate, admission, activePredecessor(admission));
      if (!observedExit(admission)) return false;
      const journal = observeMigrationJournal(scope);
      if (!journal || journal.status === 'closure-uncertain') return false;
      if (journal.admission.sessionId !== admission.sessionId) readMigrationExit(location, journal.admission);
      return true;
    },
    async verifyInstalled(candidate, context) {
      if (context.installationId !== location.installationId || context.toReleaseId !== candidate.releaseId || context.dataHome !== location.home) return false;
      const completion = readMigrationCompletion(location, candidate);
      if (!completion || (context.operationId === completion.operationId
        && context.fromReleaseId !== (completion.kind === 'upgrade' ? completion.fromReleaseId : undefined))) return false;
      if (completion.kind === 'first-install') return firstInstallMatches(candidate, completion.operationId);
      const scope = await scopeFor(candidate, completion.admission, completion.fromReleaseId);
      const journal = readMigrationJournal(scope);
      return journal?.status === 'validated' && digest(canonicalJson(journal)) === completion.journalSha256
        && (journal.hooks.some(hook => hook.runStarted) ? 'migrated' : 'no-migration') === completion.outcome
        && successful(readMigrationExit(location, completion.admission));
    },
  };
}
