/* Copyright (c) Procix Software India. Licensed under the MIT License. */
import assert from 'node:assert/strict';
import test from 'node:test';
import vectors from '../../assets/wsl/wsl-fingerprint-v1.vectors.json' with { type: 'json' };
import {
 fingerprintWslExecutionV1, fingerprintWslEnvironmentV1, fingerprintWslTreeV1,
 fingerprintWslEnvelopeV1, measureWslFileV1,
} from '../wsl-evidence.js';
import type { WslExternalEnvelopeKind } from '../wsl-evidence.js';

const copy = <T>(value: T): T => structuredClone(value);
const digest = 'f'.repeat(64);
const execution = () => copy(vectors.execution.input);
const environment = () => copy(vectors.environment.input);
const tree = () => copy(vectors.tree.input);

test('WSL fingerprint canonical UTF-8 and domain separation match independent Python golden hashes', () => {
 for (const [fn, vector] of [
  [fingerprintWslExecutionV1, vectors.execution], [fingerprintWslEnvironmentV1, vectors.environment],
  [fingerprintWslTreeV1, vectors.tree], [fingerprintWslTreeV1, vectors.emptyTree],
 ] as const) {
  const result = fn(vector.input);
  assert.equal(result.canonical, vector.canonical, vector.name);
  assert.equal(result.fingerprint, vector.fingerprint, vector.name);
  assert.deepEqual(fn(Buffer.from(JSON.stringify(vector.input))), result);
 }
 for (const vector of vectors.envelopes) {
  const kind = vector.name === 'external-activation' ? 'activation' : 'evidence';
  const result = fingerprintWslEnvelopeV1(kind, vector.input);
  assert.equal(result.canonical, vector.canonical);
  assert.equal(result.fingerprint, vector.fingerprint);
 }
 const results = ['installer', 'qualification', 'activation', 'evidence', 'approval', 'delivery']
  .map(kind => fingerprintWslEnvelopeV1(kind as WslExternalEnvelopeKind, vectors.execution.input).fingerprint);
 assert.equal(new Set([...results, vectors.execution.fingerprint]).size, 7);
 assert.throws(() => fingerprintWslEnvelopeV1('unknown' as WslExternalEnvelopeKind, {}));
});

test('WSL execution subject binds every measured artifact and refuses external authorization fields', () => {
 for (const field of ['sourceCommit', 'lockDigest', 'archiveDigest', 'manifestDigest', 'admissionPolicyDigest'] as const) {
  const value = execution(); value[field] = field === 'sourceCommit' ? 'f'.repeat(40) : digest;
  assert.notEqual(fingerprintWslExecutionV1(value).fingerprint, vectors.execution.fingerprint, field);
 }
 for (const field of Object.keys(execution().trees) as (keyof ReturnType<typeof execution>['trees'])[]) {
  const value = execution(); value.trees[field] = digest;
  assert.notEqual(fingerprintWslExecutionV1(value).fingerprint, vectors.execution.fingerprint, field);
 }
 for (const field of ['signature', 'grant', 'evidence', 'approvals', 'deliveryReceipt', 'publicEnabled', 'fixtureId']) {
  assert.throws(() => fingerprintWslExecutionV1({ ...execution(), [field]: true }), field);
 }
 for (const field of Object.keys(execution())) {
  const value: Record<string, unknown> = execution(); delete value[field];
  assert.throws(() => fingerprintWslExecutionV1(value), field);
 }
 const value = execution();
 value.trees = Object.fromEntries(Object.entries(value.trees).reverse()) as typeof value.trees;
 assert.deepEqual(fingerprintWslExecutionV1(Object.fromEntries(Object.entries(value).reverse())), fingerprintWslExecutionV1(value));
 assert.throws(() => fingerprintWslExecutionV1({ ...value, nodeVersion: '22.22.2' }));
 assert.throws(() => fingerprintWslExecutionV1({ ...value, linuxTarget: 'win32-x64' }));
 // Later schema/client/gateway output is a different candidate, never old evidence.
 const later = execution(); later.trees.clients = digest;
 const oldEvidence = { artifactFingerprint: vectors.execution.fingerprint, result: 'pass' };
 assert.notEqual(fingerprintWslExecutionV1(later).fingerprint, oldEvidence.artifactFingerprint);
 assert.deepEqual(oldEvidence, { artifactFingerprint: vectors.execution.fingerprint, result: 'pass' });
});

