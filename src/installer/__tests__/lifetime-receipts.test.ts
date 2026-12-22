import assert from 'node:assert/strict';
import fs from 'node:fs';
import { chmodSync, lstatSync, readFileSync, readdirSync, renameSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { syncBuiltinESMExports } from 'node:module';
import { test } from 'node:test';
import { migrationReceiptPath } from '../lifecycle-evidence.js';
import { captureShutdownExitEvidence, publishMigrationExit, publishShutdownExit, readMigrationExit, verifyShutdownExitEvidence } from '../lifetime-receipts.js';
import type { LaunchAdmission, ShutdownRequest } from '../peer-contracts.js';
import { managerFixture } from './_manager-fixture.js';

function admissionFor(f: Awaited<ReturnType<typeof managerFixture>>, operationId: string): LaunchAdmission {
  const identity = { installationId: f.location.installationId, operationId, candidateReleaseId: f.old.releaseId,
    candidateInventorySha256: f.old.inventorySha256, sessionId: 'session', childInstanceId: 'child', completionNonce: 'c'.repeat(64) };
  return { ...identity, schemaVersion: 1, purpose: 'migration', ownerNonce: 'd'.repeat(64), controllerRevision: 1,
    receiptPath: migrationReceiptPath(f.location, identity) };
}

test('migration receipt recovery requires immutable exact identity and exclusive publication', async () => {
  const f = await managerFixture();
  try {
    const admission = admissionFor(f, 'exact');
    assert.throws(() => readMigrationExit(f.location, admission));
    const receipt = publishMigrationExit(f.location, admission, { exitCode: 7, signal: null });
    assert.equal(lstatSync(admission.receiptPath).mode & 0o777, 0o400);
    assert.throws(() => publishMigrationExit(f.location, admission, { exitCode: 0, signal: null }), { code: 'EEXIST' });
    assert.deepEqual(readMigrationExit(f.location, admission), receipt);
    for (const delta of [
      { sessionId: 'foreign' }, { completionNonce: 'f'.repeat(64) }, { candidateInventorySha256: 'f'.repeat(64) },
    ]) assert.throws(() => readMigrationExit(f.location, { ...admission, ...delta }));
    assert.throws(() => publishMigrationExit(f.location, { ...admission, receiptPath: join(f.home, 'foreign.json') },
      { exitCode: 0, signal: null }));
    assert.throws(() => publishMigrationExit(f.location, { ...admission, purpose: 'activation' }, { exitCode: 0, signal: null }));
    const originalPath = admission.receiptPath + '.original';
    renameSync(admission.receiptPath, originalPath);
    try {
      writeFileSync(admission.receiptPath, readFileSync(originalPath), { mode: 0o400 });
      assert.throws(() => readMigrationExit(f.location, admission), { code: 'lifetime-receipt-uncertain' });
    } finally {
      rmSync(admission.receiptPath);
      renameSync(originalPath, admission.receiptPath);
    }
    chmodSync(admission.receiptPath, 0o600);
    assert.throws(() => readMigrationExit(f.location, admission), { code: 'lifetime-receipt-uncertain' });
  } finally { await f.cleanup(); }
});

test('interrupted receipt publication fails closed until the exact single-link receipt is durable', async () => {
  const f = await managerFixture();
  try {
    for (const boundary of ['temp-written', 'file-flushed', 'linked', 'directory-flushed'] as const) {
      const admission = admissionFor(f, boundary);
      assert.throws(() => publishMigrationExit(f.location, admission, { exitCode: 0, signal: null }, point => {
        if (point === boundary) throw new Error('fixture publication interruption');
      }), /fixture publication interruption/);
      if (boundary === 'directory-flushed') {
        assert.equal(readMigrationExit(f.location, admission).exitCode, 0);
      } else {
        assert.throws(() => readMigrationExit(f.location, admission), { code: 'lifetime-receipt-uncertain' });
        if (boundary === 'linked') {
          const root = dirname(admission.receiptPath), alias = readdirSync(root).find(name => name.startsWith('.'));
          assert.ok(alias);
          assert.equal(lstatSync(admission.receiptPath).nlink, 2);
          f.capture?.allowFixtureHardlinkPair(admission.receiptPath, join(root, alias));
        }
      }
    }
  } finally { await f.cleanup(); }
});

test('file fsync failure prevents receipt publication', async t => {
  const f = await managerFixture();
  const admission = admissionFor(f, 'failed-fsync');
  try {
    const injected = t.mock.method(fs, 'fsyncSync', () => {
      throw Object.assign(new Error('fixture fsync failure'), { code: 'EIO' });
    });
    syncBuiltinESMExports();
    try { assert.throws(() => publishMigrationExit(f.location, admission, { exitCode: 0, signal: null }), { code: 'EIO' }); }
    finally { injected.mock.restore(); syncBuiltinESMExports(); }
    assert.throws(() => readMigrationExit(f.location, admission), { code: 'lifetime-receipt-uncertain' });
  } finally { await f.cleanup(); }
});

test('retained shutdown evidence verifies the exact frame captured from the original descriptor', async () => {
  const f = await managerFixture();
  try {
    const request: ShutdownRequest = { operationId: 'stop', mode: 'graceful', expectedInstanceId: 'daemon-instance',
      completionNonce: 'c'.repeat(64), completionEndpoint: f.location.daemonEndpoint.address };
    const completion = { operationId: request.operationId, instanceId: request.expectedInstanceId,
      completionNonce: request.completionNonce, resourceOwnershipReleased: true } as const;
    publishShutdownExit(f.location, request, completion);
    const evidence = captureShutdownExitEvidence(f.location, request);
    const path = join(f.home, 'install', 'shutdown-receipts', request.operationId, request.completionNonce + '.json');
    assert.deepEqual(evidence.frame, JSON.parse(readFileSync(path, 'utf8')));
    assert.equal(evidence.identity.inode, lstatSync(path, { bigint: true }).ino.toString());
    rmSync(path);
    assert.deepEqual(verifyShutdownExitEvidence(evidence, request), completion);
    assert.throws(() => verifyShutdownExitEvidence({ ...evidence, identity: { ...evidence.identity, inode: '0' } }, request),
      { code: 'lifetime-receipt-uncertain' });
  } finally { await f.cleanup(); }
});
