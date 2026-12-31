/**
 * Story E20260921ad0d45c9:S004 / t1 — createWorkspaceRegistrar (sc7).
 *
 * The sc7 implementation over the shared ipc-client: state() derives enrolment
 * from the daemon's repo.list registry (never assumes, k3) and register() enrols
 * ONLY through repo.add (ac2/k3). Pure over the injected IpcClient — no VS Code
 * dependency — mirroring the S002 createDaemonLifecycleController factory.
 */
import { isAbsolute, relative, resolve } from 'node:path';

import type { IpcClient } from '../../../src/shared/ipc-client.js';
import type { ConversionFailure, ConversionPreview, ConvertOutcome, RegistrationState, RepoAddConversion, WorkspaceRegistrar } from './types.js';

/** A structural subset of the daemon's RegisteredRepo row — only `path` is load-bearing here. */
interface RepoRow {
  path: string;
}

function isRepoRow(value: unknown): value is RepoRow {
  return typeof value === 'object' && value !== null && typeof (value as { path?: unknown }).path === 'string';
}

/** repo.add's `conversion` when it is well formed; anything else is treated as absent. */
function conversionOf(result: unknown): RepoAddConversion | undefined {
  const c = typeof result === 'object' && result !== null ? (result as { conversion?: unknown }).conversion : undefined;
  if (typeof c !== 'object' || c === null) return undefined;
  const { schema, conversion } = c as { schema?: unknown; conversion?: unknown };
  if (schema !== 'current' && schema !== 'older' && schema !== 'none') return undefined;
  if (conversion !== 'not-needed' && conversion !== 'offered' && conversion !== 'failed') return undefined;
  return c as RepoAddConversion;
}

/** A path relative to the repository: an absolute path inside it is made relative; anything else is kept. */
function repoRelative(repo: string, path: string): string {
  return isAbsolute(path) ? relative(repo, path) || '.' : path;
}

function failuresOf(value: unknown): ConversionFailure[] {
  if (!Array.isArray(value)) return [];
  return value.filter((f): f is ConversionFailure =>
    typeof f === 'object' && f !== null && typeof (f as { path?: unknown }).path === 'string' && typeof (f as { reason?: unknown }).reason === 'string');
}

export interface RegistrarDeps {
  /** The sc1 shared ipc-client the registrar issues repo.list / repo.add over. */
  client: IpcClient;
}

/**
 * Build the sc7 registrar over the injected shared client. `state` catches every
 * failure and returns registered:false (activation degrades, never hangs);
 * `register` surfaces a repo.add failure to the caller.
 */
export function createWorkspaceRegistrar(deps: RegistrarDeps): WorkspaceRegistrar {
  const { client } = deps;

  const registrar: WorkspaceRegistrar = {
    async state(root: string): Promise<RegistrationState> {
      try {
        const target = resolve(root);
        const rows = await client.rpc<unknown>('repo.list');
        if (!Array.isArray(rows)) return { root, registered: false };
        const registered = rows.some((row) => isRepoRow(row) && resolve(row.path) === target);
        return { root, registered };
      } catch {
        // Daemon down / socket error / malformed payload ⇒ treat as not-registered.
        return { root, registered: false };
      }
    },

    async register(root: string): Promise<RegistrationState> {
      // repo.add ONLY (k3). No `steering` key: the daemon must not also inject
      // steering / register host MCP clients — host wiring is the reversible s3
      // flow (no double-wiring, k2 boundary). Send the normalized root (the same
      // shape state() compares against). The daemon returns { ok:true } and
      // throws on a bad path, so a rejection propagates to the caller.
      const result = await client.rpc<unknown>('repo.add', { path: resolve(root) });
      const conversion = conversionOf(result);
      return conversion === undefined ? { root, registered: true } : { root, registered: true, conversion };
    },

    async preview(root: string): Promise<ConversionPreview> {
      const repo = resolve(root);
      try {
        const preview = await client.rpc<unknown>('repo.convert', { repo, mode: 'preview' });
        const p = (typeof preview === 'object' && preview !== null ? preview : {}) as { error?: unknown; needed?: unknown; plan?: { problems?: unknown; changes?: unknown } };
        if (typeof p.error === 'string') return { state: 'refused', error: p.error };
        const problems = Array.isArray(p.plan?.problems) ? p.plan.problems as Array<{ file?: unknown; reason?: unknown }> : [];
        if (problems.length > 0) {
          return { state: 'problems', failures: problems.map(x => ({ path: repoRelative(repo, String(x.file)), reason: String(x.reason) })) };
        }
        const changes = Array.isArray(p.plan?.changes) ? p.plan.changes.length : 0;
        // zero planned changes is current only when the daemon does not say an upgrade is still needed (a version-1 marker alone)
        return changes === 0 && p.needed !== true ? { state: 'current' } : { state: 'ready', changes };
      } catch (err) {
        return { state: 'refused', error: err instanceof Error ? err.message : String(err) };
      }
    },

    async convert(root: string): Promise<ConvertOutcome> {
      const repo = resolve(root);
      try {
        // Preview first: an apply runs only when the preview lists no problem.
        const preview = await registrar.preview(root);
        if (preview.state === 'refused') return { ok: false, error: preview.error, failures: [] };
        if (preview.state === 'problems') return { ok: false, error: 'the preview lists records that cannot be converted', failures: preview.failures };
        const applied = await client.rpc<unknown>('repo.convert', { repo, mode: 'apply' });
        const a = (typeof applied === 'object' && applied !== null ? applied : {}) as { error?: unknown; failures?: unknown };
        if (typeof a.error === 'string') return { ok: false, error: a.error, failures: failuresOf(a.failures).map(f => ({ ...f, path: repoRelative(repo, f.path) })) };
        return { ok: true };
      } catch (err) {
        return { ok: false, error: err instanceof Error ? err.message : String(err), failures: [] };
      }
    },
  };
  return registrar;
}
