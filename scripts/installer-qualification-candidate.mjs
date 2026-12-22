import { lstat, realpath } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { isDeepStrictEqual } from 'node:util';
import Ajv from 'ajv';
import { createDevSourceOffer, parseDevDelivery } from '../out/installer/dev.js';
import { BUNDLE_LIMITS, canonicalJson, digest } from '../out/installer/release-descriptor.js';
import { privateRuntimeIdentity, runtimePolicy, runtimeProfile } from '../out/installer/runtime-policy.js';
import { parseReleaseManifest } from '../out/installer/schemas.js';
import { describeQualificationEvidence, sameQualificationFile } from './installer-qualification-evidence.mjs';
import { assertNativeBindingHeader, readInstallerIdeControls, verifyInstallerBundle } from './installer-qualification-archives.mjs';

const label = { type: 'string', minLength: 1, maxLength: 1024, pattern: '^[^\\u0000-\\u001f\\u007f]+$' };
const token = { type: 'string', pattern: '^[A-Za-z0-9][A-Za-z0-9._-]{0,127}$' };
const sha256 = { type: 'string', pattern: '^[a-f0-9]{64}$' };
const commit = { type: 'string', pattern: '^(?:[a-f0-9]{40}|[a-f0-9]{64})$' };
const bytes = { type: 'integer', minimum: 1, maximum: Number.MAX_SAFE_INTEGER };
const record = (properties, required = Object.keys(properties)) => ({
  type: 'object', properties, required, additionalProperties: false,
});
const target = record({ os: { enum: ['darwin', 'linux'] }, arch: { enum: ['arm64', 'x64'] }, baseline: token });
const file = record({ path: label, bytes, sha256 });
const release = record({ releaseId: token, sourceCommit: commit });
const runtime = record({
  nodeVersion: { const: runtimePolicy.nodeVersion }, npmVersion: { const: runtimePolicy.npmVersion }, abi: { const: '127' },
});
const timestamp = { type: 'string', pattern: '^\\d{4}-\\d{2}-\\d{2}T\\d{2}:\\d{2}:\\d{2}(?:\\.\\d{3})?Z$' };
const ideVersions = record({ predecessor: token, successor: token }, ['successor']);
const ideRoles = new Map([
  ['vscode', ['vscode', 'successor']], ['predecessorVscode', ['vscode', 'predecessor']],
  ['jetbrains', ['jetbrains', 'successor']], ['predecessorJetbrains', ['jetbrains', 'predecessor']],
]);
const requiredRoles = [
  'predecessorBundle', 'successorBundle', 'predecessorManifest', 'successorManifest',
  'launcher', 'bootstrap', 'nativeBinding', 'runtimeArchive', 'runtimeExecutable', 'vscode', 'jetbrains',
];
const optionalRoles = ['predecessorVscode', 'predecessorJetbrains'];
const roles = [...requiredRoles, ...optionalRoles];
const candidate = {
  schemaVersion: { const: 1 }, kind: { const: 'installer-qualification-candidate' }, target,
  source: record({ repository: label, branch: label }),
  predecessor: release, successor: release,
  runtime,
  ide: record({ vscode: ideVersions, jetbrains: ideVersions }),
  artifacts: record(Object.fromEntries(roles.map(role => [role, file])), requiredRoles),
};
const scenario = record({
  id: { enum: ['install-upgrade', 'native-control'] },
  mode: { enum: ['bundle', 'dev'] },
  surface: { enum: ['manual', 'vscode', 'jetbrains'] },
});
const environment = record({
  platform: { enum: ['darwin', 'linux'] }, osVersion: label, kernelVersion: label, baseline: token,
  processArchitecture: { enum: ['arm64', 'x64'] }, kernelArchitecture: { enum: ['arm64', 'x64'] },
  virtualization: { enum: ['utm', 'orbstack'] }, translation: { const: 'native' }, filesystem: label,
  profile: { enum: ['normal', 'slow-vm'] },
});
const owner = record({ coordinatorRunId: token, actorNonce: sha256 });
const admission = {
  target, candidateSha256: sha256, runId: token, scenario, environment, owner, startedAt: timestamp, deadlineAt: timestamp,
  protectedHostSha256: sha256,
};
const transition = record({
  predecessor: release, successor: release,
});
const ajv = new Ajv({ strict: true, ownProperties: true });
const validCandidate = ajv.compile(record(candidate));
const validSealed = ajv.compile(record({ ...candidate, candidateSha256: sha256 }));
const validAdmission = ajv.compile(record(admission));
const validReceipt = ajv.compile(record({
  schemaVersion: { const: 1 }, kind: { const: 'installer-exact-candidate-phase' },
  ...admission, runtime, finishedAt: timestamp, outcome: { enum: ['passed', 'failed', 'unavailable', 'deferred'] },
  cleanup: { enum: ['confirmed', 'uncertain', 'not-run'] },
  ownerClosure: { anyOf: [file, { type: 'null' }] },
  hostSentinel: record({ before: sha256, after: sha256 }),
  consumed: record(Object.fromEntries(roles.map(role => [role, record({ bytes, sha256 })])), []),
  transition: { anyOf: [transition, { type: 'null' }] },
  evidence: { type: 'array', maxItems: 64, items: file },
}));
const validClosure = ajv.compile(record({
  schemaVersion: { const: 1 }, kind: { const: 'installer-exact-candidate-closure' }, runId: token, candidateSha256: sha256, scenario, owner,
  confirmedClosed: { const: true }, closureMode: { const: 'owned-groups' }, cancellationErrors: { const: [] }, evidenceErrors: { const: [] },
  journals: record({ admissions: file, closes: file, disposals: file }),
}));
const verifiedInventories = new WeakMap();

