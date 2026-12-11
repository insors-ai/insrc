import { randomUUID } from 'node:crypto';
import { InstallerError } from './contracts.js';
import type { Delivery, DependencyDecision, InstallationLocation, ManagerEvent, Target, UpgradeOffer } from './contracts.js';
import { InstallerManager } from './manager.js';
import type { ManagerPeers } from './peer-contracts.js';
import { requireTerminal } from './terminal-admission.js';
import { assertToken } from './location.js';
import { parseInstaller, parseReleaseManifest } from './schemas.js';
import { CODING_CLI_RECOMMENDATION } from './dependency-context.js';
import { launchInstalledTui, migrationRetryCommand, publishInstalledLauncher, retryCommand, selectInstalledTui } from './installed-launcher.js';
import { retirePreviousDevVersion } from './dev-retirement.js';
import type { TuiExit, TuiSelection } from './installed-launcher.js';

export interface TerminalUI {
  streams: Parameters<typeof requireTerminal>[0];
  ask(question: string): Promise<string>;
  write(message: string): void;
  close(): void;
}
export interface TerminalInstallOptions {
  location: InstallationLocation; target: Target; peers: ManagerPeers; ui: TerminalUI;
  operationId?: string | undefined;
  expectedOfferId?: string | undefined;
  signal?: AbortSignal | undefined;
  select?: typeof selectInstalledTui | undefined;
  publish?: ((...args: Parameters<typeof publishInstalledLauncher>) => string | Promise<string>) | undefined;
  launch?: ((selection: TuiSelection) => Promise<TuiExit>) | undefined;
}
export interface TerminalOutcome { kind: 'completed' | 'cancelled' | 'already-completed' | 'failed' | 'post-install-tui-error'; code: number; event?: ManagerEvent | undefined; errorCode?: string | undefined }
const affirmative = (answer: string) => /^(y|yes)$/i.test(answer.trim());
const staleOffer = (cause?: unknown) => new InstallerError('offer-stale', 'The expected offer is no longer available for the selected installation', { cause });

export function assertExpectedOfferId(value: string): void {
  if (!/^[a-f0-9]{64}$/.test(value)) throw new InstallerError('schema-invalid', 'Invalid expected upgrade offer ID');
}

