import assert from 'node:assert/strict';
import { copyFileSync, cpSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createRun } from '../../../scripts/test-harness/context.mjs';
import { withRun } from '../../../scripts/test-harness/process.mjs';
import { bundleControlEntrypoint } from '../../../scripts/package-installer.mjs';
import { collectTree, inventoryFor } from '../../../scripts/installer-payload.mjs';
import type { Delivery, ReleaseManifest } from '../contracts.js';
import { createDevSourceOffer } from '../dev.js';
import type { DevPreparationRecord, PreparationContext } from '../dev.js';
import { assembleDevReleaseMetadata } from '../dev-payload.js';
import { resolveInstalledControl } from '../installed-receipt.js';
import type { PreparedReleaseOffer } from '../peer-contracts.js';
import { canonicalJson, digest } from '../release-descriptor.js';
import type { ollamaFixture } from './_ollama-fixture.js';

const out = fileURLToPath(new URL('../../../out/', import.meta.url));
export const hook = { id: 'graph-format', version: '1', module: 'out/daemon/fixture-hook.js' };
const testFile = (name: string) => new URL('./migration-' + name + '-fixture.mjs', import.meta.url);
type Fixture = Awaited<ReturnType<typeof ollamaFixture>>;

export function controlRun(root: string) {
  const original = createRun(root, { mode: 'build' });
  return { ...original, environment: () => ({ ...original.environment(), INSRC_BUILD_CONFIRM_CLOSURE: '1' }) };
}

export async function bundleControls({ root, target }: Fixture) {
  const relative = `node_modules/@esbuild/${process.platform}-${process.arch}/${process.platform === 'win32' ? 'esbuild.exe' : 'bin/esbuild'}`;
  const binary = join(root, relative);
  mkdirSync(dirname(binary), { recursive: true });
  copyFileSync(fileURLToPath(new URL('../../../' + relative, import.meta.url)), binary);
  const run = controlRun(root);
  await withRun(run, async scope => {
    await bundleControlEntrypoint(run, scope, join(out, 'installer/manager-entry.js'), join(root, 'manager.mjs'), target);
    await bundleControlEntrypoint(run, scope, join(out, 'installer/terminal-entry.js'), join(root, 'bootstrap.mjs'), target);
  });
}

export async function prepareFixtureRelease(f: Fixture, delivery: Delivery, generation: 'a' | 'b' | 'c' | 'd', predecessor?: string,
  adapt?: { application?(source: string): string; tui?(source: string): string; hook?(source: string): string; outputDirectory?: string;
    version?: { record: Extract<DevPreparationRecord, { schemaVersion: 2 }>; context: PreparationContext } }) {
  const { home, root, target, location, options } = f;
  const sourceCommit = generation.repeat(40), runtime = options.runtime.identity;
  const source = delivery.mode === 'dev'
    ? createDevSourceOffer({ kind: 'dev-source', delivery, sourceCommit, target, runtime, recipeVersion: 'dev-v2-app-only' })
    : undefined;
  const version = adapt?.version;
  const releaseId = source?.releaseId ?? `fixture-${generation}`, directory = version ? join(home, version.record.versionName) : join(home, 'releases', releaseId);
  mkdirSync(join(directory, 'native'), { recursive: true });
  cpSync(adapt?.outputDirectory ?? out, join(directory, 'out'), { recursive: true });
  for (const file of ['manager.mjs', 'bootstrap.mjs']) copyFileSync(join(root, file), join(directory, file));
  copyFileSync(join(out, 'installer/native/control.node'), join(directory, 'native/control.node'));
  writeFileSync(join(directory, 'package.json'), '{"type":"module"}');
  const application = readFileSync(testFile('application'), 'utf8').replace('IS_PREDECESSOR', JSON.stringify(!predecessor));
  writeFileSync(join(directory, 'out/daemon/application.js'), adapt?.application ? adapt.application(application) : application);
  const hookCode = readFileSync(testFile('hook'), 'utf8');
  writeFileSync(join(directory, hook.module), adapt?.hook ? adapt.hook(hookCode) : hookCode);
  const tui = readFileSync(testFile('tui'), 'utf8');
  writeFileSync(join(directory, 'out/cli/index.js'), adapt?.tui ? adapt.tui(tui) : tui);
  if (version) writeFileSync(join(directory, 'package-lock.json'), '{"packages":{"":{}}}');
  const files = collectTree(directory, directory, '');
  const inventory = { schemaVersion: 1 as const, files: inventoryFor(files) };
  const compatiblePredecessors = predecessor ? [predecessor] : [];
  const migrations = [hook];
  let offer: PreparedReleaseOffer;
  if (source) {
    const assembled = assembleDevReleaseMetadata(files, inventory, source, `dev/checkouts/fixture-${generation}`,
      { compatiblePredecessors, migrations });
    if (version) {
      const { record, context } = version;
      const { operationId, installationId, versionName, directoryIdentity } = record;
      const inventoryBytes = canonicalJson({ schemaVersion: 2, files: inventory.files, workspaceLinks: [] }), inventorySha256 = digest(inventoryBytes);
      const receipt = canonicalJson({ ...assembled.receipt, schemaVersion: 3, versionName, directoryIdentity,
        checkoutRelativePath: versionName, inventorySha256, manifest: { ...assembled.receipt.manifest, payloadSha256: inventorySha256 } });
      writeFileSync(join(directory, 'inventory.json'), inventoryBytes, { mode: 0o600 });
      writeFileSync(join(directory, '.dev-release.json'), receipt, { mode: 0o600 });
      context.checkpoint({ ...record, stage: 'prepared' });
      context.bindVersion!({ schemaVersion: 1, installationId, operationId, releaseId, versionName, directoryIdentity, inventorySha256, descriptorSha256: digest(receipt) });
    } else {
      writeFileSync(join(directory, 'inventory.json'), assembled.inventoryBytes);
      writeFileSync(join(directory, '.dev-release.json'), assembled.receiptBytes);
    }
    offer = source;
  } else {
    // Local materialized receipt to exercise the bundle consumer. No test
    // publication leaves this private fixture.
    const bytes = canonicalJson(inventory);
    const inventorySha256 = digest(bytes);
    const manifest: ReleaseManifest = { schemaVersion: 1, releaseId, sourceCommit, target, runtime,
      payloadSha256: digest('fixture-transport-' + generation), daemonEntry: 'out/daemon/index.js',
      managerEntry: 'manager.mjs', tuiEntry: 'out/cli/index.js', protocolVersion: 1, compatiblePredecessors, migrations };
    const asset = (path: string) => {
      const data = readFileSync(join(directory, path));
      return { url: 'https://fixture.invalid/' + path, bytes: data.length, sha256: digest(data) };
    };
    const descriptor = { schemaVersion: 2 as const, publication: 'qualified' as const, manifest, inventorySha256,
      payload: { url: 'https://fixture.invalid/payload.zip', bytes: 1, sha256: manifest.payloadSha256 },
      bootstrap: asset('bootstrap.mjs'), native: asset('native/control.node') };
    const receipt = canonicalJson(descriptor);
    writeFileSync(join(directory, 'inventory.json'), bytes);
    writeFileSync(join(directory, '.release.json'), receipt);
    offer = { kind: 'bundle', manifest, descriptor, descriptorSha256: digest(receipt) };
  }
  const installed = await resolveInstalledControl(location, releaseId, target);
  assert.equal(installed.runtime.node, options.runtime.node);
  return { ...installed, offer };
}
