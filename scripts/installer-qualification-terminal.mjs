import { existsSync } from 'node:fs';
import { createHmac, timingSafeEqual } from 'node:crypto';
import { copyFile, lstat, open, readFile, readdir, realpath, statfs, writeFile } from 'node:fs/promises';
import { join, relative } from 'node:path';
import { setTimeout as wait } from 'node:timers/promises';
import { parseInstaller, parseManagerRequest, parseReleaseManifest } from '../out/installer/schemas.js';
import { parseDevReleaseReceipt } from '../out/installer/dev.js';
import { parseQualificationReleaseContent, parseReleaseDescriptor } from '../out/installer/release-descriptor.js';
import { managerInspectionFlag } from '../out/installer/manager-observation.js';
import { readShutdownExit } from '../out/installer/lifetime-receipts.js';
import { parseShutdownCompletion } from '../out/installer/lifecycle-evidence.js';
import { MAX_CONTROL_BYTES } from '../out/installer/contracts.js';
import { ControllerStore, inspectController, readPrivateOperationData, resolveInstalledReleaseDirectory } from '../out/installer/controller-store.js';
import { readDevCutover, readDevPlacement } from '../out/installer/dev-cutover.js';
import { devWorkerPaths, readVerifiedDevSourceResult } from '../out/installer/dev-worker.js';
import { readBoundedFile } from '../out/installer/safe-zip.js';
import { describeQualificationEvidence, sameQualificationFile } from './installer-qualification-evidence.mjs';

const quote = value => "'" + value.replaceAll("'", "'\\''") + "'";
function requireSuccess(result, role) {
  if (result.code !== 0 || result.signal || result.timedOut || result.interrupted || result.launchError) {
    throw new Error(role + ' did not finish successfully: ' + result.log);
  }
}

