/* Copyright (c) Procix Software India. Licensed under the MIT License. */
import assert from 'node:assert/strict';
import test from 'node:test';
import { Ajv } from 'ajv';
import vectors from '../../assets/wsl/wsl-v1.vectors.json' with { type: 'json' };
import { decodeWslV1, WslCodecError, WSL_JSON_MAX_BYTES, WSL_V1_SCHEMA } from '../wsl-codec.js';
import type { WslCodecFailure, WslV1Name } from '../wsl-codec.js';

const digest = 'a'.repeat(64);
const samples: [WslV1Name, unknown][] = [
 ['WslSelectionV1', vectors.selection],
 ['WslBindingV1', vectors.binding],
 ...vectors.contexts.map(value => ['WslContextRefV1', value] as [WslV1Name, unknown]),
 ['WslEnvironmentObservation', vectors.observation],
 ['WslEnrollmentIntentV1', vectors.enrollmentIntent],
 ['WslReleaseIdentityV1', vectors.release],
 ['WslEvidenceV1', vectors.evidence],
 ['WslQualificationGrantV1', vectors.qualificationGrant],
 ['WslActivationGrantV1', vectors.activationGrant],
 ...vectors.admissionRefs.map(value => ['WslAdmissionRefV1', value] as [WslV1Name, unknown]),
];
function refuses(name: WslV1Name, input: string | Uint8Array, reason?: WslCodecFailure): void {
 assert.throws(() => decodeWslV1(name, input), (error: unknown) =>
  error instanceof WslCodecError && (reason === undefined || error.reason === reason));
}
function changed(name: WslV1Name, base: object, key: string, value: unknown): void {
 refuses(name, JSON.stringify({ ...base, [key]: value }));
}

test('WSL V1 shared schema corpus agrees with the decoder for SID and string boundaries', () => {
 const ajv = new Ajv({ strict: true });
 ajv.addSchema(WSL_V1_SCHEMA);
 const names = new Set(samples.map(([name]) => name));
 const seen = new Set<string>();
 for (const vector of vectors.schemaCases) {
  assert.ok(names.has(vector.schema as WslV1Name), vector.name);
  assert.equal(seen.has(vector.name), false, vector.name);
  seen.add(vector.name);
  // A portable consumer selects the exact contract, not the root definitions catalog.
  const validate = ajv.getSchema(`${WSL_V1_SCHEMA.$id}#/definitions/${vector.schema}`)!;
  assert.equal(Boolean(validate(vector.value)), vector.valid, `schema: ${vector.name}`);
  const wire = JSON.stringify(vector.value);
  if (vector.valid) assert.deepEqual(decodeWslV1(vector.schema as WslV1Name, wire), vector.value, vector.name);
  else refuses(vector.schema as WslV1Name, wire, 'schema');
 }
});

test('WSL V1 SID decimal range alternatives cover every boundary without normalization', () => {
 // Independent BigInt expectations exercise each decimal prefix range boundary.
 const boundaries = [0n, 9n, 99n, 999999999n, 3999999999n, 4199999999n, 4289999999n,
  4293999999n, 4294899999n, 4294959999n, 4294966999n, 4294967199n, 4294967289n, 4294967295n];
 const values = new Set(boundaries.flatMap(n => [n - 1n, n, n + 1n]));
 for (const value of values) {
  for (const sid of [`S-1-${value}-1`, `S-1-5-${value}`]) {
   const wire = JSON.stringify({ ...vectors.selection, windowsOwnerSid: sid });
   if (value >= 0n && value <= 4294967295n) {
    assert.equal(decodeWslV1('WslSelectionV1', wire).windowsOwnerSid, sid);
   } else refuses('WslSelectionV1', wire, 'schema');
  }
 }
 for (const windowsOwnerSid of ['S-1-5-01', 'S-1-05-1']) {
  for (const context of [
   { kind: 'selection', selection: { ...vectors.selection, windowsOwnerSid } },
   { kind: 'enrolled', binding: { ...vectors.binding, windowsOwnerSid } },
  ]) refuses('WslContextRefV1', JSON.stringify(context), 'schema');
  changed('WslEnrollmentIntentV1', vectors.enrollmentIntent, 'selection', { ...vectors.selection, windowsOwnerSid });
 }
});

