/**
 * Story E20260921ad0d45c9:S004 / t1 — the sc7 WorkspaceRegistrar contract + its
 * injectable seam interfaces.
 *
 * sc7 is internal-shared: s5 consumes WorkspaceRegistrar for the onboarding
 * register step; s4 owns the impl. The WorkspaceFolders + PromptStore seams are
 * type-only here (the real VS-Code-bound impls are constructed in extension.ts,
 * t3), so this module carries NO 'vscode' import (k5) — the S002/S003 pattern.
 */

/** One record that cannot be converted, as repo.add and repo.convert report it (sc5). */
export interface ConversionFailure {
  path: string;
  reason: string;
}

/** repo.add's report of the repository's record format (Story e1bfe4a4 s4, sc5). */
export interface RepoAddConversion {
  schema: 'current' | 'older' | 'none';
  conversion: 'not-needed' | 'offered' | 'failed';
  failures?: ConversionFailure[] | undefined;
  /** When offered: the number of changes the preview lists. */
  changes?: number | undefined;
}

/** The outcome of converting a registered repository (repo.convert preview, then apply). */
export type ConvertOutcome =
  | { ok: true }
  | { ok: false; error: string; failures: ConversionFailure[] };

/** What repo.convert's preview says about a registered repository (Story e1bfe4a4 s4 / t10). */
export type ConversionPreview =
  | { state: 'current' }
  | { state: 'ready'; changes: number }
  | { state: 'problems'; failures: ConversionFailure[] }
  | { state: 'refused'; error: string };

/** Run a task under a visible progress indicator titled `title`. */
export type ProgressFn = <T>(title: string, task: () => Promise<T>) => Promise<T>;

/** The enrolment state of a workspace root (verbatim from the HLD sketch). */
export interface RegistrationState {
  root: string;
  registered: boolean;
  /** After register: repo.add's conversion report, when the daemon sends one. */
  conversion?: RepoAddConversion | undefined;
}

/** A non-modal notification with optional action buttons; resolves to the action pressed, or undefined. */
export type NotifyFn = (
  kind: 'info' | 'warning' | 'error',
  message: string,
  ...actions: string[]
) => PromiseLike<string | undefined>;

/** sc7: check whether the open root is enrolled and enrol it via repo.add only (k3). */
export interface WorkspaceRegistrar {
  /** Registered iff the normalized root matches a repo.list row's path. Never throws. */
  state(root: string): Promise<RegistrationState>;
  /** Enrol via rpc('repo.add', { path }) (no steering); rejects on a repo.add failure. */
  register(root: string): Promise<RegistrationState>;
  /** Convert an older-format repository: repo.convert preview, then apply only if the preview is clean. Never throws. */
  convert(root: string): Promise<ConvertOutcome>;
  /** repo.convert preview only (writes nothing); paths relative to the repository. Never throws. */
  preview(root: string): Promise<ConversionPreview>;
}

/** The open workspace roots, injected so root resolution is testable off VS Code. */
export type WorkspaceFolders = () => readonly string[];

/** A per-workspace persisted flag store so a dismissed register prompt is not re-nagged (lc1). */
export interface PromptStore {
  /** True iff this key was previously marked dismissed. Never throws (missing ⇒ false). */
  wasDismissed(key: string): boolean;
  /** Persist that this key's prompt was dismissed. */
  markDismissed(key: string): void;
}

/** A volatile in-memory PromptStore for tests (the real one persists via workspaceState). */
export function createInMemoryPromptStore(): PromptStore {
  const dismissed = new Set<string>();
  return {
    wasDismissed: (key) => dismissed.has(key),
    markDismissed: (key) => {
      dismissed.add(key);
    },
  };
}
