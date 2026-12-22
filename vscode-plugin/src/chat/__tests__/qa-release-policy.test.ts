import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdir, writeFile, readFile, copyFile, chmod, symlink, link, rm } from 'node:fs/promises';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { DatabaseSync } from 'node:sqlite';
import { createQaCandidateDomain, readQaCandidateDomain } from '../qa-candidate-domain.js';
import { openQaCandidatePolicy, openQaInstalledPolicy } from '../qa-release-policy.js';
import { discoverQaRuntimeLayout } from '../qa-runtime-layout.js';
import { qaRuntimeClosureHash, takeQaRuntimeInvocation } from '../qa-runtime-preparation.js';
import { QA_PROOF_KINDS, QA_RELEASE_CANDIDATE, QA_RELEASE_APPROVAL, QA_RELEASE_BUILD, qaReleaseApprovalOverlay } from '../qa-release-catalog.js';
import { createQaReleaseCandidate, qaReleaseEvidenceRoot, qaReleaseEnvelopeBytes, QA_RELEASE_SOURCE_FILES, QA_RELEASE_SOURCE_TREES } from '../qa-release-files.js';
import { createRepoLifecycle } from '../../../../src/workflow/artifact-core/repo-lifecycle.js';
import { artifact } from '../../../../src/workflow/artifact-core/__tests__/store-kit.js';
import { handleQaReleaseApproval } from '../../../../src/daemon/qa-release-approval.js';
import { QA_RELEASE_CANDIDATE_MARKER } from '../../../../src/shared/qa-release-approval.js';
import { qaReleasePayload } from '../qa-release-files.js';
import { publishQaGeneration } from '../qa-generation-publication.js';
import { selectQaHostGeneration } from '../qa-generation-selection.js';
import { createQaStorageRegistration } from '../qa-storage-inventory.js';
import { createChatQueueStore } from '../chat-queue-store.js';
import type { SqliteDatabase } from '../chat-queue-store.js';
import { createFileChatSessionStore } from '../session-file-store.js';
import { createProviderRegistry, nodeSpawner } from '../cli-adapter.js';
import { createQueueFactory } from '../chat-queue-setup.js';
import { createQaAuthoringReadiness } from '../qa-authoring-readiness.js';
import { qaMetadataHash } from '../qa-origin-binding.js';
import { observeProcess } from '../session-lock.js';
import { qaOfflineFixture } from './qa-offline-fixture.js';
import { qaNativeTemp } from './qa-native-temp.js';
import { qaQueueFixture } from './qa-queue-fixture.js';
import { qaWait } from './qa-session-panel-fixture.js';
import { runNativeQualificationFile } from './qa-native-qualification-harness.js';

const titles = ['Qualified installed generation enables authoring and unsupported selection stays ordinary before reservation',
  'Postreservation freshness loss retains recovery and cannot ordinary-rerun'];
