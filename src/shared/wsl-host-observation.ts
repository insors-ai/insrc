/* Copyright (c) Procix Software India. Licensed under the MIT License. */
import { Ajv } from 'ajv';
import { canonicalJson } from '../design/corpus/canonical.js';
import { decodeWslV1, parseWslJson, WSL_V1_SCHEMA } from './wsl-codec.js';
import { WslAdmissionVerifier } from './wsl-runtime-admission.js';
import type { WslAdmissionRequest } from './wsl-runtime-admission.js';
import { decodeWslLinuxObservation } from './wsl-environment.js';
import type { WslLinuxObservationV1, WslLinuxProfileV1, WslRootRole, WslContextRefV1, WslSelectionV1 } from './wsl-environment.js';

type Wire = string | Uint8Array;
export interface WslWindowsRegistrationObservationV1 {
 readonly version: 1;
 readonly layout: 'wsl-registration-vhd-v1';
 readonly windowsOwnerSid: string;
 readonly distributionName: string;
 readonly registrationKey: string;
 readonly registrationIdentity: string;
 readonly distributionMode: 2;
 readonly defaultUid: number;
 readonly flags: number;
 readonly backingPath: string;
 readonly backingDirectoryIdentity: string;
 readonly backingFileIdentity: string;
 readonly parentIdentities: readonly string[];
}
export type WslWindowsObserverFrameV1 =
 | { readonly version: 1; readonly phase: 'before' | 'after'; readonly observation: WslWindowsRegistrationObservationV1 }
 | { readonly version: 1; readonly phase: 'refused' | 'unavailable'; readonly reason: string };
export class WslHostObservationError extends Error {
 constructor(readonly reason: 'protocol' | 'context' | 'operation') { super(`WSL host observation refused: ${reason}`); this.name = 'WslHostObservationError'; }
}
const fail = (reason: WslHostObservationError['reason']): never => { throw new WslHostObservationError(reason); };
const identity = { type: 'string', minLength: 48, maxLength: 48, pattern: '^[a-f0-9]{48}$' };
const uint32 = { type: 'integer', minimum: 0, maximum: 4294967295 };
const selectionProperties = WSL_V1_SCHEMA.definitions.WslSelectionV1.properties;
const observationProperties = {
 version: { const: 1 }, layout: { const: 'wsl-registration-vhd-v1' },
 windowsOwnerSid: selectionProperties.windowsOwnerSid, distributionName: selectionProperties.distributionName,
 registrationIdentity: selectionProperties.registrationIdentity,
 registrationKey: { type: 'string', minLength: 36, maxLength: 36, pattern: '^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$' },
 distributionMode: { const: 2 }, defaultUid: uint32, flags: uint32,
 backingPath: { type: 'string', minLength: 4, maxLength: 4096 },
 backingDirectoryIdentity: identity, backingFileIdentity: identity,
 parentIdentities: { type: 'array', minItems: 2, maxItems: 256, items: identity },
};
const validateFrame = new Ajv({ strict: true, coerceTypes: false, useDefaults: false, removeAdditional: false }).compile({
 oneOf: [
  { type: 'object', additionalProperties: false, required: ['version', 'phase', 'observation'], properties: {
   version: { const: 1 }, phase: { enum: ['before', 'after'] },
   observation: { type: 'object', additionalProperties: false, required: Object.keys(observationProperties), properties: observationProperties },
  } },
  { type: 'object', additionalProperties: false, required: ['version', 'phase', 'reason'], properties: {
   version: { const: 1 }, phase: { enum: ['refused', 'unavailable'] }, reason: { enum: [
    'registration-layout', 'registration-unavailable', 'registration-limit', 'registration-ambiguous', 'registration-changed',
    'distribution-mode', 'backing-reparse-or-type', 'backing-not-local', 'request-operation', 'request-encoding', 'request-limit',
    'output-limit', 'host-architecture', 'timeout', 'native-unavailable',
   ] },
  } },
 ],
});

