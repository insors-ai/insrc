/** Private retained-service protocol. None of these types are daemon IPC. */
import { Ajv } from 'ajv';
import type { BigIntStats } from 'node:fs';
import { dirname, join } from 'node:path';
import { canonicalJson, digest } from './release-descriptor.js';
import { devObjectSchema as object, devHashSchema as hash, parseDevRecord } from './dev.js';
import { installerSchemas } from './schemas.js';
import type { InstallationLocation } from './contracts.js';
import { parseOllamaPolicy } from './ollama-policy.js';
import type { OllamaPolicy } from './ollama-policy.js';
import { dependencyUncertain, parseOllamaAttempt } from './ollama-records.js';
import type { OllamaAttempt } from './ollama-records.js';

export interface OllamaServiceAdmission {
  schemaVersion: 1; kind: 'user-session-ollama'; identitySha256: string; policySha256: string;
  inventorySha256: string; nonce: string; retained: true;
}
export interface OllamaServiceFrame {
  schemaVersion: 1; location: InstallationLocation; policy: OllamaPolicy; attempt: OllamaAttempt; admission: OllamaServiceAdmission;
}
export interface OllamaServiceFact {
  schemaVersion: 1; admissionSha256: string; state: 'launch-admitted' | 'spawned' | 'not-started' | 'closed' | 'ready' | 'unverified';
  endpointOwnership: 'unproven'; code?: number | null | undefined; signal?: string | null | undefined;
}
export interface OllamaServiceDiagnostic {
  schemaVersion: 1; admissionSha256: string; stage: 'pre-spawn' | 'supervisor'; code: string; message: string;
}
interface ServiceLogIdentity {
  device: string; inode: string; created: string; bytes: string; modified: string; changed: string;
}
export interface OllamaServiceLogs {
  active: ServiceLogIdentity;
  rotated?: ServiceLogIdentity | undefined;
}
interface ServiceLogReceipt {
  schemaVersion: 1; admissionSha256: string; logs: OllamaServiceLogs;
}
export const SERVICE_FRAME_LIMIT = 1024 * 1024;
const ajv = new Ajv({ strict: true, coerceTypes: false, useDefaults: false, removeAdditional: false });
const admissionSchema = object({ schemaVersion: { const: 1 }, kind: { const: 'user-session-ollama' }, identitySha256: hash, policySha256: hash,
  inventorySha256: hash, nonce: hash, retained: { const: true } });
const frameValidator = ajv.compile<OllamaServiceFrame>(object({ schemaVersion: { const: 1 }, location: installerSchemas.location,
  policy: { type: 'object' }, attempt: { type: 'object' }, admission: admissionSchema }));
const admissionValidator = ajv.compile<OllamaServiceAdmission>(admissionSchema);
const factValidator = ajv.compile<OllamaServiceFact>(object({ schemaVersion: { const: 1 }, admissionSha256: hash,
  state: { enum: ['launch-admitted', 'spawned', 'not-started', 'closed', 'ready', 'unverified'] }, endpointOwnership: { const: 'unproven' },
  code: { type: ['integer', 'null'] }, signal: { type: ['string', 'null'], maxLength: 32 } }, ['schemaVersion', 'admissionSha256', 'state', 'endpointOwnership']));
const diagnosticValidator = ajv.compile<OllamaServiceDiagnostic>(object({ schemaVersion: { const: 1 }, admissionSha256: hash,
  stage: { enum: ['pre-spawn', 'supervisor'] }, code: { type: 'string', minLength: 1, maxLength: 128 }, message: { type: 'string', minLength: 1, maxLength: 2048 } }));
const decimal = { type: 'string', pattern: '^\\d{1,32}$' };
const logIdentitySchema = object({ device: decimal, inode: decimal, created: decimal, bytes: decimal, modified: decimal, changed: decimal });
const logReceiptValidator = ajv.compile<ServiceLogReceipt>(object({ schemaVersion: { const: 1 }, admissionSha256: hash,
  logs: object({ active: logIdentitySchema, rotated: logIdentitySchema }, ['active']) }));

