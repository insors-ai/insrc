import assert from 'node:assert/strict';
import { randomBytes } from 'node:crypto';
import { once } from 'node:events';
import { chmodSync, existsSync, lstatSync, mkdirSync, readFileSync, readdirSync, symlinkSync, unlinkSync, writeFileSync } from 'node:fs';
import { createServer } from 'node:net';
import type { Socket } from 'node:net';
import { dirname, join } from 'node:path';
import { test } from 'node:test';
import { renderInstallerBootstrap } from '../../../scripts/render-installer-bootstrap.mjs';
import { verifyInstallerAssets } from '../../../vscode-plugin/src/installer-assets.js';
import type { InstallerTarget } from '../../../vscode-plugin/src/installer-assets.js';
import { childLine, spawnFixture, waitFor } from '../../daemon/tools/__tests__/_proc.js';
import type { PreparedCandidate } from '../bundle.js';
import { INSTALLED_MCP_ENTRY } from '../contracts.js';
import type { ControllerSnapshot, Target } from '../contracts.js';
import { ControllerStore } from '../controller-store.js';
import { createDevSourceOffer, devPreparationPaths } from '../dev.js';
import { collectDevVersionInventory } from '../dev-version-inventory.js';
import { migrationReceiptPath } from '../lifecycle-evidence.js';
import { lifecycleShutdownPeer } from '../lifecycle-peer.js';
import { publishShutdownExit } from '../lifetime-receipts.js';
import { openOperationControl } from '../operation-control.js';
import type { LaunchAdmission, ShutdownRequest } from '../peer-contracts.js';
import { canonicalJson, digest, parseReleaseDescriptor } from '../release-descriptor.js';
import type { ReleaseDescriptor } from '../release-descriptor.js';
import { privateRuntimeIdentity } from '../runtime-policy.js';
import { parseInstaller } from '../schemas.js';
import { bundleFixtureControl, installedControlFixture } from './_installed-control-fixture.js';
import { managerFixture } from './_manager-fixture.js';
import { ownedRuntimeHome } from './_owned-runtime-home.js';

const target: Target = { os: process.platform as Target['os'], arch: process.arch as Target['arch'], baseline: 'fixture' };
const targetName = `${target.os}-${target.arch}` as InstallerTarget;
const bootstrap = { url: 'https://fixture.invalid/bootstrap', sha256: 'a'.repeat(64), bytes: 10 };
const native = { url: 'https://fixture.invalid/native', sha256: 'b'.repeat(64), bytes: 10 };
const assets = { [targetName]: { target, bootstrap, native } };

function controlSource(entry: 'discovery-entry' | 'manager-entry'): string {
  return bundleFixtureControl(new URL(`../../../out/installer/${entry}.js`, import.meta.url), target);
}

type Capture = Awaited<ReturnType<typeof ownedRuntimeHome>>;
function harness(capture: Capture, source: string) {
  const script = join(capture.root, 'install.sh');
  writeFileSync(script, source, { mode: 0o700 });
  const tools = join(capture.root, 'trap-tools');
  mkdirSync(tools);
  const sentinel = join(capture.root, 'tool-called');
  for (const name of ['node', 'uname', 'curl', 'mktemp', 'mkdir', 'chmod', 'rm', 'tar']) {
    writeFileSync(join(tools, name), '#!/bin/sh\nprintf called > "$TRAP_SENTINEL"\nexit 99\n', { mode: 0o700 });
  }
  const launch = (home: string, additional: string[] = [], env: NodeJS.ProcessEnv = {}) => {
    const child = capture.trackChild(spawnFixture('/bin/sh', [script, '--inspect', '--home', home, '--installation-id', 'fixture', ...additional], {
      cwd: capture.root,
      env: { PATH: tools, TRAP_SENTINEL: sentinel, NODE_PATH: '/untrusted', NODE_OPTIONS: '--require=/untrusted',
        NODE_COMPILE_CACHE: join(capture.root, 'unexpected-cache'), ...env },
      stdio: ['ignore', 'pipe', 'pipe'],
    }));
    let stdout = '', stderr = '';
    child.stdout!.on('data', chunk => { stdout += String(chunk); });
    child.stderr!.on('data', chunk => { stderr += String(chunk); });
    const done = once(child, 'close').then(([code, signal]) => ({ code, signal, stdout, stderr }));
    return { child, done };
  };
  const read = async (home: string, additional?: string[]) => {
    const { code, stdout, stderr } = await launch(home, additional).done;
    assert.equal(code, 0, stderr);
    assert.equal(stderr, '');
    assert.equal(stdout.indexOf('\n'), stdout.length - 1);
    return parseInstaller('installationInspection', JSON.parse(stdout) as unknown);
  };
  return { launch, read, sentinel, script };
}

