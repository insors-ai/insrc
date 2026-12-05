import { createHash } from 'node:crypto';
import { closeSync, constants, fstatSync, lstatSync, openSync, readSync } from 'node:fs';
import { get } from 'node:http';
import { dirname, join } from 'node:path';

export const installerAssetNames = ['install.sh', 'installer-assets.json', 'release.json'] as const;
export const installerAssetLimit = 2 * 1024 * 1024;
type InstallerAssetName = typeof installerAssetNames[number];
export type InstallerAssetBytes = Record<InstallerAssetName, Buffer>;
export type InstallerTarget = `darwin-${'arm64' | 'x64'}` | `linux-${'arm64' | 'x64'}`;

export function isInstallerTarget(value: string): value is InstallerTarget {
  return /^(?:darwin|linux)-(?:arm64|x64)$/.test(value);
}

function object(value: unknown): Record<string, unknown> {
  if (!value || typeof value !== 'object' || Array.isArray(value)) throw new Error('Invalid installer metadata');
  return value as Record<string, unknown>;
}

function digest(value: unknown): value is string {
  return typeof value === 'string' && /^[a-f0-9]{64}$/.test(value);
}

function readAsset(path: string, limit = installerAssetLimit): Buffer {
  const file = openSync(path, constants.O_RDONLY | (constants.O_NOFOLLOW ?? 0) | (constants.O_NONBLOCK ?? 0));
  try {
    const stat = fstatSync(file);
    if (!stat.isFile() || stat.size > limit) throw new Error('Invalid installer asset file');
    const buffer = Buffer.alloc(stat.size + 1);
    let offset = 0;
    while (offset < buffer.length) {
      const count = readSync(file, buffer, offset, buffer.length - offset, null);
      if (count === 0) break;
      offset += count;
    }
    if (offset !== stat.size) throw new Error('Installer asset changed while reading');
    return buffer.subarray(0, offset);
  } finally { closeSync(file); }
}

export function readInstallerAssets(directory: string): InstallerAssetBytes {
  return {
    'release.json': readAsset(join(directory, 'release.json')),
    'installer-assets.json': readAsset(join(directory, 'installer-assets.json'), 64 * 1024),
    'install.sh': readAsset(join(directory, 'install.sh')),
  };
}

export function verifyInstallerAssets(files: InstallerAssetBytes, expectedTarget: InstallerTarget) {
  const descriptor = object(JSON.parse(files['release.json'].toString('utf8')));
  const metadata = object(JSON.parse(files['installer-assets.json'].toString('utf8')));
  if (descriptor.schemaVersion !== 2 || metadata.schemaVersion !== 1
    || descriptor.publication !== 'qualified' || metadata.publication !== 'qualified') throw new Error('Installer assets require a qualified release');
  return verifyInstallerAssetBytes(files, expectedTarget, descriptor, metadata);
}

/** Structural verification for packaging while the producer owns the private build lease. */
export function verifyInstallerContentAssets(files: InstallerAssetBytes, expectedTarget: InstallerTarget) {
  const descriptor = object(JSON.parse(files['release.json'].toString('utf8')));
  const metadata = object(JSON.parse(files['installer-assets.json'].toString('utf8')));
  if (descriptor.schemaVersion !== 3 || descriptor.kind !== 'installer-release-content' || Object.hasOwn(descriptor, 'publication')
    || metadata.schemaVersion !== 2 || metadata.kind !== 'installer-script-content' || Object.hasOwn(metadata, 'publication')) {
    throw new Error('Expected private installer content assets');
  }
  return verifyInstallerAssetBytes(files, expectedTarget, descriptor, metadata);
}

