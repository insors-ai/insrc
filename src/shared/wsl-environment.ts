/* Copyright (c) Procix Software India. Licensed under the MIT License. */

/** Data observations only. Decoding never verifies the live Windows/Linux context. */
export interface WslSelectionV1 {
 readonly version: 1;
 readonly profileId: string;
 readonly generation: number;
 readonly windowsOwnerSid: string;
 readonly distributionName: string;
 readonly registrationIdentity: string;
 readonly linuxUser: string;
 readonly linuxUid: number;
 readonly linuxHome: string;
 readonly filesystemPolicy: 'wsl-linux';
}

export interface WslBindingV1 extends WslSelectionV1 {
 readonly installationId: string;
 readonly stateRoot: string;
}

export type WslContextRefV1 =
 | { readonly kind: 'selection'; readonly selection: WslSelectionV1 }
 | { readonly kind: 'enrolled'; readonly binding: WslBindingV1 };

export interface WslEnvironmentObservation {
 readonly hostBuild: string;
 readonly hostArch: 'x64';
 readonly wslVersion: string;
 readonly distributionMode: 2;
 readonly kernelRelease: string;
 readonly distributionRelease: string;
 readonly bootId: string;
 readonly linuxArch: 'x64';
 readonly filesystemType: string;
 readonly capabilityProfile: string;
}

import { openSync, readSync, closeSync, constants as fsConstants } from 'node:fs';
import { release } from 'node:os';
import { Ajv } from 'ajv';
import { parseWslJson } from './wsl-codec.js';
import { canonicalJson } from '../design/corpus/canonical.js';

export type WslPresence = 'wsl' | 'suspected' | 'native-linux' | 'unavailable' | 'other-platform';
export interface WslDetectionInput {
 readonly platform: string;
 readonly kernelRelease?: string | undefined;
 readonly procRelease?: string | undefined;
 readonly procVersion?: string | undefined;
 readonly distroHint?: string | undefined;
 readonly interopHint?: string | undefined;
}
/** Hints only increase suspicion. A known kernel marker wins even if proc reads
 * fail or hints are removed; inability to inspect proc never admits native Linux. */
export function detectWslPresence(input: WslDetectionInput): WslPresence {
 if (input.platform !== 'linux') return 'other-platform';
 if ([input.kernelRelease, input.procRelease, input.procVersion].some(v => typeof v === 'string' && /microsoft|\bwsl\b/i.test(v))) return 'wsl';
 if (input.distroHint || input.interopHint) return 'suspected';
 if (![input.kernelRelease, input.procRelease, input.procVersion].every(v => typeof v === 'string' && v.length > 0 && v.length <= 4096)) return 'unavailable';
 return 'native-linux';
}
/** Explicit read-only observation; importing the module performs no probe. */
export function observeWslPresence(): WslPresence {
 const read = (path: string): string | undefined => { let fd: number | undefined; try {
  fd = openSync(path, fsConstants.O_RDONLY | fsConstants.O_NOFOLLOW | fsConstants.O_NONBLOCK);
  const bytes = Buffer.alloc(4097), count = readSync(fd, bytes); return count > 0 && count <= 4096 ? new TextDecoder('utf-8', { fatal: true }).decode(bytes.subarray(0, count)) : undefined;
 } catch { return undefined; } finally { if (fd !== undefined) closeSync(fd); } };
 return detectWslPresence({ platform: process.platform, kernelRelease: release(),
  procRelease: process.platform === 'linux' ? read('/proc/sys/kernel/osrelease') : undefined,
  procVersion: process.platform === 'linux' ? read('/proc/version') : undefined,
  distroHint: process.env['WSL_DISTRO_NAME'], interopHint: process.env['WSL_INTEROP'] });
}
export type WslRootRole = 'state' | 'runtime' | 'source' | 'build' | 'fixture';
export interface WslLinuxRootV1 {
 readonly role: WslRootRole;
 readonly path: string;
 readonly existingPath: string;
 readonly exists: boolean;
 readonly device: string;
 readonly inode: string;
 readonly mountId: string;
 readonly filesystemType: 'ext4';
 readonly filesystemUuid: string;
 readonly mountTarget: string;
 readonly mountRoot: string;
 readonly options: readonly string[];
}
export interface WslLinuxObservationV1 {
 readonly version: 1;
 readonly phase: 'observed';
 readonly presence: 'wsl';
 readonly uid: number;
 readonly gid: number;
 readonly user: string;
 readonly home: string;
 readonly bootId: string;
 readonly kernelRelease: string;
 readonly kernelVersion: string;
 readonly linuxArch: 'x64';
 readonly glibcVersion: string;
 readonly distributionRelease: string;
 readonly hostBuild: string;
 readonly hostArch: 'x64';
 readonly wslVersion: string;
 readonly wslExecutableVersion: string;
 readonly registrationIdentity: string;
 readonly windowsOwnerSid: string;
 readonly distributionName: string;
 readonly profile: string;
 readonly roots: readonly WslLinuxRootV1[];
 readonly capabilities: Readonly<Record<'socket' | 'peerCredentials' | 'peerPidfd' | 'flock' | 'rename' | 'fileFsync' | 'directoryFsync' | 'noFollow' | 'pidfd' | 'signalZero' | 'subreaper', true>>;
 readonly fixtureClosed: true;
}
export class WslLinuxPreflightError extends Error {
 constructor(readonly reason: 'protocol' | 'unavailable' | 'context' | 'profile' | 'roots') { super(`WSL Linux preflight refused: ${reason}`); this.name = 'WslLinuxPreflightError'; }
}
const rejectLinux = (reason: WslLinuxPreflightError['reason']): never => { throw new WslLinuxPreflightError(reason); };
const text = { type: 'string', minLength: 1, maxLength: 4096, pattern: '^[^\\u0000-\\u001f\\u007f]+$' };
const decimal = { type: 'string', minLength: 1, maxLength: 20, pattern: '^(0|[1-9][0-9]*)$' };
const uuid = { type: 'string', minLength: 36, maxLength: 36, pattern: '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' };
const capabilities = Object.fromEntries(['socket','peerCredentials','peerPidfd','flock','rename','fileFsync','directoryFsync','noFollow','pidfd','signalZero','subreaper'].map(k => [k, { const: true }]));
const rootProperties = { role: { enum: ['state','runtime','source','build','fixture'] }, path: text, existingPath: text, exists: { type: 'boolean' },
 device: decimal, inode: decimal, mountId: decimal, filesystemType: { const: 'ext4' }, filesystemUuid: uuid, mountTarget: text, mountRoot: text,
 options: { type: 'array', minItems: 1, maxItems: 64, uniqueItems: true, items: { type: 'string', minLength: 1, maxLength: 256 } } };
