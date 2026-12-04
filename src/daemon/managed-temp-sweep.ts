import { randomUUID } from 'node:crypto';
import { constants } from 'node:fs';
import { open, opendir } from 'node:fs/promises';
import { join } from 'node:path';
import type { ManagedTempAuthority, ManagedTempScope } from '../shared/managed-temp-authority.js';
import { currentManagedTempClock } from '../shared/managed-temp-ownership.js';
import {
  managedTempMountId, managedTempSweepEligibility, sampleManagedTempVolume, sameManagedTempVolume,
} from './managed-temp-policy.js';
import type { ManagedTempSweepPolicy, ManagedTempVolumeSample } from './managed-temp-policy.js';
import type { ManagedTempRemoval } from './managed-temp-removal.js';
import {
  completeManagedTempTraversalPage, forgetManagedTempStability, readManagedTempStability,
  readyManagedTempStabilityTargets, resumeManagedTempTraversal, rotateManagedTempScopes, scanManagedTempSubtree,
  trackManagedTempStability, writeManagedTempStability,
} from './managed-temp-stability.js';

const maximumRootEntries = 4096;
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
  readonly blockedReason?: string;
}

export interface ManagedTempSweepBackend extends Pick<ManagedTempRemoval, 'remove' | 'removeRegisteredBatch' | 'recover'> {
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
}

