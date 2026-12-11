/* Copyright (c) Procix Software India. Licensed under the MIT License. */
import assert from 'node:assert/strict';
import test from 'node:test';
import type { TestContext } from 'node:test';
import { createHash, createPrivateKey, createPublicKey, sign } from 'node:crypto';
import { chmodSync, existsSync, mkdtempSync, readFileSync, rmSync, symlinkSync, unlinkSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import vectors from '../../assets/wsl/wsl-authority-v1.vectors.json' with { type: 'json' };
import { canonicalJson } from '../../design/corpus/canonical.js';
import { WslAdmissionVerifier, wslAuthoritySigningBytes } from '../wsl-runtime-admission.js';
import type { WslAdmissionRequest, WslLiveAdmissionObservation, WslApplicationOperation, WslInstallerOperation } from '../wsl-runtime-admission.js';
import { WslAdmissionFloorStore } from '../wsl-floor-store.js';
import type { WslAuthorityRole } from '../wsl-floor-store.js';
import { fingerprintWslExecutionV1 } from '../wsl-evidence.js';

const clone = <T>(v: T): T => structuredClone(v);
const hash = (bytes: string | Uint8Array) => createHash('sha256').update(bytes).digest('hex');
const rootKey = createPublicKey({ key: Buffer.from(vectors.publicKeys.root, 'base64'), format: 'der', type: 'spki' });
function fixturePrivate(name: string) {
 const seed = createHash('sha256').update('insrc WSL test-only ' + name).digest();
 return createPrivateKey({ key: Buffer.concat([Buffer.from('302e020100300506032b657004220420', 'hex'), seed]), format: 'der', type: 'pkcs8' });
}
function signed(domain: 'trust' | WslAuthorityRole, body: unknown, key = domain === 'trust' ? 'root' : domain): string {
 const payload = Buffer.from(canonicalJson(body));
 return canonicalJson({ payload: payload.toString('base64'), signature: sign(null, wslAuthoritySigningBytes(domain, body), fixturePrivate(key)).toString('base64') });
}
function request(role: WslAuthorityRole): WslAdmissionRequest {
 const base = { role, context: clone(vectors.context[role]), policy: vectors.policy, envelope: vectors.grants[role].wire };
 return (role === 'installer' ? { ...base, operation: 'observe', bootstrapArtifactDigest: vectors.bootstrapArtifactDigest }
  : { ...base, operation: 'daemon', subject: clone(vectors.subject) }) as WslAdmissionRequest;
}
function setup(t: TestContext, role: WslAuthorityRole = 'qualification', fault?: (point: 'after-intent' | 'after-publication') => void) {
 const dir = mkdtempSync(join(tmpdir(), 'insrc-wsl-authority-'));
 t.after(() => rmSync(dir, { recursive: true, force: true }));
 const floors = new WslAdmissionFloorStore(dir, 'source', vectors.authorityId, fault);
 floors.initializeNew();
 const binding = vectors.context.qualification.binding;
 const observation = { context: clone(vectors.context[role]), environment: clone(vectors.environment),
  anchor: role === 'installer' ? null : { purpose: role, installationId: binding.installationId, stateRoot: binding.stateRoot,
   harnessFingerprint: role === 'qualification' ? vectors.harnessFingerprint : null,
   fixtureNamespaceDigest: role === 'qualification' ? vectors.fixtureNamespaceDigest : null } } as WslLiveAdmissionObservation;
 const state = { trust: vectors.trust.wire, now: vectors.now, observation, secondObservation: undefined as WslLiveAdmissionObservation | undefined,
  trustCalls: 0, observationCalls: 0, installerCalls: 0, applicationCalls: 0, trustUnavailable: false, artifactUnavailable: false,
  waitTrust: undefined as Promise<void> | undefined };
 const deps = { lane: 'source' as const, rootKey, floors, now: () => state.now,
  readCurrentTrust: async () => { state.trustCalls++; if (state.trustUnavailable) throw new Error('unavailable authority');
   if (state.waitTrust) await state.waitTrust; return state.trust; },
  observeCurrent: async () => { state.observationCalls++; return state.observationCalls % 2 === 0 && state.secondObservation ? state.secondObservation : state.observation; },
  verifyInstallerArtifact: async () => { state.installerCalls++; if (state.artifactUnavailable) throw new Error('bootstrap/runtime drift'); },
  verifyApplicationArtifact: async () => { state.applicationCalls++; if (state.artifactUnavailable) throw new Error('release/runtime drift'); },
 };
 const verifier = new WslAdmissionVerifier(deps);
 return { dir, floors, verifier, state, deps, read: () => floors.exclusive(async access => access.read()) };
}

test('WSL independent OpenSSL fixtures verify exact signing domains and frozen subjects', async t => {
 assert.equal(hash(rootKey.export({ format: 'der', type: 'spki' })), vectors.authorityId);
 assert.equal(hash(vectors.policy), vectors.policyDigest);
 assert.equal(fingerprintWslExecutionV1(vectors.subject).fingerprint, vectors.artifactFingerprint);
 assert.equal(hash(wslAuthoritySigningBytes('trust', vectors.trust.body)), vectors.trust.frameSha256);
 for (const role of ['installer', 'qualification', 'production'] as const) {
  assert.equal(hash(wslAuthoritySigningBytes(role, vectors.grants[role].body)), vectors.grants[role].frameSha256);
  const env = setup(t, role), result = await env.verifier.verify(request(role));
  assert.equal(result.role, role);
  assert.equal(result.grantDigest, vectors.grants[role].wireDigest);
  assert.equal(result.admissionPolicyDigest, vectors.policyDigest);
  assert.equal(result.environmentFingerprint, vectors.grants[role].body.payload.environmentFingerprint);
  assert.ok(Object.isFrozen(result)); assert.ok(Object.isFrozen(result.context));
  assert.equal((await env.read()).roles[role].sequence, 10);
 }
});

test('WSL installer requires no daemon or selected payload and admits fixed controls only', async t => {
 const env = setup(t, 'installer');
 for (const operation of ['prepare', 'observe', 'enroll', 'status', 'install', 'recovery']) {
  const req = request('installer'); Object.assign(req, { operation: operation as WslInstallerOperation });
  await env.verifier.verify(req);
 }
 assert.equal(env.state.installerCalls, 6); assert.equal(env.state.applicationCalls, 0);
 for (const operation of ['daemon', 'rpc', 'mcp', 'terminal', 'control', 'arbitrary-shell']) {
  await assert.rejects(env.verifier.verify({ ...request('installer'), operation } as WslAdmissionRequest));
 }
 for (const envelope of [canonicalJson({ role: 'installer', authenticatedArtifactDigest: vectors.bootstrapArtifactDigest }),
  canonicalJson({ role: 'production', signedGrantDigest: vectors.grants.production.wireDigest }),
  canonicalJson({ digest: vectors.artifactFingerprint, actorsClosed: true, result: 'pass' })]) {
  await assert.rejects(env.verifier.verify({ ...request('installer'), envelope }));
 }
 assert.equal(env.state.installerCalls, 6);
});

test('WSL qualification and production admit full isolated or production entry families with unchanged measured policy', async t => {
 for (const role of ['qualification', 'production'] as const) {
  const env = setup(t, role);
  for (const operation of ['daemon', 'cli', 'rpc', 'mcp', 'terminal', 'control'] as const) {
   const req = request(role); Object.assign(req, { operation: operation as WslApplicationOperation });
   await env.verifier.verify(req);
  }
  assert.equal(env.state.applicationCalls, 6);
  assert.equal(env.state.installerCalls, 0);
  assert.equal(hash(vectors.policy), vectors.policyDigest);
  const altered = JSON.parse(vectors.policy); altered.publicEnabled = true;
  await assert.rejects(env.verifier.verify({ ...request(role), policy: canonicalJson(altered) }));
 }
 const env = setup(t, 'production');
 const noReceipt = clone(vectors.grants.production.body) as Record<string, any>;
 delete noReceipt['payload']['deliveryReceiptDigest'];
 await assert.rejects(env.verifier.verify({ ...request('production'), envelope: signed('production', noReceipt) }));
 assert.equal(env.state.applicationCalls, 0);
});

test('WSL qualification signatures and evidence never promote production or cross authority lanes', async t => {
 const env = setup(t, 'production');
 await assert.rejects(env.verifier.verify({ ...request('production'), envelope: vectors.grants.qualification.wire }));
 const body = clone(vectors.grants.production.body);
 await assert.rejects(env.verifier.verify({ ...request('production'), envelope: signed('production', body, 'qualification') }));
 await assert.rejects(env.verifier.verify({ ...request('production'), envelope: signed('qualification', body, 'production') }));
 const wrongLane = { ...body, lane: 'managed' };
 await assert.rejects(env.verifier.verify({ ...request('production'), envelope: signed('production', wrongLane) }));
 const qualificationAnchor = clone(env.state.observation); qualificationAnchor.anchor!.purpose = 'qualification';
 env.state.observation = qualificationAnchor;
 await assert.rejects(env.verifier.verify(request('production')));
 assert.equal(env.state.applicationCalls, 0);
 const state = await env.read(); assert.equal(state.roles.production.sequence, 0);
 assert.equal(state.roles.qualification.sequence, 0);
});

test('WSL admission refuses changed registration UID home generation boot mount runtime and fixture identity', async t => {
 const mutations: ((observation: any) => void)[] = [
  x => { x.context.binding.registrationIdentity += '-replaced'; },
  x => { x.context.binding.linuxUid++; }, x => { x.context.binding.linuxHome += '-other'; },
  x => { x.context.binding.generation++; }, x => { x.environment.selection.generation++; },
  x => { x.environment.backingIdentity += '-other'; }, x => { x.environment.mounts[0].sourceIdentity += '-other'; },
  x => { x.anchor.installationId = '11111111-1111-4111-8111-111111111111'; },
  x => { x.anchor.harnessFingerprint = 'e'.repeat(64); }, x => { x.anchor.fixtureNamespaceDigest = 'e'.repeat(64); },
  x => { x.anchor.purpose = 'production'; },
 ];
 for (const mutate of mutations) {
  const env = setup(t); mutate(env.state.observation);
  await assert.rejects(env.verifier.verify(request('qualification')));
  assert.equal(env.state.applicationCalls, 0);
 }
 const drift = setup(t); drift.state.secondObservation = clone(drift.state.observation);
 drift.state.secondObservation.environment.observation.bootId = '11111111-1111-4111-8111-111111111111';
 await assert.rejects(drift.verifier.verify(request('qualification')));
 assert.equal((await drift.read()).roles.qualification.sequence, 0);
 const runtime = setup(t); runtime.state.artifactUnavailable = true;
 await assert.rejects(runtime.verifier.verify(request('qualification')));
 assert.equal((await runtime.read()).roles.qualification.sequence, 0);
 const changedBytes = setup(t); const req = request('qualification');
 Object.assign(req, { subject: { ...vectors.subject, trees: { ...vectors.subject.trees, node: 'e'.repeat(64) } } });
 await assert.rejects(changedBytes.verifier.verify(req)); assert.equal(changedBytes.state.applicationCalls, 0);
});

test('WSL floors durably retain minimum sequences and revocations even when requests fail', async t => {
 const env = setup(t); await env.verifier.verify(request('qualification'));
 const revoked = clone(vectors.trust.body); revoked.epoch = 2; revoked.roles.qualification.minimumSequence = 100;
 revoked.revokedKeyIds.push('qualification-key'); env.state.trust = signed('trust', revoked);
 await assert.rejects(env.verifier.verify(request('qualification')));
 let floor = await env.read(); assert.equal(floor.trustEpoch, 2); assert.equal(floor.roles.qualification.minimumSequence, 100);
 assert.deepEqual(floor.revokedKeyIds, ['qualification-key']); assert.equal(floor.roles.qualification.sequence, 10);
 env.state.trust = vectors.trust.wire;
 await assert.rejects(env.verifier.verify(request('qualification')));
 const rollback = clone(vectors.trust.body); rollback.epoch = 3;
 env.state.trust = signed('trust', rollback);
 await assert.rejects(env.verifier.verify(request('qualification')));
 floor = await env.read(); assert.equal(floor.trustEpoch, 3); assert.equal(floor.roles.qualification.minimumSequence, 100);
 assert.deepEqual(floor.revokedKeyIds, ['qualification-key']);
 const omitRevocation = clone(rollback); omitRevocation.epoch = 4; omitRevocation.roles.qualification.minimumSequence = 100;
 env.state.trust = signed('trust', omitRevocation);
 await assert.rejects(env.verifier.verify(request('qualification')));
 assert.deepEqual((await env.read()).revokedKeyIds, ['qualification-key']);
});

test('WSL role high-water marks allow exact retry but reject rollback and same-sequence equivocation', async t => {
 const env = setup(t); await env.verifier.verify(request('qualification'));
 await env.verifier.verify(request('qualification'));
 const body = clone(vectors.grants.qualification.body); body.payload.sequence = 9;
 await assert.rejects(env.verifier.verify({ ...request('qualification'), envelope: signed('qualification', body) }));
 body.payload.sequence = 10; body.payload.harnessFingerprint = 'e'.repeat(64);
 env.state.observation.anchor!.harnessFingerprint = body.payload.harnessFingerprint;
 await assert.rejects(env.verifier.verify({ ...request('qualification'), envelope: signed('qualification', body) }));
 body.payload.sequence = 11;
 await env.verifier.verify({ ...request('qualification'), envelope: signed('qualification', body) });
 const floor = await env.read(); assert.equal(floor.roles.qualification.sequence, 11);
 assert.equal(floor.roles.production.sequence, 0); assert.equal(floor.roles.installer.sequence, 0);
});

test('WSL authority refuses stale unavailable malformed or equivocal signed metadata without fallback', async t => {
 for (const mutate of [
  (v: any) => { v.notBefore = 3000; }, (v: any) => { v.expiresAt = 2000; },
  (v: any) => { v.expiresAt = 999999; }, (v: any) => { v.epoch = 0; },
  (v: any) => { v.roles.production.publicKey = v.roles.qualification.publicKey; },
  (v: any) => { v.roles.production.keyId = v.roles.qualification.keyId; },
  (v: any) => { v.unknown = true; },
 ]) {
  const env = setup(t); const body = clone(vectors.trust.body); mutate(body); env.state.trust = signed('trust', body);
  await assert.rejects(env.verifier.verify(request('qualification'))); assert.equal(env.state.applicationCalls, 0);
 }
 const unavailable = setup(t); unavailable.state.trustUnavailable = true;
 await assert.rejects(unavailable.verifier.verify(request('qualification')));
 assert.equal(unavailable.state.applicationCalls, 0);
 const clock = setup(t); await clock.verifier.verify(request('qualification')); clock.state.now--;
 await assert.rejects(clock.verifier.verify(request('qualification')));
 const equivocal = setup(t); await equivocal.verifier.verify(request('qualification'));
 const body = clone(vectors.trust.body); body.roles.production.minimumSequence++;
 equivocal.state.trust = signed('trust', body);
 await assert.rejects(equivocal.verifier.verify(request('qualification')));
 const malformed = setup(t);
 for (const envelope of [vectors.grants.qualification.wire.replace('{', '{"payload":"duplicate",'),
  canonicalJson({ payload: 'YQ==', signature: 'AA==' }), canonicalJson({ publicKey: vectors.publicKeys.qualification, actorsClosed: true })]) {
  await assert.rejects(malformed.verifier.verify({ ...request('qualification'), envelope }));
 }
 assert.equal(malformed.state.applicationCalls, 0);
});

test('WSL floor publication interrupts fence subsequent admission instead of guessing a committed outcome', async t => {
 for (const point of ['after-intent', 'after-publication'] as const) {
  const env = setup(t, 'qualification', where => { if (where === point) throw new Error('simulated crash'); });
  await assert.rejects(env.verifier.verify(request('qualification')));
  assert.ok(existsSync(join(env.dir, 'pending.json'))); assert.equal(env.state.applicationCalls, 0);
  await assert.rejects(env.verifier.verify(request('qualification')));
  assert.throws(() => env.floors.initializeNew());
 }
});

test('WSL floor ownership refuses missing unsafe or redirected state and serializes concurrent admissions', async t => {
 const missing = setup(t); unlinkSync(join(missing.dir, 'floor.json'));
 await assert.rejects(missing.verifier.verify(request('qualification'))); assert.equal(missing.state.trustCalls, 0);
 const unsafe = setup(t); chmodSync(join(unsafe.dir, 'floor.json'), 0o666);
 await assert.rejects(unsafe.verifier.verify(request('qualification'))); assert.equal(unsafe.state.trustCalls, 0);
 const redirected = setup(t); unlinkSync(join(redirected.dir, 'floor.json'));
 symlinkSync('/etc/passwd', join(redirected.dir, 'floor.json'));
 await assert.rejects(redirected.verifier.verify(request('qualification'))); assert.equal(redirected.state.trustCalls, 0);
 const concurrent = setup(t); let release!: () => void;
 concurrent.state.waitTrust = new Promise<void>(resolve => { release = resolve; });
 const first = concurrent.verifier.verify(request('qualification'));
 assert.equal(concurrent.state.trustCalls, 1);
 await assert.rejects(concurrent.verifier.verify(request('qualification')));
 release(); await first;
 assert.equal((await concurrent.read()).roles.qualification.sequence, 10);
});

test('WSL rechecks current authority before committing a grant and retains a newly observed revocation', async t => {
 const env = setup(t);
 const next = clone(vectors.trust.body); next.epoch = 2; next.revokedKeyIds.push('qualification-key');
 const revokedWire = signed('trust', next);
 const verifier = new WslAdmissionVerifier({ ...env.deps,
  verifyApplicationArtifact: async () => { env.state.applicationCalls++; env.state.trust = revokedWire; },
 });
 await assert.rejects(verifier.verify(request('qualification')));
 const floor = await env.read(); assert.equal(floor.trustEpoch, 2);
 assert.equal(floor.roles.qualification.sequence, 0); assert.deepEqual(floor.revokedKeyIds, ['qualification-key']);
});

test('WSL pins dependency ports and the authorized operation before any awaited observation', async t => {
 const env = setup(t, 'installer');
 let resume!: () => void;
 env.state.waitTrust = new Promise<void>(resolve => { resume = resolve; });
 const req = request('installer'); const pending = env.verifier.verify(req);
 Object.assign(req, { operation: 'arbitrary-shell' });
 Object.assign(env.deps, { rootKey: createPublicKey(fixturePrivate('untrusted')), readCurrentTrust: async () => 'untrusted' });
 resume();
 const admitted = await pending; assert.equal(admitted.operation, 'observe'); assert.equal(admitted.role, 'installer');
});