test('fresh discovery is read-only without Node, network, daemon or publication tools', async () => {
  const capture = await ownedRuntimeHome('id-');
  try {
    const h = harness(capture, renderInstallerBootstrap('posix', assets, 'throw Error("fresh inspection must stop before Node");'));
    const fresh = join(capture.root, "x $(no) Ω's");
    assert.deepEqual(await h.read(join(fresh, 'nested')), { schemaVersion: 1, installationId: 'fixture', target, status: 'missing' });
    assert.equal(existsSync(fresh), false);
    mkdirSync(fresh);
    assert.equal((await h.read(fresh)).status, 'missing');
    assert.deepEqual(readdirSync(fresh), []);

    const legacy = join(capture.root, 'legacy'); mkdirSync(legacy);
    writeFileSync(join(legacy, 'daemon.pid'), 'legacy');
    assert.equal((await h.read(legacy)).status, 'unmanaged');
    mkdirSync(join(legacy, 'install'));
    assert.equal((await h.read(legacy)).status, 'uncertain');
    assert.deepEqual(readdirSync(join(legacy, 'install')), []);

    const linked = join(capture.root, 'linked');
    symlinkSync(fresh, linked); capture.allowFixtureSymlink(linked);
    assert.equal((await h.read(join(linked, 'missing'))).status, 'uncertain');
    const inaccessible = join(capture.root, 'inaccessible');
    mkdirSync(inaccessible, { mode: 0o000 });
    try {
      if (process.getuid?.() !== 0) assert.equal((await h.read(join(inaccessible, 'missing'))).status, 'uncertain');
    } finally { chmodSync(inaccessible, 0o700); }
    assert.equal(existsSync(h.sentinel), false);
    assert.equal(existsSync(join(capture.root, 'unexpected-cache')), false);
  } finally { await capture.cleanup(); }
});

type Fixture = Awaited<ReturnType<typeof managerFixture>>;
function editController(f: Fixture, update: (snapshot: ControllerSnapshot) => ControllerSnapshot): void {
  const owner = ControllerStore.acquire(f.location);
  try {
    const previous = owner.inspect();
    assert.equal(previous.kind, 'present');
    owner.commit({ ...update(previous.snapshot), revision: previous.snapshot.revision + 1 }, previous.snapshot.revision);
  } finally { owner.close(); }
}

function replaceFixtureManager(candidate: PreparedCandidate, receipt: '.release.json' | '.dev-release.json', source: string): void {
  const path = join(candidate.directory, candidate.manifest.managerEntry);
  const inventoryPath = join(candidate.directory, 'inventory.json');
  const receiptPath = join(candidate.directory, receipt);
  writeFileSync(path, source);
  const inventory = JSON.parse(readFileSync(inventoryPath, 'utf8'));
  const entry = inventory.files.find((row: { path: string }) => row.path === candidate.manifest.managerEntry);
  assert.ok(entry);
  entry.bytes = Buffer.byteLength(source); entry.sha256 = digest(source);
  const bytes = canonicalJson(inventory);
  writeFileSync(inventoryPath, bytes);
  const descriptor = JSON.parse(readFileSync(receiptPath, 'utf8'));
  descriptor.inventorySha256 = digest(bytes);
  if (receipt === '.dev-release.json') descriptor.manifest.payloadSha256 = descriptor.inventorySha256;
  writeFileSync(receiptPath, canonicalJson(descriptor));
}