function checkSchema(validator, value, name) {
  if (!validator(value)) throw new Error(`Invalid ${name}: ${ajv.errorsText(validator.errors)}`);
}

function checkRelativePaths(files) {
  const unique = new Set();
  for (const { path } of files) {
    const canonical = path.normalize('NFC').toLowerCase();
    if (/[\\:\u0000-\u001f\u007f]/.test(path) || path.split('/').some(part => !part || part === '.' || part === '..')
      || unique.has(canonical)) throw new Error(`Invalid, duplicate or aliased qualification path: ${path}`);
    unique.add(canonical);
  }
}

function candidateIdentity(input) {
  if (input.predecessor.releaseId === input.successor.releaseId || input.predecessor.sourceCommit === input.successor.sourceCommit) {
    throw new Error('Qualification requires distinct predecessor and successor identities');
  }
  const { artifacts } = input;
  const profile = runtimeProfile(input.target);
  if (artifacts.runtimeArchive.sha256 !== privateRuntimeIdentity(input.target).sha256
    || artifacts.runtimeArchive.bytes !== profile.archiveBytes || artifacts.runtimeExecutable.sha256 !== profile.nodeSha256) {
    throw new Error('Candidate runtime artifacts differ from the pinned target');
  }
  parseDevDelivery({ mode: 'dev', ...input.source });
  if ([artifacts.predecessorBundle, artifacts.successorBundle].some(archive => archive.bytes > BUNDLE_LIMITS.compressed)) {
    throw new Error('Candidate archive exceeds its release size limit');
  }
  if (artifacts.predecessorBundle.sha256 === artifacts.successorBundle.sha256
    || artifacts.predecessorManifest.sha256 === artifacts.successorManifest.sha256) {
    throw new Error('Qualification predecessor and successor content must be distinct');
  }
  for (const [ide, predecessorRole] of [['vscode', 'predecessorVscode'], ['jetbrains', 'predecessorJetbrains']]) {
    const { predecessor, successor } = input.ide[ide];
    if (Boolean(predecessor) !== Object.hasOwn(artifacts, predecessorRole) || predecessor === successor
      || (predecessor && artifacts[predecessorRole].sha256 === artifacts[ide].sha256)) {
      throw new Error(`Candidate ${ide} upgrade identities and artifacts must agree and be distinct`);
    }
  }
  checkRelativePaths(Object.values(artifacts));
  return digest(canonicalJson({
    ...input,
    artifacts: Object.fromEntries(Object.entries(artifacts).map(([role, { bytes, sha256 }]) => [role, { bytes, sha256 }])),
  }));
}

