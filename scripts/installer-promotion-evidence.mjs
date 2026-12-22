import { join } from 'node:path';
import { readdir, realpath } from 'node:fs/promises';
import { isDeepStrictEqual } from 'node:util';
import { BUNDLE_LIMITS } from '../out/installer/release-descriptor.js';
import { installationCoverage, qualificationScenario } from '../src/installer/qualification-scenarios.mjs';
import { parseTapRun, resultOfTitle } from '../out/daemon/steps/build-step/tap-results.js';
import { parseInstaller, parseManagerRequest } from '../out/installer/schemas.js';
import { describeQualificationEvidence, verifyPhaseClosure } from './installer-qualification-evidence.mjs';
import { verifyExactCandidatePhase } from './installer-qualification-candidate.mjs';
import { verifyRetainedShutdownExit } from './installer-qualification-terminal.mjs';

const uuid = /^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/;
const phasesDir = '.insrc/tmp/test-harness/runs';
const witnessed = new WeakMap();

export async function readPromotionRecord(root, name) {
  let value;
  const reference = await describeQualificationEvidence(root, name, { singleLink: true,
    inspect: { maximumBytes: BUNDLE_LIMITS.descriptorBytes, read(bytes) { value = JSON.parse(bytes); } },
  });
  return { value, reference };
}

async function verifyRetainedDaemonExit(root, receipt, releaseId, operationId, installation) {
  const inspectionName = releaseId + '.inspect.log';
  let observation;
  const inspectionReference = await describeQualificationEvidence(root, inspectionName, {
    singleLink: true,
    inspect: { maximumBytes: BUNDLE_LIMITS.descriptorBytes, read(bytes) {
      const frame = bytes.toString('utf8').trim().split('\n').findLast(line => line.startsWith('{'));
      observation = parseInstaller('installationInspection', frame && JSON.parse(frame));
    } },
  });
  if (!receipt.evidence.some(item => isDeepStrictEqual(item, inspectionReference))
    || observation.status !== 'ready' || observation.installationId !== installation.installationId
    || observation.daemon?.releaseId !== releaseId || observation.selected?.releaseId !== releaseId
    || !isDeepStrictEqual(observation.daemon.endpoint, installation.daemonEndpoint)
    || !isDeepStrictEqual(observation.selected.endpoint, installation.daemonEndpoint)) {
    throw new Error('Retained exit receipt has no exact daemon observation: ' + operationId);
  }
  const name = operationId + '.exit.json';
  const { value, reference } = await readPromotionRecord(root, name);
  if (!receipt.evidence.some(item => isDeepStrictEqual(item, reference))) throw new Error('Invalid retained daemon exit receipt: ' + operationId);
  const request = { operationId, mode: 'graceful', expectedInstanceId: observation.daemon.instanceId,
    completionEndpoint: installation.daemonEndpoint.address };
  try { verifyRetainedShutdownExit(value, request); }
  catch (cause) { throw new Error('Retained exit receipt does not confirm exact daemon closure: ' + operationId, { cause }); }
}

