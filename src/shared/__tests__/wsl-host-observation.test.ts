/* Copyright (c) Procix Software India. Licensed under the MIT License. */
import assert from 'node:assert/strict';
import test from 'node:test';
import type { TestContext } from 'node:test';
import { createHash, createPrivateKey, createPublicKey, sign } from 'node:crypto';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import vectors from '../../assets/wsl/wsl-authority-v1.vectors.json' with { type: 'json' };
import { canonicalJson } from '../../design/corpus/canonical.js';
import { WslAdmissionVerifier, wslAuthoritySigningBytes } from '../wsl-runtime-admission.js';
import type { WslAdmissionRequest, WslLiveAdmissionObservation } from '../wsl-runtime-admission.js';
import { WslAdmissionFloorStore } from '../wsl-floor-store.js';
import { fingerprintWslEnvironmentV1 } from '../wsl-evidence.js';
import { compareWslWindowsObservations, decodeWslWindowsObserverFrame, WslHostObservationProbe } from '../wsl-host-observation.js';
import { linuxProfile, linuxRoots, linuxObservation } from './fixtures/wsl-linux-observation.js';
import type { WslWindowsRegistrationObservationV1 } from '../wsl-host-observation.js';

// Synthetic data and public test-only signing seeds, never platform qualification.
const volume = '1122334455667788';
const directory = volume + '1'.repeat(32), disk = volume + '2'.repeat(32);
const registration = '12345678-1234-4234-8234-123456789abc';
const observation: WslWindowsRegistrationObservationV1 = {
 version: 1, layout: 'wsl-registration-vhd-v1', windowsOwnerSid: 'S-1-5-21-101-202-303-1001', distributionName: 'Ubuntu Work',
 registrationKey: registration, registrationIdentity: `wsl-reg-v1:${registration}:${directory}:${disk}`,
 distributionMode: 2, defaultUid: 1000, flags: 15, backingPath: `C:\\Users\\Fixture\\AppData\\Local\\wsl\\{${registration}}`,
 backingDirectoryIdentity: directory, backingFileIdentity: disk, parentIdentities: [volume+'0'.repeat(32), directory],
};
const frame = (phase: 'before' | 'after', data = observation) => canonicalJson({ version: 1, phase, observation: data });
const b64 = (value: string) => Buffer.from(value).toString('base64');
const bundle = (before = frame('before'), after = frame('after'), linux = canonicalJson({ ...linuxObservation(), registrationIdentity: observation.registrationIdentity })) =>
 canonicalJson({ version: 1, hostBeforeBase64: b64(before), hostAfterBase64: b64(after), linuxBase64: b64(linux) });
function setup(t: TestContext) {
 const dir = mkdtempSync(join(tmpdir(), 'insrc-wsl-host-observer-'));
 t.after(() => rmSync(dir, { recursive: true, force: true }));
 const selection = { ...vectors.context.installer.selection, registrationIdentity: observation.registrationIdentity };
 const context = { kind: 'selection' as const, selection };
 const environment = { ...structuredClone(vectors.environment), selection, backingIdentity: disk };
 const body = { ...structuredClone(vectors.grants.installer.body), context };
 body.payload.environmentFingerprint = fingerprintWslEnvironmentV1(environment).fingerprint;
 const seed = createHash('sha256').update('insrc WSL test-only installer').digest();
 const key = createPrivateKey({ key: Buffer.concat([Buffer.from('302e020100300506032b657004220420', 'hex'), seed]), format: 'der', type: 'pkcs8' });
 const envelope = canonicalJson({ payload: b64(canonicalJson(body)), signature: sign(null, wslAuthoritySigningBytes('installer', body), key).toString('base64') });
 const floors = new WslAdmissionFloorStore(dir, 'source', vectors.authorityId); floors.initializeNew();
 const state = { calls: 0, artifacts: 0, artifactUnavailable: false, portWire: bundle(), portRequests: [] as unknown[], revokeAfterProbe: false };
 const verifier = new WslAdmissionVerifier({ lane: 'source',
  rootKey: createPublicKey({ key: Buffer.from(vectors.publicKeys.root, 'base64'), format: 'der', type: 'spki' }), floors,
  now: () => vectors.now, readCurrentTrust: async () => vectors.trust.wire,
  observeCurrent: async () => ({ context, environment, anchor: null }) as WslLiveAdmissionObservation,
  verifyInstallerArtifact: async () => { state.artifacts++; if (state.artifactUnavailable) throw new Error('changed measured bootstrap'); },
  verifyApplicationArtifact: async () => { assert.fail('host observation must not admit an application'); },
 });
 const request: WslAdmissionRequest = { role: 'installer', operation: 'observe', context, policy: vectors.policy, envelope,
  bootstrapArtifactDigest: vectors.bootstrapArtifactDigest };
 const probe = new WslHostObservationProbe(verifier, { observe: async req => {
  state.calls++; state.portRequests.push(req); assert.ok(Object.isFrozen(req)); assert.ok(Object.isFrozen(req.context));
  if (state.revokeAfterProbe) state.artifactUnavailable = true;
  return state.portWire;
 } }, { profile: linuxProfile, roots: linuxRoots });
 return { probe, verifier, request, state, selection };
}

