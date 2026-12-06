import { randomUUID } from 'node:crypto';
import { join } from 'node:path';
import type { ManagedTempAuthority, ManagedTempScope } from '../shared/managed-temp-authority.js';
import { currentManagedTempClock } from '../shared/managed-temp-ownership.js';
import {
  managedTempSweepEligibility, sampleManagedTempVolume, sameManagedTempVolume,
} from './managed-temp-policy.js';
import type { ManagedTempSweepPolicy, ManagedTempVolumeSample } from './managed-temp-policy.js';
import type { ManagedTempRemoval } from './managed-temp-removal.js';
import { acknowledgeManagedRootPage, readManagedRootPage } from './managed-temp-discovery.js';
import {
  completeManagedTempTraversalPage, forgetManagedTempStability, readManagedTempStability,
  readyManagedTempStabilityTargets, resumeManagedTempTraversal, rotateManagedTempScopes, scanManagedTempSubtree,
  trackManagedTempStability, writeManagedTempStability,
} from './managed-temp-stability.js';
import type { TempStabilityCheckpoint } from './managed-temp-stability.js';

const maximumDiagnostics = 128;
const errorText = (error: unknown) => error instanceof Error ? error.message : String(error);
const keyOf = (scope: ManagedTempScope) => scope.kind === 'project' ? scope.projectKey : scope.scopeKey;

export interface TempSweepReport {
  readonly mode: ManagedTempVolumeSample['mode'];
  readonly beforePct: number;
  readonly afterPct: number;
  readonly reclaimedBytes: number;
  readonly skippedEntries: number;
  readonly pressurePersists: boolean;
}

export interface TempSweepAttempt {
  readonly sweepId: string;
  readonly filesystemId: string;
  readonly observedAt: number;
  readonly coverage: 'complete' | 'partial' | 'inconclusive';
  readonly coveredScopeKeys: readonly string[];
  readonly faults: readonly { readonly scopeKey: string; readonly reason: string }[];
  readonly report?: TempSweepReport;
  readonly dedicatedExt4?: readonly {
    readonly scopeKey: string;
    readonly filesystemId: string;
    readonly beforePct: number;
    readonly afterPct: number;
    readonly mode: ManagedTempVolumeSample['mode'];
    readonly pressurePersists: boolean;
  }[];
  readonly dedicatedApfs?: TempSweepAttempt['dedicatedExt4'];
  readonly blockedReason?: string;
}

export interface ManagedTempSweepBackend extends Pick<ManagedTempRemoval, 'remove' | 'removeRegisteredBatch' | 'recover' | 'retireSettled'> {
  readonly storage: Pick<ManagedTempRemoval['storage'], 'observe' | 'observeInactivity' | 'listCleanupClaims'>;
}

interface SweepDeps {
  readonly authority: ManagedTempAuthority;
  readonly removal: ManagedTempSweepBackend;
  readonly policy: ManagedTempSweepPolicy;
  readonly admitted: (scope: ManagedTempScope) => Promise<boolean>;
  readonly priorNativeDrained: () => Promise<boolean>;
  readonly stopped: () => boolean;
  readonly sample?: typeof sampleManagedTempVolume;
  readonly discoveryBinary?: string;
}

interface SweepScope {
  readonly scope: ManagedTempScope;
  readonly volume: ManagedTempVolumeSample;
  readonly stability: TempStabilityCheckpoint;
}

