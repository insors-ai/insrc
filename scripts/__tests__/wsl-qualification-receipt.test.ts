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

test('WSL supervisor refuses invalid receipts or failed worker closure', { skip: process.platform !== 'linux' }, () => {
  const child = spawnSync('/usr/bin/python3', ['-I', '-B', '-c', `
import json, os, resource, runpy, sys, tempfile
module = runpy.run_path(sys.argv[1])
read = module["read_qualification_receipt"]
wait = module["wait_for_control_child"]
limit = module["CONTROL_OUTPUT_LIMIT"]
valid = sys.stdin.buffer.read()

def supervise(state, payload, exit_code):
    with tempfile.TemporaryFile() as output:
        child = os.fork()
        if child == 0:
            try:
                resource.setrlimit(resource.RLIMIT_FSIZE, (limit, limit))
                if os.write(output.fileno(), payload) != len(payload):
                    os._exit(1)
                os._exit(exit_code)
            finally:
                os._exit(2)
        status = wait(child, 5)
        return read(state, status, output)

assert supervise("settled", valid, 0) == json.loads(valid)
for state, output, exit_code in [
    ("running", valid, 0), ("settled", valid, 1), ("settled", b"", 0),
    ("settled", b"{", 0), ("settled", valid + b" " * limit, 0),
    ("settled", valid.replace(b'"caseCount":1', b'"caseCount":true'), 0),
    ("settled", valid.replace(b'"deletionConfirmed":true', b'"deletionConfirmed":false'), 0),
]:
    try:
        supervise(state, output, exit_code)
    except ValueError:
        continue
    raise AssertionError("invalid worker completion accepted")
with tempfile.TemporaryFile() as oversized:
    oversized.write(valid + b" " * limit)
    try:
        read("settled", 0, oversized)
    except ValueError:
        pass
    else:
        raise AssertionError("oversized supervisor input accepted")
`, launcher], { input: JSON.stringify(receipt), encoding: 'utf8' });
  assert.ifError(child.error);
  assert.equal(child.status, 0, child.stderr);
});

const powershell = process.platform === 'win32' ? 'powershell.exe' : 'pwsh';
const powershellAvailable = spawnSync(powershell, ['-NoProfile', '-NonInteractive', '-Command', 'exit 0']).status === 0;

test('Windows receipt confirmation validates durable evidence and refuses incomplete runs', {
  skip: powershellAvailable ? false : 'PowerShell required for the Windows controller contract',
}, () => {
  const testScript = 'scripts/__tests__/fixtures/wsl-qualification-receipt-check.ps1';
  const controller = 'scripts/__tests__/fixtures/wsl-qualification-export-controller.ps1';
  const child = spawnSync(powershell, [
    '-NoProfile', '-NonInteractive', '-File', testScript, '-Controller', controller,
  ], { encoding: 'utf8', timeout: 30000 });
  assert.ifError(child.error);
  assert.equal(child.status, 0, child.stderr);
  assert.deepEqual(child.stdout.trim().split(/\r?\n/), [
    'array-wrapped export frame', 'wrong export stage', 'wrong export run',
    'failed closure', 'missing receipt', 'array-wrapped receipt', 'unexpected receipt fields', 'missing acknowledgement',
    'wrong case count', 'wrong terminal digest', 'wrong pre-disposal digest',
    'non-scalar pre-disposal digest', 'non-scalar terminal digest', 'non-scalar receipt phase',
    'non-scalar case result', 'incomplete provisional disposition', 'zero removals in pending disposition', 'changed saved evidence',
    'missing saved evidence', 'trailing stdout', 'nonzero supervisor exit', 'durable final confirmation',
  ]);
});
