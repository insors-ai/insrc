/**
 * Story E20260921ad0d45c9:S001 / t6 — the activation shell (VS-Code-free core).
 *
 * `activateExtension` wires the foundation surfaces together and kicks off a
 * BOUNDED, off-the-critical-path reachability probe whose derived state is pushed
 * into the status surface. It NEVER throws and NEVER modifies the editor: a
 * failed/timed-out probe degrades to 'stopped'/'errored'. This module imports no
 * `vscode` — the entry module (extension.ts) binds the real API and calls in
 * here, so this logic is unit-testable with fakes.
 */
import { randomUUID } from 'node:crypto';
import { createConnection } from 'node:net';
import { createIpcClient, openIpcLane, rpc } from '../../src/shared/ipc-client.js';
import type { IpcClient, DaemonReachability } from '../../src/shared/ipc-client.js';
import type { InstallationInspection } from '../../src/installer/manager-observation.js';
import type { InstallerControl } from './installer-control.js';
import type { McpLaunchTarget } from './hosts/mcp-writer.js';
import type { StatusSurface, DaemonUiState } from './surfaces/status-surface.js';

/** Default bound for the activation reachability probe (ms). */
export const DEFAULT_PROBE_TIMEOUT_MS = 3000;

export interface ActivationDeps {
  client: IpcClient;
  status: StatusSurface;
  /** Bound for the reachability probe; defaults to {@link DEFAULT_PROBE_TIMEOUT_MS}. */
  probeTimeoutMs?: number | undefined;
  /**
   * Called once when the probe and any automatic start have finished, whatever their outcome, so
   * work that needs a reachable daemon (the settings pull, the update check, onboarding) can follow.
   */
  onSettled?: (() => void) | undefined;
  probe?: (() => Promise<void>) | undefined;
  signal?: AbortSignal | undefined;
}

/** Reachability is a subset of the UI states; map it straight through. */
function toUiState(reachability: DaemonReachability): DaemonUiState {
  return reachability;
}

/**
 * Probe the daemon's reachability under a bounded deadline and push the derived
 * state into the status surface. Never throws: `client.reachability()` already
 * classifies its own failures, and a timeout degrades to 'errored'.
 */
export async function runReachabilityProbe(deps: ActivationDeps): Promise<DaemonUiState> {
  const timeoutMs = deps.probeTimeoutMs ?? DEFAULT_PROBE_TIMEOUT_MS;
  let timer: ReturnType<typeof setTimeout> | undefined;

  const deadline = new Promise<DaemonReachability>((resolve) => {
    timer = setTimeout(() => resolve('errored'), timeoutMs);
    // Do not keep the process alive for the probe (Node hosts / tests).
    if (typeof timer === 'object' && timer !== null && 'unref' in timer) {
      (timer as { unref(): unknown }).unref();
    }
  });

  let reachability: DaemonReachability;
  try {
    reachability = await Promise.race([deps.client.reachability(), deadline]);
  } catch {
    // Defensive: reachability() is documented never-throws, but never let the
    // probe surface an error into activation.
    reachability = 'errored';
  } finally {
    if (timer !== undefined) clearTimeout(timer);
  }

  const state = toUiState(reachability);
  if (!deps.signal?.aborted && deps.status.current().state !== state) deps.status.set({ state });
  return state;
}

/**
 * Activate the extension core: leave the status surface in its initial 'unknown'
 * state and fire the reachability probe WITHOUT awaiting it, so activation never
 * blocks the editor. Any synchronous or asynchronous failure is swallowed —
 * activation must never throw (ac1).
 */
export function activateExtension(deps: ActivationDeps): void {
  let settledCalled = false;
  const settle = (): void => {
    if (settledCalled || deps.signal?.aborted) return;
    settledCalled = true;
    try {
      deps.onSettled?.();
    } catch {
      /* a throwing onSettled must never surface into activation */
    }
  };
  try {
    // Fire-and-forget: activation returns immediately; the probe updates status
    // off the critical path. Errors are contained inside the probe.
    void (deps.probe?.() ?? runReachabilityProbe(deps))
      .catch(() => {
        if (!deps.signal?.aborted) deps.status.set({ state: 'errored' });
      })
      .finally(settle);
  } catch {
    deps.status.set({ state: 'errored' });
    settle();
  }
}

/** Status, ordinary RPC, timed RPC and persistent streams share the same socket factory. */
export function createDaemonConnection(address: string) {
  const connect = () => createConnection(address);
  return {
    client: createIpcClient(connect, DEFAULT_PROBE_TIMEOUT_MS),
    read: <T>(method: string, params?: unknown, timeoutMs?: number) => rpc<T>(method, params, connect, { timeoutMs }),
    openLane: () => openIpcLane({ connect }),
  };
}

interface InstallerActivationDeps extends Pick<ActivationDeps, 'client' | 'status' | 'probeTimeoutMs' | 'onSettled'> {
  control?: Pick<InstallerControl, 'location' | 'inspect' | 'execute'> | undefined;
  onReady(signal: AbortSignal, managed: boolean): Promise<void> | void;
  operationId?: () => string | undefined;
  onObservation?: (value: InstallationInspection | undefined, autostarting: boolean) => string | undefined;
  pollMs?: number;
}

