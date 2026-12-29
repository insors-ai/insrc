/**
 * Story E20260921ad0d45c9:S004 / t2 — the workspace-register command wiring (sc7).
 *
 * Registers the durable insrc.workspace.register command (sc3, k6) + the shared
 * one-time offerWorkspaceRegistration flow (activation-time). Enrolment is
 * consent-gated (k4): nothing calls registrar.register until sc4 returns
 * 'accepted'. The one-time gate (lc1) lives in the activation offer via the
 * PromptStore; the durable command always offers (a user who invoked it wants to
 * register). Mirrors S002 registerDaemonCommands + S003 registerHostCommands.
 */
import type { CommandRegistry } from '../surfaces/command-registry.js';
import type { ConsentGate } from '../surfaces/consent-gate.js';
import type { StatusSurface } from '../surfaces/status-surface.js';
import type { ConversionFailure, NotifyFn, PromptStore, RegistrationState, WorkspaceFolders, WorkspaceRegistrar } from './types.js';

export interface WorkspaceCommandDeps {
  commands: CommandRegistry;
  consent: ConsentGate;
  status: StatusSurface;
  registrar: WorkspaceRegistrar;
  folders: WorkspaceFolders;
  /** Shows the conversion offer after registering; without it no offer is shown. */
  notify?: NotifyFn | undefined;
}

export interface WorkspaceOfferDeps {
  consent: ConsentGate;
  status: StatusSurface;
  registrar: WorkspaceRegistrar;
  folders: WorkspaceFolders;
  prompts: PromptStore;
  /** Shows the conversion offer after registering; without it no offer is shown. */
  notify?: NotifyFn | undefined;
}

const CONVERT = 'Convert';

/** The failures as notification text: one `path: reason` per record. */
function failureText(failures: readonly ConversionFailure[]): string {
  return failures.map(f => `${f.path}: ${f.reason}`).join('; ');
}

/**
 * After a successful register, act on repo.add's conversion report (Story e1bfe4a4 s4).
 * 'offered' shows a notification with Convert; only pressing Convert calls repo.convert
 * (preview, then apply). 'failed' shows the failures. 'current', 'none' and an absent
 * report show nothing.
 */
export async function offerConversion(
  deps: { notify?: NotifyFn | undefined; status: StatusSurface; registrar: WorkspaceRegistrar },
  registered: RegistrationState,
): Promise<void> {
  const { notify } = deps;
  const report = registered.conversion;
  if (notify === undefined || report === undefined) return;
  if (report.conversion === 'failed') {
    await notify('warning', `insrc: this repository's workflow records are in an older format and cannot be converted: ${failureText(report.failures ?? [])}`);
    return;
  }
  if (report.conversion !== 'offered') return;
  const changes = report.changes !== undefined ? ` (${report.changes} change${report.changes === 1 ? '' : 's'})` : '';
  const choice = await notify('info', `insrc: this repository's workflow records are in an older format. Convert them to the current format${changes}?`, CONVERT);
  if (choice !== CONVERT) return; // nothing converted without the user's Convert
  const outcome = await deps.registrar.convert(registered.root);
  if (outcome.ok) {
    detail(deps.status, 'workflow records converted');
    await notify('info', 'insrc: workflow records converted to the current format.');
    return;
  }
  const failures = outcome.failures.length > 0 ? `: ${failureText(outcome.failures)}` : '';
  await notify('error', `insrc: converting the workflow records failed (${outcome.error})${failures}`);
}

/** Set a status detail without changing the daemon state the surface already shows. */
function detail(status: StatusSurface, text: string): void {
  status.set({ state: status.current().state, detail: text });
}

/**
 * The core register flow shared by the durable command and the activation offer:
 * if the root is already registered → no prompt; else ask sc4 and register ONLY
 * on 'accepted' (k4). `onDeclined` (the activation offer's markDismissed) runs
 * when the developer declines/dismisses; a register failure is surfaced as an
 * errored status and does NOT trigger onDeclined (retryable).
 */
async function runRegisterFlow(
  deps: Pick<WorkspaceOfferDeps, 'consent' | 'status' | 'registrar' | 'notify'>,
  root: string,
  onDeclined?: () => void,
): Promise<void> {
  const current = await deps.registrar.state(root);
  if (current.registered) {
    detail(deps.status, 'workspace already registered');
    return;
  }

  const outcome = await deps.consent.ask({
    title: 'Register this workspace with insrc?',
    detail:
      'insrc scopes its code-knowledge to this repository by enrolling it with the local daemon (via repo.add). Nothing is enrolled until you accept.',
    acceptLabel: 'Register',
  });
  if (outcome !== 'accepted') {
    onDeclined?.();
    return; // nothing enrolled (k4)
  }

  try {
    const registered = await deps.registrar.register(root);
    detail(deps.status, 'workspace registered');
    // Not awaited: an unanswered notification must not hold up the rest of onboarding.
    void offerConversion(deps, registered).catch((err: unknown) => {
      deps.status.set({ state: deps.status.current().state, detail: `conversion offer failed: ${err instanceof Error ? err.message : String(err)}` });
    });
  } catch (err) {
    // Surfaced, not swallowed; NOT dismissed (the developer opted in — retryable).
    const message = err instanceof Error ? err.message : String(err);
    deps.status.set({ state: 'errored', detail: `workspace registration failed: ${message}` });
  }
}

/**
 * The activation-time one-time offer (lc1): resolve the primary root; no root →
 * no-op; previously dismissed → no prompt; else run the shared flow, persisting a
 * dismissal so it is not re-nagged.
 */
export async function offerWorkspaceRegistration(deps: WorkspaceOfferDeps): Promise<void> {
  const root = deps.folders()[0];
  if (root === undefined) return; // no workspace folder open — nothing to offer
  if (deps.prompts.wasDismissed(root)) return; // one-time: respect a prior dismissal (lc1)
  await runRegisterFlow(deps, root, () => deps.prompts.markDismissed(root));
}

/**
 * Register the durable insrc.workspace.register command (sc3, k6). Running it
 * always offers (no dismissed gate) — a developer who invoked it wants to enrol.
 */
export function registerWorkspaceCommands(deps: WorkspaceCommandDeps): void {
  const { commands, consent, status, registrar, folders, notify } = deps;

  commands.register({ id: 'insrc.workspace.register', title: 'insrc: Register workspace' }, async () => {
    const root = folders()[0];
    if (root === undefined) {
      detail(status, 'no workspace folder open');
      return;
    }
    await runRegisterFlow({ consent, status, registrar, notify }, root);
  });
}
