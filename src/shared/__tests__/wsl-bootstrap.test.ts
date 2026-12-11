/* Copyright (c) Procix Software India. Licensed under the MIT License. */
import test from 'node:test';
import assert from 'node:assert/strict';
import { generateKeyPairSync } from 'node:crypto';
import { PassThrough } from 'node:stream';
import { setImmediate } from 'node:timers/promises';
import { canonicalJson } from '../../design/corpus/canonical.js';
import vectors from '../../assets/wsl/wsl-authority-v1.vectors.json' with { type: 'json' };
import { decodeWslBootstrapHeader, decodeWslBootstrapRequest, readWslBootstrapRecords, WslBootstrapHostChannel } from '../wsl-bootstrap-protocol.js';
import type { WslBootstrapHostOperation, WslBootstrapSink } from '../wsl-bootstrap-protocol.js';
import { decodeWslBootstrapPolicy, WSL_BOOTSTRAP_NODE_SHA256, wslBootstrapAdmissionPolicy, wslBootstrapDigest, wslBootstrapPaths, wslBootstrapEnvironmentInput } from '../wsl-bootstrap-policy.js';
import { WslHostProfileStore } from '../wsl-host-profiles.js';
import type { WslEnrollmentIntentV1 } from '../wsl-enrollment.js';
import { linuxProfile, linuxObservation } from './fixtures/wsl-linux-observation.js';
import { fingerprintWslEnvironmentV1 } from '../wsl-evidence.js';
import type { WslWindowsRegistrationObservationV1 } from '../wsl-host-observation.js';
import { enrollmentFixture } from './fixtures/wsl-enrollment.js';
import { openWslBootstrapFloors } from '../wsl-bootstrap-floors.js';
import { mkdirSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { PATHS } from '../paths.js';

// Protocol/cryptographic fixtures only; these tests do not assert VM qualification.
const intent: WslEnrollmentIntentV1 = { version: 1, enrollmentId: '12345678-1234-4234-8234-123456789abc',
 selection: vectors.context.installer.selection, bootstrapArtifactDigest: 'a'.repeat(64), installationPurpose: 'qualification' };
const request = { version: 1, operation: 'observe', intent, envelope: vectors.grants.installer.wire };
const line = (value: unknown) => Buffer.from(canonicalJson(value, 65536) + '\n');
async function collect(chunks: Uint8Array[]): Promise<unknown[]> {
 const records: unknown[] = []; for await (const value of readWslBootstrapRecords((async function* () { yield* chunks; })())) records.push(value); return records;
}
function sink() {
 const chunks: Uint8Array[] = [];
 const output: WslBootstrapSink = { write: (bytes, callback) => { chunks.push(Buffer.from(bytes)); callback(); } };
 return { output, chunks };
}
const reply = (sequence: number, operation: string, status = 'ok') => ({ version: 1, domain: 'wsl-s1-owner-reply-v1', sequence, operation, status });

test('Bootstrap floor registration survives loss or interruption without resetting authority replay state', {skip:process.platform!=='linux'||process.getuid?.()===0}, async t=>{
 const f=enrollmentFixture(t),cache=join(f.stage,'cache'),registry=join(cache,'authorities');
 mkdirSync(cache,{mode:0o700});mkdirSync(registry,{mode:0o700});writeFileSync(join(registry,'enrollment.lock'),'',{mode:0o600});
 const owner=await openWslBootstrapFloors(cache,f.scope,'source','a'.repeat(64));
 const root=owner.store.root;assert.equal((await owner.store.exclusive(async access=>access.read())).trustEpoch,0);owner.close();
 const original=readFileSync(join(root,'floor.json'));
 const guard=join(root,'guard');mkdirSync(guard,{mode:0o700});writeFileSync(join(guard,'owner.json'),JSON.stringify({owner:{pid:2147483646,startedAt:'linux:synthetic-gone-boot:1',commandLine:'synthetic dead owner'},nonce:intent.enrollmentId}),{mode:0o600});
 const log=join(f.stage,'daemon-log-sentinel');writeFileSync(log,'unchanged application log\n',{mode:0o600});const previousLog=PATHS.daemonLog;
 try{
  Object.defineProperty(PATHS,'daemonLog',{value:log});
  const reopened=await openWslBootstrapFloors(cache,f.scope,'source','a'.repeat(64));reopened.close();
  assert.equal(readFileSync(log,'utf8'),'unchanged application log\n');
  assert.ok(readdirSync(root).some(name=>name.startsWith('guard.quarantine-')));
 }finally{Object.defineProperty(PATHS,'daemonLog',{value:previousLog});}
 rmSync(root,{recursive:true});
 await assert.rejects(openWslBootstrapFloors(cache,f.scope,'source','a'.repeat(64)));
 assert.ok(readdirSync(registry).includes('source-'+'a'.repeat(64)+'.json'));
 mkdirSync(root,{mode:0o700});await assert.rejects(openWslBootstrapFloors(cache,f.scope,'source','a'.repeat(64)));
 writeFileSync(join(root,'floor.json'),original,{mode:0o600});
 writeFileSync(join(root,'pending.json'),'{}',{mode:0o600});await assert.rejects(openWslBootstrapFloors(cache,f.scope,'source','a'.repeat(64)));
 const incomplete='managed-'+'b'.repeat(64);
 writeFileSync(join(registry,incomplete+'.json'),canonicalJson({version:1,domain:'wsl-s1-bootstrap-authority-v1',lane:'managed',authorityId:'b'.repeat(64),root:join(registry,incomplete)}),{mode:0o600});
 await assert.rejects(openWslBootstrapFloors(cache,f.scope,'managed','b'.repeat(64)));
 assert.ok(!readdirSync(registry).includes(incomplete));
});

test('Fixed bootstrap requests reject caller code roots keys roles and application operations', () => {
 const good = decodeWslBootstrapRequest(canonicalJson(request)); assert.ok(Object.isFrozen(good.intent.selection));
 for (const operation of ['shell', 'rpc', 'daemon', 'terminal', 'control', 'install', 'purge']) assert.throws(() => decodeWslBootstrapRequest(canonicalJson({ ...request, operation })));
 for (const field of ['root', 'executable', 'command', 'args', 'policy', 'publicKey', 'trust', 'admitted']) assert.throws(() => decodeWslBootstrapRequest(canonicalJson({ ...request, [field]: true })));
 for (const invalid of [ { ...request, version: 2 }, { ...request, envelope: '' }, { ...request, envelope: 'x'.repeat(32769) },
  { ...request, operation: 'qualify', intent: { ...intent, installationPurpose: 'production' } },
  { ...request, intent: { ...intent, selection: { ...intent.selection, linuxHome: '/home/user/../outside' } } },
 ]) assert.throws(() => decodeWslBootstrapRequest(canonicalJson(invalid)));
});

test('Bootstrap record streaming preserves coalesced and split UTF-8 data while bounding every frame', async () => {
 const values = [{ a: '😀\u2028' }, null, 'x'.repeat(65534)];
 const bytes = Buffer.concat(values.map(line)), chunks: Buffer[] = [];
 for (let offset = 0; offset < bytes.length; offset += 3) chunks.push(bytes.subarray(offset, offset + 3));
 assert.deepEqual(await collect(chunks), values);
 assert.deepEqual(await collect([bytes]), values);
 for (const wire of [ '{"a":1,"a":2}\n', '{"a":1}\r\n', '{ "a":1}\n', '{"a":1}', '\n', '\ufeff{}\n', 'x'.repeat(65537) ]) await assert.rejects(collect([Buffer.from(wire)]));
 await assert.rejects(collect([Buffer.from([0xff, 10])]));
});

test('Private bootstrap headers admit only bounded correlated fixed owner operations', () => {
 const header = { version: 1, domain: 'wsl-s1-owner-request-v1', sequence: 1, operation: 'observe' };
 assert.equal(decodeWslBootstrapHeader(canonicalJson(header)).operation, 'observe');
 for (const invalid of [ { ...header, sequence: 0 }, { ...header, sequence: 2049 }, { ...header, sequence: 1.5 },
  { ...header, domain: 'app-control' }, { ...header, operation: 'spawn' }, { ...header, executable: '/bin/sh' },
 ]) assert.throws(() => decodeWslBootstrapHeader(canonicalJson(invalid)));
});

test('Fixed owner channel refuses concurrent requests mismatched replies and premature closure', async () => {
 const input = new PassThrough(), output = sink(), channel = new WslBootstrapHostChannel(input, output.output);
 const pending = channel.call('observe'); await setImmediate();
 await assert.rejects(channel.call('trust')); assert.equal(output.chunks.length, 2);
 input.end(Buffer.concat([line(reply(1, 'observe')), line({ value: 'data-only' })]));
 assert.deepEqual(await pending, { value: 'data-only' });
 assert.deepEqual(await collect(output.chunks), [{ version: 1, domain: 'wsl-s1-owner-request-v1', sequence: 1, operation: 'observe' }, null]);
 for (const header of [reply(2, 'observe'), reply(1, 'profile'), { ...reply(1, 'observe'), domain: 'caller-authority' }, reply(1, 'observe', 'unavailable')]) {
  const source = (async function* () { yield Buffer.concat([line(header), line(null)]); })();
  await assert.rejects(new WslBootstrapHostChannel(source, sink().output).call('observe'));
 }
 await assert.rejects(new WslBootstrapHostChannel((async function* () { yield line(reply(1, 'observe')); })(), sink().output).call('observe'));
 await assert.rejects(new WslBootstrapHostChannel((async function* () {})(), sink().output).call('shell' as WslBootstrapHostOperation));
});

test('Unavailable profile inspection leaves the serial channel usable for explicit create-only initialization', async () => {
 const profileId = intent.selection.profileId, output = sink();
 const initialized = { version: 1, domain: 'wsl-host-profile-v1', profileId, generation: 0, active: null, enrollmentId: null, operation: null, recoveryRequired: false };
 const source = (async function* () { yield Buffer.concat([line(reply(1, 'profile', 'unavailable')), line({ phase: 'unavailable' }), line(reply(2, 'profile')), line(initialized)]); })();
 const channel = new WslBootstrapHostChannel(source, output.output);
 const host = new WslHostProfileStore({ profile: async (_operation, wire) => canonicalJson(await channel.call('profile', JSON.parse(wire))) }, intent.selection.windowsOwnerSid);
 await assert.rejects(host.execute({ version: 1, operation: 'inspect', profileId, payload: { enrollmentId: intent.enrollmentId } }));
 assert.deepEqual(await host.execute({ version: 1, operation: 'initialize', profileId, payload: {} }), initialized);
 assert.equal(output.chunks.length, 4);
});

test('Bootstrap policy pins public authorities and owned runtime without a production enable switch', () => {
 const { publicKey } = generateKeyPairSync('rsa', { modulusLength: 3072 });
 const policy = { version: 1, domain: 'wsl-s1-bootstrap-policy-v1', lane: 'source', rootPublicKey: vectors.publicKeys.root,
  installerPublicKey: publicKey.export({ format: 'der', type: 'spki' }).toString('base64'), linuxProfile,
  sourceActorSha256: 'a'.repeat(64), contextProbeSha256: 'b'.repeat(64), inputsDigest: 'c'.repeat(64), nodeArchiveSha256: WSL_BOOTSTRAP_NODE_SHA256 };
 const good = decodeWslBootstrapPolicy(policy); assert.ok(Object.isFrozen(good.linuxProfile));
 const admission = JSON.parse(wslBootstrapAdmissionPolicy(good)); assert.equal(admission.authorityId, wslBootstrapDigest(Buffer.from(vectors.publicKeys.root, 'base64')));
 const linux={...linuxObservation(),bootId:'11111111-2222-4333-8444-555555555555'},windows:WslWindowsRegistrationObservationV1={version:1,layout:'wsl-registration-vhd-v1',
  windowsOwnerSid:intent.selection.windowsOwnerSid,distributionName:intent.selection.distributionName,registrationKey:intent.enrollmentId,
  registrationIdentity:intent.selection.registrationIdentity,distributionMode:2,defaultUid:intent.selection.linuxUid,flags:15,
  backingPath:'C:\\Fixture\\disk.vhdx',backingDirectoryIdentity:'1'.repeat(48),backingFileIdentity:'2'.repeat(48),parentIdentities:['0'.repeat(48),'1'.repeat(48)]};
 const input=wslBootstrapEnvironmentInput(good,intent.selection,{windows,linux}),fingerprint=fingerprintWslEnvironmentV1(input).fingerprint;
 assert.equal(input.observation.bootId,linux.bootId); // Still available for the independent live check.
 const volatile={...linux,bootId:'aaaaaaaa-bbbb-4ccc-8ddd-eeeeeeeeeeee',roots:linux.roots.map(r=>({...r,inode:'999',mountId:'777'}))};
 assert.equal(fingerprintWslEnvironmentV1(wslBootstrapEnvironmentInput(good,{...intent.selection,profileId:'rerouted',generation:2},{windows,linux:volatile})).fingerprint,fingerprint);
 assert.notEqual(fingerprintWslEnvironmentV1(wslBootstrapEnvironmentInput(good,intent.selection,{windows:{...windows,backingFileIdentity:'3'.repeat(48)},linux})).fingerprint,fingerprint);
 assert.throws(()=>wslBootstrapEnvironmentInput(good,intent.selection,{windows,linux:{...linux,roots:linux.roots.map((r,i)=>i? r:{...r,filesystemUuid:'11111111-2222-4333-8444-555555555555'})}}));
 const weak = generateKeyPairSync('rsa', { modulusLength: 1024 }).publicKey.export({ format: 'der', type: 'spki' }).toString('base64');
 for (const invalid of [ { ...policy, enabled: true }, { ...policy, nodeArchiveSha256: 'f'.repeat(64) }, { ...policy, installerPublicKey: weak },
  { ...policy, rootPublicKey: policy.installerPublicKey }, { ...policy, lane: 'ambient' }, { ...policy, linuxProfile: { ...linuxProfile, kernelRelease: 'native-linux' } },
 ]) assert.throws(() => decodeWslBootstrapPolicy(invalid));
});

test('Bootstrap paths isolate pre-app preparation and reject overlong derived namespaces', () => {
 const qualification = wslBootstrapPaths(intent), production = wslBootstrapPaths({ ...intent, installationPurpose: 'production' });
 assert.equal(production.roots.state, intent.selection.linuxHome + '/.insrc');
 assert.equal(qualification.roots.state, qualification.work + '/state');
 assert.ok(qualification.cache.startsWith(intent.selection.linuxHome + '/.insrc-wsl-bootstrap-v1'));
 assert.ok(!qualification.runtime.startsWith(production.roots.state + '/')); assert.ok(Object.isFrozen(qualification.roots));
 assert.throws(() => wslBootstrapPaths({ ...intent, selection: { ...intent.selection, linuxHome: '/' + 'h'.repeat(4080) } }));
});