/** Compute the portable identity. The writer must independently verify the referenced files before sealing. */
export function createCandidateInventory(input) {
  checkSchema(validCandidate, input, 'private candidate inventory');
  return { ...structuredClone(input), candidateSha256: candidateIdentity(input) };
}

function readCandidateInventory(input) {
  checkSchema(validSealed, input, 'sealed private candidate inventory');
  const { candidateSha256, ...content } = input;
  if (candidateIdentity(content) !== candidateSha256) throw new Error('Candidate inventory digest mismatch');
  return structuredClone(input);
}

function freeze(value) {
  if (value && typeof value === 'object') {
    for (const child of Object.values(value)) freeze(child);
    Object.freeze(value);
  }
  return value;
}

async function verifyFile(root, reference, role, inspect, retained) {
  const observed = await describeQualificationEvidence(root, reference.path, {
    singleLink: true, inspect, retainIdentity: retained && (identity => retained.set(reference.path, identity)),
  });
  if (!isDeepStrictEqual(observed, reference)) throw new Error(`Qualification artifact digest or size mismatch: ${role}`);
}

function verifyPackagedControls({ descriptor, script }, target, bundle, artifactRoles) {
  const targetBlock = /^case "\$target" in\n([\s\S]*?)^esac$/m.exec(script.toString('utf8'))?.[1];
  if (!targetBlock || [...targetBlock.matchAll(/^([a-z0-9-]+)\)$/gm)].map(match => match[1]).join(',') !== `${target.os}-${target.arch}`) {
    throw new Error('IDE installer script target does not match the candidate');
  }
  if (artifactRoles && (script.length !== artifactRoles.launcher.bytes || digest(script) !== artifactRoles.launcher.sha256)) {
    throw new Error('IDE installer script differs from the sealed launcher');
  }
  if (descriptor.inventorySha256 !== bundle.inventorySha256) throw new Error('IDE release inventory differs from the application archive');
  for (const [field, role] of [['bootstrap', 'bootstrap'], ['native', 'nativeBinding']]) {
    const control = descriptor[field];
    const pin = new RegExp(`^${field}_sha='([a-f0-9]{64})'$`, 'm').exec(targetBlock)?.[1];
    if (!pin || pin !== control?.sha256 || control.sha256 !== bundle[field].sha256 || control.bytes !== bundle[field].bytes || (artifactRoles
      && (control.sha256 !== artifactRoles[role].sha256 || control.bytes !== artifactRoles[role].bytes))) {
      throw new Error(`IDE installer control bytes do not match role: ${role}`);
    }
  }
}

async function verifyNativeHeader(handle, target) {
  const header = Buffer.alloc(64);
  const { bytesRead } = await handle.read(header, 0, header.length, 0);
  assertNativeBindingHeader(header.subarray(0, bytesRead), target);
}

async function assertVerifiedInventoryCurrent(inventory) {
  const verification = verifiedInventories.get(inventory);
  if (!verification) throw new Error('Exact candidate phase requires a verified staged inventory');
  const { root, rootStat, retained } = verification;
  const currentRoot = await lstat(root, { bigint: true });
  if (!currentRoot.isDirectory() || currentRoot.ino !== rootStat.ino || currentRoot.dev !== rootStat.dev || await realpath(root) !== root) {
    throw new Error('Verified candidate root changed');
  }
  for (const [path, identity] of retained) {
    const file = join(root, path);
    if (await realpath(dirname(file)) !== dirname(file) || !sameQualificationFile(identity, await lstat(file, { bigint: true }))) {
      throw new Error(`Verified candidate staged file changed: ${path}`);
    }
  }
}

/** Expose metadata only from this process's original file verification. */
export async function verifiedCandidateContent(inventory) {
  await assertVerifiedInventoryCurrent(inventory);
  const { root, manifests, bundles, ideControls } = verifiedInventories.get(inventory);
  return { root, manifests: structuredClone(manifests), bundles: structuredClone(bundles), ideControls: structuredClone(ideControls) };
}

