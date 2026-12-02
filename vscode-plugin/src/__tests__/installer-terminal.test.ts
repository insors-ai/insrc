import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdtemp, realpath, rm } from 'node:fs/promises';
import { join } from 'node:path';
import { test } from 'node:test';
import type { ManagerEvent, Target, UpgradeOffer } from '../../../src/installer/contracts.js';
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

async function commandsFixture() {
  const fixture = await setup();
  const { root, home, control, options } = fixture, installationId = control.location.installationId;
  const handlers = new Map<string, () => Promise<void>>();
  const commands = createCommandRegistry((id, run) => {
    handlers.set(id, run as () => Promise<void>);
    return { dispose() { handlers.delete(id); } };
  }, []);
  const selected = (id = 'previous') => ({ mode: 'bundle' as const, releaseId: id, node: join(home, 'runtimes', 'node'),
    managerEntry: join(home, 'releases', id, 'manager.mjs'), endpoint: control.location.daemonEndpoint });
  const frame = { schemaVersion: 1 as const, installationId, target };
  const stopped = { ...frame, status: 'stopped' as const, selected: selected() };
  const ready = (releaseId = 'previous', operationId?: string): InstallationInspection => ({
    ...frame, status: 'ready', selected: selected(releaseId), daemon: { releaseId, instanceId: 'daemon', endpoint: control.location.daemonEndpoint },
    ...(operationId ? { last: { operationId, phase: 'ready' } } : {}),
  });
  const offer: UpgradeOffer = { offerId: 'a'.repeat(64), installationId, currentReleaseId: 'previous', candidateReleaseId: 'next',
    delivery: { mode: 'bundle', repository: 'insors-ai/insrc', channel: 'stable' } };
  type Execute = InstallerControl['execute'];
  const requests: Parameters<Execute>[] = [];
  const event = (operationId: string, phase: ManagerEvent['state']['phase'], kind: ManagerEvent['kind'] = 'result'): ManagerEvent => ({
    protocolVersion: 1, operationId, kind, retryable: false, state: { operationId, phase },
  });
  const executeOffer: Execute = async request => {
    const result = event(request.operationId, 'stopped');
    return { ...result, state: { ...result.state, message: JSON.stringify({ offer }) } };
  };
  const state = { observation: stopped as InstallationInspection, accept: true, confirm: true, confirmations: 0, execute: executeOffer };
  const offers: UpgradeOffer[] = [], failures: string[] = [], progress: string[] = [], outcomes: string[] = [];
  let refreshes = 0;
  const makeController = () => registerInstallerTerminalCommands({ ...options, commands,
    createControl: () => ({
      location: control.location, inspect: async () => state.observation,
      execute: (...args) => { requests.push(args); return state.execute(...args); },
    }),
    acceptOffer: async value => { offers.push(value); return state.accept; },
    confirmImmediate: async () => { state.confirmations++; return state.confirm; },
    noUpgrade: () => assert.fail('fixture has an offer'),
    showFailure: reason => failures.push(reason),
    showOutcome: value => outcomes.push(value),
    showProgress: value => progress.push(value),
    refresh: async () => { refreshes++; },
  });
  const controller = makeController();
  return { ...fixture, selected, frame, stopped, ready, offer, state, event, handlers, requests, controller, offers, failures, progress,
    outcomes, refreshes: () => refreshes, cleanup: async () => { controller.dispose(); await rm(root, { recursive: true, force: true }); } };
}

test('startup-and-extension-update-prompt-exact-offer', async () => {
  const f = await commandsFixture();
  try {
    f.controller.observe({ ...f.frame, status: 'busy', selected: f.selected(), active: { operationId: 'incumbent', phase: 'quiescing' } });
    f.controller.observe(f.stopped, true);
    assert.deepEqual(f.requests, []);
    f.controller.observe(f.stopped);
    f.controller.observe(f.stopped);
    await f.handlers.get('insrc.daemon.upgrade')!();
    assert.deepEqual(f.offers, [f.offer]);
    assert.deepEqual(f.requests.map(([request]) => request.action), ['check-upgrade']);
    assert.deepEqual(runCommand(f.window.opened[0]!.terminal.commands[0]!), [f.home, f.frame.installationId, f.controller.operationId(), f.offer.offerId]);
    // A fresh activation after an extension update uses the same startup route.
    const updated = await commandsFixture();
    try {
      updated.state.observation = updated.ready();
      updated.controller.observe(updated.state.observation);
      await updated.handlers.get('insrc.daemon.upgrade')!();
      assert.deepEqual(updated.offers, [updated.offer]);
      assert.equal(updated.window.opened.length, 1);
    } finally { await updated.cleanup(); }
  } finally { await f.cleanup(); }
});

test('dismiss-does-not-launch', async () => {
  const f = await commandsFixture();
  try {
    f.state.accept = false;
    f.controller.observe(f.stopped);
    await f.handlers.get('insrc.daemon.upgrade')!();
    f.controller.observe(f.stopped);
    assert.deepEqual(f.offers, [f.offer]);
    assert.equal(f.window.opened.length, 0);
    assert.equal(f.requests.length, 1);
    assert.deepEqual(f.failures, []);
  } finally { await f.cleanup(); }
});

