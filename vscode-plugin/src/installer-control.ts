import { spawn } from 'node:child_process';
import { basename, dirname, isAbsolute, join, relative, resolve } from 'node:path';
import { INSTALLED_MCP_ENTRY, InstallerError, MAX_CONTROL_BYTES } from '../../src/installer/contracts.js';
import type { ImmediateStopEligibility, InstallationLocation, LocalEndpoint, ManagerEvent, ManagerRequest } from '../../src/installer/contracts.js';
import { assertDevVersionName } from '../../src/installer/dev.js';
import { assertToken, resolveInstallationLocation } from '../../src/installer/location.js';
import type { InstallationInspection } from '../../src/installer/manager-observation.js';
import { parseInstaller, parseManagerRequest } from '../../src/installer/schemas.js';
import { resolveInstallerLaunchAsset } from './installer-assets.js';

const maxManagerOutputBytes = 1024 * 1024;
const discoveryTimeoutMs = 15_000;
const managerTimeoutMs = 600_000;
const actions = ['check-upgrade', 'start', 'stop', 'restart', 'retry-migration'] as const;
type Action = typeof actions[number];
type ControlRequest = Pick<ManagerRequest, 'operationId' | 'shutdownMode'> & { action: Action };
type Selection = NonNullable<InstallationInspection['selected']>;

interface ControlOptions {
  signal?: AbortSignal;
  timeoutMs?: number;
}

function controlError(code: string, message: string) {
  return new InstallerError(code, message);
}

function runFramedControl(command: string, args: string[], options: {
  env: NodeJS.ProcessEnv;
  input?: string;
  signal?: AbortSignal | undefined;
  timeoutMs: number;
  byteLimit: number;
  onFrame: (frame: unknown) => void;
}): Promise<void> {
  const { signal } = options;
  signal?.throwIfAborted();
  return new Promise((resolve, reject) => {
    const child = spawn(command, args, { env: options.env, shell: false, stdio: ['pipe', 'pipe', 'pipe'] });
    let pending = Buffer.alloc(0), total = 0, settled = false;
    const decoder = new TextDecoder('utf-8', { fatal: true });
    const abort = () => fail(controlError('control-cancelled', 'Installer control was cancelled'));
    const timer = setTimeout(() => fail(controlError('control-timeout', 'Installer control timed out')), options.timeoutMs);
    function finish() {
      settled = true;
      clearTimeout(timer);
      signal?.removeEventListener('abort', abort);
    }
    function fail(error: unknown) {
      if (settled) return;
      finish();
      // This is the subprocess we spawned for the request. Daemon shutdown
      // stays with the installed manager and its IPC.
      child.kill('SIGTERM');
      reject(error);
    }
    signal?.addEventListener('abort', abort, { once: true });
    child.stdout.on('data', (chunk: Buffer) => {
      if (settled) return;
      total += chunk.length;
      if (total > options.byteLimit) {
        fail(controlError('control-frame-invalid', 'Installer output exceeds its byte limit'));
        return;
      }
      pending = Buffer.concat([pending, chunk]);
      try {
        let newline = pending.indexOf(10);
        while (newline !== -1 && !settled) {
          if (newline === 0 || newline > MAX_CONTROL_BYTES) throw new Error('Invalid frame size');
          options.onFrame(JSON.parse(decoder.decode(pending.subarray(0, newline))) as unknown);
          pending = pending.subarray(newline + 1);
          newline = pending.indexOf(10);
        }
        if (pending.length > MAX_CONTROL_BYTES) throw new Error('Invalid frame size');
      } catch {
        fail(controlError('control-frame-invalid', 'Installer returned invalid or unrelated control output'));
      }
    });
    // Drain diagnostics without reflecting unbounded or private child output in the IDE.
    child.stderr.resume();
    child.stdin.on('error', () => fail(controlError('control-unavailable', 'Could not write the installer request')));
    child.once('error', () => fail(controlError('control-unavailable', 'Could not start installer control')));
    child.once('close', (code) => {
      if (settled) return;
      if (code !== 0 || pending.length !== 0) {
        fail(controlError('control-unavailable', 'Installer control did not exit with a complete response'));
        return;
      }
      finish();
      resolve();
    });
    if (signal?.aborted) abort();
    else child.stdin.end(options.input);
  });
}

