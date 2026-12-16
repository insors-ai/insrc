import assert from 'node:assert/strict';
import { appendFile, mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { findInstallerTerminal, hasVSCodeUpgradeOffer, installerDiscoveryTimeoutMs, observeVSCodeUpgradeOffer } from './fixtures/installer-terminal-discovery.js';

test('installer discovery reports a completed command without a terminal even if offer polling stalls', async () => {
  await assert.rejects(findInstallerTerminal({
    phase: 'upgrade', invoke: async () => {}, find: () => undefined,
    offer: { appeared: () => new Promise(() => {}), accept: async () => { assert.fail('the offer has not appeared'); } },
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
  let attempted = false;
  await assert.rejects(findInstallerTerminal({
    phase: 'upgrade', invoke: () => new Promise(() => {}), find: () => undefined,
    offer: { appeared: async () => true, accept: () => { attempted = true; return new Promise(() => {}); } }, timeoutMs: 20,
  }), /timed out after 20 ms waiting for acceptance of the upgrade offer/);
  assert.equal(attempted, true);
});

test('installer discovery expires without accepting an upgrade notification that never appeared', async () => {
  await assert.rejects(findInstallerTerminal({
    phase: 'upgrade', invoke: () => new Promise(() => {}), find: () => undefined,
    offer: { appeared: async () => false, accept: async () => { assert.fail('no matching notice to accept'); } }, timeoutMs: 20,
  }), /timed out after 20 ms waiting for the exact upgrade offer/);
});

test('installer discovery recognizes only the offer for the exact previous and successor releases', () => {
  const prompt = 'Open the installer terminal to upgrade insrc from previous to successor?';
  assert.equal(hasVSCodeUpgradeOffer(`receiveRequest MainThreadMessageService.$showMessage( 1 ${prompt} [object Object] )`, 'previous', 'successor'), true);
  assert.equal(hasVSCodeUpgradeOffer(`receiveRequest MainThreadMessageService.$showMessage( 1 ${prompt} [object Object] )`, 'previous', 'other'), false);
  assert.equal(hasVSCodeUpgradeOffer(`unrelated diagnostic echoing ${prompt}`, 'previous', 'successor'), false);
});

test('offer discovery follows a renderer log across partial writes without rereading old entries', async t => {
  const root = await mkdtemp(join(tmpdir(), 'iq-vscode-offer-'));
  t.after(() => rm(root, { recursive: true, force: true }));
  const path = join(root, 'desktop.log');
  const appeared = observeVSCodeUpgradeOffer(path, 'previous', 'successor');
  await writeFile(path, 'unrelated startup\nreceiveRequest MainThreadMessageService.$showMessage( 1 Open the installer ');
  assert.equal(await appeared(), false);
  await appendFile(path, 'terminal to upgrade insrc from previous to successor? )\n');
  assert.equal(await appeared(), true);
  assert.equal(await appeared(), true);
  await appendFile(path, 'receiveRequest MainThreadMessageService.$showMessage( 1 A newer unrelated notice )\n');
  assert.equal(await appeared(), false);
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
    offer: { appeared: async () => true, accept: async () => { accepted = true; return true; } }, timeoutMs: 20,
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
    offer: { appeared: async () => true, accept: async () => { terminal = opened; finishCommand(); return true; } },
  });
  assert.equal(result, opened);
});

test('offer acceptance retries within the original discovery deadline when the first attempt opens nothing', async () => {
  const opened = {};
  let terminal: object | undefined;
  let finishCommand!: () => void;
  let attempts = 0;
  const result = await findInstallerTerminal({
    phase: 'upgrade', invoke: () => new Promise<void>(resolve => { finishCommand = resolve; }), find: () => terminal,
    offer: { appeared: async () => true, accept: async () => {
      attempts++;
      if (attempts === 2) { terminal = opened; finishCommand(); }
      return true;
    } },
  });
  assert.equal(result, opened);
  assert.equal(attempts, 2);
});

test('offer interaction cannot extend the original monotonic discovery deadline', async () => {
  let clock = 0;
  await assert.rejects(findInstallerTerminal({
    phase: 'upgrade', invoke: () => new Promise(() => {}), find: () => undefined, now: () => clock,
    offer: { appeared: async () => { clock = 29_000; return true; }, accept: async () => { clock = 30_001; return true; } },
  }), /timed out after 30000 ms waiting for an installer terminal/);
});

test('a command result that arrives past the deadline cannot win before the timer callback', async () => {
  let clock = 0;
  await assert.rejects(findInstallerTerminal({ phase: 'install', invoke: async () => { clock = 30_001; },
    find: () => ({}), now: () => clock,
  }), /VS Code install timed out after 30000 ms/);
});

test('a renderer log read that crosses the deadline cannot dispatch the offer action', async () => {
  let clock = 0;
  let dispatched = false;
  await assert.rejects(findInstallerTerminal({
    phase: 'upgrade', invoke: () => new Promise(() => {}), find: () => undefined, now: () => clock,
    offer: {
      appeared: async () => { clock = 30_001; return true; },
      accept: async () => { dispatched = true; },
    },
  }), /timed out after 30000 ms waiting for acceptance of the upgrade offer/);
  assert.equal(dispatched, false);
});

test('a newly observed terminal hands off while the command and offer log are still pending', async () => {
  const opened = {};
  let terminal: object | undefined;
  const result = findInstallerTerminal({
    phase: 'upgrade', invoke: () => new Promise(() => {}), find: () => terminal, timeoutMs: 2_000,
    offer: {
      appeared: () => new Promise(() => {}),
      accept: async () => { assert.fail('the offer log has not returned'); },
    },
  });
  terminal = opened;
  assert.equal(await result, opened);
});

test('a renderer log read failure identifies offer discovery and preserves the cause', async () => {
  const cause = new Error('Could not read the renderer log');
  await assert.rejects(findInstallerTerminal({
    phase: 'upgrade', invoke: () => new Promise(() => {}), find: () => undefined,
    offer: {
      appeared: async () => { throw cause; },
      accept: async () => { assert.fail('the offer log failed'); },
    },
  }), { message: 'VS Code upgrade could not discover the exact upgrade offer: Could not read the renderer log', cause });
});
