/** Initialize a new native context under a broker-issued launch permit. This
 * operation grants no tools/decisions and never resumes an uncertain handle. */
import type { ProviderRegistry, TurnProcess } from './cli-adapter.js';
import type { QaRestartPermit, QaFreshBinding } from './qa-restart-binding.js';
import { readQaRestartPermit, registerQaRestartChild, completeQaRestartBinding } from './qa-restart-binding.js';
import type { TurnEvent } from './stream-events.js';
import { qaNativeChildStatus, stopQaNativeChild } from './qa-native-child.js';
import type { QaRuntimeInvocation } from './qa-runtime-preparation.js';
export interface QaRestartRuntimeGate {
  ready(permit: QaRestartPermit): Promise<boolean>;
  ensure?(permit: QaRestartPermit): Promise<boolean>;
  beforeSpawn(permit: QaRestartPermit, turnId: string): boolean;
  invocation?(permit: QaRestartPermit, turnId: string): QaRuntimeInvocation | undefined;
}

export async function initializeQaRestart(providers: ProviderRegistry, permit: QaRestartPermit, runtime?: QaRestartRuntimeGate): Promise<QaFreshBinding> {
  const grant = readQaRestartPermit(permit); if (!grant) throw Error('Fresh initialization requires a native permit');
  if (runtime && !await runtime.ready(permit) || !grant.current()) throw Error('Fresh initialization runtime is unavailable; recovery is retained');
  const adapter = providers.get(grant.intent.provider);
  let process: TurnProcess | undefined, terminal: Extract<TurnEvent, { kind: 'done' }> | undefined;
  try {
    for await (const event of adapter.run({ provider: grant.intent.provider, cwd: grant.intent.cwd,
      permissionMode: grant.intent.permissionMode, ...grant.intent.runConfig,
      prompt: 'Initialize a fresh empty conversation context. Do not inspect files, execute tools, change anything, or ask questions. Reply READY.',
      qa: { version: 1, originTurnId: grant.turnId, stdin: true },
    }, { sessionId: grant.sessionId,
      ...(runtime ? { prepareSpawn: async () => grant.current() && await (runtime.ensure?.(permit) ?? runtime.ready(permit)) } : {}),
      ...(runtime?.invocation ? { runtimeInvocation: (turnId: string) => runtime.invocation!(permit, turnId) } : {}),
      shouldSpawn: turnId => grant.current() && turnId === grant.turnId &&
      (runtime?.beforeSpawn(permit, turnId) ?? true) && permit.shouldSpawn(), onSpawn(child) {
      if (process || !child.qaChild) throw Error('Fresh initialization has no independent native child');
      process = child; registerQaRestartChild(permit, child.qaChild);
    } })) {
      if (event.kind === 'done') terminal = event;
      if (['approval-request', 'selection-request', 'tool-call', 'file-edit', 'qa-request-candidate', 'qa-diagnostic', 'error'].includes(event.kind)) throw Error('Fresh initialization needs attention; no permission was granted');
    }
    if (!process?.qaChild || !terminal) throw Error('Fresh initialization is unconfirmed');
    await process.exit;
    // The leader's close event can precede teardown/reaping of its descendants.
    // Keep ownership while observing the actual group; exit alone is no proof.
    const closureDeadline = Date.now() + 15_000;
    while (grant.current() && qaNativeChildStatus(process.qaChild) !== 'departed' && Date.now() < closureDeadline) {
      await new Promise(resolve => setTimeout(resolve, 20));
    }
    if (!grant.current() || qaNativeChildStatus(process.qaChild) !== 'departed') throw Error('Fresh initialization native closure is unconfirmed');
    return completeQaRestartBinding(permit, process.qaChild, terminal);
  } catch (error) {
    // Retain/stop the actual capability; an observer or numeric PID supplies no
    // cancellation authority. The broker keeps unresolved occupancy on failure.
    if (process?.qaChild) await stopQaNativeChild(process.qaChild, () => true);
    throw error;
  }
}
