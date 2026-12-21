import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, mkdir, writeFile, readFile, rm, copyFile, rename, symlink, chmod, unlink } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { basename, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { qaRuntimeArtifactHash, createQaRuntimePreparer } from '../qa-runtime-preparation.js';
import type { QaRuntimeSpec } from '../qa-runtime-preparation.js';
import type { QaProducerIntent } from '../qa-origin-binding.js';
import { observeProcess } from '../session-lock.js';
import { runNativeQualificationFile } from './qa-native-qualification-harness.js';
import { qaQueueFixture } from './qa-queue-fixture.js';
import { createQueueFactory } from '../chat-queue-setup.js';
import { createFileChatSessionStore } from '../session-file-store.js';
import { createQaAuthoringReadiness } from '../qa-authoring-readiness.js';
import { qaMetadataHash } from '../qa-origin-binding.js';
import { qaWait } from './qa-session-panel-fixture.js';
import { qaOutcomeFixture } from './qa-outcome-fixture.js';
import { captureQaNativeChild } from '../qa-native-child.js';
import { createProviderRegistry, nodeSpawner } from '../cli-adapter.js';
import { createSessionOutput } from '../session-output.js';
import { initializeQaRestart } from '../qa-restart-initializer.js';

const titles = ['Launch-scoped installed artifact preparation detects replaced launcher or package',
  'Owned async full-runtime probe stays outside input current and rendering hot paths'];
async function fixture() {
  const root = await mkdtemp(join(tmpdir(), 'insrc-runtime-')), pkg = join(root, 'package'), actualNode = join(root, 'node'), alias = join(root, 'fixture-cli'), launcher = join(root, 'launcher.mjs'), runs = join(root, 'runs');
  await mkdir(pkg, { mode: 0o700 }); await copyFile(process.execPath, actualNode); await chmod(actualNode, 0o755);
  await writeFile(join(pkg, 'library.js'), 'export const fixture = true;', { mode: 0o600 });
  await writeFile(join(pkg, 'large-data'), Buffer.alloc(8 * 1024 * 1024, 42), { mode: 0o600 });
  // An actual owned Node child, not a provider/authentication qualification.
  // Its native PID is observed after close; no invented process identity.
  const script = `import fs from 'node:fs'; import {randomUUID} from 'node:crypto'; if(process.argv.includes('--version')) {fs.appendFileSync(${JSON.stringify(runs)}, JSON.stringify({pid:process.pid,ppid:process.ppid})+'\\n');setTimeout(()=>process.stdout.write('fixture-cli 1\\n'),120);}else{process.stdin.resume();process.stdin.on('data',()=>{});process.stdin.on('end',()=>process.stdout.write(JSON.stringify({type:'thread.started',thread_id:randomUUID()})+'\\n'+JSON.stringify({type:'turn.completed'})+'\\n'));}`;
  await writeFile(launcher, script, { mode: 0o600 }); await symlink(launcher, alias);
  const intent: QaProducerIntent = { provider: 'codex', cwd: root, permissionMode: 'manual', runConfig: { model: 'fixture', effort: 'high' } };
  const spec: QaRuntimeSpec = { tuple: { provider: intent.provider, binaryPath: launcher, version: 'fixture-cli 1',
    artifactHashes: { launcher: await qaRuntimeArtifactHash(alias, 'file'), executable: await qaRuntimeArtifactHash(actualNode, 'file'), 'interpreted-package': await qaRuntimeArtifactHash(pkg, 'tree') },
    runConfig: intent.runConfig, permissionMode: intent.permissionMode },
    artifacts: { launcher: { path: alias, kind: 'file' }, executable: { path: actualNode, kind: 'file' }, 'interpreted-package': { path: pkg, kind: 'tree' } },
    commandArtifact: 'executable', argsPrefix: [launcher] };
  const preparer = createQaRuntimePreparer();
  const count = async () => { try { return (await readFile(runs, 'utf8')).trim().split('\n').filter(Boolean).length; } catch { return 0; } };
  return { root, pkg, launcher, alias, actualNode, runs, script, intent, spec, preparer, count,
    async close() { preparer.dispose(); await preparer.settled(); await rm(root, { recursive: true, force: true }); } };
}
if (process.env['INSRC_QA_CUTOVER_NAMESPACE'] !== '1') {
  for (const title of titles) test(title, () => {
    const { result, closure } = runNativeQualificationFile(fileURLToPath(import.meta.url), title);
    assert.equal(result.status, 0, result.stdout + result.stderr); assert.equal(closure?.waitpidECHILD, true); assert.equal(closure?.rootExitCode, 0);
  });
} else {
test(titles[0]!, async () => {
  const f = await fixture(); const scope = { sessionId: 'actual-scope', epoch: 'first' };
  try {
    assert.equal(f.preparer.installed(scope, f.intent), undefined);
    assert.equal(await f.preparer.prepare(scope, f.intent, f.spec), true);
    assert.deepEqual(f.preparer.installed(scope, f.intent), f.spec.tuple);
    assert.equal(f.preparer.installed({ ...scope, epoch: 'other' }, f.intent), undefined);
    assert.equal(f.preparer.installed(scope, { ...f.intent, permissionMode: 'auto' }), undefined);
    const first = f.preparer.claimLaunch(scope, f.intent); assert.ok(first); assert.equal(first.command, f.actualNode); assert.deepEqual(first.argsPrefix, [f.launcher]);
    assert.equal(f.preparer.claimLaunch(scope, f.intent), undefined, 'cannot reuse one preparation for another launch');
    assert.equal(await f.preparer.prepare(scope, f.intent, f.spec), true); assert.equal(await f.count(), 2, 'each launch has a fresh version child after full hashing');
    await writeFile(join(f.pkg, 'library.js'), 'changed package bytes');
    await new Promise(r => setTimeout(r, 30)); assert.equal(f.preparer.installed(scope, f.intent), undefined);
    assert.equal(await f.preparer.prepare(scope, f.intent, f.spec), false); assert.equal(await f.count(), 2, 'unknown package not executed for version');
    await writeFile(join(f.pkg, 'library.js'), 'export const fixture = true;');
    assert.equal(await f.preparer.prepare(scope, f.intent, f.spec), true);
    const replacement = join(f.root, 'replacement.mjs'); await writeFile(replacement, f.script); await unlink(f.alias); await symlink(replacement, f.alias);
    assert.equal(f.preparer.installed(scope, f.intent), undefined, 'path identity changes despite matching bytes');
    assert.equal(await f.preparer.prepare(scope, f.intent, f.spec), false);
    await unlink(f.alias); await symlink(f.launcher, f.alias);
    assert.equal(await f.preparer.prepare(scope, f.intent, f.spec), true);
    await copyFile(f.actualNode, join(f.root, 'node-replacement')); await chmod(join(f.root, 'node-replacement'), 0o755); await rename(join(f.root, 'node-replacement'), f.actualNode);
    assert.equal(f.preparer.claimLaunch(scope, f.intent), undefined, 'executable inode replacement invalidates current launch');
    const before = await f.count(); const unknown = { ...f.spec, tuple: { ...f.spec.tuple, artifactHashes: { ...f.spec.tuple.artifactHashes, launcher: 'a'.repeat(64) } } };
    assert.equal(await f.preparer.prepare(scope, f.intent, unknown), false); assert.equal(await f.count(), before);
    assert.equal(await f.preparer.prepare(scope, f.intent, { ...f.spec, argsPrefix: ['-e', 'process.exit(0)'] }), false, 'qualified executable cannot authorize an unrelated injected program');
    assert.equal(await f.count(), before);
    // Two same-scope requests cannot install an older in-flight preparation.
    const p1 = f.preparer.prepare(scope, f.intent, f.spec), p2 = f.preparer.prepare(scope, f.intent, f.spec);
    assert.equal(await p1, false); assert.equal(await p2, true); assert.ok(f.preparer.claimLaunch(scope, f.intent));
    const observations = (await readFile(f.runs, 'utf8')).trim().split('\n').map(s => JSON.parse(s));
    for (const o of observations) { assert.equal(o.ppid, process.pid); assert.equal(observeProcess(o.pid).kind, 'absent', 'owned version child really closed'); }
    await symlink(f.launcher, join(f.pkg, 'external-link')); await assert.rejects(qaRuntimeArtifactHash(f.pkg, 'tree'), /Unsafe runtime artifact/);
  } finally { await f.close(); }
});
test(titles[1]!, async () => {
  const f = await fixture(), q = qaQueueFixture(); const queue = q.upgrade();
  let worker: ReturnType<NonNullable<ReturnType<typeof createQueueFactory>>> | undefined;
  let recovery: Awaited<ReturnType<typeof qaOutcomeFixture>> | undefined;
  try {
    const native = observeProcess(process.pid); assert.equal(native.kind, 'present'); if (native.kind !== 'present') throw Error('Native owner unavailable');
    const claim = { windowKey: 'runtime-window', pid: process.pid, pidStartedAt: native.startedAt }; queue.presence(claim);
    const repoKey = basename(q.path, '.sqlite'); let created = 0;
    const sessions = createFileChatSessionStore({ root: q.localRoot, lockRoot: join(q.home, 'locks'), repoKey,
      genId: () => created++ === 0 ? 'runtime-chat' : 'fresh-runtime-chat' }); sessions.create('codex');
    const intent = { ...f.intent, cwd: q.workspaceRoot };
    const row = queue.enqueue({ key: 'origin-runtime', sessionId: 'runtime-chat', turnId: 'origin', windowKey: claim.windowKey, origin: 'typed', text: 'fixture', attachments: [] }); assert.ok(row.ok);
    const token = queue.acknowledge(row.message.seq, claim, qaMetadataHash(intent)); assert.ok(token); assert.ok(queue.qa!.captureOrigin(token, intent));
    let preparations = 0, launches = 0;
    const policy = { enabled: () => true, sourceHash: () => 'c'.repeat(64),
      qualifications: () => [{ tuple: f.spec.tuple, sourceHash: 'c'.repeat(64), qualificationHash: 'd'.repeat(64), humanBuildApproval: 'pure-fixture-only' }],
      installed: (i: QaProducerIntent, t?: unknown) => f.preparer.installed(t, i),
      async prepare(t: unknown, i: QaProducerIntent) { preparations++; return f.preparer.prepare(t, i, f.spec); },
      claimLaunch(t: unknown, i: QaProducerIntent) { if (!f.preparer.claimLaunch(t, i)) return false; launches++; return true; } };
    const ready = createQaAuthoringReadiness(queue, sessions.qa!, policy); let ticks = 0;
    const interval = setInterval(() => ticks++, 1);
    try { assert.equal(await ready.ready(token, intent), true); } finally { clearInterval(interval); }
    assert.ok(ticks > 10, 'event loop remains available during full hashes and real version child');
    const before = await f.count(), initial = preparations;
    for (let i = 0; i < 100; i++) assert.equal(ready.current(token, intent), true);
    assert.equal(preparations, initial); assert.equal(await f.count(), before, 'current() never hashes or probes');
    assert.equal(ready.beforeSpawn(token, intent), true, 'observer check does not consume');
    assert.equal(ready.beforeSpawn(token, intent, 'actual-turn'), true); assert.equal(launches, 1);
    assert.equal(ready.beforeSpawn(token, intent, 'another-turn'), false);
    // Preparation refusal after real reservation must leave the producer gate
    // recoverable; use a separate native domain, not the readiness-only fixture's
    // intentionally unlaunched producer reservation.
    recovery = await qaOutcomeFixture({ resolve: false }); const r = recovery;
    const fresh = r.sessions.create('codex'); let runs = 0;
    const factory = createQueueFactory({ ...r.deps, qa: {}, claim: r.claim, isAlive: () => true,
      qaAuthoring: { ...policy, async prepare(t, i) { return f.preparer.prepare(t, i, { ...f.spec,
        tuple: { ...f.spec.tuple, artifactHashes: { ...f.spec.tuple.artifactHashes, launcher: 'f'.repeat(64) } } }); } },
      qaAdmission: { capability: r.sessions.qa!, intent: () => ({ ...intent, cwd: r.workspaceRoot }) },
      log: { warn() {}, error() {} }, notify(message) { assert.fail(message); } }); assert.ok(factory);
    worker = factory({ async run() { runs++; return { kind: 'done' }; } });
    assert.ok(worker.submit({ sessionId: fresh.id, text: 'retained on probe refusal', origin: 'typed', attachments: [] }).ok);
    await qaWait(() => r.a.qa!.read(fresh.id)?.stage === 'needs-attention', 'preparation refusal retains producer recovery');
    assert.equal(runs, 0); const epoch = r.a.qa!.read(fresh.id)!.producerEpoch;
    await qaWait(() => worker!.sourceRecoveryStatus?.(r.identity.repoKey, fresh.id)?.processState === 'no-child', 'actual no-child closure after preparation failure');
    assert.ok(worker.recoverSource?.({ type: 'qa-source-recover', target: { repoKey: r.identity.repoKey, sessionId: fresh.id, viewGeneration: 1 }, sourceEpoch: epoch,
      recoveryId: 'cancel-runtime-preparation', action: 'cancel-request' }));
    await qaWait(() => r.a.qa!.read(fresh.id) === undefined, 'explicit cancellation clears refused producer without dispatch');
    await qaWait(() => worker!.sourceRecoveryStatus?.(r.identity.repoKey, fresh.id, epoch)?.kind === 'settled', 'accepted native recovery really settled');
    assert.equal(runs, 0);
    // The separate outcome dispatcher also prepares before runQa and consumes
    // at shouldSpawn. Existing-answer delivery does not depend on authoring's
    // enabled flag, but still refuses an unqualified or changed runtime.
    for (const allow of [true, false]) {
      const d = await qaOutcomeFixture(); let dispatchWorker: typeof worker;
      try {
        const spec = { ...f.spec, tuple: { ...f.spec.tuple, runConfig: { model: 'original', effort: 'high' } } };
        let preparations = 0, calls = 0, normal = 0;
        const source = 'c'.repeat(64), policy = { enabled: () => false, sourceHash: () => source,
          qualifications: () => [{ tuple: spec.tuple, sourceHash: source, qualificationHash: 'd'.repeat(64), humanBuildApproval: 'outcome-fixture-only' }],
          installed: (i: QaProducerIntent, t?: unknown) => f.preparer.installed(t, i),
          async prepare(t: unknown, i: QaProducerIntent) { preparations++; return f.preparer.prepare(t, i, allow ? spec : {
            ...spec, tuple: { ...spec.tuple, artifactHashes: { ...spec.tuple.artifactHashes, launcher: 'f'.repeat(64) } } }); },
          claimLaunch: (t: unknown, i: QaProducerIntent) => !!f.preparer.claimLaunch(t, i) };
        const factory = createQueueFactory({ ...d.deps, qa: {}, claim: d.claim, isAlive: () => true,
          qaAuthoring: policy, qaAdmission: { capability: d.sessions.qa!, intent: () => undefined },
          log: { warn() {}, error() {} }, notify(message) { assert.fail(message); } }); assert.ok(factory);
        const terminal = qaMetadataHash(d.record.terminal);
        dispatchWorker = factory({ async run() { normal++; return { kind: 'done' }; },
          async runQa(reservation, hooks) {
            calls++; assert.equal(preparations, 1, 'outcome prepared before invoking runner');
            assert.equal(hooks.shouldSpawn(), true); assert.equal(hooks.shouldSpawn(reservation.token.turnId), true);
            assert.equal(hooks.shouldSpawn('unprepared-other-turn'), false);
            const child = spawn(process.execPath, ['-e', "process.stdout.write('ready');process.stdin.once('data',()=>process.exit(0))"], { detached: true, stdio: ['pipe', 'pipe', 'pipe'] });
            const closed = once(child, 'close'); await once(child.stdout!, 'data');
            try {
              assert.ok(child.pid); const observed = observeProcess(child.pid); assert.equal(observed.kind, 'present'); if (observed.kind !== 'present') throw Error('Owned fixture child missing');
              const native = captureQaNativeChild(child, true, { sessionId: reservation.token.sessionId, turnId: reservation.token.turnId, generation: 1, offset: 0 }); assert.ok(native);
              hooks.spawn({ pid: child.pid, startedAt: observed.startedAt, qaChild: native, identity: `fixture:${child.pid}`, exited: closed.then(() => {}) });
              child.stdin!.end('exit'); await closed;
              return { kind: 'failed', acted: true, error: 'fixture deliberately supplies no provider terminal' };
            } finally { if (child.exitCode === null && child.signalCode === null) child.kill('SIGKILL'); await closed; }
          } });
        await qaWait(async () => (await d.bind.read(d.identity))?.delivery?.state === 'blocked', 'outcome runtime path settles explicit recovery');
        await qaWait(() => !dispatchWorker!.running(), 'outcome runtime operation actually closes');
        assert.equal(calls, allow ? 1 : 0); assert.equal(preparations, 1); assert.equal(normal, 0, 'runtime refusal never ordinary-reruns an answer');
        assert.equal(qaMetadataHash((await d.bind.read(d.identity))!.terminal), terminal, 'qualification cannot rewrite the saved answer');
      } finally { dispatchWorker?.dispose(); await new Promise(r => setTimeout(r, 50)); d.close(); }
    }
    // Explicit fresh-context initialization is the third process-producing
    // route. Exercise the actual worker → host runner → initializer → adapter
    // chain with a genuine broker permit, never a forged structural permit.
    for (const allow of [true, false]) {
      const d = await qaOutcomeFixture(); let restartWorker: typeof worker;
      let port: ReturnType<NonNullable<NonNullable<typeof worker>['bindQaRecovery']>> | undefined;
      try {
        let starts = 0, prepares = 0, normal = 0, calls = 0;
        const source = 'c'.repeat(64), policy = { enabled: () => false, sourceHash: () => source,
          qualifications: () => [{ tuple: f.spec.tuple, sourceHash: source, qualificationHash: 'd'.repeat(64), humanBuildApproval: 'restart-fixture-only' }],
          installed: (i: QaProducerIntent, t?: unknown) => f.preparer.installed(t, i),
          async prepare(t: unknown, i: QaProducerIntent) { prepares++; return f.preparer.prepare(t, i, allow ? f.spec : {
            ...f.spec, tuple: { ...f.spec.tuple, artifactHashes: { ...f.spec.tuple.artifactHashes, launcher: 'f'.repeat(64) } } }); },
          claimLaunch: (t: unknown, i: QaProducerIntent) => !!f.preparer.claimLaunch(t, i) };
        const providers = createProviderRegistry({ isInstalled: id => id === 'codex', sessionOutput: createSessionOutput({ root: join(d.dir, 'runtime-restart-output'), pollMs: 5 }),
          spawn(_bin, args, options) { starts++; return nodeSpawner(f.actualNode, [f.launcher, ...args], options); } });
        const factory = createQueueFactory({ ...d.deps, qa: {}, claim: d.claim, isAlive: () => true, qaAuthoring: policy,
          qaAdmission: { capability: d.sessions.qa!, intent: () => undefined }, log: { warn() {}, error() {} }, notify(m) { assert.fail(m); } }); assert.ok(factory);
        restartWorker = factory({ async run() { normal++; return { kind: 'done' }; },
          initializeQaRestart(permit, runtime) { calls++; assert.ok(runtime, 'native runtime gate forwarded through worker'); return initializeQaRestart(providers, permit, runtime); } });
        const target = { ...d.identity, viewGeneration: 1 }; port = restartWorker.bindQaRecovery?.(() => target); assert.ok(port);
        const initial = await port.project(target); assert.ok(initial); assert.ok(initial.recovery.actions.includes('restart-session'));
        const terminal = qaMetadataHash((await d.bind.read(d.identity))!.terminal);
        const command = { type: 'qa-recover', target, expectedRevision: initial.expectedRevision, recoveryId: 'runtime-restart-'+allow, action: 'restart-session',
          resolutionId: d.record.terminal!.resolutionId, ...(initial.expectedAttemptId ? { expectedAttemptId: initial.expectedAttemptId } : {}) };
        const result = await port.request(command, { ...f.intent, cwd: d.workspaceRoot });
        assert.equal(calls, 1); assert.equal(prepares, 1); assert.equal(starts, allow ? 1 : 0); assert.equal(normal, 0);
        assert.equal(result.status, allow ? 'settled' : 'unknown');
        if (!allow) {
          const retained = await port.project(target); assert.ok(retained); assert.ok(retained.recovery.actions.includes('stop-and-recover'));
          const control = d.a.qaControls!.read('chat'); assert.ok(control);
          const stopped = await port.request({ type: 'qa-recover', target, expectedRevision: retained.expectedRevision, recoveryId: 'stop-refused-runtime-restart', action: 'stop-and-recover',
            resolutionId: d.record.terminal!.resolutionId, expectedRecovery: { recoveryId: control.token.recoveryId, controlEpoch: control.token.epoch },
            ...(retained.expectedAttemptId ? { expectedAttemptId: retained.expectedAttemptId } : {}) });
          assert.equal(stopped.status, 'settled', 'unissued ticket has native no-child closure after explicit Stop');
        }
        assert.equal(d.a.snapshot(Date.now()).internalLeases?.length, 0, 'initializer scope really retired');
        assert.equal(qaMetadataHash((await d.bind.read(d.identity))!.terminal), terminal);
      } finally { port?.dispose(); restartWorker?.dispose(); await new Promise(r => setTimeout(r, 50)); d.close(); }
    }
    const count = await f.count(), pending = f.preparer.prepare({ ...token, epoch: 'cancelled-probe' }, intent, f.spec);
    await qaWait(async () => await f.count() > count, 'owned version child actually started before cancellation');
    f.preparer.dispose(); assert.equal(await pending, false); await f.preparer.settled();
    const last = JSON.parse((await readFile(f.runs, 'utf8')).trim().split('\n').at(-1)!);
    assert.equal(observeProcess(last.pid).kind, 'absent', 'cancellation waits for actual probe child closure');
  } finally { worker?.dispose(); await new Promise(r => setTimeout(r, 50)); recovery?.close(); queue.close(); q.close(); await f.close(); }
});
}
