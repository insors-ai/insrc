import { createHash, randomUUID } from 'node:crypto';
import { constants } from 'node:fs';
import { link, lstat, mkdir, open, readFile, readlink, readdir, realpath, unlink, writeFile } from 'node:fs/promises';
import { basename, dirname, isAbsolute, join, parse, relative, resolve, sep } from 'node:path';
import { setTimeout as wait } from 'node:timers/promises';
import { pathToFileURL } from 'node:url';
import { isDeepStrictEqual } from 'node:util';
import { describeQualificationEvidence, verifyPhaseClosure } from './installer-qualification-evidence.mjs';
import { canonicalQualificationPath } from './installer-qualification-preflight.mjs';
import { qualificationOllamaFileIdentity, qualificationRetirementMarker, recordQualificationRetirement,
  retireQualificationWorkspace, snapshotQualificationOllama } from './installer-qualification-workspace.mjs';
import { observeQualificationEnvironment, runInstallerFixturePhase, runInstallerQualificationPhase } from './run-installer-qualification.mjs';
import { actorsClosed } from './test-harness/process.mjs';

const id = /^[a-z0-9][a-z0-9-]{0,95}$/;
const validId = value => typeof value === 'string' && id.test(value);
export { verifyPhaseClosure };

async function readOptional(path) {
  try { return JSON.parse(await readFile(path, 'utf8')); }
  catch (error) { if (error.code !== 'ENOENT') throw error; }
}

async function writeOnce(path, value) {
  await writeFile(path, JSON.stringify(value, null, 2) + '\n', { flag: 'wx', mode: 0o600, flush: true });
}

async function publishOutcome(path, value) {
  const staged = path + '.' + randomUUID();
  try {
    await writeOnce(staged, value);
    await link(staged, path);
    return value;
  } catch (error) {
    if (error.code === 'EEXIST') {
      const prior = await readOptional(path);
      if (prior?.configSha256 === value.configSha256 && isDeepStrictEqual(prior.phaseEvidence, value.phaseEvidence)) return prior;
    }
    throw error;
  } finally { await unlink(staged).catch(error => { if (error.code !== 'ENOENT') throw error; }); }
}

async function syncPath(path, directory = false) {
  const flags = constants.O_RDONLY | constants.O_NOFOLLOW | (directory ? constants.O_DIRECTORY : constants.O_NONBLOCK);
  const handle = await open(path, flags);
  try {
    if (!directory && !(await handle.stat()).isFile()) throw new Error('Expected an audit file: ' + path);
    await handle.sync();
  } finally { await handle.close(); }
}

async function syncAudit(root, base, names) {
  if (!contains(base, root)) throw new Error('Qualification audit directory is outside its owner: ' + root);
  const directories = new Set();
  for (const name of names) {
    const path = join(root, name);
    await syncPath(path);
    for (let parent = dirname(path); parent !== base; parent = dirname(parent)) directories.add(parent);
  }
  for (const path of [...directories].sort((a, b) => b.length - a.length)) await syncPath(path, true);
  await syncPath(base, true);
}

function contains(root, path) {
  const suffix = relative(root, path);
  return suffix !== '..' && !suffix.startsWith('../') && !isAbsolute(suffix);
}

async function retainedPathUsesWorkspace(workspace, path) {
  const canonical = await canonicalQualificationPath(path);
  if (contains(workspace, path) || contains(workspace, canonical)) return true;
  if (path === canonical) return false;

  // A retained alias can pass through the workspace on its way to a target
  // outside it. Inspect each link encountered instead of just its final path.
  let parent = parse(path).root, links = 0;
  const parts = path.slice(parent.length).split(sep);
  while (parts.length) {
    const next = join(parent, parts.shift());
    if (contains(workspace, next)) return true;
    const info = await lstat(next).catch(error => { if (error.code !== 'ENOENT') throw error; });
    if (!info?.isSymbolicLink()) {
      parent = next;
    } else {
      if (++links > 40) throw new Error('Too many aliases in retained qualification path: ' + path);
      const target = await readlink(next);
      if (isAbsolute(target)) parent = parse(target).root;
      parts.unshift(...target.split(sep));
    }
  }
  return false;
}