/** Verify each staged file through its original nofollow handle before it can be used. */
export async function verifyCandidateInventory(candidateRoot, input) {
  const inventory = readCandidateInventory(input);
  const root = await realpath(candidateRoot);
  const rootStat = await lstat(root, { bigint: true });
  const retained = new Map();
  const { artifacts, predecessor, target } = inventory;
  const manifests = new Map();
  const bundles = new Map();
  const ideControls = new Map();
  for (const endpoint of ['predecessor', 'successor']) {
    const manifestRole = endpoint + 'Manifest';
    const identity = inventory[endpoint];
    const manifestFile = artifacts[manifestRole];
    await verifyFile(root, manifestFile, manifestRole, {
      maximumBytes: BUNDLE_LIMITS.descriptorBytes,
      read(data) {
        const manifest = parseReleaseManifest(JSON.parse(data.toString('utf8')), {
          target, ...(endpoint === 'successor' && { predecessorId: predecessor.releaseId }),
        });
        if (manifest.releaseId !== identity.releaseId || manifest.sourceCommit !== identity.sourceCommit
          || manifest.payloadSha256 !== artifacts[endpoint + 'Bundle'].sha256
          || manifest.runtime.sha256 !== artifacts.runtimeArchive.sha256) {
          throw new Error(`Candidate ${endpoint} manifest does not bind its release and artifact identities`);
        }
        manifests.set(endpoint, manifest);
      },
    }, retained);
    const bundleRole = endpoint + 'Bundle';
    await verifyFile(root, artifacts[bundleRole], bundleRole, {
      maximumBytes: BUNDLE_LIMITS.compressed,
      async readHandle(handle, size) {
        try { bundles.set(endpoint, await verifyInstallerBundle(handle, size, manifests.get(endpoint))); }
        catch (cause) { throw new Error(`Candidate ${endpoint} application ZIP is invalid: ${cause.message}`, { cause }); }
      },
    }, retained);
  }
  for (const [role, [ide, endpoint]] of ideRoles) {
    if (!artifacts[role]) continue;
    await verifyFile(root, artifacts[role], role, {
      maximumBytes: BUNDLE_LIMITS.compressed,
      async readHandle(handle, size) {
        const controls = await readInstallerIdeControls(handle, size, ide, inventory.ide[ide][endpoint], `${target.os}-${target.arch}`);
        const manifest = parseReleaseManifest(controls.descriptor.manifest, { target });
        if (!isDeepStrictEqual(manifest, manifests.get(endpoint))) {
          throw new Error(`Candidate IDE archive binds a different release: ${role}`);
        }
        verifyPackagedControls(controls, target, bundles.get(endpoint), endpoint === 'successor' ? artifacts : undefined);
        ideControls.set(role, { descriptor: controls.descriptor, scriptSha256: digest(controls.script) });
      },
    }, retained);
  }
  for (const [role, reference] of Object.entries(artifacts)) {
    if (['predecessorManifest', 'successorManifest', 'predecessorBundle', 'successorBundle'].includes(role) || ideRoles.has(role)) continue;
    const inspect = role === 'nativeBinding' ? {
      maximumBytes: BUNDLE_LIMITS.entryBytes, readHandle: handle => verifyNativeHeader(handle, target),
    } : undefined;
    await verifyFile(root, reference, role, inspect, retained);
  }
  verifiedInventories.set(freeze(inventory), { root, rootStat, retained, manifests, bundles, ideControls });
  await assertVerifiedInventoryCurrent(inventory);
  return inventory;
}