test('WSL V1 golden contracts preserve exact fields, role branches and unavailable observations', () => {
 assert.equal(vectors.version, 1);
 assert.equal(WSL_V1_SCHEMA.$schema, 'http://json-schema.org/draft-07/schema#');
 assert.deepEqual(Object.keys(WSL_V1_SCHEMA.definitions).sort(), [...new Set(samples.map(([name]) => name))].sort());
 for (const [name, value] of samples) {
  assert.deepEqual(decodeWslV1(name, JSON.stringify(value, null, 2)), value, name);
  assert.deepEqual(decodeWslV1(name, Buffer.from(JSON.stringify(value))), value, name);
 }
 const unavailable = decodeWslV1('WslEvidenceV1', JSON.stringify(vectors.evidence));
 assert.equal(unavailable.result, 'unavailable');
 assert.equal(unavailable.actorsClosed, false);
 assert.equal('installationId' in decodeWslV1('WslSelectionV1', JSON.stringify(vectors.selection)), false);
 for (const result of ['pass', 'fail', 'unavailable']) {
  assert.equal(decodeWslV1('WslEvidenceV1', JSON.stringify({ ...vectors.evidence, result })).result, result);
 }
 const ordered = { ...vectors.selection, distributionName: 'Équipe "Linux" 🐧', linuxHome: '/home/équipe space' };
 const wire = JSON.stringify(Object.fromEntries(Object.entries(ordered).reverse())).replace('É', '\\u00c9');
 assert.deepEqual(decodeWslV1('WslSelectionV1', ` \n\t${wire}\r\n`), ordered);
});

test('WSL V1 rejects missing, unknown, nested and cross-role authority fields', () => {
 for (const [name, value] of samples) {
  const record = value as Record<string, unknown>;
  for (const key of Object.keys(record)) {
   const { [key]: _removed, ...rest } = record;
   refuses(name, JSON.stringify(rest), 'schema');
  }
  changed(name, record, 'unexpectedAuthority', true);
  changed(name, record, '__proto__', { installationId: vectors.binding.installationId });
 }
 changed('WslContextRefV1', { kind: 'selection', selection: vectors.selection }, 'binding', vectors.binding);
 changed('WslContextRefV1', { kind: 'enrolled', binding: vectors.binding }, 'selection', vectors.selection);
 changed('WslContextRefV1', { kind: 'selection' }, 'selection', { ...vectors.selection, installationId: vectors.binding.installationId });
 changed('WslAdmissionRefV1', { role: 'installer', authenticatedArtifactDigest: digest }, 'signedGrantDigest', digest);
 changed('WslAdmissionRefV1', { role: 'production', signedGrantDigest: digest }, 'authenticatedArtifactDigest', digest);
 changed('WslAdmissionRefV1', { role: 'qualification', signedGrantDigest: digest }, 'role', 'unknown');
 changed('WslQualificationGrantV1', vectors.qualificationGrant, 'domain', 'wsl-activation-v1');
 changed('WslActivationGrantV1', vectors.activationGrant, 'domain', 'wsl-qualification-v1');
 refuses('WslSelectionV1', '{"__proto__":{"version":1}}', 'schema');
 refuses('toString' as WslV1Name, '{}', 'schema');
});

test('WSL V1 refuses duplicate keys, invalid scalars and unsafe lexical numbers before rounding', () => {
 for (const vector of vectors.lexicalRejections) {
  assert.throws(() => decodeWslV1('WslSelectionV1', vector.json), (error: unknown) =>
   error instanceof WslCodecError && error.reason === vector.reason, vector.name);
 }
 const source = JSON.stringify(vectors.selection);
 for (const literal of ['1.0', '1e0', '10e-1', '9007199254740991', '9.007199254740991e15']) {
  const input = source.replace('"generation":7', `"generation":${literal}`);
  assert.equal(decodeWslV1('WslSelectionV1', input).generation, Number(literal));
 }
 for (const literal of ['9007199254740992', '9007199254740990.5', '0.99999999999999999999', '1e-400']) {
  refuses('WslSelectionV1', source.replace('"generation":7', `"generation":${literal}`), 'unsafe-integer');
 }
 for (const invalid of ['null', '[]', 'true', '"selection"']) refuses('WslSelectionV1', invalid, 'schema');
 const escaped = source.replace('work-profile', 'work\\u002dprofile');
 assert.equal(decodeWslV1('WslSelectionV1', escaped).profileId, 'work-profile');
});