async function verifyRetirementOwner(row, report, phase, retiring, cycleRoot, { legacy = false } = {}) {
  const spec = row.spec;
  const checkout = await realpath(spec.checkout);
  const harness = join(checkout, '.insrc/tmp/test-harness');
  const active = await lstat(join(harness, 'active')).catch(error => { if (error.code !== 'ENOENT') throw error; });
  const workspace = join(harness, 'runs', report.runId);
  if (retiring && active) throw new Error('Qualification checkout still has an active owner');
  if (await realpath(workspace) !== workspace) throw new Error('Aliased qualification coordinator journal');
  const actors = join(workspace, 'actors');
  if (!await qualificationRetirementMarker(actors) || !actorsClosed({ workspace })) {
    throw new Error('Exact retirement actor journal is missing or still open');
  }
  const evidenceRoot = await realpath(spec.evidenceRoot);
  const { readPromotionRecord, verifyFailedScenarioShutdown, verifyRawNativeEvidence } = await import('./installer-promotion-evidence.mjs');
  const [{ value: released }, { value: bound, reference: boundReference }, { value: prepared },
    { value: coordinatorAdmission }, { value: retainedAdmission }, { value: diagnostics }] = await Promise.all([
    readPromotionRecord(workspace, 'exact-phase-released.json'),
    readPromotionRecord(workspace, 'exact-phase-bound.json'),
    readPromotionRecord(workspace, 'exact-phase-coordinator.json'),
    readPromotionRecord(workspace, 'exact-phase-start.json'),
    readPromotionRecord(evidenceRoot, 'exact-phase-start.json'),
    readPromotionRecord(evidenceRoot, 'exact-owner-evidence.json'),
  ]);
  if (!report.cleanup.actorClosed || !report.cleanup.daemonClosed || !report.cleanup.transportClosed
    || released?.kind !== 'installer-exact-released-coordinator' || released.schemaVersion !== 1 || released.runId !== report.runId
    || released.actorsRemaining !== 0 || bound?.kind !== 'installer-exact-owned-phase' || bound.schemaVersion !== 1 || bound.evidenceRoot !== evidenceRoot
    || !isDeepStrictEqual(bound.report, phase) || !isDeepStrictEqual(released.bound, boundReference)) {
    throw new Error('Exact phase has unresolved workspace owners');
  }
  if (!isDeepStrictEqual(bound.admission, coordinatorAdmission) || !isDeepStrictEqual(coordinatorAdmission, retainedAdmission)
    || prepared.version !== 1 || prepared.phase !== 'preparing' || prepared.mode !== 'test' || prepared.runId !== report.runId
    || prepared.canonicalRoot !== checkout || prepared.workspace !== workspace
    || !isDeepStrictEqual(bound.coordinator, { ...prepared, phase: 'draining' })) {
    throw new Error('Exact retirement coordinator admission or preparation record changed');
  }
  if (!isDeepStrictEqual(coordinatorAdmission.scenario, spec.scenario)
    || spec.scenario?.mode !== row.mode || spec.scenario?.surface !== row.surface
    || !isDeepStrictEqual(coordinatorAdmission.target, spec.inventory.target)
    || !isDeepStrictEqual(coordinatorAdmission.environment, spec.expectedEnvironment)) {
    throw new Error('Exact retirement admission does not match the planned phase');
  }
  if (diagnostics?.kind !== 'installer-exact-candidate-owner-evidence' || diagnostics.owner?.coordinatorRunId !== report.runId
    || !Array.isArray(diagnostics.captureErrors) || diagnostics.captureErrors.length
    || !isDeepStrictEqual(diagnostics.cleanup, report.cleanup)
    || !report.evidence.some(item => item.path === 'exact-owner-evidence.json')) {
    throw new Error('Exact phase has incomplete retirement diagnostics');
  }
  const receipt = report.evidence.find(item => item.path === 'exact-receipt.json');
  if (!receipt || !isDeepStrictEqual(bound.receipt, receipt)) throw new Error('Exact retirement receipt is missing or unbound');
  const { verifyExactCandidateRetirement } = await import('./installer-qualification-candidate.mjs');
  let transportReference;
  if (!legacy) {
    const { value: transport, reference } = await readPromotionRecord(evidenceRoot, 'exact-transport-closure.json');
    transportReference = reference;
    const expectedTransport = transport.state === 'not-opened' && report.daemonLaunchAttempted === false
      && (coordinatorAdmission.scenario.id === 'native-control' || report.resultCode !== 0)
      ? { state: 'not-opened' }
      : { state: 'closed', endpoint: join(dirname(spec.installation.home), 'qualification.sock'), listening: false,
        sockets: 0, transfers: 0, endpointPresent: false, ownerLockReleased: true };
    if (!isDeepStrictEqual(transport, { schemaVersion: 1, owner: coordinatorAdmission.owner, ...expectedTransport })) {
      throw new Error('Exact phase has no verified private transport closure');
    }
  }
  const { receipt: verified, expectedTransition } = await verifyExactCandidateRetirement(evidenceRoot, receipt, coordinatorAdmission, spec.inventory,
    report, workspace, diagnostics.snapshots, { legacy });
  if (!legacy && !verified.evidence.some(item => isDeepStrictEqual(item, transportReference))) {
    throw new Error('Exact phase has no verified private transport closure');
  }
  const installationId = 'qualification-' + coordinatorAdmission.runId.slice(0, 8);
  const installation = { installationId, daemonEndpoint: { kind: 'unix', address: join(spec.installation.home, 'daemon.sock'), installationId } };
  if (verified.outcome === 'passed') await verifyRawNativeEvidence(evidenceRoot, verified, { verifyShutdown: !legacy, installation });
  else if (!legacy) await verifyFailedScenarioShutdown(evidenceRoot, verified, expectedTransition, report.daemonLaunchAttempted, installation);
  if (prepared.runtimeVersion !== 'v' + verified.runtime.nodeVersion || !(Date.parse(verified.finishedAt) <= Date.parse(released.releasedAt))) {
    throw new Error('Exact retirement coordinator runtime or release timing changed');
  }
  if (retiring) {
    await syncAudit(evidenceRoot, cycleRoot, ['phase.json', 'exact-phase-start.json', ...report.evidence.map(item => item.path)]);
    await syncAudit(workspace, checkout, ['exact-phase-coordinator.json', 'exact-phase-start.json', 'exact-phase-bound.json',
      'exact-phase-released.json', 'child-admissions.jsonl', 'child-results.jsonl', 'child-disposals.jsonl']);
    await syncPath(actors, true);
  }
  return verified;
}

