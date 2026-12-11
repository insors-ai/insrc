/* Copyright (c) Procix Software India. Licensed under the MIT License. */

import { createPublicKey, verify } from 'node:crypto';
import type { KeyObject } from 'node:crypto';
import { canonicalJson } from '../design/corpus/canonical.js';
import { releaseMetadataDigest, RELEASE_FENCE_FRESHNESS_MS } from './managed-release-trust.js';
import { decodeWslV1, parseWslJson } from './wsl-codec.js';
import { fingerprintWslEnvironmentV1, fingerprintWslExecutionV1 } from './wsl-evidence.js';
import type { WslEnvironmentInputV1, WslExecutionSubjectV1 } from './wsl-evidence.js';
import type { WslBindingV1, WslContextRefV1, WslSelectionV1 } from './wsl-environment.js';
import { WslAdmissionFloorStore, WSL_AUTHORITY_ROLES } from './wsl-floor-store.js';
import type { WslAuthorityLane, WslAuthorityRole, WslAdmissionFloorV1, WslFloorAccess } from './wsl-floor-store.js';

/** These are payload types, never signature capabilities or an admission decision. */
export interface WslQualificationGrantV1 {
 readonly version: 1;
 readonly domain: 'wsl-qualification-v1';
 readonly artifactFingerprint: string;
 readonly environmentFingerprint: string;
 readonly harnessFingerprint: string;
 readonly installationId: string;
 readonly fixtureNamespaceDigest: string;
 readonly admissionPolicyDigest: string;
 readonly sequence: number;
}

export interface WslActivationGrantV1 {
 readonly version: 1;
 readonly domain: 'wsl-activation-v1';
 readonly artifactFingerprint: string;
 readonly environmentFingerprint: string;
 readonly admissionPolicyDigest: string;
 readonly deliveryReceiptDigest: string;
 readonly sequence: number;
}

export type WslAdmissionRefV1 =
 | { readonly role: 'installer'; readonly authenticatedArtifactDigest: string }
 | { readonly role: 'qualification'; readonly signedGrantDigest: string }
 | { readonly role: 'production'; readonly signedGrantDigest: string };

