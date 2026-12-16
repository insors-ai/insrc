import assert from 'node:assert/strict';
import { test } from 'node:test';
import { findInstallerTerminal, installerDiscoveryTimeoutMs } from './fixtures/installer-terminal-discovery.js';

test('installer discovery reports a completed command without a terminal even if offer polling stalls', async () => {
  await assert.rejects(findInstallerTerminal({
    phase: 'upgrade', invoke: async () => {}, find: () => undefined, acceptOffer: () => new Promise(() => {}),
    timeoutMs: 50,
  }), /upgrade command completed without opening an installer terminal/);
});

test('installer discovery reports the command rejection with its original error', async () => {
  const cause = new Error('Installer control timed out');
  await assert.rejects(findInstallerTerminal({
    phase: 'upgrade', invoke: async () => { throw cause; }, find: () => undefined,
  }), { message: 'VS Code upgrade command failed: Installer control timed out', cause });
});

test('installer discovery expires while command and offer callbacks are pending', async () => {
  assert.equal(installerDiscoveryTimeoutMs, 30_000);
  let offerSignal: AbortSignal | undefined;
  await assert.rejects(findInstallerTerminal({
    phase: 'upgrade', invoke: () => new Promise(() => {}), find: () => undefined,
    acceptOffer: signal => { offerSignal = signal; return new Promise(() => {}); }, timeoutMs: 20,
  }), /timed out after 20 ms waiting for the upgrade offer interaction/);
  assert.equal(offerSignal?.aborted, true);
});

test('installer discovery reports a stalled install command', async () => {
  await assert.rejects(findInstallerTerminal({
    phase: 'install', invoke: () => new Promise(() => {}), find: () => undefined, timeoutMs: 20,
  }), /VS Code install timed out after 20 ms waiting for the installer command/);
});

test('installer discovery identifies a missing terminal after the upgrade notification action ran', async () => {
  let accepted = false;
  await assert.rejects(findInstallerTerminal({
    phase: 'upgrade', invoke: () => new Promise(() => {}), find: () => undefined,
    acceptOffer: async () => { accepted = true; }, timeoutMs: 20,
  }), /timed out after 20 ms waiting for an installer terminal after the upgrade notification action ran/);
  assert.equal(accepted, true);
});

test('installer discovery returns the terminal created by the accepted command', async () => {
  const opened = {};
  let terminal: object | undefined;
  let finishCommand!: () => void;
  const result = await findInstallerTerminal({
    phase: 'upgrade',
    invoke: () => new Promise<void>(resolve => { finishCommand = resolve; }),
    find: () => terminal,
    acceptOffer: async () => { terminal = opened; finishCommand(); },
  });
  assert.equal(result, opened);
});