function retainedPlanPaths(spec, ownPhase) {
  if (!spec) return [];
  return [spec.root, spec.checkout, spec.evidenceRoot, spec.candidateRoot, spec.scratchRoot,
    spec.protectedInstallation?.home, spec.protectedInstallation?.endpoint, spec.ide?.executable, spec.ide?.home, spec.java?.executable,
    ...Object.values(spec.files ?? {}).map(item => resolve(spec.root, item.path)),
    ...Object.values(spec.inventory?.artifacts ?? {}).map(item => resolve(spec.candidateRoot, item.path)),
    ...(spec.inventory ? ['release.json', 'candidate-stage.json'].map(name => resolve(spec.candidateRoot, name)) : []),
    ...(!ownPhase ? [spec.installation?.home, spec.installation?.endpoint] : [])].filter(Boolean);
}

async function prepareRetirement(root, cycle, phases, row, record, report, phase) {
  const spec = row.spec;
  if (!isDeepStrictEqual(record.phaseEvidence, phase)) throw new Error('Retained phase report changed: ' + row.id);
  const workspace = report.disposableWorkspace;
  if (row.kind === 'candidate' && spec.inventory && report.scope !== 'guest-exact-candidate') {
    throw new Error('Retained qualification report does not prove exact native closure: ' + row.id);
  }
  // An older exact phase has no deletion inventory. Proceed only after its
  // workspace is already empty or removed through controlled manual cleanup.
  if (workspace === undefined) {
    if (row.kind === 'candidate' && report.scope === 'guest-exact-candidate') {
      const legacy = dirname(spec.installation.home);
      if (legacy === root || !contains(root, legacy) || dirname(legacy) !== await realpath(spec.root)) {
        throw new Error('Legacy qualification workspace is outside its phase');
      }
      const entry = await lstat(legacy).catch(error => { if (error.code !== 'ENOENT') throw error; });
      if (entry && (!entry.isDirectory() || await realpath(legacy) !== legacy || (await readdir(legacy)).length)) {
        throw new Error('Legacy native qualification requires manual reclamation before replay: ' + legacy);
      }
      const receipt = await verifyRetirementOwner(row, report, phase, false, root, { legacy: true });
      if (record.status !== receipt.outcome || record.reportScope !== report.scope) {
        throw new Error('Retained qualification outcome conflicts with verified phase evidence: ' + row.id);
      }
    }
    return;
  }
  const target = spec.inventory?.target;
  if (row.kind !== 'candidate' || !target || record.target !== target.os + '-' + target.arch || report.scope !== 'guest-exact-candidate'
    || !/^[a-f0-9-]{36}$/.test(report.runId ?? '') || !workspace || typeof workspace.path !== 'string') {
    throw new Error('Invalid disposable qualification workspace evidence');
  }
  const marker = join(cycle, row.id + '.retired-' + phase.sha256);
  const retired = await qualificationRetirementMarker(marker);
  const receipt = await verifyRetirementOwner(row, report, phase, !retired, root);
  const inventory = report.evidence.find(item => item.path === 'exact-disposable-workspace.json');
  if (!inventory || !receipt.evidence.some(item => isDeepStrictEqual(item, inventory))) {
    throw new Error('Disposable qualification workspace inventory is missing or unbound');
  }

  const home = spec.installation.home;
  const { path } = workspace;
  if (path !== dirname(home) || dirname(path) !== await realpath(spec.root) || path === root || !contains(root, path)
    || basename(home) !== 'home') throw new Error('Disposable qualification workspace is outside its phase');
  const retained = new Set([cycle, ...phases.flatMap(other => retainedPlanPaths(other.spec, other === row))]);
  for (const other of retained) {
    if (await retainedPathUsesWorkspace(path, other)) {
      throw new Error('Disposable qualification workspace overlaps retained state: ' + other);
    }
  }
  return { workspace, marker, retired, inventory, receipt };
}