/** Strict decoding of data only; no native handle, signature or admission proof. */
export function decodeWslWindowsObserverFrame(input: Wire): WslWindowsObserverFrameV1 {
 const value = parseWslJson(input);
 if (!validateFrame(value)) return fail('protocol');
 const frame = value as WslWindowsObserverFrameV1;
 if ('observation' in frame) {
  const o = frame.observation;
  if (!/^[A-Za-z]:\\/.test(o.backingPath) || /[\x00-\x1f\x7f/:*?"<>|]/.test(o.backingPath.slice(2))
   || o.backingPath.slice(3).split('\\').some(p => !p || p === '.' || p === '..' || /[. ]$/.test(p))
   || o.parentIdentities.at(-1) !== o.backingDirectoryIdentity
   || [...o.parentIdentities, o.backingFileIdentity].some(id => id.slice(0, 16) !== o.backingDirectoryIdentity.slice(0, 16))
   || o.registrationIdentity !== `wsl-reg-v1:${o.registrationKey}:${o.backingDirectoryIdentity}:${o.backingFileIdentity}`) return fail('protocol');
 }
 return frame;
}

export function compareWslWindowsObservations(before: Wire, after: Wire, selection: WslSelectionV1): WslWindowsRegistrationObservationV1 {
 const expected = decodeWslV1('WslSelectionV1', canonicalJson(selection));
 const first = decodeWslWindowsObserverFrame(before), last = decodeWslWindowsObserverFrame(after);
 if (first.phase !== 'before' || last.phase !== 'after' || !('observation' in first) || !('observation' in last)) return fail('context');
 const observed = first.observation;
 if (observed.windowsOwnerSid !== expected.windowsOwnerSid || observed.distributionName !== expected.distributionName
  || observed.registrationIdentity !== expected.registrationIdentity || canonicalJson(observed) !== canonicalJson(last.observation)) return fail('context');
 // Default UID is an observation, never a replacement for the explicitly selected
 // Linux account. The Linux preflight separately verifies its actual UID/home.
 return observed;
}
function exactRecord(value: unknown, keys: readonly string[]): Record<string, unknown> {
 if (!value || typeof value !== 'object' || Array.isArray(value) || Object.keys(value).length !== keys.length
  || !keys.every(k => Object.hasOwn(value, k))) return fail('protocol');
 return value as Record<string, unknown>;
}
function base64(value: unknown, maximum: number): Buffer {
 if (typeof value !== 'string' || !value.length || value.length > Math.ceil(maximum / 3) * 4) return fail('protocol');
 const bytes = Buffer.from(value, 'base64');
 if (bytes.length > maximum || bytes.toString('base64') !== value) return fail('protocol');
 return bytes;
}
export interface WslFixedHostProbeRequest {
 readonly operation: 'observe-v1';
 readonly context: WslContextRefV1;
 readonly budgetMs: 15000 | 120000;
}
/** Trusted in-process owner port. Owns the fixed authenticated PowerShell/native
 * launch, deadlines and exact actor closure; never an executable/command from a
 * request. It must not report success on timeout or uncertain closure. Packaging
 * and real owner adapters are t9, with actual lifecycle/fault evidence in t16. */
export interface WslFixedHostProbePort { readonly observe: (request: WslFixedHostProbeRequest) => Promise<Wire> }
export interface WslHostProbeData {
 readonly windows: WslWindowsRegistrationObservationV1;
 /** Bounded, closed Linux observation. Data only; no authority or live handle. */
 readonly linux: WslLinuxObservationV1;
}
/** Data decoding only. Fixed bootstrap owners also need these independent raw
 * observations while preparing installer admission; this grants no authority. */
export function decodeWslHostProbeData(wire: Wire, context: WslContextRefV1,
 expected: { readonly profile: WslLinuxProfileV1; readonly roots: Readonly<Record<WslRootRole, string>> }): WslHostProbeData {
 const checked = decodeWslV1('WslContextRefV1', canonicalJson(context));
 const result = exactRecord(parseWslJson(wire), ['version', 'hostBeforeBase64', 'hostAfterBase64', 'linuxBase64']);
 if (result['version'] !== 1) return fail('protocol');
 const selection = checked.kind === 'selection' ? checked.selection : checked.binding;
 const windows = compareWslWindowsObservations(base64(result['hostBeforeBase64'], 65536), base64(result['hostAfterBase64'], 65536), selection);
 const linux = decodeWslLinuxObservation(base64(result['linuxBase64'], 32768), selection, expected.profile, expected.roots);
 return Object.freeze({ windows, linux });
}
/** Linux-owned Node composition, not a host Node prerequisite.
 * No returned data is a qualification grant or application admission capability. */
export class WslHostObservationProbe {
 private readonly observe: WslFixedHostProbePort['observe'];
 constructor(private readonly verifier: WslAdmissionVerifier, port: WslFixedHostProbePort,
  private readonly linuxExpected: { readonly profile: WslLinuxProfileV1; readonly roots: Readonly<Record<WslRootRole, string>> }) {
  if (!(verifier instanceof WslAdmissionVerifier) || typeof port.observe !== 'function') throw new WslHostObservationError('operation');
  this.observe = port.observe.bind(port);
  this.linuxExpected = parseWslJson(canonicalJson(linuxExpected)) as unknown as typeof linuxExpected;
 }
 async run(request: WslAdmissionRequest, budgetClass: 'warm' | 'cold' = 'warm'): Promise<WslHostProbeData> {
  if (request.role !== 'installer' || request.operation !== 'observe' || !['warm', 'cold'].includes(budgetClass)) return fail('operation');
  exactRecord(request, ['role', 'operation', 'context', 'policy', 'envelope', 'bootstrapArtifactDigest']);
  const context = decodeWslV1('WslContextRefV1', canonicalJson(request.context));
  const target = context.kind === 'selection' ? context.selection : context.binding;
  if (target.distributionName.startsWith('-') || target.linuxUser.startsWith('-')) return fail('operation');
  const captured = Object.freeze({ role: 'installer' as const, operation: 'observe' as const, context,
   policy: typeof request.policy === 'string' ? request.policy : Buffer.from(request.policy),
   envelope: typeof request.envelope === 'string' ? request.envelope : Buffer.from(request.envelope),
   bootstrapArtifactDigest: request.bootstrapArtifactDigest });
  await this.verifier.verify(captured);
  const wire = await this.observe(Object.freeze({ operation: 'observe-v1', context, budgetMs: budgetClass === 'warm' ? 15000 : 120000 }));
  const result = decodeWslHostProbeData(wire, context, this.linuxExpected);
  // Recheck fresh authority after the actual fixed operation. A prior decision or
  // serialized digest cannot hide revocation/context/runtime changes during it.
  await this.verifier.verify(captured);
  return result;
 }
}