test('WSL V1 validates identifier, path, version, number and primitive boundaries without coercion', () => {
 for (const generation of [0, -1, '7', null, true, Number.MAX_SAFE_INTEGER + 1]) {
  changed('WslSelectionV1', vectors.selection, 'generation', generation);
 }
 for (const linuxUid of [0, -1, 4294967296, '1000']) changed('WslSelectionV1', vectors.selection, 'linuxUid', linuxUid);
 for (const key of ['profileId', 'linuxUser', 'windowsOwnerSid']) {
  for (const value of ['', '../escape', 'bad\nvalue']) changed('WslSelectionV1', vectors.selection, key, value);
 }
 for (const stateRoot of ['relative', '/', '/safe/../escape', '/safe/./child', '/safe//child', '/safe/', '/bad\u0000name']) {
  changed('WslBindingV1', vectors.binding, 'stateRoot', stateRoot);
 }
 for (const installationId of ['not-a-uuid', vectors.binding.installationId.toUpperCase(), '00000000-0000-0000-0000-000000000000']) {
  changed('WslBindingV1', vectors.binding, 'installationId', installationId);
 }
 for (const [name, value] of samples) {
  if (Object.hasOwn(value as object, 'version')) changed(name, value as object, 'version', 2);
 }
 changed('WslEnvironmentObservation', vectors.observation, 'distributionMode', 1);
 changed('WslEnvironmentObservation', vectors.observation, 'hostArch', 'arm64');
 changed('WslEnvironmentObservation', vectors.observation, 'linuxArch', 'arm64');
 changed('WslReleaseIdentityV1', vectors.release, 'linuxTarget', 'win32-x64');
 changed('WslReleaseIdentityV1', vectors.release, 'nodeVersion', '24.0.0');
 changed('WslReleaseIdentityV1', vectors.release, 'sourceCommit', 'a'.repeat(39));
 changed('WslReleaseIdentityV1', vectors.release, 'runtimeDigest', 'A'.repeat(64));
 changed('WslQualificationGrantV1', vectors.qualificationGrant, 'sequence', 0);
 changed('WslEvidenceV1', vectors.evidence, 'result', 'skipped');
 changed('WslEvidenceV1', vectors.evidence, 'actorsClosed', 'false');
});

test('WSL V1 enforces fatal UTF-8, Unicode scalars, byte-size and nesting limits', () => {
 const source = JSON.stringify({ ...vectors.selection, distributionName: 'Linux 🐧' });
 const exact = ' '.repeat(WSL_JSON_MAX_BYTES - Buffer.byteLength(source)) + source;
 assert.equal(Buffer.byteLength(exact), WSL_JSON_MAX_BYTES);
 assert.equal(decodeWslV1('WslSelectionV1', Buffer.from(exact)).generation, 7);
 assert.equal(decodeWslV1('WslSelectionV1', exact).generation, 7);
 refuses('WslSelectionV1', exact + ' ', 'size');
 refuses('WslSelectionV1', Buffer.from(exact + ' '), 'size');
 refuses('WslSelectionV1', 'é'.repeat(WSL_JSON_MAX_BYTES / 2 + 1), 'size');
 refuses('WslSelectionV1', '', 'size');
 refuses('WslSelectionV1', new Uint8Array(), 'size');
 for (const bytes of [[0xc0, 0xaf], [0xed, 0xa0, 0x80], [0xf4, 0x90, 0x80, 0x80], [0xe2, 0x80]]) {
  refuses('WslSelectionV1', new Uint8Array(bytes), 'utf8');
 }
 refuses('WslSelectionV1', '\ufeff' + source, 'json');
 refuses('WslSelectionV1', Buffer.concat([Buffer.from([0xef, 0xbb, 0xbf]), Buffer.from(source)]), 'json');
 refuses('WslSelectionV1', source.replace('Linux 🐧', '\ud800'), 'unicode');
 refuses('WslSelectionV1', source.replace('Linux 🐧', '\\udc00'), 'unicode');
 refuses('WslSelectionV1', '['.repeat(20) + '0' + ']'.repeat(20), 'depth');
});

test('WSL V1 decoded values and schema are immutable data with bounded local failures', () => {
 const context = decodeWslV1('WslContextRefV1', JSON.stringify({ kind: 'selection', selection: vectors.selection }));
 assert.ok(Object.isFrozen(context));
 assert.ok(context.kind === 'selection' && Object.isFrozen(context.selection));
 assert.equal(Reflect.set(context, 'kind', 'enrolled'), false);
 assert.equal(context.kind, 'selection');
 assert.ok(Object.isFrozen(WSL_V1_SCHEMA.definitions.WslSelectionV1.properties));
 try { decodeWslV1('WslSelectionV1', '{"secret":"do-not-echo","version":2}'); assert.fail('expected refusal'); }
 catch (error) {
  assert.ok(error instanceof WslCodecError);
  assert.equal(error.reason, 'schema');
  assert.equal(error.message.includes('do-not-echo'), false);
 }
});