export type WslInstallerOperation = 'prepare' | 'observe' | 'enroll' | 'status' | 'install' | 'recovery';
export type WslApplicationOperation = 'daemon' | 'cli' | 'rpc' | 'mcp' | 'terminal' | 'control';
const installerOperations: readonly string[] = ['prepare', 'observe', 'enroll', 'status', 'install', 'recovery'];
const applicationOperations: readonly string[] = ['daemon', 'cli', 'rpc', 'mcp', 'terminal', 'control'];
type Wire = string | Uint8Array;
export interface WslAdmissionRequestBase {
 readonly context: WslContextRefV1;
 readonly policy: Wire;
 readonly envelope: Wire;
}
export type WslAdmissionRequest = WslAdmissionRequestBase & (
 | { readonly role: 'installer'; readonly operation: WslInstallerOperation; readonly bootstrapArtifactDigest: string }
 | { readonly role: 'qualification' | 'production'; readonly operation: WslApplicationOperation; readonly subject: unknown }
);
export interface WslAnchorObservation {
 readonly purpose: 'empty' | 'qualification' | 'production';
 readonly installationId: string;
 readonly stateRoot: string;
 readonly harnessFingerprint: string | null;
 readonly fixtureNamespaceDigest: string | null;
}
export interface WslLiveAdmissionObservation {
 readonly context: WslContextRefV1;
 readonly environment: WslEnvironmentInputV1;
 readonly anchor: WslAnchorObservation | null;
}
/** Trusted in-process owner ports, never supplied by a command/grant/request body. */
export interface WslAdmissionDependencies {
 readonly lane: WslAuthorityLane;
 readonly rootKey: KeyObject;
 readonly floors: WslAdmissionFloorStore;
 /** Independent current, root-signed role keys, revocations and sequence floors. */
 readonly readCurrentTrust: () => Promise<Wire>;
 readonly observeCurrent: () => Promise<WslLiveAdmissionObservation>;
 /** Existing bootstrap owner verifies actual fixed installer/runtime bytes. No application payload required. */
 readonly verifyInstallerArtifact: (digest: string, context: WslContextRefV1) => Promise<void>;
 /** Existing lane owner verifies actual release/runtime/native inventory against the measured subject. */
 readonly verifyApplicationArtifact: (subject: WslExecutionSubjectV1, binding: WslBindingV1) => Promise<void>;
 readonly now: () => number;
}
export interface WslAdmissionDecision {
 readonly role: WslAuthorityRole;
 readonly operation: WslInstallerOperation | WslApplicationOperation;
 readonly context: WslContextRefV1;
 readonly artifactFingerprint: string;
 readonly environmentFingerprint: string;
 readonly admissionPolicyDigest: string;
 readonly grantDigest: string;
 readonly bootId: string;
 readonly validUntil: number;
}
export class WslAdmissionError extends Error {
 constructor(readonly reason: 'trust' | 'signature' | 'role' | 'policy' | 'subject' | 'context' | 'anchor' | 'artifact' | 'floor') {
  super(`WSL admission refused: ${reason}`); this.name = 'WslAdmissionError';
 }
}
const refuse = (reason: WslAdmissionError['reason']): never => { throw new WslAdmissionError(reason); };
const digestPattern = /^[a-f0-9]{64}(?![\s\S])/;
function digest(value: unknown): string {
 if (typeof value !== 'string' || !digestPattern.test(value)) return refuse('trust');
 return value;
}
function integer(value: unknown, minimum = 1): number {
 if (typeof value !== 'number' || !Number.isSafeInteger(value) || value < minimum) return refuse('trust');
 return value;
}
function record(value: unknown, fields: readonly string[]): Record<string, unknown> {
 if (!value || typeof value !== 'object' || Array.isArray(value) || Object.keys(value).length !== fields.length
  || !fields.every(k => Object.hasOwn(value, k))) return refuse('trust');
 return value as Record<string, unknown>;
}
function raw(input: Wire): Buffer {
 if (typeof input !== 'string' && !(input instanceof Uint8Array)) return refuse('trust');
 parseWslJson(input); // Validate before a JS string could replace invalid Unicode.
 return Buffer.from(input);
}
function snapshot(input: unknown): unknown { return parseWslJson(canonicalJson(input, 65536)); }
function base64(value: unknown, limit: number): Buffer {
 if (typeof value !== 'string' || value.length > Math.ceil(limit / 3) * 4) return refuse('signature');
 const bytes = Buffer.from(value, 'base64');
 if (!bytes.length || bytes.length > limit || bytes.toString('base64') !== value) return refuse('signature');
 return bytes;
}
/** Pure framing only; this module neither creates keys nor signs any envelope. */
export function wslAuthoritySigningBytes(domain: 'trust' | WslAuthorityRole, payload: unknown): Buffer {
 if (!['trust', ...WSL_AUTHORITY_ROLES].includes(domain)) return refuse('role');
 const canonical = canonicalJson(snapshot(payload), 32768);
 return Buffer.from(`insrc.wsl.${domain}-authority.v1\0${canonical}`, 'utf8');
}
function signed(domain: 'trust' | WslAuthorityRole, input: Wire, key: KeyObject): { value: unknown; digest: string } {
 const bytes = raw(input);
 const envelope = record(parseWslJson(bytes), ['payload', 'signature']);
 if (canonicalJson(envelope) !== bytes.toString('utf8')) return refuse('signature');
 const payload = base64(envelope['payload'], 32768), signature = base64(envelope['signature'], 64);
 const value = parseWslJson(payload);
 if (canonicalJson(value) !== payload.toString('utf8') || signature.length !== 64 || key.type !== 'public'
  || key.asymmetricKeyType !== 'ed25519' || !verify(null, wslAuthoritySigningBytes(domain, value), key, signature)) return refuse('signature');
 return { value, digest: releaseMetadataDigest(bytes) };
}
interface RoleTrust { readonly keyId: string; readonly publicKey: string; readonly minimumSequence: number }
interface Trust {
 readonly epoch: number;
 readonly notBefore: number;
 readonly expiresAt: number;
 readonly digest: string;
 readonly roles: Readonly<Record<WslAuthorityRole, RoleTrust>>;
 readonly revokedKeyIds: readonly string[];
}
function identifier(value: unknown): string {
 if (typeof value !== 'string' || !/^[a-zA-Z0-9][a-zA-Z0-9._-]{0,127}(?![\s\S])/.test(value)) return refuse('trust');
 return value;
}