/** All consent comes from this terminal, never machine request flags. */
export async function runTerminalInstall(options: TerminalInstallOptions): Promise<TerminalOutcome> {
  const { location, target, peers, ui, expectedOfferId } = options;
  const admission = requireTerminal(ui.streams); let operationId = options.operationId ?? randomUUID();
  const manager = new InstallerManager(location, target, peers, event => ui.write(`${event.state.phase}${event.state.message ? ': ' + event.state.message : ''}\n`));
  let ready: ManagerEvent | undefined;
  const checkCancellation = () => { if (options.signal?.aborted) throw new InstallerError('cancelled', 'Installation cancelled'); };
  const ask = async (question: string, fallback = '') => {
    checkCancellation();
    const answer = (await ui.ask(question)).trim();
    checkCancellation();
    if (answer.length > 2048 || /[\x00-\x1f]/.test(answer)) throw new InstallerError('input-invalid', 'Terminal input exceeds its bound');
    return answer || fallback;
  };
  const showRetry = async (prefix: string, releaseId: string) => {
    ui.write(prefix);
    try { ui.write(`${await retryCommand(location, target, releaseId)}\n`); }
    catch { ui.write(`Installed control files could not be verified. Inspect the installation at ${location.home} before retrying.\n`); }
  };
  try {
    checkCancellation();
    assertToken(operationId);
    if (expectedOfferId !== undefined) assertExpectedOfferId(expectedOfferId);
    let inspected = manager.inspect();
    if (expectedOfferId !== undefined && (inspected.kind !== 'present' ||
      !inspected.snapshot.installation.activeReleaseId || inspected.snapshot.operation)) throw staleOffer();

    if (inspected.kind === 'corrupt') throw new InstallerError('controller-corrupt', inspected.reason);
    if (inspected.kind === 'present' && inspected.installRetryOperationId) {
      const original = inspected.installRetryOperationId;
      if (operationId === original) throw new InstallerError('operation-conflict', 'A fresh install requires a new operation identity');
      ui.write(`Interrupted install ${original} requires cleanup before a fresh installation.\n`);
      if (!affirmative(await ask('Retry install? [y/N] '))) return { kind: 'cancelled', code: 130 };
      ui.write('Completing interrupted install cleanup...\n');
      await manager.retryInstall(admission, original, options.signal); checkCancellation();
      ui.write('Cleanup completed. Starting a fresh installation.\n');
      if (options.operationId === undefined) operationId = randomUUID();
      inspected = manager.inspect();
      if (inspected.kind === 'corrupt') throw new InstallerError('controller-corrupt', inspected.reason);
      if (inspected.kind === 'present' && inspected.snapshot.installation.activeReleaseId) {
        ui.write('Another installation completed; the existing release is preserved.\n'); return { kind: 'already-completed', code: 0 };
      }
    }
    if (inspected.kind === 'present' && inspected.snapshot.operation) throw new InstallerError('busy', 'An unfinished operation requires explicit reconciliation');
    if (expectedOfferId === undefined && inspected.kind === 'present' && inspected.snapshot.lastResult?.operationId === operationId) {
      const releaseId = inspected.snapshot.installation.activeReleaseId;
      if (releaseId) await showRetry('This operation already completed. Open the installed TUI with:\n', releaseId);
      else ui.write('This operation already completed.\n');
      return { kind: 'already-completed', code: 0 };
    }
    let delivery: Delivery, acceptedOfferId: string | undefined;
    const upgrading = inspected.kind === 'present' && !!inspected.snapshot.installation.activeReleaseId;
    if (upgrading && inspected.kind === 'present') {
      delivery = inspected.snapshot.installation.delivery;
      ui.write(`Installed delivery: ${delivery.mode} ${delivery.repository}\n`);
      let offer: UpgradeOffer | undefined;
      try {
        if (expectedOfferId !== undefined) {
          const releaseId = inspected.snapshot.installation.activeReleaseId!;
          const port = delivery.mode === 'bundle' ? peers.bundle : peers.dev;
          const selected = await port?.open(location, releaseId);
          if (!selected || selected.releaseId !== releaseId || parseReleaseManifest(selected.manifest, { target }).releaseId !== releaseId) throw staleOffer();
        }
        offer = await manager.checkUpgrade(options.signal);
      } catch (cause) {
        checkCancellation();
        if (expectedOfferId !== undefined) throw staleOffer(cause);
        throw cause;
      }
      if (expectedOfferId !== undefined) {
        const current = manager.inspect();
        if (offer?.offerId !== expectedOfferId || current.kind !== 'present' ||
          current.snapshot.revision !== inspected.snapshot.revision) throw staleOffer();
      }
      if (!offer) { ui.write('The selected installation is current.\n'); return { kind: 'already-completed', code: 0 }; }
      if (!affirmative(await ask(`Upgrade ${offer.currentReleaseId ?? 'installation'} to ${offer.candidateReleaseId}? [y/N] `))) return { kind: 'cancelled', code: 130 };
      acceptedOfferId = offer.offerId;
    } else {
      const mode = await ask('Delivery mode: bundle or dev [bundle]: ', 'bundle');
      if (mode !== 'bundle' && mode !== 'dev') throw new InstallerError('delivery-invalid', 'Choose bundle or dev');
      delivery = mode === 'bundle'
        ? { mode, repository: await ask('GitHub repository [insors-ai/insrc]: ', 'insors-ai/insrc'), channel: await ask('Release channel [stable]: ', 'stable') }
        : { mode, repository: await ask('Source repository URL: '), branch: await ask('Source branch: ') };
      parseInstaller('delivery', delivery);
      if (mode === 'dev' && !peers.dev) throw new InstallerError('capability-unavailable', 'Dev delivery requires the owning s2 adapter');
    }
    if (!peers.dependencies || !peers.lifecycle || !peers.migrations) throw new InstallerError('capability-unavailable', 'Dependency, lifecycle/readiness and migration adapters are required');
    const report = parseInstaller('dependencyReport', await peers.dependencies.inspect(location, { signal: options.signal }));
    checkCancellation();
    for (const recommendation of new Set(report.recommendations)) ui.write(`${recommendation}\n`);
    if (!Object.values(report.agents).some(Boolean) && !report.recommendations.includes(CODING_CLI_RECOMMENDATION)) ui.write(`${CODING_CLI_RECOMMENDATION}\n`);
    let decision: DependencyDecision | undefined;
    if (report.ollamaInstallOffer) {
      const offer = report.ollamaInstallOffer;
      decision = { offerId: offer.id, choice: affirmative(await ask(`Install and start Ollama ${offer.version} at ${offer.destination}? [y/N] `)) ? 'install' : 'decline' };
    }
    if (!affirmative(await ask(`${upgrading ? 'Upgrade' : 'Install'} this installation at ${location.home}? [y/N] `))) return { kind: 'cancelled', code: 130 };
    ready = upgrading
      ? await manager.upgradeFromTerminal(admission, { protocolVersion: 1, operationId, installationId: location.installationId, action: 'upgrade', acceptedOfferId: acceptedOfferId! }, decision, options.signal, expectedOfferId)
      : await manager.install(admission, operationId, delivery, decision, options.signal);
    checkCancellation();
    if (ready.state.phase !== 'ready' || ready.state.errorCode || !ready.state.candidateId) throw new InstallerError(ready.state.errorCode ?? 'installation-blocked', ready.state.message ?? 'Installation did not reach verified readiness');
  } catch (error) {
    const cancelled = options.signal?.aborted === true || error instanceof Error && (error.name === 'AbortError' || error.name === 'TerminalClosedError' || error instanceof InstallerError && error.code === 'cancelled');
    try {
      ui.write(cancelled ? `Installation cancelled.${ready?.state.message ? '\n' + ready.state.message : ''}\n` : `${error instanceof InstallerError ? error.code : 'install-failed'}: ${error instanceof Error ? error.message : 'Installation failed'}\n`);
      if (!cancelled) {
        const inspected = manager.inspect();
        if (inspected.kind === 'present' && inspected.upgradeRetryOperationId && inspected.snapshot.installation.activeReleaseId) {
          const original = inspected.upgradeRetryOperationId, state = inspected.snapshot.operation;
          if (state?.message && ready?.operationId !== original) ui.write(`${state.errorCode ?? 'upgrade-blocked'}: ${state.message}\n`);
          ui.write(`To retry upgrade ${original} with the same candidate, run:\n`);
          try { ui.write(`${await migrationRetryCommand(location, target, inspected.snapshot.installation.activeReleaseId, original)}\n`); }
          catch { ui.write(`Verify the installed manager and private runtime at ${location.home} before retrying operation ${original}.\n`); }
        }
      }
    } catch { /* The terminal may already be closed; never retry the operation. */ }
    return { kind: cancelled ? 'cancelled' : 'failed', code: cancelled ? 130 : 1, event: ready, errorCode: error instanceof InstallerError ? error.code : undefined };
  } finally { ui.close(); }
  // Manager returned only after ready commit and native lock release. No
  // subsequent launcher/TUI failure may rewrite that completed installation.
  try {
    checkCancellation();
    const selected = await (options.select ?? selectInstalledTui)(location, target, peers, ready);
    checkCancellation();
    await (options.publish ?? publishInstalledLauncher)(location, target, ready.state.candidateId!, ready);
    checkCancellation();
    const retirement = retirePreviousDevVersion(location, target, peers, selected.releaseId);
    const exit = await (options.launch ?? launchInstalledTui)(selected).finally(async () => { await retirement; });
    if (exit.code !== 0 || exit.signal) throw new InstallerError('post-install-tui-error', 'The TUI ended unsuccessfully');
    return { kind: 'completed', code: 0, event: ready };
  } catch (error) {
    if (error instanceof InstallerError && error.code === 'cancelled') return { kind: 'cancelled', code: 130, event: ready, errorCode: error.code };
    try { await showRetry('Installation completed; the TUI could not open. Retry without reinstalling:\n', ready.state.candidateId!); } catch { /* Completed selection survives terminal loss too. */ }
    return { kind: 'post-install-tui-error', code: 1, event: ready, errorCode: error instanceof InstallerError ? error.code : 'post-install-tui-error' };
  }
}
