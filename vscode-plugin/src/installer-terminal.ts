import { randomUUID } from 'node:crypto';
import { accessSync, constants, statSync } from 'node:fs';
import { homedir } from 'node:os';
import { isAbsolute } from 'node:path';
import type { ImmediateStopEligibility, OperationRecord, TerminalInstallHandle, UpgradeOffer } from '../../src/installer/contracts.js';
import type { InstallationInspection } from '../../src/installer/manager-observation.js';
import { parseInstaller } from '../../src/installer/schemas.js';
import { resolveInstallerLaunchAsset } from './installer-assets.js';
import type { InstallerControl } from './installer-control.js';
import type { CommandRegistry } from './surfaces/command-registry.js';

interface Terminal {
  readonly exitStatus: unknown;
  show(preserveFocus?: boolean): void;
  sendText(text: string, addNewLine?: boolean): void;
  dispose(): void;
}

interface TerminalHost {
  createTerminal(options: {
    name: string;
    cwd: string;
    shellPath: string;
    shellArgs: string[];
    env: Record<string, string>;
    strictEnv: boolean;
  }): Terminal;
  onDidCloseTerminal(listener: (terminal: Terminal) => void): { dispose(): void };
}

type Intent = { action: 'install'; retryOperationId?: string } | { action: 'upgrade'; offer: UpgradeOffer };
type LaunchResult = (TerminalInstallHandle & { state: 'opened' | 'reused' })
  | { state: 'launch-failed'; reason: string; manualCommand?: string };
type LifecycleAction = 'start' | 'stop' | 'restart' | 'retry-migration';
type Control = Pick<InstallerControl, 'location' | 'inspect' | 'execute'>;

const shell = '/bin/sh';
const terminalName = 'Insrc Installation';
const quote = (argument: string) => "'" + argument.replaceAll("'", "'\\''") + "'";
const failed = (reason: string): LaunchResult => ({ state: 'launch-failed', reason });

/** Tracks only terminals created by this adapter in this window. The installer owns admission and completion. */
export function createInstallerTerminal(options: {
  host: TerminalHost;
  extensionPath: string;
  control: Pick<InstallerControl, 'location' | 'inspect'>;
  isLocal: boolean;
  cwd: string;
  onClose?: (launchId: string) => void;
}) {
  const { control, host } = options;
  const cancellation = new AbortController();
  let bound: { terminal: Terminal; id: string } | undefined;
  let opening: Promise<LaunchResult> | undefined;
  const closing = host.onDidCloseTerminal(terminal => {
    if (bound?.terminal !== terminal) return;
    const id = bound.id;
    bound = undefined;
    options.onClose?.(id);
  });

  function focus(): LaunchResult | undefined {
    if (bound?.terminal.exitStatus !== undefined || !bound) return undefined;
    try {
      bound.terminal.show(false);
      return { state: 'reused', terminalSessionId: bound.id, operationId: bound.id };
    } catch { return failed('Could not focus the active installer terminal'); }
  }

  async function open(intent: Intent): Promise<LaunchResult> {
    if (!options.isLocal) return failed('The native terminal and selected installation must be on the same host');
    try {
      if (!isAbsolute(options.cwd) || !statSync(options.cwd).isDirectory()) return failed('The installer terminal working directory is unavailable');
      accessSync(options.cwd, constants.X_OK);
      accessSync(shell, constants.X_OK);
    } catch { return failed('The native shell or installer terminal working directory is unavailable'); }
    const target = `${process.platform}-${process.arch}`;
    const { home, installationId } = control.location;
    const asset = await resolveInstallerLaunchAsset(options.extensionPath, target, home, installationId);
    if (asset.kind === 'unavailable') return failed(asset.reason);
    if (!isAbsolute(asset.scriptPath) || /[\u0000-\u001f\u007f]/.test(asset.scriptPath)) {
      return failed('The qualified installer path cannot be passed to the native terminal');
    }
    const signal = cancellation.signal;
    try {
      const observation = await control.inspect({ signal });
      signal.throwIfAborted();
      const id = randomUUID();
      const args = ['--home', home, '--installation-id', installationId, '--operation-id', id];
      if (intent.action === 'upgrade') {
        const offer = parseInstaller('upgradeOffer', intent.offer);
        if (!asset.supportsExpectedOffer) return failed('The qualified installer does not support exact upgrade offers');
        if (!/^[a-f0-9]{64}$/.test(offer.offerId) || offer.installationId !== installationId || !observation.selected
          || offer.currentReleaseId !== observation.selected.releaseId || offer.delivery.mode !== observation.selected.mode
          || (observation.status !== 'ready' && observation.status !== 'stopped')) {
          return failed('The accepted offer no longer matches the selected installation');
        }
        args.push('--expected-offer-id', offer.offerId);
      } else {
        const retry = intent.retryOperationId;
        const eligible = retry === undefined ? observation.status === 'missing'
          : observation.status === 'blocked' && observation.retry?.kind === 'install-cleanup' && observation.retry.operationId === retry;
        if (!eligible) return failed('The selected installation cannot start this install');
      }

      const command = [shell, asset.scriptPath, ...args].map(quote).join(' ');
      let terminal: Terminal;
      try {
        terminal = host.createTerminal({
          name: terminalName, cwd: options.cwd, shellPath: shell, shellArgs: ['-i'],
          strictEnv: true,
          env: { HOME: homedir(), PATH: process.env['PATH'] ?? '/usr/bin:/bin',
            TERM: 'xterm-256color', LANG: process.env['LANG'] ?? 'en_US.UTF-8',
            ONNXRUNTIME_NODE_INSTALL_CUDA: process.env['ONNXRUNTIME_NODE_INSTALL_CUDA'] ?? 'skip', ...asset.qualificationEnv },
        });
      } catch {
        return { state: 'launch-failed', reason: 'Could not open the native installer terminal', manualCommand: command };
      }
      bound = { terminal, id };
      try { terminal.show(false); } catch {
        bound = undefined;
        terminal.dispose();
        return { state: 'launch-failed', reason: 'Could not show the native installer terminal', manualCommand: command };
      }
      try { terminal.sendText(command, true); } catch {
        // Retain the terminal if submission could have reached it. The owner
        // will report whether an operation was actually admitted.
        return failed('Could not confirm delivery of the installer command');
      }
      return { state: 'opened', terminalSessionId: id, operationId: id };
    } catch (error) {
      return failed(error instanceof Error ? error.message : 'Could not verify the selected installation');
    }
  }

  return {
    async launch(intent: Intent): Promise<LaunchResult> {
      if (cancellation.signal.aborted) return failed('The installer terminal controller has been disposed');
      const existing = focus();
      if (existing) return existing;
      if (opening) {
        const result = await opening;
        return focus() ?? result;
      }
      opening = open(intent);
      try { return await opening; }
      finally { opening = undefined; }
    },
    focus,
    dispose() {
      cancellation.abort();
      closing.dispose();
      bound = undefined;
    },
  };
}

