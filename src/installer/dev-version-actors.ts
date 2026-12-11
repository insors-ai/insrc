/** OS-owned version-use leases, independent of the controller and daemon data locks. */
import { randomUUID } from 'node:crypto';
import { lstatSync, mkdirSync, readdirSync, unlinkSync } from 'node:fs';
import type { BigIntStats } from 'node:fs';
import { basename, dirname, join } from 'node:path';
import { InstallerError } from './contracts.js';
import type { InstallationLocation } from './contracts.js';
import { readPrivateControlRecord, resolveInstalledReleaseDirectory } from './controller-store.js';
import { parseDevReleaseReceipt } from './dev.js';
import protocol from './dev-actor-control.json' with { type: 'json' };
import { assertPrivateLifecycleRoot } from './lifecycle-root.js';
import { assertToken, resolveInstallationLocation } from './location.js';
import { controlBinding } from './native.js';
import { BUNDLE_LIMITS, canonicalJson, digest } from './release-descriptor.js';
import type { InventoryFile } from './release-descriptor.js';
import { readBoundedFile } from './safe-zip.js';

export const devActorControlEntry = 'out/installer/dev-actor-control.json';
const leaseName = /^[a-f0-9-]{36}\.lock$/;
const unsafe = () => new InstallerError('dev-actor-uncertain', 'Version actor ownership could not be verified');

function actorDirectory(location: InstallationLocation, releaseId: string, create = false): string {
  assertToken(releaseId);
  assertPrivateLifecycleRoot(location);
  const parent = join(location.home, 'install', 'dev-actors'), directory = join(parent, releaseId);
  for (const path of [parent, directory]) {
    if (create) {
      try { mkdirSync(path, { mode: 0o700 }); }
      catch (error) { if ((error as NodeJS.ErrnoException).code !== 'EEXIST') throw error; }
    }
    if (!controlBinding().safePath(path, true, true)) throw unsafe();
  }
  return directory;
}

/** The exact sealed release must declare that all of its control entrypoints participate. */
export async function verifiesDevActorContract(directory: string, files: readonly InventoryFile[]): Promise<boolean> {
  const marker = files.find(file => file.path === devActorControlEntry);
  if (!marker) return false;
  const bytes = await readBoundedFile(join(directory, devActorControlEntry), 256);
  return digest(bytes) === marker.sha256 && canonicalJson(JSON.parse(bytes.toString('utf8')) as unknown) === canonicalJson(protocol);
}

/** Hold through process exit. Wrappers cover their admitted daemon until its actual exit. */
export async function holdInstalledDevVersion(directory: string, knownLocation?: InstallationLocation): Promise<(() => void) | undefined> {
  if (process.platform === 'win32' || !/^daemon-\d{12}$/.test(basename(directory))) return undefined;
  const raw = await readBoundedFile(join(directory, '.dev-release.json'), BUNDLE_LIMITS.descriptorBytes);
  const receipt = parseDevReleaseReceipt(JSON.parse(raw.toString('utf8')) as unknown);
  if (receipt.schemaVersion !== 3 || receipt.versionName !== basename(directory) || digest(raw) !== digest(canonicalJson(receipt))) throw unsafe();
  const home = dirname(directory);
  const enrolled = knownLocation ? undefined : readPrivateControlRecord(join(home, 'install', 'enrollment.json')) as { installationId?: unknown; dataHome?: unknown };
  if (!knownLocation && (typeof enrolled?.installationId !== 'string' || enrolled.dataHome !== home)) throw unsafe();
  const location = knownLocation ?? resolveInstallationLocation(enrolled!.installationId as string, { home });
  const { releaseId } = receipt.manifest, binding = controlBinding(), root = actorDirectory(location, releaseId, true);
  const gatePath = join(root, 'registration.lock'), gate = binding.acquire(gatePath);
  const file = join(root, `${randomUUID()}.lock`);
  let handle: object;
  let original: BigIntStats;
  try {
    const installed = resolveInstalledReleaseDirectory(location, releaseId);
    if (installed.directory !== directory || installed.binding?.descriptorSha256 !== digest(raw)) throw unsafe();
    handle = binding.acquire(file);
    try { original = lstatSync(file, { bigint: true }); }
    catch (error) { binding.close(handle); throw error; }
  } finally { binding.close(gate); }
  let closed = false;
  const close = () => {
    if (closed) return;
    closed = true; process.off('exit', close);
    binding.close(handle);
    let cleanup: object;
    try { cleanup = binding.acquire(gatePath); }
    catch { return; }
    try {
      const stat = lstatSync(file, { bigint: true });
      if (stat.isFile() && stat.dev === original.dev && stat.ino === original.ino && stat.nlink === 1n) unlinkSync(file);
    } catch { /* The OS lease is released even if its marker has to be reaped later. */ }
    finally { binding.close(cleanup); }
  };
  process.once('exit', close);
  return close;
}

/** Exclude new registrations while proving every earlier actor's OS lock is released. */
export async function withClosedDevVersionActors<T>(location: InstallationLocation, releaseId: string, work: () => Promise<T>): Promise<T> {
  const root = actorDirectory(location, releaseId), binding = controlBinding(), gateFile = join(root, 'registration.lock');
  if (!binding.safePath(gateFile, false, true)) throw unsafe();
  const gate = binding.acquire(gateFile);
  try {
    const entries = readdirSync(root);
    if (entries.length > 1024) throw unsafe();
    for (const name of entries) {
      if (name === 'registration.lock') continue;
      if (!leaseName.test(name)) throw unsafe();
      const handle = binding.acquire(join(root, name));
      binding.close(handle);
    }
    return await work();
  } finally { binding.close(gate); }
}