async function verifyOllamaRetirement(row, cycle, workspace, receipt, phaseSha256, inventory, retired) {
  const name = row.id + '.ollama-closed-' + phaseSha256 + '.json';
  const path = join(cycle, name);
  const { readPromotionRecord } = await import('./installer-promotion-evidence.mjs');
  const prior = await readPromotionRecord(cycle, name).catch(error => { if (error.code !== 'ENOENT') throw error; });
  const seal = digest => path + '.verified-' + digest;
  const installationId = 'qualification-' + receipt.runId.slice(0, 8);
  const { resolveInstallationLocation } = await import('../out/installer/location.js');
  const location = () => resolveInstallationLocation(installationId, { home: row.spec.installation.home });
  const overlayPrefix = row.id + '.ollama-inventory-' + phaseSha256 + '-';
  if (prior) {
    const proof = prior.value;
    if (proof.schemaVersion !== 1 || proof.kind !== 'qualification-ollama-closure' || proof.phaseSha256 !== phaseSha256
      || !isDeepStrictEqual(proof.workspace, workspace) || !isDeepStrictEqual(proof.owner, receipt.owner)
      || !Array.isArray(proof.attempts) || !await qualificationRetirementMarker(seal(prior.reference.sha256))) {
      throw new Error('Retained qualification Ollama closure changed: ' + row.id);
    }
    for (const attempt of proof.attempts) await verifyOllamaAttemptProof(location(), attempt);
    if (proof.overlay) {
      const name = proof.overlay.path;
      if (typeof name !== 'string' || !name.startsWith(overlayPrefix) || basename(name) !== name
        || !isDeepStrictEqual(await describeQualificationEvidence(cycle, name, { singleLink: true }), proof.overlay)) {
        throw new Error('Retained qualification Ollama inventory changed');
      }
      return { ...proof.overlay, path: join(cycle, name) };
    }
    return;
  }
  if (retired) throw new Error('Retired qualification has no saved Ollama closure');
  const home = row.spec.installation.home;
  const root = join(home, 'deps', 'ollama');
  let recorded;
  const reference = await describeQualificationEvidence(row.spec.evidenceRoot, inventory.path, {
    singleLink: true,
    inspect: { read(bytes) { recorded = JSON.parse(bytes).entries; } },
  });
  if (!isDeepStrictEqual(reference, inventory)) throw new Error('Qualification workspace inventory changed before checking Ollama closure');
  const relativeRoot = relative(workspace.path, root);
  const attemptsPath = relativeRoot + '/.attempts';
  for (const path of Object.keys(recorded)) {
    if (path !== relativeRoot && path !== attemptsPath && !path.startsWith(attemptsPath + '/')) continue;
    const expected = join(workspace.path, path);
    const entry = await lstat(expected).catch(error => { if (error.code !== 'ENOENT') throw error; });
    if (!entry || entry.isSymbolicLink() || await realpath(expected) !== expected) {
      throw new Error('Recorded qualification Ollama evidence is missing or aliased: ' + path);
    }
  }
  const info = await lstat(root).catch(error => { if (error.code !== 'ENOENT') throw error; });
  const facts = [];
  let overlay;
  if (info) {
    if (!info.isDirectory() || await realpath(root) !== root) throw new Error('Aliased qualification Ollama state');
    facts.push(...await inspectOllamaExits(location(), workspace.path, recorded));
    // Log writes and terminal facts can finish after the phase snapshot.
    // Refresh only paths derived from an independently verified service admission.
    const updates = new Map(facts.flatMap(fact => [...fact.updates].map(([path, identity]) => [relative(workspace.path, path), identity])));
    if (updates.size) overlay = await snapshotQualificationOllama(workspace, cycle, overlayPrefix + randomUUID() + '.json', updates);
  }
  const proof = { schemaVersion: 1, kind: 'qualification-ollama-closure', phaseSha256, workspace,
    owner: receipt.owner, attempts: facts.map(({ preparation, service }) => ({ preparation, ...(service && { service }) })),
    ...(overlay && { overlay }) };
  const { BUNDLE_LIMITS } = await import('../out/installer/release-descriptor.js');
  const serialized = JSON.stringify(proof, null, 2) + '\n';
  if (Buffer.byteLength(serialized) > BUNDLE_LIMITS.descriptorBytes) {
    throw new Error('Qualification Ollama closure exceeds the retained evidence limit');
  }
  const digest = createHash('sha256').update(serialized).digest('hex');
  await recordQualificationRetirement(seal(digest));
  await publishOllamaClosure(path, proof);
  if ((await readPromotionRecord(cycle, name)).reference.sha256 !== digest) {
    throw new Error('Qualification Ollama closure changed before retirement');
  }
  await syncPath(cycle, true);
  if (overlay) return { ...overlay, path: join(cycle, overlay.path) };
}

async function publishOllamaClosure(path, proof) {
  const { controlBinding } = await import('../out/installer/native.js');
  const binding = controlBinding();
  const staged = path + '.pending-' + randomUUID();
  const deadline = performance.now() + 5_000;
  try {
    await writeOnce(staged, proof);
    while (true) {
      let lock;
      try { lock = binding.acquire(path + '.lock'); }
      catch (error) {
        if (error.code !== 'busy' || performance.now() >= deadline) throw error;
        await wait(10);
        continue;
      }
      try { binding.publishDirectory(lock, staged, path); }
      catch (error) {
        if (error.code !== 'candidate-exists') throw error;
      } finally { binding.close(lock); }
      return;
    }
  } finally { await unlink(staged).catch(error => { if (error.code !== 'ENOENT') throw error; }); }
}

