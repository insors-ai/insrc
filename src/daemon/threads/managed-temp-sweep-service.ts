import { randomUUID } from 'node:crypto';
import { MessageChannel } from 'node:worker_threads';
import type { MessagePort } from 'node:worker_threads';
import { getLogger } from '../../shared/logger.js';
import { PATHS } from '../../shared/paths.js';
import { openManagedTempAuthority } from '../../shared/managed-temp-authority.js';
import type { ManagedTempAuthority, ManagedTempScope } from '../../shared/managed-temp-authority.js';
import type { ManagedTempCleanupClaim, ProvenAbsentObservation, RegisteredObservation } from '../../shared/managed-temp-ownership.js';
import { ManagedTempRemoval } from '../managed-temp-removal.js';
import type { TempSubtreeProof } from '../managed-temp-stability.js';
import { managedTempSweepPolicy } from '../managed-temp-policy.js';
import type { TempSweepAttempt } from '../managed-temp-sweep.js';
import { admitManagedTempProject, ManagedTempScopeDenied } from '../managed-temp-resolve.js';
import type { ThreadServices } from './main-services.js';
import { startWorker } from './workers.js';

const log = getLogger('managed-temp-sweep');

export type SweepOperation =
  | { readonly op: 'admit' | 'refresh' | 'claims'; readonly scope: ManagedTempScope }
  | { readonly op: 'observe'; readonly scope: ManagedTempScope; readonly target: string }
  | { readonly op: 'remove'; readonly observation: RegisteredObservation | ProvenAbsentObservation; readonly proof: TempSubtreeProof }
  | { readonly op: 'removeRegisteredBatch'; readonly observation: RegisteredObservation; readonly mount: string }
  | { readonly op: 'recover'; readonly claim: ManagedTempCleanupClaim }
  | { readonly op: 'drain' | 'retire' };

export type SweepRequest = SweepOperation & { readonly id: number };

export interface SweepThreadData {
  readonly state: string;
  readonly cancel: SharedArrayBuffer;
  readonly sweepPort: MessagePort;
  readonly policy: ReturnType<typeof managedTempSweepPolicy>;
  readonly discoveryBinary: string;
}

export class ManagedTempSweepService {
  readonly #policy: ReturnType<typeof managedTempSweepPolicy>;
  readonly #state: string;
  readonly #cancel = new Int32Array(new SharedArrayBuffer(4));
  #active: Promise<void> | undefined;
  #timer: NodeJS.Timeout | undefined;
  #latest: TempSweepAttempt | undefined;

  constructor(
    private readonly services: ThreadServices,
    private readonly listRepos: () => Promise<readonly { path: string }[]>,
    private readonly launch = startWorker,
    private readonly createRemoval = (authority: ManagedTempAuthority) => new ManagedTempRemoval(authority, { bindNativeToDaemon: true }),
  ) {
    this.#policy = managedTempSweepPolicy();
    this.#state = process.env['INSRC_MANAGED_TEMP_STATE'] ?? PATHS.managedTempAuthority;
  }

  latest(): TempSweepAttempt | undefined { return this.#latest; }

  start(): void {
    if (this.#timer !== undefined || Atomics.load(this.#cancel, 0) !== 0) return;
    this.#timer = setInterval(() => this.#tick(), this.#policy.intervalMs);
    this.#timer.unref();
    this.#tick();
  }

  async stop(): Promise<void> {
    clearInterval(this.#timer);
    this.#timer = undefined;
    Atomics.store(this.#cancel, 0, 1);
    await this.#active;
  }

  #tick(): void {
    if (this.#active !== undefined || Atomics.load(this.#cancel, 0) !== 0) return;
    this.#active = this.#run().catch(error => {
      const reason = error instanceof Error ? error.message : String(error);
      this.#latest = { sweepId: randomUUID(), filesystemId: 'unverified', observedAt: Date.now(),
        coverage: 'inconclusive', coveredScopeKeys: [], faults: [], blockedReason: reason };
      log.warn({ err: reason }, 'Managed temp sweep worker failed');
    }).finally(() => { this.#active = undefined; });
  }

  async #run(): Promise<void> {
    const authority = await openManagedTempAuthority(this.#state);
    const removal = this.createRemoval(authority);
    let drained = false;
    const execute = async (request: SweepOperation): Promise<unknown> => {
      switch (request.op) {
        case 'admit': {
          if (request.scope.kind === 'daemon') return true;
          try {
            await admitManagedTempProject(request.scope.canonicalPath, this.listRepos);
            return true;
          } catch (error) {
            if (error instanceof ManagedTempScopeDenied) return false;
            throw error;
          }
        }
        case 'refresh': return removal.storage.observeInactivity(request.scope);
        case 'claims': return removal.storage.listCleanupClaims(request.scope);
        case 'observe': return removal.storage.observe(request.scope, request.target);
        case 'drain': drained = await removal.priorActorDrained(); return drained;
        case 'retire':
          if (!drained) throw new Error('Prior managed temp actor has not drained');
          return removal.retireSettled();
        case 'recover': return removal.recover(request.claim, drained);
        case 'remove':
          if (!drained) throw new Error('Prior managed temp actor has not drained');
          return removal.remove(request.observation, request.proof);
        case 'removeRegisteredBatch':
          if (!drained) throw new Error('Prior managed temp actor has not drained');
          return removal.removeRegisteredBatch(request.observation, request.mount);
      }
    };
    const { port1, port2 } = new MessageChannel();
    let outstanding: Promise<void> | undefined;
    let exited = false;
    let report: TempSweepAttempt | undefined;
    let exit: Promise<number> | undefined;
    const workerData: SweepThreadData = {
      state: this.#state, cancel: this.#cancel.buffer, sweepPort: port2, policy: this.#policy,
      discoveryBinary: removal.discoveryBinary,
    };
    try {
      const started = await this.launch(this.services, 'managed-temp-sweep', 'managed-temp-sweep-worker', {
        workerData: { ...workerData }, transferList: [port2],
      }, worker => {
        worker.on('error', error => log.warn({ err: error.message }, 'Managed temp sweep thread exited unexpectedly'));
        worker.on('message', message => {
          if (typeof message === 'object' && message?.op === 'managed-temp-report') report = message.attempt as TempSweepAttempt;
        });
        exit = new Promise(resolve => worker.once('exit', code => {
          exited = true;
          resolve(code);
        }));
      });
      try {
        port1.on('message', (request: SweepRequest) => {
          if (exited || Atomics.load(this.#cancel, 0) !== 0 || outstanding !== undefined) {
            port1.postMessage({ id: request.id, error: 'Managed temp sweep generation is closing or busy' });
            return;
          }
          outstanding = execute(request).then(
            value => { if (!exited) port1.postMessage({ id: request.id, value }); },
            error => { if (!exited) port1.postMessage({ id: request.id, error: error instanceof Error ? error.message : String(error) }); },
          ).finally(() => { outstanding = undefined; });
        });
        const code = await exit;
        if (code !== 0 || report === undefined) throw new Error(`Managed temp sweep worker exited with code ${code} before reporting`);
        this.#latest = report;
      } finally {
        await started.reclaimed;
        started.disconnect();
      }
    } finally {
      port1.close();
      // Native execution remains main-thread-owned over worker loss and replacement.
      await outstanding;
    }
  }
}