test('canonical managed discovery binds bundle and dev selection to exact daemon evidence', async () => {
  const f = await managerFixture();
  try {
    const h = harness(f.capture!, renderInstallerBootstrap('posix', assets, controlSource('discovery-entry')));
    const manager = controlSource('manager-entry');
    writeFileSync(join(f.old.directory, f.old.manifest.managerEntry), manager);
    const writeMcpEntry = (directory: string) => {
      const entry = join(directory, INSTALLED_MCP_ENTRY);
      mkdirSync(dirname(entry), { recursive: true });
      writeFileSync(entry, 'export {};');
      return entry;
    };
    const bundleMcp = writeMcpEntry(f.old.directory);
    const runtime = await installedControlFixture(f.location, f.target, f.old, f.capture);
    const { installationId, daemonEndpoint } = f.location;
    const ctl = join(f.home, 'install/controller.json');
    editController(f, value => value);
    const owner = ControllerStore.acquire(f.location);
    try { owner.writeOperationData('previous', 'intent', { protocolVersion: 1, operationId: 'previous', installationId, action: 'install' }); }
    finally { owner.close(); }
    const initial = readFileSync(ctl);
    const id = { installationId, operationId: 'previous', candidateReleaseId: f.old.releaseId,
      candidateInventorySha256: f.old.inventorySha256, sessionId: 'ready-session', childInstanceId: 'ready-instance', completionNonce: 'a'.repeat(64) };
    const admission: LaunchAdmission = { ...id, schemaVersion: 1, purpose: 'activation', ownerNonce: 'b'.repeat(64),
      controllerRevision: 1, receiptPath: migrationReceiptPath(f.location, id) };
    const exact = { protocolVersion: 1, installationId, releaseId: f.old.releaseId, instanceId: id.childInstanceId, state: 'ready' };
    let live = exact;
    const calls: string[] = [];
    const server = createServer(socket => socket.once('data', bytes => {
      const frame = JSON.parse(String(bytes));
      calls.push(frame.method);
      assert.deepEqual(frame.params, { installationId, capability: id.completionNonce });
      socket.end(JSON.stringify({ id: frame.id, result: live }) + '\n');
    }));
    const dataLock = join(f.home, 'install/daemon-data.lock');
    assert.equal(existsSync(dataLock), false);
    try {
      server.listen(daemonEndpoint.address);
      await once(server, 'listening');
      chmodSync(daemonEndpoint.address, 0o600);
      const socket = lstatSync(daemonEndpoint.address, { bigint: true });
      writeFileSync(join(f.home, 'install/daemon-identity.json'), canonicalJson({
        schemaVersion: 1, admission, socket: { device: socket.dev.toString(), inode: socket.ino.toString() },
        ready: { identity: exact, endpoint: daemonEndpoint, sessionId: id.sessionId, completionNonce: id.completionNonce,
          candidateInventorySha256: id.candidateInventorySha256 },
      }), { mode: 0o600 });

      const ready = await h.read(f.home, ['--operation-id', 'previous']);
      assert.equal(ready.status, 'ready', JSON.stringify({ ready, calls }));
      assert.deepEqual(ready.daemon, { releaseId: 'old', instanceId: 'ready-instance', endpoint: daemonEndpoint });
      assert.equal(ready.selected?.mode, 'bundle');
      assert.deepEqual(ready.launch, { operationId: 'previous', match: 'last' });
      assert.equal(ready.selected?.node, runtime.node);
      assert.equal(ready.selected?.mcpEntry, bundleMcp);
      writeFileSync(bundleMcp, '//changed!');
      const changedMcp = await h.read(f.home);
      assert.equal(changedMcp.status, 'uncertain');
      assert.equal(changedMcp.selected, undefined);
      writeFileSync(bundleMcp, 'export {};');
      live = { ...exact, instanceId: 'foreign-instance' };
      const foreign = await h.read(f.home, ['--operation-id', 'previous']);
      assert.equal(foreign.status, 'uncertain');
      assert.equal(foreign.daemon, undefined);
      assert.deepEqual(foreign.launch, { operationId: 'previous', match: 'uncorrelated' });
      assert.deepEqual(calls, ['daemon.lifecycleStatus', 'daemon.lifecycleStatus']);
      assert.deepEqual(readFileSync(ctl), initial);

      const operationId = 'active-during-conflict';
      editController(f, value => ({ ...value, installation: { ...value.installation, operationId },
        operation: { operationId, phase: 'preparing', predecessorId: f.old.releaseId } }));
      const conflicting = await h.read(f.home, ['--operation-id', operationId]);
      assert.equal(conflicting.status, 'uncertain', 'a live identity mismatch takes precedence over the active operation');
      assert.equal(conflicting.daemon, undefined);
      assert.equal(conflicting.retry, undefined);
      assert.deepEqual(conflicting.launch, { operationId, match: 'uncorrelated' });
      editController(f, value => ({ ...value, installation: { ...value.installation, operationId: undefined }, operation: undefined }));
    } finally {
      if (server.listening) { server.close(); await once(server, 'close'); }
    }

    const request: ShutdownRequest = { operationId: 'stopped', expectedInstanceId: id.childInstanceId, mode: 'graceful',
      completionEndpoint: join(f.home, 's0123456789'), completionNonce: 'c'.repeat(64) };
    const shutdown = join(f.home, 'install/operations/stopped/shutdown.json');
    mkdirSync(dirname(shutdown), { recursive: true, mode: 0o700 });
    writeFileSync(shutdown, canonicalJson(request), { mode: 0o600 });
    publishShutdownExit(f.location, request, { operationId: request.operationId, instanceId: request.expectedInstanceId,
      completionNonce: request.completionNonce, resourceOwnershipReleased: true });
    editController(f, value => ({ ...value, lastResult: { operationId: request.operationId, phase: 'stopped', candidateId: 'old' } }));
    const stopped = await h.read(f.home, ['--operation-id', 'previous']);
    assert.equal(stopped.status, 'stopped');
    assert.deepEqual(stopped.launch, { operationId: 'previous', match: 'uncorrelated' });
    assert.equal(existsSync(dataLock), false, 'the observation used the authenticated daemon and exit evidence without opening a data lease');

    const upgrade = 'retained-upgrade';
    const upgradeOwner = ControllerStore.acquire(f.location);
    try {
      const current = upgradeOwner.inspect();
      assert.equal(current.kind, 'present');
      const incumbent = JSON.parse(readFileSync(join(f.old.directory, '.release.json'), 'utf8')) as ReleaseDescriptor;
      const descriptor = parseReleaseDescriptor({ ...incumbent, manifest: { ...incumbent.manifest, releaseId: f.next.releaseId } }, { target, predecessorId: f.old.releaseId });
      const descriptorSha256 = digest(canonicalJson(descriptor));
      const acceptedOfferId = digest(canonicalJson({ location: f.location, current: f.old.releaseId,
        delivery: current.snapshot.installation.delivery, descriptor: descriptorSha256 }));
      upgradeOwner.writeOperationData(upgrade, 'release-offer', { schemaVersion: 2, kind: 'bundle', descriptor, descriptorSha256 });
      upgradeOwner.writeOperationData(upgrade, 'intent', { protocolVersion: 1, operationId: upgrade, installationId, action: 'upgrade', acceptedOfferId });
      const control = await openOperationControl(f.location, upgradeOwner, upgrade, 'f'.repeat(64), async () => {
        throw new Error('observation must not ask the owner to mutate');
      }, true);
      try {
        upgradeOwner.commit({ ...current.snapshot, revision: current.snapshot.revision + 1,
          installation: { ...current.snapshot.installation, operationId: upgrade },
          operation: { operationId: upgrade, phase: 'preparing', predecessorId: f.old.releaseId } }, current.snapshot.revision);
        const busy = await h.read(f.home);
        assert.equal(busy.status, 'busy');
        assert.equal(busy.retry, undefined);
      } finally { await control.close(); }
    } finally { upgradeOwner.close(); }
    const abandoned = await h.read(f.home);
    assert.equal(abandoned.status, 'blocked');
    assert.equal(abandoned.active?.phase, 'preparing');
    assert.deepEqual(abandoned.retry, { kind: 'upgrade', operationId: upgrade });
    editController(f, value => ({ ...value, installation: { ...value.installation, operationId: undefined }, operation: undefined }));

    const delivery = { mode: 'dev' as const, repository: join(f.home, 'unavailable-source'), branch: 'installer' };
    const sourceOffer = createDevSourceOffer({ kind: 'dev-source', delivery, sourceCommit: f.next.manifest.sourceCommit,
      target, runtime: runtime.identity, recipeVersion: 'dev-v2-app-only' });
    const dev = { ...f.next, releaseId: sourceOffer.releaseId, directory: join(f.home, 'releases', sourceOffer.releaseId) };
    dev.manifest = { ...dev.manifest, releaseId: dev.releaseId, runtime: runtime.identity };
    mkdirSync(dev.directory);
    writeFileSync(join(dev.directory, dev.manifest.managerEntry), manager);
    const devMcp = writeMcpEntry(dev.directory);
    await installedControlFixture(f.location, f.target, dev, f.capture);
    unlinkSync(join(dev.directory, '.release.json'));
    writeFileSync(join(dev.directory, '.dev-release.json'), canonicalJson({
      schemaVersion: 2, mode: 'dev', sourceOffer, manifest: { ...dev.manifest, payloadSha256: dev.inventorySha256 },
      inventorySha256: dev.inventorySha256, checkoutRelativePath: 'dev/checkouts/fixture',
    }), { mode: 0o600 });
    unlinkSync(join(f.home, 'install/daemon-identity.json'));
    editController(f, value => ({ ...value, installation: { ...value.installation, activeReleaseId: dev.releaseId, delivery } }));
    const selected = await h.read(f.home);
    assert.equal(selected.selected?.releaseId, dev.releaseId);
    assert.equal(selected.selected?.mode, 'dev');
    assert.equal(selected.selected?.mcpEntry, devMcp);
    assert.equal(selected.status, 'uncertain', 'the prior bundle exit does not prove dev stopped');

    const marker = join(f.home, 'legacy-manager-ran');
    replaceFixtureManager(dev, '.dev-release.json', `import {writeFileSync} from 'node:fs'; writeFileSync(${JSON.stringify(marker)}, 'ran');`);
    assert.equal((await h.read(f.home)).status, 'unsupported');
    assert.equal(existsSync(marker), false);
    assert.equal(existsSync(h.sentinel), false);
  } finally { await f.cleanup(); }
});