function expectedConsumedRoles(inventory, { id, mode, surface }) {
  const common = ['launcher', 'bootstrap', 'runtimeArchive', 'runtimeExecutable', 'nativeBinding'];
  if (id === 'native-control') {
    if (mode !== 'bundle' || surface !== 'manual') throw new Error('Native control scenario must use the manual bundle scope');
    return ['runtimeArchive', 'runtimeExecutable', 'nativeBinding'];
  }
  if (mode === 'bundle') common.push('predecessorBundle', 'predecessorManifest', 'successorBundle', 'successorManifest');
  if (surface !== 'manual') {
    const predecessor = surface === 'vscode' ? 'predecessorVscode' : 'predecessorJetbrains';
    if (!Object.hasOwn(inventory.artifacts, predecessor)) throw new Error(`Missing predecessor package for ${surface} upgrade`);
    common.push(surface, predecessor);
  }
  return common;
}

function observedRelease(inventory, role, mode) {
  const release = inventory[role];
  if (mode === 'bundle') return release;
  const { releaseId } = createDevSourceOffer({
    kind: 'dev-source', delivery: { mode: 'dev', ...inventory.source }, sourceCommit: release.sourceCommit,
    target: inventory.target, runtime: privateRuntimeIdentity(inventory.target), recipeVersion: 'dev-v2-app-only',
  });
  return { releaseId, sourceCommit: release.sourceCommit };
}

function verifyExactConsumption(input, inventory) {
  const required = expectedConsumedRoles(inventory, input.scenario);
  if (required.length !== Object.keys(input.consumed).length || required.some(role => !Object.hasOwn(input.consumed, role))) {
    throw new Error('Exact candidate phase has missing or unregistered artifact consumption');
  }
  for (const [role, consumed] of Object.entries(input.consumed)) {
    const artifact = inventory.artifacts[role];
    if (!artifact || artifact.sha256 !== consumed.sha256 || artifact.bytes !== consumed.bytes) {
      throw new Error(`Exact candidate phase consumed a different artifact: ${role}`);
    }
  }
  if (input.scenario.id === 'install-upgrade') {
    const transition = input.transition;
    if (!transition || !['predecessor', 'successor'].every(role =>
      isDeepStrictEqual(transition[role], observedRelease(inventory, role, input.scenario.mode)))) {
      throw new Error('Exact candidate phase did not observe the selected release transition');
    }
  } else if (input.transition !== null) {
    throw new Error('Unexpected release transition on native control scope');
  }
}

function instant(value) {
  if (typeof value !== 'string') return NaN;
  const parsed = new Date(value);
  const canonical = value.includes('.') ? value : value.slice(0, -1) + '.000Z';
  return Number.isFinite(parsed.getTime()) && parsed.toISOString() === canonical ? parsed.getTime() : NaN;
}

const ownerJournalNames = { admissions: 'child-admissions.jsonl', closes: 'child-results.jsonl', disposals: 'child-disposals.jsonl' };