/** A verifier instance belongs to one independently pinned source/managed owner. */
export class WslAdmissionVerifier {
 private readonly authorityId: string;
 private readonly deps: WslAdmissionDependencies;
 constructor(deps: WslAdmissionDependencies) {
  this.deps = Object.freeze({ ...deps });
  if (deps.rootKey.type !== 'public' || deps.rootKey.asymmetricKeyType !== 'ed25519') throw new WslAdmissionError('trust');
  this.authorityId = releaseMetadataDigest(deps.rootKey.export({ format: 'der', type: 'spki' }));
  if (deps.floors.lane !== deps.lane || deps.floors.authorityId !== this.authorityId
   || !['readCurrentTrust', 'observeCurrent', 'verifyInstallerArtifact', 'verifyApplicationArtifact', 'now']
    .every(k => typeof deps[k as keyof WslAdmissionDependencies] === 'function')) return refuse('trust');
 }
 private currentTrust(input: Wire, now: number): Trust {
  const envelope = signed('trust', input, this.deps.rootKey);
  const value = record(envelope.value, ['version', 'domain', 'lane', 'authorityId', 'epoch', 'notBefore', 'expiresAt', 'roles', 'revokedKeyIds']);
  if (value['version'] !== 1 || value['domain'] !== 'wsl-authority-trust-v1'
   || value['lane'] !== this.deps.lane || value['authorityId'] !== this.authorityId) return refuse('trust');
  const epoch = integer(value['epoch']), notBefore = integer(value['notBefore']), expiresAt = integer(value['expiresAt']);
  if (expiresAt <= notBefore || expiresAt - notBefore > RELEASE_FENCE_FRESHNESS_MS || now < notBefore || now >= expiresAt) return refuse('trust');
  const roles = record(value['roles'], WSL_AUTHORITY_ROLES);
  const parsed = Object.fromEntries(WSL_AUTHORITY_ROLES.map(role => {
   const key = record(roles[role], ['keyId', 'publicKey', 'minimumSequence']);
   const keyId = identifier(key['keyId']);
   const bytes = base64(key['publicKey'], 128);
   const publicKeyObject = createPublicKey({ key: bytes, format: 'der', type: 'spki' });
   if (publicKeyObject.asymmetricKeyType !== 'ed25519' || !bytes.equals(publicKeyObject.export({ format: 'der', type: 'spki' }))) return refuse('trust');
   const publicKey = bytes.toString('base64');
   return [role, { keyId, publicKey, minimumSequence: integer(key['minimumSequence']) }];
  })) as unknown as Record<WslAuthorityRole, RoleTrust>;
  if (new Set(Object.values(parsed).map(k => k.keyId)).size !== 3
   || new Set(Object.values(parsed).map(k => k.publicKey)).size !== 3) return refuse('trust');
  if (!Array.isArray(value['revokedKeyIds']) || value['revokedKeyIds'].length > 128) return refuse('trust');
  const revokedKeyIds = value['revokedKeyIds'].map(identifier);
  if (new Set(revokedKeyIds).size !== revokedKeyIds.length) return refuse('trust');
  return { epoch, notBefore, expiresAt, digest: envelope.digest, roles: parsed, revokedKeyIds };
 }
 private observeTrust(access: WslFloorAccess, trust: Trust, now: number): void {
  const floor = access.read();
  if (trust.epoch < floor.trustEpoch || now < floor.observedAt
   || (trust.epoch === floor.trustEpoch && trust.digest !== floor.trustDigest)) return refuse('floor');
  // Persist authenticated revocation observations even if this request later refuses.
  const roles = { ...floor.roles };
  for (const role of WSL_AUTHORITY_ROLES) roles[role] = { ...floor.roles[role], minimumSequence: Math.max(floor.roles[role].minimumSequence, trust.roles[role].minimumSequence) };
  access.advance({ ...floor, trustEpoch: trust.epoch, trustDigest: trust.digest, observedAt: now, roles,
   revokedKeyIds: [...new Set([...floor.revokedKeyIds, ...trust.revokedKeyIds])].sort() });
  if (WSL_AUTHORITY_ROLES.some(role => trust.roles[role].minimumSequence < floor.roles[role].minimumSequence)) return refuse('floor');
 }