function sameEndpoint(left: LocalEndpoint, right: LocalEndpoint): boolean {
  return left.kind === right.kind && left.address === right.address && left.installationId === right.installationId;
}

function containedPath(root: string, path: string): boolean {
  const remainder = relative(root, path);
  return isAbsolute(path) && remainder !== '' && remainder !== '..' && !remainder.startsWith('../') && !isAbsolute(remainder);
}

function selectedDirectory(selected: Selection, location: InstallationLocation): string | undefined {
  const releaseDirectory = join(location.home, 'releases', selected.releaseId);
  if (containedPath(releaseDirectory, selected.managerEntry)) {
    if (location.daemonEndpoint.kind === 'unix' && selected.managerEntry !== resolve(selected.managerEntry)) return undefined;
    return releaseDirectory;
  }
  if (selected.mode !== 'dev' || location.daemonEndpoint.kind !== 'unix') return undefined;

  const directory = dirname(selected.managerEntry);
  if (dirname(directory) !== location.home || selected.managerEntry !== join(directory, 'manager.mjs')) return undefined;
  assertDevVersionName(basename(directory));
  return directory;
}

function validInspection(result: InstallationInspection, location: InstallationLocation, host: string, operationId?: string): boolean {
  const { selected, daemon, active, last, launch, retry, status } = result;
  if (result.installationId !== location.installationId || `${result.target.os}-${result.target.arch}` !== host || launch?.operationId !== operationId) return false;
  if (selected) {
    if (!sameEndpoint(selected.endpoint, location.daemonEndpoint)
      || !containedPath(join(location.home, 'runtimes'), selected.node)) return false;
    const directory = selectedDirectory(selected, location);
    if (directory === undefined
      || (selected.mcpEntry !== undefined && selected.mcpEntry !== join(directory, INSTALLED_MCP_ENTRY))) return false;
  }
  if (daemon && (!sameEndpoint(daemon.endpoint, location.daemonEndpoint) || daemon.releaseId !== selected?.releaseId)) return false;
  if (status === 'ready' && (!daemon || active) || status === 'stopped' && (!selected || daemon || active)) return false;
  if (['missing', 'unmanaged', 'unsupported'].includes(status) && (selected || daemon || active || last || retry)) return false;
  if (retry && (!['busy', 'blocked'].includes(status) || (retry.kind === 'upgrade'
    ? !selected || active?.operationId !== retry.operationId : !!selected || (active !== undefined && active.operationId !== retry.operationId)))) return false;
  if (launch?.match === 'active' && (!['busy', 'blocked'].includes(status) || active?.operationId !== operationId)) return false;
  if (launch?.match === 'last' && (status !== 'ready' || !last || last.operationId !== operationId || last.phase !== 'ready' || last.errorCode)) return false;
  return true;
}

function admitsRequest(observation: InstallationInspection, request: ControlRequest, expected?: ImmediateStopEligibility): boolean {
  if (request.action === 'retry-migration') {
    return observation.status === 'blocked' && observation.retry?.kind === 'upgrade'
      && observation.retry.operationId === request.operationId && observation.active?.operationId === request.operationId;
  }
  if (request.action === 'stop' && request.shutdownMode === 'immediate') {
    const proof = observation.immediateStop;
    return !!proof && !!expected && observation.status === 'busy' && observation.active?.phase === 'quiescing'
      && observation.active.operationId === request.operationId && proof.operationId === request.operationId
      && expected.operationId === proof.operationId && expected.releaseId === proof.releaseId && expected.instanceId === proof.instanceId;
  }
  return observation.status === 'ready' || observation.status === 'stopped';
}

