/** Evidence on the owned daemon readiness channel and the private broker. */
export interface QualificationDaemonTiming {
  profile: 'slow-vm';
  pid: number;
  verificationMs: number;
  shutdownMs: number;
}

export interface QualificationDaemonObservation extends QualificationDaemonTiming {
  releaseId: string;
  instanceId: string;
  sessionId: string;
  operationId: string;
}

export type QualificationDaemonLaunch = Pick<QualificationDaemonObservation, 'releaseId' | 'instanceId' | 'sessionId' | 'operationId' | 'pid'>;

export const qualificationDaemonObservationLimit = 1024;

function record(input: unknown): Record<string, unknown> | undefined {
  return input && typeof input === 'object' && !Array.isArray(input) ? input as Record<string, unknown> : undefined;
}

function positiveInt(input: unknown): input is number {
  return typeof input === 'number' && Number.isSafeInteger(input) && input > 0;
}

function identifier(input: unknown): input is string {
  return typeof input === 'string' && /^[A-Za-z0-9][A-Za-z0-9._-]{0,127}$/.test(input);
}

export function parseQualificationDaemonTiming(input: unknown): QualificationDaemonTiming | undefined {
  const value = record(input);
  if (!value || Object.keys(value).length !== 4) return undefined;
  const { profile, pid, verificationMs, shutdownMs } = value;
  if (profile !== 'slow-vm' || !positiveInt(pid) || !positiveInt(verificationMs) || !positiveInt(shutdownMs)) return undefined;
  return { profile, pid, verificationMs, shutdownMs };
}

export function parseQualificationDaemonObservation(input: unknown): QualificationDaemonObservation | undefined {
  const value = record(input);
  if (!value || Object.keys(value).length !== 8) return undefined;
  const { releaseId, instanceId, sessionId, operationId, ...timing } = value;
  const parsed = parseQualificationDaemonTiming(timing);
  if (!parsed || !identifier(releaseId) || !identifier(instanceId) || !identifier(sessionId) || !identifier(operationId)) return undefined;
  return { releaseId, instanceId, sessionId, operationId, ...parsed };
}

export function parseQualificationDaemonLaunch(input: unknown): QualificationDaemonLaunch | undefined {
  const value = record(input);
  if (!value || Object.keys(value).length !== 5) return undefined;
  const { releaseId, instanceId, sessionId, operationId, pid } = value;
  if (!identifier(releaseId) || !identifier(instanceId) || !identifier(sessionId) || !identifier(operationId) || !positiveInt(pid)) return undefined;
  return { releaseId, instanceId, sessionId, operationId, pid };
}