test('terminal-tui-close-reload-and-fresh-operation-correlation', async () => {
  const f = await commandsFixture();
  try {
    f.state.observation = { ...f.frame, status: 'blocked', retry: { kind: 'install-cleanup', operationId: 'original' } };
    await f.handlers.get('insrc.daemon.retryInstall')!();
    const terminal = f.window.opened[0]!.terminal, id = f.controller.operationId()!;
    assert.notEqual(id, 'original');
    assert.deepEqual(runCommand(terminal.commands[0]!), [f.home, f.frame.installationId, id, '']);
    const observation = f.ready('next', id);
    assert.equal(f.controller.observe({ ...observation, launch: { operationId: id, match: 'uncorrelated' } }), undefined);
    assert.equal(f.controller.observe({ ...observation, launch: { operationId: id, match: 'last' } }), 'Daemon installation verified');
    // The original terminal remains the only terminal while the TUI uses it.
    assert.equal(terminal.commands.length, 1);
    f.window.close(terminal);
    assert.equal(f.refreshes(), 2);
    assert.equal(f.controller.operationId(), id, 'close must still inspect the exact terminal operation once');
    assert.equal(f.controller.observe({ ...observation, launch: { operationId: id, match: 'last' } }), 'Daemon installation verified');
    assert.equal(f.controller.operationId(), undefined);
    const reloaded = await commandsFixture();
    try {
      // Reload has no positively identified surviving terminal. Ordinary
      // readiness is visible without replay or crediting another launch.
      assert.equal(reloaded.controller.observe(reloaded.ready('next', id), true), undefined);
      assert.equal(reloaded.controller.operationId(), undefined);
      assert.equal(reloaded.window.opened.length, 0);
    } finally { await reloaded.cleanup(); }
  } finally { await f.cleanup(); }
});

test('migration-diagnostics-and-exact-owner-eligible-retry', async () => {
  const f = await commandsFixture();
  try {
    const active = { operationId: 'upgrade-recovery', phase: 'blocked' as const, errorCode: 'hook-failed',
      hook: { id: 'schema', version: '2', stage: 'test' as const } };
    f.state.observation = { ...f.stopped, status: 'blocked', active, retry: { kind: 'upgrade', operationId: active.operationId } };
    assert.match(f.controller.observe(f.state.observation)!, /upgrade-recovery is blocked.*hook-failed.*hook schema v2 \(test\)/);
    f.state.execute = async (request, options) => {
      assert.equal(request.action, 'retry-migration');
      assert.equal(options.selected.releaseId, 'previous');
      assert.equal(request.operationId, active.operationId);
      f.state.observation = f.ready('next', active.operationId);
      const result = f.event(request.operationId, 'ready');
      return { ...result, state: { ...result.state, candidateId: 'next' } };
    };
    await f.handlers.get('insrc.daemon.retryMigration')!();
    assert.deepEqual(f.outcomes, ['Daemon is ready.']);
    f.state.observation = { ...f.stopped, status: 'busy', active, retry: { kind: 'upgrade', operationId: active.operationId } };
    await f.handlers.get('insrc.daemon.retryMigration')!();
    assert.equal(f.requests.length, 1);
    assert.match(f.failures[0]!, /No eligible blocked migration/);
  } finally { await f.cleanup(); }
});

test('graceful-stop-and-capability-gated-same-operation-immediate', async () => {
  const f = await commandsFixture();
  try {
    f.state.observation = f.ready();
    f.state.execute = async request => {
      assert.equal(request.action, 'stop');
      assert.equal(request.shutdownMode, 'graceful');
      const result = f.event(request.operationId, 'stopped');
      f.state.observation = { ...f.stopped, last: result.state };
      return result;
    };
    await f.handlers.get('insrc.daemon.stop')!();
    assert.deepEqual(f.outcomes, ['Daemon stopped.']);
    const proof = { operationId: 'existing-drain', releaseId: 'previous', instanceId: 'daemon' };
    const busy = { ...f.stopped, status: 'busy' as const, active: { operationId: proof.operationId, phase: 'quiescing' as const } };
    const immediateAction = () => f.controller.menuActions().find(action => action.label.startsWith('Stop daemon immediately'));
    f.controller.observe(busy);
    assert.equal(immediateAction(), undefined);
    f.state.observation = { ...busy, immediateStop: proof };
    f.state.execute = async (request, options) => {
      assert.deepEqual(request, { action: 'stop', operationId: proof.operationId, shutdownMode: 'immediate' });
      assert.deepEqual(options.expectedImmediate, proof);
      return f.event(request.operationId, 'quiescing', 'progress');
    };
    f.controller.observe(f.state.observation);
    const action = immediateAction()!;
    f.state.confirm = false;
    await action.run();
    assert.equal(f.requests.length, 1);
    f.state.confirm = true;
    await action.run();
    assert.equal(f.requests.length, 2);
    assert.equal(f.state.confirmations, 2);
    assert.match(f.progress[0]!, /Waiting for verified exit/);
    f.state.observation = { ...busy, immediateStop: { ...proof, instanceId: 'different-daemon' } };
    await action.run();
    assert.equal(f.requests.length, 2);
    assert.equal(f.state.confirmations, 2);
    assert.match(f.failures[0]!, /Graceful shutdown can continue/);
    assert.deepEqual(f.outcomes, ['Daemon stopped.']);
    f.state.observation = f.stopped;
    f.state.execute = async request => {
      const result = f.event(request.operationId, 'ready');
      f.state.observation = f.ready('previous', request.action === 'start' ? request.operationId : 'unrelated');
      return result;
    };
    await f.handlers.get('insrc.daemon.start')!();
    await f.handlers.get('insrc.daemon.restart')!();
    assert.deepEqual(f.outcomes, ['Daemon stopped.', 'Daemon is ready.']);
    assert.match(f.failures[1]!, /no matching verified completion/);
  } finally { await f.cleanup(); }
});
