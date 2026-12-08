/* Copyright (c) Procix Software India. Licensed under the MIT License. */
import { createHash, createPublicKey } from 'node:crypto';
import { join } from 'node:path';
import { canonicalJson } from '../design/corpus/canonical.js';
import nodePolicy from '../assets/node-runtime-policy.json' with { type: 'json' };
import { decodeWslV1, parseWslJson } from './wsl-codec.js';
import { WSL_AUTHORITY_ROLES } from './wsl-floor-store.js';
import { wslBootstrapRecord, WslBootstrapProtocolError } from './wsl-bootstrap-protocol.js';
import type { WslLinuxProfileV1, WslRootRole, WslSelectionV1 } from './wsl-environment.js';
import type { WslHostProbeData } from './wsl-host-observation.js';
import type { WslEnvironmentInputV1 } from './wsl-evidence.js';
import type { WslEnrollmentIntentV1 } from './wsl-enrollment.js';
import type { WslAuthorityLane } from './wsl-floor-store.js';
import { enrollmentPath } from './wsl-enrollment-files.js';

export const WSL_BOOTSTRAP_CACHE_NAME = '.insrc-wsl-bootstrap-v1';
export const WSL_BOOTSTRAP_NODE_VERSION = '22.22.1';
export const WSL_BOOTSTRAP_NODE_ARCHIVE = 'node-v22.22.1-linux-x64.tar.gz';
export const WSL_BOOTSTRAP_NODE_SHA256 = nodePolicy.targets['linux-x64'].sha256;
export const WSL_BOOTSTRAP_ENVIRONMENT_ASSETS = Object.freeze([
 'wsl-linux-bootstrap.py', 'wsl-linux-bootstrap.tar.gz', WSL_BOOTSTRAP_NODE_ARCHIVE, 'wsl-linux-files.v1.json',
]);
export const WSL_BOOTSTRAP_STORAGE_POLICY = Object.freeze({
 version: 1, domain: 'wsl-s1-bootstrap-storage-v1', filesystem: 'ext4',
 cache: WSL_BOOTSTRAP_CACHE_NAME, productionState: '.insrc', qualificationState: 'qualification/<enrollment-uuid>/state',
});
export interface WslBootstrapPolicyV1 {
 readonly version: 1;
 readonly domain: 'wsl-s1-bootstrap-policy-v1';
 readonly lane: WslAuthorityLane;
 readonly rootPublicKey: string;
 readonly installerPublicKey: string;
 readonly linuxProfile: WslLinuxProfileV1;
 readonly sourceActorSha256: string;
 readonly contextProbeSha256: string;
 readonly inputsDigest: string;
 readonly nodeArchiveSha256: string;
}
export const wslBootstrapDigest = (bytes: string | Uint8Array): string => createHash('sha256').update(bytes).digest('hex');
export function wslBootstrapRequire(condition: unknown): asserts condition {
 if (!condition) throw new WslBootstrapProtocolError();
}
function publicKey(wire: unknown, type: 'rsa' | 'ed25519'): void {
 wslBootstrapRequire(typeof wire === 'string' && wire.length < 4096);
 const bytes = Buffer.from(wire, 'base64');
 wslBootstrapRequire(bytes.toString('base64') === wire);
 const key = createPublicKey({ key: bytes, format: 'der', type: 'spki' });
 wslBootstrapRequire(key.type === 'public' && key.asymmetricKeyType === type);
 if (type === 'rsa') wslBootstrapRequire((key.asymmetricKeyDetails?.modulusLength ?? 0) >= 3072
  && (key.asymmetricKeyDetails?.modulusLength ?? 0) <= 4096 && key.asymmetricKeyDetails?.publicExponent === 65537n);
}
/** Packaged policy only, never a request-selected key, path or enable flag. */
export function decodeWslBootstrapPolicy(input: unknown): WslBootstrapPolicyV1 {
 const value = wslBootstrapRecord(parseWslJson(canonicalJson(input)), [
  'version', 'domain', 'lane', 'rootPublicKey', 'installerPublicKey', 'linuxProfile',
  'sourceActorSha256', 'contextProbeSha256', 'inputsDigest', 'nodeArchiveSha256',
 ]);
 wslBootstrapRequire(value['version'] === 1 && value['domain'] === 'wsl-s1-bootstrap-policy-v1'
  && (value['lane'] === 'source' || value['lane'] === 'managed')
  && nodePolicy.nodeVersion === WSL_BOOTSTRAP_NODE_VERSION && value['nodeArchiveSha256'] === WSL_BOOTSTRAP_NODE_SHA256);
 publicKey(value['rootPublicKey'], 'ed25519'); publicKey(value['installerPublicKey'], 'rsa');
 for (const field of ['sourceActorSha256', 'contextProbeSha256', 'inputsDigest']) {
  const digest = value[field]; wslBootstrapRequire(typeof digest === 'string' && /^[a-f0-9]{64}(?![\s\S])/.test(digest));
 }
 const profile = wslBootstrapRecord(value['linuxProfile'], ['profile', 'hostBuild', 'wslVersion', 'wslExecutableVersion',
  'kernelRelease', 'kernelVersion', 'distributionRelease', 'glibcVersion']);
 for (const text of Object.values(profile)) wslBootstrapRequire(typeof text === 'string' && text.length > 0
  && Buffer.byteLength(text) <= 4096 && !/[\x00-\x1f\x7f]/.test(text));
 wslBootstrapRequire((profile['kernelRelease'] as string).endsWith('microsoft-standard-WSL2'));
 return value as unknown as WslBootstrapPolicyV1;
}
export function wslBootstrapAdmissionPolicy(policy: WslBootstrapPolicyV1): string {
 return canonicalJson({ version: 1, domain: 'wsl-admission-policy-v1', lane: policy.lane,
  authorityId: wslBootstrapDigest(Buffer.from(policy.rootPublicKey, 'base64')), roles: WSL_AUTHORITY_ROLES });
}
/** Pure fingerprint inputs from decoded data, never authentication or a live
 * owner. External test/release issuers can reproduce the same stable subject. */