test('canonical POSIX discovery binds readiness to the selected timestamped dev version', async () => {
  const f = await managerFixture();
  try {
    const h = harness(f.capture!, renderInstallerBootstrap('posix', assets, controlSource('discovery-entry')));
    const { installationId, daemonEndpoint } = f.location;
    const runtime = await installedControlFixture(f.location, target, f.old, f.capture);
    const operationId = 'timestamped-install', attemptId = 'timestamped-attempt';
    const delivery = { mode: 'dev' as const, repository: join(f.home, 'unavailable-source'), branch: 'installer' };
    const sourceOffer = createDevSourceOffer({ kind: 'dev-source', delivery, sourceCommit: f.next.manifest.sourceCommit,
      target, runtime: runtime.identity, recipeVersion: 'dev-v2-app-only' });
    const releaseId = sourceOffer.releaseId;
    editController(f, value => ({ ...value, installation: { ...value.installation, activeReleaseId: undefined, delivery, operationId },
      operation: { operationId, phase: 'preparing' }, lastResult: undefined }));
    const owner = ControllerStore.acquire(f.location);
    let directory: string, inventorySha256: string;
    try {
      const version = owner.reserveDevVersion(operationId, new Date('2026-12-20T05:06:00Z'));
      directory = join(f.home, version.versionName);
      const payload = new Map<string, string | Buffer>([
        ['package.json', '{"type":"module"}'], ['package-lock.json', '{"packages":{"":{}}}'],
        ['bootstrap.mjs', '// controlled bootstrap'], ['manager.mjs', controlSource('manager-entry')],
        ['native/control.node', readFileSync(join(f.old.directory, 'native/control.node'))],
        [f.next.manifest.daemonEntry, 'export {};'], [f.next.manifest.tuiEntry, 'export {};'], [INSTALLED_MCP_ENTRY, 'export {};'],
      ]);
      for (const [relative, content] of payload) {
        const file = join(directory, relative);
        mkdirSync(dirname(file), { recursive: true, mode: 0o700 });
        writeFileSync(file, content, { mode: 0o644 });
      }
      const inventory = canonicalJson(await collectDevVersionInventory(directory, version));
      inventorySha256 = digest(inventory);
      const receipt = canonicalJson({ schemaVersion: 3, mode: 'dev', sourceOffer, inventorySha256, ...version,
        checkoutRelativePath: version.versionName, manifest: { ...f.next.manifest, releaseId, runtime: runtime.identity,
          payloadSha256: inventorySha256, compatiblePredecessors: [] } });
      writeFileSync(join(directory, 'inventory.json'), inventory, { mode: 0o600 });
      writeFileSync(join(directory, '.dev-release.json'), receipt, { mode: 0o600 });
      owner.writeOperationData(operationId, 'intent', { protocolVersion: 1, operationId, installationId, action: 'install' });
      owner.writeOperationData(operationId, 'dev-preparation', { schemaVersion: 2, installationId, operationId, attemptId, sourceOffer,
        workerNonce: 'n'.repeat(32), stage: 'prepared', coordinatorRunId: '00000000-0000-4000-8000-000000000001', ...version,
        ...devPreparationPaths(operationId, attemptId, version.versionName) });
      owner.writeDevVersionBinding({ schemaVersion: 1, installationId, operationId, releaseId, ...version,
        descriptorSha256: digest(receipt), inventorySha256 });
      const alias = join(f.home, 'daemon');
      symlinkSync(version.versionName, alias);
      f.capture!.allowFixtureSymlink(alias);
    } finally { owner.close(); }
    editController(f, value => ({ ...value, installation: { ...value.installation, activeReleaseId: releaseId, operationId: undefined },
      operation: undefined, lastResult: { operationId, phase: 'ready', candidateId: releaseId } }));

    const id = { installationId, operationId, candidateReleaseId: releaseId, candidateInventorySha256: inventorySha256,
      sessionId: 'dev-ready-session', childInstanceId: 'dev-ready-instance', completionNonce: 'a'.repeat(64) };
    const admission: LaunchAdmission = { ...id, schemaVersion: 1, purpose: 'activation', ownerNonce: 'b'.repeat(64),
      controllerRevision: 1, receiptPath: migrationReceiptPath(f.location, id) };
    const identity = { protocolVersion: 1, installationId, releaseId, instanceId: id.childInstanceId, state: 'ready' };
    let observed = identity;
    const server = createServer(socket => socket.once('data', bytes => {
      const frame = JSON.parse(String(bytes));
      assert.equal(frame.method, 'daemon.lifecycleStatus');
      assert.deepEqual(frame.params, { installationId, capability: id.completionNonce });
      socket.end(JSON.stringify({ id: frame.id, result: observed }) + '\n');
    }));
    try {
      server.listen(daemonEndpoint.address);
      await once(server, 'listening');
      chmodSync(daemonEndpoint.address, 0o600);
      const socket = lstatSync(daemonEndpoint.address, { bigint: true });
      writeFileSync(join(f.home, 'install/daemon-identity.json'), canonicalJson({
        schemaVersion: 1, admission, socket: { device: socket.dev.toString(), inode: socket.ino.toString() },
        ready: { identity, endpoint: daemonEndpoint, sessionId: id.sessionId, completionNonce: id.completionNonce, candidateInventorySha256: inventorySha256 },
      }), { mode: 0o600 });

      const ready = await h.read(f.home, ['--operation-id', operationId]);
      assert.equal(ready.status, 'ready', JSON.stringify(ready));
      assert.deepEqual(ready.daemon, { releaseId, instanceId: id.childInstanceId, endpoint: daemonEndpoint });
      assert.deepEqual(ready.launch, { operationId, match: 'last' });
      assert.equal(ready.selected?.mode, 'dev');
      assert.equal(ready.selected?.managerEntry, join(directory, 'manager.mjs'));
      assert.equal(ready.selected?.mcpEntry, join(directory, INSTALLED_MCP_ENTRY));
      assert.equal(ready.selected?.node, runtime.node);
      observed = { ...identity, instanceId: 'foreign-dev-instance' };
      const foreign = await h.read(f.home, ['--operation-id', operationId]);
      assert.equal(foreign.status, 'uncertain');
      assert.equal(foreign.daemon, undefined);
      assert.deepEqual(foreign.launch, { operationId, match: 'uncorrelated' });
      assert.equal(existsSync(h.sentinel), false);
    } finally {
      if (server.listening) { server.close(); await once(server, 'close'); }
    }
  } finally { await f.cleanup(); }
});