test('Fixed Windows probe rejects argv injection, localized identity, substituted registration and unauthenticated bootstrap', async t => {
 const f = setup(t);
 for (const context of [
  { ...f.request.context, selection: { ...f.selection, distributionName: 'Ubuntu Work" --exec attacker' } },
  { ...f.request.context, selection: { ...f.selection, linuxUser: 'developer; injected' } },
 ]) await assert.rejects(f.probe.run({ ...f.request, context } as WslAdmissionRequest));
 for (const envelope of [
  '{"authenticated":true}', '{"actorsClosed":true,"digest":"'+vectors.bootstrapArtifactDigest+'"}',
  vectors.grants.qualification.wire, f.request.envelope.toString().replace('signature":"', 'signature":"A'),
 ]) await assert.rejects(f.probe.run({ ...f.request, envelope }));
 await assert.rejects(f.probe.run({ ...f.request, executable: 'caller.exe' } as WslAdmissionRequest));
 assert.equal(f.state.calls, 0, 'invalid authority or caller-controlled dispatch must refuse before the fixed port');
 f.state.portWire = 'NAME                 STATE         VERSION\nUbuntu Work          Running       2';
 await assert.rejects(f.probe.run(f.request));
 const changed = { ...observation, backingFileIdentity: volume+'3'.repeat(32) };
 changed.registrationIdentity = `wsl-reg-v1:${registration}:${directory}:${changed.backingFileIdentity}`;
 f.state.portWire = bundle(frame('before'), frame('after', changed));
 await assert.rejects(f.probe.run(f.request));
 assert.equal(f.state.calls, 2);
});

test('WSL host data requires fresh genuine installer authority around the exact fixed operation', async t => {
 const f = setup(t);
 const data = await f.probe.run(f.request, 'cold');
 assert.equal(data.windows.registrationIdentity, observation.registrationIdentity);
 assert.equal(data.linux.uid, 1000); assert.equal(data.linux.user, 'developer'); assert.equal(data.linux.fixtureClosed, true);
 assert.ok(Object.isFrozen(data)); assert.ok(Object.isFrozen(data.windows)); assert.ok(Object.isFrozen(data.linux));
 assert.deepEqual(f.state.portRequests, [{ operation: 'observe-v1', context: f.request.context, budgetMs: 120000 }]);
 assert.equal(f.state.artifacts, 2);
 await f.probe.run(f.request);
 assert.equal((f.state.portRequests[1] as { budgetMs: number }).budgetMs, 15000);
 f.state.revokeAfterProbe = true;
 await assert.rejects(f.probe.run(f.request));
 const calls = f.state.calls;
 await assert.rejects(f.probe.run({ ...f.request, operation: 'daemon' } as WslAdmissionRequest));
 await assert.rejects(f.probe.run(f.request, 'arbitrary' as 'warm'));
 assert.equal(f.state.calls, calls);
});

test('WSL Windows frames reject malformed identity encoding unknown authority and partial native results', t => {
 const f = setup(t);
 for (const change of [
  { ...observation, layout: 'unknown-layout' }, { ...observation, windowsOwnerSid: 'not-a-SID' },
  { ...observation, backingPath: '\\\\host\\share' }, { ...observation, backingPath: 'C:\\a\\..\\b' },
  { ...observation, registrationIdentity: 'registry-name-alone' }, { ...observation, defaultUid: 4294967296 },
  { ...observation, parentIdentities: [volume+'4'.repeat(32)] }, { ...observation, backingFileIdentity: '0'.repeat(48) },
  { ...observation, authenticated: true }, { ...observation, flags: -1 },
  { ...observation, parentIdentities: [volume+'0'.repeat(32)+'\n', directory] },
  { ...observation, registrationKey: registration+'\n' },
 ]) assert.throws(() => decodeWslWindowsObserverFrame(canonicalJson({ version: 1, phase: 'before', observation: change })));
 for (const wire of [
  '{"version":1,"version":1,"phase":"unavailable","reason":"timeout"}',
  '{"version":1,"phase":"unavailable","reason":"timeout","actorsClosed":true}',
  '{"version":1,"phase":"before"}', '"Ubuntu Work"', '\ufeff'+frame('before'),
 ]) assert.throws(() => decodeWslWindowsObserverFrame(wire));
 assert.throws(() => decodeWslWindowsObserverFrame(Buffer.from([0xff])));
 assert.throws(() => decodeWslWindowsObserverFrame(' '.repeat(65537)));
 for (const phase of ['refused', 'unavailable']) {
  const wire = canonicalJson({ version: 1, phase, reason: 'registration-unavailable' });
  assert.equal(decodeWslWindowsObserverFrame(wire).phase, phase);
  assert.throws(() => compareWslWindowsObservations(wire, frame('after'), f.selection));
 }
 const different = { ...observation, defaultUid: 0 };
 assert.doesNotThrow(() => compareWslWindowsObservations(frame('before', different), frame('after', different), f.selection), 'default UID is never substituted for the explicitly selected account');
});

test('WSL host opaque Linux frames and bounded transport never turn missing data into capability evidence', async t => {
 const f = setup(t);
 for (const linux of ['', 'null', '[]', '{"uid":1,"uid":1000}', '{"uid":9007199254740992}', 'x'.repeat(32769)]) {
  f.state.portWire = bundle(frame('before'), frame('after'), linux); await assert.rejects(f.probe.run(f.request));
 }
 for (const extra of [
  { version: 1, hostBeforeBase64: b64(frame('before')), hostAfterBase64: b64(frame('after')), linuxBase64: 'e30=\n' },
  { version: 1, hostBeforeBase64: b64(frame('before')), hostAfterBase64: b64(frame('after')), linuxBase64: 'e30=', authenticated: true },
 ]) { f.state.portWire = canonicalJson(extra); await assert.rejects(f.probe.run(f.request)); }
 assert.throws(() => new WslHostObservationProbe({ verify: async () => true } as unknown as WslAdmissionVerifier, { observe: async () => bundle() }, { profile: linuxProfile, roots: linuxRoots }));
});