async function verifyOllamaAttemptProof(location, { preparation, service }) {
  const { parseBoundOllamaAttempt, parseOllamaClosure } = await import('../out/installer/ollama-records.js');
  const { canonicalJson, digest } = await import('../out/installer/release-descriptor.js');
  const attempt = parseBoundOllamaAttempt(location, preparation.attempt);
  parseOllamaClosure(attempt.identity, preparation.closure);
  const binding = { schemaVersion: 1, identitySha256: digest(canonicalJson(attempt.identity)) };
  if (!isDeepStrictEqual(preparation.cleanup, { ...binding, purpose: 'private-stage-disposal' })
    || !isDeepStrictEqual(preparation.disposed, { ...binding, closed: true, stageRemoved: true })) {
    throw new Error('Retained qualification Ollama preparation disposal differs from its attempt');
  }
  if (!service) return;
  const { parseServiceDiagnostic, parseServiceFrame } = await import('../out/installer/ollama-service-records.js');
  const frame = parseServiceFrame(service.frame);
  if (!isDeepStrictEqual(frame.location, location) || !isDeepStrictEqual(frame.attempt, attempt)
    || !isDeepStrictEqual(frame.admission, service.admission)) {
    throw new Error('Qualification Ollama service admission changed');
  }
  if (service.facts.diagnostic) parseServiceDiagnostic(service.admission, service.facts.diagnostic);
  if (service.facts.exit && (!service.workerLock || !/^\d+$/.test(service.workerLock.device)
    || !/^\d+$/.test(service.workerLock.inode))) {
    throw new Error('Qualification Ollama service has no closed worker lock evidence');
  }
  await verifyQualificationOllamaFacts(service.admission, service.facts);
  if (service.logReceipt !== undefined) await verifyOllamaLogReceipt(service);
}

async function verifyOllamaLogReceipt(service) {
  const { parseServiceLogReceipt } = await import('../out/installer/ollama-service-records.js');
  if (!service.facts.exit || !service.workerLock) throw new Error('Qualification Ollama log receipt has no closed worker');
  return parseServiceLogReceipt(service.admission, service.logReceipt);
}

async function inspectOllamaExits(location, workspacePath, recorded) {
  const { closedOllamaAttempts } = await import('../out/installer/ollama-prepare.js');
  const { checkDependencyParents, closurePath, dependencyLockIdentity, dependencyPath, readDependencyRecord, DEPENDENCY_RECORD_LIMIT } =
    await import('../out/installer/ollama-records.js');
  const { cleanupPath, disposedPath } = await import('../out/installer/ollama-cleanup.js');
  const { serviceJson, serviceLogIdentity, serviceLogPaths, servicePaths, SERVICE_FRAME_LIMIT } =
    await import('../out/installer/ollama-service-records.js');
  const { controlBinding } = await import('../out/installer/native.js');
  const inventoried = file => recorded[relative(workspacePath, file)]?.[0];
  const sameFile = (original, identity) => original.slice(0, 3)
    .every((value, index) => Number.isSafeInteger(value) && String(value) === identity[index]);
  function verifyUnlocked(file) {
    const identity = dependencyLockIdentity(file);
    const binding = controlBinding();
    const held = binding.acquire(file);
    try {
      if (!isDeepStrictEqual(dependencyLockIdentity(file), identity)) throw new Error('Qualification Ollama lock changed');
    } finally { binding.close(held); }
    return identity;
  }
  const attempts = await closedOllamaAttempts(location);
  const attemptRoot = dependencyPath(location, 'deps/ollama/.attempts');
  const expectedLocks = new Set(attempts.flatMap(attempt => {
    const record = dependencyPath(location, attempt.identity.recordRelativePath);
    return [record + '.lock', servicePaths(record).lock];
  }));
  const operations = await readdir(attemptRoot).catch(error => { if (error.code !== 'ENOENT') throw error; return []; });
  for (const operation of operations) {
    const directory = join(attemptRoot, operation);
    for (const name of await readdir(directory)) {
      if (name.endsWith('.lock')) {
        const path = join(directory, name);
        if (!expectedLocks.has(path)) throw new Error('Qualification Ollama lock has no matching attempt: ' + name);
        verifyUnlocked(path);
      }
    }
  }
  const facts = [];
  for (const attempt of attempts) {
    const record = dependencyPath(location, attempt.identity.recordRelativePath);
    const readRecord = async (file, limit) => serviceJson(await readDependencyRecord(location, file, limit));
    const supplemental = {};
    const base = basename(record, '.json');
    for (const name of (await readdir(dirname(record))).sort()) {
      if (name.startsWith(base + '.retry') || name.startsWith(base + '.handoff-')) {
        supplemental[name] = await readRecord(join(dirname(record), name));
      }
    }
    const preparation = { attempt, closure: await readRecord(closurePath(record)), cleanup: await readRecord(cleanupPath(record)),
      disposed: await readRecord(disposedPath(record)), supplemental };
    const proof = { preparation, updates: new Map() };
    const service = servicePaths(record);
    const admitted = await lstat(service.admission).catch(error => { if (error.code !== 'ENOENT') throw error; });
    if (!admitted) {
      for (const fact of Object.values(service)) {
        const entry = await lstat(fact).catch(error => { if (error.code !== 'ENOENT') throw error; });
        if (entry) throw new Error('Qualification Ollama service evidence lacks its admission');
      }
      await verifyOllamaAttemptProof(location, proof);
      facts.push(proof);
      continue;
    }
    const frame = await readRecord(service.frame, SERVICE_FRAME_LIMIT);
    const admission = await readRecord(service.admission);
    const serviceFacts = {};
    const refreshableFacts = new Set(['exit', 'result', 'logError', 'diagnostic']);
    // Observe successors first, as the installer does, while the worker can still finish.
    for (const key of ['exit', 'running', 'launch', 'result', 'logError', 'diagnostic']) {
      const fact = service[key];
      if (!await lstat(fact).catch(error => { if (error.code !== 'ENOENT') throw error; })) continue;
      checkDependencyParents(location, fact);
      await describeQualificationEvidence(location.home, relative(location.home, fact), {
        singleLink: true,
        inspect: { maximumBytes: DEPENDENCY_RECORD_LIMIT, read(bytes) { serviceFacts[key] = serviceJson(bytes); } },
        retainIdentity(observed) {
          const identity = qualificationOllamaFileIdentity(observed);
          if (refreshableFacts.has(key)) {
            const original = inventoried(fact);
            if (original && !sameFile(original, identity)) throw new Error('Recorded qualification Ollama service fact was replaced');
            if (!original) proof.updates.set(fact, identity);
          }
        },
      });
    }
    const lock = await lstat(service.lock).catch(error => { if (error.code !== 'ENOENT') throw error; });
    proof.service = { frame, admission, facts: serviceFacts, ...(lock && { workerLock: verifyUnlocked(service.lock) }) };
    await verifyOllamaAttemptProof(location, proof);
    const logs = serviceLogPaths(dependencyPath(location, frame.policy.logsRelativePath), admission);
    if (await lstat(logs.receipt).catch(error => { if (error.code !== 'ENOENT') throw error; })) {
      checkDependencyParents(location, logs.receipt);
      await describeQualificationEvidence(location.home, relative(location.home, logs.receipt), {
        singleLink: true,
        inspect: { maximumBytes: DEPENDENCY_RECORD_LIMIT, read(bytes) { proof.service.logReceipt = serviceJson(bytes); } },
        retainIdentity(observed) {
          const identity = qualificationOllamaFileIdentity(observed);
          const original = inventoried(logs.receipt);
          if (original && !sameFile(original, identity)) throw new Error('Recorded qualification Ollama log receipt was replaced');
          if (!original) proof.updates.set(logs.receipt, identity);
        },
      });
    }
    if (proof.service.logReceipt !== undefined) {
      const receipt = await verifyOllamaLogReceipt(proof.service);
      for (const role of ['active', 'rotated']) {
        const path = logs[role];
        const expected = receipt.logs[role];
        const info = await lstat(path, { bigint: true }).catch(error => { if (error.code !== 'ENOENT') throw error; });
        if (!expected && !info) continue;
        if (!expected || !info || !isDeepStrictEqual(serviceLogIdentity(info), expected)) {
          throw new Error('Qualification Ollama log differs from its worker receipt: ' + role);
        }
        checkDependencyParents(location, path);
        proof.updates.set(path, qualificationOllamaFileIdentity(info));
      }
    } else if (serviceFacts.launch) {
      // An older worker can only refresh the file already inventoried at this path.
      for (const path of [logs.active, logs.rotated]) {
        const info = await lstat(path, { bigint: true }).catch(error => { if (error.code !== 'ENOENT') throw error; });
        if (!info) continue;
        checkDependencyParents(location, path);
        const identity = qualificationOllamaFileIdentity(info);
        const original = inventoried(path);
        if (original && sameFile(original, identity)) proof.updates.set(path, identity);
      }
    }
    facts.push(proof);
  }
  return facts;
}

