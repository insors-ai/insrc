import { createHash } from 'node:crypto';
import { lstat, mkdir, readFile, realpath, writeFile } from 'node:fs/promises';
import { basename, dirname, isAbsolute, join, relative, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { isDeepStrictEqual } from 'node:util';
import { describeQualificationEvidence } from './installer-qualification-evidence.mjs';
import { retireQualificationWorkspace } from './installer-qualification-workspace.mjs';
import { runInstallerFixturePhase, runInstallerQualificationPhase } from './run-installer-qualification.mjs';
import { actorsClosed } from './test-harness/process.mjs';

const id = /^[a-z0-9][a-z0-9-]{0,95}$/;
const validId = value => typeof value === 'string' && id.test(value);
const sentinel = /^[a-f0-9]{64}$/;

async function readOptional(path) {
  try { return JSON.parse(await readFile(path, 'utf8')); }
  catch (error) { if (error.code !== 'ENOENT') throw error; }
}

async function writeOnce(path, value) {
  await writeFile(path, JSON.stringify(value, null, 2) + '\n', { flag: 'wx', mode: 0o600, flush: true });
}

export async function verifyPhaseClosure(evidenceRoot) {
  const report = await readOptional(join(evidenceRoot, 'phase.json'));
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
  return { report, phase: await describeQualificationEvidence(evidenceRoot, 'phase.json') };
}

function contains(root, path) {
  const suffix = relative(root, path);
  return suffix !== '..' && !suffix.startsWith('../') && !isAbsolute(suffix);
}

async function directoryMarker(path) {
  try {
    if (!(await lstat(path)).isDirectory() || await realpath(path) !== path) throw new Error('Invalid retirement marker: ' + path);
    return true;
  } catch (error) { if (error.code === 'ENOENT') return false; throw error; }
}

async function verifyRetirementOwner(spec, exact, report, phase) {
  const checkout = await realpath(spec.checkout);
  const harness = join(checkout, '.insrc/tmp/test-harness');
  const active = await lstat(join(harness, 'active')).catch(error => { if (error.code !== 'ENOENT') throw error; });
  const workspace = join(harness, 'runs', report.runId);
  if (active || !actorsClosed({ workspace })) throw new Error('Qualification checkout still has an active owner');
  if (!exact) return;
  if (await realpath(workspace) !== workspace) throw new Error('Aliased qualification coordinator journal');
  const released = await readOptional(join(workspace, 'exact-phase-released.json'));
  const bound = await readOptional(join(workspace, 'exact-phase-bound.json'));
  const evidenceRoot = await realpath(spec.evidenceRoot);
  if (!report.cleanup.actorClosed || !report.cleanup.daemonClosed || !report.cleanup.transportClosed
    || released?.kind !== 'installer-exact-released-coordinator' || released.runId !== report.runId
    || released.actorsRemaining !== 0 || bound?.kind !== 'installer-exact-owned-phase' || bound.evidenceRoot !== evidenceRoot
    || !isDeepStrictEqual(bound.report, phase)
    || !isDeepStrictEqual(released.bound, await describeQualificationEvidence(workspace, 'exact-phase-bound.json', { singleLink: true }))) {
    throw new Error('Exact phase has unresolved workspace owners');
  }
}

async function verifyAndRetirePhase(root, cycle, row, record) {
  const spec = row.spec;
  const { phase, report } = await verifyPhaseClosure(spec.evidenceRoot);
  if (!isDeepStrictEqual(record.phaseEvidence, phase)) throw new Error('Retained phase report changed: ' + row.id);
  const workspaces = report.disposableWorkspaces;
  // Older reports never captured an owned directory identity.
  if (workspaces === undefined) return;
  const exact = row.kind === 'candidate' && spec.inventory && report.scope === 'guest-exact-candidate';
  const fixture = row.kind === 'fixture' && report.scope === 'guest-fixture';
  if ((!exact && !fixture) || !/^[a-f0-9-]{36}$/.test(report.runId ?? '') || !Array.isArray(workspaces)
    || workspaces.length === 0 || workspaces.length > (exact ? 1 : 2)) {
    throw new Error('Invalid disposable qualification workspace evidence');
  }
  const marker = join(cycle, row.id + '.retired-' + phase.sha256);
  if (await directoryMarker(marker)) return;
  await verifyRetirementOwner(spec, exact, report, phase);

  const home = spec.installation.home;
  const scratch = fixture ? await realpath(spec.scratchRoot ?? spec.root) : undefined;
  const retained = [cycle, await realpath(spec.checkout), await realpath(spec.evidenceRoot), spec.candidateRoot,
    spec.protectedInstallation.home, spec.protectedInstallation.endpoint].filter(Boolean);
  const roles = new Set();
  for (const workspace of workspaces) {
    const { path, role } = workspace;
    if (typeof path !== 'string' || path !== resolve(path) || path === root || !contains(root, path)) {
      throw new Error('Disposable qualification workspace is outside its phase');
    }
    const expected = exact
      ? role === 'exact' && path === dirname(home) && dirname(path) === root && basename(home) === 'home'
      : (role === 'fixture-home' && path === home)
        || (role === 'fixture-scratch' && dirname(path) === scratch && /^q-[a-zA-Z0-9]{6}$/.test(basename(path)));
    if (!expected || roles.has(role) || retained.some(other => contains(path, other) || contains(other, path))) {
      throw new Error('Disposable qualification workspace overlaps retained state or is outside its phase');
    }
    roles.add(role);
  }
  for (const workspace of workspaces) await retireQualificationWorkspace(workspace, report.runId);
  try { await mkdir(marker, { mode: 0o700 }); }
  catch (error) { if (error.code !== 'EEXIST' || !await directoryMarker(marker)) throw error; }
}

/** Run one target/mode/surface phase. An interrupted owner blocks later phases until reconciled. */
export async function runRetainedQualificationPhase(config, phaseId, supervisor) {
  if (!validId(config.cycle) || !validId(config.target) || !validId(phaseId) || !Array.isArray(config.phases)
    || config.phases.some(phase => !validId(phase.id)) || new Set(config.phases.map(phase => phase.id)).size !== config.phases.length) {
    throw new Error('Invalid qualification cycle identity');
  }
  const requested = config.phases.filter(phase => phase.id === phaseId);
  if (requested.length !== 1) throw new Error('Expected exactly one planned phase');
  const phase = requested[0];
  if (!['bundle', 'dev', 'shared'].includes(phase.mode) || !['manual', 'vscode', 'jetbrains', 'suite'].includes(phase.surface)
    || !['fixture', 'candidate', 'unavailable', 'deferred'].includes(phase.kind)) throw new Error('Invalid qualification phase');
  const root = await realpath(config.root);
  const cycle = join(root, config.cycle, config.target);
  await mkdir(cycle, { recursive: true, mode: 0o700 });
  if (await realpath(cycle) !== cycle) throw new Error('Aliased qualification journal');
  const configSha256 = createHash('sha256').update(JSON.stringify(config)).digest('hex');
  const journal = join(cycle, `${phaseId}.start.json`);
  const outcome = join(cycle, `${phaseId}.outcome.json`);
  const key = { target: config.target, mode: phase.mode, surface: phase.surface, id: phaseId };
  const start = { schemaVersion: 1, ...key, configSha256, startedAt: new Date().toISOString(), kind: phase.kind };
  for (const earlier of config.phases.slice(0, config.phases.indexOf(phase))) {
    const record = await readOptional(join(cycle, `${earlier.id}.outcome.json`));
    if (record?.configSha256 !== configSha256 || !['confirmed', 'not-run'].includes(record.closure)) {
      throw new Error(`Previous qualification phase has no proven closure: ${earlier.id}`);
    }
    if (record.closure === 'confirmed') {
      await verifyAndRetirePhase(root, cycle, earlier, record);
    }
  }
  const prior = await readOptional(outcome);
  if (prior) {
    if (prior.configSha256 !== configSha256 || prior.closure === 'uncertain') throw new Error('Prior phase is changed or needs owned recovery');
    if (prior.closure === 'confirmed') {
      await verifyAndRetirePhase(root, cycle, phase, prior);
    }
    return prior;
  }

  await writeOnce(journal, start);
  let result;
  if (phase.kind === 'unavailable' || phase.kind === 'deferred') {
    if (typeof phase.reason !== 'string' || !phase.reason.trim()) throw new Error('An unavailable or deferred phase requires an exact reason');
    result = { status: phase.kind, closure: 'not-run', reason: phase.reason };
  } else {
    const evidenceRoot = await realpath(phase.spec.evidenceRoot);
    const suffix = relative(root, evidenceRoot);
    if (!suffix || suffix === '..' || suffix.startsWith('../')) throw new Error('Qualification evidence must be under its owned cycle root');
    let failed, observed;
    try {
      const spec = supervisor && phase.kind === 'candidate' && phase.spec.inventory ? { ...phase.spec, supervisor } : phase.spec;
      observed = await (phase.kind === 'fixture' ? runInstallerFixturePhase : runInstallerQualificationPhase)(spec);
    } catch (error) { failed = error.message; }
    if (observed?.status === 'unavailable' && !observed.retained) {
      result = { status: 'unavailable', closure: 'not-run', reason: observed.reason };
    } else try {
      const { report, phase: phaseEvidence } = await verifyPhaseClosure(evidenceRoot);
      const reason = failed ?? observed?.reason;
      const status = observed?.status === 'unavailable' ? 'unavailable' : failed || report.resultCode !== 0 ? 'failed' : 'passed';
      result = { status, closure: 'confirmed', phaseEvidence, reportScope: report.scope, ...(reason && { reason }) };
    } catch (error) {
      result = { status: 'failed', closure: 'uncertain', reason: [failed, error.message].filter(Boolean).join('. ') };
    }
  }
  const final = { ...start, ...result, finishedAt: new Date().toISOString() };
  await writeOnce(outcome, final);
  if (final.closure === 'confirmed') await verifyAndRetirePhase(root, cycle, phase, final);
  return final;
}

if (process.argv[1] && pathToFileURL(resolve(process.argv[1])).href === import.meta.url) {
  try {
    const config = JSON.parse(await readFile(process.argv[2], 'utf8'));
    const row = config.phases?.find(phase => phase.id === process.argv[3]);
    let supervisor;
    if (process.argv[4] === '--guest-supervisor') {
      const start = await readOptional(join(row.spec.evidenceRoot, 'supervisor-admission.json'));
      if (start?.phaseId !== row.id || start.kind !== 'installer-exact-guest-supervisor') throw new Error('Missing exact guest supervisor admission');
      const remainingMs = start.remainingMs - (Date.now() - Date.parse(start.admittedAt));
      supervisor = { supervisorMs: start.supervisorMs, remainingMs };
    }
    const outcome = await runRetainedQualificationPhase(config, process.argv[3], supervisor);
    process.stdout.write(JSON.stringify(outcome) + '\n');
    process.exitCode = outcome.status === 'failed' ? 1 : 0;
  } catch (error) {
    process.stderr.write(`${error.message}\n`);
    process.exitCode = 1;
  }
}