function verifyInstallerAssetBytes(files: InstallerAssetBytes, expectedTarget: InstallerTarget,
  descriptor: Record<string, unknown>, metadata: Record<string, unknown>) {
  const manifest = object(descriptor.manifest);
  const target = object(manifest.target);
  if (`${target.os}-${target.arch}` !== expectedTarget) throw new Error('Installer release target differs from the VSIX target');
  const version = manifest.releaseId;
  if (typeof version !== 'string' || !/^[A-Za-z0-9][A-Za-z0-9._-]{0,127}$/.test(version)
    || version !== metadata.scriptVersion || typeof manifest.sourceCommit !== 'string'
    || !/^(?:[a-f0-9]{40}|[a-f0-9]{64})$/.test(manifest.sourceCommit)
    || manifest.sourceCommit !== metadata.sourceCommit) throw new Error('Installer script release identity differs');
  const assets = object(metadata.assets);
  if (Object.keys(assets).length !== 1) throw new Error('Expected one canonical installer script');
  const expected = object(assets['install.sh']);
  const script = files['install.sh'];
  const sha256 = createHash('sha256').update(script).digest('hex');
  if (script.length === 0 || script.length !== expected.bytes || sha256 !== expected.sha256) throw new Error('Installer script digest or byte count differs');

  // The publication metadata predates target fields. Bind the canonical POSIX
  // script's single rendered target and exact control artifacts to its owner descriptor.
  const source = script.toString('utf8');
  const targets = /^case "\$target" in\n([\s\S]*?)^esac$/m.exec(source)?.[1] ?? '';
  const cases = [...targets.matchAll(/^([a-z0-9-]+)\)$/gm)].map(match => match[1]);
  if (cases.length !== 1 || cases[0] !== expectedTarget) throw new Error('Installer script targets differ from the VSIX target');
  for (const name of ['bootstrap', 'native'] as const) {
    const control = object(descriptor[name]);
    const pinned = new RegExp(`^${name}_sha='([a-f0-9]{64})'$`, 'm').exec(targets)?.[1];
    if (!digest(control.sha256) || pinned !== control.sha256) throw new Error('Installer script control digest differs from the release');
  }
  return { target: expectedTarget, scriptVersion: version, scriptSha256: sha256,
    supportsExpectedOffer: /^\s*--expected-offer-id\)/m.test(source) };
}

/** The terminal adapter supplies the execution host separately from its selected target. */
export function resolveInstallerAsset(extensionPath: string, selection: string, executionHost: string) {
  if (!isInstallerTarget(selection) || executionHost !== selection) {
    return { kind: 'unavailable', reason: 'Installer target differs from the execution host' } as const;
  }
  const directory = join(extensionPath, 'assets', 'installer');
  try {
    const asset = verifyInstallerAssets(readInstallerAssets(directory), selection);
    return { kind: 'available', ...asset, scriptPath: join(directory, 'install.sh') } as const;
  } catch (error) {
    const reason = (error as NodeJS.ErrnoException).code === 'ENOENT' ? 'Qualified installer assets are missing' : 'Installer assets failed verification';
    return { kind: 'unavailable', reason } as const;
  }
}

/** Private packaged bytes may be used only after the native owner admits this
 * exact script for the same IDE surface and installation. */
export async function resolveInstallerLaunchAsset(extensionPath: string, target: string, home: string, installationId: string) {
  const ordinary = resolveInstallerAsset(extensionPath, target, `${process.platform}-${process.arch}`);
  const emptyEnv: NodeJS.ProcessEnv = {};
  const hint = process.env['INSRC_EXACT_QUALIFICATION'];
  if (ordinary.kind === 'available' || !hint || !isInstallerTarget(target) || `${process.platform}-${process.arch}` !== target) {
    return { ...ordinary, qualificationEnv: emptyEnv };
  }
  try {
    if (Buffer.byteLength(hint) > 8192) throw new Error('Invalid qualification scope');
    const { scope, scopeHeader, secret } = JSON.parse(hint) as {
      scope: { home: string; scratch: string; installationId: string; surface: string; target: { os: string; arch: string } };
      scopeHeader: string; secret: string;
    };
    if (scope.home !== home || scope.installationId !== installationId || scope.surface !== 'vscode'
      || `${scope.target.os}-${scope.target.arch}` !== target || scope.scratch !== join(dirname(home), 'scratch')
      || !/^[a-f0-9]{64}$/.test(secret) || !/^[A-Za-z0-9_-]+$/.test(scopeHeader)) throw new Error('Private installer scope differs');
    const socketPath = join(dirname(home), 'qualification.sock');
    const socket = lstatSync(socketPath);
    if (!socket.isSocket() || socket.uid !== process.getuid?.() || (socket.mode & 0o077) !== 0) throw new Error('Private installer owner unavailable');
    const directory = join(extensionPath, 'assets', 'installer');
    const asset = verifyInstallerContentAssets(readInstallerAssets(directory), target);
    await new Promise<void>((resolve, reject) => {
      const request = get({ socketPath, agent: false, path: `/ide/${asset.scriptVersion}/${asset.scriptSha256}`,
        signal: AbortSignal.timeout(10_000), headers: { 'x-insrc-qualification-secret': secret, 'x-insrc-qualification-scope': scopeHeader } }, response => {
        response.resume();
        if (response.statusCode === 204) resolve();
        else reject(new Error('Private installer owner rejected the request'));
      });
      request.on('error', reject);
    });
    return { kind: 'available' as const, ...asset, scriptPath: join(directory, 'install.sh'), qualificationEnv: {
      INSRC_EXACT_QUALIFICATION: hint, TMPDIR: scope.scratch, PATH: `${join(dirname(home), 'bin')}:${process.env['PATH'] ?? '/usr/bin:/bin'}`,
    } satisfies NodeJS.ProcessEnv };
  } catch {
    return { ...ordinary, qualificationEnv: emptyEnv };
  }
}
