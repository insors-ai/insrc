import { randomUUID } from 'node:crypto';
import { parentPort, workerData } from 'node:worker_threads';
import type { MessagePort } from 'node:worker_threads';
import { openManagedTempAuthority } from '../../shared/managed-temp-authority.js';
import { runManagedTempSweep } from '../managed-temp-sweep.js';
import type { TempSweepAttempt } from '../managed-temp-sweep.js';
import type { SweepOperation, SweepRequest, SweepThreadData } from './managed-temp-sweep-service.js';

const init = workerData as SweepThreadData & { hubPort: MessagePort };
const port = init.sweepPort;
const parent = parentPort;
if (parent === null) throw new Error('Managed temp sweep must run on a daemon worker');
const cancel = new Int32Array(init.cancel);
let sequence = 0;
async function ask<T>(request: SweepOperation): Promise<T> {
  const id = ++sequence;
  return new Promise((resolve, reject) => {
    const onMessage = (response: { id: number; value?: T; error?: string }) => {
      if (response.id !== id) return;
      port.off('message', onMessage);
      if (response.error !== undefined) reject(new Error(response.error));
      else resolve(response.value as T);
    };
    port.on('message', onMessage);
    port.postMessage({ ...request, id } satisfies SweepRequest);
  });
}

parent.postMessage('worker-ready');
let attempt: TempSweepAttempt;
try {
  const authority = await openManagedTempAuthority(init.state);
  attempt = await runManagedTempSweep({
    authority, policy: init.policy, discoveryBinary: init.discoveryBinary,
    removal: {
      storage: {
        observe: (scope, target) => ask({ op: 'observe', scope, target }),
        observeInactivity: scope => ask({ op: 'refresh', scope }),
        listCleanupClaims: scope => ask({ op: 'claims', scope }),
      },
      remove: (observation, proof) => ask({ op: 'remove', observation, proof }),
      removeRegisteredBatch: (observation, mount) => ask({ op: 'removeRegisteredBatch', observation, mount }),
      recover: claim => ask({ op: 'recover', claim }),
      retireSettled: () => ask({ op: 'retire' }),
    },
    admitted: scope => ask({ op: 'admit', scope }),
    priorNativeDrained: () => ask({ op: 'drain' }),
    stopped: () => Atomics.load(cancel, 0) !== 0,
  });
} catch (error) {
  attempt = { sweepId: randomUUID(), filesystemId: 'unverified', observedAt: Date.now(), coverage: 'inconclusive',
    coveredScopeKeys: [], faults: [], blockedReason: error instanceof Error ? error.message : String(error) };
}
parent.postMessage({ op: 'managed-temp-report', attempt });
port.close();
init.hubPort.close();
parent.close();