/** Reconcile the installer-written facts without treating readiness as closure. */
export async function verifyQualificationOllamaFacts(admission, facts) {
  const { parseServiceFact } = await import('../out/installer/ollama-service-records.js');
  const { launch, running, exit, result, logError } = Object.fromEntries(Object.entries(facts)
    .filter(([key]) => key !== 'diagnostic').map(([key, fact]) => [key, parseServiceFact(admission, fact)]));
  if ((launch && launch.state !== 'launch-admitted') || (running && (!launch || running.state !== 'spawned'))
    || (result && !['ready', 'unverified', 'not-started'].includes(result.state))
    || (logError && logError.state !== 'unverified')
    || (exit?.state === 'closed' && (!launch || !Object.hasOwn(exit, 'code') || !Object.hasOwn(exit, 'signal')))
    || (exit?.state === 'not-started' && running) || (result?.state === 'not-started' && (launch || running || exit?.state === 'closed'))) {
    throw new Error('Qualification Ollama service has contradictory launch and exit evidence');
  }
  if (exit?.state === 'closed' || exit?.state === 'not-started') return exit.state;
  if (!exit && result?.state === 'not-started') return result.state;
  throw new Error('Qualification Ollama service has no positive exit evidence');
}

async function verifyAndRetirePhase(root, cycle, phases, row, record) {
  const { phase, report } = await verifyPhaseClosure(row.spec.evidenceRoot);
  if (report.disposableWorkspace !== undefined) {
    const { readPromotionRecord } = await import('./installer-promotion-evidence.mjs');
    const { value: start } = await readPromotionRecord(cycle, row.id + '.start.json');
    if (!isDeepStrictEqual(start, report.retainedCycle)) {
      throw new Error('Retained qualification cycle admission changed: ' + row.id);
    }
  }
  const retirement = await prepareRetirement(root, cycle, phases, row, record, report, phase);
  if (!retirement) return;
  const { workspace, marker, retired, inventory, receipt } = retirement;
  if (record.status !== receipt.outcome || record.reportScope !== report.scope
    || !report.retainedCycle || Object.entries(report.retainedCycle).some(([key, value]) => record[key] !== value)) {
    throw new Error('Retained qualification outcome conflicts with verified phase evidence: ' + row.id);
  }
  let overlay;
  try { overlay = await verifyOllamaRetirement(row, cycle, workspace, receipt, phase.sha256, inventory, retired); }
  catch (cause) { throw new Error('Qualification workspace has no verified Ollama closure: ' + row.id, { cause }); }
  if (!retired) {
    await syncPath(cycle, true);
    await syncPath(dirname(cycle), true);
    await syncPath(root, true);
  }
  await retireQualificationWorkspace(workspace, { checkOnly: retired, evidenceRoot: row.spec.evidenceRoot, inventory, overlay });
  if (!retired) await recordQualificationRetirement(marker);
}