const open = (path: string) => new DatabaseSync(path) as unknown as SqliteDatabase;
async function fixture() {
  const parent = qaNativeTemp('release-policy-'), domain = createQaCandidateDomain(parent), roots = readQaCandidateDomain(domain);
  const f = await qaOfflineFixture(domain); await publishQaGeneration(f.stage, f.snapshot, f.aliases);
  const selected = await selectQaHostGeneration(f.scope); assert.equal(selected.kind, 'generation');
  if (selected.kind !== 'generation') throw Error('Actual publication unavailable');
  const prefix = join(roots.root, 'runtime'), bin = join(prefix, 'bin'), pkg = join(prefix, 'lib/node_modules/@openai/codex');
  await mkdir(bin, { recursive: true, mode: 0o700 }); await mkdir(pkg, { recursive: true, mode: 0o700 });
  await copyFile(process.execPath, join(prefix, 'actual-node')); await chmod(join(prefix, 'actual-node'), 0o755);
  await symlink(join(prefix, 'actual-node'), join(bin, 'node'));
  await writeFile(join(pkg, 'package.json'), JSON.stringify({ name: '@openai/codex', type: 'module' }), { mode: 0o600 });
  const launcher = join(pkg, 'codex.mjs');
  // Real owned process, explicitly a functional fixture, never provider qualification.
  const environmentProof = join(prefix, 'launch-environment.json');
  await writeFile(launcher, '#!/usr/bin/env node\nimport fs from "node:fs"; if(!process.argv.includes("--version"))fs.writeFileSync(' + JSON.stringify(environmentProof) + ',JSON.stringify({hasPath:!!process.env.PATH,dbusMatches:process.env.DBUS_SESSION_BUS_ADDRESS===' + JSON.stringify(process.env['DBUS_SESSION_BUS_ADDRESS']) + ',pythonNoBytecode:process.env.PYTHONDONTWRITEBYTECODE==="1"}));process.stdout.write("functional-fixture 1\\n");', { mode: 0o700 });
  await symlink(launcher, join(bin, 'codex'));
  const previousPath = process.env['PATH']; process.env['PATH'] = bin + ':' + previousPath;
  const layout = await discoverQaRuntimeLayout('codex'), domains = Object.values(layout.artifacts);
  const artifactHashes: Record<string, string> = {};
  for (const [name, a] of Object.entries(layout.artifacts)) artifactHashes[name] = await qaRuntimeClosureHash(a.path, a.kind, domains);
  const intent = { provider: 'codex' as const, cwd: roots.workspaceRoot, permissionMode: 'manual' as const, runConfig: { model: 'functional-fixture', effort: 'high' } };
  const tuple = { ...intent, binaryPath: layout.binaryPath, version: 'functional-fixture 1', artifactHashes };
  await mkdir(join(roots.payloadRoot, 'out'), { mode: 0o700 });
  await writeFile(join(roots.payloadRoot, 'out/extension.js'), 'functional fixture application', { mode: 0o600 });
  await writeFile(join(roots.payloadRoot, 'package.json'), JSON.stringify({ main: './out/extension.js' }), { mode: 0o600 });
  const trial = { version: 1 as const, kind: 'candidate-trial' as const,
    sources: [{ path: 'fixture.ts', bytes: 1, sha256: 'a'.repeat(64) }], payload: await qaReleasePayload(roots.payloadRoot),
    runtimes: [{ tuple: { provider: tuple.provider, binaryPath: tuple.binaryPath, version: tuple.version, artifactHashes, runConfig: tuple.runConfig, permissionMode: tuple.permissionMode },
      environment: { platform: process.platform, arch: process.arch, node: process.versions.node, vscode: 'functional-fixture' } }] };
  const policy = await openQaCandidatePolicy(domain, f.stage.generation, trial, 'functional-fixture');
  const registration = createQaStorageRegistration({ ...f.input, generation: selected.generation });
  const deps = { generation: selected.generation, path: f.paths.queuePath, mode: 'session-leases' as const, qa: {}, storageRegistration: registration,
    openDatabase: open, now: () => Date.now(), pluginVersion: 'functional-fixture' };
  const queue = createChatQueueStore(deps);
  const sessions = createFileChatSessionStore({ root: f.paths.workspaceSessions, lockRoot: f.paths.fileLocks, repoKey: f.identity.repoKey });
  const native = observeProcess(process.pid); if (native.kind !== 'present') throw Error('Native process unavailable');
  const claim = { windowKey: 'candidate-functional', pid: process.pid, pidStartedAt: native.startedAt }; queue.presence(claim);
  return { ...f, roots, domain, policy, queue, sessions, intent, tuple: trial.runtimes[0]!.tuple, deps, claim, environmentProof,
    async closeAll() { policy.dispose(); await policy.settled(); queue.close(); process.env['PATH'] = previousPath; f.close(); await rm(parent, { recursive: true, force: true }); } };
}
async function installedFixture(f: Awaited<ReturnType<typeof fixture>>) {
  // Temporary lifecycle and seven explicitly synthetic evidence files exercise
  // production composition; they make no live/provider/installed qualification claim.
  const product = join(f.roots.root, 'product'), evidence = join(f.roots.root, 'proof-source');
  await mkdir(product, { mode: 0o700 }); await mkdir(evidence, { mode: 0o700 });
  for (const tree of QA_RELEASE_SOURCE_TREES) { const dir = join(product, tree); await mkdir(dir, { recursive: true, mode: 0o700 }); await writeFile(join(dir, 'fixture.ts'), 'fixture'); }
  for (const path of QA_RELEASE_SOURCE_FILES) { await mkdir(join(product, path, '..'), { recursive: true, mode: 0o700 }); await writeFile(join(product, path), 'fixture'); }
  const proofs = QA_PROOF_KINDS.map(kind => ({ kind, path: kind + '.json' }));
  for (const proof of proofs) await writeFile(join(evidence, proof.path), JSON.stringify({ functionalFixtureOnly: true }), { mode: 0o600 });
  const candidate = await createQaReleaseCandidate({ product, payload: f.roots.payloadRoot, evidence }, proofs,
    [{ tuple: f.tuple, environment: { platform: process.platform, arch: process.arch, node: process.versions.node, vscode: 'functional-fixture' }, proofPaths: proofs.map(p => p.path) }]);
  const proofRoot = qaReleaseEvidenceRoot(candidate); await mkdir(proofRoot, { recursive: true, mode: 0o700 });
  for (const proof of proofs) { await copyFile(join(evidence, proof.path), join(proofRoot, proof.path)); await chmod(join(proofRoot, proof.path), 0o600); }
  const lifecycle = createRepoLifecycle(product), actor = { id: 'person:functional-fixture', kind: 'person' as const, properties: {} };
  await lifecycle.store.write({ ...artifact(QA_RELEASE_BUILD), payload: { body: { summary: 'Temporary fixture only\n' + QA_RELEASE_CANDIDATE_MARKER + qaMetadataHash(candidate) }, citations: [] } }, actor);
  await lifecycle.service.apply(QA_RELEASE_BUILD, 'approve', actor, { override: { reason: 'temporary functional fixture only' } });
  const readApproval = (request: {repo:string;candidateHash:string}) => handleQaReleaseApproval(request, [product], { lifecycle: () => lifecycle });
  const current = await readApproval({ repo: product, candidateHash: qaMetadataHash(candidate) }); assert.equal(current.kind, 'current');
  if (current.kind !== 'current') throw Error('Fixture lifecycle approval missing');
  await mkdir(join(f.roots.payloadRoot, 'qa-release'), { mode: 0o700 });
  await writeFile(join(f.roots.payloadRoot, QA_RELEASE_CANDIDATE), qaReleaseEnvelopeBytes(candidate), { mode: 0o600 });
  await writeFile(join(f.roots.payloadRoot, QA_RELEASE_APPROVAL), qaReleaseEnvelopeBytes(qaReleaseApprovalOverlay(candidate, current.approval)), { mode: 0o600 });
  const controller = await openQaInstalledPolicy({ extensionRoot: f.roots.payloadRoot, extensionMode: 1, vscodeVersion: 'functional-fixture', generation: f.deps.generation, readApproval });
  return { controller, async revoke() { await lifecycle.service.updateContent(QA_RELEASE_BUILD, actor, { body: { summary: 'changed fixture evidence' }, citations: [] }); } };
}
if (process.env['INSRC_QA_CUTOVER_NAMESPACE'] !== '1') {
  for (const title of titles) test(title, () => { const { result, closure } = runNativeQualificationFile(fileURLToPath(import.meta.url), title);
    assert.equal(result.status, 0, result.stdout + result.stderr); assert.equal(closure?.waitpidECHILD, true); assert.equal(closure?.rootExitCode, 0); });
} else {
  test(titles[0]!, async () => {
    const f = await fixture(); let worker: ReturnType<NonNullable<ReturnType<typeof createQueueFactory>>> | undefined;
    let installed: Awaited<ReturnType<typeof installedFixture>> | undefined;
    const other = qaQueueFixture(); let otherQueue: ReturnType<typeof other.upgrade> | undefined;
    try {
      assert.throws(() => readQaCandidateDomain({ ...f.domain }), /native creation/);
      assert.equal(f.policy.policy.enabled(), true); assert.deepEqual(f.policy.policy.qualifications(), [], 'trial invents no human approval or passing proof');
      otherQueue = other.upgrade(); assert.equal(f.policy.policy.admits?.(otherQueue), false, 'trial cannot activate existing user storage');
      const ordinary = f.sessions.create('codex'), ready = createQaAuthoringReadiness(f.queue, f.sessions.qa!, f.policy.policy);
      assert.equal(await ready.select(ordinary.id, f.intent), true);
      assert.equal(await ready.select(ordinary.id, { ...f.intent, runConfig: { model: 'unsupported' } }), false);
      const disabled = await openQaInstalledPolicy({ extensionRoot: f.roots.payloadRoot, extensionMode: 1, vscodeVersion: 'functional-fixture', generation: f.deps.generation,
        async readApproval() { assert.fail('candidate metadata must not query/claim production approval'); } });
      assert.equal(disabled.policy.enabled(), false); disabled.dispose();
      // Separate ordinary head: unsupported configuration is decided before any producer reservation.
      const fresh = f.sessions.create('codex'); let runs = 0;
      const factory = createQueueFactory({ ...f.deps, claim: f.claim, isAlive: () => true, qaAuthoring: f.policy.policy,
        qaAdmission: { capability: f.sessions.qa!, intent: () => ({ ...f.intent, runConfig: { model: 'unsupported' } }) },
        log: { warn() {}, error() {} }, notify(message) { assert.fail(message); } }); assert.ok(factory);
      worker = factory({ async run() { runs++; return { kind: 'done' }; } });
      assert.ok(worker.submit({ sessionId: fresh.id, text: 'ordinary unsupported turn', origin: 'typed', attachments: [] }).ok);
      await qaWait(() => runs === 1, 'unsupported selection continues ordinary chat'); assert.equal(f.queue.qa!.read(fresh.id), undefined);
      worker.dispose(); worker = undefined;
      f.policy.dispose(); await f.policy.settled();
      installed = await installedFixture(f); assert.equal(installed.controller.policy.enabled(), true);
      const installedReady = createQaAuthoringReadiness(f.queue, f.sessions.qa!, installed.controller.policy);
      const row = f.queue.enqueue({ key: 'candidate-origin', sessionId: ordinary.id, turnId: 'origin', windowKey: f.claim.windowKey, origin: 'typed', text: 'fixture', attachments: [] }); assert.ok(row.ok);
      const token = f.queue.acknowledge(row.message.seq, f.claim, qaMetadataHash(f.intent)); assert.ok(token); assert.ok(f.queue.qa!.captureOrigin(token, f.intent));
      assert.equal(await installedReady.ready(token, f.intent), true); assert.equal(installedReady.beforeSpawn(token, f.intent, 'fixture-turn'), true);
      const invocation = installedReady.invocation?.(token, f.intent, 'fixture-turn'); assert.ok(invocation);
      assert.equal(invocation.command, join(f.roots.root, 'runtime/bin/node'), 'verified interpreter alias is preserved');
      assert.equal(takeQaRuntimeInvocation({ ...invocation }, 'fixture-turn', f.intent), undefined, 'JSON shape grants no command override');
      const calls: { command: string; args: readonly string[] }[] = [];
      const adapter = createProviderRegistry({ isInstalled: () => true, spawn(command, args, options) { calls.push({ command, args }); return nodeSpawner(command, args, options); } }).get('codex');
      const request = { provider: 'codex' as const, prompt: 'functional fixture only', cwd: f.intent.cwd, ...f.intent.runConfig,
        permissionMode: f.intent.permissionMode, qa: { version: 1 as const, originTurnId: 'fixture-turn' } };
      const refused = []; for await (const event of adapter.run(request, { runtimeInvocation: () => ({ ...invocation }) })) refused.push(event);
      assert.equal(calls.length, 0, 'adapter never falls through to bare executable after forged runtime grant');
      assert.ok(refused.some(e => e.kind === 'error'));
      for await (const _event of adapter.run(request, { runtimeInvocation: () => invocation })) { /* drain actual functional fixture child */ }
      assert.deepEqual(JSON.parse(await readFile(f.environmentProof, 'utf8')), { hasPath: true, dbusMatches: true, pythonNoBytecode: true }, 'actual qualified child inherits native login environment and applies only the runtime override');
      assert.equal(calls.length, 1); assert.equal(calls[0]!.command, invocation.command); assert.deepEqual(calls[0]!.args.slice(0, invocation.argsPrefix.length), invocation.argsPrefix);
      assert.equal(takeQaRuntimeInvocation(invocation, 'fixture-turn', f.intent), undefined, 'adapter consumed the native grant exactly once');
      await installed.revoke(); assert.equal(await installed.controller.refresh(), false); assert.equal(installedReady.current(token, f.intent), false);

    } finally { installed?.controller.dispose(); await installed?.controller.settled(); worker?.dispose(); otherQueue?.close(); other.close(); await f.closeAll(); }
  });
  test(titles[1]!, async () => {
    const f = await fixture(); let worker: ReturnType<NonNullable<ReturnType<typeof createQueueFactory>>> | undefined;
    try {
      const fresh = f.sessions.create('codex'); let runs = 0, reserved = false;
      const policy = f.policy.policy;
      // Keep genuine native trial identity: mutate the observed payload from the
      // real admission callback, after acknowledgment but before native readiness.
      const factory = createQueueFactory({ ...f.deps, claim: f.claim, isAlive: () => true, qaAuthoring: policy,
        qaAdmission: { capability: f.sessions.qa!, intent: () => f.intent,
          async ready() { reserved = true; await writeFile(join(f.roots.payloadRoot, 'out/extension.js'), 'changed payload'); await new Promise(r => setTimeout(r, 40)); return true; } },
        log: { warn() {}, error() {} }, notify(message) { assert.fail(message); } }); assert.ok(factory);
      worker = factory({ async run() { runs++; return { kind: 'done' }; } });
      assert.ok(worker.submit({ sessionId: fresh.id, text: 'retain after freshness loss', origin: 'typed', attachments: [] }).ok);
      await qaWait(() => f.queue.qa!.read(fresh.id)?.stage === 'needs-attention', 'reserved producer must remain recoverable');
      assert.equal(reserved, true); assert.equal(runs, 0); assert.equal(f.policy.policy.enabled(), false);
      await new Promise(r => setTimeout(r, 100)); assert.equal(runs, 0, 'no automatic ordinary rerun after reservation');
      const epoch = f.queue.qa!.read(fresh.id)!.producerEpoch;
      await qaWait(() => worker!.sourceRecoveryStatus?.(f.identity.repoKey, fresh.id)?.processState === 'no-child', 'real no-child closure');
      assert.ok(worker.recoverSource?.({ type: 'qa-source-recover', target: { repoKey: f.identity.repoKey, sessionId: fresh.id, viewGeneration: 1 }, sourceEpoch: epoch, recoveryId: 'cancel-candidate-functional', action: 'cancel-request' }));
      await qaWait(() => worker!.sourceRecoveryStatus?.(f.identity.repoKey, fresh.id, epoch)?.kind === 'settled', 'explicit cancellation settled before fixture storage removal');
      assert.equal(runs, 0);
    } finally { worker?.dispose(); await f.closeAll(); }
  });
}

