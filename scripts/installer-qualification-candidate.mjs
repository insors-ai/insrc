import { isDeepStrictEqual } from 'node:util';
import Ajv from 'ajv';
import { createDevSourceOffer, parseDevDelivery } from '../out/installer/dev.js';
import { BUNDLE_LIMITS, canonicalJson, digest } from '../out/installer/release-descriptor.js';
import { privateRuntimeIdentity, runtimePolicy, runtimeProfile } from '../out/installer/runtime-policy.js';
import { parseReleaseManifest } from '../out/installer/schemas.js';
import { describeQualificationEvidence } from './installer-qualification-evidence.mjs';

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
const ideVersions = record({ predecessor: label, successor: label }, ['successor']);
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
const admission = {
  target, candidateSha256: sha256, runId: token, scenario, environment, startedAt: timestamp, deadlineAt: timestamp,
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
  hostSentinel: record({ before: sha256, after: sha256 }),
  consumed: record(Object.fromEntries(roles.map(role => [role, record({ bytes, sha256 })])), []),
  transition: { anyOf: [transition, { type: 'null' }] },
  evidence: { type: 'array', maxItems: 64, items: file },
}));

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

/** Verify each staged file through its original nofollow handle before it can be used. */
export async function verifyCandidateInventory(root, input) {
  const inventory = readCandidateInventory(input);
  const { artifacts, predecessor, target } = inventory;
  for (const endpoint of ['predecessor', 'successor']) {
    const manifestRole = endpoint + 'Manifest';
    const identity = inventory[endpoint];
    const manifestFile = artifacts[manifestRole];
    const observed = await describeQualificationEvidence(root, manifestFile.path, {
      singleLink: true,
      inspect: {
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
        },
      },
    });
    if (!isDeepStrictEqual(observed, manifestFile)) throw new Error(`Candidate ${manifestRole} differs from its sealed digest`);
  }
  for (const [role, reference] of Object.entries(artifacts)) {
    if (role === 'predecessorManifest' || role === 'successorManifest') continue;
    const observed = await describeQualificationEvidence(root, reference.path, { singleLink: true });
    if (!isDeepStrictEqual(observed, reference)) throw new Error(`Candidate artifact digest or size mismatch: ${role}`);
  }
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

function instant(value) {
  const parsed = new Date(value);
  const canonical = value.includes('.') ? value : value.slice(0, -1) + '.000Z';
  return Number.isFinite(parsed.getTime()) && parsed.toISOString() === canonical ? parsed.getTime() : NaN;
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
  if (input.outcome !== 'passed' || input.cleanup !== 'confirmed' || input.hostSentinel.before !== input.hostSentinel.after
    || !input.evidence.length) throw new Error('Exact candidate phase lacks a successful closed result and unchanged host sentinel');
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
  checkRelativePaths(input.evidence);
  for (const reference of input.evidence) {
    if (!isDeepStrictEqual(await describeQualificationEvidence(root, reference.path, { singleLink: true }), reference)) {
      throw new Error(`Exact candidate phase evidence differs from its sealed digest: ${reference.path}`);
    }
  }
  return structuredClone(input);
}