const linuxProperties = { version: { const: 1 }, phase: { const: 'observed' }, presence: { const: 'wsl' },
 uid: { type: 'integer', minimum: 1, maximum: 4294967294 }, gid: { type: 'integer', minimum: 1, maximum: 4294967294 }, user: text, home: text, bootId: uuid,
 kernelRelease: text, kernelVersion: text, linuxArch: { const: 'x64' }, glibcVersion: text, distributionRelease: text,
 hostBuild: text, hostArch: { const: 'x64' }, wslVersion: text, wslExecutableVersion: text, registrationIdentity: text, windowsOwnerSid: text, distributionName: text, profile: text,
 roots: { type: 'array', minItems: 5, maxItems: 5, items: { type: 'object', additionalProperties: false, required: Object.keys(rootProperties), properties: rootProperties } },
 capabilities: { type: 'object', additionalProperties: false, required: Object.keys(capabilities), properties: capabilities }, fixtureClosed: { const: true } };
const validateLinux = new Ajv({ strict: true, coerceTypes: false, useDefaults: false, removeAdditional: false }).compile({ type: 'object', additionalProperties: false, required: Object.keys(linuxProperties), properties: linuxProperties });
export interface WslLinuxProfileV1 {
 readonly profile: string;
 readonly hostBuild: string;
 readonly wslVersion: string;
 readonly wslExecutableVersion: string;
 readonly kernelRelease: string;
 readonly kernelVersion: string;
 readonly distributionRelease: string;
 readonly glibcVersion: string;
}
const profileKeys = ['profile','hostBuild','wslVersion','wslExecutableVersion','kernelRelease','kernelVersion','distributionRelease','glibcVersion'];
const validateExpected = new Ajv({ strict: true }).compile({ type: 'object', additionalProperties: false, required: ['profile','roots'], properties: {
 profile: { type: 'object', additionalProperties: false, required: profileKeys, properties: Object.fromEntries(profileKeys.map(k => [k, text])) },
 roots: { type: 'object', additionalProperties: false, required: ['state','runtime','source','build','fixture'], properties: Object.fromEntries(['state','runtime','source','build','fixture'].map(k => [k,text])) },
} });
function canonicalAbsolute(path: string): boolean {
 return path.startsWith('/') && path !== '/' && !path.endsWith('/') && !path.includes('//') && path.split('/').every(p => p !== '.' && p !== '..');
}
/** Data-only decoding. `profile` comes from authenticated installer policy, never
 * from the wire itself. A decoded observation is NOT an execution capability. */
export function decodeWslLinuxObservation(input: string | Uint8Array, selection: WslSelectionV1, profile: WslLinuxProfileV1,
 roots: Readonly<Record<WslRootRole, string>>): WslLinuxObservationV1 {
 const expected = parseWslJson(canonicalJson({ profile, roots }), 65536);
 if (!validateExpected(expected)) return rejectLinux('profile');
 const value = parseWslJson(input, 32768);
 if (value && typeof value === 'object' && 'phase' in value && (value.phase === 'unavailable' || value.phase === 'refused')) return rejectLinux('unavailable');
 if (!validateLinux(value)) return rejectLinux('protocol');
 const v = value as unknown as WslLinuxObservationV1;
 if (v.uid !== selection.linuxUid || v.user !== selection.linuxUser || v.home !== selection.linuxHome
  || v.windowsOwnerSid !== selection.windowsOwnerSid || v.distributionName !== selection.distributionName || v.registrationIdentity !== selection.registrationIdentity) return rejectLinux('context');
 if (!/microsoft-standard-WSL2$/.test(v.kernelRelease) || Object.entries(profile).some(([key, expected]) => v[key as keyof WslLinuxProfileV1] !== expected)) return rejectLinux('profile');
 if (!canonicalAbsolute(v.home) || new Set(v.roots.map(r => r.role)).size !== 5) return rejectLinux('roots');
 for (const r of v.roots) {
  if (!canonicalAbsolute(r.path) || r.path !== roots[r.role] || !canonicalAbsolute(r.existingPath)
   || (r.exists ? r.path !== r.existingPath : !r.path.startsWith(r.existingPath+'/'))
   || !r.options.includes('rw') || r.options.includes('ro') || r.mountRoot !== '/' || r.mountTarget !== '/') return rejectLinux('roots');
 }
 if (!v.roots.find(r => r.role === 'fixture')?.exists || v.roots.some(r => r.filesystemUuid === '00000000-0000-0000-0000-000000000000') || new Set(v.roots.map(r => r.filesystemUuid)).size !== 1) return rejectLinux('roots');
 return parseWslJson(canonicalJson(v), 32768) as WslLinuxObservationV1;
}
