import assert from 'node:assert/strict';
import { existsSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import { connect } from 'node:net';
import { join } from 'node:path';
import { setTimeout as delay } from 'node:timers/promises';
import * as vscode from 'vscode';
import type { Delivery, UpgradeOffer } from '../../../../src/installer/contracts.js';
import type { PreparedReleaseOffer } from '../../../../src/installer/peer-contracts.js';
import { createDaemonConnection, createInstallerActivation } from '../../activation.js';
import { InstallerControl } from '../../installer-control.js';
import { resolveInstallerAsset } from '../../installer-assets.js';
import { registerInstallerTerminalCommands } from '../../installer-terminal.js';
import { createCommandRegistry } from '../../surfaces/command-registry.js';
import type { StatusSnapshot } from '../../surfaces/status-surface.js';
import { awaitInstallerDiscoveryStep, findInstallerTerminal, installerDiscoveryTimeoutMs } from './installer-terminal-discovery.js';

export interface HostScenario {
  root: string;
  home: string;
  parked: string;
  installationId: string;
  delivery: Delivery;
  readinessMs?: number;
  phase: 'install' | 'updated' | 'reopened';
  packageVersion: string;
  scriptSha256: string;
  endpoint: string;
  restartId: string;
  previousInstance?: string;
  blockedUpgradeId?: string;
  previous: { releaseId: string; offer: PreparedReleaseOffer };
  next: { releaseId: string; offer: PreparedReleaseOffer };
}

export async function run(): Promise<void> {
  const spec = JSON.parse(readFileSync(process.env['INSRC_VSCODE_HOST_SCENARIO']!, 'utf8')) as HostScenario;
  const { root, home, parked, installationId, delivery, previous, next } = spec;
  async function eventually<T>(read: () => T | Promise<T>, message: string, timeout = 45_000, maximum = Infinity): Promise<NonNullable<T>> {
    const until = performance.now() + Math.min(maximum, Math.max(timeout, spec.readinessMs ?? 0));
    do {
      const value = await read();
      if (value) return value as NonNullable<T>;
      await delay(Math.min(100, Math.max(0, until - performance.now())));
    } while (performance.now() < until);
    throw new Error(message);
  }
  const extension = vscode.extensions.getExtension('insors.insrc-vscode');
  assert.ok(extension, 'the host installed the staged VSIX');
  assert.equal(extension.packageJSON.version, spec.packageVersion);
  const control = new InstallerControl(extension.extensionPath, { home, installationId });
  assert.equal(control.location.daemonEndpoint.address, spec.endpoint);
  const target = `${process.platform}-${process.arch}`;
  const asset = resolveInstallerAsset(extension.extensionPath, target, target);
  assert.equal(asset.kind, 'available');
  assert.equal(asset.scriptSha256, spec.scriptSha256);
  const packageEvidence = { packageVersion: spec.packageVersion, scriptPath: asset.scriptPath,
    scriptSha256: asset.scriptSha256, endpoint: spec.endpoint };
  const { client } = createDaemonConnection(control.location.daemonEndpoint.address);
  const opened: vscode.Terminal[] = [], offers: UpgradeOffer[] = [], failures: string[] = [], notes: string[] = [];
  const acknowledged = new Set<vscode.Terminal>();
  const terminalOpened = vscode.window.onDidOpenTerminal(terminal => acknowledged.add(terminal));
  const terminalOutput = new Map<vscode.Terminal, string>();
  const terminalEvents = (vscode.window as typeof vscode.window & {
    onDidWriteTerminalData: vscode.Event<{ terminal: vscode.Terminal; data: string }>;
  }).onDidWriteTerminalData(({ terminal, data }) => {
    terminalOutput.set(terminal, ((terminalOutput.get(terminal) ?? '') + data).slice(-16_384));
  });
  let current: StatusSnapshot = { state: 'unknown' };
  let consent: 'decline' | 'stale' | 'accept' = 'decline';
  let connections = 0;
  let discovering = true;
  const file = (name: string) => join(home, name);
  const optionalText = (name: string) => existsSync(file(name)) ? readFileSync(file(name), 'utf8') : '';
  const supply = (offer: PreparedReleaseOffer) => writeFileSync(file('vscode-fixture-offer.json'), JSON.stringify(offer));
  const execution = (id: string) => vscode.commands.executeCommand('insrc.hostFixture.' + id);
  const openTerminal = async (action: 'install' | 'retryInstall' | 'upgrade') => {
    const before = opened.length;
    discovering = true;
    const terminal = await findInstallerTerminal({ phase: action === 'upgrade' ? 'upgrade' : 'install',
      invoke: () => execution('insrc.daemon.' + action),
      find: () => {
        const handle = opened[before];
        return handle && acknowledged.has(handle) && vscode.window.terminals.includes(handle) ? handle : undefined;
      },
      requested: () => {
        const handle = opened[before];
        return handle !== undefined && vscode.window.terminals.includes(handle);
      },
    });
    discovering = false;
    return terminal;
  };
  let scope: ReturnType<typeof activateFixture> | undefined;

  function activateFixture() {
    const subscriptions: { dispose(): unknown }[] = [];
    const commands = createCommandRegistry((id, handle) => vscode.commands.registerCommand('insrc.hostFixture.' + id, handle), subscriptions);
    const activation = createInstallerActivation({
      client,
      control,
      status: { current: () => current, set: value => { current = value; } },
      probeTimeoutMs: spec.readinessMs ?? 15_000,
      pollMs: 800,
      operationId: () => actions.operationId(),
      onObservation: (value, autostarting) => actions.observe(value, autostarting),
      onReady: async () => {
        await new Promise<void>((resolve, reject) => {
          const socket = connect(control.location.daemonEndpoint.address);
          socket.once('connect', () => { socket.destroy(); resolve(); });
          socket.once('error', reject);
        });
        connections++;
      },
    });
    const actions = registerInstallerTerminalCommands({
      commands, extensionPath: extension.extensionPath, createControl: () => control, isLocal: true, cwd: root,
      host: {
        createTerminal: options => {
          if (existsSync(parked)) renameSync(parked, home);
          const terminal = vscode.window.createTerminal(options);
          opened.push(terminal);
          return terminal;
        },
        onDidCloseTerminal: listener => vscode.window.onDidCloseTerminal(listener),
      },
      acceptOffer: async offer => {
        offers.push(offer);
        if (consent === 'stale') supply(previous.offer);
        return consent !== 'decline';
      },
      confirmImmediate: async () => true,
      showFailure: message => { failures.push(message); },
      noUpgrade: () => {},
      refresh: activation.refresh,
    });
    activation.start();
    return { actions, activation, dispose() { activation.dispose(); actions.dispose(); subscriptions.forEach(item => item.dispose()); } };
  }
  const prompts = () => optionalText('vscode-fixture-prompts').trim().split('\n').filter(Boolean);
  async function answer(terminal: vscode.Terminal, values: string[], position: number): Promise<void> {
    for (const [index, value] of values.entries()) {
      await eventually(() => prompts().length > position + index, `Missing native installer prompt number ${position + index + 1}`);
      terminal.sendText(value, true);
    }
  }
  async function closeTerminal(terminal: vscode.Terminal): Promise<void> {
    terminal.dispose();
    await eventually(() => scope?.actions.operationId() === undefined, 'Terminal closure did not reconcile the owner');
  }
  async function selected(status: string, releaseId: string, signal?: AbortSignal) {
    return eventually(async () => {
      signal?.throwIfAborted();
      const state = await control.inspect({ signal });
      return state.status === status && state.selected?.releaseId === releaseId ? state : undefined;
    }, `Did not observe ${status} for ${releaseId}`, 90_000);
  }

  try {
    await awaitInstallerDiscoveryStep('extension activation', () => extension.activate());
    const commands = await awaitInstallerDiscoveryStep('command discovery', () => vscode.commands.getCommands());
    assert.ok(commands.includes('insrc.daemon.retryMigration'), 'the packaged extension registered the lifecycle actions');
    discovering = false;
    if (spec.phase === 'install') {
      scope = activateFixture();
      discovering = true;
      const missing = await awaitInstallerDiscoveryStep('initial installation inspection', signal => control.inspect({ signal }));
      assert.equal(missing.status, 'missing', `VS Code install preflight expected a missing installation, observed ${missing.status}`);
      let install = await openTerminal('install');
      assert.equal(opened.length, 1);
      let firstLaunch = scope.actions.operationId();
      assert.ok(firstLaunch);
      const deliveryAnswers = delivery.mode === 'bundle' ? [delivery.mode, delivery.repository, delivery.channel]
        : [delivery.mode, delivery.repository, delivery.branch];
      await answer(install, [...deliveryAnswers, 'yes'], 0);
      if (delivery.mode === 'dev') {
        const interrupted = firstLaunch;
        await eventually(async () => {
          const observation = await control.inspect();
          return observation.status === 'blocked' && observation.retry?.kind === 'install-cleanup'
            && observation.retry.operationId === interrupted;
        }, 'The owner did not publish exact interrupted-install cleanup eligibility');
        const before = prompts().length;
        await closeTerminal(install);
        install = await openTerminal('retryInstall');
        firstLaunch = scope.actions.operationId();
        assert.ok(firstLaunch && firstLaunch !== interrupted, 'retry terminal must use a fresh launch identity');
        await answer(install, ['yes', ...deliveryAnswers, 'yes'], before);
        const cleanup = JSON.parse(readFileSync(join(home, 'install', 'operations', interrupted, 'install-retry.json'), 'utf8'));
        assert.equal(cleanup.operationId, interrupted);
        assert.equal(cleanup.cleanupComplete, true);
      }
      const initial = await selected('ready', previous.releaseId);
      assert.equal(initial.last?.operationId, firstLaunch);
      const correlated = await control.inspect({ operationId: firstLaunch });
      assert.equal(correlated.launch?.match, 'last');
      await eventually(() => optionalText('tui-started'), 'TUI did not start after installation', 90_000);
      const tui = JSON.parse(optionalText('tui-started'));
      assert.equal(tui.release, previous.releaseId);
      assert.equal(tui.tty, true);
      assert.equal(tui.device, Number(optionalText('vscode-fixture-terminal-device')));
      assert.ok(tui.device > 0);
      const visibleTui = `Insrc fixture TUI ready for ${previous.releaseId}`;
      await eventually(() => terminalOutput.get(install)?.includes(visibleTui), 'The original VS Code terminal did not display the TUI output');
      install.sendText('printf open > ' + JSON.stringify(file('vscode-fixture-original-terminal')), true);
      await eventually(() => optionalText('vscode-fixture-original-terminal') === 'open', 'The original terminal did not remain open');
      await eventually(() => connections === 1, 'The adapter did not reconnect to the selected endpoint');
      await closeTerminal(install);
      notes.push('verified first install, exact owner readiness, reconnect and TUI in the original native terminal' +
        (delivery.mode === 'dev' ? ', with explicit first-install cleanup and a fresh owner operation' : ''));
      writeFileSync(file('vscode-fixture-close-request'), firstLaunch);
      const closing = await eventually(async () => {
        const state = await control.inspect();
        return state.active?.operationId === spec.restartId && state.active.phase === 'quiescing' ? state : undefined;
      }, 'The independent restart did not reach its graceful drain');
      assert.equal(closing.selected?.releaseId, previous.releaseId);
      assert.ok(initial.daemon?.instanceId);
      writeFileSync(join(root, 'vscode-fixture-install-result.json'), JSON.stringify({ ok: true, editor: vscode.version, notes,
        ...packageEvidence, installId: firstLaunch, previousInstance: initial.daemon.instanceId,
        restartAtClose: closing.active, terminalDevice: tui.device, visibleTui }));
      return;
    }
    if (spec.phase === 'updated') {
      discovering = true;
      const initial = await awaitInstallerDiscoveryStep('upgrade predecessor inspection', signal => selected('ready', previous.releaseId, signal));
      assert.equal(initial.last?.operationId, spec.restartId,
        `VS Code upgrade preflight expected restart ${spec.restartId}, observed ${initial.last?.operationId ?? 'none'}`);
      assert.ok(initial.daemon?.instanceId && initial.daemon.instanceId !== spec.previousInstance,
        'VS Code upgrade preflight did not observe a restarted predecessor daemon');
      supply(next.offer);
      scope = activateFixture();
      await eventually(() => offers.length === 1, 'VS Code did not discover the upgrade offer within 30 seconds',
        undefined, installerDiscoveryTimeoutMs);
      await eventually(() => connections === 1, 'The updated extension did not reconnect to the retained installation within 30 seconds',
        undefined, installerDiscoveryTimeoutMs);
      discovering = false;
      assert.equal(offers[0]?.candidateReleaseId, next.releaseId);
      assert.equal(opened.length, 0, 'dismissal must not open an upgrade terminal');
      discovering = true;
      const declined = await awaitInstallerDiscoveryStep('predecessor inspection after offer dismissal', signal => selected('ready', previous.releaseId, signal));
      assert.deepEqual(declined.selected, initial.selected);
      assert.deepEqual(declined.last, initial.last);
      assert.deepEqual(declined.daemon, initial.daemon);
      consent = 'stale';
      const before = prompts().length;
      const stale = await openTerminal('upgrade');
      await eventually(() => optionalText('vscode-fixture-terminal-result').includes('offer-stale'), 'The terminal accepted a stale offer');
      assert.equal(prompts().length, before, 'a stale offer did not reach terminal consent');
      assert.equal((await selected('ready', previous.releaseId)).last?.operationId, spec.restartId);
      await closeTerminal(stale);

      consent = 'accept';
      supply(next.offer);
      const upgrade = await openTerminal('upgrade');
      assert.notEqual(upgrade, stale);
      const upgradeId = scope.actions.operationId();
      assert.ok(upgradeId);
      assert.equal(offers.at(-1)?.offerId, offers[0]?.offerId);
      await answer(upgrade, ['yes', 'yes'], before);
      const blocked = await selected('blocked', previous.releaseId);
      assert.equal(blocked.active?.operationId, upgradeId);
      assert.deepEqual(blocked.active?.hook, { id: 'graph-format', version: '1', stage: 'run' });
      assert.deepEqual(blocked.retry, { kind: 'upgrade', operationId: upgradeId });
      await closeTerminal(upgrade);
      notes.push(`verified ${delivery.mode} startup offer, dismissal, terminal revalidation and exact upgrade handoff`);
      writeFileSync(join(root, 'vscode-fixture-updated-result.json'), JSON.stringify({ ok: true, editor: vscode.version, notes,
        ...packageEvidence, recoveredRestart: initial.last, declinedSelection: declined.selected,
        staleOffer: 'offer-stale', blockedMigration: blocked.active, upgradeId, restartedInstance: initial.daemon.instanceId }));
      return;
    }

    const blocked = await selected('blocked', previous.releaseId);
    const upgradeId = spec.blockedUpgradeId;
    assert.ok(upgradeId);
    assert.equal(blocked.active?.operationId, upgradeId);
    assert.equal(blocked.active?.errorCode, 'migration-hook-failed');
    assert.deepEqual(blocked.active?.hook, { id: 'graph-format', version: '1', stage: 'run' });
    assert.deepEqual(blocked.retry, { kind: 'upgrade', operationId: upgradeId });
    scope = activateFixture();
    const diagnostic = await eventually(() => {
      const detail = current.detail;
      return detail?.includes(upgradeId) && detail.includes('migration-hook-failed') && detail.includes('graph-format v1 (run)') ? detail : undefined;
    }, 'The reopened VS Code state did not display the original owned migration diagnostic');
    await execution('insrc.daemon.retryMigration');
    const recovered = await selected('ready', next.releaseId);
    assert.equal(recovered.last?.operationId, upgradeId);
    assert.ok(recovered.daemon?.instanceId && recovered.daemon.instanceId !== spec.previousInstance);
    await eventually(() => connections === 1, 'The adapter did not reconnect to the migrated daemon');

    const mayEscalate = delivery.mode === 'bundle' && process.platform === 'darwin' && process.arch === 'arm64';
    if (mayEscalate) writeFileSync(file('vscode-fixture-hold-drain'), 'hold');
    const stopping = execution('insrc.daemon.stop');
    if (mayEscalate) {
      await eventually(async () => (await control.inspect()).immediateStop, 'The live daemon did not prove immediate shutdown eligibility');
      await scope.activation.refresh();
      const immediate = scope.actions.menuActions().find(item => item.label.startsWith('Stop daemon immediately'));
      assert.ok(immediate, 'the actual owner proof exposes the separately confirmed immediate action');
      await immediate.run();
    }
    await stopping;
    const finished = await selected('stopped', next.releaseId);
    assert.equal(finished.last?.phase, 'stopped');
    assert.deepEqual(failures, []);
    notes.push(mayEscalate ? 'verified exact migration retry and native same-operation immediate shutdown'
      : 'verified exact migration retry and graceful shutdown');
    writeFileSync(join(root, 'vscode-fixture-reopened-result.json'), JSON.stringify({ ok: true, editor: vscode.version, notes,
      ...packageEvidence, diagnostic, retryId: recovered.last?.operationId, finalState: finished.last }));
  } catch (error) {
    writeFileSync(join(root, `vscode-fixture-${spec.phase}-result.json`), JSON.stringify({ ok: false,
      error: error instanceof Error ? error.stack : String(error), discoveryFailure: discovering,
      notes, failures, status: current, prompts: prompts() }));
    throw error;
  } finally {
    terminalEvents.dispose();
    terminalOpened.dispose();
    scope?.dispose();
    opened.forEach(terminal => terminal.dispose());
  }
}