async function readOrRecoverOutcome(root, cycle, config, configSha256, row) {
  const path = join(cycle, row.id + '.outcome.json');
  const prior = await readOptional(path);
  if (row.kind !== 'candidate' || !row.spec.inventory) return prior;
  if (prior && prior.closure !== 'not-run') return prior;
  const start = await readOptional(join(cycle, row.id + '.start.json'));
  const notRun = await readOptional(join(cycle, row.id + '.not-run.json'));
  if (prior || notRun) {
    const workspace = await lstat(dirname(row.spec.installation.home)).catch(error => {
      if (error.code !== 'ENOENT') throw error;
    });
    if (!start || start.id !== row.id || start.target !== config.target || start.mode !== row.mode
      || start.surface !== row.surface || start.kind !== row.kind || start.configSha256 !== configSha256
      || notRun?.schemaVersion !== 1 || notRun.kind !== 'exact-native-not-run' || !isDeepStrictEqual(start, notRun.admission)
      || typeof notRun.reason !== 'string' || !notRun.reason || workspace
      || await readOptional(join(row.spec.evidenceRoot, 'phase.json'))) {
      throw new Error('Exact qualification phase has no verified not-run disposition: ' + row.id);
    }
    if (prior && (prior.phaseEvidence || prior.status !== 'unavailable' || prior.reason !== notRun.reason
      || Object.entries(start).some(([key, value]) => prior[key] !== value))) {
      throw new Error('Retained qualification outcome conflicts with verified phase evidence: ' + row.id);
    }
    return prior ?? publishOutcome(path, { ...start, status: 'unavailable', closure: 'not-run',
      reason: notRun.reason, finishedAt: notRun.finishedAt });
  }
  if (!start) return;
  const { phase, report } = await verifyPhaseClosure(row.spec.evidenceRoot);
  if (start.schemaVersion !== 1 || start.id !== row.id || start.target !== config.target || start.mode !== row.mode
    || start.surface !== row.surface || start.kind !== row.kind || start.configSha256 !== configSha256
    || !Number.isFinite(Date.parse(start.startedAt)) || !isDeepStrictEqual(start, report.retainedCycle)) {
    throw new Error('Interrupted qualification phase does not have a matching retained admission: ' + row.id);
  }
  const recovered = { ...start, closure: 'confirmed', phaseEvidence: phase, reportScope: report.scope };
  const retirement = await prepareRetirement(root, cycle, config.phases, row, recovered, report, phase);
  if (!retirement || !(Date.parse(start.startedAt) <= Date.parse(retirement.receipt.startedAt))) {
    throw new Error('Interrupted qualification phase has no recoverable release evidence: ' + row.id);
  }
  return publishOutcome(path, { ...recovered, status: retirement.receipt.outcome, finishedAt: retirement.receipt.finishedAt,
    ...(report.failure && { reason: report.failure }) });
}

/** Reconcile prior phases before starting the next phase or its supervisor. */
export async function preflightRetainedQualificationPhase(config, phaseId) {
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
  for (const earlier of config.phases.slice(0, config.phases.indexOf(phase))) {
    const record = await readOrRecoverOutcome(root, cycle, config, configSha256, earlier);
    if (record?.configSha256 !== configSha256 || !['confirmed', 'not-run'].includes(record.closure)) {
      throw new Error(`Previous qualification phase has no proven closure: ${earlier.id}`);
    }
    if (record.closure === 'confirmed') {
      await verifyAndRetirePhase(root, cycle, config.phases, earlier, record);
    }
  }
  return { root, cycle, phase, configSha256 };
}

