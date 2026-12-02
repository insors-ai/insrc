import { MANAGED_TEMP_INPUT } from '../shared/managed-temp-ipc.js';
import { ManagedTempOwnership, TempOwnershipError } from '../shared/managed-temp-ownership.js';
import { admitManagedTempProject, checkManagedTempStorage, daemonTempAuthority, ManagedTempScopeDenied } from './managed-temp-resolve.js';
import { managedTempSupervisorPath } from '../shared/managed-temp-launch.js';
import type { RpcHandlers } from './server.js';
import type { TrustedRpcContext } from './request-context.js';

const LEASE_DURATION_MS = 5 * 60_000;

function requireScopedToken(value: string, projectKey: string): void {
  if (!value.startsWith(`${projectKey}.`)) throw new TempOwnershipError('Managed temp token belongs to a different checkout');
}

export function managedTempHandlers(repos: () => Promise<readonly { path: string }[]>): RpcHandlers {
  const readiness = (operation: 'allocate' | 'launch'): RpcHandlers[string] => async (params, context) => {
    if (!context?.managedTempPeer) return { status: 'unsupported' };
    const input = MANAGED_TEMP_INPUT.readiness.safeParse(params);
    if (!input.success) return { status: 'scope-denied' };
    try {
      await admitManagedTempProject(input.data.fullProjectPath, repos);
      return { status: await checkManagedTempStorage(operation) };
    } catch (error) {
      return { status: error instanceof ManagedTempScopeDenied ? 'scope-denied' : 'failed' };
    }
  };
  return {
    'temp.readiness': readiness('allocate'),
    'temp.launchReadiness': readiness('launch'),
    ...Object.fromEntries((Object.keys(MANAGED_TEMP_INPUT) as (keyof typeof MANAGED_TEMP_INPUT)[])
      .filter(operation => operation !== 'readiness' && operation !== 'launchReadiness').map(operation => [
        `temp.${operation}`,
        async (params: unknown, context?: TrustedRpcContext) => {
          const actor = context?.managedTempPeer;
          if (!actor) throw new TempOwnershipError('Managed temp requires a verified Unix socket peer');
          const parse = MANAGED_TEMP_INPUT[operation].safeParse(params);
          if (!parse.success) throw new TempOwnershipError('Invalid managed temp request');
          const request = parse.data;
          const canonical = await admitManagedTempProject(request.fullProjectPath, repos);
          const authority = await daemonTempAuthority();
          const scope = await authority.resolve(canonical);
          if (scope.canonicalPath !== canonical) throw new ManagedTempScopeDenied('Managed temp checkout identity changed');
          const ownership = new ManagedTempOwnership(authority, {
            leaseMs: LEASE_DURATION_MS, launchSupervisor: managedTempSupervisorPath(),
          });
          if ('leaseId' in request) {
            requireScopedToken(request.leaseId, scope.projectKey);
            if (operation === 'renew') return ownership.renew(request.leaseId, actor);
            if (operation === 'prepareLaunch') return ownership.reserveLaunch(request.leaseId, actor);
            await ownership.release(request.leaseId, actor);
            return { ok: true };
          }
          if ('retentionClass' in request) return ownership.allocate(scope, request.retentionClass, actor);
          if ('reservationId' in request) {
            requireScopedToken(request.reservationId, scope.projectKey);
            if (operation === 'openLaunch') return ownership.openLaunch(request.reservationId, actor);
            if (operation === 'confirmLaunch') await ownership.confirmQuiescence(request.reservationId, actor);
            else if (operation === 'bindBorrower' || operation === 'armBorrower') {
              const proof = { owner: actor, monitor: MANAGED_TEMP_INPUT[operation].parse(params).monitor };
              if (operation === 'armBorrower') return { arm: await ownership.armBorrower(request.reservationId, proof) };
              await ownership.bindBorrower(request.reservationId, proof);
            }
            return { ok: true };
          }
          if (operation === 'retirePin') {
            const retirement = MANAGED_TEMP_INPUT.retirePin.parse(params);
            await ownership.retirePin(scope, retirement.entryId, {
              generation: retirement.generation, retirementToken: retirement.retirementToken,
            }, retirement.disposition, actor);
            return { ok: true };
          }
          if ('entryId' in request) return ownership.pin(scope, request.entryId, actor);
          throw new TempOwnershipError('Unknown managed temp request');
        },
      ] as const)),
  };
}
