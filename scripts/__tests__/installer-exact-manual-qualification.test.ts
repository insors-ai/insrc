import assert from 'node:assert/strict';
import { mkdtemp, mkdir, realpath, rm, writeFile } from 'node:fs/promises';
import { get } from 'node:http';
import { join } from 'node:path';
import { test } from 'node:test';
import { canonicalJson, digest } from '../../src/installer/release-descriptor.js';
import { privateRuntimeIdentity } from '../../src/installer/runtime-policy.js';
import { qualificationDeliveryFor, qualificationDeliveryHint, qualificationDeliverySocket } from '../../src/installer/qualification-delivery.js';
import type { QualificationDeliveryScope } from '../../src/installer/qualification-delivery.js';
import { openInstallerPrivateDelivery } from '../installer-private-delivery.mjs';
import { assessExactManualObservation } from '../run-exact-installer-qualification.mjs';

test('native-receipt-rejects-preflight-only-execution-and-unclosed-actor', () => {
  const scenario = { id: 'install-upgrade', surface: 'manual', mode: 'bundle' };
  const predecessor = { releaseId: 'before', sourceCommit: '1'.repeat(40) };
  const successor = { releaseId: 'after', sourceCommit: '2'.repeat(40) };
  const artifact = { bytes: 3, sha256: 'a'.repeat(64) };
  const roles = ['launcher', 'bootstrap', 'nativeBinding', 'runtimeArchive', 'runtimeExecutable',
    'predecessorBundle', 'predecessorManifest', 'successorBundle', 'successorManifest'];
  const artifacts = Object.fromEntries(roles.map(role => [role, artifact]));
  const inventory = { predecessor, successor, artifacts };
  const cleanup = { confirmedClosed: true, closureMode: 'owned-groups', transportClosed: true };
  const observed = {
    terminals: { predecessor: 'first terminal capture', successor: 'second terminal capture' },
    exits: { predecessor: 'first daemon exit evidence', successor: 'second daemon exit evidence' },
    predecessor: { ...predecessor, runtime: artifact, instanceId: 'first' },
    successor: { ...successor, runtime: artifact, instanceId: 'second' }, consumed: artifacts,
  };
  assert.throws(() => assessExactManualObservation({ inventory, scenario, observed: { consumed: artifacts }, cleanup }), /no live install/);
  assert.throws(() => assessExactManualObservation({ inventory, scenario, observed,
    cleanup: { ...cleanup, confirmedClosed: false } }), /closed actor evidence/);
  assert.throws(() => assessExactManualObservation({ inventory, scenario, observed,
    cleanup: { ...cleanup, transportClosed: false } }), /closed actor evidence/);
  assert.throws(() => assessExactManualObservation({ inventory, scenario, observed: { ...observed, consumed: {} }, cleanup }), /consume/);
  assert.throws(() => assessExactManualObservation({ inventory, scenario, observed: { ...observed, successor: observed.predecessor }, cleanup }), /outside the candidate/);
  assert.deepEqual(assessExactManualObservation({ inventory, scenario, observed, cleanup }), {
    transition: { predecessor, successor }, consumed: artifacts,
  });
});