test('Native runtime closure admits only declared link targets and measures hardlinked bytes', async () => {
  const root = qaNativeTemp('runtime-closure-'), tree = join(root, 'tree'), external = join(root, 'support');
  await mkdir(tree, { mode: 0o700 }); await mkdir(external, { mode: 0o700 });
  try {
    await writeFile(join(external, 'library'), 'actual linked fixture bytes', { mode: 0o600 });
    await symlink(join(external, 'library'), join(tree, 'declared-link'));
    await link(join(external, 'library'), join(tree, 'hardlink'));
    const domains = [{ path: tree, kind: 'tree' as const }, { path: external, kind: 'tree' as const }];
    await assert.rejects(qaRuntimeClosureHash(tree, 'tree', [{ path: tree, kind: 'tree' }]), /Unsafe runtime artifact/);
    const before = await qaRuntimeClosureHash(tree, 'tree', domains);
    await writeFile(join(external, 'library'), 'changed linked fixture bytes');
    assert.notEqual(await qaRuntimeClosureHash(tree, 'tree', domains), before);
    await symlink(tree, join(external, 'cycle'));
    await symlink(external, join(tree, 'support'));
    await assert.rejects(qaRuntimeClosureHash(tree, 'tree', domains), /Unsafe runtime artifact/);
  } finally { await rm(root, { recursive: true, force: true }); }
});
