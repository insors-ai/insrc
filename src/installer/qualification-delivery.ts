/** A local rendezvous for a single owned qualification phase. Normal delivery
 * keeps using its own registry and HTTPS transport. */
import { request as openRequest } from 'node:http';
import { lstatSync, realpathSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { InstallerError } from './contracts.js';
import type { Target } from './contracts.js';
import type { DownloadResponse, DownloadTransport } from './download.js';
import { BUNDLE_LIMITS, canonicalJson, digest, parseQualificationReleaseContent, parseReleaseDescriptor } from './release-descriptor.js';
import type { BundleDescriptor } from './release-descriptor.js';
import { assertLocalControlRoot } from './location.js';
import { parseReleaseManifest } from './schemas.js';
import { admitQualification, operationTimeBudgets } from './operation-time-budgets.mjs';
import { qualificationDaemonObservationLimit } from './qualification-daemon-timing.js';
import type { QualificationDaemonLaunch, QualificationDaemonObservation } from './qualification-daemon-timing.js';

export const qualificationDeliveryHint = 'INSRC_EXACT_QUALIFICATION';
export const qualificationDeliverySocket = 'qualification.sock';
export const qualificationDeliveryLock = 'qualification.lock';
export interface QualificationDeliveryScope {
  target: Target;
  home: string;
  installationId: string;
  runId: string;
  coordinatorRunId: string;
  actorNonce: string;
  candidateSha256: string;
  scenarioId: 'install-upgrade' | 'native-control';
  mode: 'bundle' | 'dev';
  surface: 'manual' | 'vscode' | 'jetbrains';
  scratch: string;
}
interface Reference { scope: QualificationDeliveryScope; secret: string; daemonSocketIdentity?: string }
type QualificationControlRole = 'bootstrap-publication' | 'terminal' | 'manager' | 'lifetime-wrapper'
  | 'dev-preparation' | 'ollama-service' | 'daemon';
const token = /^[A-Za-z0-9][A-Za-z0-9._-]{0,127}$/;
const sha256 = /^[a-f0-9]{64}$/;
const unavailable = (cause?: unknown) => new InstallerError('admission-unavailable', 'Exact qualification delivery has no matching live owner', { cause });

export function qualificationSocketIdentity(path: string): string {
  const stat = lstatSync(path, { bigint: true });
  if (!stat.isSocket() || stat.uid !== BigInt(process.getuid?.() ?? -1) || (stat.mode & 0o077n) !== 0n) throw unavailable();
  return `${stat.dev}:${stat.ino}:${stat.ctimeNs}`;
}

function ownerDirectory(path: string): boolean {
  const info = lstatSync(path);
  return info.isDirectory() && info.uid === process.getuid?.() && (info.mode & 0o077) === 0 && realpathSync(path) === path;
}

function readReference(raw: string, home: string, target: Target, installationId?: string): Reference {
  if (Buffer.byteLength(raw) > 8192) throw unavailable();
  let input: Reference;
  try { input = JSON.parse(raw) as Reference; } catch (cause) { throw unavailable(cause); }
  const scope = input?.scope;
  if (!scope || scope.home !== home || (installationId !== undefined && scope.installationId !== installationId)
    || canonicalJson(scope.target) !== canonicalJson(target)
    || ![scope.installationId, scope.runId, scope.coordinatorRunId].every(value => typeof value === 'string' && token.test(value))
    || ![scope.actorNonce, scope.candidateSha256, input.secret].every(value => typeof value === 'string' && sha256.test(value))
    || !['install-upgrade', 'native-control'].includes(scope.scenarioId)
    || !['manual', 'vscode', 'jetbrains'].includes(scope.surface) || !['bundle', 'dev'].includes(scope.mode)) throw unavailable();
  const directory = dirname(home);
  if (home !== join(directory, 'home') || scope.scratch !== join(directory, 'scratch')
    || !ownerDirectory(directory) || !ownerDirectory(home) || !ownerDirectory(scope.scratch)) throw unavailable();
  assertLocalControlRoot(home);
  return input;
}

export interface QualificationDeliveryClient {
  readonly scope: Readonly<QualificationDeliveryScope>;
  readonly transport: DownloadTransport;
  resolve(releaseId?: string, signal?: AbortSignal): Promise<BundleDescriptor>;
  assertContent(descriptor: BundleDescriptor, signal?: AbortSignal): Promise<void>;
  admitTiming(role: QualificationControlRole, launch?: QualificationDaemonLaunch): Promise<boolean>;
  recordDaemonTiming(observation: QualificationDaemonObservation, signal: AbortSignal): Promise<void>;
}

/** The hint names an actor, but every use requires authorization from its live socket. */
export function qualificationDeliveryFor(home: string, target: Target, installationId?: string): QualificationDeliveryClient | undefined {
  const hint = process.env[qualificationDeliveryHint];
  if (hint === undefined) return undefined;
  if (target.os === 'win32') throw unavailable();
  let reference: Reference;
  try { reference = readReference(hint, home, target, installationId); }
  catch (cause) { throw unavailable(cause); }
  const { scope, secret } = reference;
  const socketPath = join(dirname(home), qualificationDeliverySocket);
  const lockPath = join(dirname(home), qualificationDeliveryLock);
  const request = (operation: string, signal?: AbortSignal, payload?: string): Promise<DownloadResponse> => {
    try {
      readReference(hint, home, target, installationId);
      const socket = lstatSync(socketPath);
      if (!socket.isSocket() || socket.uid !== process.getuid?.() || (socket.mode & 0o077) !== 0) throw unavailable();
      const lock = lstatSync(lockPath);
      if (!lock.isFile() || lock.nlink !== 1 || lock.uid !== socket.uid || (lock.mode & 0o077) !== 0) throw unavailable();
      // The broker checks its native lock and coordinator lease on every
      // request. The embedded read-only inspector loads no native code here.
    } catch (cause) { return Promise.reject(unavailable(cause)); }
    const deadline = AbortSignal.timeout(operationTimeBudgets().runtime.acquisitionMs);
    return new Promise((resolve, reject) => {
      let finish!: () => void;
      const closed = new Promise<void>(accept => { finish = accept; });
      try {
        const sent = openRequest({ socketPath, path: operation, agent: false, signal: signal ? AbortSignal.any([signal, deadline]) : deadline,
          method: payload === undefined ? 'GET' : 'POST',
          headers: { 'x-insrc-qualification-secret': secret, 'x-insrc-qualification-scope': Buffer.from(canonicalJson(scope)).toString('base64url'),
            ...(payload === undefined ? {} : { 'content-type': 'application/json', 'content-length': Buffer.byteLength(payload) }) } }, body => {
          body.on('error', () => {});
          resolve({ body, closed, status: body.statusCode ?? 0 });
        });
        sent.once('close', finish);
        sent.on('error', error => reject(unavailable(error)));
        sent.end(payload);
      } catch (error) { finish(); reject(unavailable(error)); }
    });
  };
  const resolve = async (releaseId?: string, signal?: AbortSignal): Promise<BundleDescriptor> => {
    if (releaseId !== undefined && !token.test(releaseId)) throw unavailable();
    const response = await request('/descriptor' + (releaseId === undefined ? '' : '/' + releaseId), signal);
    const chunks: Buffer[] = []; let size = 0;
    try {
      if (response.status !== 200) throw unavailable();
      for await (const chunk of response.body) {
        const bytes = Buffer.from(chunk as Uint8Array);
        size += bytes.length;
        if (size > 3 * BUNDLE_LIMITS.descriptorBytes) throw unavailable();
        chunks.push(bytes);
      }
      const envelope = JSON.parse(Buffer.concat(chunks).toString('utf8')) as { content?: { kind?: string }; manifest?: string; sha256?: string };
      const record = envelope.content;
      if (typeof envelope.manifest !== 'string') throw unavailable();
      const manifest = Buffer.from(envelope.manifest, 'base64');
      if (manifest.length > BUNDLE_LIMITS.descriptorBytes || digest(manifest) !== envelope.sha256) throw unavailable();
      const descriptor = record?.kind === 'installer-release-content'
        ? parseQualificationReleaseContent(record, { target })
        : parseReleaseDescriptor(record, { target });
      if (canonicalJson(parseReleaseManifest(JSON.parse(manifest.toString('utf8')), { target })) !== canonicalJson(descriptor.manifest)) throw unavailable();
      if (releaseId !== undefined && descriptor.manifest.releaseId !== releaseId) throw unavailable();
      return descriptor;
    } finally { response.body.destroy(); await response.closed; }
  };
  async function assertDaemonTimingOwner(): Promise<void> {
    try {
      const { controlBinding } = await import('./native.js');
      if (reference.daemonSocketIdentity !== qualificationSocketIdentity(socketPath)) throw unavailable();
      const lock = lstatSync(lockPath);
      if (!lock.isFile() || lock.nlink !== 1 || lock.uid !== process.getuid?.() || (lock.mode & 0o077) !== 0) throw unavailable();
      const binding = controlBinding();
      try { binding.close(binding.acquire(lockPath)); }
      catch (error) {
        if ((error as { code?: string }).code === 'busy') return;
        throw error;
      }
      throw unavailable();
    } catch (cause) { throw unavailable(cause); }
  }
  return Object.freeze({
    scope: Object.freeze(scope),
    transport: (url: URL, signal: AbortSignal) => request('/asset/' + Buffer.from(url.href).toString('base64url'), signal),
    resolve,
    async assertContent(descriptor: BundleDescriptor, signal?: AbortSignal) {
      if (canonicalJson(await resolve(descriptor.manifest.releaseId, signal)) !== canonicalJson(descriptor)) throw unavailable();
    },
    async admitTiming(role: QualificationControlRole, launch?: QualificationDaemonLaunch) {
      if ((role === 'daemon') !== (launch !== undefined)) throw unavailable();
      if (role === 'daemon') await assertDaemonTimingOwner();
      const payload = launch === undefined ? undefined : JSON.stringify(launch);
      if (payload !== undefined && Buffer.byteLength(payload) > qualificationDaemonObservationLimit) throw unavailable();
      const response = await request('/timing/' + role, undefined, payload);
      try {
        if (response.status === 204) {
          if (role === 'daemon') await assertDaemonTimingOwner();
          response.body.resume();
          return false;
        }
        if (response.status !== 200) throw unavailable();
        let profile = '';
        try {
          for await (const chunk of response.body) {
            profile += String(chunk);
            if (profile.length > 7) throw unavailable();
          }
        } catch (cause) { throw unavailable(cause); }
        if (profile !== 'slow-vm' || target.os !== process.platform || (target.os !== 'darwin' && target.os !== 'linux')) throw unavailable();
        if (role === 'daemon') await assertDaemonTimingOwner();
        admitQualification(profile);
        return true;
      } finally { response.body.destroy(); await response.closed; }
    },
    async recordDaemonTiming(observation: QualificationDaemonObservation, signal: AbortSignal) {
      const payload = JSON.stringify(observation);
      if (Buffer.byteLength(payload) > qualificationDaemonObservationLimit) throw unavailable();
      await assertDaemonTimingOwner();
      const response = await request('/daemon-timing', signal, payload);
      try {
        if (response.status !== 204) throw unavailable();
        await assertDaemonTimingOwner();
      } finally { response.body.destroy(); await response.closed; }
    },
  });
}

export async function admitOwnedQualificationTiming(home: string, target: Target, installationId: string | undefined,
  role: QualificationControlRole, launch?: QualificationDaemonLaunch): Promise<boolean> {
  return await qualificationDeliveryFor(home, target, installationId)?.admitTiming(role, launch) ?? false;
}