export async function verifyRawNativeEvidence(root, receipt, { verifyShutdown = false, installation } = {}) {
  const scenario = receipt.scenario;
  const contains = name => receipt.evidence.some(reference => reference.path === name);
  if (scenario.id === 'native-control') {
    const name = 'native-control.inspect.log';
    if (!contains(name)) throw new Error('Missing exact native control probe output');
    let tap;
    const actual = await describeQualificationEvidence(root, name, { singleLink: true,
      inspect: { maximumBytes: BUNDLE_LIMITS.descriptorBytes, read(bytes) { tap = parseTapRun(bytes.toString('utf8')); } },
    });
    if (!isDeepStrictEqual(actual, receipt.evidence.find(file => file.path === name))) throw new Error('Exact native probe output changed');
    for (const title of ['OS lock excludes another writer and releases on owned fixture self exit',
      'atomic replacement crash points preserve one valid snapshot']) {
      if (resultOfTitle(tap, title) !== 'pass') throw new Error('Exact native control probe did not pass: ' + title);
    }
    return;
  }
  if (scenario.surface === 'manual') {
    if (!contains('initial-install.terminal.log') || !contains('selected-upgrade.terminal.log')) throw new Error('Missing exact manual terminal output');
  } else {
    const priorRole = scenario.surface === 'vscode' ? 'predecessorVscode' : 'predecessorJetbrains';
    for (const [phase, endpoint, role] of [['install', 'predecessor', priorRole], ['upgrade', 'successor', scenario.surface]]) {
      const name = scenario.surface + '-' + phase + '.desktop.json';
      if (!contains(name)) throw new Error('Missing exact packaged desktop observation');
      const { value } = await readPromotionRecord(root, name);
      const expected = receipt.consumed[role], observed = value.selected?.releaseId ?? value.releaseId;
      if (value.ok !== true || value.consent !== true || value.sawTui !== true || typeof value.terminal !== 'string'
        || observed !== receipt.transition[endpoint].releaseId || value.archive?.sha256 !== expected.sha256
        || value.archive?.bytes !== expected.bytes) throw new Error('Packaged desktop observation does not match the live phase');
    }
  }
  if (!contains('final-stop.exit.json') || !contains(receipt.transition.predecessor.releaseId + '.installed.json')
    || !contains(receipt.transition.successor.releaseId + '.installed.json') || !receipt.evidence.some(file =>
      file.path.endsWith('.exit.json') && !file.path.includes('/') && file.path !== 'final-stop.exit.json')) {
    throw new Error('Missing exact installed or graceful exit observations');
  }
  const intent = await verifyUpgradeIntent(root, receipt, receipt.transition, { verifyReference: verifyShutdown });
  if (verifyShutdown) await verifyScenarioShutdown(root, receipt, receipt.transition, intent, installation);
}

async function verifyUpgradeIntent(root, receipt, transition, { verifyReference }) {
  const intentName = transition.successor.releaseId + '.upgrade-intent.json';
  const expected = receipt.evidence.find(item => item.path === intentName);
  if (!expected) throw new Error('Missing exact accepted upgrade intent');
  const { value, reference } = await readPromotionRecord(root, intentName);
  if (verifyReference && !isDeepStrictEqual(expected, reference)) throw new Error('Missing exact accepted upgrade intent');
  const intent = parseManagerRequest(value.intent);
  if (intent.action !== 'upgrade' || value.result?.operationId !== intent.operationId || value.result.phase !== 'ready'
    || value.result.errorCode || value.result.predecessorId !== transition.predecessor.releaseId
    || value.result.candidateId !== transition.successor.releaseId
    || !receipt.evidence.some(item => item.path === intent.operationId + '.exit.json')) {
    throw new Error('Retained upgrade intent does not bind the exact installed transition and graceful exit');
  }
  return intent;
}

async function verifyScenarioShutdown(root, receipt, transition, intent, installation) {
  if (!installation || intent.installationId !== installation.installationId) {
    throw new Error('Retained shutdown intent differs from the admitted installation');
  }
  await verifyRetainedDaemonExit(root, receipt, transition.predecessor.releaseId, intent.operationId, installation);
  await verifyRetainedDaemonExit(root, receipt, transition.successor.releaseId, 'final-stop', installation);
}

export async function verifyFailedScenarioShutdown(root, receipt, transition, attempted, installation) {
  if (!transition) return;
  const hasDaemonEvidence = receipt.evidence.some(item => /(?:\.inspect\.log|\.exit\.json|\.upgrade-intent\.json|\.terminal\.log)$/.test(item.path));
  if (attempted === false && !hasDaemonEvidence) return;
  if (attempted !== true && !hasDaemonEvidence) throw new Error('Failed qualification has no retained daemon launch decision');
  const intent = await verifyUpgradeIntent(root, receipt, transition, { verifyReference: true });
  await verifyScenarioShutdown(root, receipt, transition, intent, installation);
}

