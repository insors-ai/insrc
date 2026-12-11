/* Copyright (c) Procix Software India. Licensed under the MIT License. */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { canonicalJson } from '../../design/corpus/canonical.js';
import { WslHostProfileStore, isWslHostPendingOperation, decodeWslHostProfileData, encodeWslHostProfileCommand, wslHostPendingDigest, wslHostIntentDigest } from '../wsl-host-profiles.js';
import type { WslHostProfileCommandV1, WslHostProfilePendingV1 } from '../wsl-host-profiles.js';

const sid = 'S-1-5-21-1-2-3-1001', id = '12345678-1234-4234-9234-123456789abc';
const selection = { version: 1 as const, profileId: 'a', generation: 1, windowsOwnerSid: sid, distributionName: 'Ubuntu', registrationIdentity: 'observed-registration', linuxUser: 'user', linuxUid: 1000, linuxHome: '/home/user', filesystemPolicy: 'wsl-linux' as const };
const pending: WslHostProfilePendingV1 = { expectedGeneration: 0, intent: { version: 1, enrollmentId: id, selection, bootstrapArtifactDigest: 'a'.repeat(64), installationPurpose: 'qualification' }, binding: { ...selection, installationId: id, stateRoot: '/home/user/.insrc' } };
const command: WslHostProfileCommandV1 = { version: 1, profileId: 'a', operation: 'prepare', payload: pending };
const response = () => ({ version: 1, domain: 'wsl-host-profile-v1', profileId: 'a', generation: 0, active: null, enrollmentId: id, operation: { pendingDigest: wslHostPendingDigest(pending), payload: pending, committed: false }, recoveryRequired: false });

test('Fixed host profile boundary rejects alternate roots commands and mismatched pending context before dispatch', async () => {
 let calls = 0;
 const owner = new WslHostProfileStore({ profile: async () => { calls++; return canonicalJson(response()); } },sid);
 for (const invalid of [ { ...command, root: '/tmp/other' }, { ...command, operation: 'delete' }, { ...command, payload: { ...pending, expectedGeneration: 1 } }, { ...command, payload: { ...pending, binding: { ...pending.binding, profileId: 'other' } } }, { ...command, profileId: '../a' } ]) {
  await assert.rejects(owner.execute(invalid as WslHostProfileCommandV1));
 }
 assert.equal(calls,0);
 assert.throws(() => encodeWslHostProfileCommand({ ...command, payload: { ...pending, binding: { ...pending.binding, windowsOwnerSid: 'S-1-5-18' } } },sid));
});

test('Host profile metadata preserves pending state and refuses uncertain or forged active publication', () => {
 const result = decodeWslHostProfileData(canonicalJson(response()),command,sid);
 assert.equal(result.active,null); assert.equal(isWslHostPendingOperation(result.operation)&&result.operation.committed,false); assert.ok(Object.isFrozen(isWslHostPendingOperation(result.operation)?result.operation.payload:null));
 for (const invalid of [ { ...response(), generation: 1 }, { ...response(), active: pending.binding }, { ...response(), recoveryRequired: true }, { ...response(), operation: null }, { ...response(), operation: { ...response().operation, pendingDigest: 'b'.repeat(64) } }, { ...response(), profileId: 'other' } ]) assert.throws(() => decodeWslHostProfileData(canonicalJson(invalid),command,sid));
 const inspect: WslHostProfileCommandV1 = { version: 1, operation: 'inspect', profileId: 'a', payload: { enrollmentId: id } };
 const recovery = decodeWslHostProfileData(canonicalJson({ ...response(), recoveryRequired: true }),inspect,sid);
 assert.equal(recovery.recoveryRequired,true); assert.equal(recovery.active,null);
 assert.throws(() => decodeWslHostProfileData(canonicalJson({ ...response(), recoveryRequired: true, active: pending.binding }),inspect,sid));
});

test('Commit replies bind the exact enrollment digest and independently fenced profile generation', () => {
 const commit: WslHostProfileCommandV1 = { version: 1, operation: 'commit', profileId: 'a', payload: { expectedGeneration: 0, enrollmentId: id, pendingDigest: wslHostPendingDigest(pending) } };
 const committed = { ...response(), generation: 1, active: pending.binding, operation: { ...response().operation, committed: true } };
 assert.equal(decodeWslHostProfileData(canonicalJson(committed),commit,sid).active?.installationId,id);
 for (const invalid of [ { ...committed, generation: 2 }, { ...committed, active: { ...pending.binding, profileId: 'b' } }, { ...committed, operation: { ...committed.operation, committed: false } } ]) assert.throws(() => decodeWslHostProfileData(canonicalJson(invalid),commit,sid));
 assert.throws(() => decodeWslHostProfileData(canonicalJson(committed), { ...commit, payload: { ...commit.payload, pendingDigest: 'f'.repeat(64) } },sid));
});