/** Keep the receipt outside the log and attempt directories for existing readers. */
export function serviceLogPaths(directory: string, admission: OllamaServiceAdmission) {
  const name = `ollama-${admission.nonce}.log`;
  const active = join(directory, name);
  return { active, rotated: active + '.1', receipt: join(dirname(directory), name + '.ownership.json') };
}
export function serviceLogIdentity(stat: BigIntStats): ServiceLogIdentity {
  if (!stat.isFile() || stat.nlink !== 1n) throw dependencyUncertain('Service log is not an owned regular file');
  return { device: String(stat.dev), inode: String(stat.ino), created: String(stat.birthtimeNs), bytes: String(stat.size),
    modified: String(stat.mtimeNs), changed: String(stat.ctimeNs) };
}
export function serviceLogReceipt(admission: OllamaServiceAdmission, logs: OllamaServiceLogs): ServiceLogReceipt {
  return parseServiceLogReceipt(admission, { schemaVersion: 1, admissionSha256: digest(canonicalJson(admission)), logs });
}
export function parseServiceLogReceipt(admission: OllamaServiceAdmission, input: unknown): ServiceLogReceipt {
  const value = parseDevRecord(logReceiptValidator, input);
  if (value.admissionSha256 !== digest(canonicalJson(admission))) throw dependencyUncertain('Service log receipt belongs to another admission');
  return value;
}
export function servicePaths(record: string) {
  const base = record.replace(/\.json$/, '');
  return { admission: `${base}.service.json`, frame: `${base}.service-input.json`, lock: `${base}.service.lock`,
    launch: `${base}.service-launch.json`, running: `${base}.service-running.json`, exit: `${base}.service-exit.json`, result: `${base}.service-result.json`, logError: `${base}.service-log-error.json`, diagnostic: `${base}.service-diagnostic.json` };
}
export function serviceAdmission(attempt: OllamaAttempt, inventorySha256: string, nonce: string): OllamaServiceAdmission {
  return parseDevRecord(admissionValidator, { schemaVersion: 1, kind: 'user-session-ollama', identitySha256: digest(canonicalJson(attempt.identity)),
    policySha256: attempt.identity.policySha256, inventorySha256, nonce, retained: true });
}
export function parseServiceFrame(input: unknown): OllamaServiceFrame {
  const frame = parseDevRecord(frameValidator, input, SERVICE_FRAME_LIMIT);
  frame.policy = parseOllamaPolicy(frame.policy); frame.attempt = parseOllamaAttempt(frame.location, frame.policy, frame.attempt);
  const expected = serviceAdmission(frame.attempt, frame.admission.inventorySha256, frame.admission.nonce);
  if (canonicalJson(expected) !== canonicalJson(frame.admission)) throw dependencyUncertain('Retained service admission binding differs'); return frame;
}
export function serviceFact(admission: OllamaServiceAdmission, state: OllamaServiceFact['state'], extra: Pick<OllamaServiceFact, 'code' | 'signal'> = {}): OllamaServiceFact {
  return parseDevRecord(factValidator, { schemaVersion: 1, admissionSha256: digest(canonicalJson(admission)), state, endpointOwnership: 'unproven', ...extra });
}
export function parseServiceFact(admission: OllamaServiceAdmission, input: unknown): OllamaServiceFact {
  const fact = parseDevRecord(factValidator, input);
  if (fact.admissionSha256 !== digest(canonicalJson(admission))) throw dependencyUncertain('Retained service fact binding differs'); return fact;
}
export function serviceDiagnostic(admission: OllamaServiceAdmission, stage: OllamaServiceDiagnostic['stage'], error: unknown): OllamaServiceDiagnostic {
  const code = (error as { code?: unknown } | undefined)?.code;
  return parseDevRecord(diagnosticValidator, { schemaVersion: 1, admissionSha256: digest(canonicalJson(admission)), stage,
    code: typeof code === 'string' && /^[A-Za-z0-9._-]{1,128}$/.test(code) ? code : 'service-supervisor-failed',
    message: (error instanceof Error ? error.message : 'Service supervisor failed').replace(/[\x00-\x1f\x7f]/g, ' ').slice(0, 2048) || 'Service supervisor failed' });
}
export function parseServiceDiagnostic(admission: OllamaServiceAdmission, input: unknown): OllamaServiceDiagnostic {
  const value = parseDevRecord(diagnosticValidator, input);
  if (value.admissionSha256 !== digest(canonicalJson(admission))) throw dependencyUncertain('Supervisor diagnostic belongs to another admission'); return value;
}
export function serviceJson(bytes: Buffer): unknown {
  try { const value = new TextDecoder('utf-8', { fatal: true }).decode(bytes), parsed: unknown = JSON.parse(value);
    if (canonicalJson(parsed) !== value) throw new Error('Noncanonical service evidence'); return parsed;
  } catch (cause) { throw dependencyUncertain('Malformed retained service evidence', cause); }
}
