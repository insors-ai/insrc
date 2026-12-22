import { spawn } from 'node:child_process';
import { existsSync } from 'node:fs';
import { mkdtemp, open, readFile, realpath, writeFile } from 'node:fs/promises';
import { basename, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { SLOW_GUEST_PHASE_MS } from './installer-qualification-timing.mjs';

const suite = fileURLToPath(new URL('./run-installer-qualification-cycle.mjs', import.meta.url));
const minute = 60_000;
const id = /^[a-z0-9][a-z0-9-]{0,95}$/;

async function supervise(planPath, phaseId) {
  const config = JSON.parse(await readFile(planPath, 'utf8'));
  const row = config.phases?.find(phase => phase.id === phaseId);
  if (![phaseId, config.cycle, config.target].every(value => typeof value === 'string' && id.test(value)) || !row || row.kind !== 'candidate'
    || !['utm', 'orbstack'].includes(row.spec?.expectedEnvironment?.virtualization) || !row.spec.inventory) {
    throw new Error('Expected an exact native guest qualification phase');
  }
  const root = await realpath(row.spec.evidenceRoot);
  const journal = join(await realpath(config.root), config.cycle, config.target, phaseId);
  const outcomePath = journal + '.outcome.json';
  const { preflightRetainedQualificationPhase, runRetainedQualificationPhase } = await import('./run-installer-qualification-cycle.mjs');
  if (existsSync(outcomePath) || existsSync(journal + '.start.json')) {
    const outcome = await runRetainedQualificationPhase(config, phaseId);
    return { kind: 'installer-exact-guest-supervisor', phaseId, status: outcome.status, closure: outcome.closure, replayed: true };
  }
  await preflightRetainedQualificationPhase(config, phaseId);
  let attemptRoot = root;
  if (existsSync(join(root, 'supervisor-start.json'))) {
    const previous = JSON.parse(await readFile(join(root, 'supervisor-outcome.json'), 'utf8'));
    if (previous.kind !== 'installer-exact-guest-supervisor' || previous.phaseId !== phaseId || previous.retryablePreflight !== true) {
      throw new Error('Prior native supervisor attempt did not finish before admission');
    }
    attemptRoot = await mkdtemp(join(root, 'supervisor-retry-'));
  }
  const slowGuest = row.spec.expectedEnvironment.virtualization === 'utm' || row.spec.expectedEnvironment.profile === 'slow-vm';
  const profile = slowGuest ? 'slow-vm' : 'normal';
  const supervisorMs = slowGuest ? SLOW_GUEST_PHASE_MS : 240 * minute;
  const began = performance.now();
  const record = { kind: 'installer-exact-guest-supervisor', phaseId, profile, supervisorMs,
    startedAt: new Date().toISOString() };
  await writeFile(join(attemptRoot, 'supervisor-start.json'), JSON.stringify(record) + '\n', { flag: 'wx', mode: 0o600 });
  const log = await open(join(attemptRoot, 'supervisor.log'), 'wx', 0o600);
  try {
    const remainingMs = Math.floor(supervisorMs - (performance.now() - began));
    if (slowGuest && remainingMs < 315 * minute) throw new Error('Insufficient independent slow guest supervisor headroom');
    const admitted = { ...record, remainingMs, admittedAt: new Date().toISOString() };
    await writeFile(join(attemptRoot, 'supervisor-admission.json'), JSON.stringify(admitted) + '\n', { flag: 'wx', mode: 0o600 });
    const env = { ...process.env, INSRC_QUALIFICATION_PROFILE: profile };
    const child = spawn(process.execPath, [suite, planPath, phaseId, '--guest-supervisor', ...(attemptRoot !== root ? [basename(attemptRoot)] : [])], {
      cwd: row.spec.checkout, env, stdio: ['ignore', log.fd, log.fd],
    });
    let cancelled = false, expired = false, launchError;
    const cancel = () => {
      if (!cancelled) { cancelled = true; child.kill('SIGTERM'); }
    };
    child.once('error', error => { launchError = error.message; });
    const closed = new Promise(accept => child.once('close', (code, signal) => accept([code, signal])));
    const cooperative = setTimeout(cancel, Math.max(1, remainingMs - 10 * minute));
    const hard = setTimeout(() => {
      expired = true;
      child.kill('SIGKILL');
    }, remainingMs);
    process.once('SIGINT', cancel);
    process.once('SIGTERM', cancel);
    let result;
    try { result = await closed; }
    finally {
      process.removeListener('SIGINT', cancel);
      process.removeListener('SIGTERM', cancel);
      clearTimeout(cooperative);
      clearTimeout(hard);
    }
    let outcome;
    try { outcome = JSON.parse(await readFile(outcomePath, 'utf8')); }
    catch (error) { if (error.code !== 'ENOENT') throw error; }
    const [code, signal] = result;
    const retryablePreflight = !outcome && !existsSync(journal + '.start.json') && code === 1 && !cancelled && !expired;
    const summary = { ...record, remainingMs, finishedAt: new Date().toISOString(),
      elapsedMs: Math.round(performance.now() - began), code, signal, launchError, cancelled, expired,
      closure: !expired && outcome?.closure === 'confirmed' ? 'confirmed' : outcome?.closure === 'not-run' && !expired ? 'not-run' : 'uncertain',
      status: code === 2 || outcome?.status === 'passed' && code !== 0 ? 'failed' : outcome?.status ?? 'missing',
      ...(code === 2 && { retirementPending: true }), ...(retryablePreflight && { retryablePreflight }) };
    await writeFile(join(attemptRoot, 'supervisor-outcome.json'), JSON.stringify(summary) + '\n', { flag: 'wx', mode: 0o600, flush: true });
    return summary;
  } finally { await log.close(); }
}

if (process.argv[1] && fileURLToPath(import.meta.url) === resolve(process.argv[1])) {
  try {
    const [, , plan, ...phases] = process.argv;
    if (!plan || phases.length === 0) throw new Error('Supply a frozen qualification plan and its exact phase IDs');
    for (const phaseId of phases) {
      const result = await supervise(plan, phaseId);
      process.stdout.write(JSON.stringify(result) + '\n');
      if (result.status !== 'passed') process.exitCode = 1;
      if (result.closure === 'uncertain' || result.retirementPending) break;
    }
  } catch (error) {
    process.stderr.write(error.message + '\n');
    process.exitCode = 1;
  }
}