export function wslBootstrapEnvironmentInput(policy: WslBootstrapPolicyV1, selection: WslSelectionV1, value: WslHostProbeData): WslEnvironmentInputV1 {
 const linux = value.linux, mount = linux.roots[0];
 wslBootstrapRequire(mount && linux.roots.every(root => root.filesystemUuid === mount.filesystemUuid));
 return { version: 1, selection,
  observation: { hostBuild: linux.hostBuild, hostArch: linux.hostArch, wslVersion: linux.wslVersion, distributionMode: 2,
   kernelRelease: linux.kernelRelease, distributionRelease: linux.distributionRelease, bootId: linux.bootId,
   linuxArch: linux.linuxArch, filesystemType: mount.filesystemType, capabilityProfile: linux.profile },
  glibcVersion: linux.glibcVersion, backingIdentity: value.windows.backingFileIdentity, filesystemUuid: mount.filesystemUuid,
  mounts: [{ target: mount.mountTarget, filesystemType: mount.filesystemType, filesystemUuid: mount.filesystemUuid,
   sourceIdentity: value.windows.registrationIdentity, options: mount.options }],
  storagePolicyDigest: wslBootstrapDigest(canonicalJson(WSL_BOOTSTRAP_STORAGE_POLICY)), toolPolicyDigest: policy.inputsDigest };
}
/** Fixed private bootstrap placement; no state/source/executable path is accepted
 * from the public request. Live native owner checks still precede all effects. */
export function wslBootstrapPaths(input: WslEnrollmentIntentV1): {
 readonly cache: string; readonly work: string; readonly runtime: string;
 readonly roots: Readonly<Record<WslRootRole, string>>;
} {
 const intent = decodeWslV1('WslEnrollmentIntentV1', canonicalJson(input));
 const cache = join(intent.selection.linuxHome, WSL_BOOTSTRAP_CACHE_NAME);
 const work = join(cache, intent.installationPurpose === 'qualification' ? 'qualification' : 'preflight', intent.enrollmentId);
 const runtime = join(cache, 'runtime-state', 'runtimes', 'node-v22.22.1-linux-x64', WSL_BOOTSTRAP_NODE_SHA256, 'distribution');
 const paths = { cache, work, runtime, roots: {
  state: intent.installationPurpose === 'production' ? join(intent.selection.linuxHome, '.insrc') : join(work, 'state'),
  runtime, source: join(work, 'source'), build: join(work, 'build'), fixture: join(work, 'fixture'),
 } };
 for (const path of [cache, work, runtime, ...Object.values(paths.roots)]) enrollmentPath(path);
 return parseWslJson(canonicalJson(paths)) as unknown as ReturnType<typeof wslBootstrapPaths>;
}
