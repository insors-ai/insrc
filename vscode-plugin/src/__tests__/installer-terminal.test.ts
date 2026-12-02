import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdtemp, realpath, rm } from 'node:fs/promises';
import { join } from 'node:path';
import { test } from 'node:test';
import type { Target, UpgradeOffer } from '../../../src/installer/contracts.js';
import type { InstallationInspection } from '../../../src/installer/manager-observation.js';
import { InstallerControl } from '../installer-control.js';
import { createInstallerTerminal, registerInstallerTerminalCommands } from '../installer-terminal.js';
import { createCommandRegistry } from '../surfaces/command-registry.js';
import { fixtureAssets, writeAssets } from './_installer-assets-fixture.js';

const target: Target = { os: process.platform as Target['os'], arch: process.arch as Target['arch'], baseline: 'fixture' };
type Host = Parameters<typeof createInstallerTerminal>[0]['host'];
type TerminalOptions = Parameters<Host['createTerminal']>[0];

class FakeTerminal {
  exitStatus: unknown;
  shown: (boolean | undefined)[] = [];
  commands: string[] = [];
  show(preserveFocus?: boolean) { this.shown.push(preserveFocus); }
  sendText(command: string, addNewLine?: boolean) {
    assert.equal(addNewLine, true);
    this.commands.push(command);
  }
  dispose() {}
}

function terminalHost() {
  const opened: { options: TerminalOptions; terminal: FakeTerminal }[] = [];
  const listeners = new Set<(terminal: FakeTerminal) => void>();
  const host: Host = {
    createTerminal(options) {
      const terminal = new FakeTerminal();
      opened.push({ options, terminal });
      return terminal;
    },
    onDidCloseTerminal(listener) {
      listeners.add(listener);
      return { dispose: () => { listeners.delete(listener); } };
    },
  };
  return { host, opened, close: (terminal: FakeTerminal) => {
    terminal.exitStatus = { code: 0 };
    for (const listener of listeners) listener(terminal);
  } };
}

async function setup() {
  const root = await mkdtemp(join(await realpath('/tmp'), 'it-'));
  const extensionPath = join(root, "extension Ω's");
  const home = join(root, "home Ω's $(false)");
  const control = new InstallerControl(extensionPath, { home, installationId: 'selected-installation' });
  const files = fixtureAssets(target, 'qualified', source => source.replace(
    'if [ "$inspect_mode" -eq 1 ]; then inspect_installation; exit "$?"; fi',
    `if [ "$inspect_mode" -eq 1 ]; then inspect_installation; exit "$?"; fi
printf '%s\\000' "$home" "$identity" "$operation" "$expected_offer"
exit 0`,
  ));
  await writeAssets(join(extensionPath, 'assets', 'installer'), files);
  const window = terminalHost();
  const options = { host: window.host, extensionPath, control, isLocal: true, cwd: root };
  return { root, home, control, options, window };
}

function runCommand(text: string): string[] {
  return execFileSync('/bin/sh', ['-c', text], { encoding: 'utf8' }).split('\0').slice(0, -1);
}

test('native-shell-canonical-asset-and-literal-arguments', async () => {
  const { root, home, options, window } = await setup();
  const controller = createInstallerTerminal(options);
  try {
    const result = await controller.launch({ action: 'install' });
    assert.equal(result.state, 'opened');
    const [{ options: terminalOptions, terminal }] = window.opened;
    assert.equal(terminalOptions.name, 'Insrc Installation');
    assert.equal(terminalOptions.cwd, root);
    assert.equal(terminalOptions.shellPath, '/bin/sh');
    assert.deepEqual(terminalOptions.shellArgs, ['-i']);
    assert.equal(terminalOptions.strictEnv, true);
    assert.deepEqual(Object.keys(terminalOptions.env).sort(), ['HOME', 'LANG', 'ONNXRUNTIME_NODE_INSTALL_CUDA', 'PATH', 'TERM']);
    assert.deepEqual(terminal.shown, [false]);
    assert.equal(terminal.commands.length, 1);
    assert.deepEqual(runCommand(terminal.commands[0]), [home, 'selected-installation', result.operationId, '']);

    const remote = createInstallerTerminal({ ...options, isLocal: false });
    try {
      const failure = await remote.launch({ action: 'install' });
      assert.equal(failure.state, 'launch-failed');
      assert.equal('manualCommand' in failure, false);
      assert.equal(window.opened.length, 1);
    } finally { remote.dispose(); }

    const unavailable = createInstallerTerminal({ ...options, host: {
      ...window.host, createTerminal() { throw new Error('terminal unavailable'); },
    } });
    try {
      const failure = await unavailable.launch({ action: 'install' });
      assert.equal(failure.state, 'launch-failed');
      assert.ok(failure.manualCommand);
      assert.deepEqual(runCommand(failure.manualCommand).slice(0, 2), [home, 'selected-installation']);
    } finally { unavailable.dispose(); }

    const noAssets = createInstallerTerminal({ ...options, extensionPath: root });
    try {
      const failure = await noAssets.launch({ action: 'install' });
      assert.equal(failure.state, 'launch-failed');
      assert.equal(failure.manualCommand, undefined);
    } finally { noAssets.dispose(); }
  } finally {
    controller.dispose();
    await rm(root, { recursive: true, force: true });
  }
});