/** Explicit palette actions. The startup upgrade check can reuse the same offer handoff. */
export function registerInstallerTerminalCommands(options: {
  commands: CommandRegistry;
  host: TerminalHost;
  extensionPath: string;
  createControl: () => Control;
  isLocal: boolean;
  cwd: string;
  acceptOffer: (offer: UpgradeOffer) => PromiseLike<boolean>;
  confirmImmediate?: () => PromiseLike<boolean>;
  noUpgrade: () => void;
  showFailure: (reason: string, manualCommand?: string) => void;
  showOutcome?: (message: string) => void;
  showProgress?: (detail: string) => void;
  refresh?: () => Promise<void>;
}) {
  const cancellation = new AbortController();
  let control: ReturnType<typeof options.createControl> | undefined;
  let terminal: ReturnType<typeof createInstallerTerminal> | undefined;
  let pendingUpgrade: Promise<void> | undefined;
  let startupChecked = false;
  let latest: InstallationInspection | undefined;
  let tracked: { id: string; intent: Intent; closed: boolean } | undefined;

  function refresh(): void {
    if (!cancellation.signal.aborted) void options.refresh?.().catch(() => {});
  }

  function onClose(id: string): void {
    if (tracked?.id === id) tracked.closed = true;
    refresh();
  }

  function connected() {
    cancellation.signal.throwIfAborted();
    if (!options.isLocal) throw new Error('The native terminal and selected installation must be on the same host');
    control ??= options.createControl();
    terminal ??= createInstallerTerminal({
      host: options.host, extensionPath: options.extensionPath, control, isLocal: options.isLocal, cwd: options.cwd, onClose,
    });
    return { control, terminal };
  }

  function report(result: LaunchResult) {
    if (!cancellation.signal.aborted && result.state === 'launch-failed') options.showFailure(result.reason, result.manualCommand);
  }

  async function launch(intent: Intent) {
    try {
      const result = await connected().terminal.launch(intent);
      if (result.state === 'opened') {
        tracked = { id: result.operationId, intent, closed: false };
        refresh();
      }
      report(result);
    } catch (error) {
      report(failed(error instanceof Error ? error.message : 'Installer terminal is unavailable'));
    }
  }

  async function checkUpgrade(background: boolean, initial?: InstallationInspection) {
    try {
      const { control: selectedControl, terminal: selectedTerminal } = connected();
      if (background && tracked) return;
      const existing = background ? undefined : selectedTerminal.focus();
      if (existing) { report(existing); return; }
      const signal = cancellation.signal;
      const observation = initial ?? await selectedControl.inspect({ signal });
      if (!observation.selected || (observation.status !== 'ready' && observation.status !== 'stopped')) {
        throw new Error('The selected installation cannot check for an upgrade');
      }
      const event = await selectedControl.execute({ action: 'check-upgrade', operationId: randomUUID() },
        { selected: observation.selected, signal, timeoutMs: 30_000 });
      const reply = JSON.parse(event.state.message ?? '{}') as { offer?: unknown } | null;
      signal.throwIfAborted();
      if (reply?.offer === null) { if (!background) options.noUpgrade(); return; }
      const offer = parseInstaller('upgradeOffer', reply?.offer);
      if (offer.installationId !== selectedControl.location.installationId || offer.currentReleaseId !== observation.selected.releaseId
        || offer.delivery.mode !== observation.selected.mode || !/^[a-f0-9]{64}$/.test(offer.offerId)) {
        throw new Error('The upgrade offer is for a different installation or release');
      }
      if (await options.acceptOffer(offer) && !signal.aborted) await launch({ action: 'upgrade', offer });
    } catch (error) {
      if (!background) report(failed(error instanceof Error ? error.message : 'Could not resolve an upgrade offer'));
    }
  }

  async function offerUpgrade(background: boolean, initial?: InstallationInspection): Promise<void> {
    if (pendingUpgrade) return pendingUpgrade;
    pendingUpgrade = checkUpgrade(background, initial);
    try { await pendingUpgrade; } finally { pendingUpgrade = undefined; }
  }

  function ready(observation: InstallationInspection, release?: string): boolean {
    return observation.status === 'ready' && !!observation.daemon && !!observation.selected
      && observation.daemon.releaseId === observation.selected.releaseId
      && (release === undefined || observation.selected.releaseId === release);
  }

  function operationDetail(operation: Pick<OperationRecord, 'operationId' | 'phase' | 'errorCode'> & {
    hook?: NonNullable<InstallationInspection['active']>['hook'];
  }): string {
    const { operationId, phase, hook, errorCode } = operation;
    return [`${operationId} is ${phase}`, errorCode, hook && `hook ${hook.id} v${hook.version} (${hook.stage})`].filter(Boolean).join(' · ');
  }

  function observe(observation: InstallationInspection | undefined, autostarting = false): string | undefined {
    latest = observation;
    if (!observation) return undefined;
    const { selected, active, last, launch: correlation, status } = observation;
    if (selected && (status === 'ready' || status === 'stopped') && !autostarting && !startupChecked) {
      startupChecked = true;
      void offerUpgrade(true, observation);
    }
    const handle = tracked;
    if (!handle) return active && operationDetail(active);
    const upgrade = handle.intent.action === 'upgrade' ? handle.intent.offer : undefined;
    const completed = ready(observation, upgrade?.candidateReleaseId) && last?.operationId === handle.id
      && last.phase === 'ready' && !last.errorCode && (upgrade !== undefined || correlation?.match === 'last' && correlation.operationId === handle.id);
    if (handle.closed) tracked = undefined;
    if (completed) return `Daemon ${upgrade ? 'upgrade' : 'installation'} verified`;
    if (active) return operationDetail(active);
    if (handle.closed) return 'Installer terminal closed. Completion is unconfirmed.';
    return undefined;
  }

  async function lifecycle(action: LifecycleAction, immediate?: ImmediateStopEligibility): Promise<void> {
    try {
      const { control: selectedControl } = connected();
      const signal = cancellation.signal;
      const observation = await selectedControl.inspect({ signal });
      const { selected, status, active, retry } = observation;
      if (!selected) throw new Error('No verified installation is selected');
      let operationId: string;
      if (immediate) {
        const current = observation.immediateStop;
        if (status !== 'busy' || active?.phase !== 'quiescing' || active.operationId !== immediate.operationId
          || current?.operationId !== immediate.operationId || current.releaseId !== immediate.releaseId || current.instanceId !== immediate.instanceId) {
          throw new Error('Immediate shutdown is unavailable for this drain. Graceful shutdown can continue.');
        }
        if (!await options.confirmImmediate?.()) return;
        operationId = immediate.operationId;
      } else if (action === 'retry-migration') {
        if (status !== 'blocked' || retry?.kind !== 'upgrade' || active?.operationId !== retry.operationId) {
          throw new Error('No eligible blocked migration was verified');
        }
        operationId = retry.operationId;
      } else {
        if (status !== 'ready' && status !== 'stopped') throw new Error('The selected installation cannot start another lifecycle operation');
        if (action === 'start' && status === 'ready' || action === 'stop' && status === 'stopped') {
          options.showOutcome?.(`Daemon is already ${status === 'ready' ? 'running' : 'stopped'}.`);
          return;
        }
        operationId = randomUUID();
      }
      signal.throwIfAborted();
      const result = await selectedControl.execute({ action, operationId,
        ...(action === 'stop' ? { shutdownMode: immediate ? 'immediate' as const : 'graceful' as const } : {}) },
      { selected, signal, ...(immediate ? { expectedImmediate: immediate } : {}),
        onProgress: event => { if (!signal.aborted) options.showProgress?.(operationDetail(event.state)); } });
      signal.throwIfAborted();
      if (immediate) {
        options.showProgress?.('Immediate shutdown acknowledged. Waiting for verified exit.');
        return;
      }
      const final = await selectedControl.inspect({ signal });
      const phase: OperationRecord['phase'] = action === 'stop' ? 'stopped' : 'ready';
      const verified = result.kind === 'result' && result.state.phase === phase && !result.state.errorCode
        && final.last?.operationId === operationId && final.last.phase === phase && !final.last.errorCode
        && (action !== 'retry-migration' || result.state.candidateId !== undefined)
        && (phase === 'stopped' ? final.status === 'stopped' && final.selected?.releaseId === selected.releaseId
          : ready(final, action === 'retry-migration' ? result.state.candidateId : selected.releaseId));
      if (!verified) throw new Error('The daemon operation has no matching verified completion');
      options.showOutcome?.(phase === 'stopped' ? 'Daemon stopped.' : 'Daemon is ready.');
    } catch (error) {
      report(failed(error instanceof Error ? error.message : 'Could not verify the daemon operation'));
    } finally { refresh(); }
  }

  async function retryInstall(): Promise<void> {
    try {
      const observation = await connected().control.inspect({ signal: cancellation.signal });
      if (observation.status !== 'blocked' || observation.retry?.kind !== 'install-cleanup') throw new Error('No eligible interrupted install was verified');
      await launch({ action: 'install', retryOperationId: observation.retry.operationId });
    } catch (error) {
      report(failed(error instanceof Error ? error.message : 'Could not verify an interrupted install'));
    }
  }

  options.commands.register({ id: 'insrc.daemon.install', title: 'Install daemon' }, () => launch({ action: 'install' }));
  options.commands.register({ id: 'insrc.daemon.upgrade', title: 'Upgrade daemon' }, () => offerUpgrade(false));
  options.commands.register({ id: 'insrc.daemon.start', title: 'Start daemon' }, () => lifecycle('start'));
  options.commands.register({ id: 'insrc.daemon.stop', title: 'Stop daemon gracefully' }, () => lifecycle('stop'));
  options.commands.register({ id: 'insrc.daemon.restart', title: 'Restart daemon' }, () => lifecycle('restart'));
  options.commands.register({ id: 'insrc.daemon.retryMigration', title: 'Retry migration' }, () => lifecycle('retry-migration'));
  options.commands.register({ id: 'insrc.daemon.retryInstall', title: 'Retry installation' }, retryInstall);

  return {
    launch,
    observe,
    operationId: () => tracked?.id,
    menuActions() {
      const actions: { label: string; run: () => Promise<void> }[] = [];
      if (latest?.status === 'ready') actions.push({ label: 'Stop daemon gracefully', run: () => lifecycle('stop') });
      if (latest?.status === 'stopped') actions.push({ label: 'Start daemon', run: () => lifecycle('start') });
      if (latest?.status === 'ready' || latest?.status === 'stopped') {
        actions.push({ label: 'Restart daemon', run: () => lifecycle('restart') }, { label: 'Upgrade daemon', run: () => offerUpgrade(false) });
      }
      if (latest?.status === 'missing') actions.push({ label: 'Install daemon', run: () => launch({ action: 'install' }) });
      if (latest?.status === 'blocked' && latest.retry?.kind === 'upgrade') actions.push({ label: 'Retry migration', run: () => lifecycle('retry-migration') });
      if (latest?.status === 'blocked' && latest.retry?.kind === 'install-cleanup') actions.push({ label: 'Retry installation', run: retryInstall });
      const proof = latest?.immediateStop;
      if (proof && options.confirmImmediate) actions.push({ label: 'Stop daemon immediately…', run: () => lifecycle('stop', proof) });
      return actions;
    },
    dispose() { cancellation.abort(); terminal?.dispose(); latest = undefined; tracked = undefined; },
  };
}