test('Reserved host intent is inspectable without a binding and rejects changed context or forged progress', () => {
 const payload={expectedGeneration:0,intent:pending.intent};
 const reserve: WslHostProfileCommandV1={version:1,operation:'reserve-intent',profileId:'a',payload};
 const intentOnly={...response(),operation:{...payload,intentDigest:wslHostIntentDigest(payload)}};
 const result=decodeWslHostProfileData(canonicalJson(intentOnly),reserve,sid);
 assert.equal(result.active,null);assert.equal(isWslHostPendingOperation(result.operation),false);assert.ok(result.operation);
 const inspect: WslHostProfileCommandV1={version:1,operation:'inspect',profileId:'a',payload:{enrollmentId:id}};
 assert.deepEqual(decodeWslHostProfileData(canonicalJson(intentOnly),inspect,sid),result);
 for(const invalid of [
  {...intentOnly,generation:1},
  {...intentOnly,operation:{...intentOnly.operation,intentDigest:'b'.repeat(64)}},
  {...intentOnly,operation:{...intentOnly.operation,binding:pending.binding}},
  {...intentOnly,operation:{...intentOnly.operation,intent:{...pending.intent,enrollmentId:'22345678-1234-4234-9234-123456789abc'}}},
 ])assert.throws(()=>decodeWslHostProfileData(canonicalJson(invalid),reserve,sid));
 assert.throws(()=>decodeWslHostProfileData(canonicalJson(intentOnly),command,sid));
 assert.throws(()=>decodeWslHostProfileData(canonicalJson(intentOnly),{...reserve,payload:{...payload,intent:{...pending.intent,bootstrapArtifactDigest:'b'.repeat(64)}}},sid));
});

test('Fixed profile owner receives an immutable bounded snapshot and cannot return generic unavailable as success', async () => {
 const mutable = structuredClone(command);
 const owner = new WslHostProfileStore({ profile: async (operation, wire, budget) => {
  assert.equal(operation,'profile-v1'); assert.equal(budget,15000);
  assert.deepEqual(JSON.parse(wire),command);
  (mutable as { profileId: string }).profileId = 'changed';
  return canonicalJson(response());
 } },sid);
 assert.equal((await owner.execute(mutable)).profileId,'a');
 await assert.rejects(new WslHostProfileStore({ profile: async () => '{"version":1,"phase":"unavailable","reason":"timeout"}' },sid).execute(command));
 await assert.rejects(new WslHostProfileStore({ profile: async () => 'x'.repeat(65537) },sid).execute(command));
});

test('Recorded native NTFS profile evidence matches source and strict host codecs', () => {
 // This rechecks a real Windows development run. It does not rerun Windows on
 // the coordinator host or substitute for final t16/t17 qualification.
 const proof = JSON.parse(readFileSync('docs/epics/deliver-native-windows-daemon-E20261206b96c4010/evidence/s1-t9-native-profile-development-2026-12-08.json','utf8'));
 assert.equal(proof.qualification,false);
 for (const [file,hash] of Object.entries(proof.sourceHashes)) assert.equal(createHash('sha256').update(readFileSync(file)).digest('hex'),hash,file);
 const run = proof.run;
 assert.equal(run.nativeFixtureCleanupConfirmed,true); assert.equal(run.codeFixtureCleanupConfirmed,true);
 const coverage=run.native.interruptionCoverage;
 assert.ok(coverage.eventCount>60);assert.equal(coverage.trace.length,coverage.eventCount);assert.equal(coverage.runs,coverage.eventCount*2);
 assert.equal(run.native.caseCount,43+coverage.runs); assert.equal(new Set(run.native.passed).size,43+coverage.runs);
 for(const mode of ['fault','cancel'])for(const [index,event] of coverage.trace.entries())assert.ok(run.native.passed.includes(`native-${mode}-occurrence-${index}-${event}`));
 for (const required of ['broad-directory-acl-refused','inherited-file-acl-refused','hard-linked-journal-refused','reparse-traversal-refused','kernel-lock-not-stolen','substituted-directory-blocked-by-retained-handle','partial-journal-retained-for-exact-intent','independent-profiles-share-installation','after-directory-publish-never-positive','host-intent-reserved-without-binding','competing-context-intent-refused-before-binding']) assert.ok(run.native.passed.includes(required),required);
 for (const capture of Object.values(run.native.captures) as { command: WslHostProfileCommandV1; result: unknown }[]) decodeWslHostProfileData(canonicalJson(capture.result),capture.command,run.native.windowsOwnerSid);
 assert.equal(run.native.canonicalVectorDigest,createHash('sha256').update(canonicalJson({ a: "<>&'😀\u2028", z: Number.MAX_SAFE_INTEGER })).digest('hex'));
});