test('WSL environment binds stable identity and topology while boot and live fixture observations stay separate', () => {
 const first = fingerprintWslEnvironmentV1(environment());
 const restarted = environment(); restarted.observation.bootId = '22222222-2222-4222-8222-222222222222';
 assert.deepEqual(fingerprintWslEnvironmentV1(restarted), first);
 assert.equal('bootId' in first.value.observation, false);
 const routed = environment(); routed.selection.profileId += '-fixture'; routed.selection.generation++;
 assert.deepEqual(fingerprintWslEnvironmentV1(routed), first);
 assert.equal('profileId' in first.value.selection, false);
 assert.equal('generation' in first.value.selection, false);
 for (const key of ['hostBuild', 'wslVersion', 'kernelRelease', 'distributionRelease', 'filesystemType', 'capabilityProfile'] as const) {
  const value = environment(); value.observation[key] += '-changed';
  assert.notEqual(fingerprintWslEnvironmentV1(value).fingerprint, first.fingerprint, key);
 }
 for (const key of ['distributionName', 'registrationIdentity', 'linuxUser', 'linuxHome'] as const) {
  const value = environment(); value.selection[key] += '-changed';
  assert.notEqual(fingerprintWslEnvironmentV1(value).fingerprint, first.fingerprint, key);
 }
 for (const key of ['linuxUid'] as const) {
  const value = environment(); value.selection[key]++;
  assert.notEqual(fingerprintWslEnvironmentV1(value).fingerprint, first.fingerprint, key);
 }
 const owner = environment(); owner.selection.windowsOwnerSid = 'S-1-5-21-12345';
 assert.notEqual(fingerprintWslEnvironmentV1(owner).fingerprint, first.fingerprint);
 for (const key of ['glibcVersion', 'backingIdentity', 'filesystemUuid', 'storagePolicyDigest', 'toolPolicyDigest'] as const) {
  const value = environment(); value[key] = key.endsWith('Digest') ? digest : value[key] + '-changed';
  assert.notEqual(fingerprintWslEnvironmentV1(value).fingerprint, first.fingerprint, key);
 }
 for (const key of ['target', 'filesystemType', 'filesystemUuid', 'sourceIdentity'] as const) {
  const value = environment(); value.mounts[0]![key] += '-changed';
  assert.notEqual(fingerprintWslEnvironmentV1(value).fingerprint, first.fingerprint, key);
 }
 const options = environment(); options.mounts[0]!.options.push('noexec');
 assert.notEqual(fingerprintWslEnvironmentV1(options).fingerprint, first.fingerprint);
 const reorder = environment(); reorder.mounts.reverse(); reorder.mounts.forEach(m => m.options.reverse());
 assert.deepEqual(fingerprintWslEnvironmentV1(reorder), first);
 // These are required live checks owned by later runners, not stable coordinates.
 for (const field of ['bootId', 'freeSpace', 'mountId', 'deviceNumber', 'uptime', 'fixtureId', 'counters']) {
  assert.throws(() => fingerprintWslEnvironmentV1({ ...environment(), [field]: 1 }), field);
 }
 const duplicate = environment(); duplicate.mounts.push(copy(duplicate.mounts[0]!));
 assert.throws(() => fingerprintWslEnvironmentV1(duplicate));
 for (const target of ['/a/../b', '/a//b', '/a/', 'relative']) {
  const value = environment(); value.mounts[0]!.target = target;
  assert.throws(() => fingerprintWslEnvironmentV1(value), target);
 }
});