test('private-delivery-capability-rejects-other-owner-and-candidate-roles', async t => {
  const root = await mkdtemp(join(await realpath('/tmp'), 'iq-'));
  const home = join(root, 'home'), scratch = join(root, 'scratch');
  await mkdir(home, { mode: 0o700 });
  await mkdir(scratch, { mode: 0o700 });
  const target = { os: process.platform === 'linux' ? 'linux' : 'darwin', arch: process.arch === 'x64' ? 'x64' : 'arm64',
    baseline: 'native-test' } as const;
  const scope: QualificationDeliveryScope = { target, home, scratch, installationId: 'iid-a', runId: 'phase-a',
    coordinatorRunId: 'coordinator-a', actorNonce: '1'.repeat(64), candidateSha256: '2'.repeat(64),
    scenarioId: 'install-upgrade', mode: 'bundle', surface: 'manual' };
  const archive = Buffer.from('sealed payload');
  await writeFile(join(root, 'payload.zip'), archive);
  const reference = { path: 'payload.zip', bytes: archive.length, sha256: digest(archive) };
  const url = new URL('https://example.invalid/after.zip');
  const before = new URL('https://example.invalid/before.zip');
  const manifest = { schemaVersion: 1, releaseId: 'before', sourceCommit: 'a'.repeat(40), target,
    runtime: privateRuntimeIdentity(target), payloadSha256: reference.sha256, daemonEntry: 'out/daemon/index.js',
    managerEntry: 'manager.mjs', tuiEntry: 'out/cli/index.js', protocolVersion: 1, compatiblePredecessors: [], migrations: [] };
  const manifestBytes = JSON.stringify(manifest);
  await writeFile(join(root, 'before.json'), manifestBytes);
  const asset = { url: before.href, bytes: reference.bytes, sha256: reference.sha256 };
  const descriptor = { schemaVersion: 3 as const, kind: 'installer-release-content' as const, manifest,
    inventorySha256: '3'.repeat(64), payload: asset, bootstrap: asset, native: asset };
  let ownerPresent = true;
  const broker = await openInstallerPrivateDelivery({ root, scope,
    assertOwner() { if (!ownerPresent) throw new Error('Owner lease disappeared'); },
    assets: new Map([[url.href, { role: 'successorBundle', reference, endpoint: 'successor' }],
      [before.href, { role: 'predecessorBundle', reference, endpoint: 'predecessor' }]]),
    descriptors: { predecessor: { content: descriptor, manifest: { path: 'before.json', bytes: Buffer.byteLength(manifestBytes), sha256: digest(manifestBytes) } } },
  });
  const oldHint = process.env[qualificationDeliveryHint];
  t.after(async () => {
    await broker.close();
    if (oldHint === undefined) delete process.env[qualificationDeliveryHint];
    else process.env[qualificationDeliveryHint] = oldHint;
    await rm(root, { recursive: true, force: true });
  });
  process.env[qualificationDeliveryHint] = broker.hint;
  const client = qualificationDeliveryFor(home, target, scope.installationId);
  assert.ok(client);
  const direct = async (scopeHeader: QualificationDeliveryScope, secret: string) => new Promise<number | undefined>((resolve, reject) => {
    const req = get({ socketPath: join(root, qualificationDeliverySocket), path: '/asset/' + Buffer.from(before.href).toString('base64url'),
      headers: { 'x-insrc-qualification-secret': secret, 'x-insrc-qualification-scope': Buffer.from(canonicalJson(scopeHeader)).toString('base64url') },
    }, result => { result.resume(); result.once('end', () => resolve(result.statusCode)); });
    req.once('error', reject);
  });
  const auth = JSON.parse(broker.hint) as { secret: string };
  assert.equal(await direct({ ...scope, coordinatorRunId: 'other-coordinator' }, auth.secret), 403);
  assert.equal(await direct({ ...scope, candidateSha256: 'e'.repeat(64) }, auth.secret), 403);
  assert.equal(await direct({ ...scope, home: join(root, 'another') }, auth.secret), 403);
  assert.equal(await direct(scope, '0'.repeat(64)), 403);
  assert.throws(() => qualificationDeliveryFor(join(root, 'another'), target), /no matching live owner/);

  const signal = AbortSignal.timeout(3000);
  assert.deepEqual(await client.resolve(undefined, signal), descriptor);
  await assert.rejects(client.assertContent({ ...descriptor, inventorySha256: '4'.repeat(64) }, signal), /no matching live owner/);
  const denied = await client.transport(url, signal);
  assert.equal(denied.status, 404);
  denied.body.resume();
  await denied.closed;
  const allowed = await client.transport(before, signal);
  assert.equal(allowed.status, 200);
  const chunks: Buffer[] = [];
  for await (const chunk of allowed.body) chunks.push(Buffer.from(chunk as Uint8Array));
  await allowed.closed;
  assert.deepEqual(Buffer.concat(chunks), archive);
  assert.deepEqual(await broker.observe(), { consumed: {
    predecessorManifest: { bytes: Buffer.byteLength(manifestBytes), sha256: digest(manifestBytes) },
    predecessorBundle: { bytes: archive.length, sha256: digest(archive) },
  }, errors: [] });
  broker.advance();
  const deniedOldRole = await client.transport(before, signal);
  assert.equal(deniedOldRole.status, 404);
  deniedOldRole.body.resume();
  await deniedOldRole.closed;
  ownerPresent = false;
  const missing = await client.transport(url, signal);
  assert.equal(missing.status, 500);
  missing.body.resume();
  await missing.closed;
  await broker.close();
  await assert.rejects(client.transport(url, signal), /no matching live owner/);
});
