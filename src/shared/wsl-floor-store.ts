/* Copyright (c) Procix Software India. Licensed under the MIT License. */
import { randomUUID } from 'node:crypto';
import { closeSync, constants, fstatSync, fsyncSync, lstatSync, openSync, readFileSync, readdirSync, realpathSync, renameSync, unlinkSync, writeFileSync } from 'node:fs';
import { isAbsolute } from 'node:path';
import { acquireRunFileGuard } from './daemon-run-files.js';
import { parseWslJson } from './wsl-codec.js';
import { canonicalJson } from '../design/corpus/canonical.js';

export type WslAuthorityLane = 'source' | 'managed';
export type WslAuthorityRole = 'installer' | 'qualification' | 'production';
export const WSL_AUTHORITY_ROLES: readonly WslAuthorityRole[] = Object.freeze(['installer', 'qualification', 'production']);
export interface WslRoleFloor {
 readonly sequence: number;
 readonly minimumSequence: number;
 readonly envelopeDigest: string | null;
}
export interface WslAdmissionFloorV1 {
 readonly version: 1;
 readonly domain: 'wsl-admission-floor-v1';
 readonly lane: WslAuthorityLane;
 readonly authorityId: string;
 readonly trustEpoch: number;
 readonly trustDigest: string | null;
 readonly observedAt: number;
 readonly revokedKeyIds: readonly string[];
 readonly roles: Readonly<Record<WslAuthorityRole, WslRoleFloor>>;
}
export interface WslFloorAccess {
 read(): WslAdmissionFloorV1;
 advance(value: WslAdmissionFloorV1): void;
}
const digest = (v: unknown): v is string => typeof v === 'string' && /^[a-f0-9]{64}(?![\s\S])/.test(v);
const integer = (v: unknown): v is number => typeof v === 'number' && Number.isSafeInteger(v) && v >= 0;
function record(v: unknown, keys: readonly string[]): Record<string, unknown> {
 if (!v || typeof v !== 'object' || Array.isArray(v) || Object.keys(v).length !== keys.length
  || !keys.every(k => Object.hasOwn(v, k))) throw new Error('Invalid WSL floor record');
 return v as Record<string, unknown>;
}
function readFloor(input: unknown): WslAdmissionFloorV1 {
 const v = record(input, ['version', 'domain', 'lane', 'authorityId', 'trustEpoch', 'trustDigest', 'observedAt', 'revokedKeyIds', 'roles']);
 if (v['version'] !== 1 || v['domain'] !== 'wsl-admission-floor-v1'
  || (typeof v['lane'] !== 'string' || !['source', 'managed'].includes(v['lane'])) || !digest(v['authorityId'])
  || !integer(v['trustEpoch']) || !integer(v['observedAt'])
  || (v['trustEpoch'] === 0 ? v['trustDigest'] !== null : !digest(v['trustDigest']))) throw new Error('Invalid WSL floor identity');
 if (!Array.isArray(v['revokedKeyIds']) || v['revokedKeyIds'].length > 512 || v['revokedKeyIds'].some(k => typeof k !== 'string' || !/^[a-zA-Z0-9][a-zA-Z0-9._-]{0,127}(?![\s\S])/.test(k)) || new Set(v['revokedKeyIds']).size !== v['revokedKeyIds'].length) throw new Error('Invalid WSL revocation floor');
 const roles = record(v['roles'], WSL_AUTHORITY_ROLES);
 for (const role of WSL_AUTHORITY_ROLES) {
  const r = record(roles[role], ['sequence', 'minimumSequence', 'envelopeDigest']);
  if (!integer(r['sequence']) || !integer(r['minimumSequence']) || (r['sequence'] === 0 ? r['envelopeDigest'] !== null : !digest(r['envelopeDigest']))) throw new Error('Invalid WSL role floor');
 }
 if (v['trustEpoch'] === 0 ? v['observedAt'] !== 0 || v['revokedKeyIds'].length !== 0
  || Object.values(roles).some(r => (r as Record<string, unknown>)['sequence'] !== 0 || (r as Record<string, unknown>)['minimumSequence'] !== 0)
  : v['observedAt'] === 0) throw new Error('Inconsistent WSL floor initialization');
 return input as WslAdmissionFloorV1;
}
function assertAdvance(prior: WslAdmissionFloorV1, next: WslAdmissionFloorV1): void {
 if (next.lane !== prior.lane || next.authorityId !== prior.authorityId || next.trustEpoch < prior.trustEpoch
  || next.observedAt < prior.observedAt || (next.trustEpoch === prior.trustEpoch && next.trustDigest !== prior.trustDigest)) {
  throw new Error('WSL authority floor rollback or equivocation');
 }
 if (prior.revokedKeyIds.some(k => !next.revokedKeyIds.includes(k))) throw new Error('WSL revocation rollback');
 for (const role of WSL_AUTHORITY_ROLES) {
  const a = prior.roles[role], b = next.roles[role];
  if (b.minimumSequence < a.minimumSequence || b.sequence < a.sequence || (b.sequence === a.sequence && b.envelopeDigest !== a.envelopeDigest)) {
   throw new Error('WSL role sequence rollback or equivocation');
  }
 }
}

/**
 * A separate Linux-only private floor directory. No native Linux/Darwin floor
 * format is read or written. The bootstrap owner creates this directory only
 * for a new authenticated anchor; admission never recreates missing state.
 */