async function targets(scope: ManagedTempScope, volume: ManagedTempVolumeSample): Promise<{ names: string[]; bounded: boolean }> {
  const root = await open(scope.root, constants.O_RDONLY | constants.O_NOFOLLOW | constants.O_DIRECTORY);
  try {
    if (await managedTempMountId(root.fd) !== volume.mount || String((await root.stat({ bigint: true })).dev) !== volume.device) {
      throw new Error('Managed sweep scope has moved to another mount');
    }
    const names: string[] = [];
    const dir = await opendir(`/proc/self/fd/${root.fd}`);
    for await (const entry of dir) {
      if (names.length >= maximumRootEntries) return { names, bounded: true };
      names.push(entry.name);
    }
    return { names, bounded: false };
  } finally {
    await root.close();
  }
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
  const fault = (scopeKey: string, reason: string) => {
    incomplete = true;
    incompleteKeys.add(scopeKey);
    if (faults.length < maximumDiagnostics) faults.push({ scopeKey, reason });
  };
  const attempt = () => ({ sweepId, filesystemId, observedAt, coveredScopeKeys, faults });
  const reportDedicatedVolume = async (key: string, scope: ManagedTempScope, volume: ManagedTempVolumeSample) => {
    const after = await sample(scope);
    if (!sameManagedTempVolume(volume, after)) throw new Error('Managed ext4 scope mount changed during sweep');
    dedicatedExt4.push({ scopeKey: key, filesystemId: after.device, beforePct: volume.usedPct, afterPct: after.usedPct,
      mode: volume.mode, pressurePersists: after.mode === 'pressure' });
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
    const checkpoint = await readManagedTempStability(authority.stateDirectory, before);
    const scopes = new Map(discovered.scopes.map(scope => [keyOf(scope), scope]));
    const dedicated = new Map(discovered.dedicatedExt4?.map(binding => [binding.scopeKey, binding]));
    const eligible = new Map<string, { scope: ManagedTempScope; volume: ManagedTempVolumeSample }>();
    const order = rotateManagedTempScopes([...scopes.keys()], checkpoint.cursor);
    for (const key of order) {
      if (stopped()) throw new Error('Managed temp sweep interrupted while examining prior claims');
      await authority.daemonScope();
      const scope = scopes.get(key);
      if (scope === undefined) continue;
      try {
        if (!await admitted(scope)) continue;
        const volume = await sample(scope);
        if (!sameManagedTempVolume(dedicated.get(key) ?? before, volume)) throw new Error('Managed scope is on another mount');
        await storage.observeInactivity(scope);
        let batchPending = false;
        // Read every eligible scope's durable fences before the first fresh claim.
        for (const claim of await storage.listCleanupClaims(scope)) {
          if (stopped()) throw new Error('Managed temp sweep interrupted during claim recovery');
          if (!await admitted(scope)) break;
          const outcome = await removal.recover(claim, priorDrained);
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
        } else {
          eligible.set(key, { scope, volume: dedicated.has(key) ? volume : before });
        }
      } catch (error) {
        fault(key, errorText(error));
      }
    }
    // Verify authority-wide binding and checkpoint writability before fresh claims.
    await authority.daemonScope();
    if (!sameManagedTempVolume(before, await sample(payload))) throw new Error('Managed payload mount changed');
    await writeManagedTempStability(authority.stateDirectory, checkpoint);
    const scanTarget = async (
      scope: ManagedTempScope, volume: ManagedTempVolumeSample, target: string, allowSplit: boolean,
    ): Promise<boolean> => {
      const key = keyOf(scope);
      if (stopped()) return false;
      const observation = await storage.observe(scope, target);
      const eligibility = managedTempSweepEligibility(observation, volume.mode, currentManagedTempClock(), policy);
      if (observation.kind === 'uncertain') {
        forgetManagedTempStability(checkpoint, key, target);
        skippedEntries++;
        fault(key, observation.reason);
        return true;
      }
      if (eligibility === 'skip') {
        if (observation.kind === 'registered') forgetManagedTempStability(checkpoint, key, target);
        skippedEntries++;
        return true;
      }
      const scan = await scanManagedTempSubtree(observation, volume);
      if (scan.kind === 'bounded' && observation.kind === 'registered' && dedicated.has(key)) {
        if (stopped() || !await admitted(scope)) return false;
        const outcome = await removal.removeRegisteredBatch(observation, volume.mount);
        if (outcome.kind === 'removed' || outcome.kind === 'unchanged') return true;
        fault(key, outcome.reason);
        return false;
      }
      if (observation.kind === 'proven-absent') {
        const decision = trackManagedTempStability(checkpoint, key, target, scan);
        if (scan.kind === 'bounded' && allowSplit) {
          const page = await resumeManagedTempTraversal(checkpoint, observation);
          if (page.evicted) fault(page.evicted.scopeKey, page.evicted.reason);
          fault(key, page.reason);
          if (page.status === 'deferred') return false;
          for (const child of page.targets) {
            if (!await scanTarget(scope, volume, child, false)) return false;
          }
          completeManagedTempTraversalPage(checkpoint, page);
          return true;
        }
        if (decision.kind === 'waiting') return true;
        if (decision.kind === 'protected') {
          skippedEntries++;
          fault(key, decision.reason);
          return decision.reason !== 'Managed temp complete checkpoint budget exhausted';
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
      if (outcome.kind === 'removed') {
        forgetManagedTempStability(checkpoint, key, target);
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
    for (const [key, { scope, volume }] of pressure) {
      for (const target of readyManagedTempStabilityTargets(checkpoint, key, currentManagedTempClock())) {
        if (!await scanTarget(scope, volume, target, false)) {
          fault(key, 'Matured stability endpoint could not be completed');
          break;
        }
      }
    }
    for (const [key, { scope, volume }] of pressure) {
      const pending = checkpoint.traversal.filter(row => row.scopeKey === key && row.status === 'partial');
      try {
        for (const row of pending) {
          if (!await scanTarget(scope, volume, row.target, true)) fault(key, 'Managed subtree traversal remains deferred');
        }
      } catch (error) { fault(key, errorText(error)); }
      await authority.daemonScope();
    }
    const visitScope = async (key: string, scope: ManagedTempScope, volume: ManagedTempVolumeSample) => {
      let complete = true;
      const entries = await targets(scope, volume);
      if (entries.bounded) {
        complete = false;
        fault(key, 'Managed scope exceeds the top-level directory scan bound');
      }
      for (const target of entries.names) {
        if (target.startsWith('.insrc-quarantine-') || (dedicated.has(key) && target === 'lost+found')) continue;
        if (!await scanTarget(scope, volume, target, true)) {
          fault(key, 'Managed scope has deferred candidates');
          complete = false;
          break;
        }
      }
      if (dedicated.has(key)) await reportDedicatedVolume(key, scope, volume);
      if (complete && !incompleteKeys.has(key)) coveredScopeKeys.push(key);
    };
    for (const [key, { scope, volume }] of eligible) {
      if (stopped()) throw new Error('Managed temp sweep interrupted before post-sample');
      try { await visitScope(key, scope, volume); } catch (error) { fault(key, errorText(error)); }
      await authority.daemonScope();
      checkpoint.cursor = key;
      await writeManagedTempStability(authority.stateDirectory, checkpoint);
    }
    await authority.daemonScope();
    const after = await sample(payload);
    if (!sameManagedTempVolume(before, after)) throw new Error('Managed temp post-sample is on another mount');
    return { ...attempt(), ...(dedicatedExt4.length > 0 ? { dedicatedExt4 } : {}),
      coverage: incomplete ? 'partial' : 'complete', report: {
      mode: before.mode, beforePct: before.usedPct, afterPct: after.usedPct,
      reclaimedBytes, skippedEntries, pressurePersists: after.mode === 'pressure',
    } };
  } catch (error) {
    return { ...attempt(), coverage: 'inconclusive', blockedReason: errorText(error) };
  }
}
