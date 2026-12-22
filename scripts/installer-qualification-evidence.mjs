import { createHash } from 'node:crypto';
import { constants } from 'node:fs';
import { lstat, open, realpath } from 'node:fs/promises';
import { dirname, join, relative, resolve, sep } from 'node:path';
import { isDeepStrictEqual } from 'node:util';
import Ajv from 'ajv';

const label = { type: 'string', minLength: 1, maxLength: 1024 };
const sha256 = { type: 'string', pattern: '^[a-f0-9]{64}$' };
const nullableHash = { anyOf: [sha256, { type: 'null' }] };
const gitCommit = { type: 'string', pattern: '^(?:[a-f0-9]{40}|[a-f0-9]{64})$' };
const bytes = { type: 'integer', minimum: 0, maximum: Number.MAX_SAFE_INTEGER };
const object = properties => ({ type: 'object', properties, required: Object.keys(properties), additionalProperties: false });
const optionalIdentity = properties => ({ anyOf: [object(properties), { type: 'null' }] });

const environment = object({
  platform: { enum: ['darwin', 'linux', 'win32'] },
  osVersion: label, kernelVersion: label, baseline: label,
  processArchitecture: label, kernelArchitecture: label, virtualization: label,
  translation: { enum: ['native', 'translated'] }, filesystem: label,
  profile: { enum: ['normal', 'slow-vm'] },
});
const candidate = object({
  bundle: optionalIdentity({ predecessorArchiveSha256: sha256, archiveSha256: sha256, manifestSha256: sha256, releaseId: label }),
  dev: optionalIdentity({ repository: label, branch: label, predecessorCommit: gitCommit, sourceCommit: gitCommit, releaseId: label }),
  runtime: optionalIdentity({ nodeVersion: label, npmVersion: label, abi: label, sha256 }),
  scriptSha256: nullableHash, nativeBindingSha256: nullableHash,
  vscode: optionalIdentity({ version: label, sha256 }),
  jetbrains: optionalIdentity({ version: label, sha256 }),
});
const key = {
  mode: { enum: ['bundle', 'dev'] }, surface: { enum: ['manual', 'vscode', 'jetbrains'] }, id: label,
};
const evidence = object({ path: label, bytes, sha256 });
const scenario = object({
  ...key,
  status: { enum: ['passed', 'failed', 'unavailable', 'deferred'] },
  observed: label,
  cleanup: { enum: ['confirmed', 'uncertain', 'not-run'] },
  evidence: { type: 'array', items: evidence },
});
const identity = { environment, candidate };
const ajv = new Ajv({ strict: true });
const validRun = ajv.compile(object({
  schemaVersion: { const: 1 }, ...identity,
  startedAt: label, finishedAt: label,
  hostSentinel: object({ before: sha256, after: sha256 }),
  scenarios: { type: 'array', items: scenario },
}));
const validExpectation = ajv.compile(object({ ...identity, required: { type: 'array', minItems: 1, items: object(key) } }));

const scenarioKey = ({ mode, surface, id }) => JSON.stringify([mode, surface, id]);
const sentinel = /^[a-f0-9]{64}$/;

export async function verifyPhaseClosure(evidenceRoot) {
  let report;
  const phase = await describeQualificationEvidence(evidenceRoot, 'phase.json', {
    inspect: { read(bytes) { report = JSON.parse(bytes); } },
  }).catch(error => {
    if (error.code !== 'ENOENT') throw error;
  });
  if (!report || !sentinel.test(report.hostSentinel?.before ?? '') || report.hostSentinel.before !== report.hostSentinel.after
    || !Array.isArray(report.evidence) || report.evidence.length === 0 || !Number.isInteger(report.resultCode)
    || report.cleanup?.confirmedClosed !== true
    || report.cleanup.closureMode !== 'owned-groups' || report.cleanup.cancellationErrors.length
    || report.cleanup.evidenceErrors.length) throw new Error('Phase has no matching sentinel and positive owned closure');
  for (const item of report.evidence) {
    if (!isDeepStrictEqual(await describeQualificationEvidence(evidenceRoot, item.path), item)) {
      throw new Error(`Retained qualification evidence changed: ${item.path}`);
    }
  }
  return { report, phase };
}

function keyedScenarios(scenarios) {
  const result = new Map();
  for (const row of scenarios) {
    const key = scenarioKey(row);
    if (result.has(key)) throw new Error(`Duplicate qualification scenario ${key}`);
    result.set(key, row);
  }
  return result;
}