/** Classifies one selected installation per window and reconciles verified readiness on demand. */
export function createInstallerActivation(deps: InstallerActivationDeps) {
  const lifecycle = new AbortController();
  const budget = deps.probeTimeoutMs ?? DEFAULT_PROBE_TIMEOUT_MS;
  let pendingProbe: AbortController | undefined;
  let poll: ReturnType<typeof setTimeout> | undefined;
  let ready: { key: string; abort: AbortController } | undefined;
  const completed = new Set<string>();
  let mcpTarget: McpLaunchTarget | undefined;
  let legacy = deps.control === undefined;
  let started = false;
  let autostarting = false;

  function clearReady() {
    mcpTarget = undefined;
    ready?.abort.abort();
    ready = undefined;
  }

  function reconcile(key: string, managed: boolean) {
    if (ready?.key === key) return;
    ready?.abort.abort();
    const abort = new AbortController();
    ready = { key, abort };
    if (completed.has(key)) return;
    void Promise.resolve().then(async () => {
      if (abort.signal.aborted) return;
      await deps.onReady(abort.signal, managed);
      if (!abort.signal.aborted) completed.add(key);
    }).catch(() => { if (ready?.abort === abort) ready = undefined; });
  }

  async function refresh(autostart = false): Promise<void> {
    if (lifecycle.signal.aborted) return;
    pendingProbe?.abort();
    const probe = new AbortController();
    pendingProbe = probe;
    const { control } = deps;
    const current = () => pendingProbe === probe && !probe.signal.aborted;
    const until = performance.now() + budget;
    try {
      let observation: InstallationInspection | undefined;
      if (control) {
        const deadline = setTimeout(() => probe.abort(), budget);
        const expired = new Promise<undefined>(resolve => probe.signal.addEventListener('abort', () => resolve(undefined), { once: true }));
        try {
          const operationId = deps.operationId?.();
          observation = await Promise.race([control.inspect({ signal: probe.signal, timeoutMs: budget,
            ...(operationId ? { operationId } : {}) }), expired]);
        } catch { /* A package without discovery can still use ordinary IPC. */ }
        finally { clearTimeout(deadline); }
      }
      if (!current()) {
        if (pendingProbe === probe && !lifecycle.signal.aborted) {
          clearReady();
          legacy = false;
          deps.onObservation?.(undefined, autostarting);
          deps.status.set({ state: 'errored', detail: 'Installer discovery timed out' });
        }
        return;
      }

      legacy = !control || observation?.status === 'unmanaged' || observation?.status === 'unsupported';
      if (!observation || legacy) {
        deps.onObservation?.(undefined, autostarting);
        const state = await runReachabilityProbe({ ...deps, probeTimeoutMs: Math.max(1, until - performance.now()), signal: probe.signal });
        if (!current()) return;
        mcpTarget = undefined;
        if (state === 'running') reconcile('ordinary', false);
        else clearReady();
        return;
      }

      const { selected, daemon, status } = observation;
      const startSelected = !!control && autostart && status === 'stopped' && !!selected;
      const observationDetail = deps.onObservation?.(observation, startSelected || autostarting);
      if (control && status === 'ready' && selected && daemon) {
        const { home, installationId } = control.location;
        const key = JSON.stringify([installationId, daemon.releaseId, daemon.instanceId, daemon.endpoint.address]);
        mcpTarget = selected.mcpEntry ? { command: '/usr/bin/env',
          args: ['-u', 'NODE_OPTIONS', '-u', 'NODE_PATH', '-u', 'NODE_COMPILE_CACHE',
            `INSRC_HOME=${home}`, `INSRC_INSTALLATION_ID=${installationId}`, selected.node, selected.mcpEntry] } : undefined;
        if (ready?.key !== key || observationDetail !== undefined || deps.status.current().state !== 'running') {
          deps.status.set(observationDetail === undefined ? { state: 'running' } : { state: 'running', detail: observationDetail });
        }
        if (ready?.key !== key) reconcile(key, true);
        return;
      }

      clearReady();
      if (control && startSelected && selected) {
        autostarting = true;
        deps.status.set({ state: 'unknown', detail: 'Starting the selected daemon' });
        void control.execute({ action: 'start', operationId: randomUUID() }, { selected, signal: lifecycle.signal })
          .catch(() => { /* State comes from a subsequent owner observation. */ })
          .then(async () => {
            autostarting = false;
            if (lifecycle.signal.aborted) return;
            await refresh();
          }).catch(() => { /* State comes from a subsequent owner observation. */ });
      } else {
        const detail = observationDetail ?? observation.code ?? (status === 'missing' ? 'Daemon installation is missing' : `Installation is ${status}`);
        deps.status.set({ state: status === 'stopped' || status === 'missing' ? 'stopped' : status === 'busy' ? 'unknown' : 'errored', detail });
      }
    } finally {
      if (pendingProbe === probe) pendingProbe = undefined;
    }
  }

  function observeLater() {
    if (!deps.control || lifecycle.signal.aborted) return;
    poll = setTimeout(() => {
      poll = undefined;
      if (pendingProbe) { observeLater(); return; }
      void refresh().catch(() => { /* The next bounded observation can retry. */ }).finally(observeLater);
    }, deps.pollMs ?? 15_000);
    poll.unref();
  }

  return {
    start() {
      if (started || lifecycle.signal.aborted) return;
      started = true;
      activateExtension({ ...deps, signal: lifecycle.signal, probe: async () => {
        await new Promise<void>(resolve => setImmediate(resolve));
        try { await refresh(true); } finally { observeLater(); }
      } });
    },
    refresh: () => refresh(),
    mcpTarget: () => mcpTarget,
    allowsLegacyMcp: () => legacy,
    dispose() {
      lifecycle.abort();
      if (poll !== undefined) clearTimeout(poll);
      pendingProbe?.abort();
      clearReady();
    },
  };
}