export class WslAdmissionFloorStore {
 constructor(readonly root: string, readonly lane: WslAuthorityLane, readonly authorityId: string,
  private readonly fault?: ((point: 'after-intent' | 'after-publication') => void) | undefined) {
  if (process.platform !== 'linux' || !isAbsolute(root) || !['source', 'managed'].includes(lane) || !digest(authorityId)) {
   throw new Error('Invalid WSL floor location');
  }
 }

 /** Explicit new-anchor initialization, never called on a read/admission failure. */
 initializeNew(): void {
  this.pinned((dir, assertPinned) => {
   if (readdirSync(dir).length !== 0) throw new Error('WSL floor initialization requires a new empty private directory');
   const path = `${dir}/floor.json`;
   const floor: WslAdmissionFloorV1 = { version: 1, domain: 'wsl-admission-floor-v1', lane: this.lane,
    authorityId: this.authorityId, trustEpoch: 0, trustDigest: null, observedAt: 0, revokedKeyIds: [],
    roles: { installer: { sequence: 0, minimumSequence: 0, envelopeDigest: null }, qualification: { sequence: 0, minimumSequence: 0, envelopeDigest: null },
     production: { sequence: 0, minimumSequence: 0, envelopeDigest: null } } };
   const fd = openSync(path, constants.O_WRONLY | constants.O_CREAT | constants.O_EXCL | constants.O_NOFOLLOW, 0o600);
   try { writeFileSync(fd, canonicalJson(floor)); fsyncSync(fd); } finally { closeSync(fd); }
   assertPinned();
  }, true);
 }

 async exclusive<T>(work: (access: WslFloorAccess) => Promise<T>): Promise<T> {
  // The descriptor remains retained across awaits; root publication is checked
  // before and after each durable operation and before returning an admission.
  const pin = this.openPin();
  let guard: ReturnType<typeof acquireRunFileGuard> | undefined;
  try {
   // Preserve dead-owner evidence inside this private floor namespace. The
   // pre-application installer must never append to a user's daemon log merely
   // because it reuses the guard primitive; native app callers keep its default.
   guard = acquireRunFileGuard(`${this.root}/guard`, undefined, undefined, undefined, () => {});
   pin.assertPinned();
   for (const name of readdirSync(pin.dir)) {
    if (name === 'pending.json' || name === 'next.json') throw new Error('WSL floor publication requires recovery');
    if (name !== 'floor.json' && name !== 'guard' && !name.startsWith('guard.quarantine-')) throw new Error('Unknown WSL floor state');
   }
   const read = (): WslAdmissionFloorV1 => {
    pin.assertPinned();
    const fd = openSync(`${pin.dir}/floor.json`, constants.O_RDONLY | constants.O_NOFOLLOW | constants.O_NONBLOCK);
    try {
     const s = fstatSync(fd);
     if (!s.isFile() || s.uid !== process.getuid!() || s.nlink !== 1 || (s.mode & 0o077) || s.size < 1 || s.size > 65536) throw new Error('Unsafe WSL floor file');
     const value = readFloor(parseWslJson(readFileSync(fd)));
     if (value.lane !== this.lane || value.authorityId !== this.authorityId) throw new Error('Foreign WSL floor');
     return value;
    } finally { closeSync(fd); }
   };
   read(); // Missing/corrupt state refuses before invoking the authority reader.
   const advance = (input: WslAdmissionFloorV1): void => {
    const value = readFloor(parseWslJson(canonicalJson(input)));
    assertAdvance(read(), value);
    const bytes = canonicalJson(value);
    const write = (name: string, body: string) => {
     const fd = openSync(`${pin.dir}/${name}`, constants.O_WRONLY | constants.O_CREAT | constants.O_EXCL | constants.O_NOFOLLOW, 0o600);
     try { writeFileSync(fd, body); fsyncSync(fd); } finally { closeSync(fd); }
    };
    write('pending.json', canonicalJson({ version: 1, id: randomUUID(), next: value }));
    fsyncSync(pin.fd); pin.assertPinned(); this.fault?.('after-intent');
    write('next.json', bytes);
    pin.assertPinned(); renameSync(`${pin.dir}/next.json`, `${pin.dir}/floor.json`);
    fsyncSync(pin.fd); pin.assertPinned(); this.fault?.('after-publication');
    unlinkSync(`${pin.dir}/pending.json`); fsyncSync(pin.fd); pin.assertPinned();
   };
   const result = await work({ read, advance });
   pin.assertPinned();
   return result;
  } finally { try { guard?.release(); } finally { closeSync(pin.fd); } }
 }

 private pinned(work: (dir: string, assertPinned: () => void) => void, sync: boolean): void {
  const pin = this.openPin();
  try { work(pin.dir, pin.assertPinned); if (sync) fsyncSync(pin.fd); pin.assertPinned(); }
  finally { closeSync(pin.fd); }
 }
 private openPin(): { fd: number; dir: string; assertPinned: () => void } {
  if (realpathSync(this.root) !== this.root) throw new Error('Noncanonical WSL floor root');
  const fd = openSync(this.root, constants.O_RDONLY | constants.O_DIRECTORY | constants.O_NOFOLLOW);
  const original = fstatSync(fd);
  const assertPinned = () => {
   const current = lstatSync(this.root);
   if (!current.isDirectory() || current.isSymbolicLink() || current.dev !== original.dev || current.ino !== original.ino
    || current.uid !== process.getuid!() || (current.mode & 0o077) || realpathSync(this.root) !== this.root) throw new Error('Unsafe or replaced WSL floor root');
  };
  try { assertPinned(); return { fd, dir: `/proc/self/fd/${fd}`, assertPinned }; }
  catch (error) { closeSync(fd); throw error; }
 }
}