 /**
  * A verified decision at this instant, not serialized execution authority.
  * Later entry adapters must retain their live native context/ownership and
  * recheck at the protected boundary; no wire AdmissionRef substitutes for this.
  */
 async verify(request: WslAdmissionRequest): Promise<WslAdmissionDecision> {
  const role = request.role;
  const operation = request.operation;
  if (!WSL_AUTHORITY_ROLES.includes(role)
   || !(role === 'installer' ? installerOperations : applicationOperations).includes(operation)) return refuse('role');
  const expectedContext = decodeWslV1('WslContextRefV1', canonicalJson(request.context));
  if (role !== 'installer' && expectedContext.kind !== 'enrolled') return refuse('context');
  const policyBytes = raw(request.policy);
  const policy = record(parseWslJson(policyBytes), ['version', 'domain', 'lane', 'authorityId', 'roles']);
  if (policy['version'] !== 1 || policy['domain'] !== 'wsl-admission-policy-v1' || policy['lane'] !== this.deps.lane
   || policy['authorityId'] !== this.authorityId || canonicalJson(policy['roles']) !== canonicalJson(WSL_AUTHORITY_ROLES)) return refuse('policy');
  const policyDigest = releaseMetadataDigest(policyBytes);
  const requestEnvelope = raw(request.envelope);
  const execution = role === 'installer' ? undefined : fingerprintWslExecutionV1(request.subject);
  if (execution && execution.value.admissionPolicyDigest !== policyDigest) return refuse('policy');
  try {
   return await this.deps.floors.exclusive(async access => {
    const trustBytes = await this.deps.readCurrentTrust();
    const now = integer(this.deps.now());
    const trust = this.currentTrust(trustBytes, now);
    this.observeTrust(access, trust, now);
    const key = trust.roles[role];
    if (access.read().revokedKeyIds.includes(key.keyId)) return refuse('trust');
    // Existing owner pins this role key through the root signature, never a grant-supplied key.
    const publicKey = createPublicKey({ key: base64(key.publicKey, 128), format: 'der', type: 'spki' });
    const grant = signed(role, requestEnvelope, publicKey);
    const value = record(grant.value, ['version', 'lane', 'authorityId', 'keyId', 'context', 'payload']);
    if (value['version'] !== 1 || value['lane'] !== this.deps.lane || value['authorityId'] !== this.authorityId
     || value['keyId'] !== key.keyId) return refuse('role');
    const context = decodeWslV1('WslContextRefV1', canonicalJson(value['context']));
    if (canonicalJson(context) !== canonicalJson(expectedContext)) return refuse('context');
    const observation = this.observation(await this.deps.observeCurrent(), context);
    let sequence: number, artifactFingerprint: string;
    if (role === 'installer') {
     const payload = record(value['payload'], ['version', 'domain', 'authenticatedArtifactDigest', 'environmentFingerprint', 'admissionPolicyDigest', 'sequence']);
     if (payload['version'] !== 1 || payload['domain'] !== 'wsl-installer-v1' || request.role !== 'installer') return refuse('role');
     artifactFingerprint = digest(request.bootstrapArtifactDigest);
     if (payload['authenticatedArtifactDigest'] !== artifactFingerprint || payload['environmentFingerprint'] !== observation.fingerprint
      || payload['admissionPolicyDigest'] !== policyDigest) return refuse('subject');
     sequence = integer(payload['sequence']);
    } else {
     const payload = role === 'qualification'
      ? decodeWslV1('WslQualificationGrantV1', canonicalJson(value['payload']))
      : decodeWslV1('WslActivationGrantV1', canonicalJson(value['payload']));
     if (!execution || payload.artifactFingerprint !== execution.fingerprint || payload.environmentFingerprint !== observation.fingerprint
      || payload.admissionPolicyDigest !== policyDigest) return refuse('subject');
     if (context.kind !== 'enrolled' || observation.value.anchor?.purpose !== role) return refuse('anchor');
     if (role === 'qualification') {
      const qualification = payload as WslQualificationGrantV1;
      const anchor = observation.value.anchor;
      if (qualification.installationId !== context.binding.installationId || qualification.harnessFingerprint !== anchor.harnessFingerprint
       || qualification.fixtureNamespaceDigest !== anchor.fixtureNamespaceDigest) return refuse('anchor');
     }
     // Production's receipt reference is authenticated by its distinct release-owner signature.
     // S8 publication/approval validation and signing are deliberately outside this verifier.
     sequence = payload.sequence; artifactFingerprint = execution.fingerprint;
    }
    const floor = access.read().roles[role];
    if (sequence < key.minimumSequence || sequence < floor.sequence
     || (sequence === floor.sequence && grant.digest !== floor.envelopeDigest)) return refuse('floor');
    try {
     if (role === 'installer') await this.deps.verifyInstallerArtifact(artifactFingerprint, context);
     else if (execution && context.kind === 'enrolled') await this.deps.verifyApplicationArtifact(execution.value, context.binding);
     else return refuse('artifact');
    } catch { return refuse('artifact'); }
    const current = this.observation(await this.deps.observeCurrent(), context);
    if (canonicalJson(current.value) !== canonicalJson(observation.value)) return refuse('context');
    const finalTrustBytes = await this.deps.readCurrentTrust();
    const finalNow = integer(this.deps.now());
    const finalTrust = this.currentTrust(finalTrustBytes, finalNow);
    this.observeTrust(access, finalTrust, finalNow);
    if (finalTrust.digest !== trust.digest) return refuse('trust');
    const state = access.read();
    const next: WslAdmissionFloorV1 = { ...state, roles: { ...state.roles, [role]: { ...state.roles[role], sequence, envelopeDigest: grant.digest } } };
    access.advance(next);
    return Object.freeze({ role, operation, context, artifactFingerprint, environmentFingerprint: observation.fingerprint,
     admissionPolicyDigest: policyDigest, grantDigest: grant.digest, bootId: observation.value.environment.observation.bootId,
     validUntil: finalTrust.expiresAt });
   });
  } catch (error) {
   if (error instanceof WslAdmissionError) throw error;
   return refuse('floor');
  }
 }