async function readJournal(root, path) {
  let records;
  const reference = await describeQualificationEvidence(root, path, { singleLink: true,
    inspect: { maximumBytes: BUNDLE_LIMITS.descriptorBytes, read(bytes) {
      records = bytes.toString('utf8').trimEnd().split('\n').map(line => JSON.parse(line));
    } },
  });
  return { records, reference };
}

async function verifyCoordinatorActors(coordinator, directory, receipt, snapshots) {
  const actors = join(coordinator, 'actors');
  if (await realpath(actors) !== actors || (await readdir(actors)).length) throw new Error('Retained coordinator still has admitted actor markers');
  const { value: closure, reference: closureRef } = await readPromotionRecord(directory, receipt.ownerClosure.path);
  if (!isDeepStrictEqual(closureRef, receipt.ownerClosure)) throw new Error('Exact actor closure changed');
  const identity = { phaseRunId: receipt.runId, candidateSha256: receipt.candidateSha256,
    actorNonce: receipt.owner.actorNonce, scenario: receipt.scenario };
  const rawNames = { admissions: 'child-admissions.jsonl', closes: 'child-results.jsonl', disposals: 'child-disposals.jsonl' };
  for (const [role, name] of Object.entries(rawNames)) {
    const snapshot = snapshots.find(item => item.name === name);
    const raw = await readJournal(coordinator, name);
    if (snapshot?.state !== 'snapshot' || snapshot.changedWhileReading || snapshot.truncated
      || !isDeepStrictEqual(snapshot.reference, { ...raw.reference, path: 'diagnostics/' + name })) {
      throw new Error('Raw coordinator actor records differ: ' + name);
    }
    const bound = await readJournal(directory, closure.journals[role].path);
    if (!isDeepStrictEqual(bound.reference, closure.journals[role])
      || !isDeepStrictEqual(bound.records, raw.records.map(item => ({ ...item, ...identity })))) {
      throw new Error('Bound actor records differ from the admitted coordinator: ' + name);
    }
    if (role === 'closes' && receipt.scenario.id === 'native-control') {
      const log = join(directory, 'native-control.inspect.log');
      const probes = raw.records.filter(row => row.log === log);
      if (probes.length !== 1 || probes[0].code !== 0 || probes[0].signal !== null
        || probes[0].timedOut !== false || probes[0].launchError !== null) {
        throw new Error('Native control output has no successful retained child result');
      }
    }
  }
}