/** One window's installation boundary. Discovery and executable verification belong to the packaged installer. */
export class InstallerControl {
  readonly location: InstallationLocation;
  #host = `${process.platform}-${process.arch}`;

  constructor(private readonly extensionPath: string, selection: { home?: string; installationId?: string } = {}) {
    this.location = resolveInstallationLocation(selection.installationId ?? 'default', { home: selection.home });
  }

  async inspect(options: ControlOptions & { operationId?: string } = {}): Promise<InstallationInspection> {
    const { home, installationId } = this.location;
    const asset = await resolveInstallerLaunchAsset(this.extensionPath, this.#host, home, installationId);
    if (asset.kind === 'unavailable') throw controlError('control-unavailable', asset.reason);
    const args = [asset.scriptPath, '--inspect', '--home', home, '--installation-id', installationId];
    if (options.operationId !== undefined) {
      assertToken(options.operationId);
      args.push('--operation-id', options.operationId);
    }
    let result: InstallationInspection | undefined;
    await runFramedControl('/bin/sh', args, {
      env: asset.qualificationEnv,
      signal: options.signal,
      timeoutMs: options.timeoutMs ?? discoveryTimeoutMs,
      byteLimit: MAX_CONTROL_BYTES + 1,
      onFrame: frame => {
        if (result) throw new Error('Expected one inspection');
        const inspection = parseInstaller('installationInspection', frame);
        if (!validInspection(inspection, this.location, this.#host, options.operationId)) throw new Error('Wrong inspection identity');
        result = inspection;
      },
    });
    if (!result) throw controlError('control-frame-invalid', 'Installer returned no inspection');
    return result;
  }

  async execute(request: ControlRequest, options: ControlOptions & {
    selected: Pick<Selection, 'releaseId' | 'mode'>;
    expectedImmediate?: ImmediateStopEligibility;
    onProgress?: (event: ManagerEvent) => void;
  }): Promise<ManagerEvent> {
    const { home, installationId } = this.location;
    if (!actions.includes(request.action)) {
      throw controlError('install-terminal-required', 'Installation and upgrade require the shared installer terminal');
    }
    const wire = parseManagerRequest({ ...request, protocolVersion: 1, installationId });
    const inspection = await this.inspect(options);
    const { selected } = inspection;
    if (!selected || selected.releaseId !== options.selected.releaseId || selected.mode !== options.selected.mode ||
      !admitsRequest(inspection, request, options.expectedImmediate)) {
      throw controlError('selection-changed', 'The selected installation does not currently admit this operation');
    }
    const env = { ...process.env };
    delete env['NODE_OPTIONS'];
    delete env['NODE_PATH'];
    delete env['NODE_COMPILE_CACHE'];
    env['INSRC_HOME'] = home;
    env['INSRC_INSTALLATION_ID'] = installationId;
    env['ONNXRUNTIME_NODE_INSTALL_CUDA'] ??= 'skip';
    let result: ManagerEvent | undefined;
    const immediate = wire.action === 'stop' && wire.shutdownMode === 'immediate';
    await runFramedControl(selected.node, [selected.managerEntry, '--home', home, '--installation-id', installationId], {
      env,
      input: JSON.stringify(wire) + '\n',
      signal: options.signal,
      timeoutMs: options.timeoutMs ?? managerTimeoutMs,
      byteLimit: maxManagerOutputBytes,
      onFrame: frame => {
        const event = parseInstaller('managerEvent', frame);
        if (result || event.operationId !== wire.operationId) throw new Error('Wrong manager result identity or order');
        // Escalation acknowledges the existing quiescing operation, which
        // continues to own shutdown and its eventual final result.
        if (event.kind === 'result' || immediate && event.state.phase === 'quiescing') result = event;
        else options.onProgress?.(event);
      },
    });
    if (!result) throw controlError('control-frame-invalid', 'Installer manager returned no result');
    return result;
  }
}