 private observation(input: WslLiveAdmissionObservation, context: WslContextRefV1): { value: WslLiveAdmissionObservation; fingerprint: string } {
  const value = snapshot(input) as WslLiveAdmissionObservation;
  record(value, ['context', 'environment', 'anchor']);
  const actual = decodeWslV1('WslContextRefV1', canonicalJson(value.context));
  if (canonicalJson(actual) !== canonicalJson(context)) return refuse('context');
  const environment = fingerprintWslEnvironmentV1(value.environment);
  const selection: WslSelectionV1 = context.kind === 'selection' ? context.selection : (() => {
   const { installationId: _id, stateRoot: _root, ...selected } = context.binding; return selected;
  })();
  if (canonicalJson(value.environment.selection) !== canonicalJson(selection)) return refuse('context');
  if (context.kind === 'selection') { if (value.anchor !== null) return refuse('anchor'); }
  else {
   const anchor = record(value.anchor, ['purpose', 'installationId', 'stateRoot', 'harnessFingerprint', 'fixtureNamespaceDigest']);
   if (typeof anchor['purpose'] !== 'string' || !['empty', 'qualification', 'production'].includes(anchor['purpose'])
    || anchor['installationId'] !== context.binding.installationId || anchor['stateRoot'] !== context.binding.stateRoot) return refuse('anchor');
   for (const key of ['harnessFingerprint', 'fixtureNamespaceDigest']) {
    if (anchor['purpose'] === 'qualification') digest(anchor[key]);
    else if (anchor[key] !== null) return refuse('anchor');
   }
  }
  return { value, fingerprint: environment.fingerprint };
 }
}
