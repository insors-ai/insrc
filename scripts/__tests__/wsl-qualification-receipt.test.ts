/* Copyright (c) Procix Software India. Licensed under the MIT License. */
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import test from 'node:test';

const { protectedWslReceipt } = await import(new URL('../wsl-native-suite.mjs', import.meta.url).href);
const launcher = 'scripts/__tests__/fixtures/wsl-qualification-control-launch.py';
const settlement = {
  deletionConfirmed: true,
  terminalExportVerified: true,
  actorsClosed: true,
  preDisposalEvidenceSha256: 'a'.repeat(64),
  terminalEvidenceSha256: 'b'.repeat(64),
};
const receipt = {
  qualification: false,
  phase: 'passed',
  caseCount: 1,
  deletionConfirmed: true,
  preDisposalEvidenceSha256: settlement.preDisposalEvidenceSha256,
  terminalEvidenceSha256: settlement.terminalEvidenceSha256,
};

test('Protected WSL receipt stays bounded when full case evidence exceeds the worker limit', () => {
  const result = {
    phase: 'passed',
    plan: { cases: [{ id: 'example' }] },
    results: [{ id: 'example', result: 'pass', observed: 'x'.repeat(6 * 1024 * 1024) }],
    settlement,
  };
  assert.ok(Buffer.byteLength(JSON.stringify(result)) > 256 * 1024);
  const bytes = protectedWslReceipt(result);
  assert.ok(Buffer.byteLength(bytes) < 256 * 1024);
  assert.deepEqual(JSON.parse(bytes), receipt);
  assert.throws(() => protectedWslReceipt({ ...result, phase: 'unavailable' }), /settlement receipt unavailable/);
  assert.throws(() => protectedWslReceipt({
    ...result, settlement: { ...settlement, deletionConfirmed: false },
  }), /settlement receipt unavailable/);
});

test('WSL supervisor refuses invalid receipts or failed worker closure', () => {
  const child = spawnSync('/usr/bin/python3', ['-I', '-B', '-c', `
import io, json, runpy, sys
module = runpy.run_path(sys.argv[1])
read = module["read_qualification_receipt"]
valid = sys.stdin.buffer.read()
assert read("settled", 0, io.BytesIO(valid)) == json.loads(valid)
for state, status, output in [
    ("running", 0, valid), ("settled", 256, valid), ("settled", 0, b""),
    ("settled", 0, b"{"), ("settled", 0, valid + b" " * (256 * 1024)),
    ("settled", 0, valid.replace(b'"caseCount":1', b'"caseCount":true')),
    ("settled", 0, valid.replace(b'"deletionConfirmed":true', b'"deletionConfirmed":false')),
]:
    try:
        read(state, status, io.BytesIO(output))
    except ValueError:
        continue
    raise AssertionError("invalid worker completion accepted")
`, launcher], { input: JSON.stringify(receipt), encoding: 'utf8' });
  assert.ifError(child.error);
  assert.equal(child.status, 0, child.stderr);
});