test('the canonical asset preserves verification and refuses malformed or cancelled inspector I/O', async () => {
  const f = await managerFixture();
  try {
    const source = renderInstallerBootstrap('posix', assets, controlSource('discovery-entry'));
    const h = harness(f.capture!, source);
    const script = Buffer.from(source);
    assert.ok(script.length > 128 * 1024, 'the executed fixture exercises the stdin lane beyond a single Linux argv limit');
    const releaseId = 'fixture-asset', sourceCommit = 'a'.repeat(40);
    verifyInstallerAssets({
      'install.sh': script,
      'installer-assets.json': Buffer.from(JSON.stringify({ schemaVersion: 1, publication: 'qualified', scriptVersion: releaseId, sourceCommit,
        assets: { 'install.sh': { bytes: script.length, sha256: digest(script) } } })),
      'release.json': Buffer.from(JSON.stringify({ schemaVersion: 2, publication: 'qualified', manifest: { releaseId, sourceCommit, target,
        runtime: privateRuntimeIdentity(target) }, bootstrap, native })),
    }, targetName);
    for (const args of [['--inspect'], ['--home', '/unsolicited'], ['--operation-id', '$(false)'], ['--expected-offer-id', 'unknown']]) {
      const rejected = await h.launch(f.home, args).done;
      assert.equal(rejected.code, 1);
      assert.equal(rejected.stdout, '');
    }
    const foreign = { ...target, arch: target.arch === 'arm64' ? 'x64' as const : 'arm64' as const };
    writeFileSync(h.script, renderInstallerBootstrap('posix', { [`${target.os}-${foreign.arch}`]: { target: foreign, bootstrap, native } }));
    const wrongTarget = await h.launch(f.home, [], { runtime_url: 'https://bad.invalid/ambient' }).done;
    assert.equal(wrongTarget.code, 1);
    assert.equal(wrongTarget.stdout, '');
    writeFileSync(h.script, source);

    const entry = join(f.old.directory, f.old.manifest.managerEntry);
    writeFileSync(entry, controlSource('manager-entry'));
    await installedControlFixture(f.location, f.target, f.old, f.capture);
    const unlistedMcp = join(f.old.directory, INSTALLED_MCP_ENTRY);
    mkdirSync(dirname(unlistedMcp), { recursive: true });
    writeFileSync(unlistedMcp, 'export {};');
    const withoutMembership = await h.read(f.home);
    assert.equal(withoutMembership.selected?.releaseId, f.old.releaseId);
    assert.equal(withoutMembership.selected?.mcpEntry, undefined);
    replaceFixtureManager(f.old, '.release.json', 'if (process.argv[2] === "--inspect-v1") process.stdout.write("{}\\n".repeat(40000));');
    assert.equal((await h.read(f.home)).status, 'uncertain');
    assert.equal(existsSync(h.sentinel), false);

    const marker = join(f.home, 'owned-inspector-pid');
    replaceFixtureManager(f.old, '.release.json', `import {writeFileSync} from 'node:fs';
if (process.argv[2] !== '--inspect-v1' || process.env.NODE_OPTIONS || process.env.NODE_PATH || process.env.NODE_COMPILE_CACHE
  || process.argv[process.argv.indexOf('--operation-id') + 1] !== 'exact-launch') process.exit(97);
writeFileSync(${JSON.stringify(marker)}, String(process.pid));
setInterval(() => {}, 1000);`);
    const invocation = h.launch(f.home, ['--operation-id', 'exact-launch']);
    assert.ok(await waitFor(() => existsSync(marker) || invocation.child.exitCode !== null, 90_000));
    assert.ok(existsSync(marker), 'the selected manager receives only eligible environment and literal args');
    const pid = Number(readFileSync(marker, 'utf8'));
    invocation.child.kill('SIGTERM');
    assert.equal((await invocation.done).code, 143);
    assert.throws(() => process.kill(pid, 0), { code: 'ESRCH' }, 'the owned inspector is drained before the shell exits');
    assert.equal(existsSync(join(f.capture!.root, 'unexpected-cache')), false);
  } finally { await f.cleanup(); }
});