test('WSL measured trees bind exact bytes, root permissions and file symlink hardlink topology', () => {
 const sample = vectors.fileMeasurement;
 assert.deepEqual(measureWslFileV1(sample.path, sample.mode, Buffer.from(sample.utf8)), {
  kind: 'file', path: sample.path, mode: sample.mode, size: sample.size, digest: sample.digest,
 });
 const measured = measureWslFileV1(sample.path, sample.mode, Buffer.from(sample.utf8 + '\n'));
 assert.notEqual(measured.kind === 'file' ? measured.digest : '', sample.digest);
 for (const bytes of ['not-bytes', null, {}]) {
  assert.throws(() => measureWslFileV1('file', 0o755, bytes as unknown as Uint8Array));
 }
 const first = fingerprintWslTreeV1(tree());
 const reorder = tree(); reorder.entries.reverse();
 assert.deepEqual(fingerprintWslTreeV1(reorder), first);
 const root = tree(); root.rootMode++;
 assert.notEqual(fingerprintWslTreeV1(root).fingerprint, first.fingerprint);
 for (const field of ['digest', 'mode', 'size'] as const) {
  const value = tree(); const file = value.entries.find(e => e.kind === 'file')!;
  Object.assign(file, { [field]: field === 'digest' ? digest : Number(file[field]) + 1 });
  assert.notEqual(fingerprintWslTreeV1(value).fingerprint, first.fingerprint, field);
 }
 const symlink = tree(); symlink.entries.find(e => e.kind === 'symlink')!.target = 'src/b.mjs';
 assert.notEqual(fingerprintWslTreeV1(symlink).fingerprint, first.fingerprint);
 const unlinked = tree(); const hardlink = unlinked.entries.findIndex(e => e.kind === 'hardlink');
 unlinked.entries[hardlink] = { ...unlinked.entries.find(e => e.kind === 'file')!, path: 'src/b.mjs' };
 assert.notEqual(fingerprintWslTreeV1(unlinked).fingerprint, first.fingerprint);
 const duplicated = tree(); duplicated.entries.push(copy(duplicated.entries[0]!));
 assert.throws(() => fingerprintWslTreeV1(duplicated));
 const parentGone = tree(); parentGone.entries = parentGone.entries.filter(e => e.kind !== 'directory');
 assert.throws(() => fingerprintWslTreeV1(parentGone));
 const badLink = tree(); badLink.entries.find(e => e.kind === 'hardlink')!.target = 'entry';
 assert.throws(() => fingerprintWslTreeV1(badLink));
 for (const path of ['/absolute', '../escape', 'a/../b', 'a//b', 'a/', '.', 'a\\b']) {
  assert.throws(() => measureWslFileV1(path, 0o755, Buffer.from('x')), path);
 }
});

test('WSL fingerprint inputs reject ambiguous raw JSON and unsafe object values without invoking code', () => {
 const wire = JSON.stringify(execution());
 for (const raw of [wire.replace('"version":1', '"version":1,"version":1'),
  wire.replace('"version":1', '"version":1,"\\u0076ersion":1'),
  wire.replace('"version":1', '"version":1.00000000000000000001'),
  wire.replace('"version":1', '"version":9007199254740993'),
  wire.replace('"version":1', '"version":1,"unknown":"\\ud800"')]) {
  assert.throws(() => fingerprintWslExecutionV1(raw));
 }
 assert.throws(() => fingerprintWslExecutionV1(Buffer.from([0xff])));
 assert.throws(() => fingerprintWslEnvelopeV1('evidence', 'x'.repeat(1024 * 1024 + 1)));
 let called = false;
 for (const value of [Object.defineProperty({}, 'get', { enumerable: true, get() { called = true; return 1; } }),
  { toJSON() { called = true; return {}; } }, { x: undefined }, { x: NaN }, { x: 1n }, new Date(), [undefined]]) {
  assert.throws(() => fingerprintWslEnvelopeV1('evidence', value));
 }
 assert.equal(called, false);
 const original = execution(); const first = fingerprintWslExecutionV1(original);
 original.trees.node = digest;
 assert.equal(first.fingerprint, vectors.execution.fingerprint);
 assert.ok(Object.isFrozen(first)); assert.ok(Object.isFrozen(first.value.trees));
 assert.throws(() => Object.assign(first.value.trees, { node: digest }));
});
