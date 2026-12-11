/* Copyright (c) Procix Software India. Licensed under the MIT License. */
import { constants as cryptoConstants, createPublicKey, verify } from 'node:crypto';
import { closeSync, constants, fstatSync, lstatSync, openSync, readFileSync, readdirSync, realpathSync } from 'node:fs';
import { join } from 'node:path';
import { canonicalJson } from '../design/corpus/canonical.js';
import { parseWslJson } from './wsl-codec.js';
import { fingerprintWslTreeV1 } from './wsl-evidence.js';
import type { WslMeasuredEntryV1, WslMeasuredTreeV1 } from './wsl-evidence.js';
import { WSL_BOOTSTRAP_ENVIRONMENT_ASSETS, WSL_BOOTSTRAP_NODE_SHA256, wslBootstrapDigest, wslBootstrapRequire } from './wsl-bootstrap-policy.js';
import type { WslBootstrapPolicyV1 } from './wsl-bootstrap-policy.js';
import { wslBootstrapRecord } from './wsl-bootstrap-protocol.js';

/** Actual bytes and complete enumeration, including modes. No local inventory
 * is trusted without the independent native owner's signed inventory. */
export function measureWslBootstrapTree(root: string): WslMeasuredTreeV1 {
 wslBootstrapRequire(realpathSync(root) === root);
 const entries: WslMeasuredEntryV1[] = [];
 const inspect = (directory: string, prefix: string): void => {
  const fd = openSync(directory, constants.O_RDONLY | constants.O_DIRECTORY | constants.O_NOFOLLOW);
  try {
   const before = fstatSync(fd, { bigint: true });
   wslBootstrapRequire(before.uid === BigInt(process.getuid!()) && (before.mode & 0o077n) === 0n);
   const names = readdirSync(`/proc/self/fd/${fd}`).sort();
   wslBootstrapRequire(names.length <= 512);
   for (const name of names) {
    const path = prefix ? prefix + '/' + name : name, pinned = `/proc/self/fd/${fd}/${name}`;
    const stat = lstatSync(pinned, { bigint: true }), mode = Number(stat.mode & 0o777n);
    wslBootstrapRequire(entries.length < 512 && stat.uid === BigInt(process.getuid!()) && !(mode & 0o077));
    if (stat.isDirectory()) { entries.push({ kind: 'directory', path, mode }); inspect(join(root, path), path); }
    else {
     wslBootstrapRequire(stat.isFile() && stat.nlink === 1n && stat.size <= 8n * 1024n * 1024n);
     const file = openSync(pinned, constants.O_RDONLY | constants.O_NOFOLLOW | constants.O_NONBLOCK);
     try {
      const original = fstatSync(file, { bigint: true }), bytes = readFileSync(file), after = fstatSync(file, { bigint: true });
      wslBootstrapRequire(original.dev === stat.dev && original.ino === stat.ino && original.size === BigInt(bytes.length)
       && original.mtimeNs === after.mtimeNs && original.ctimeNs === after.ctimeNs && original.size === after.size);
      entries.push({ kind: 'file', path, mode, size: bytes.length, digest: wslBootstrapDigest(bytes) });
     } finally { closeSync(file); }
    }
   }
   const named = lstatSync(directory, { bigint: true }), after = fstatSync(fd, { bigint: true });
   wslBootstrapRequire(named.dev === before.dev && named.ino === before.ino && after.mtimeNs === before.mtimeNs
    && after.ctimeNs === before.ctimeNs && canonicalJson(readdirSync(`/proc/self/fd/${fd}`).sort()) === canonicalJson(names));
  } finally { closeSync(fd); }
 };
 inspect(root, '');
 return fingerprintWslTreeV1({ version: 1, rootMode: lstatSync(root).mode & 0o777, entries }).value;
}
function base64(value: unknown, maximum: number): Buffer {
 wslBootstrapRequire(typeof value === 'string' && value.length <= Math.ceil(maximum / 3) * 4);
 const bytes = Buffer.from(value, 'base64');
 wslBootstrapRequire(bytes.length > 0 && bytes.length <= maximum && bytes.toString('base64') === value);
 return bytes;
}
export interface WslBootstrapArtifact {
 readonly bootstrapArtifactDigest: string;
 readonly manifest: WslMeasuredTreeV1;
 readonly inventoryDigest: string;
 readonly files: Readonly<Record<string, { readonly size: number; readonly digest: string }>>;
}
export function verifyWslBootstrapArtifact(input: unknown, policy: WslBootstrapPolicyV1, expectedRoot: string): WslBootstrapArtifact {
 const report = wslBootstrapRecord(input, ['version', 'domain', 'bootstrapArtifactDigest', 'environmentInventoryBase64', 'environmentSignatureBase64', 'files']);
 wslBootstrapRequire(report['version'] === 1 && report['domain'] === 'wsl-s1-artifact-v1'
  && report['bootstrapArtifactDigest'] === expectedRoot && /^[a-f0-9]{64}$/.test(expectedRoot));
 const inventory = base64(report['environmentInventoryBase64'], 16384), signature = base64(report['environmentSignatureBase64'], 1024);
 const key = createPublicKey({ key: Buffer.from(policy.installerPublicKey, 'base64'), format: 'der', type: 'spki' });
 wslBootstrapRequire(verify('sha256', Buffer.concat([Buffer.from('insrc.wsl.environment-inventory.v1\0'), inventory]),
  { key, padding: cryptoConstants.RSA_PKCS1_PADDING }, signature));
 const lines = inventory.toString('ascii').split('\n');
 wslBootstrapRequire(inventory.every(b => b === 10 || b >= 32 && b <= 126) && lines.length === 14
  && lines[0] === 'insrc-wsl-environment-inventory-v1' && lines[1] === 'lane=' + policy.lane
  && lines[2] === 'role=installer' && lines[3] === 'operation=environment-v1' && lines[4] === 'sequence=1'
  && /^baseInventorySha256=[a-f0-9]{64}$/.test(lines[5]!) && lines[6] === 'nodeVersion=22.22.1'
  && lines[7] === 'linuxTarget=linux-x64' && lines[8] === 'nodeArchiveSha256=' + WSL_BOOTSTRAP_NODE_SHA256 && lines[13] === '');
 const files: Record<string, { size: number; digest: string }> = {};
 WSL_BOOTSTRAP_ENVIRONMENT_ASSETS.forEach((name, index) => {
  const fields = lines[index + 9]!.split(' '), size = Number(fields[1]);
  wslBootstrapRequire(fields.length === 3 && fields[0] === name && String(size) === fields[1] && Number.isSafeInteger(size)
   && size > 0 && size <= [262144, 8388608, 167772160, 65536][index]! && /^[a-f0-9]{64}$/.test(fields[2]!));
  files[name] = { size, digest: fields[2]! };
 });
 wslBootstrapRequire(files['node-v22.22.1-linux-x64.tar.gz']!.digest === WSL_BOOTSTRAP_NODE_SHA256);
 const manifestBytes = canonicalJson(report['files'], 65536);
 wslBootstrapRequire(wslBootstrapDigest(manifestBytes) === files['wsl-linux-files.v1.json']!.digest);
 const manifest = fingerprintWslTreeV1(parseWslJson(manifestBytes)).value;
 wslBootstrapRequire(manifest.entries.length <= 512 && manifest.rootMode === 0o700
  && manifest.entries.every(e => (e.kind === 'file' || e.kind === 'directory') && (e.mode === 0o600 || e.mode === 0o700)));
 return { bootstrapArtifactDigest: expectedRoot, manifest, inventoryDigest: wslBootstrapDigest(inventory), files };
}
