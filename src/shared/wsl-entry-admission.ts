/* Copyright (c) Procix Software India. Licensed under the MIT License. */
import { AsyncLocalStorage } from 'node:async_hooks';
import { constants, lstatSync, openSync, closeSync, readFileSync, fstatSync, realpathSync } from 'node:fs';
import { createPublicKey, createHash, verify, constants as cryptoConstants } from 'node:crypto';
import { isAbsolute, join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { observeWslPresence } from './wsl-environment.js';
import { WslAdmissionVerifier } from './wsl-runtime-admission.js';
import type { WslAdmissionRequest, WslApplicationOperation } from './wsl-runtime-admission.js';
import type { OwnedToolchain } from './owned-node-runtime.js';
import { parseWslJson } from './wsl-codec.js';
import { canonicalJson } from '../design/corpus/canonical.js';
import { wslEntryPathContext, installWslApplicationPathOwner } from './wsl-entry-context.js';
export { WslAdmissionVerifier, wslAuthoritySigningBytes } from './wsl-runtime-admission.js';
export { WslAdmissionFloorStore } from './wsl-floor-store.js';
export { WslLinuxAnchorStore } from './wsl-enrollment.js';
export { WslHostProfileStore } from './wsl-host-profiles.js';
export { openWslBootstrapFloors } from './wsl-bootstrap-floors.js';
export { decodeWslHostProbeData } from './wsl-host-observation.js';
export { wslBootstrapAdmissionPolicy, wslBootstrapEnvironmentInput } from './wsl-bootstrap-policy.js';
export { fingerprintWslEnvironmentV1, fingerprintWslExecutionV1 } from './wsl-evidence.js';
export { canonicalJson } from '../design/corpus/canonical.js';

declare const __INSRC_WSL_ENTRY_INSTALLER_PUBLIC_KEY__: string;
declare const __INSRC_WSL_ENTRY_PAYLOAD_DIGEST__: string;
const installerKey = typeof __INSRC_WSL_ENTRY_INSTALLER_PUBLIC_KEY__ === 'string' ? __INSRC_WSL_ENTRY_INSTALLER_PUBLIC_KEY__ : '';
const payloadDigest = typeof __INSRC_WSL_ENTRY_PAYLOAD_DIGEST__ === 'string' ? __INSRC_WSL_ENTRY_PAYLOAD_DIGEST__ : '';

type ApplicationRequest = Extract<WslAdmissionRequest, { role: 'qualification' | 'production' }>;
type RecoveryRequest = Extract<WslAdmissionRequest, { role: 'installer' }> & { readonly operation: 'recovery' };
type EntryRequest = ApplicationRequest | RecoveryRequest;
export interface WslEntryScope {
 readonly installations: readonly { readonly root: string; readonly runtime: string; readonly toolchain: OwnedToolchain }[];
 readonly stateRoot: string;
}
const admitted = new WeakSet<WslEntryLease>();
const current = new AsyncLocalStorage<WslEntryLease>();
let application: WslEntryLease | undefined;
function nativeApplication(presence: ReturnType<typeof observeWslPresence>): boolean {
 if (presence === 'native-linux') return true;
 if (presence !== 'other-platform') return false;
 if (process.platform === 'darwin') return true;
 throw new Error('Unsupported native backend platform; Windows applications must run within WSL');
}

/** In-process trusted owner composition. No wire boolean, environment variable
 * or serialized admission reference can create this lease. The fixed packaged
 * owner supplies actual live/artifact verification through the existing sc2
 * verifier. Installer recovery is distinct from application admission. */
export class WslEntryLease {
 private closed = false;
 private constructor(private readonly verifier: WslAdmissionVerifier,
  private readonly request: EntryRequest, readonly scope: WslEntryScope,
  private readonly closeOwner: () => Promise<void>, private readonly bootId: string) {}
 static async open(verifier: WslAdmissionVerifier, request: ApplicationRequest,
  scope: WslEntryScope, closeOwner: () => Promise<void>): Promise<WslEntryLease> {
  if (!['qualification','production'].includes(request.role)) throw new Error('WSL application entry owner required');
  return WslEntryLease.openOwned(verifier,request,scope,closeOwner);
 }
 static async openRecovery(verifier: WslAdmissionVerifier, request: RecoveryRequest,
  scope: WslEntryScope, closeOwner: () => Promise<void>): Promise<WslEntryLease> {
  if (request.role !== 'installer' || request.operation !== 'recovery') throw new Error('Independent WSL installer recovery authority required');
  return WslEntryLease.openOwned(verifier,request,scope,closeOwner);
 }
 private static async openOwned(verifier: WslAdmissionVerifier, request: EntryRequest,
  scope: WslEntryScope, closeOwner: () => Promise<void>): Promise<WslEntryLease> {
  if (!(verifier instanceof WslAdmissionVerifier)
   || request.context.kind !== 'enrolled' || scope.stateRoot !== request.context.binding.stateRoot
   || !isAbsolute(scope.stateRoot) || realpathSync(scope.stateRoot) !== scope.stateRoot
   || scope.installations.length === 0 || scope.installations.length > 16
   || new Set(scope.installations.map(value => value.root)).size !== scope.installations.length
   || scope.installations.some(value => !isAbsolute(value.root) || realpathSync(value.root) !== value.root
    || !isAbsolute(value.runtime) || !isAbsolute(value.toolchain.node) || !isAbsolute(value.toolchain.npm)
    || realpathSync(value.runtime) !== value.runtime || realpathSync(value.toolchain.node) !== value.toolchain.node || realpathSync(value.toolchain.npm) !== value.toolchain.npm
    || !value.toolchain.identity.startsWith('22.22.1:linux-x64:'))) throw new Error('WSL application entry owner required');
  const retained: EntryRequest = structuredClone(request);
  const owned: WslEntryScope = Object.freeze({ installations: Object.freeze(scope.installations.map(value => Object.freeze({ ...value, toolchain: Object.freeze({ ...value.toolchain }) }))), stateRoot: scope.stateRoot });
  const decision = await verifier.verify(retained);
  const lease = new WslEntryLease(verifier, retained, owned, closeOwner, decision.bootId); admitted.add(lease); return lease;
 }
 get role(): EntryRequest['role'] { return this.request.role; }
 get operation(): EntryRequest['operation'] { return this.request.operation; }
 async recheck(root: string, stateRoot = this.scope.stateRoot): Promise<void> {
  if (!admitted.has(this) || this.closed || !this.scope.installations.some(value => value.root === realpathSync(root))
   || stateRoot !== this.scope.stateRoot) throw new Error('WSL entry context differs from its owned installation');
  const decision = await this.verifier.verify(this.request);
  if (decision.bootId !== this.bootId) throw new Error('WSL boot changed; open a fresh entry owner');
 }
 installation(root: string): WslEntryScope['installations'][number] {
  const found = this.scope.installations.find(value => value.root === realpathSync(root));
  if (!admitted.has(this) || this.closed || !found) throw new Error('WSL runtime is outside its owned entry');
  return found;
 }
 async run<T>(root: string, action: () => Promise<T>): Promise<T> {
  await this.recheck(root);
  return current.run(this, () => wslEntryPathContext.run(() => {
   if (!admitted.has(this) || this.closed) throw new Error('WSL entry paths outlived their owner');
   return { stateRoot: this.scope.stateRoot, qualification: this.role !== 'production' };
  }, action));
 }
 async close(): Promise<void> {
  if (!admitted.has(this) || this.closed) throw new Error('WSL entry owner already closed');
  this.closed = true; admitted.delete(this); await this.closeOwner();
 }
}

/** Must precede source absence checks and bootstrap/toolchain fallback. An
 * application is admitted by the retained owner, never by MODE=bootstrap. */
export async function requireWslEntry(installationRoot: string | undefined, stateRoot: string): Promise<OwnedToolchain | undefined> {
 const presence = observeWslPresence();
 if (nativeApplication(presence)) return undefined;
 const lease = current.getStore() ?? application;
 if (!lease || !admitted.has(lease)) throw new Error('WSL application entry is unqualified: authenticated enrolled owner required before fallback');
 if (lease.role === 'installer') throw new Error('Installer recovery cannot admit application routing or execution');
 const root = installationRoot ?? lease.scope.installations[0]!.root;
 await lease.recheck(root, stateRoot); return lease.installation(root).toolchain;
}

/** Only the fixed recovery program can use its already verified bootstrap
 * toolchain. Source signatures still authorize checkout/hooks. New candidate
 * native probes use their own application admission in a separate entry. */
export async function requireWslToolchain(installationRoot: string, stateRoot: string): Promise<OwnedToolchain | undefined> {
 if (nativeApplication(observeWslPresence())) return undefined;
 const lease = current.getStore();
 if (!lease || lease.role !== 'installer') return requireWslEntry(installationRoot,stateRoot);
 await lease.recheck(installationRoot,stateRoot);
 return lease.installation(installationRoot).toolchain;
}

/** Bound metadata/temporary paths, never a source selector or store grant. */
export async function requireWslRecoveryState(stateRoot: string | undefined, path?: string): Promise<void> {
 if (nativeApplication(observeWslPresence())) return;
 const lease = current.getStore();
 if (!lease || lease.role !== 'installer' || !admitted.has(lease)) throw new Error('Independent WSL installer recovery authority required');
 const boundState = stateRoot ?? lease.scope.stateRoot;
 await lease.recheck(lease.scope.installations[0]!.root,boundState);
 if (path !== undefined) {
  const actual = realpathSync(path);
  if (![boundState,...lease.scope.installations.map(value=>value.root)].some(root=>actual===root || actual.startsWith(root+'/'))) throw new Error('Recovery path is outside its bound namespace');
 }
}

function regular(path: string, limit: number): Buffer {
 const fd = openSync(path, constants.O_RDONLY | constants.O_NOFOLLOW | constants.O_NONBLOCK);
 try {
  const before = fstatSync(fd, { bigint: true });
  if (!before.isFile() || before.size > BigInt(limit) || (before.mode & 0o022n)) throw new Error('Unsafe WSL entry asset');
  const bytes = readFileSync(fd), after = fstatSync(fd, { bigint: true }), named = lstatSync(path, { bigint: true });
  if (bytes.length !== Number(before.size) || before.dev !== named.dev || before.ino !== named.ino
   || before.mtimeNs !== after.mtimeNs || before.ctimeNs !== after.ctimeNs) throw new Error('Changed WSL entry asset');
  return bytes;
 } finally { closeSync(fd); }
}

/** Independent installer code authentication only. It cannot mint application
 * admission: the authenticated factory must still return a genuine sc2 lease. */
async function openInstalledOwner(root: string, operation: WslApplicationOperation | 'recovery'): Promise<WslEntryLease> {
 if (!installerKey || !payloadDigest || realpathSync(root) !== root) throw new Error('Authenticated WSL installed owner is unavailable');
 const assets = join(root, 'out/wsl-owner'), wire = regular(join(assets, 'assets.v1.json'), 1024 * 1024);
 const key = createPublicKey({ key: Buffer.from(installerKey, 'base64'), format: 'der', type: 'spki' });
 if (key.asymmetricKeyType !== 'rsa' || (key.asymmetricKeyDetails?.modulusLength ?? 0) < 3072
  || !verify('sha256', Buffer.concat([Buffer.from('insrc.wsl.entry-assets.v1\0'), wire]),
   { key, padding: cryptoConstants.RSA_PKCS1_PADDING }, regular(join(assets, 'assets.v1.sig'), 1024))) throw new Error('WSL entry code signature invalid');
 const manifest = parseWslJson(wire, 1024 * 1024) as { version?: unknown; domain?: unknown; files?: unknown; runtime?: unknown };
 if (canonicalJson(manifest, 1024 * 1024) !== wire.toString('utf8') || manifest.version !== 1 || manifest.domain !== 'wsl-entry-assets-v1'
  || !Array.isArray(manifest.files) || manifest.files.length > 10000) throw new Error('Invalid WSL entry asset manifest');
 if (Object.keys(manifest).sort().join(',') !== 'domain,files,runtime,version'
  || createHash('sha256').update(canonicalJson({files:manifest.files.filter((entry: {path?:unknown})=>entry.path!=='out/shared/wsl-entry-admission.js'),runtime:manifest.runtime},1024*1024)).digest('hex') !== payloadDigest) throw new Error('WSL entry owner differs from its fixed code policy');
 const seen = new Set<string>();
 for (const entry of manifest.files as { path: string; sha256: string }[]) {
  if (typeof entry.path !== 'string' || !entry.path.split('/').every(part => part && part !== '.' && part !== '..')
   || entry.path.startsWith('/') || /[\\\x00-\x1f\x7f]/.test(entry.path) || seen.has(entry.path)) throw new Error('Invalid WSL entry asset path');
  seen.add(entry.path); const path = join(root, entry.path);
  if (realpathSync(path) !== path || createHash('sha256').update(regular(path, 64 * 1024 * 1024)).digest('hex') !== entry.sha256) throw new Error('Changed WSL entry owner bytes');
 }
 if (!seen.has('out/wsl-owner/factory.mjs') || !seen.has('out/shared/wsl-entry-admission.js')) throw new Error('Incomplete WSL entry code inventory');
 const runtime = manifest.runtime as { executables?: { path: string; sha256: string }[] };
 const executable = runtime?.executables?.find(value => value.path === realpathSync(process.execPath));
 if (!executable || createHash('sha256').update(regular(executable.path, 268435456)).digest('hex') !== executable.sha256) throw new Error('WSL entry requires its authenticated owned Node before loading the owner');
 const factory = await import(pathToFileURL(join(assets, 'factory.mjs')).href) as { open: (operation: string, root: string) => Promise<unknown> };
 const lease = await factory.open(operation, root);
 if (!(lease instanceof WslEntryLease) || !admitted.has(lease)) throw new Error('WSL entry factory did not return a genuine owner');
 try {
  if (lease.operation !== operation) throw new Error('WSL entry owner returned a different application operation');
  await lease.recheck(root); return lease;
 } catch (error) { await lease.close(); throw error; }
}

export async function openInstalledWslEntry(root: string, operation: WslApplicationOperation): Promise<WslEntryLease> {
 const lease = await openInstalledOwner(root,operation);
 if (lease.role === 'installer') { await lease.close(); throw new Error('Installer recovery cannot admit application execution'); }
 return lease;
}

export async function withInstalledWslRecovery<T>(root: string, action: () => Promise<T>): Promise<T> {
 if (nativeApplication(observeWslPresence())) return action();
 const lease = await openInstalledOwner(root,'recovery');
 try {
  if (lease.role !== 'installer' || lease.operation !== 'recovery') throw new Error('Independent WSL installer recovery authority required');
  if (realpathSync(process.execPath) !== lease.installation(root).runtime) throw new Error('WSL recovery is running a different owned runtime');
  return await lease.run(root,action);
 } finally { await lease.close(); }
}

export async function withInstalledWslEntry<T>(root: string, operation: WslApplicationOperation, action: () => Promise<T>): Promise<T> {
 const presence = observeWslPresence();
 if (nativeApplication(presence)) return action();
 const lease = await openInstalledWslEntry(root, operation);
 try {
  if (realpathSync(process.execPath) !== lease.installation(root).runtime) throw new Error('WSL application is running a different owned runtime');
  return await lease.run(root, action);
 } finally { await lease.close(); }
}

/** The installed application keeps its in-process admission through callbacks
 * and pre-existing Node ports. It is not a process supervisor or an external
 * ownership grant. Native startup remains the original dynamic body import.
 * Healthy natural completion closes pins; existing fatal/SIGKILL paths retain
 * their kernel-only exit semantics and never gain a native exit hook. */
export async function runInstalledWslApplication(root: string, operation: WslApplicationOperation, loadBody: () => Promise<unknown>): Promise<void> {
 const presence = observeWslPresence();
 if (nativeApplication(presence)) { await loadBody(); return; }
 const lease = await openInstalledWslEntry(root, operation);
 let removePaths = (): void => {}, closing: Promise<void> | undefined;
 const close = (): Promise<void> => closing ??= (async () => {
  process.off('beforeExit', beforeExit);
  if (application === lease) application = undefined;
  removePaths(); await lease.close();
 })();
 const beforeExit = (): void => { void close().catch(error => {
  process.stderr.write(`WSL entry closure unavailable: ${String(error instanceof Error ? error.message : error).slice(0, 2048)}\n`);
  process.exitCode = 2;
 }); };
 try {
  if (realpathSync(process.execPath) !== lease.installation(root).runtime) throw new Error('WSL application is running a different owned runtime');
  if (application) throw new Error('WSL application entry already installed');
  application = lease;
  removePaths = installWslApplicationPathOwner(() => {
   if (!admitted.has(lease)) throw new Error('WSL application paths outlived their entry');
   return { stateRoot: lease.scope.stateRoot, qualification: lease.role === 'qualification' };
  });
  process.once('beforeExit', beforeExit);
  await lease.run(root, loadBody);
 } catch (error) { await close(); throw error; }
}

/** Called only while importing the application body after entry admission.
 * Native Linux/macOS retain their existing layout; qualified WSL state comes
 * from the live binding rather than an environment-selected alternate home. */
export function wslEntryPaths(): { stateRoot: string; qualification: boolean } | undefined {
 const presence = observeWslPresence();
 if (nativeApplication(presence)) return undefined;
 const lease = current.getStore() ?? application;
 if (!lease || !admitted.has(lease)) throw new Error('WSL application paths require entry admission');
 return { stateRoot: lease.scope.stateRoot, qualification: lease.role !== 'production' };
}