/** Describe one regular, already closed log or evidence file below the run root. */
export async function describeQualificationEvidence(root, path, { singleLink = false, inspect, retainIdentity } = {}) {
  const parts = path.split('/');
  if (/[\\:\u0000-\u001f\u007f]/.test(path) || parts.some(part => !part || part === '.' || part === '..')) {
    throw new Error(`Invalid qualification evidence path: ${path}`);
  }
  const canonicalRoot = await realpath(root);
  const file = join(canonicalRoot, ...parts);
  if (await realpath(dirname(file)) !== dirname(file) || (await lstat(file)).isSymbolicLink()) {
    throw new Error(`Qualification evidence path contains an alias: ${path}`);
  }
  const withinRoot = relative(canonicalRoot, resolve(file));
  if (!withinRoot || withinRoot === '..' || withinRoot.startsWith(`..${sep}`)) {
    throw new Error(`Qualification evidence is outside the run root: ${path}`);
  }
  const handle = await open(file, constants.O_RDONLY | constants.O_NOFOLLOW | constants.O_NONBLOCK);
  try {
    const before = await handle.stat({ bigint: true });
    const length = Number(before.size);
    if (!before.isFile()) throw new Error(`Qualification evidence is not a regular file: ${path}`);
    if (singleLink && before.nlink !== 1n) throw new Error(`Qualification evidence path contains a hard link: ${path}`);
    if (!Number.isSafeInteger(length) || (inspect?.maximumBytes !== undefined && length > inspect.maximumBytes)) {
      throw new Error(`Qualification file exceeds its size limit: ${path}`);
    }
    const hash = createHash('sha256');
    const chunks = inspect?.read ? [] : undefined;
    let size = 0;
    for await (const chunk of handle.createReadStream({ autoClose: false, end: Math.max(0, length - 1) })) {
      hash.update(chunk);
      size += chunk.length;
      chunks?.push(chunk);
    }
    if (chunks) await inspect.read(Buffer.concat(chunks));
    if (inspect?.readHandle) await inspect.readHandle(handle, length);
    const after = await handle.stat({ bigint: true });
    const current = await lstat(file, { bigint: true });
    if (size !== length || !sameQualificationFile(before, after) || !sameQualificationFile(after, current)
      || await realpath(dirname(file)) !== dirname(file)) {
      throw new Error(`Qualification evidence changed during verification: ${path}`);
    }
    retainIdentity?.(current);
    return { path, bytes: size, sha256: hash.digest('hex') };
  } finally {
    await handle.close();
  }
}

/** Compare stable filesystem identity without doing a second content hash. */
export function sameQualificationFile(before, after) {
  return after.isFile() && ['ino', 'dev', 'size', 'mtimeNs', 'ctimeNs', 'mode', 'nlink'].every(key => before[key] === after[key]);
}

/** Evaluate an observed run against independently selected candidate, environment and required rows. */
export async function assessQualificationRun(root, run, expected) {
  if (!validRun(run)) throw new Error(`Invalid qualification run: ${ajv.errorsText(validRun.errors)}`);
  if (!validExpectation(expected)) throw new Error(`Invalid qualification expectation: ${ajv.errorsText(validExpectation.errors)}`);
  const started = Date.parse(run.startedAt), finished = Date.parse(run.finishedAt);
  if (!Number.isFinite(started) || !Number.isFinite(finished) || started > finished) {
    throw new Error('Invalid qualification run timestamps');
  }
  if (!isDeepStrictEqual(run.environment, expected.environment)) throw new Error('Qualification environment identity mismatch');
  if (!isDeepStrictEqual(run.candidate, expected.candidate)) throw new Error('Qualification candidate identity mismatch');

  const required = keyedScenarios(expected.required);
  const results = keyedScenarios(run.scenarios);
  const files = new Map();
  const blockers = [];
  if (run.hostSentinel.before !== run.hostSentinel.after) blockers.push({ reason: 'host-state-changed' });

  for (const [id, row] of results) {
    for (const reference of row.evidence) {
      let current = files.get(reference.path);
      if (!current) {
        current = await describeQualificationEvidence(root, reference.path);
        files.set(reference.path, current);
      }
      if (!isDeepStrictEqual(current, reference)) throw new Error(`Qualification evidence digest or size mismatch: ${reference.path}`);
    }
    if (row.cleanup === 'uncertain' || (row.status === 'passed' && row.cleanup !== 'confirmed')) {
      blockers.push({ scenario: id, reason: 'cleanup-unconfirmed' });
    }
  }
  for (const [id, requiredRow] of required) {
    const row = results.get(id);
    if (row?.status !== 'passed') {
      blockers.push({ scenario: id, reason: row?.status ?? 'missing' });
    } else if (!row.evidence.some(reference => reference.bytes > 0) || !run.candidate.runtime || !run.candidate[requiredRow.mode]
      || !run.candidate.scriptSha256 || !run.candidate.nativeBindingSha256
      || (requiredRow.surface !== 'manual' && !run.candidate[requiredRow.surface])) {
      blockers.push({ scenario: id, reason: 'missing-provenance' });
    }
  }
  return { qualified: blockers.length === 0, blockers };
}
