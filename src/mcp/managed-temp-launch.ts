import type { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import type { RequestId } from '@modelcontextprotocol/sdk/types.js';
import { z } from 'zod';
import { managedTempCall } from './daemon-stream.js';
import { MANAGED_TEMP_INPUT } from '../shared/managed-temp-ipc.js';
import { managedTempSupervisorPath, runManagedTempProcess } from '../shared/managed-temp-launch.js';
import { TempOwnershipError } from '../shared/managed-temp-ownership.js';
import type { BorrowerProof, LaunchReservation, OpenManagedTempLaunch } from '../shared/managed-temp-ownership.js';

export const MANAGED_TEMP_RUN_INPUT = z.object({
  ...MANAGED_TEMP_INPUT.openLaunch.shape,
  argv: z.array(z.string().max(8192).refine(value => !value.includes('\0'))).min(1).max(128)
    .refine(argv => argv[0] !== '' && Buffer.byteLength(JSON.stringify(argv)) <= 32 * 1024)
    .describe('Executable followed by its arguments, with no shell expansion.'),
  timeoutMs: z.number().int().min(100).max(600_000).optional().describe('Process timeout in milliseconds. Defaults to 120000.'),
}).strict();

export function supportsManagedTempHostLaunch(server: McpServer): boolean {
  return server.server.getClientCapabilities()?.elicitation?.form !== undefined;
}

export async function runMcpManagedTemp(
  server: McpServer,
  input: z.infer<typeof MANAGED_TEMP_RUN_INPUT>,
  signal: AbortSignal,
  requestId: RequestId,
) {
  if (!supportsManagedTempHostLaunch(server)) throw new TempOwnershipError('Managed temp launch requires host command approval');
  const request = { fullProjectPath: input.fullProjectPath, reservationId: input.reservationId };
  const prepared = await managedTempCall<OpenManagedTempLaunch>('openLaunch', request);
  if (prepared.scope.kind !== 'project') throw new TempOwnershipError('Managed launch requires a project reservation');
  const timeoutMs = input.timeoutMs ?? 120_000;
  const approval = await server.server.elicitInput({
    mode: 'form',
    message: `Run managed command in ${JSON.stringify(prepared.scope.canonicalPath)} (timeout ${timeoutMs} ms)?\n${JSON.stringify(input.argv)}`,
    requestedSchema: { type: 'object', properties: { approve: { type: 'boolean', title: 'Approve this command' } }, required: ['approve'] },
  }, { signal, relatedRequestId: requestId, timeout: 60_000 });
  if (approval.action !== 'accept' || approval.content?.['approve'] !== true) {
    throw new TempOwnershipError('Managed temp command was declined by the host');
  }
  signal.throwIfAborted();

  const adapter = {
    launchSupervisor: managedTempSupervisorPath(),
    reserveLaunch: (leaseId: string) => managedTempCall<LaunchReservation>('prepareLaunch', { fullProjectPath: request.fullProjectPath, leaseId }),
    bindBorrower: async (reservationId: string, proof: BorrowerProof) => {
      await managedTempCall('bindBorrower', { fullProjectPath: request.fullProjectPath, reservationId, monitor: proof.monitor });
    },
    armBorrower: async (reservationId: string, proof: BorrowerProof) => {
      const result = await managedTempCall<{ arm: string }>('armBorrower', { fullProjectPath: request.fullProjectPath, reservationId, monitor: proof.monitor });
      return result.arm;
    },
    confirmQuiescence: async (reservationId: string) => {
      await managedTempCall('confirmLaunch', { fullProjectPath: request.fullProjectPath, reservationId });
    },
  };
  const [command, ...args] = input.argv;
  if (command === undefined) throw new TempOwnershipError('Managed temp command is empty');
  const temp = prepared.entryPath;
  return runManagedTempProcess(adapter, prepared.reservation, command, args, {
    cwd: prepared.scope.canonicalPath,
    env: { ...process.env, TMPDIR: temp, TEMP: temp, TMP: temp },
    timeoutMs, signal, maxOutputBytes: 1024 * 1024,
  });
}
