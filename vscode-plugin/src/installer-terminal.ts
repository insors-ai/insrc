import { randomUUID } from 'node:crypto';
import { accessSync, constants, statSync } from 'node:fs';
import { homedir } from 'node:os';
import { isAbsolute } from 'node:path';
import type { TerminalInstallHandle, UpgradeOffer } from '../../src/installer/contracts.js';
import { parseInstaller } from '../../src/installer/schemas.js';
import { resolveInstallerAsset } from './installer-assets.js';
import type { InstallerControl } from './installer-control.js';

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
    const asset = resolveInstallerAsset(options.extensionPath, target, target);
    if (asset.kind === 'unavailable') return failed(asset.reason);
    if (!isAbsolute(asset.scriptPath) || /[\u0000-\u001f\u007f]/.test(asset.scriptPath)) {
      return failed('The qualified installer path cannot be passed to the native terminal');
    }
    const { home, installationId } = control.location;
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
          : observation.retry?.kind === 'install-cleanup' && observation.retry.operationId === retry;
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
            ONNXRUNTIME_NODE_INSTALL_CUDA: process.env['ONNXRUNTIME_NODE_INSTALL_CUDA'] ?? 'skip' },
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
    dispose() {
      cancellation.abort();
      closing.dispose();
      bound = undefined;
    },
  };
}
