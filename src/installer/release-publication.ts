import { InstallerError } from './contracts.js';
import type { Target } from './contracts.js';
import { canonicalJson, digest, parseQualificationReleaseContent, parseReleaseDescriptor } from './release-descriptor.js';
import type { QualificationReleaseContent, ReleaseDescriptor } from './release-descriptor.js';

export const installationCoverage = ['manual-bundle', 'manual-dev', 'vscode-bundle', 'vscode-dev', 'jetbrains-bundle', 'jetbrains-dev', 'native-control'] as const;
export const publicationAssets = ['launcher', 'vscode', 'jetbrains'] as const;
type Identity = { bytes: number; sha256: string };
export type InstallationCoverage = typeof installationCoverage[number];
export interface InstallerPublication {
  schemaVersion: 4;
  kind: 'installer-publication';
  repository: string;
  tag: string;
  candidateSha256: string;
  content: QualificationReleaseContent;
  contentSha256: string;
  assets: Record<typeof publicationAssets[number], Identity>;
  phases: Record<InstallationCoverage, string>;
}

const token = /^[A-Za-z0-9][A-Za-z0-9._-]{0,127}$/;
const hash = (value: unknown): value is string => typeof value === 'string' && /^[a-f0-9]{64}$/.test(value);
const invalid = () => new InstallerError('manifest-invalid', 'Installer publication does not bind the exact GitHub release, content and qualification');
function exactKeys(value: unknown, keys: readonly string[]): value is Record<string, unknown> {
  return value !== null && typeof value === 'object' && !Array.isArray(value)
    && Object.keys(value).length === keys.length && keys.every(key => Object.hasOwn(value, key));
}

export function publicationBase(repository: string, tag: string): string {
  if (typeof repository !== 'string' || typeof tag !== 'string' || !token.test(tag)) throw invalid();
  const parts = repository.split('/');
  if (parts.length !== 2 || !parts.every(part => token.test(part))) throw invalid();
  return `https://github.com/${repository}/releases/download/${tag}`;
}

export function publicationPrefix(releaseId: string, target: Target): string {
  return `insrc-${releaseId}-${target.os}-${target.arch}`;
}

export function readInstallerPublication(input: unknown, expected: { repository: string; tag: string; target: Target }): InstallerPublication {
  if (!exactKeys(input, ['schemaVersion', 'kind', 'repository', 'tag', 'candidateSha256', 'content', 'contentSha256', 'assets', 'phases'])
    || input['schemaVersion'] !== 4 || input['kind'] !== 'installer-publication' || input['repository'] !== expected.repository
    || input['tag'] !== expected.tag || !hash(input['candidateSha256']) || !hash(input['contentSha256'])
    || !exactKeys(input['assets'], publicationAssets) || !exactKeys(input['phases'], installationCoverage)
    || !Object.values(input['phases']).every(hash)
    || new Set(Object.values(input['phases'])).size !== installationCoverage.length) throw invalid();
  const content = parseQualificationReleaseContent(input['content'], { target: expected.target });
  if (digest(canonicalJson(content)) !== input['contentSha256']) throw invalid();
  const root = publicationBase(expected.repository, expected.tag) + '/' + publicationPrefix(content.manifest.releaseId, expected.target);
  if (content.payload.url !== root + '.zip' || content.bootstrap.url !== root + '.bootstrap.mjs'
    || content.native.url !== root + '.control.node') throw invalid();
  for (const asset of Object.values(input['assets'])) {
    if (!exactKeys(asset, ['sha256', 'bytes']) || !hash(asset['sha256']) || typeof asset['bytes'] !== 'number'
      || !Number.isSafeInteger(asset['bytes']) || asset['bytes'] <= 0 || asset['bytes'] > 2 * 1024 ** 3) throw invalid();
  }
  return structuredClone(input) as unknown as InstallerPublication;
}

/** Public admission has already checked the detached release authority before the
 * manager receives the existing offline installed-receipt representation. */
export function installedPublicationDescriptor(publication: InstallerPublication): ReleaseDescriptor {
  const { manifest, payload, bootstrap, native, inventorySha256 } = publication.content;
  return parseReleaseDescriptor({ schemaVersion: 2, publication: 'qualified', manifest, payload, bootstrap, native, inventorySha256 }, { target: manifest.target });
}

/** Stable launcher bytes can be staged before this detached record exists. */
export function launcherAdmission(publication: InstallerPublication): string {
  const { manifest, native, bootstrap } = publication.content;
  return ['insrc-public-launch-v1', manifest.releaseId, publication.assets.launcher.sha256, bootstrap.sha256, native.sha256, ''].join('\n');
}