async function verifyRetainedPhase(run, inventory, key, directory) {
  if (typeof directory !== 'string' || await realpath(directory) !== directory) throw new Error('Expected an owner-controlled qualification evidence directory');
  const { report, phase } = await verifyPhaseClosure(directory);
  if (report.scope !== 'guest-exact-candidate' || report.resultCode !== 0 || !uuid.test(report.runId)
    || report.cleanup.transportClosed !== true || report.cleanup.actorClosed !== true || report.cleanup.daemonClosed !== true) {
    throw new Error('Production promotion requires a passed exact guest phase and owned closure');
  }
  const { value: input, reference } = await readPromotionRecord(directory, 'exact-receipt.json');
  if (input.candidateSha256 !== inventory.candidateSha256 || !isDeepStrictEqual(input.target, inventory.target)) {
    throw new Error('Promotion contains mixed candidate or target receipts');
  }
  if (!isDeepStrictEqual(input.scenario, qualificationScenario(key)) || !report.evidence.some(item => isDeepStrictEqual(item, reference))) {
    throw new Error('Exact receipt was not retained in its registered phase report');
  }
  const coordinator = join(run.root, phasesDir, report.runId);
  if (await realpath(coordinator) !== coordinator) throw new Error('Qualified coordinator journal is aliased');
  const [{ value: bound, reference: boundRef }, { value: admission }, { value: retainedAdmission },
    { value: ownerEvidence }, { value: prepared }, { value: released }] = await Promise.all([
    readPromotionRecord(coordinator, 'exact-phase-bound.json'),
    readPromotionRecord(coordinator, 'exact-phase-start.json'),
    readPromotionRecord(directory, 'exact-phase-start.json'),
    readPromotionRecord(directory, 'exact-owner-evidence.json'),
    readPromotionRecord(coordinator, 'exact-phase-coordinator.json'),
    readPromotionRecord(coordinator, 'exact-phase-released.json'),
  ]);
  if (bound.kind !== 'installer-exact-owned-phase' || bound.schemaVersion !== 1 || bound.evidenceRoot !== directory
    || !isDeepStrictEqual(bound.report, phase) || !isDeepStrictEqual(bound.receipt, reference)
    || !isDeepStrictEqual(bound.admission, admission) || !isDeepStrictEqual(retainedAdmission, admission)
    || admission.owner?.coordinatorRunId !== report.runId || !isDeepStrictEqual(admission.scenario, qualificationScenario(key))
    || ownerEvidence.kind !== 'installer-exact-candidate-owner-evidence' || ownerEvidence.phaseRunId !== admission.runId
    || ownerEvidence.candidateSha256 !== admission.candidateSha256 || !isDeepStrictEqual(ownerEvidence.owner, admission.owner)
    || !isDeepStrictEqual(ownerEvidence.scenario, admission.scenario)
    || !isDeepStrictEqual(ownerEvidence.cleanup, report.cleanup) || ownerEvidence.captureErrors.length
    || !isDeepStrictEqual(report.hostSentinel, input.hostSentinel)) {
    throw new Error('Exact phase does not match the retained coordinator admission and scope');
  }
  if (prepared.version !== 1 || prepared.phase !== 'preparing' || prepared.runId !== report.runId
    || prepared.canonicalRoot !== run.root || prepared.workspace !== coordinator || prepared.mode !== 'test'
    || prepared.runtimeVersion !== 'v' + inventory.runtime.nodeVersion
    || !isDeepStrictEqual(bound.coordinator, { ...prepared, phase: 'draining' })
    || released.schemaVersion !== 1 || released.kind !== 'installer-exact-released-coordinator'
    || released.runId !== report.runId || released.actorsRemaining !== 0 || !isDeepStrictEqual(released.bound, boundRef)
    || !(Date.parse(input.finishedAt) <= Date.parse(released.releasedAt))) {
    throw new Error('Exact coordinator did not retain its preparing, draining and released lifecycle');
  }
  const receipt = await verifyExactCandidatePhase(directory, input, admission, inventory);
  await verifyCoordinatorActors(coordinator, directory, receipt, ownerEvidence.snapshots);
  await verifyRawNativeEvidence(directory, receipt);
  run.assertOwner();
  return { reference, phase, coordinator: report.runId, runId: receipt.runId };
}

/** Only the borrowed evidence from this live native writer can reach export. */
export async function verifyPromotionEvidence(run, inventory, paths) {
  run.assertOwner();
  if (!paths || Object.keys(paths).length !== installationCoverage.length || !installationCoverage.every(key => Object.hasOwn(paths, key))) {
    throw new Error('Promotion is missing required exact installer qualification rows');
  }
  const phaseFiles = {};
  const identities = new Set();
  const directories = new Set();
  for (const key of installationCoverage) {
    if (directories.has(paths[key])) throw new Error('Promotion reused a qualification evidence directory');
    directories.add(paths[key]);
    const phase = await verifyRetainedPhase(run, inventory, key, paths[key]);
    if (identities.has(phase.runId) || identities.has(phase.coordinator)) throw new Error('Promotion reused a qualification owner');
    identities.add(phase.runId);
    identities.add(phase.coordinator);
    phaseFiles[key] = phase;
  }
  const proof = Object.freeze({ phases: Object.freeze(Object.fromEntries(installationCoverage.map(key => [key, phaseFiles[key].reference.sha256]))) });
  witnessed.set(proof, { runId: run.runId, inventory });
  return proof;
}

export function assertPromotionEvidence(run, inventory, proof) {
  run?.assertOwner();
  const retained = witnessed.get(proof);
  if (!retained || retained.runId !== run?.runId || retained.inventory !== inventory
    || !['preparing', 'mutating'].includes(run.record.phase)) throw new Error('Publication requires verified exact native evidence and an active writer');
}