/** Run one target/mode/surface phase. An interrupted owner blocks later phases until reconciled. */
export async function runRetainedQualificationPhase(config, phaseId, supervisor) {
  const { root, cycle, phase, configSha256 } = await preflightRetainedQualificationPhase(config, phaseId);
  const journal = join(cycle, `${phaseId}.start.json`);
  const outcome = join(cycle, `${phaseId}.outcome.json`);
  const key = { target: config.target, mode: phase.mode, surface: phase.surface, id: phaseId };
  const start = { schemaVersion: 1, ...key, configSha256, startedAt: new Date().toISOString(), kind: phase.kind };
  const prior = await readOrRecoverOutcome(root, cycle, config, configSha256, phase);
  if (prior) {
    if (prior.configSha256 !== configSha256 || !['confirmed', 'not-run'].includes(prior.closure)) {
      throw new Error('Prior phase is changed or needs owned recovery');
    }
    if (prior.closure === 'confirmed') {
      await verifyAndRetirePhase(root, cycle, config.phases, phase, prior);
    }
    return prior;
  }

  const exact = phase.kind === 'candidate' && phase.spec.inventory;
  if (!exact) await writeOnce(journal, start);
  let result;
  if (phase.kind === 'unavailable' || phase.kind === 'deferred') {
    if (typeof phase.reason !== 'string' || !phase.reason.trim()) throw new Error('An unavailable or deferred phase requires an exact reason');
    result = { status: phase.kind, closure: 'not-run', reason: phase.reason };
  } else {
    const evidenceRoot = await realpath(phase.spec.evidenceRoot);
    const suffix = relative(root, evidenceRoot);
    if (!suffix || suffix === '..' || suffix.startsWith('../')) throw new Error('Qualification evidence must be under its owned cycle root');
    let failed, observed, admitted = false;
    try {
      const spec = exact ? { ...phase.spec, retainedCycle: start, ...(supervisor && { supervisor }),
        async admitRetainedCycle() { await writeOnce(journal, start); admitted = true; } } : phase.spec;
      if (exact) {
        const { runExactInstallerQualificationPhase } = await import('./run-exact-installer-qualification.mjs');
        observed = await runExactInstallerQualificationPhase(spec, observeQualificationEnvironment);
      } else {
        observed = await (phase.kind === 'fixture' ? runInstallerFixturePhase : runInstallerQualificationPhase)(spec);
      }
    } catch (error) {
      if (exact && !admitted) throw error;
      failed = error.message;
    }
    if (observed?.status === 'unavailable' && !observed.retained) {
      if (exact) {
        if (admitted) throw new Error('An admitted qualification phase cannot be marked not-run');
        await writeOnce(journal, start);
        await writeOnce(join(cycle, phaseId + '.not-run.json'), {
          schemaVersion: 1, kind: 'exact-native-not-run', admission: start, reason: observed.reason, finishedAt: new Date().toISOString(),
        });
        await syncPath(cycle, true);
        await syncPath(dirname(cycle), true);
        await syncPath(root, true);
      }
      result = { status: 'unavailable', closure: 'not-run', reason: observed.reason };
    } else try {
      const { report, phase: phaseEvidence } = await verifyPhaseClosure(evidenceRoot);
      const reason = failed ?? observed?.reason;
      const status = observed?.status === 'unavailable' ? 'unavailable' : failed || report.resultCode !== 0 ? 'failed' : 'passed';
      result = { status, closure: 'confirmed', phaseEvidence, reportScope: report.scope, ...(reason && { reason }) };
    } catch (error) {
      // A retained exact start can be reconciled from the released report on
      // retry. Publishing a terminal outcome here would hide that evidence.
      if (exact) throw error;
      result = { status: 'failed', closure: 'uncertain', reason: [failed, error.message].filter(Boolean).join('. ') };
    }
  }
  const final = await publishOutcome(outcome, { ...start, ...result, finishedAt: new Date().toISOString() });
  if (final.closure === 'confirmed') {
    try { await verifyAndRetirePhase(root, cycle, config.phases, phase, final); }
    catch (error) { throw Object.assign(error, { retirementPending: true }); }
  }
  return final;
}

if (process.argv[1] && pathToFileURL(resolve(process.argv[1])).href === import.meta.url) {
  try {
    const config = JSON.parse(await readFile(process.argv[2], 'utf8'));
    const row = config.phases?.find(phase => phase.id === process.argv[3]);
    let supervisor;
    if (process.argv[4] === '--guest-supervisor') {
      const attempt = process.argv[5];
      if (attempt && !/^supervisor-retry-[a-zA-Z0-9]{6}$/.test(attempt)) throw new Error('Invalid exact guest supervisor attempt');
      const evidenceRoot = await realpath(row.spec.evidenceRoot);
      const directory = attempt ? join(evidenceRoot, attempt) : evidenceRoot;
      if (await realpath(directory) !== directory) throw new Error('Aliased exact guest supervisor admission');
      const start = await readOptional(join(directory, 'supervisor-admission.json'));
      if (start?.phaseId !== row.id || start.kind !== 'installer-exact-guest-supervisor') throw new Error('Missing exact guest supervisor admission');
      const remainingMs = start.remainingMs - (Date.now() - Date.parse(start.admittedAt));
      supervisor = { supervisorMs: start.supervisorMs, remainingMs };
    }
    const outcome = await runRetainedQualificationPhase(config, process.argv[3], supervisor);
    process.stdout.write(JSON.stringify(outcome) + '\n');
    process.exitCode = outcome.status === 'failed' ? 1 : 0;
  } catch (error) {
    process.stderr.write(`${error.message}\n`);
    process.exitCode = error.retirementPending ? 2 : 1;
  }
}
