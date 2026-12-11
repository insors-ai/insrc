/* Copyright (c) Procix Software India. Licensed under the MIT License. */

import { createHash } from 'node:crypto';
import { Ajv } from 'ajv';
import type { ValidateFunction } from 'ajv';
// Reuse only the pure strict serializer, not corpus identities or release trust.
import { canonicalJson } from '../design/corpus/canonical.js';
import fingerprintSchema from '../assets/wsl/wsl-fingerprint-v1.schema.json' with { type: 'json' };
import { parseWslJson, WslCodecError, WSL_V1_SCHEMA } from './wsl-codec.js';
import type { WslSelectionV1, WslEnvironmentObservation } from './wsl-environment.js';

/** Unverified envelope values. Trust verification belongs to later tasks. */
export interface WslReleaseIdentityV1 {
 readonly version: 1;
 readonly installationId: string;
 readonly sourceCommit: string;
 readonly linuxTarget: 'linux-x64';
 readonly nodeVersion: '22.22.1';
 readonly manifestDigest: string;
 readonly archiveDigest: string;
 readonly runtimeDigest: string;
 readonly nativeFingerprint: string;
 readonly qualificationProfile: string;
}

export interface WslEvidenceV1 {
 readonly version: 1;
 readonly profileId: string;
 readonly bindingGeneration: number;
 readonly environmentFingerprint: string;
 readonly artifactFingerprint: string;
 readonly suite: string;
 readonly result: 'pass' | 'fail' | 'unavailable';
 readonly logDigest: string;
 readonly actorsClosed: boolean;
}

/** Measured inputs only: none of these values authenticates bytes or admits execution. */
export interface WslExecutionSubjectV1 {
 readonly version: 1;
 readonly sourceCommit: string;
 readonly linuxTarget: 'linux-x64';
 readonly nodeVersion: '22.22.1';
 readonly lockDigest: string;
 readonly archiveDigest: string;
 readonly manifestDigest: string;
 readonly trees: Readonly<Record<'source' | 'node' | 'npm' | 'native' | 'helpers' | 'build' | 'protocol' | 'schemas' | 'clients' | 'compiler' | 'tools', string>>;
 readonly admissionPolicyDigest: string;
}

export interface WslStableMountV1 {
 readonly target: string;
 readonly filesystemType: string;
 readonly filesystemUuid: string;
 readonly sourceIdentity: string;
 readonly options: readonly string[];
}
export interface WslEnvironmentInputV1 {
 readonly version: 1;
 readonly selection: WslSelectionV1;
 readonly observation: WslEnvironmentObservation;
 readonly glibcVersion: string;
 readonly backingIdentity: string;
 readonly filesystemUuid: string;
 readonly mounts: readonly WslStableMountV1[];
 readonly storagePolicyDigest: string;
 readonly toolPolicyDigest: string;
}
export interface WslStableEnvironmentV1 extends Omit<WslEnvironmentInputV1, 'selection' | 'observation'> {
 readonly selection: Omit<WslSelectionV1, 'profileId' | 'generation'>;
 readonly observation: Omit<WslEnvironmentObservation, 'bootId'>;
}
export type WslMeasuredEntryV1 =
 | { readonly kind: 'file'; readonly path: string; readonly mode: number; readonly size: number; readonly digest: string }
 | { readonly kind: 'directory'; readonly path: string; readonly mode: number }
 | { readonly kind: 'symlink'; readonly path: string; readonly mode: number; readonly target: string }
 | { readonly kind: 'hardlink'; readonly path: string; readonly target: string };
export interface WslMeasuredTreeV1 {
 readonly version: 1;
 readonly rootMode: number;
 readonly entries: readonly WslMeasuredEntryV1[];
}
export interface WslFingerprintV1<T> {
 readonly value: T;
 /** Exact canonical JSON; UTF-8 without BOM or trailing newline. */
 readonly canonical: string;
 /** SHA256(UTF8(domain + NUL + canonical)); lowercase hex. */
 readonly fingerprint: string;
}

const MAX_BYTES = 1024 * 1024;
const ajv = new Ajv({ strict: true, coerceTypes: false, useDefaults: false, removeAdditional: false });
ajv.addSchema(WSL_V1_SCHEMA);
ajv.addSchema(fingerprintSchema);
const validators = new Map<string, ValidateFunction>();
const compare = (a: string, b: string): number => a < b ? -1 : a > b ? 1 : 0;
const refuse = (): never => { throw new WslCodecError('schema'); };

