/**
 * Story E20260921ad0d45c9:S004 / t2 — registerWorkspaceCommands +
 * offerWorkspaceRegistration: consent-gated, one-time, never silent + k5 scan.
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

import { registerWorkspaceCommands, offerWorkspaceRegistration, offerConversion, runConvertCommand } from '../commands.js';
import { createInMemoryPromptStore } from '../types.js';
import { createWorkspaceRegistrar } from '../registrar.js';
import type { IpcClient } from '../../../../src/shared/ipc-client.js';
import type { ConversionPreview, ConvertOutcome, NotifyFn, ProgressFn, RegistrationState, RepoAddConversion, WorkspaceRegistrar } from '../types.js';
import type { CommandRegistry, CommandDescriptor } from '../../surfaces/command-registry.js';
import type { ConsentGate, ConsentOutcome, ConsentRequest } from '../../surfaces/consent-gate.js';
import type { StatusSurface, StatusSnapshot } from '../../surfaces/status-surface.js';

const HERE = dirname(fileURLToPath(import.meta.url));
const WS_SRC = join(HERE, '..');
const ROOT = '/home/u/projects/app';

function fakeConsent(outcome: ConsentOutcome): { gate: ConsentGate; asked: ConsentRequest[] } {
  const asked: ConsentRequest[] = [];
  return { gate: { async ask(r) { asked.push(r); return outcome; } }, asked };
}
function fakeStatus(): { surface: StatusSurface; sets: StatusSnapshot[] } {
  const sets: StatusSnapshot[] = [];
  let snap: StatusSnapshot = { state: 'unknown' };
  return { surface: { set: (n) => { snap = n; sets.push(n); }, current: () => snap }, sets };
}
function fakeRegistrar(opts: { registered?: boolean; registerThrows?: boolean }): WorkspaceRegistrar & { registerCalls: string[] } {
  const registerCalls: string[] = [];
  return {
    registerCalls,
    async state(root): Promise<RegistrationState> { return { root, registered: opts.registered ?? false }; },
    async convert() { return { ok: true as const }; },
    async preview(): Promise<ConversionPreview> { return { state: 'current' }; },
    async register(root): Promise<RegistrationState> {
      registerCalls.push(root);
      if (opts.registerThrows) throw new Error('rejected repo.add: invalid path');
      return { root, registered: true };
    },
  };
}

test('registerWorkspaceCommands registers the insrc.workspace.register command into the registry', () => {
  const ids: string[] = [];
  const commands: CommandRegistry = { register: (d: CommandDescriptor) => { ids.push(d.id); } };
  registerWorkspaceCommands({
    commands, consent: fakeConsent('dismissed').gate, status: fakeStatus().surface,
    registrar: fakeRegistrar({}), folders: () => [ROOT],
  });
  assert.deepEqual(ids, ['insrc.workspace.register', 'insrc.workspace.convert']);
});

test('offerWorkspaceRegistration shows NO prompt when no root is open, when already registered, or when previously dismissed (lc1)', async () => {
  // no folder open
  const c1 = fakeConsent('accepted');
  await offerWorkspaceRegistration({ consent: c1.gate, status: fakeStatus().surface, registrar: fakeRegistrar({}), folders: () => [], prompts: createInMemoryPromptStore() });
  assert.equal(c1.asked.length, 0, 'no folder → no prompt');

  // already registered
  const c2 = fakeConsent('accepted');
  await offerWorkspaceRegistration({ consent: c2.gate, status: fakeStatus().surface, registrar: fakeRegistrar({ registered: true }), folders: () => [ROOT], prompts: createInMemoryPromptStore() });
  assert.equal(c2.asked.length, 0, 'already registered → no prompt');

  // previously dismissed
  const c3 = fakeConsent('accepted');
  const prompts = createInMemoryPromptStore();
  prompts.markDismissed(ROOT);
  await offerWorkspaceRegistration({ consent: c3.gate, status: fakeStatus().surface, registrar: fakeRegistrar({}), folders: () => [ROOT], prompts });
  assert.equal(c3.asked.length, 0, 'previously dismissed → no prompt (lc1)');
});

test('on accepted offerWorkspaceRegistration calls registrar.register(root) exactly once and pushes the outcome to StatusSurface.set', async () => {
  const consent = fakeConsent('accepted');
  const status = fakeStatus();
  const registrar = fakeRegistrar({});
  await offerWorkspaceRegistration({ consent: consent.gate, status: status.surface, registrar, folders: () => [ROOT], prompts: createInMemoryPromptStore() });
  assert.deepEqual(registrar.registerCalls, [ROOT], 'register called exactly once');
  assert.match(status.sets.at(-1)!.detail ?? '', /workspace registered/);
});

test('on declined/dismissed it calls markDismissed(root), NEVER registers, and writes nothing to the registry (k4)', async () => {
  for (const outcome of ['declined', 'dismissed'] as const) {
    const registrar = fakeRegistrar({});
    const prompts = createInMemoryPromptStore();
    await offerWorkspaceRegistration({ consent: fakeConsent(outcome).gate, status: fakeStatus().surface, registrar, folders: () => [ROOT], prompts });
    assert.deepEqual(registrar.registerCalls, [], `nothing registered on ${outcome} (k4)`);
    assert.equal(prompts.wasDismissed(ROOT), true, `dismissal persisted on ${outcome} (lc1)`);
  }
});

test('on an accepted-but-register-fails path it does NOT markDismissed (retryable) and reflects an errored status', async () => {
  const status = fakeStatus();
  const prompts = createInMemoryPromptStore();
  await offerWorkspaceRegistration({ consent: fakeConsent('accepted').gate, status: status.surface, registrar: fakeRegistrar({ registerThrows: true }), folders: () => [ROOT], prompts });
  assert.equal(prompts.wasDismissed(ROOT), false, 'accepted-then-failed is NOT dismissed (retryable)');
  const last = status.sets.at(-1)!;
  assert.equal(last.state, 'errored');
  assert.match(last.detail ?? '', /registration failed/);
});

test('the durable command offers even when previously dismissed (k6 — a dismissed prompt stays actionable)', async () => {
  const consent = fakeConsent('accepted');
  const registrar = fakeRegistrar({});
  const commands: { run?: () => Promise<void> } = {};
  registerWorkspaceCommands({
    commands: { register: (d, run) => { if (d.id === 'insrc.workspace.register') commands.run = run; } },
    consent: consent.gate, status: fakeStatus().surface, registrar, folders: () => [ROOT],
  });
  await commands.run!();
  assert.equal(consent.asked.length, 1, 'the command asks regardless of any dismissed flag');
  assert.deepEqual(registrar.registerCalls, [ROOT]);
});

function conversionHarness(convertResult: ConvertOutcome, press: string | undefined): {
  notify: NotifyFn; shown: Array<{ kind: string; message: string; actions: string[] }>; registrar: WorkspaceRegistrar; converts: string[];
} {
  const shown: Array<{ kind: string; message: string; actions: string[] }> = [];
  const converts: string[] = [];
  const notify: NotifyFn = async (kind, message, ...actions) => { shown.push({ kind, message, actions }); return actions.length > 0 ? press : undefined; };
  const registrar: WorkspaceRegistrar = {
    async state(root) { return { root, registered: false }; },
    async register(root) { return { root, registered: true }; },
    async convert(root) { converts.push(root); return convertResult; },
    async preview(): Promise<ConversionPreview> { return { state: 'current' }; },
  };
  return { notify, shown, registrar, converts };
}
const registeredWith = (conversion?: RepoAddConversion): RegistrationState =>
  conversion === undefined ? { root: ROOT, registered: true } : { root: ROOT, registered: true, conversion };

test('offer shown, Convert calls preview then apply, dismiss calls nothing, failures shown', async () => {
  const offered: RepoAddConversion = { schema: 'older', conversion: 'offered', changes: 3 };

  // offer shown with a Convert action; pressing it runs repo.convert preview, then apply, over the real registrar
  const rpcs: Array<{ method: string; params: unknown }> = [];
  const client = {
    async rpc(method: string, params?: unknown) {
      rpcs.push({ method, params });
      return (params as { mode?: string } | undefined)?.mode === 'preview' ? { mode: 'preview', plan: { problems: [] } } : { mode: 'apply', plan: {} };
    },
  } as unknown as IpcClient;
  const pressed = conversionHarness({ ok: true }, 'Convert');
  await offerConversion({ notify: pressed.notify, status: fakeStatus().surface, registrar: createWorkspaceRegistrar({ client }) }, registeredWith(offered));
  assert.deepEqual(pressed.shown[0]?.actions, ['Convert']);
  assert.match(pressed.shown[0]!.message, /older format/);
  assert.deepEqual(rpcs, [{ method: 'repo.convert', params: { repo: ROOT, mode: 'preview' } }, { method: 'repo.convert', params: { repo: ROOT, mode: 'apply' } }]);
  assert.match(pressed.shown[1]!.message, /converted/);

  // dismissing over the real registrar issues no repo.convert at all
  rpcs.length = 0;
  const dismissedReal = conversionHarness({ ok: true }, undefined);
  await offerConversion({ notify: dismissedReal.notify, status: fakeStatus().surface, registrar: createWorkspaceRegistrar({ client }) }, registeredWith(offered));
  assert.deepEqual(rpcs, []);

  // dismissing the offer converts nothing
  const dismissed = conversionHarness({ ok: true }, undefined);
  await offerConversion({ notify: dismissed.notify, status: fakeStatus().surface, registrar: dismissed.registrar }, registeredWith(offered));
  assert.equal(dismissed.shown.length, 1);
  assert.deepEqual(dismissed.converts, []);

  // a failed apply shows each failure
  const failing = conversionHarness({ ok: false, error: 'conversion incomplete', failures: [{ path: '.insrc/artifacts/A.json', reason: 'unreadable' }, { path: '.insrc/artifacts/B.json', reason: 'bad status' }] }, 'Convert');
  await offerConversion({ notify: failing.notify, status: fakeStatus().surface, registrar: failing.registrar }, registeredWith(offered));
  const failure = failing.shown[1]!;
  assert.equal(failure.kind, 'error');
  assert.match(failure.message, /A\.json: unreadable/);
  assert.match(failure.message, /B\.json: bad status/);

  // repo.add reporting 'failed' shows its failures and offers no Convert
  const preFailed = conversionHarness({ ok: true }, 'Convert');
  await offerConversion({ notify: preFailed.notify, status: fakeStatus().surface, registrar: preFailed.registrar },
    registeredWith({ schema: 'older', conversion: 'failed', failures: [{ path: '.insrc/artifacts/C.json', reason: 'unknown status' }] }));
  assert.equal(preFailed.shown.length, 1);
  assert.deepEqual(preFailed.shown[0]!.actions, []);
  assert.match(preFailed.shown[0]!.message, /C\.json: unknown status/);
  assert.deepEqual(preFailed.converts, []);

  // 'current', 'none' and a missing field show nothing extra
  for (const r of [registeredWith({ schema: 'current', conversion: 'not-needed' }), registeredWith({ schema: 'none', conversion: 'not-needed' }), registeredWith()]) {
    const quiet = conversionHarness({ ok: true }, 'Convert');
    await offerConversion({ notify: quiet.notify, status: fakeStatus().surface, registrar: quiet.registrar }, r);
    assert.deepEqual(quiet.shown, []);
    assert.deepEqual(quiet.converts, []);
  }

  // through the register flow: an accepted registration that reports 'offered' shows the offer
  const flow = conversionHarness({ ok: true }, undefined);
  const flowRegistrar: WorkspaceRegistrar = { ...flow.registrar, async register(root) { return { root, registered: true, conversion: offered }; } };
  await offerWorkspaceRegistration({ consent: fakeConsent('accepted').gate, status: fakeStatus().surface, registrar: flowRegistrar, folders: () => [ROOT], prompts: createInMemoryPromptStore(), notify: flow.notify });
  await new Promise(r => setImmediate(r));
  assert.deepEqual(flow.shown.map(s => s.actions), [['Convert']]);
  assert.deepEqual(flow.converts, []);
});


test('source-scan: vscode-plugin/src/workspace/ imports only node builtins + the shared ipc-client + the s1 surfaces (k5)', () => {
  const allowedNode = new Set(['node:path']);
  for (const f of readdirSync(WS_SRC)) {
    if (!f.endsWith('.ts')) continue;
    const src = readFileSync(join(WS_SRC, f), 'utf8');
    assert.doesNotMatch(src, /https?:\/\//, `${f} opens no cloud/HTTP path`);
    assert.doesNotMatch(src, /\bfetch\(|undici|axios\b/, `${f} makes no HTTP call`);
    for (const line of src.split('\n')) {
      const m = line.match(/from '([^']+)'/);
      if (!m) continue;
      const spec = m[1]!;
      const ok =
        allowedNode.has(spec) ||
        spec.startsWith('./') ||
        spec.startsWith('../surfaces/') ||
        spec === '../../../src/shared/ipc-client.js';
      assert.ok(ok, `${f}: unexpected import ${spec} (k5 thin boundary — no daemon internals/indexer/storage/vscode)`);
    }
  }
});

test('convert command previews, asks, applies on yes, nothing on decline, current repository, preview problems', async () => {
  // the command over the real registrar and a scripted daemon
  function daemon(preview: unknown, applied: unknown = { mode: 'apply', plan: {} }, registered = true) {
    const rpcs: Array<{ method: string; params: unknown }> = [];
    const client = {
      async rpc(method: string, params?: unknown) {
        rpcs.push({ method, params });
        if (method === 'repo.list') return registered ? [{ path: ROOT }] : [];
        return (params as { mode?: string } | undefined)?.mode === 'preview' ? preview : applied;
      },
    } as unknown as IpcClient;
    return { rpcs, registrar: createWorkspaceRegistrar({ client }), converts: () => rpcs.filter(r => r.method === 'repo.convert').map(r => (r.params as { mode: string }).mode) };
  }
  const progressTitles: string[] = [];
  const progress: ProgressFn = async (title, task) => { progressTitles.push(title); return task(); };
  const older = { mode: 'preview', plan: { problems: [], changes: [{}, {}, {}] } };

  // older format: preview, ask with the change count, and on Convert apply under progress
  const yes = conversionHarness({ ok: true }, 'Convert');
  const d1 = daemon(older);
  await runConvertCommand({ notify: yes.notify, status: fakeStatus().surface, registrar: d1.registrar, progress }, ROOT);
  assert.deepEqual(d1.converts(), ['preview', 'preview', 'apply'], 'preview to ask, then convert (preview again, then apply)');
  assert.deepEqual(yes.shown[0]!.actions, ['Convert']);
  assert.match(yes.shown[0]!.message, /older format.*3 changes/);
  assert.equal(progressTitles.length, 1, 'the apply ran under a progress indicator');
  assert.match(yes.shown[1]!.message, /converted/);

  // declining applies nothing and shows no progress
  progressTitles.length = 0;
  const no = conversionHarness({ ok: true }, undefined);
  const d2 = daemon(older);
  await runConvertCommand({ notify: no.notify, status: fakeStatus().surface, registrar: d2.registrar, progress }, ROOT);
  assert.deepEqual(d2.converts(), ['preview']);
  assert.equal(no.shown.length, 1);
  assert.deepEqual(progressTitles, []);

  // a current repository: nothing to convert, no question, no apply
  const cur = conversionHarness({ ok: true }, 'Convert');
  const d3 = daemon({ mode: 'preview', plan: { problems: [], changes: [] } });
  await runConvertCommand({ notify: cur.notify, status: fakeStatus().surface, registrar: d3.registrar, progress }, ROOT);
  assert.deepEqual(d3.converts(), ['preview']);
  assert.deepEqual(cur.shown.map(s => s.actions), [[]]);
  assert.match(cur.shown[0]!.message, /nothing to convert/);

  // a version-1 marker with no record: no planned change, but the daemon says an upgrade is needed, so Convert is offered
  const marker = conversionHarness({ ok: true }, 'Convert');
  const d7 = daemon({ mode: 'preview', plan: { problems: [], changes: [] }, needed: true });
  await runConvertCommand({ notify: marker.notify, status: fakeStatus().surface, registrar: d7.registrar, progress }, ROOT);
  assert.deepEqual(marker.shown[0]!.actions, ['Convert']);
  assert.match(marker.shown[0]!.message, /only the format marker changes/);
  assert.deepEqual(d7.converts(), ['preview', 'preview', 'apply']);

  // preview problems: listed with repository-relative paths, nothing applied
  const bad = conversionHarness({ ok: true }, 'Convert');
  const d4 = daemon({ mode: 'preview', plan: { problems: [{ file: `${ROOT}/.insrc/artifacts/C.json`, reason: 'not valid JSON' }], changes: [{}] } });
  await runConvertCommand({ notify: bad.notify, status: fakeStatus().surface, registrar: d4.registrar, progress }, ROOT);
  assert.deepEqual(d4.converts(), ['preview']);
  assert.deepEqual(bad.shown.map(s => s.actions), [[]]);
  assert.match(bad.shown[0]!.message, /: \.insrc\/artifacts\/C\.json: not valid JSON/);
  assert.doesNotMatch(bad.shown[0]!.message, new RegExp(ROOT));

  // a refused preview (uncommitted changes) passes the daemon's wording through, nothing applied
  const dirty = conversionHarness({ ok: true }, 'Convert');
  const d5 = daemon({ error: 'the repository has uncommitted changes: commit or stash them first, then convert' });
  await runConvertCommand({ notify: dirty.notify, status: fakeStatus().surface, registrar: d5.registrar, progress }, ROOT);
  assert.deepEqual(d5.converts(), ['preview']);
  assert.match(dirty.shown[0]!.message, /commit or stash/);

  // an unregistered workspace is pointed at Register, and nothing is previewed
  const unreg = conversionHarness({ ok: true }, 'Convert');
  const d6 = daemon(older, undefined, false);
  await runConvertCommand({ notify: unreg.notify, status: fakeStatus().surface, registrar: d6.registrar, progress }, ROOT);
  assert.deepEqual(d6.converts(), []);
  assert.match(unreg.shown[0]!.message, /Register workspace/);

  // the registration-time Convert also shows progress
  progressTitles.length = 0;
  const offered = conversionHarness({ ok: true }, 'Convert');
  await offerConversion({ notify: offered.notify, status: fakeStatus().surface, registrar: offered.registrar, progress }, registeredWith({ schema: 'older', conversion: 'offered', changes: 1 }));
  assert.equal(progressTitles.length, 1);

  // the command is registered under its palette title
  const registered: CommandDescriptor[] = [];
  registerWorkspaceCommands({ commands: { register: (d) => { registered.push(d); } }, consent: fakeConsent('accepted').gate, status: fakeStatus().surface, registrar: d1.registrar, folders: () => [ROOT], notify: yes.notify, progress });
  assert.ok(registered.some(d => d.id === 'insrc.workspace.convert' && d.title === 'insrc: Convert workflow records'));
});
