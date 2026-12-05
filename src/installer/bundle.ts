import { randomUUID } from 'node:crypto';
import { lstat, mkdir, mkdtemp, open, rm, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { InstallerError } from './contracts.js';
import type { Delivery, Target, ReleaseManifest } from './contracts.js';
import { parseInstaller } from './schemas.js';
import { assertToken, assertLocalControlRoot } from './location.js';
import { controlBinding } from './native.js';
import { ControllerStore } from './controller-store.js';
import { BUNDLE_LIMITS, canonicalJson, digest, parseQualificationReleaseContent, parseReleaseDescriptor } from './release-descriptor.js';
import type { QualificationDeliveryClient } from './qualification-delivery.js';
import { downloadJson, downloadVerifiedAsset } from './download.js';
import type { DownloadTransport } from './download.js';
import { extractSafeZip, readBoundedFile, verifyPublishedPayload } from './safe-zip.js';
import type { ExtractionLimits } from './safe-zip.js';
import { flushDirectoryTree } from './durability.js';
import { resolveInstalledControl } from './installed-receipt.js';
import { bindCandidateIntegritySignal, invalidateCandidateIntegrity, rememberCandidateIntegrity } from './candidate-integrity.js';
import type { CandidateIntegrityOperation } from './candidate-integrity.js';
import { closedRuntimeOperation } from './runtime-acquire.js';
import { closeOwnedFile } from './owned-file.js';
import { operationTimeBudgets } from './operation-time-budgets.mjs';
import { installedPublicationDescriptor, publicationBase, publicationPrefix, readInstallerPublication } from './release-publication.js';
export interface PreparedCandidate {
  releaseId: string; directory: string; manifest: ReleaseManifest; descriptorSha256: string; payloadSha256: string; inventorySha256: string;
}
export type PreparationLease = Pick<ControllerStore, 'location' | 'assertHeld' | 'inspect' | 'publishCandidate' | 'ensureRuntime'>;
export interface PrepareOptions {
  target: Target; predecessorId?: string | undefined; signal?: AbortSignal | undefined;
  transport?: DownloadTransport | undefined; limits?: Partial<ExtractionLimits> | undefined;
  integrity?: CandidateIntegrityOperation | undefined;
  qualification?: QualificationDeliveryClient | undefined;
}
function local(directory: string): void { assertLocalControlRoot(directory, process.platform === 'win32' ? path => controlBinding().localVolume(path) : undefined); }
async function exists(path: string): Promise<boolean> { try { await lstat(path); return true; } catch (error) { if ((error as NodeJS.ErrnoException).code === 'ENOENT') return false; throw error; } }
/** No selection/daemon/migration/application-data mutation occurs here. */
export async function prepareBundle(store: PreparationLease, input: unknown, options: PrepareOptions): Promise<PreparedCandidate> {
  try { return await prepareOwnedBundle(store, input, options); }
  catch (cause) { invalidateCandidateIntegrity(options.integrity); throw cause; }
}
async function prepareOwnedBundle(store: PreparationLease, input: unknown, options: PrepareOptions): Promise<PreparedCandidate> {
  bindCandidateIntegritySignal(options.integrity, store.location, options.signal);
  store.assertHeld(); options.signal?.throwIfAborted();
  const current = store.inspect();
  if (current.kind === 'corrupt') throw new InstallerError('controller-corrupt', current.reason);
  const predecessor = current.kind === 'present' ? current.snapshot.installation.activeReleaseId : undefined;
  if (options.predecessorId !== undefined && options.predecessorId !== predecessor) throw new InstallerError('predecessor-mismatch', 'Controller predecessor differs from caller');
  const expected = { target: options.target, predecessorId: predecessor };
  const metadata = input as { kind?: unknown } | null;
  const descriptor = options.qualification && metadata?.kind === 'installer-release-content'
    ? parseQualificationReleaseContent(input, expected) : parseReleaseDescriptor(input, expected);
  if (options.qualification) {
    if (options.qualification.scope.home !== store.location.home || options.qualification.scope.installationId !== store.location.installationId) {
      throw new InstallerError('identity-mismatch', 'Qualification content targets another installation');
    }
    await options.qualification.assertContent(descriptor, options.signal);
  }
  const releaseId = descriptor.manifest.releaseId; assertToken(releaseId);
  const descriptorBytes = canonicalJson(descriptor), descriptorSha256 = digest(descriptorBytes), destination = join(store.location.home, 'releases', releaseId);
  const candidate = (directory: string): PreparedCandidate => Object.freeze({ releaseId, directory, manifest: descriptor.manifest, descriptorSha256, payloadSha256: descriptor.payload.sha256, inventorySha256: descriptor.inventorySha256 });
  await store.ensureRuntime(descriptor.manifest.runtime, { signal: options.signal, transport: options.transport });
  store.assertHeld(); options.signal?.throwIfAborted(); local(join(store.location.home, 'releases'));
  if (await exists(destination)) {
    local(destination);
    const receipt = await readBoundedFile(join(destination, '.release.json'), BUNDLE_LIMITS.descriptorBytes);
    if (receipt.toString('utf8') !== descriptorBytes) throw new InstallerError('candidate-conflict', 'Release identity already names different immutable bytes');
    const checkDeadline = AbortSignal.timeout(operationTimeBudgets().manager.fileMs);
    const checkSignal = options.signal ? AbortSignal.any([checkDeadline, options.signal]) : checkDeadline;
    const inventory = await closedRuntimeOperation(verifyPublishedPayload(destination, descriptor, checkSignal, options.integrity), checkSignal);
    store.assertHeld(); options.signal?.throwIfAborted();
    const prepared = candidate(destination);
    await rememberCandidateIntegrity(prepared, store.location, inventory, options.integrity, checkSignal);
    store.assertHeld(); options.signal?.throwIfAborted(); return prepared;
  }
  const stagingRoot = join(store.location.home, 'install/staging'); local(stagingRoot);
  await mkdir(stagingRoot, { recursive: true, mode: 0o700 }); controlBinding().protect(stagingRoot);
  const stage = await mkdtemp(join(stagingRoot, `candidate-${randomUUID()}-`));
  let retain = false;
  try {
    const archive = join(stage, 'payload.zip'), payload = join(stage, 'payload'); await mkdir(payload, { mode: 0o700 });
    await downloadVerifiedAsset(descriptor.payload, archive, { signal: options.signal, transport: options.transport }); store.assertHeld();
    await extractSafeZip(archive, payload, descriptor, { signal: options.signal, limits: options.limits });
    options.signal?.throwIfAborted(); store.assertHeld();
    await writeFile(join(payload, '.release.json'), descriptorBytes, { flag: 'wx', mode: 0o600 });
    const receipt = await open(join(payload, '.release.json'), 'r+'); try { await receipt.sync(); } finally { await closeOwnedFile(receipt); }
    await flushDirectoryTree(payload, options.signal); store.assertHeld(); options.signal?.throwIfAborted();
    const checkDeadline = AbortSignal.timeout(operationTimeBudgets().manager.fileMs);
    const checkSignal = options.signal ? AbortSignal.any([checkDeadline, options.signal]) : checkDeadline;
    const inventory = await closedRuntimeOperation(verifyPublishedPayload(payload, descriptor, checkSignal, options.integrity), checkSignal);
    store.assertHeld(); options.signal?.throwIfAborted();
    const prepared = candidate(store.publishCandidate(payload, releaseId));
    await rememberCandidateIntegrity(prepared, store.location, inventory, options.integrity, checkSignal);
    store.assertHeld(); options.signal?.throwIfAborted(); return prepared;
  } catch (cause) {
    retain = cause instanceof InstallerError && cause.code === 'resource-close-uncertain'; throw cause;
  } finally { if (!retain) await rm(stage, { recursive: true, force: true }); }
}
/** Public GitHub release discovery only; no implicit source/dev fallback. */
export async function resolveBundleDelivery(delivery: Delivery, target: Target, options: { signal?: AbortSignal | undefined; transport?: DownloadTransport | undefined } = {}): Promise<unknown> {
  if (delivery.mode !== 'bundle' || !/^[A-Za-z0-9][A-Za-z0-9_.-]*\/[A-Za-z0-9][A-Za-z0-9_.-]*$/.test(delivery.repository)) throw new InstallerError('delivery-invalid', 'Expected an explicit GitHub bundle delivery');
  parseInstaller('delivery', delivery); parseInstaller('target', target);
  assertToken(delivery.channel);
  const tag = delivery.channel === 'stable' ? 'latest' : `tags/${encodeURIComponent(delivery.channel)}`;
  const release = await downloadJson(`https://api.github.com/repos/${delivery.repository}/releases/${tag}`, options) as {
    draft?: unknown; assets?: unknown; tag_name?: unknown;
  };
  if (!release || release.draft !== false || !Array.isArray(release.assets) || release.assets.length > 512) throw new InstallerError('manifest-invalid', 'Invalid GitHub release metadata');
  const suffix = `-${target.os}-${target.arch}.release.json`;
  const assets = release.assets.filter((asset: unknown): asset is { name: string; browser_download_url: string } => !!asset && typeof asset === 'object' && 'name' in asset && typeof asset.name === 'string' && asset.name.endsWith(suffix) && 'browser_download_url' in asset && typeof asset.browser_download_url === 'string');
  if (assets.length !== 1) throw new InstallerError('target-unavailable', 'No unique release descriptor for target');
  const selected = assets[0]!;
  const descriptor = await downloadJson(selected.browser_download_url, options);
  const identity = descriptor as { schemaVersion?: unknown; kind?: unknown } | null;
  if (identity?.schemaVersion !== 4 && identity?.kind !== 'installer-publication') return descriptor;
  if (typeof release.tag_name !== 'string' || (delivery.channel !== 'stable' && delivery.channel !== release.tag_name)) {
    throw new InstallerError('manifest-invalid', 'Published installer tag differs from the configured GitHub release');
  }
  const publication = readInstallerPublication(descriptor, { repository: delivery.repository, tag: release.tag_name, target });
  const prefix = publicationPrefix(publication.content.manifest.releaseId, target);
  const base = publicationBase(delivery.repository, release.tag_name);
  if (selected.name !== prefix + '.release.json' || selected.browser_download_url !== base + '/' + selected.name) {
    throw new InstallerError('manifest-invalid', 'Published installer descriptor is outside its GitHub release');
  }
  const { payload, bootstrap, native } = publication.content;
  for (const [suffix, bytes] of [['.zip', payload.bytes], ['.bootstrap.mjs', bootstrap.bytes], ['.control.node', native.bytes],
    ['.install.sh', publication.assets.launcher.bytes], ['.vsix', publication.assets.vscode.bytes], ['.jetbrains.zip', publication.assets.jetbrains.bytes],
    ['.launch-authority', undefined]] as const) {
    const name = prefix + suffix;
    const matches = (release.assets as Array<{ name?: unknown; browser_download_url?: unknown; size?: unknown } | null>)
      .filter(item => item?.name === name);
    if (matches.length !== 1 || matches[0]?.browser_download_url !== base + '/' + name || (bytes !== undefined && matches[0]?.size !== bytes)) {
      throw new InstallerError('manifest-invalid', 'Published installer asset differs from its GitHub release: ' + name);
    }
  }
  return installedPublicationDescriptor(publication);
}

/** Read-only opening of an already selected immutable release. Unlike preparing
 * an upgrade, opening the selected release does not require self-predecessorship. */
export async function openPreparedBundle(location: import('./contracts.js').InstallationLocation, releaseId: string, target: Target, options: { signal?: AbortSignal | undefined; integrity?: CandidateIntegrityOperation | undefined } = {}): Promise<PreparedCandidate> {
  const { installed, candidate } = await resolveInstalledControl(location, releaseId, target, options);
  if (installed.mode !== 'bundle') throw new InstallerError('candidate-conflict', 'Selected release is not bundle delivery');
  return candidate;
}