async function verifyOwnerClosure(root, receipt, { allowFailedWork = false, coordinator } = {}) {
  let closure;
  await verifyFile(root, receipt.ownerClosure, 'owner closure', {
    maximumBytes: BUNDLE_LIMITS.descriptorBytes,
    read(data) { closure = JSON.parse(data); },
  });
  checkSchema(validClosure, closure, 'exact candidate owner closure');
  if (closure.runId !== receipt.runId || closure.candidateSha256 !== receipt.candidateSha256
    || !isDeepStrictEqual(closure.owner, receipt.owner) || !isDeepStrictEqual(closure.scenario, receipt.scenario)) {
    throw new Error('Exact candidate owner closure identity mismatch');
  }
  checkRelativePaths([receipt.ownerClosure, ...Object.values(closure.journals), ...receipt.evidence]);
  const started = instant(receipt.startedAt), finished = instant(receipt.finishedAt);
  const reconciled = new Map();
  const failedLaunches = new Set();
  const neverStarted = new Set();
  for (const [kind, reference] of Object.entries(closure.journals)) {
    const ids = new Set();
    let original, index = 0;
    if (coordinator) {
      const name = ownerJournalNames[kind];
      const snapshot = coordinator.snapshots?.find(item => item.name === name);
      if (snapshot?.state !== 'snapshot' || snapshot.changedWhileReading !== false || snapshot.truncated !== false
        || snapshot.reference?.path !== 'diagnostics/' + name
        || !coordinator.evidence.some(item => isDeepStrictEqual(item, snapshot.reference))) {
        throw new Error('Missing verified original coordinator journal: ' + name);
      }
      await verifyFile(coordinator.workspace, { ...snapshot.reference, path: name }, 'original coordinator ' + name, {
        maximumBytes: BUNDLE_LIMITS.descriptorBytes,
        read(data) { original = data.toString('utf8').trimEnd().split('\n').map(line => JSON.parse(line)); },
      });
    }
    await verifyFile(root, reference, `owner ${kind}`, {
      maximumBytes: BUNDLE_LIMITS.descriptorBytes,
      read(data) {
        for (const line of data.toString('utf8').trimEnd().split('\n')) {
          const item = JSON.parse(line);
          const closed = kind === 'closes' ? instant(item?.closedAt) : undefined;
          if (item?.runId !== receipt.owner.coordinatorRunId || item.phaseRunId !== receipt.runId
            || item.candidateSha256 !== receipt.candidateSha256 || item.actorNonce !== receipt.owner.actorNonce
            || !isDeepStrictEqual(item.scenario, receipt.scenario)) throw new Error(`Exact candidate owner ${kind} journal is from a different phase`);
          const validClose = kind !== 'closes' || (started <= closed && closed <= finished
            && typeof item.timedOut === 'boolean' && (item.launchError === null || typeof item.launchError === 'string')
            && (allowFailedWork || !item.timedOut && item.launchError === null));
          const notStarted = allowFailedWork && item.state === 'not-started';
          if (!/^[a-f0-9-]{36}$/.test(item.childId)
            || ids.has(item.childId) || (kind === 'disposals' && item.state !== 'closed' && !notStarted) || !validClose) {
            throw new Error(`Exact candidate owner ${kind} journal has invalid child evidence`);
          }
          if (original && !isDeepStrictEqual(item, { ...original[index++], phaseRunId: receipt.runId,
            candidateSha256: receipt.candidateSha256, actorNonce: receipt.owner.actorNonce, scenario: receipt.scenario })) {
            throw new Error(`Bound owner ${kind} journal differs from the admitted coordinator`);
          }
          ids.add(item.childId);
          if (kind === 'closes' && item.launchError && (item.code === null || Number.isInteger(item.code) && item.code < 0)
            && item.signal === null && !item.timedOut) {
            failedLaunches.add(item.childId);
          }
          if (kind === 'disposals' && notStarted) neverStarted.add(item.childId);
        }
      },
    });
    if (original && original.length !== index) throw new Error(`Original owner ${kind} journal has unmatched evidence`);
    if (original && kind === 'closes' && receipt.scenario.id === 'native-control' && receipt.outcome === 'passed') {
      const probes = original.filter(item => item.log === join(root, 'native-control.inspect.log'));
      if (probes.length !== 1 || probes[0].code !== 0 || probes[0].signal !== null || probes[0].timedOut || probes[0].launchError !== null) {
        throw new Error('Native control output has no successful retained child result');
      }
    }
    reconciled.set(kind, ids);
  }
  const admitted = reconciled.get('admissions');
  if (!admitted.size || !isDeepStrictEqual(admitted, reconciled.get('closes')) || !isDeepStrictEqual(admitted, reconciled.get('disposals'))) {
    throw new Error('Exact candidate owner closure is missing matched child evidence');
  }
  if ([...neverStarted].some(childId => !failedLaunches.has(childId))) {
    throw new Error('Exact candidate owner disposal is missing a matching launch failure');
  }
}

