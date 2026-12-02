import { z } from 'zod';

const fullProjectPath = z.string().min(1).describe('Full absolute path of the registered checkout or an alias of that checkout.');
const leaseId = z.string().min(1).describe('Opaque lease identifier returned by this project allocation.');
const entryId = z.string().uuid().describe('The scoped evidence entry identifier.');
const monitor = z.object({ pid: z.number().int().positive().safe(), identity: z.string().min(1).max(256) }).strict();
const reservationId = z.string().min(1).describe('Opaque prepared managed launch identifier.');

export const MANAGED_TEMP_INPUT = {
  allocate: z.object({ fullProjectPath, retentionClass: z.enum(['scratch', 'cache', 'evidence']) }).strict(),
  renew: z.object({ fullProjectPath, leaseId }).strict(),
  release: z.object({ fullProjectPath, leaseId }).strict(),
  prepareLaunch: z.object({ fullProjectPath, leaseId }).strict(),
  pin: z.object({ fullProjectPath, entryId }).strict(),
  retirePin: z.object({
    fullProjectPath, entryId, generation: z.number().int().positive().safe(), retirementToken: z.string().uuid(),
    disposition: z.enum(['published', 'no-longer-required']),
  }).strict(),
  readiness: z.object({ fullProjectPath }).strict(),
  launchReadiness: z.object({ fullProjectPath }).strict(),
  openLaunch: z.object({ fullProjectPath, reservationId }).strict(),
  bindBorrower: z.object({ fullProjectPath, reservationId, monitor }).strict(),
  armBorrower: z.object({ fullProjectPath, reservationId, monitor }).strict(),
  confirmLaunch: z.object({ fullProjectPath, reservationId }).strict(),
} as const;
export type ManagedTempOperation = keyof typeof MANAGED_TEMP_INPUT;
export const MANAGED_TEMP_READINESS_INPUT = MANAGED_TEMP_INPUT.readiness.extend({
  operation: z.enum(['allocate', 'launch']).optional().describe('Check direct allocation or supervised launch. Defaults to allocate.'),
});
const PEER_METHODS: ReadonlySet<string> = new Set(Object.keys(MANAGED_TEMP_INPUT).map(operation => `temp.${operation}`));

export function managedTempNeedsPeer(method: string): boolean {
  return PEER_METHODS.has(method);
}

export type ManagedTempReadiness = 'ready' | 'unsupported' | 'scope-denied' | 'unreachable' | 'failed';