test('canonical discovery verifies the live drain through the installed control path', async t => {
  const f = await managerFixture();
  const sockets = new Set<Socket>();
  const { installationId, daemonEndpoint } = f.location, releaseId = f.old.releaseId, operationId = 'drain';
  const instanceId = 'selected-instance';
  const identity = { protocolVersion: 1, installationId, releaseId, instanceId, state: 'ready' };
  const eligible = { operationId, identity: { ...identity, state: 'draining' }, eligible: true };
  let state = 'ready', proofReply: unknown = eligible, proofQueries = 0, timedOutConnections = 0;
  const server = createServer(socket => {
    sockets.add(socket);
    socket.once('close', () => sockets.delete(socket));
    socket.once('data', data => {
      const frame = JSON.parse(String(data));
      assert.equal(frame.method, 'daemon.lifecycleStatus');
      const { immediateStopOperationId, ...credentials } = frame.params;
      assert.deepEqual(credentials, { installationId, capability: 'a'.repeat(64) });
      let result: unknown = { ...identity, state };
      if (immediateStopOperationId !== undefined) {
        assert.equal(immediateStopOperationId, operationId);
        proofQueries++;
        if (proofReply === undefined) {
          socket.once('close', () => { timedOutConnections++; });
          return;
        }
        result = proofReply;
      }
      socket.end(JSON.stringify({ id: frame.id, result }) + '\n');
    });
  });
  try {
    const h = harness(f.capture!, renderInstallerBootstrap('posix', assets, controlSource('discovery-entry')));
    const managerEntry = join(f.old.directory, f.old.manifest.managerEntry);
    writeFileSync(managerEntry, controlSource('manager-entry'));
    const mcpEntry = join(f.old.directory, INSTALLED_MCP_ENTRY);
    mkdirSync(dirname(mcpEntry), { recursive: true });
    writeFileSync(mcpEntry, 'export {};');
    const runtime = await installedControlFixture(f.location, f.target, f.old, f.capture);
    editController(f, value => value);
    const data = { installationId, operationId: 'boot', candidateReleaseId: releaseId,
      candidateInventorySha256: f.old.inventorySha256, sessionId: 'boot-session', childInstanceId: instanceId, completionNonce: 'a'.repeat(64) };
    const admission: LaunchAdmission = { ...data, schemaVersion: 1, purpose: 'activation', ownerNonce: 'b'.repeat(64),
      controllerRevision: 1, receiptPath: migrationReceiptPath(f.location, data) };
    server.listen(daemonEndpoint.address);
    await once(server, 'listening');
    chmodSync(daemonEndpoint.address, 0o600);
    const socket = lstatSync(daemonEndpoint.address, { bigint: true });
    writeFileSync(join(f.home, 'install/daemon-identity.json'), canonicalJson({
      schemaVersion: 1, admission, socket: { device: socket.dev.toString(), inode: socket.ino.toString() },
      ready: { identity, endpoint: daemonEndpoint, sessionId: data.sessionId, completionNonce: data.completionNonce,
        candidateInventorySha256: data.candidateInventorySha256 },
    }), { mode: 0o600 });
    const ready = await h.read(f.home);
    assert.equal(ready.status, 'ready');
    assert.equal(ready.immediateStop, undefined);
    assert.deepEqual(ready.daemon, { releaseId, instanceId, endpoint: daemonEndpoint });
    assert.equal(proofQueries, 0);

    const request: ShutdownRequest = { operationId, mode: 'graceful', expectedInstanceId: instanceId,
      completionNonce: 'c'.repeat(64), completionEndpoint: join(f.home, 's0123456789') };
    state = 'draining';
    const owner = ControllerStore.acquire(f.location);
    try {
      const current = owner.inspect();
      if (current.kind !== 'present') assert.fail('fixture controller missing');
      const prior = current.snapshot;
      owner.writeOperationData(operationId, 'shutdown', request);
      owner.commit({ ...prior, revision: prior.revision + 1, installation: { ...prior.installation, operationId },
        operation: { operationId, phase: 'quiescing', predecessorId: releaseId } }, prior.revision);
      const readProgress = async () => {
        const result = await h.read(f.home);
        assert.equal(result.status, 'busy');
        assert.deepEqual(result.active, { operationId, phase: 'quiescing' });
        assert.deepEqual(result.selected, ready.selected);
        assert.deepEqual(result.last, ready.last);
        return result;
      };
      const peer = lifecycleShutdownPeer();
      const proof = { operationId, releaseId, instanceId };
      const inspect = async (signal: AbortSignal) => await peer.inspectImmediate(f.location, releaseId, request, signal) ? proof : undefined;
      const withOwner = async (run: () => Promise<void>, query?: typeof inspect) => {
        const control = await openOperationControl(f.location, owner, operationId, randomBytes(32).toString('hex'),
          async () => assert.fail('discovery must not ask the owner to mutate'), true, query);
        try { await run(); } finally { await control.close(); }
      };
      await t.test('canonical-discovery-publishes-exact-live-drain-only', async () => {
        await withOwner(async () => {
          const result = await readProgress();
          assert.deepEqual(result.immediateStop, proof);
          assert.equal(result.selected?.mcpEntry, mcpEntry);
          assert.equal(proofQueries, 1);
          assert.throws(() => parseInstaller('installationInspection', { ...result, immediateStop: { ...proof, capability: 'private' } }));
          assert.throws(() => parseInstaller('installationInspection', { ...result, immediateStop: { ...proof, operationId: 'foreign' } }));
          const raw = f.capture!.trackChild(spawnFixture(runtime.node, [managerEntry, '--inspect-v1',
            '--home', f.home, '--installation-id', installationId], { env: {}, stdio: ['ignore', 'pipe', 'pipe'] }));
          const closed = once(raw, 'close');
          const frame = parseInstaller('installationInspection', JSON.parse(await childLine(raw, 90_000)));
          assert.deepEqual(await closed, [0, null]);
          assert.equal(frame.status, 'busy');
          assert.equal(frame.immediateStop, undefined);
          assert.equal(proofQueries, 1);
        }, inspect);
      });
      await t.test('older-and-unsupported-peers-preserve-graceful-progress', async () => {
        const initialQueries = proofQueries;
        await withOwner(async () => { assert.equal((await readProgress()).immediateStop, undefined); });
        assert.equal(proofQueries, initialQueries);
        await withOwner(async () => {
          for (const response of [eligible.identity, { ...eligible, eligible: false }, { ...eligible, extra: true }, undefined]) {
            proofReply = response;
            const before = proofQueries;
            assert.equal((await readProgress()).immediateStop, undefined);
            assert.equal(proofQueries, before + 1);
          }
          assert.ok(await waitFor(() => timedOutConnections === 1, 2_000));
        }, inspect);
      });
      await t.test('stale-owner-or-instance-withholds-eligibility', async () => {
        proofReply = { ...eligible, identity: { ...eligible.identity, instanceId: 'foreign-instance' } };
        await withOwner(async () => { assert.equal((await readProgress()).immediateStop, undefined); }, inspect);
        proofReply = eligible;
        await withOwner(async () => { assert.equal((await readProgress()).immediateStop, undefined); }, async signal => {
          const verified = await inspect(signal);
          assert.deepEqual(verified, proof);
          owner.writeOperationData(operationId, 'control', { ...owner.readOperationData(operationId, 'control') as object,
            ownerNonce: '0'.repeat(64) }, true);
          return verified;
        });
        await withOwner(async () => { assert.equal((await readProgress()).immediateStop, undefined); },
          async () => ({ ...proof, releaseId: f.next.releaseId }));
        await withOwner(async () => {
          const result = await h.read(f.home);
          assert.equal(result.status, 'uncertain');
          assert.equal(result.selected, undefined);
          assert.equal(result.immediateStop, undefined);
        }, async signal => {
          const verified = await inspect(signal), draining = owner.inspect();
          if (draining.kind !== 'present') assert.fail('fixture controller missing');
          const { snapshot } = draining;
          owner.commit({ ...snapshot, revision: snapshot.revision + 1,
            installation: { ...snapshot.installation, activeReleaseId: f.next.releaseId } }, snapshot.revision);
          return verified;
        });
      });
    } finally { owner.close(); }
    assert.equal(existsSync(h.sentinel), false);
  } finally {
    for (const socket of sockets) socket.destroy();
    if (server.listening) await new Promise<void>(resolve => server.close(() => resolve()));
    await f.cleanup();
  }
});