test('same-window-focus-and-cross-window-manager-admission', async () => {
  const { root, options, window } = await setup();
  const closed: string[] = [];
  const primary = createInstallerTerminal({ ...options, onClose: id => closed.push(id) });
  const otherWindow = terminalHost();
  const secondary = createInstallerTerminal({ ...options, host: otherWindow.host });
  try {
    const [first, duplicate] = await Promise.all([primary.launch({ action: 'install' }), primary.launch({ action: 'install' })]);
    assert.equal(first.state, 'opened');
    assert.equal(duplicate.state, 'reused');
    assert.equal(first.operationId, duplicate.operationId);
    const separate = await secondary.launch({ action: 'install' });
    assert.equal(separate.state, 'opened');
    assert.notEqual(separate.operationId, first.operationId);
    const original = window.opened[0].terminal;
    assert.deepEqual(original.shown, [false, false]);
    assert.equal(original.commands.length, 1);
    assert.equal(otherWindow.opened[0].terminal.commands.length, 1);
    window.close(new FakeTerminal());
    assert.deepEqual(closed, []);
    window.close(original);
    assert.deepEqual(closed, [first.operationId]);
    primary.dispose();
    const reloaded = createInstallerTerminal(options);
    try {
      assert.equal(window.opened.length, 1);
      assert.equal(original.commands.length, 1);
    } finally { reloaded.dispose(); }
  } finally {
    secondary.dispose();
    primary.dispose();
    await rm(root, { recursive: true, force: true });
  }
});

test('terminal-revalidates-accepted-offer-before-dependencies-or-shutdown', async () => {
  const { root, home, control, options, window } = await setup();
  const selected = { mode: 'dev' as const, releaseId: 'previous', node: join(home, 'runtimes', 'node'),
    managerEntry: join(home, 'releases', 'previous', 'manager.mjs'), endpoint: control.location.daemonEndpoint };
  const observation: InstallationInspection = { schemaVersion: 1, installationId: control.location.installationId,
    target, status: 'stopped', selected };
  const launcher = createInstallerTerminal({ ...options, control: { location: control.location, inspect: async () => observation } });
  try {
    const offer: UpgradeOffer = { offerId: 'a'.repeat(64), installationId: control.location.installationId,
      currentReleaseId: selected.releaseId, candidateReleaseId: 'next',
      delivery: { mode: 'dev', repository: 'https://example.invalid/insrc', branch: 'installer' } };
    assert.equal(window.opened.length, 0);
    const stale = await launcher.launch({ action: 'upgrade', offer: { ...offer, currentReleaseId: 'other' } });
    assert.equal(stale.state, 'launch-failed');
    assert.equal(window.opened.length, 0);
    const launch = await launcher.launch({ action: 'upgrade', offer });
    assert.equal(launch.state, 'opened');
    assert.deepEqual(runCommand(window.opened[0].terminal.commands[0]), [home, offer.installationId, launch.operationId, offer.offerId]);
  } finally {
    launcher.dispose();
    await rm(root, { recursive: true, force: true });
  }
});

test('palette upgrade hands off only the accepted offer and reports command failure', async () => {
  const { root, home, control, options, window } = await setup();
  const handlers = new Map<string, () => unknown>();
  const commands = createCommandRegistry((id, run) => {
    handlers.set(id, run);
    return { dispose() { handlers.delete(id); } };
  }, []);
  const selected = { mode: 'bundle' as const, releaseId: 'previous', node: join(home, 'runtimes', 'node'),
    managerEntry: join(home, 'releases', 'previous', 'manager.mjs'), endpoint: control.location.daemonEndpoint };
  const offer: UpgradeOffer = { offerId: 'a'.repeat(64), installationId: control.location.installationId,
    currentReleaseId: selected.releaseId, candidateReleaseId: 'next',
    delivery: { mode: 'bundle', repository: 'insors-ai/insrc', channel: 'stable' } };
  const failures: string[] = [];
  let accepted = false;
  const controller = registerInstallerTerminalCommands({
    ...options, commands,
    createControl: () => ({
      location: control.location,
      inspect: async () => ({ schemaVersion: 1, installationId: control.location.installationId, target, status: 'stopped', selected }),
      execute: async request => ({ protocolVersion: 1, operationId: request.operationId, kind: 'result', retryable: false,
        state: { phase: 'stopped', operationId: request.operationId, message: JSON.stringify({ offer }) } }),
    }),
    acceptOffer: async value => {
      assert.deepEqual(value, offer);
      return accepted;
    },
    noUpgrade: () => assert.fail('The fixture has an offer'),
    showFailure: reason => failures.push(reason),
  });
  try {
    await handlers.get('insrc.daemon.install')!();
    assert.deepEqual(failures, ['The selected installation cannot start this install']);
    await handlers.get('insrc.daemon.upgrade')!();
    assert.equal(window.opened.length, 0, 'dismissing the offer opens no terminal');
    accepted = true;
    await handlers.get('insrc.daemon.upgrade')!();
    assert.equal(window.opened.length, 1);
    assert.equal(runCommand(window.opened[0]!.terminal.commands[0]!)[3], offer.offerId);
    await handlers.get('insrc.daemon.upgrade')!();
    assert.deepEqual(window.opened[0]!.terminal.shown, [false, false]);
    assert.equal(window.opened[0]!.terminal.commands.length, 1);
    controller.dispose();
    await handlers.get('insrc.daemon.upgrade')!();
    assert.equal(window.opened.length, 1);
  } finally {
    controller.dispose();
    await rm(root, { recursive: true, force: true });
  }
});