/** Verify the retained receipt and the exact journals that authorize disposal. */
export async function verifyExactCandidateRetirement(root, receiptReference, expected, sealedCandidate, phase, workspace, snapshots, { legacy = false } = {}) {
  let receipt;
  await verifyFile(root, receiptReference, 'exact retirement receipt', {
    maximumBytes: BUNDLE_LIMITS.descriptorBytes,
    read(data) { receipt = JSON.parse(data); },
  });
  checkSchema(validReceipt, receipt, 'exact candidate phase receipt');
  checkSchema(validAdmission, expected, 'exact candidate phase admission');
  const inventory = readCandidateInventory(sealedCandidate);
  const observed = Object.fromEntries(Object.keys(admission).map(key => [key, receipt[key]]));
  if (!isDeepStrictEqual(observed, expected) || receipt.candidateSha256 !== inventory.candidateSha256
    || !isDeepStrictEqual(receipt.target, inventory.target) || !isDeepStrictEqual(receipt.runtime, inventory.runtime)
    || receipt.owner.coordinatorRunId !== phase.runId || receipt.cleanup !== 'confirmed' || !receipt.ownerClosure
    || !isDeepStrictEqual(receipt.hostSentinel, phase.hostSentinel) || receipt.protectedHostSha256 !== phase.hostSentinel.before
    || (receipt.outcome === 'passed') !== (phase.resultCode === 0)) {
    throw new Error('Exact retirement receipt does not match the admitted phase and positive closure');
  }
  const retained = new Map(phase.evidence.map(reference => [reference.path, reference]));
  // Older phase reports bind the closure through the exact receipt only.
  // verifyOwnerClosure still checks the referenced bytes and original journals.
  const references = legacy ? receipt.evidence : [...receipt.evidence, receipt.ownerClosure];
  for (const reference of references) {
    if (!isDeepStrictEqual(retained.get(reference.path), reference)) {
      throw new Error('Exact retirement evidence is missing from the phase report: ' + reference.path);
    }
  }
  if (receipt.outcome === 'passed') verifyExactConsumption(receipt, inventory);
  await verifyOwnerClosure(root, receipt, {
    allowFailedWork: receipt.outcome !== 'passed', coordinator: { workspace, snapshots, evidence: phase.evidence },
  });
  const expectedTransition = receipt.scenario.id === 'install-upgrade' ? {
    predecessor: observedRelease(inventory, 'predecessor', receipt.scenario.mode),
    successor: observedRelease(inventory, 'successor', receipt.scenario.mode),
  } : null;
  return { receipt, expectedTransition };
}

/** Verify a successful exact receipt against the independent admission from an owned coordinator. */
export async function verifyExactCandidatePhase(root, input, expected, sealedCandidate) {
  checkSchema(validReceipt, input, 'exact candidate phase receipt');
  checkSchema(validAdmission, expected, 'exact candidate phase admission');
  const inventory = readCandidateInventory(sealedCandidate);
  const { target, candidateSha256, environment, startedAt, finishedAt, deadlineAt } = input;
  const observedAdmission = Object.fromEntries(Object.keys(admission).map(key => [key, input[key]]));
  if (!isDeepStrictEqual(observedAdmission, expected) || !isDeepStrictEqual(target, inventory.target)
    || candidateSha256 !== inventory.candidateSha256 || target.os !== environment.platform || target.baseline !== environment.baseline
    || target.arch !== environment.processArchitecture || target.arch !== environment.kernelArchitecture
    || environment.virtualization !== (target.os === 'darwin' ? 'utm' : 'orbstack')
    || !isDeepStrictEqual(input.runtime, inventory.runtime)) {
    throw new Error('Exact candidate phase admission identity mismatch');
  }
  const start = instant(startedAt), finish = instant(finishedAt), deadline = instant(deadlineAt);
  if (!(start <= finish && finish <= deadline && start < deadline)) throw new Error('Invalid exact phase timestamps or exceeded deadline');
  if (input.outcome !== 'passed' || input.cleanup !== 'confirmed' || input.hostSentinel.before !== expected.protectedHostSha256
    || input.hostSentinel.after !== expected.protectedHostSha256
    || !input.ownerClosure || !input.evidence.length) throw new Error('Exact candidate phase lacks a successful closed result and unchanged host sentinel');
  verifyExactConsumption(input, inventory);
  await verifyOwnerClosure(root, input);
  for (const reference of input.evidence) {
    await verifyFile(root, reference, reference.path);
  }
  await assertVerifiedInventoryCurrent(sealedCandidate);
  return structuredClone(input);
}