async function terminalTail(log) {
  if (!existsSync(log)) return '';
  const file = await open(log);
  try {
    const { size } = await file.stat();
    const bytes = Buffer.alloc(Math.min(size, 256 * 1024));
    const { bytesRead } = await file.read(bytes, 0, bytes.length, size - bytes.length);
    return bytes.subarray(0, bytesRead).toString('utf8').replace(/\x1b\[[0-?]*[ -/]*[@-~]/g, '').replaceAll('\r', '');
  } finally { await file.close(); }
}

/** Drive the unchanged released launcher in a real POSIX PTY. Only registered
 * install, upgrade, consent and TUI-exit inputs are supplied. */
export async function executeQualificationTerminal({ run, scope, launcher, location, mode, source, operationId, env,
  evidenceRoot, signal, upgrade, installOllama, interactiveBudgetMs = run.budgets.fileMs }) {
  const command = ['/bin/sh', launcher, '--home', location.home, '--installation-id', location.installationId, '--operation-id', operationId];
  const macos = process.platform === 'darwin';
  // BSD script rejects Node's stdin socket. Forward its bytes through a pipe
  // inside the owned group while passing the launcher arguments unchanged.
  const terminal = macos ? '/bin/bash' : '/usr/bin/script';
  const args = macos ? ['-c', 'exec /usr/bin/script "$@" < <(/bin/cat)', 'qualification-terminal', '-q', '/dev/null', ...command]
    : ['-q', '-e', '-c', command.map(quote).join(' '), '/dev/null'];
  const log = join(evidenceRoot, operationId + '.terminal.log');
  const prompts = new Map(upgrade ? [[/Upgrade [^\n]+ to [^\n]+\? \[y\/N\]/, 'y\n']]
    : [[/Delivery mode: bundle or dev/, mode + '\n'],
      [/GitHub repository \[insors-ai\/insrc\]/, '\n'], [/Release channel \[stable\]/, '\n'],
      [/Source repository URL:/, source.repository + '\n'], [/Source branch:/, source.branch + '\n']]);
  prompts.set(/Install and start Ollama [^\n]+\? \[y\/N\]/, installOllama ? 'y\n' : 'n\n');
  prompts.set(/(?:Upgrade|Install) this installation at [^\n]+\? \[y\/N\]/, 'y\n');
  let write, finished = false, sawTui = false;
  const completion = scope.start(terminal, args, { cwd: run.root, env, logPath: log, budgetMs: interactiveBudgetMs,
    ownerChannel: { initial: '', connect(channel) { write = channel.write; return () => { write = undefined; }; } },
  }).finally(() => { finished = true; });
  void completion.catch(() => {});
  while (!finished && !signal.aborted) {
    const text = await terminalTail(log);
    for (const [prompt, answer] of prompts) {
      if (write && prompt.test(text)) { write(answer); prompts.delete(prompt); break; }
    }
    // The released launcher can hand over directly from activation. The caller
    // verifies the installed daemon after the TUI exits through this terminal.
    if (!sawTui && write && /(?:^|\n)\s*1:Daemon\s+2:Repos\s+3:Workflows\b/.test(text) && /\bq\s+quit\b/.test(text)) {
      sawTui = true;
      write('q');
    }
    await wait(100);
  }
  signal.throwIfAborted();
  requireSuccess(await completion, 'Native terminal');
  if (!sawTui) throw new Error('Native terminal did not observe the installed TUI');
  return describeQualificationEvidence(evidenceRoot, relative(evidenceRoot, log), { singleLink: true });
}

async function readManagerOutput(result) {
  requireSuccess(result, 'Installed manager');
  const lines = (await readFile(result.log, 'utf8')).trim().split('\n');
  return lines.filter(line => line.startsWith('{')).map(line => JSON.parse(line));
}

async function readEvidence(file) {
  return JSON.parse((await readBoundedFile(file, 64 * 1024)).toString('utf8'));
}

async function recordExactDevVersion(location, placement, operationId, observed, evidenceRoot) {
  const { directory, binding, preparation } = placement;
  const link = readDevPlacement(location), cutover = readDevCutover(location, operationId);
  if (link.kind !== 'link' || link.target !== binding.versionName || await realpath(join(location.home, 'daemon')) !== directory
    || cutover?.phase !== 'ready' || cutover.ready.instanceId !== observed.daemon.instanceId
    || cutover.successor.releaseId !== observed.daemon.releaseId || binding.operationId !== operationId) {
    throw new Error('Exact dev launch does not match the committed physical cutover');
  }
  const paths = devWorkerPaths(location.home, preparation);
  const result = await readVerifiedDevSourceResult(location.home, preparation);
  const build = await readEvidence(join(paths.workspace, 'prepared.json'));
  const closure = await readEvidence(paths.closure);
  if (result.outcome !== 'prepared' || paths.checkout !== directory || paths.stage !== directory || build.runId !== preparation.coordinatorRunId
    || build.canonicalRoot !== directory || build.runtimeExecutable !== observed.selected.node || build.buildExitCode !== 0
    || result.inventorySha256 !== binding.inventorySha256 || existsSync(join(location.home, 'dev/checkouts', preparation.attemptId))
    || existsSync(join(location.home, 'install/staging', `${operationId}-${preparation.attemptId}`))) {
    throw new Error('Exact dev payload lacks its in-place owned build and closure');
  }
  for (const name of ['out', 'node_modules']) {
    const expected = join(directory, name);
    if (await realpath(expected) !== expected) throw new Error('Exact dev runtime tree is outside the built version');
  }
  const timingFile = join(paths.workspace, 'dev-build-timing.json');
  const workerTiming = existsSync(timingFile) ? await readEvidence(timingFile) : null;
  if (workerTiming && workerTiming.runId !== build.runId) throw new Error('Dev build timing belongs to another worker');
  const operations = join(location.home, 'install', 'operations', operationId);
  const stamp = async file => (await lstat(file)).mtimeMs;
  const capacity = await statfs(directory);
  const data = { binding, cutover, build, closure, workerTiming, runtimeTrees: { built: directory, staged: paths.stage },
    durability: { passed: true, barrier: process.platform === 'darwin' ? 'F_FULLFSYNC' : 'syncfs', proof: 'committed-version-binding' },
    freeBytes: capacity.bsize * capacity.bavail,
    observedAtMs: { workerResult: await stamp(paths.result), durableBinding: await stamp(join(location.home, 'install', 'dev-versions', `${binding.releaseId}.json`)),
      symlinkStaged: await stamp(join(location.home, 'daemon')), cutoverReady: await stamp(join(operations, 'dev-cutover.json')),
      selectionCommitted: await stamp(join(location.home, 'install', 'controller.json')) },
  };
  if (cutover.prior.kind === 'link') {
    if (cutover.lifecycle.kind === 'running') {
      const exits = join(location.home, 'install', 'shutdown-receipts', operationId);
      const entries = await readdir(exits);
      if (entries.length !== 1 || !/^[a-f0-9]{64}\.json$/.test(entries[0])) throw new Error('Exact dev cutover lacks its owned shutdown receipt');
      data.observedAtMs.predecessorExit = await stamp(join(exits, entries[0]));
    }
    const store = ControllerStore.acquire(location);
    try { data.retirement = store.readDevRetirement(binding.releaseId) ?? null; }
    finally { store.close(); }
    if (!data.retirement || data.retirement.predecessor.versionName !== cutover.prior.target) throw new Error('Dev upgrade has no exact predecessor retirement record');
    const previous = join(location.home, cutover.prior.target);
    data.retirement.placementPresent = existsSync(previous);
    if (data.retirement.phase === 'removed') {
      if (data.retirement.placementPresent || existsSync(join(location.home, `.retiring-${cutover.prior.target}`))) throw new Error('Retired predecessor still occupies a code directory');
      for (const kind of ['git', 'scratch']) {
        const archive = join(location.home, 'install', 'dev-retirements', `${binding.releaseId}.${kind}`);
        if (!(await lstat(archive)).isDirectory()) throw new Error('Retired predecessor metadata is missing');
      }
    }
    data.observedAtMs.retirement = await stamp(join(location.home, 'install', 'dev-retirements', `${binding.releaseId}.json`));
  }
  const name = binding.releaseId + '.dev-layout.json';
  await writeFile(join(evidenceRoot, name), JSON.stringify(data, null, 2) + '\n', { flag: 'wx', mode: 0o600 });
  return name;
}

export async function observeExactInstallation({ run, scope, location, mode, expected, target, env, evidenceRoot, operationId, predecessorId }) {
  const placement = resolveInstalledReleaseDirectory(location, expected.releaseId), { directory } = placement;
  const receiptName = mode === 'bundle' ? '.release.json' : '.dev-release.json';
  const installed = JSON.parse(await readFile(join(directory, receiptName), 'utf8'));
  const manifest = mode === 'bundle' ? (installed.schemaVersion === 3
    ? parseQualificationReleaseContent(installed, { target }) : parseReleaseDescriptor(installed, { target })).manifest
    : parseReleaseManifest(parseDevReleaseReceipt(installed).manifest, { target });
  if (manifest.releaseId !== expected.releaseId || manifest.sourceCommit !== expected.sourceCommit
    || (expected.payloadSha256 && manifest.payloadSha256 !== expected.payloadSha256)) throw new Error('Installed receipt differs from the exact selected release');
  const executable = join(location.home, 'runtimes', manifest.runtime.version, [target.os, target.arch, target.baseline].join('-'),
    manifest.runtime.sha256, 'distribution/bin/node');
  const manager = join(directory, manifest.managerEntry);
  const inspectionLog = expected.releaseId + '.inspect.log';
  const result = await scope.start(executable, [manager, managerInspectionFlag, '--home', location.home, '--installation-id', location.installationId, '--operation-id', operationId],
    { cwd: directory, env, logPath: join(evidenceRoot, inspectionLog), budgetMs: run.budgets.fileMs });
  const observed = parseInstaller('installationInspection', (await readManagerOutput(result)).at(-1));
  if (observed.status !== 'ready' || observed.selected?.releaseId !== expected.releaseId || observed.daemon?.releaseId !== expected.releaseId
    || observed.launch?.operationId !== operationId || (predecessorId === undefined && observed.launch.match !== 'last')
    || observed.last?.operationId !== operationId || observed.last.phase !== 'ready'
    || observed.selected.node !== executable || observed.selected.managerEntry !== manager || observed.daemon.endpoint.address !== location.daemonEndpoint.address) {
    throw new Error('Actual installed manager did not verify the exact running daemon');
  }
  const evidenceNames = [inspectionLog];
  if (predecessorId !== undefined) {
    // The installer projection intentionally correlates only fresh installs.
    // Upgrade correlation comes from this operation's durable intent and selection.
    const state = inspectController(location);
    const result = state.kind === 'present' ? state.snapshot.lastResult : undefined;
    const intent = parseManagerRequest(readPrivateOperationData(location, operationId, 'intent'));
    if (state.kind !== 'present' || state.snapshot.revision !== observed.revision || state.snapshot.operation
      || result?.operationId !== operationId || result.phase !== 'ready' || result.errorCode
      || result.predecessorId !== predecessorId || result.candidateId !== expected.releaseId
      || intent.action !== 'upgrade' || intent.operationId !== operationId || intent.installationId !== location.installationId) {
      throw new Error('Actual installed manager did not observe the accepted upgrade transition');
    }
    const transition = expected.releaseId + '.upgrade-intent.json';
    await writeFile(join(evidenceRoot, transition), JSON.stringify({ intent, result, revision: observed.revision }) + '\n',
      { flag: 'wx', mode: 0o600 });
    evidenceNames.push(transition);
  }
  const copy = expected.releaseId + '.installed.json';
  await copyFile(join(directory, receiptName), join(evidenceRoot, copy));
  if (placement.binding) evidenceNames.push(await recordExactDevVersion(location, placement, operationId, observed, evidenceRoot));
  const runtime = await describeQualificationEvidence(location.home, relative(location.home, executable), { singleLink: true });
  return {
    executable, manager, operationId: observed.launch.operationId, instanceId: observed.daemon.instanceId,
    releaseId: manifest.releaseId, sourceCommit: manifest.sourceCommit, runtime,
    ...(placement.binding && { versionDirectory: directory }),
    evidence: await Promise.all([...evidenceNames, copy].map(path => describeQualificationEvidence(evidenceRoot, path, { singleLink: true }))),
  };
}

export function verifyRetainedShutdownExit({ frame, identity }, expected) {
  const { device, inode, completionNonce } = identity ?? {};
  if (!/^[0-9]+$/.test(device ?? '') || !/^[0-9]+$/.test(inode ?? '') || !/^[a-f0-9]{64}$/.test(completionNonce ?? '')
    || frame?.schemaVersion !== 1 || Object.keys(frame).length !== 3 || !/^[a-f0-9]{64}$/.test(frame.seal ?? '')) {
    throw new Error('Invalid retained shutdown frame');
  }
  const seal = createHmac('sha256', Buffer.from(completionNonce, 'hex'))
    .update(JSON.stringify([device, inode, frame.receipt])).digest();
  if (!timingSafeEqual(seal, Buffer.from(frame.seal, 'hex'))) throw new Error('Retained shutdown frame seal did not verify');
  return parseShutdownCompletion(frame.receipt, { ...expected, completionNonce });
}

export async function retainExactExit(location, operationId, instanceId, evidenceRoot, { hostSmoke = false } = {}) {
  const directory = join(location.home, 'install', 'shutdown-receipts', operationId);
  const entries = await readdir(directory);
  if (entries.length !== 1 || !/^[a-f0-9]{64}\.json$/.test(entries[0])) throw new Error('Expected one durable shutdown receipt for the exact operation');
  const name = entries[0], completionNonce = name.slice(0, -5);
  const filename = join(directory, name);
  const original = await lstat(filename, { bigint: true });
  const request = { operationId, mode: 'graceful', expectedInstanceId: instanceId, completionNonce,
    completionEndpoint: location.daemonEndpoint.address };
  readShutdownExit(location, request, { readOnly: true });
  const copy = operationId + '.exit.json';
  if (hostSmoke) {
    await copyFile(filename, join(evidenceRoot, copy));
    return describeQualificationEvidence(evidenceRoot, copy, { singleLink: true });
  }
  let frame, retainedIdentity;
  await describeQualificationEvidence(location.home, relative(location.home, filename), {
    singleLink: true,
    inspect: { maximumBytes: MAX_CONTROL_BYTES, read(bytes) { frame = JSON.parse(bytes); } },
    retainIdentity(identity) { retainedIdentity = identity; },
  });
  if (!sameQualificationFile(original, retainedIdentity)) throw new Error('Shutdown receipt changed before retention');
  const verified = { frame, identity: { device: retainedIdentity.dev.toString(), inode: retainedIdentity.ino.toString(), completionNonce } };
  verifyRetainedShutdownExit(verified, request);
  await writeFile(join(evidenceRoot, copy), JSON.stringify(verified) + '\n', { flag: 'wx', mode: 0o600 });
  return describeQualificationEvidence(evidenceRoot, copy, { singleLink: true });
}

export async function stopExactInstallation({ run, scope, location, observed, operationId, env, evidenceRoot, hostSmoke = false }) {
  const logPath = join(evidenceRoot, operationId + '.manager.log');
  const frame = JSON.stringify({ protocolVersion: 1, operationId, installationId: location.installationId, action: 'stop', shutdownMode: 'graceful' }) + '\n';
  const result = await scope.start(observed.executable, [observed.manager, '--home', location.home, '--installation-id', location.installationId],
    { cwd: location.home, env, logPath, budgetMs: run.budgets.fileMs, ownerChannel: { initial: frame, connect(channel) { channel.end(); } } });
  const event = parseInstaller('managerEvent', (await readManagerOutput(result)).at(-1));
  if (event.operationId !== operationId || event.state.phase !== 'stopped' || event.state.errorCode) throw new Error('Installed manager did not confirm graceful stop');
  try { await lstat(location.daemonEndpoint.address); throw new Error('Daemon endpoint remains after stop'); }
  catch (error) { if (error.code !== 'ENOENT') throw error; }
  return [await describeQualificationEvidence(evidenceRoot, relative(evidenceRoot, logPath), { singleLink: true }),
    await retainExactExit(location, operationId, observed.instanceId, evidenceRoot, { hostSmoke })];
}