export async function runManagedTempSweep(deps: SweepDeps): Promise<TempSweepAttempt> {
  const { authority, removal, policy, admitted, stopped } = deps;
  const { storage } = removal;
  const sample = deps.sample ?? sampleManagedTempVolume;
  const sweepId = randomUUID();
  const observedAt = Date.now();
  let filesystemId = 'unverified';
  let skippedEntries = 0;
  let reclaimedBytes = 0;
  let incomplete = false;
  const coveredScopeKeys: string[] = [];
  const incompleteKeys = new Set<string>();
  const faults: Array<{ scopeKey: string; reason: string }> = [];
  const dedicatedExt4: NonNullable<TempSweepAttempt['dedicatedExt4']>[number][] = [];
  const dedicatedApfs: NonNullable<TempSweepAttempt['dedicatedExt4']>[number][] = [];
  const apfsKeys = new Set<string>();
  const fault = (scopeKey: string, reason: string) => {
    incomplete = true;
    incompleteKeys.add(scopeKey);
    if (faults.length < maximumDiagnostics) faults.push({ scopeKey, reason });
  };
  const attempt = () => ({ sweepId, filesystemId, observedAt, coveredScopeKeys, faults });
  const reportDedicatedVolume = async (key: string, scope: ManagedTempScope, volume: ManagedTempVolumeSample) => {
    const after = await sample(scope);
    if (!sameManagedTempVolume(volume, after)) throw new Error('Managed dedicated scope mount changed during sweep');
    (apfsKeys.has(key) ? dedicatedApfs : dedicatedExt4).push({ scopeKey: key, filesystemId: after.device, beforePct: volume.usedPct, afterPct: after.usedPct,
      mode: volume.mode, pressurePersists: after.mode === 'pressure' });
  };
  const retireApfs = async (key: string) => {
    if (!apfsKeys.has(key)) return;
    const retirement = await removal.retireSettled();
    for (const problem of retirement.faults) fault(problem.scopeKey, problem.reason);
    if (retirement.faults.length) throw new Error('APFS settlement retirement remains unresolved');
  };

  try {
    const discovered = await authority.listScopes();
    for (const problem of discovered.faults) fault(problem.scopeKey, problem.reason);
    const daemonScope = await authority.daemonScope();
    // Sample the authority's anchored payload parent even before its first allocation.
    const payload = { ...daemonScope, root: join(authority.payloadBase, '.insrc', 'temp') };
    const before = await sample(payload);
    filesystemId = before.device;
    const priorDrained = await deps.priorNativeDrained();
    if (!priorDrained) throw new Error('Prior managed-temp removal actor has yet to drain');
    try {
      const retirement = await removal.retireSettled();
      for (const problem of retirement.faults) fault(problem.scopeKey, problem.reason);
    } catch (error) {
      fault('retirement', errorText(error));
    }
    const checkpoint = await readManagedTempStability(authority.stateDirectory, before);
    const scopes = new Map(discovered.scopes.map(scope => [keyOf(scope), scope]));
    for (const binding of discovered.dedicatedApfs ?? []) apfsKeys.add(binding.scopeKey);
    const dedicated = new Map([...(discovered.dedicatedExt4 ?? []), ...(discovered.dedicatedApfs ?? [])]
      .map(binding => [binding.scopeKey, binding]));
    const eligible = new Map<string, SweepScope>();
    const previousFirst = checkpoint.cursor;
    const order = rotateManagedTempScopes([...scopes.keys()], previousFirst);
    let firstAdmitted: string | undefined;
    for (const key of order) {
      if (stopped()) throw new Error('Managed temp sweep interrupted while examining prior claims');
      await authority.daemonScope();
      const scope = scopes.get(key);
      if (scope === undefined) continue;
      try {
        if (!await admitted(scope)) continue;
        firstAdmitted ??= key;
        const volume = await sample(scope);
        if (!sameManagedTempVolume(dedicated.get(key) ?? before, volume)) throw new Error('Managed scope is on another mount');
        await storage.observeInactivity(scope);
        let batchPending = false;
        // Read every eligible scope's durable fences before the first fresh claim.
        for (const claim of await storage.listCleanupClaims(scope)) {
          if (stopped()) throw new Error('Managed temp sweep interrupted during claim recovery');
          if (!await admitted(scope)) break;
          const outcome = await removal.recover(claim, priorDrained);
          if (outcome.kind === 'removed' || outcome.kind === 'unchanged') await retireApfs(key);
          if (outcome.kind === 'pending' || (outcome.kind === 'unresolved' && outcome.batch)) {
            batchPending = true;
            fault(key, outcome.reason);
            break;
          }
          if (outcome.kind !== 'removed' && outcome.kind !== 'unchanged') {
            skippedEntries++;
            fault(key, outcome.reason);
          }
        }
        if (batchPending) {
          if (dedicated.has(key)) await reportDedicatedVolume(key, scope, volume);
        } else if (dedicated.has(key)) {
          const stability = await readManagedTempStability(authority.stateDirectory, volume);
          await writeManagedTempStability(authority.stateDirectory, stability);
          eligible.set(key, { scope, volume, stability });
        } else eligible.set(key, { scope, volume: before, stability: checkpoint });
      } catch (error) {
        fault(key, errorText(error));
      }
    }
    // Verify authority-wide binding and checkpoint writability before fresh claims.
    await authority.daemonScope();
    if (!sameManagedTempVolume(before, await sample(payload))) throw new Error('Managed payload mount changed');
    await writeManagedTempStability(authority.stateDirectory, checkpoint);
    const scanTarget = async (pass: SweepScope, target: string, allowSplit: boolean, topLevel = false): Promise<boolean> => {
      const { scope, volume, stability } = pass;
      const key = keyOf(scope);
      if (stopped()) return false;
      const observation = await storage.observe(scope, target);
      const eligibility = managedTempSweepEligibility(observation, volume.mode, currentManagedTempClock(), policy);
      if (observation.kind === 'uncertain') {
        forgetManagedTempStability(stability, key, target);
        skippedEntries++;
        fault(key, observation.reason);
        return true;
      }
      if (eligibility === 'skip') {
        if (observation.kind === 'registered') forgetManagedTempStability(stability, key, target);
        skippedEntries++;
        return true;
      }
      const scan = await scanManagedTempSubtree(observation, volume);
      if (scan.kind === 'bounded' && observation.kind === 'registered' && dedicated.has(key)) {
        if (stopped() || !await admitted(scope)) return false;
        const outcome = await removal.removeRegisteredBatch(observation, volume.mount);
        if (outcome.kind === 'removed' || outcome.kind === 'unchanged') { await retireApfs(key); return true; }
        fault(key, outcome.reason);
        return false;
      }
      if (observation.kind === 'proven-absent') {
        const decision = trackManagedTempStability(stability, key, target, scan);
        if (scan.kind === 'bounded' && allowSplit) {
          const page = await resumeManagedTempTraversal(stability, observation);
          if (page.evicted) fault(page.evicted.scopeKey, page.evicted.reason);
          fault(key, page.reason);
          if (page.status === 'deferred') return topLevel;
          for (const child of page.targets) {
            if (!await scanTarget(pass, child, false)) return topLevel;
          }
          completeManagedTempTraversalPage(stability, page);
          return true;
        }
        if (decision.kind === 'waiting') return true;
        if (decision.kind === 'protected') {
          skippedEntries++;
          fault(key, decision.reason);
          return topLevel || decision.reason !== 'Managed temp complete checkpoint budget exhausted';
        }
      }
      if (scan.kind !== 'complete') {
        skippedEntries++;
        fault(key, scan.reason);
        return true;
      }
      if (stopped() || !await admitted(scope)) return false;
      await authority.daemonScope();
      const outcome = await removal.remove(observation, scan.proof);
      if (outcome.kind === 'removed' || outcome.kind === 'unchanged') await retireApfs(key);
      if (outcome.kind === 'removed') {
        forgetManagedTempStability(stability, key, target);
        const blocks = scan.proof.entries.reduce((sum, entry) => sum + BigInt(entry.blocks), 0n);
        const bytes = Number(blocks * 512n);
        if (Number.isSafeInteger(bytes + reclaimedBytes) && bytes >= 0) reclaimedBytes += bytes;
      }
      if (outcome.kind !== 'removed' && outcome.kind !== 'unchanged') {
        skippedEntries++;
        fault(key, outcome.reason);
        if (outcome.kind === 'blocked') return false;
      }
      return true;
    };

    // A matured first endpoint gets a second observation before any fresh endpoint.
    const pressure = [...eligible].filter(([, { volume }]) => volume.mode === 'pressure');
    for (const [key, pass] of pressure) {
      for (const target of readyManagedTempStabilityTargets(pass.stability, key, currentManagedTempClock())) {
        if (!await scanTarget(pass, target, false)) {
          fault(key, 'Matured stability endpoint could not be completed');
          break;
        }
      }
    }
    for (const [key, pass] of pressure) {
      const pending = pass.stability.traversal.filter(row => row.scopeKey === key && row.status === 'partial');
      try {
        for (const row of pending) {
          if (!await scanTarget(pass, row.target, true)) fault(key, 'Managed subtree traversal remains deferred');
        }
      } catch (error) { fault(key, errorText(error)); }
      await authority.daemonScope();
    }
    const visitScope = async (key: string, pass: SweepScope) => {
      const { scope, volume, stability } = pass;
      let handled = true;
      const page = await readManagedRootPage(authority.stateDirectory, scope, volume, deps.discoveryBinary);
      if (page.discarded) fault(key, 'Managed scope discovery restarted after its saved directory cursor changed');
      if (page.skippedNames > 0) fault(key, 'Managed scope has names outside supported discovery encoding');
      if (page.complete && page.priorPartial) fault(key, 'Managed scope discovery deferred entries on an earlier page');
      for (const target of page.names) {
        if (target.startsWith('.insrc-quarantine-') || (dedicated.has(key) && target === 'lost+found')) continue;
        if (!await scanTarget(pass, target, true, true)) {
          fault(key, 'Managed scope has deferred candidates');
          handled = false;
          break;
        }
      }
      await authority.daemonScope();
      if (stability === checkpoint) checkpoint.cursor = previousFirst;
      await writeManagedTempStability(authority.stateDirectory, stability);
      if (dedicated.has(key)) await reportDedicatedVolume(key, scope, volume);
      const partial = incompleteKeys.has(key);
      if (!page.complete) fault(key, page.unsupportedCursor ? 'Managed scope filesystem has no qualified discovery cursor'
        : 'Managed scope discovery has more entries');
      if (!handled || stopped()) return;
      if (!await acknowledgeManagedRootPage(authority.stateDirectory, scope, volume, page, deps.discoveryBinary, partial)) {
        fault(key, 'Managed scope directory changed before discovery acknowledgement');
      } else if (page.complete && !incompleteKeys.has(key)) coveredScopeKeys.push(key);
    };
    for (const [key, pass] of eligible) {
      if (stopped()) throw new Error('Managed temp sweep interrupted before post-sample');
      try { await visitScope(key, pass); } catch (error) { fault(key, errorText(error)); }
    }
    await authority.daemonScope();
    const after = await sample(payload);
    if (!sameManagedTempVolume(before, after)) throw new Error('Managed temp post-sample is on another mount');
    if (stopped()) throw new Error('Managed temp sweep interrupted before acknowledging the pass');
    if (firstAdmitted !== undefined) {
      checkpoint.cursor = firstAdmitted;
      await writeManagedTempStability(authority.stateDirectory, checkpoint);
    }
    return { ...attempt(), ...(dedicatedExt4.length > 0 ? { dedicatedExt4 } : {}),
      ...(dedicatedApfs.length > 0 ? { dedicatedApfs } : {}),
      coverage: incomplete ? 'partial' : 'complete', report: {
      mode: before.mode, beforePct: before.usedPct, afterPct: after.usedPct,
      reclaimedBytes, skippedEntries, pressurePersists: after.mode === 'pressure',
    } };
  } catch (error) {
    return { ...attempt(), coverage: 'inconclusive', blockedReason: errorText(error) };
  }
}