function snapshot(input: unknown): unknown {
 // Raw inputs retain t1's duplicate-key, UTF-8, integer and Unicode checks.
 // Object inputs never invoke getters/toJSON; take an owned, frozen snapshot.
 return parseWslJson(typeof input === 'string' || input instanceof Uint8Array
  ? input : canonicalJson(input, MAX_BYTES), MAX_BYTES);
}
function checked<T>(name: string, input: unknown): T {
 const value = snapshot(input);
 let validate = validators.get(name);
 if (validate === undefined) {
  validate = ajv.compile({ $ref: `${fingerprintSchema.$id}#/definitions/${name}` });
  validators.set(name, validate);
 }
 if (!validate(value)) return refuse();
 return value as T;
}
function fingerprint<T>(domain: string, value: T): WslFingerprintV1<T> {
 const canonical = canonicalJson(value, MAX_BYTES);
 const owned = parseWslJson(canonical, MAX_BYTES) as T;
 return Object.freeze({ value: owned, canonical,
  fingerprint: createHash('sha256').update(domain, 'utf8').update('\0').update(canonical, 'utf8').digest('hex') });
}

/** No evidence, signature, grant, receipt or mutable enable flag fits this closed subject. */
export function fingerprintWslExecutionV1(input: unknown): WslFingerprintV1<WslExecutionSubjectV1> {
 return fingerprint('insrc.wsl.execution-subject.v1', checked<WslExecutionSubjectV1>('WslExecutionSubjectV1', input));
}

/**
 * Boot remains required input data, but is excluded from the stable hash and must
 * be checked live. Mount ids/device numbers, counters, free space and per-case
 * fixture identities belong to the runner's live report, never this input.
 * Normalized mount topology uses persistent filesystem/backing identities.
 */
export function fingerprintWslEnvironmentV1(input: unknown): WslFingerprintV1<WslStableEnvironmentV1> {
 const value = checked<WslEnvironmentInputV1>('WslEnvironmentInputV1', input);
 const targets = new Set<string>();
 const mounts = value.mounts.map(mount => {
  if (!absolute(mount.target) || targets.has(mount.target)) return refuse();
  targets.add(mount.target);
  return { ...mount, options: [...mount.options].sort(compare) };
 }).sort((a, b) => compare(a.target, b.target));
 const { bootId: _bootId, ...observation } = value.observation;
 // Routing/generation are separately bound by grants/evidence, not physical environment.
 const { profileId: _profileId, generation: _generation, ...selection } = value.selection;
 return fingerprint('insrc.wsl.environment.v1', { ...value, selection, observation, mounts });
}
function absolute(path: string): boolean {
 return path.startsWith('/') && (path === '/' || (!path.endsWith('/') && !path.includes('//')
  && path.split('/').every(part => part !== '.' && part !== '..')));
}
function relative(path: string): boolean {
 return !path.startsWith('/') && !path.endsWith('/') && !path.includes('//')
  && path.split('/').every(part => part !== '.' && part !== '..');
}

/** Data inventory only. The caller owns stable file reads and complete enumeration. */
export function measureWslFileV1(path: string, mode: number, bytes: Uint8Array): WslMeasuredEntryV1 {
 if (!(bytes instanceof Uint8Array)) return refuse();
 const owned = Buffer.from(bytes);
 const entry = { kind: 'file' as const, path, mode, size: owned.byteLength,
  digest: createHash('sha256').update(owned).digest('hex') };
 const value = checked<WslMeasuredEntryV1>('WslMeasuredEntryV1', entry);
 if (!relative(value.path)) return refuse();
 return value;
}

/** Entries are a set ordered by relative POSIX path; root mode is measured too. */
export function fingerprintWslTreeV1(input: unknown): WslFingerprintV1<WslMeasuredTreeV1> {
 const value = checked<WslMeasuredTreeV1>('WslMeasuredTreeV1', input);
 const entries = [...value.entries].sort((a, b) => compare(a.path, b.path));
 const paths = new Map<string, WslMeasuredEntryV1>();
 for (const entry of entries) {
  if (!relative(entry.path) || paths.has(entry.path)) return refuse();
  paths.set(entry.path, entry);
 }
 for (const entry of entries) {
  const parts = entry.path.split('/');
  for (let i = 1; i < parts.length; i++) {
   if (paths.get(parts.slice(0, i).join('/'))?.kind !== 'directory') return refuse();
  }
  // Hardlink topology refers to its lexically first regular-file representative.
  if (entry.kind === 'hardlink' && (!relative(entry.target) || compare(entry.target, entry.path) >= 0
   || paths.get(entry.target)?.kind !== 'file')) return refuse();
 }
 return fingerprint('insrc.wsl.tree.v1', { ...value, entries });
}

export type WslExternalEnvelopeKind = 'installer' | 'qualification' | 'activation' | 'evidence' | 'approval' | 'delivery';
/** Separate hash domains only: this does not validate an envelope's schema or authority. */
export function fingerprintWslEnvelopeV1(kind: WslExternalEnvelopeKind, input: unknown): WslFingerprintV1<unknown> {
 if (!['installer', 'qualification', 'activation', 'evidence', 'approval', 'delivery'].includes(kind)) return refuse();
 return fingerprint(`insrc.wsl.${kind}-envelope.v1`, snapshot(input));
}
