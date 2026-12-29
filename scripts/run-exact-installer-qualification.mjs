import { execFile } from 'node:child_process';
import { randomBytes, randomUUID } from 'node:crypto';
import { constants, createWriteStream, existsSync } from 'node:fs';
import { mkdir, open, readFile, readdir, realpath, statfs, writeFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { pipeline } from 'node:stream/promises';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { setTimeout as delay } from 'node:timers/promises';
import { isDeepStrictEqual, promisify } from 'node:util';
import { createDevSourceOffer } from '../out/installer/dev.js';
import { resolveInstallationLocation } from '../out/installer/location.js';
import { privateRuntimeIdentity, runtimeArchive } from '../out/installer/runtime-policy.js';
import { operationTimeBudgets, qualificationNodeArguments } from '../src/installer/operation-time-budgets.mjs';
import { createRun } from './test-harness/context.mjs';
import { BUILD_INPUTS, npmEntrypoint } from './test-harness/build.mjs';
import { actorsClosed, processScope } from './test-harness/process.mjs';
import { withQualificationDeadline } from './qualification-containment.mjs';
import { preflightInstallerQualification, snapshotQualificationHost } from './installer-qualification-preflight.mjs';
import { verifiedCandidateContent, verifyCandidateInventory, verifyExactCandidatePhase } from './installer-qualification-candidate.mjs';
import { describeQualificationEvidence } from './installer-qualification-evidence.mjs';
import { captureQualificationWorkspace, snapshotQualificationWorkspace } from './installer-qualification-workspace.mjs';
import { qualificationDeliveryLifetime } from './installer-private-delivery.mjs';

const command = promisify(execFile);
const quote = value => "'" + value.replaceAll("'", "'\\''") + "'";
const runtimeAssets = ['launcher', 'bootstrap', 'nativeBinding', 'runtimeArchive', 'runtimeExecutable'];
const bundleAssets = ['predecessorBundle', 'predecessorManifest', 'successorBundle', 'successorManifest'];
const childJournals = {
  admissions: 'child-admissions.jsonl', closes: 'child-results.jsonl', disposals: 'child-disposals.jsonl',
};

async function writeJSON(path, value) {
  await writeFile(path, JSON.stringify(value) + '\n', { flag: 'wx', mode: 0o600 });
}
async function git(repository, args) {
  return (await command('git', args, { cwd: repository, timeout: 30_000 })).stdout.trim();
}

async function verifyFrozenCheckout(checkout, inventory) {
  if (await git(checkout, ['rev-parse', 'HEAD']) !== inventory.successor.sourceCommit
    || await git(checkout, ['status', '--porcelain', '--untracked-files=all', '--', ...BUILD_INPUTS, 'jetbrains-plugin', 'vscode-plugin'])) {
    throw new Error('Exact qualification requires the clean frozen successor checkout');
  }
  for (const commit of [inventory.predecessor.sourceCommit, inventory.successor.sourceCommit]) {
    if (await git(checkout, ['rev-parse', '--verify', commit + '^{commit}']) !== commit) throw new Error('Expected both exact source revisions in the qualification checkout');
  }
}

export async function verifyNativeProducer(checkout, candidateRoot, inventory) {
  const provenance = JSON.parse(await readFile(join(candidateRoot, 'candidate-stage.json'), 'utf8'));
  if (provenance?.schemaVersion !== 1 || provenance.kind !== 'installer-native-candidate-stage'
    || !/^[a-f0-9-]{36}$/.test(provenance.writerRunId) || provenance.candidateSha256 !== inventory.candidateSha256
    || provenance.releaseId !== inventory.successor.releaseId || provenance.sourceCommit !== inventory.successor.sourceCommit
    || !isDeepStrictEqual(provenance.target, inventory.target)) throw new Error('Candidate has no matching native production staging record');
  const producer = join(checkout, '.insrc/tmp/test-harness/runs', provenance.writerRunId);
  if (await realpath(producer) !== producer) throw new Error('Native production staging journal is aliased');
  const [retained, cleanup] = await Promise.all(['candidate-stage.json', 'cleanup.json'].map(async name =>
    JSON.parse(await readFile(join(producer, name), 'utf8'))));
  if (!isDeepStrictEqual(retained, provenance) || cleanup.confirmedClosed !== true || cleanup.closureMode !== 'owned-groups'
    || cleanup.interrupted !== false || cleanup.cancellationErrors.length || cleanup.evidenceErrors.length) {
    throw new Error('Candidate native writer provenance or closure could not be confirmed');
  }
}

const nativeControlCases = [
  'OS lock excludes another writer and releases on owned fixture self exit',
  'atomic replacement crash points preserve one valid snapshot',
];

/** Run the existing controlled crash points against the exact native binding,
 * using the verified runtime acquired from this candidate's sealed archive. */
async function executeExactNativeControl({ run, commands, inventory, phaseRoot, evidenceRoot, signal }) {
  const { root } = await verifiedCandidateContent(inventory);
  const binding = await describeQualificationEvidence(run.root, 'out/installer/native/control.node', { singleLink: true });
  const expected = inventory.artifacts.nativeBinding;
  if (binding.sha256 !== expected.sha256 || binding.bytes !== expected.bytes) throw new Error('Native probes do not use the sealed control binding');
  const { preparePublisherRuntime } = await import('./package-installer.mjs');
  const { privateRuntimePaths } = await import('../out/installer/runtime-policy.js');
  const archive = inventory.artifacts.runtimeArchive;
  const runtimeHome = await preparePublisherRuntime(run, join(root, archive.path), join(phaseRoot, 'native-runtime'), inventory.target, signal);
  const runtime = await privateRuntimePaths(runtimeHome.location, runtimeHome.identity);
  const selectedNode = await describeQualificationEvidence(dirname(runtime.node), 'node', { singleLink: true });
  if (selectedNode.sha256 !== inventory.artifacts.runtimeExecutable.sha256 || selectedNode.bytes !== inventory.artifacts.runtimeExecutable.bytes) {
    throw new Error('Native probes did not acquire the sealed private runtime');
  }
  const log = 'native-control.inspect.log';
  const pattern = '^(?:' + nativeControlCases.join('|') + ')$';
  const args = qualificationNodeArguments(['--import', 'tsx', '--test', '--test-concurrency=1', '--test-reporter=tap',
    '--test-name-pattern=' + pattern, 'src/installer/__tests__/controller-store.test.ts']);
  // The coordinator was checked against the same sealed executable above
  // admission. Use its path here so nested native fixtures can join that lease.
  const result = await commands.start(run.runtime.executable, args, {
    logPath: join(evidenceRoot, log), budgetMs: run.budgets.fileMs,
    env: { ...run.environment(), TMPDIR: phaseRoot },
  });
  const { parseTapRun, resultOfTitle } = await import(pathToFileURL(join(run.root, 'out/daemon/steps/build-step/tap-results.js')).href);
  const tap = parseTapRun(await readFile(result.log, 'utf8'));
  if (result.code !== 0 || result.signal || result.timedOut || result.interrupted || result.launchError
    || nativeControlCases.some(title => resultOfTitle(tap, title) !== 'pass')) throw new Error('Exact native exclusion or interrupted replacement probe failed');
  await verifiedCandidateContent(inventory);
  return {
    consumed: { nativeBinding: { bytes: binding.bytes, sha256: binding.sha256 }, runtimeArchive: { bytes: archive.bytes, sha256: archive.sha256 },
      runtimeExecutable: { bytes: selectedNode.bytes, sha256: selectedNode.sha256 } },
    evidence: await describeQualificationEvidence(evidenceRoot, log, { singleLink: true }),
  };
}

async function advanceDevSource(root, inventory, role) {
  const repository = join(root, 'source.git'), ref = 'refs/heads/' + inventory.source.branch;
  if (inventory.source.repository !== repository || await realpath(repository) !== repository
    || await git(repository, ['rev-parse', '--is-bare-repository']) !== 'true') {
    throw new Error('Exact dev qualification requires the owned source.git repository in its phase workspace');
  }
  const current = await git(repository, ['rev-parse', '--verify', ref]);
  const predecessor = inventory.predecessor.sourceCommit, successor = inventory.successor.sourceCommit;
  if (![predecessor, successor].includes(current) || (role === 'successor' && current !== predecessor)) {
    throw new Error('The owned dev source ref moved outside the exact candidate transition');
  }
  await git(repository, ['update-ref', ref, inventory[role].sourceCommit, current]);
}

const predecessorIdeRole = surface => surface === 'vscode' ? 'predecessorVscode' : 'predecessorJetbrains';

/** Check verified candidate media before the phase can claim files or start actors. */
export function unavailableExactIdeMedia(inventory, scenario) {
  if (scenario.surface !== 'manual'
    && (!inventory.artifacts[predecessorIdeRole(scenario.surface)] || !inventory.artifacts[scenario.surface])) {
    return { code: 1, status: 'unavailable', reason: 'Missing exact predecessor and successor IDE archives', retained: false };
  }
}

async function deliveryInputs(inventory, scenario, phaseRoot) {
  const { parseQualificationReleaseContent, parseReleaseDescriptor } = await import('../out/installer/release-descriptor.js');
  const { root, manifests, bundles, ideControls } = await verifiedCandidateContent(inventory);
  const successor = parseQualificationReleaseContent(JSON.parse(await readFile(join(root, 'release.json'), 'utf8')), { target: inventory.target });
  const artifacts = inventory.artifacts;
  const forceIdentity = (asset, role) => {
    if (asset.sha256 !== artifacts[role].sha256 || asset.bytes !== artifacts[role].bytes) throw new Error('Private content differs from the sealed ' + role);
  };
  forceIdentity(successor.payload, 'successorBundle');
  forceIdentity(successor.bootstrap, 'bootstrap');
  forceIdentity(successor.native, 'nativeBinding');
  if (!isDeepStrictEqual(successor.manifest, manifests.get('successor')) || successor.inventorySha256 !== bundles.get('successor').inventorySha256) {
    throw new Error('Private content manifest differs from the exact successor');
  }
  const before = bundles.get('predecessor'), prefix = 'https://qualification.invalid/' + inventory.predecessor.releaseId + '/';
  const asset = ({ bytes, sha256 }, name) => ({ bytes, sha256, url: prefix + name });
  let predecessor = parseQualificationReleaseContent({
    schemaVersion: 3, kind: 'installer-release-content', manifest: manifests.get('predecessor'), inventorySha256: before.inventorySha256,
    payload: asset(artifacts.predecessorBundle, 'payload.zip'), bootstrap: asset(before.bootstrap, 'bootstrap.mjs'),
    native: asset(before.native, 'control.node'),
  }, { target: inventory.target });
  let ideScripts;
  const assets = new Map();
  if (scenario.surface !== 'manual') {
    const olderRole = predecessorIdeRole(scenario.surface);
    const older = ideControls.get(olderRole), newer = ideControls.get(scenario.surface);
    if (!older || !newer) throw Object.assign(new Error('Missing exact predecessor and successor IDE archives'), { code: 'qualification-unavailable' });
    if (!isDeepStrictEqual(newer.descriptor, successor)) throw new Error('Successor packaged metadata differs from the verified release content');
    predecessor = older.descriptor.schemaVersion === 3 ? parseQualificationReleaseContent(older.descriptor, { target: inventory.target })
      : parseReleaseDescriptor(older.descriptor, { target: inventory.target });
    if (!isDeepStrictEqual(predecessor.manifest, manifests.get('predecessor')) || predecessor.inventorySha256 !== before.inventorySha256) {
      throw new Error('Predecessor packaged metadata differs from the verified release content');
    }
    ideScripts = { predecessor: { releaseId: predecessor.manifest.releaseId, sha256: older.scriptSha256 },
      successor: { releaseId: successor.manifest.releaseId, sha256: newer.scriptSha256 } };
    const controls = join(phaseRoot, 'predecessor-controls');
    await mkdir(controls, { mode: 0o700 });
    for (const [field, name] of [['bootstrap', 'bootstrap.mjs'], ['native', 'native/control.node']]) {
      const path = name.split('/').at(-1);
      await writeFile(join(controls, path), before.controls.get(name), { flag: 'wx', mode: 0o600 });
      const reference = await describeQualificationEvidence(controls, path, { singleLink: true });
      if (reference.sha256 !== predecessor[field].sha256 || reference.bytes !== predecessor[field].bytes) throw new Error('Predecessor control differs from the packaged script');
      assets.set(predecessor[field].url, { root: controls, role: 'predecessor-' + field, endpoint: 'predecessor', sharedControl: true, reference });
    }
  }
  const descriptors = { predecessor: { content: predecessor, manifest: artifacts.predecessorManifest },
    successor: { content: successor, manifest: artifacts.successorManifest } };
  for (const [url, role, endpoint] of [
    [runtimeArchive(inventory.target).url, 'runtimeArchive', undefined], [successor.bootstrap.url, 'bootstrap', ideScripts ? 'successor' : undefined],
    [successor.native.url, 'nativeBinding', ideScripts ? 'successor' : undefined], [predecessor.payload.url, 'predecessorBundle', 'predecessor'],
    [successor.payload.url, 'successorBundle', 'successor'],
  ]) {
    if (assets.has(url)) throw new Error('Candidate delivery URLs alias distinct artifact roles');
    assets.set(url, { role, endpoint, sharedControl: role === 'bootstrap' || role === 'nativeBinding', reference: artifacts[role] });
  }
  const grants = join(phaseRoot, 'launcher-authority');
  await mkdir(grants, { mode: 0o700 });
  async function admitLauncher(endpoint, descriptor, scriptSha256) {
    const url = descriptor.bootstrap.url.replace(/\.bootstrap\.mjs$/, '.launch-authority');
    if (url === descriptor.bootstrap.url) return;
    if (assets.has(url)) throw new Error('Candidate launcher authority aliases another artifact role');
    const role = endpoint + '-launcher-authority';
    await writeFile(join(grants, role), ['insrc-qualification-launch-v1', descriptor.manifest.releaseId, scriptSha256,
      descriptor.bootstrap.sha256, descriptor.native.sha256, ''].join('\n'), { flag: 'wx', mode: 0o600 });
    assets.set(url, { root: grants, role, endpoint: ideScripts ? endpoint : undefined, sharedControl: true,
      reference: await describeQualificationEvidence(grants, role, { singleLink: true }) });
  }
  if (ideScripts) await admitLauncher('predecessor', predecessor, ideScripts.predecessor.sha256);
  await admitLauncher('successor', successor, artifacts.launcher.sha256);
  return { root, assets, descriptors, ideScripts };
}

function runtimeTransition(inventory, endpoint, mode) {
  const release = inventory[endpoint];
  if (mode === 'bundle') return { ...release, payloadSha256: inventory.artifacts[endpoint + 'Bundle'].sha256 };
  return createDevSourceOffer({
    kind: 'dev-source', delivery: { mode: 'dev', ...inventory.source }, sourceCommit: release.sourceCommit,
    target: inventory.target, runtime: privateRuntimeIdentity(inventory.target), recipeVersion: 'dev-v2-app-only',
  });
}

export async function retainExactDaemonTiming({ broker, endpoint, witness, installationId, policy, signal }) {
  const deadline = AbortSignal.any([signal, AbortSignal.timeout(policy.runtime.verificationMs)]);
  while (!deadline.aborted) {
    const { observed, failed } = broker.daemonTimingStatus(endpoint);
    if (failed) throw new Error('Private daemon timing delivery failed for ' + endpoint);
    if (observed) {
      if (observed.endpoint !== endpoint || observed.installationId !== installationId || observed.releaseId !== witness.releaseId
        || observed.instanceId !== witness.instanceId || observed.operationId !== witness.operationId
        || observed.profile !== 'slow-vm' || observed.profile !== policy.profile || observed.verificationMs !== policy.runtime.verificationMs
        || observed.shutdownMs !== policy.lifecycle.shutdownMs) {
        throw new Error('Private timing observation differs from the exact live daemon for ' + endpoint);
      }
      return observed;
    }
    try { await delay(50, undefined, { signal: deadline }); }
    catch (error) { if (!deadline.aborted) throw error; }
  }
  throw new Error('Exact live daemon timing was not observed within the allowed time for ' + endpoint, { cause: deadline.reason });
}

export async function advanceExactPredecessor(broker, timing) {
  const matched = timing && await retainExactDaemonTiming({ ...timing, broker, endpoint: 'predecessor' });
  await broker.observe();
  broker.advance();
  return matched;
}

/** Trusted callers must have observed a real terminal, both installed manager
 * readiness transitions, their owned exits and broker consumption. */
export function assessExactManualObservation({ inventory, scenario, observed, cleanup }) {
  if (!cleanup || cleanup.confirmedClosed !== true || cleanup.closureMode !== 'owned-groups'
    || cleanup.transportClosed !== true || !observed?.terminals?.predecessor || !observed?.terminals?.successor
    || !observed?.exits?.predecessor || !observed?.exits?.successor || !observed?.predecessor || !observed?.successor) {
    throw new Error('Exact phase has no live install, upgrade and closed actor evidence');
  }
  const expected = scenario.mode === 'bundle' ? [...runtimeAssets, ...bundleAssets] : [...runtimeAssets];
  if (scenario.surface !== 'manual') expected.push(scenario.surface, scenario.surface === 'vscode' ? 'predecessorVscode' : 'predecessorJetbrains');
  for (const role of expected) {
    const consumed = observed.consumed?.[role], reference = inventory.artifacts[role];
    if (consumed?.sha256 !== reference.sha256 || consumed?.bytes !== reference.bytes) throw new Error('Exact phase did not consume its selected ' + role);
  }
  const transition = {};
  for (const endpoint of ['predecessor', 'successor']) {
    const witness = observed[endpoint], expectedRelease = runtimeTransition(inventory, endpoint, scenario.mode);
    if (witness.releaseId !== expectedRelease.releaseId || witness.sourceCommit !== expectedRelease.sourceCommit
      || witness.runtime.sha256 !== inventory.artifacts.runtimeExecutable.sha256 || witness.runtime.bytes !== inventory.artifacts.runtimeExecutable.bytes) {
      throw new Error('Observed release or runtime is outside the candidate transition');
    }
    transition[endpoint] = { releaseId: witness.releaseId, sourceCommit: witness.sourceCommit };
  }
  if (observed.predecessor.instanceId === observed.successor.instanceId) throw new Error('The exact upgrade did not establish a distinct daemon instance');
  return { transition, consumed: Object.fromEntries(expected.map(role => [role, observed.consumed[role]])) };
}

async function snapshotDiagnostic(source, root, name) {
  let file;
  try { file = await open(source, constants.O_RDONLY | constants.O_NOFOLLOW | constants.O_NONBLOCK); }
  catch (error) { if (error.code === 'ENOENT') return { name, state: 'not-present' }; throw error; }
  try {
    const before = await file.stat();
    if (!before.isFile() || before.nlink !== 1) throw new Error('Unsafe native diagnostic: ' + name);
    const limit = Math.min(before.size, 64 * 1024 * 1024);
    const path = 'diagnostics/' + name;
    if (limit) await pipeline(file.createReadStream({ autoClose: false, end: limit - 1 }), createWriteStream(join(root, path), { flags: 'wx', mode: 0o600 }));
    else await writeFile(join(root, path), '', { flag: 'wx', mode: 0o600 });
    const after = await file.stat();
    const reference = await describeQualificationEvidence(root, path, { singleLink: true });
    return { name, state: 'snapshot', observedBytes: before.size, changedWhileReading: before.size !== after.size || before.ctimeMs !== after.ctimeMs,
      truncated: limit !== before.size || reference.bytes !== limit, reference };
  } finally { await file.close(); }
}

async function retainDiagnostics(run, root, admission, cleanup) {
  await mkdir(join(root, 'diagnostics'), { mode: 0o700 });
  const journals = {}, snapshots = [], evidence = [], captureErrors = [];
  const save = async (source, name) => {
    try {
      const value = await snapshotDiagnostic(source, root, name);
      snapshots.push(value);
      if (value.reference?.bytes) evidence.push(value.reference);
      return value;
    } catch (error) { captureErrors.push({ name, reason: error.message }); }
  };
  for (const [role, name] of Object.entries(childJournals)) journals[role] = await save(join(run.workspace, name), name);
  const actors = join(run.workspace, 'actors');
  if (existsSync(actors)) {
    for (const entry of await readdir(actors)) {
      if (/^[a-f0-9-]{36}\.json$/.test(entry)) await save(join(actors, entry), 'actor-' + entry);
    }
  }
  for (const name of await readdir(root)) {
    if (/\.(?:terminal|manager|inspect)\.log$|\.(?:installed|exit|desktop)\.json$|^(?:gui-|jbr-graphics|jetbrains-driver).*\.log$/.test(name)) {
      await save(join(root, name), name);
    }
  }
  const name = 'exact-owner-evidence.json';
  await writeJSON(join(root, name), { schemaVersion: 1, kind: 'installer-exact-candidate-owner-evidence', owner: admission.owner,
    phaseRunId: admission.runId, candidateSha256: admission.candidateSha256, scenario: admission.scenario, cleanup, snapshots, captureErrors });
  evidence.push(await describeQualificationEvidence(root, name, { singleLink: true }));
  return { evidence, journals, captureErrors };
}

async function retainOwnerClosure(run, root, admission, retained) {
  const journals = {};
  for (const [role, name] of Object.entries(childJournals)) {
    const snapshot = retained[role];
    if (!snapshot?.reference || snapshot.changedWhileReading || snapshot.truncated) throw new Error('Incomplete actor journal: ' + name);
    const data = (await readFile(join(root, snapshot.reference.path), 'utf8')).trim().split('\n').map(line => {
      const item = JSON.parse(line);
      if (item.runId !== run.runId) throw new Error('Actor journal belongs to another coordinator');
      return JSON.stringify({ ...item, phaseRunId: admission.runId, candidateSha256: admission.candidateSha256,
        actorNonce: admission.owner.actorNonce, scenario: admission.scenario });
    }).join('\n') + '\n';
    const bound = 'exact-' + name;
    await writeFile(join(root, bound), data, { flag: 'wx', mode: 0o600 });
    journals[role] = await describeQualificationEvidence(root, bound, { singleLink: true });
  }
  const { runId, owner, candidateSha256, scenario } = admission;
  const path = 'exact-owner-closure.json';
  await writeJSON(join(root, path), { schemaVersion: 1, kind: 'installer-exact-candidate-closure', runId, owner, candidateSha256, scenario,
    confirmedClosed: true, closureMode: 'owned-groups', cancellationErrors: [], evidenceErrors: [], journals });
  return { reference: await describeQualificationEvidence(root, path, { singleLink: true }), journals };
}

/** Finish the same retained evidence boundary for a passed or failed native phase.
 * Uncertain files are preserved as snapshots, never as positive closure. */
export async function finalizeExactQualificationPhase({ run, evidenceRoot, protectedInstallation, admission, inventory, observed,
  evidence = [], error, daemonClosed, actorClosed, transportClosed, cancellationErrors, evidenceErrors, hostSmoke = false,
  disposableWorkspace, retainedCycle, transportClosure }) {
  const cleanup = { confirmedClosed: daemonClosed && actorClosed && transportClosed && !cancellationErrors.length && !evidenceErrors.length,
    closureMode: 'owned-groups', actorClosed, daemonClosed, transportClosed, cancellationErrors, evidenceErrors };
  let result, ownerClosure = null, ownerJournals = [], bound;
  try {
    await writeJSON(join(evidenceRoot, 'exact-cleanup.json'), cleanup);
    evidence.push(await describeQualificationEvidence(evidenceRoot, 'exact-cleanup.json', { singleLink: true }));
    if (disposableWorkspace && transportClosure) {
      const name = 'exact-transport-closure.json';
      await writeJSON(join(evidenceRoot, name), { schemaVersion: 1, owner: admission.owner, ...transportClosure });
      evidence.push(await describeQualificationEvidence(evidenceRoot, name, { singleLink: true }));
    }
    const diagnostics = await retainDiagnostics(run, evidenceRoot, admission, cleanup);
    evidence.push(...diagnostics.evidence);
    let hostSentinel;
    try {
      hostSentinel = { before: admission.protectedHostSha256, after: await snapshotQualificationHost(protectedInstallation) };
      if (hostSentinel.before !== hostSentinel.after) throw new Error('Protected installation changed during exact qualification');
    } catch (cause) { error ??= cause; }
    if (!error) {
      try {
        if (diagnostics.captureErrors.length) throw new Error('Exact phase diagnostic capture was incomplete');
        if (admission.scenario.id === 'native-control') {
          if (!cleanup.confirmedClosed || !observed.nativeControl) throw new Error('Native control observations have no confirmed owner closure');
          result = { transition: null, consumed: observed.nativeControl.consumed };
        } else {
          result = assessExactManualObservation({ inventory, scenario: admission.scenario, observed, cleanup });
        }
      } catch (cause) { error = cause; }
    }
    if (cleanup.confirmedClosed && !diagnostics.captureErrors.length && (!error || !hostSmoke)) {
      try {
        const retained = await retainOwnerClosure(run, evidenceRoot, admission, diagnostics.journals);
        ownerClosure = retained.reference;
        ownerJournals = Object.values(retained.journals);
      }
      catch (cause) { error ??= cause; }
    }
    if (disposableWorkspace && ownerClosure) {
      try { evidence.push(await snapshotQualificationWorkspace(disposableWorkspace, evidenceRoot)); }
      catch (cause) { error ??= cause; }
    }
    const unavailablePhase = error?.code === 'qualification-unavailable' && cleanup.confirmedClosed;
    const receipt = {
      schemaVersion: 1, kind: hostSmoke ? 'installer-exact-host-smoke' : 'installer-exact-candidate-phase', ...admission, runtime: inventory.runtime,
      finishedAt: new Date().toISOString(), outcome: unavailablePhase ? 'unavailable' : error ? 'failed' : 'passed',
      cleanup: cleanup.confirmedClosed ? 'confirmed' : 'uncertain', ownerClosure, hostSentinel: hostSentinel ?? null,
      consumed: result?.consumed ?? observed.consumed ?? {}, transition: result?.transition ?? null, evidence: [...evidence],
    };
    if (!error && !hostSmoke) {
      try { await verifyExactCandidatePhase(evidenceRoot, receipt, admission, inventory); }
      catch (cause) { error = cause; receipt.outcome = 'failed'; }
    }
    const receiptFile = hostSmoke ? 'desktop-host-smoke.json' : 'exact-receipt.json';
    await writeJSON(join(evidenceRoot, receiptFile), receipt);
    const receiptRef = await describeQualificationEvidence(evidenceRoot, receiptFile, { singleLink: true });
    evidence.push(receiptRef);
    await writeJSON(join(evidenceRoot, 'phase.json'), { schemaVersion: 1, scope: hostSmoke ? 'host-smoke' : 'guest-exact-candidate', hostSentinel,
      runId: run.runId, resultCode: error ? 1 : 0, cleanup,
      ...(!hostSmoke && { daemonLaunchAttempted: observed.daemonLaunchAttempted === true }),
      evidence: !hostSmoke && ownerClosure ? [...evidence, ownerClosure, ...ownerJournals] : evidence,
      ...(disposableWorkspace && { disposableWorkspace }), ...(retainedCycle && { retainedCycle }),
      ...(error && { failure: error.message }) });
    if (!hostSmoke) {
      run.assertOwner();
      bound = {
        schemaVersion: 1, kind: 'installer-exact-owned-phase', admission, evidenceRoot, receipt: receiptRef,
        coordinator: run.record,
        report: await describeQualificationEvidence(evidenceRoot, 'phase.json', { singleLink: true }),
      };
      await writeJSON(join(run.workspace, 'exact-phase-bound.json'), bound);
    }
  } finally { run.release({ confirmedClosed: cleanup.confirmedClosed }); }
  if (bound && ownerClosure) {
    if (!actorsClosed(run)) throw new Error('Qualification actors appeared after the coordinator drained');
    await writeJSON(join(run.workspace, 'exact-phase-released.json'), {
      schemaVersion: 1, kind: 'installer-exact-released-coordinator',
      runId: run.runId, actorsRemaining: 0, releasedAt: new Date().toISOString(),
      bound: await describeQualificationEvidence(run.workspace, 'exact-phase-bound.json', { singleLink: true }),
    });
  }
  if (error?.code === 'qualification-unavailable' && cleanup.confirmedClosed) return { code: 1, status: 'unavailable', reason: error.message, retained: true };
  if (error) throw error;
  return { code: 0 };
}

export async function runExactInstallerQualificationPhase(spec, observeEnvironment) {
  if (!spec.retainedCycle || typeof spec.admitRetainedCycle !== 'function') {
    throw new Error('Native release qualification requires a retained cycle admission');
  }
  return runExactInstallerPhase(spec, observeEnvironment, false);
}

/** The desktop checks can exercise real packages locally, with a distinct receipt that
 * the native guest qualification verifier cannot accept. */
export async function runExactInstallerHostSmoke(spec, observeEnvironment) {
  return runExactInstallerPhase(spec, observeEnvironment, true);
}

/** One exact native row. Generic test selectors cannot enter this path. */
async function runExactInstallerPhase(spec, observeEnvironment, hostSmoke) {
  const { executeQualificationTerminal, observeExactInstallation, retainExactExit, stopExactInstallation } = await import('./installer-qualification-terminal.mjs');
  const began = performance.now();
  const { candidateRoot, inventory: sealed, expectedEnvironment, scenario } = spec;
  const nativeControl = scenario?.id === 'native-control';
  if (!scenario || !['install-upgrade', 'native-control'].includes(scenario.id)
    || !['manual', 'vscode', 'jetbrains'].includes(scenario.surface) || !['bundle', 'dev'].includes(scenario.mode)
    || spec.args !== undefined || (hostSmoke && scenario.surface === 'manual')
    || (nativeControl && (scenario.surface !== 'manual' || scenario.mode !== 'bundle'))) throw new Error('Expected a registered exact installer scenario');
  const checkout = await realpath(spec.checkout), root = await realpath(spec.root);
  if (!hostSmoke && checkout !== await realpath(fileURLToPath(new URL('..', import.meta.url)))) {
    throw new Error('Native release qualification must run from the frozen candidate checkout');
  }
  const evidenceRoot = await realpath(spec.evidenceRoot);
  const inventory = await verifyCandidateInventory(candidateRoot, sealed);
  await verifyFrozenCheckout(checkout, inventory);
  await verifyNativeProducer(checkout, candidateRoot, inventory);
  const environment = await observeEnvironment(root, expectedEnvironment);
  const context = hostSmoke ? ['host'] : ['utm', 'orbstack'];
  if (environment.translation !== 'native' || !context.includes(environment.virtualization)
    || inventory.target.baseline !== expectedEnvironment.baseline || inventory.target.os !== environment.platform || inventory.target.arch !== environment.kernelArchitecture) {
    throw new Error('Exact installer observation requires the measured target and execution context');
  }
  const executable = await describeQualificationEvidence(dirname(process.execPath), 'node', { singleLink: true });
  if (executable.sha256 !== inventory.artifacts.runtimeExecutable.sha256 || executable.bytes !== inventory.artifacts.runtimeExecutable.bytes) {
    throw new Error('Qualification coordinator executable differs from the sealed runtime');
  }
  const npm = (await command(process.execPath, [npmEntrypoint(process.env), '--version'], { timeout: 30_000 })).stdout.trim();
  const policy = operationTimeBudgets();
  let desktop, native;
  if (scenario.surface !== 'manual') {
    if (!hostSmoke) {
      const unavailable = unavailableExactIdeMedia(inventory, scenario);
      if (unavailable) return unavailable;
    }
    desktop = await import('./installer-exact-desktop.mjs');
    try { native = await desktop.exactDesktopHost(scenario.surface, spec.ide, inventory.target); }
    catch (cause) {
      if (cause.code === 'qualification-unavailable') return { code: 1, status: 'unavailable', reason: cause.message, retained: false };
      throw cause;
    }
  }
  let java;
  if (native?.java) {
    const output = await command(native.java, ['-version'], { timeout: 30_000 });
    java = { executable: native.java, version: /version "([^"]+)"/.exec(output.stderr + output.stdout)?.[1] };
  }
  const runtime = { nodeVersion: process.versions.node, npmVersion: npm, abi: process.versions.modules, sha256: inventory.artifacts.runtimeArchive.sha256 };
  const slowGuest = environment.virtualization === 'utm'
    || (environment.virtualization === 'orbstack' && expectedEnvironment.profile === 'slow-vm');
  const budgets = slowGuest ? policy.coordinator : policy.qualification;
  // An interactive install spans runtime setup, payload preparation and readiness.
  const interactiveBudgetMs = slowGuest ? policy.qualification.fileMs : budgets.fileMs;
  const phaseRoot = dirname(spec.installation.home), home = join(phaseRoot, 'home'), scratch = join(phaseRoot, 'scratch');
  if (spec.installation.home !== home || dirname(phaseRoot) !== root) throw new Error('Expected a dedicated qualification phase directory');
  const activeLease = join(checkout, '.insrc/tmp/test-harness/active');
  const timing = slowGuest ? {
    ...spec.supervisor, coordinator: budgets, concurrency: 1, scenariosPerFile: 1,
    remainingMs: Math.floor((spec.supervisor?.remainingMs ?? spec.supervisor?.supervisorMs) - (performance.now() - began)),
  } : undefined;
  const proof = await preflightInstallerQualification({
    root, installation: spec.installation, protectedInstallation: spec.protectedInstallation, evidenceRoot,
    expectedEnvironment, environment, runtime, expectedRuntime: { ...inventory.runtime, sha256: inventory.artifacts.runtimeArchive.sha256 },
    minimumFreeBytes: spec.minimumFreeBytes, previousActorsClosed: !existsSync(activeLease), manual: !native?.java, java,
    readVerifiedArtifacts: async () => { await verifiedCandidateContent(inventory); return Object.values(inventory.artifacts); },
    ...(timing && { slowGuestTiming: timing }),
  });
  if (proof.timing && budgets.runMs + budgets.cleanupMs + policy.manager.cleanupMs + 8 * 60_000 > proof.timing.remainingMs) {
    throw new Error('Exact phase work, drain and evidence do not fit the remaining guest supervisor allowance');
  }
  await spec.admitRetainedCycle?.();
  const run = createRun(checkout, { budgets });
  const owned = { ...run, environment: () => ({ ...run.environment(), INSRC_BUILD_CONFIRM_CLOSURE: '1' }) };
  const commands = processScope(owned);
  const admission = {
    target: inventory.target, candidateSha256: inventory.candidateSha256, runId: randomUUID(), scenario,
    environment: { ...environment, baseline: expectedEnvironment.baseline },
    owner: { coordinatorRunId: run.runId, actorNonce: randomBytes(32).toString('hex') },
    startedAt: new Date().toISOString(), deadlineAt: new Date(Date.now() + run.budgets.runMs + run.budgets.cleanupMs).toISOString(),
    protectedHostSha256: proof.hostBefore,
  };
  const evidence = [], observed = { exits: {}, terminals: {} };
  const transport = qualificationDeliveryLifetime();
  let error, disposableWorkspace, timingProof, daemonClosed = true, actorClosed = false;
  try {
    await writeJSON(join(evidenceRoot, 'exact-phase-start.json'), admission);
    if (!hostSmoke) {
      await writeJSON(join(run.workspace, 'exact-phase-start.json'), admission);
      run.assertOwner();
      await writeJSON(join(run.workspace, 'exact-phase-coordinator.json'), run.record);
    }
    await mkdir(phaseRoot, { mode: 0o700 });
    if (!hostSmoke) disposableWorkspace = await captureQualificationWorkspace(phaseRoot);
    const timingLog = 'exact-timing.json';
    await writeJSON(join(evidenceRoot, timingLog), {
      policy, coordinator: run.budgets, interactiveBudgetMs, supervisor: proof.timing ?? null, filesystem: environment.filesystem, scratch,
      workingDeadlineAt: new Date(Date.parse(admission.startedAt) + budgets.runMs).toISOString(),
    });
    evidence.push(await describeQualificationEvidence(evidenceRoot, timingLog, { singleLink: true }));
    await withQualificationDeadline(async clock => {
      clock.attach(commands);
      if (nativeControl) {
        observed.nativeControl = await executeExactNativeControl({ run: owned, commands, inventory, phaseRoot, evidenceRoot, signal: clock.signal });
        evidence.push(observed.nativeControl.evidence);
        clock.finishWork();
        return;
      }
      await mkdir(home, { mode: 0o700 });
      await mkdir(scratch, { mode: 0o700 });
      const installationId = 'qualification-' + admission.runId.slice(0, 8);
      const location = resolveInstallationLocation(installationId, { home });
      const delivery = await deliveryInputs(inventory, scenario, phaseRoot);
      const scope = { target: inventory.target, home, scratch, installationId, runId: admission.runId, ...admission.owner,
        candidateSha256: inventory.candidateSha256, scenarioId: scenario.id, mode: scenario.mode, surface: scenario.surface };
      const transitionBefore = runtimeTransition(inventory, 'predecessor', scenario.mode);
      const transitionAfter = runtimeTransition(inventory, 'successor', scenario.mode);
      const broker = await transport.open({ ...delivery, scope, assertOwner: run.assertOwner, signal: clock.signal,
        timingProfile: slowGuest ? policy.profile : 'normal', retainClosure: !hostSmoke,
        timingReleases: { predecessor: transitionBefore.releaseId, successor: transitionAfter.releaseId } });
      if (slowGuest) timingProof = { broker, scope, matched: {} };
      const tools = join(phaseRoot, 'bin');
      await mkdir(tools, { mode: 0o700 });
      const adapter = fileURLToPath(new URL('./qualification-curl.mjs', import.meta.url));
      await writeFile(join(tools, 'curl'), '#!/bin/sh\nexec ' + quote(run.runtime.executable) + ' ' + quote(adapter) + ' "$@"\n', { flag: 'wx', mode: 0o700 });
      const env = { ...owned.environment(), INSRC_HOME: home, INSRC_INSTALLATION_ID: installationId,
        INSRC_EXACT_QUALIFICATION: broker.hint, TMPDIR: scratch, TERM: 'xterm-256color',
        PATH: tools + ':' + owned.environment().PATH,
        ONNXRUNTIME_NODE_INSTALL_CUDA: process.env.ONNXRUNTIME_NODE_INSTALL_CUDA ?? 'skip' };
      const launcherRole = inventory.artifacts.launcher;
      const launcher = join(delivery.root, launcherRole.path);
      const shared = { run: owned, scope: commands, location, env, evidenceRoot, hostSmoke, mode: scenario.mode, source: inventory.source,
        target: inventory.target, signal: clock.signal, launcher, interactiveBudgetMs, installOllama: spec.installOllama === true };
      const ide = desktop && await desktop.createExactDesktopDriver({ run: owned, commands, inventory, scenario, native, phaseRoot, hostSmoke,
        location, env, evidenceRoot, interactiveBudgetMs, installOllama: shared.installOllama });
      async function collectLiveTiming(endpoint) {
        const timing = timingProof && { witness: observed[endpoint], installationId, policy, signal: clock.signal };
        try {
          const matched = endpoint === 'predecessor' ? await advanceExactPredecessor(broker, timing)
            : timing && await retainExactDaemonTiming({ ...timing, broker, endpoint });
          if (timingProof && matched) timingProof.matched[endpoint] = matched;
        } catch (cause) {
          if (timingProof && !clock.signal.aborted) {
            try {
              evidence.push(...await stopExactInstallation({ ...shared, observed: observed[endpoint], operationId: 'timing-proof-stop' }));
              daemonClosed = true;
            } catch (cleanup) { throw new AggregateError([cause, cleanup], cause.message + '. Exact timing failure cleanup was unconfirmed'); }
          }
          throw cause;
        }
      }
      async function execute(endpoint, expected) {
        if (ide) return ide.launch(endpoint, expected, transitionBefore);
        const operationId = endpoint === 'predecessor' ? 'initial-install' : 'selected-upgrade';
        return { operationId, evidence: await executeQualificationTerminal({ ...shared, operationId, upgrade: endpoint === 'successor' }) };
      }
      if (scenario.mode === 'dev') await advanceDevSource(root, inventory, 'predecessor');
      const availableBefore = await statfs(home);
      const installStarted = performance.now();
      daemonClosed = false;
      observed.daemonLaunchAttempted = true;
      const first = await execute('predecessor', transitionBefore);
      const installTerminalMs = Math.round(performance.now() - installStarted);
      observed.terminals.predecessor = first.evidence;
      evidence.push(observed.terminals.predecessor);
      observed.predecessor = await observeExactInstallation({ ...shared, operationId: first.operationId, expected: transitionBefore });
      if (first.instanceId && first.instanceId !== observed.predecessor.instanceId) throw new Error('Packaged IDE observed a different predecessor instance');
      evidence.push(...observed.predecessor.evidence);
      await collectLiveTiming('predecessor');
      if (scenario.mode === 'dev') await advanceDevSource(root, inventory, 'successor');
      const upgradeStarted = performance.now();
      const second = await execute('successor', transitionAfter);
      const upgradeTerminalMs = Math.round(performance.now() - upgradeStarted);
      observed.terminals.successor = second.evidence;
      evidence.push(observed.terminals.successor);
      observed.successor = await observeExactInstallation({ ...shared, operationId: second.operationId,
        expected: transitionAfter, predecessorId: observed.predecessor.releaseId });
      if (second.instanceId && second.instanceId !== observed.successor.instanceId) throw new Error('Packaged IDE observed a different successor instance');
      if (scenario.mode === 'dev' && !observed.successor.versionDirectory) throw new Error('Exact dev successor was not built in its timestamped version');
      evidence.push(...observed.successor.evidence);
      observed.exits.predecessor = await retainExactExit(location, second.operationId, observed.predecessor.instanceId, evidenceRoot, { hostSmoke });
      evidence.push(observed.exits.predecessor);
      await collectLiveTiming('successor');
      const stopStarted = performance.now();
      const [stopLog, successorExit] = await stopExactInstallation({ ...shared, observed: observed.successor, operationId: 'final-stop' });
      const stopMs = Math.round(performance.now() - stopStarted);
      daemonClosed = true;
      observed.exits.successor = successorExit;
      evidence.push(stopLog, successorExit);
      if (scenario.mode === 'dev' && observed.successor.versionDirectory) {
        const availableAfter = await statfs(home), name = 'exact-dev-transition-timing.json';
        await writeJSON(join(evidenceRoot, name), { installTerminalMs, upgradeTerminalMs, stopMs, interactiveBudgetMs,
          freeBytesBefore: availableBefore.bsize * availableBefore.bavail, freeBytesAfter: availableAfter.bsize * availableAfter.bavail,
          predecessor: observed.predecessor.versionDirectory ?? null, successor: observed.successor.versionDirectory });
        evidence.push(await describeQualificationEvidence(evidenceRoot, name, { singleLink: true }));
      }
      const transferred = await broker.observe();
      if (transferred.errors.length) throw new Error('Exact private delivery recorded a failed transfer');
      if (slowGuest) {
        const requested = transferred.timing;
        for (const endpoint of ['predecessor', 'successor']) {
          const roles = ['terminal', 'manager', 'lifetime-wrapper', 'daemon'];
          if (scenario.mode === 'dev') roles.push('dev-preparation');
          if (!roles.every(role => requested.some(item => item.role === role && item.endpoint === endpoint && item.profile === policy.profile))) {
            throw new Error('Exact slow guest qualification lacks an admitted nested timing profile for ' + endpoint);
          }
        }
      }
      if (ide && !isDeepStrictEqual(transferred.authorizedIde, delivery.ideScripts)) {
        throw new Error('The desktop adapters did not authorize both exact packaged scripts');
      }
      if (ide) {
        // A verified predecessor can populate the same content-addressed
        // bootstrap cache. Both scripts recheck cached control bytes at launch.
        for (const [role, predecessorRole] of [['bootstrap', 'predecessor-bootstrap'], ['nativeBinding', 'predecessor-native']]) {
          const cached = transferred.consumed[predecessorRole], exact = inventory.artifacts[role];
          if (!transferred.consumed[role] && cached?.sha256 === exact.sha256 && cached.bytes === exact.bytes) {
            transferred.consumed[role] = cached;
          }
        }
      }
      const launcherBytes = await describeQualificationEvidence(delivery.root, launcherRole.path, { singleLink: true });
      observed.consumed = { ...transferred.consumed, launcher: { bytes: launcherBytes.bytes, sha256: launcherBytes.sha256 },
        runtimeExecutable: { bytes: observed.successor.runtime.bytes, sha256: observed.successor.runtime.sha256 },
        ...(ide && { [first.role]: first.package, [second.role]: second.package }) };
      clock.finishWork();
    }, { budgetMs: run.budgets.runMs });
  } catch (cause) { error = cause; }
  finally {
    run.transition('draining');
    try { await transport.close(); } catch (cause) { error ??= cause; }
    try { actorClosed = await commands.drain(); } catch (cause) { error ??= cause; }
    if (timingProof) {
      try {
        const name = 'exact-private-child-timing.json';
        const { timing: requested, daemonTiming: observations, errors } = await timingProof.broker.observe();
        await writeJSON(join(evidenceRoot, name), { scope: timingProof.scope, requested, observations, matched: timingProof.matched, errors });
        evidence.push(await describeQualificationEvidence(evidenceRoot, name, { singleLink: true }));
      } catch (cause) { error ??= cause; }
    }
  }
  return finalizeExactQualificationPhase({ run, evidenceRoot, protectedInstallation: spec.protectedInstallation, admission,
    inventory, observed, evidence, error, daemonClosed, actorClosed, transportClosed: transport.confirmedClosed,
    cancellationErrors: commands.cancellationErrors, evidenceErrors: commands.evidenceErrors, hostSmoke, disposableWorkspace,
    retainedCycle: spec.retainedCycle, transportClosure: transport.closure });
}
