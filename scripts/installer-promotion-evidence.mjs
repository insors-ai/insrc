import { join } from 'node:path';
import { realpath } from 'node:fs/promises';
import { isDeepStrictEqual } from 'node:util';
import { BUNDLE_LIMITS } from '../out/installer/release-descriptor.js';
import { installationCoverage } from '../out/installer/release-publication.js';
import { parseTapRun, resultOfTitle } from '../out/daemon/steps/build-step/tap-results.js';
import { describeQualificationEvidence } from './installer-qualification-evidence.mjs';
import { verifyExactCandidatePhase } from './installer-qualification-candidate.mjs';
import { verifyPhaseClosure } from './run-installer-qualification-cycle.mjs';

const uuid = /^[a-f0-9-]{36}$/;
const phasesDir = '.insrc/tmp/test-harness/runs';
const witnessed = new WeakMap();

export async function readPromotionRecord(root, name) {
  let value;
  const reference = await describeQualificationEvidence(root, name, { singleLink: true,
    inspect: { maximumBytes: BUNDLE_LIMITS.descriptorBytes, read(bytes) { value = JSON.parse(bytes); } },
  });
  return { value, reference };
}

function requiredScenario(key) {
  if (key === 'native-control') return { id: key, mode: 'bundle', surface: 'manual' };
  const [surface, mode] = key.split('-');
  return { id: 'install-upgrade', mode, surface };
}

async function verifyRawNativeEvidence(root, receipt) {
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
}

async function verifyRetainedPhase(run, inventory, key, directory) {
  if (typeof directory !== 'string' || await realpath(directory) !== directory) throw new Error('Expected an owner-controlled qualification evidence directory');
  const { report, phase } = await verifyPhaseClosure(directory);
  if (report.scope !== 'guest-exact-candidate' || report.resultCode !== 0 || !uuid.test(report.runId)
    || report.cleanup.transportClosed !== true || report.cleanup.actorClosed !== true || report.cleanup.daemonClosed !== true) {
    throw new Error('Production promotion requires a passed exact guest phase and owned closure');
  }
  const coordinator = join(run.root, phasesDir, report.runId);
  if (await realpath(coordinator) !== coordinator) throw new Error('Qualified coordinator journal is aliased');
  const [{ value: bound }, { value: admission }, { value: retainedAdmission }, { value: input, reference }, { value: ownerEvidence }] = await Promise.all([
    readPromotionRecord(coordinator, 'exact-phase-bound.json'),
    readPromotionRecord(coordinator, 'exact-phase-start.json'),
    readPromotionRecord(directory, 'exact-phase-start.json'),
    readPromotionRecord(directory, 'exact-receipt.json'),
    readPromotionRecord(directory, 'exact-owner-evidence.json'),
  ]);
  if (bound.kind !== 'installer-exact-owned-phase' || bound.schemaVersion !== 1 || bound.evidenceRoot !== directory
    || !isDeepStrictEqual(bound.report, phase) || !isDeepStrictEqual(bound.receipt, reference)
    || !isDeepStrictEqual(bound.admission, admission) || !isDeepStrictEqual(retainedAdmission, admission)
    || admission.owner?.coordinatorRunId !== report.runId || !isDeepStrictEqual(admission.scenario, requiredScenario(key))
    || ownerEvidence.kind !== 'installer-exact-candidate-owner-evidence' || ownerEvidence.phaseRunId !== admission.runId
    || ownerEvidence.candidateSha256 !== admission.candidateSha256 || !isDeepStrictEqual(ownerEvidence.owner, admission.owner)
    || !isDeepStrictEqual(ownerEvidence.cleanup, report.cleanup) || ownerEvidence.captureErrors.length) {
    throw new Error('Exact phase does not match the retained coordinator admission and scope');
  }
  for (const name of ['child-admissions.jsonl', 'child-results.jsonl', 'child-disposals.jsonl']) {
    const snapshot = ownerEvidence.snapshots.find(item => item.name === name);
    const actual = await describeQualificationEvidence(coordinator, name, { singleLink: true });
    if (snapshot?.state !== 'snapshot' || snapshot.changedWhileReading || snapshot.truncated
      || !isDeepStrictEqual(snapshot.reference, { ...actual, path: 'diagnostics/' + name })) throw new Error('Raw coordinator actor records differ: ' + name);
  }
  const receipt = await verifyExactCandidatePhase(directory, input, admission, inventory);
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
  for (const key of installationCoverage) {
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
