import assert from 'node:assert/strict';
import { once } from 'node:events';
import type { ChildProcess } from 'node:child_process';
import { existsSync, linkSync, mkdirSync, readFileSync, readdirSync, lstatSync, unlinkSync, writeFileSync } from 'node:fs';
import { dirname, join, relative, isAbsolute } from 'node:path';
import { fileURLToPath } from 'node:url';
import { setTimeout as delay } from 'node:timers/promises';
import { ollamaFixture } from './_ollama-fixture.js';
import { prepareOllama, closedOllamaAttempts } from '../ollama-prepare.js';
import { startOllamaService } from '../ollama-service.js';
import { serviceAdmission, servicePaths } from '../ollama-service-records.js';
import { dependencyPort } from '../dependencies.js';
import { canonicalJson, digest } from '../release-descriptor.js';
import { spawnFixture, stopOwnedChildren } from '../../daemon/tools/__tests__/_proc.js';
import { privateRuntimeTest } from './_private-runtime-test.js';
import { observeOllamaReads } from './_ollama-read-sentinel.js';
import { cleanupOllamaInstallAttempt } from '../ollama-recovery.js';
import { createDependencyOperationContext, createDependencyRetryContext } from '../dependency-context.js';
import io from 'node:fs/promises';
import { syncBuiltinESMExports } from 'node:module';
import { runtimeStorePaths } from '../runtime-policy.js';

function serviceTest(title: string, run: () => Promise<void>): void {
  privateRuntimeTest(import.meta.url, title, run);
}

const driver = fileURLToPath(new URL('./ollama-service-worker-fixture.mjs', import.meta.url));
const inspector = fileURLToPath(new URL('./ollama-inspect-fixture.mjs', import.meta.url));
async function until(check: () => boolean, budget = 5000) {
  const end = performance.now() + budget;
  while (!check()) { if (performance.now() > end) throw new Error('owned service fixture did not reach its recorded state'); await delay(10); }
}
async function fixture() {
  const base = await ollamaFixture(), children: ChildProcess[] = [];
  const workerDiagnostics = new Map<ChildProcess, string>();
  const diagnostics = () => JSON.stringify(children.map(child => ({ exitCode: child.exitCode, signal: child.signalCode, stderr: workerDiagnostics.get(child) ?? '' })));
  const input = await base.input(), prepared = await prepareOllama(base.location, input.policy, input.offer, base.context(), { recheck: base.recheck, transport: base.transport });
  const record = join(base.home, prepared.identity.recordRelativePath), paths = servicePaths(record), state = join(base.root, 'service-state');
  let launches = 0;
  const launch = async (_frame: unknown, file: string, mode = 'ready') => {
    assert.equal(existsSync(paths.admission), true, 'durable admission precedes any retained process');
    launches++; const child = base.capture.trackChild(spawnFixture(base.options.runtime.node, [driver, base.home, file, mode], { stdio: ['ignore', 'ignore', 'pipe'] })); children.push(child);
    workerDiagnostics.set(child, '');
    child.stderr!.on('data', (bytes: Buffer) => { workerDiagnostics.set(child, ((workerDiagnostics.get(child) ?? '') + bytes.toString()).slice(-8192)); });
    child.on('error', () => {}); await once(child, 'spawn');
    return { started: true };
  };
  const stop = async () => {
    if (children.some(child => child.exitCode === null && child.signalCode === null)) { mkdirSync(state, { recursive: true }); writeFileSync(join(state, 'stop'), 'close owned fixture'); }
    for (const child of children) if (child.exitCode === null && child.signalCode === null) await once(child, 'close');
  };
  const inspectFresh = async (framePath = paths.frame) => {
    const child = base.capture.trackChild(spawnFixture(base.options.runtime.node, [inspector, framePath], { stdio: ['ignore', 'pipe', 'pipe'] })); children.push(child);
    let result = '', diagnostic = ''; child.stdout!.on('data', (data: Buffer) => { result += data.toString(); assert.ok(result.length <= 16384); }); child.stderr!.on('data', (data: Buffer) => { diagnostic = (diagnostic + data.toString()).slice(-8192); });
    assert.deepEqual(await once(child, 'close'), [0, null], diagnostic); return JSON.parse(result) as { ollama: string; recommendations: string[] };
  };
  return { ...base, prepared, record, paths, state, children, launch, count: () => launches, stop, inspectFresh, diagnostics,
    // Positive real-worker paths include full private-runtime verification.
    // Keep their finite budget aligned with production, not the presence probe.
    service: { workerEntrypoint: driver, recheck: base.recheck, readinessMs: 30_000, launch },
    async cleanup() { try { await stop(); } finally { await stopOwnedChildren(children); await base.cleanup(); } } };
}
function attemptBytes(root: string): unknown {
  return readdirSync(root).sort().map(name => { const file = join(root, name); return [name, lstatSync(file).isDirectory() ? attemptBytes(file) : readFileSync(file).toString('base64')]; });
}
function replacePayload(f: Awaited<ReturnType<typeof fixture>>): () => void {
  const inventoryFile = join(f.prepared.directory, 'inventory.json'), receiptFile = join(f.prepared.directory, '.ollama-receipt.json'), dataFile = join(f.prepared.directory, 'lib/data.dat');
  const inventoryBytes = readFileSync(inventoryFile), receiptBytes = readFileSync(receiptFile), dataBytes = readFileSync(dataFile);
  const inventory = JSON.parse(inventoryBytes.toString()), changed = Buffer.alloc(dataBytes.length, 2);
  inventory.files.find((file: { path: string }) => file.path === 'lib/data.dat').sha256 = digest(changed);
  const replacedInventory = canonicalJson(inventory), receipt = JSON.parse(receiptBytes.toString()); receipt.inventorySha256 = digest(replacedInventory);
  writeFileSync(dataFile, changed); writeFileSync(inventoryFile, replacedInventory); writeFileSync(receiptFile, canonicalJson(receipt));
  return () => { writeFileSync(dataFile, dataBytes); writeFileSync(inventoryFile, inventoryBytes); writeFileSync(receiptFile, receiptBytes); };
}

serviceTest('parent runtime failure and delayed resolution precede service admission and readiness', async () => {
  const f = await fixture(), open = io.open, completion = runtimeStorePaths(f.home, f.options.runtime.identity).completion;
  let release!: () => void, reached!: () => void, pending: Promise<unknown> | undefined, opens = 0;
  const barrier = new Promise<void>(resolve => { reached = resolve; }), released = new Promise<void>(resolve => { release = resolve; });
  try {
    io.open = async (...args) => { if (String(args[0]) === completion) throw Object.assign(new Error('exact runtime read failure'), { code: 'EIO' }); return open(...args); };
    syncBuiltinESMExports();
    await assert.rejects(startOllamaService(f.location, f.prepared, f.context(), f.service), { code: 'runtime-invalid' });
    assert.equal(existsSync(f.paths.frame), false); assert.equal(existsSync(f.paths.admission), false); assert.equal(f.count(), 0);
    io.open = async (...args) => { if (String(args[0]) === completion) { opens++; reached(); await released; } return open(...args); };
    syncBuiltinESMExports();
    pending = startOllamaService(f.location, f.prepared, f.context(), { ...f.service, readinessMs: 50,
      launch: async () => ({ started: false }) });
    await Promise.race([barrier, pending.then(() => assert.fail('resolution barrier was skipped'))]);
    await delay(150); // Longer than readiness, but still before admission.
    assert.equal(existsSync(f.paths.frame), false); assert.equal(existsSync(f.paths.admission), false);
    release(); const report = await pending as { ollama: string; blockers: string[] };
    assert.equal(report.ollama, 'unavailable'); assert.equal(opens, 1);
    assert.ok(report.blockers.includes('Ollama supervisor did not start; inspect the private installation and retry inspection.'));
    assert.equal(JSON.parse(readFileSync(f.paths.result, 'utf8')).state, 'not-started');
  } finally {
    release?.(); await pending?.catch(() => {}); io.open = open; syncBuiltinESMExports(); await f.cleanup();
  }
});

serviceTest('reuse-and-service-admission-never-rehash-installed-files', async () => {
  const f = await fixture(); let inspecting = false;
  const observer = observeOllamaReads(f.prepared.directory, async file => {
    const name = relative(f.prepared.directory, file).replaceAll('\\', '/');
    if (inspecting && name !== '..' && !name.startsWith('../') && !isAbsolute(name)) assert.ok(['inventory.json', '.ollama-receipt.json'].includes(name), 'Status must not open Ollama payload files');
  });
  try {
    const data = join(f.prepared.directory, 'lib/data.dat');
    writeFileSync(data, Buffer.alloc(lstatSync(data).size, 3));
    assert.equal((await startOllamaService(f.location, f.prepared, f.context(), f.service)).ollama, 'ready');
    inspecting = true;
    try { assert.equal((await dependencyPort(f.target, f.location, f.options).inspect(f.location)).ollama, 'ready'); }
    finally { inspecting = false; }
    const reused = await startOllamaService(f.location, f.prepared, f.context(), { ...f.service,
      launch: async () => { throw new Error('retained service must not launch again'); } });
    assert.equal(reused.ollama, 'ready'); assert.equal(f.count(), 1);
    assert.ok(observer.reads.length > 0); assert.ok(observer.reads.every(read => read.file !== 'lib/data.dat'));
  } finally { observer.restore(); await f.cleanup(); }
});

serviceTest('transient-presence-probe-timeout-preserves-service-readiness-window', async () => {
  const f = await fixture(); let probes = 0;
  try {
    const report = await startOllamaService(f.location, f.prepared, f.context(), { ...f.service, readinessMs: 8000,
      recheck: async signal => {
        if (++probes === 2) {
          await delay(3100, undefined, { signal });
          const check = await f.recheck(signal);
          return { ...check, report: { ...check.report, ollama: 'unavailable', blockers: ['Transient presence-probe deadline'] } };
        }
        return f.recheck(signal);
      } });
    assert.equal(report.ollama, 'ready'); assert.ok(probes >= 3); assert.equal(f.count(), 1);
  } finally { await f.cleanup(); }
});

serviceTest('service-admission-is-durable-and-distinct-from-finite-preparation-drain', async () => {
  const f = await fixture();
  const keys = ['ANTHROPIC_API_KEY', 'OPENAI_API_KEY', 'MISTRAL_API_KEY', 'NODE_OPTIONS', 'NODE_PATH'];
  const saved = keys.map(key => process.env[key]);
  try {
    for (const key of keys) process.env[key] = key === 'NODE_OPTIONS' ? '--no-warnings' : 'harmless-test-sentinel';
    const report = await startOllamaService(f.location, f.prepared, f.context(), f.service); assert.equal(report.ollama, 'ready'); assert.equal(f.count(), 1);
    assert.equal((await closedOllamaAttempts(f.location)).length, 1, 'retained service is not an unclosed preparation actor');
    assert.equal(f.children[0]!.exitCode, null); assert.equal(readFileSync(join(f.home, 'application-data'), 'utf8'), 'retain');
    const launch = JSON.parse(readFileSync(join(f.root, 'launch-arguments.json'), 'utf8'));
    assert.equal(launch.executable, join(f.prepared.directory, f.prepared.policy.layout.executable)); assert.deepEqual(launch.argv, ['serve']);
    const args = JSON.parse(readFileSync(join(f.state, 'arguments.json'), 'utf8'));
    assert.deepEqual(args.argv, ['serve']); assert.equal(args.credential, false); assert.equal(args.nodeOptions, false);
    assert.equal(args.environment.OLLAMA_MODELS, f.prepared.offer.modelsDirectory); assert.equal(args.environment.HOME, dirname(f.prepared.offer.modelsDirectory));
    assert.equal(args.environment.OLLAMA_HOST, new URL(f.endpoint).host);
    await f.stop(); // inspect a closed log epoch, outside the atomic rotation window
    const logs = f.prepared.offer.logsDirectory;
    const files = readdirSync(logs); assert.equal(files.length, 2); let bytes = 0;
    for (const file of files) { const size = lstatSync(join(logs, file)).size; assert.ok(size <= 1024 * 1024); bytes += size; }
    assert.ok(bytes <= 2 * 1024 * 1024); assert.equal(readFileSync(join(f.state, 'last-request'), 'utf8'), 'GET /api/version');
    assert.equal(existsSync(join(f.home, 'releases')), false);
  } finally { keys.forEach((key, i) => { if (saved[i] === undefined) delete process.env[key]; else process.env[key] = saved[i]; }); await f.cleanup(); }
});

serviceTest('interrupted-attempt-reconciles-existing-receipt-without-duplicate-download-or-spawn', async () => {
  const f = await fixture();
  try {
    const restore = replacePayload(f);
    assert.equal((await dependencyPort(f.target, f.location, f.options).inspect(f.location)).ollama, 'unavailable', 'published preparation must match its closed inventory before admission');
    restore();
    assert.equal((await dependencyPort(f.target, f.location, { ...f.options, policies: [] }).inspect(f.location)).ollama, 'installed-not-running', 'persisted accepted policy validates history without the current catalog');
    await startOllamaService(f.location, f.prepared, f.context(), f.service);
    const before = attemptBytes(join(f.home, 'deps/ollama/.attempts'));
    const fresh = dependencyPort(f.target, f.location, f.options);
    assert.equal((await f.inspectFresh()).ollama, 'ready');
    assert.deepEqual(attemptBytes(join(f.home, 'deps/ollama/.attempts')), before); assert.equal(f.count(), 1);
    const launch = readFileSync(f.paths.launch); unlinkSync(f.paths.launch);
    assert.equal((await f.inspectFresh()).ollama, 'unavailable', 'running fact without durable launch admission is not trusted');
    writeFileSync(f.paths.launch, launch, { mode: 0o600, flag: 'wx' });
    const restoreAdmitted = replacePayload(f);
    assert.equal((await f.inspectFresh()).ollama, 'unavailable', 'a self-consistent replacement tree cannot replace the admitted inventory');
    restoreAdmitted();
    const reused = await startOllamaService(f.location, f.prepared, f.context(), { ...f.service, launch: async () => { throw new Error('must not replay a retained launch'); } });
    assert.equal(reused.ollama, 'ready'); assert.equal(f.count(), 1);
    await f.stop(); await until(() => existsSync(f.paths.exit));
    const stopped = await f.inspectFresh(); assert.equal(stopped.ollama, 'installed-not-running');
    assert.ok(stopped.recommendations.some(item => item.startsWith('Start Ollama manually'))); assert.equal(f.count(), 1);
    const frame = readFileSync(f.paths.frame); writeFileSync(f.paths.frame, frame.toString().replace(/"nonce":"[a-f0-9]{64}"/, `"nonce":"${'0'.repeat(64)}"`));
    const invalid = await f.inspectFresh(); assert.equal(invalid.ollama, 'unavailable'); assert.equal(f.count(), 1);
    writeFileSync(f.paths.frame, frame);
  } finally { await f.cleanup(); }
  const interrupted = await fixture();
  try {
    const report = await startOllamaService(interrupted.location, interrupted.prepared, interrupted.context(), { ...interrupted.service,
      readinessMs: 40, launch: async () => ({ started: true }) });
    assert.equal(report.ollama, 'unavailable');
    const fresh = dependencyPort(interrupted.target, interrupted.location, interrupted.options); assert.equal((await fresh.inspect(interrupted.location)).ollama, 'unavailable');
    assert.equal((await startOllamaService(interrupted.location, interrupted.prepared, interrupted.context(), { ...interrupted.service, launch: async () => { throw new Error('ambiguous launch replayed'); } })).ollama, 'unavailable');
    assert.equal(interrupted.count(), 0);
  } finally { await interrupted.cleanup(); }
});

serviceTest('owned-service-start-port-conflict-and-readiness-failure-preserve-existing-listener', async () => {
  for (const mode of ['existing', 'race', 'slow'] as const) {
    const f = await fixture();
    try {
      const listen = async () => { f.server.listen(f.port, '127.0.0.1'); await once(f.server, 'listening'); };
      if (mode === 'existing') await listen();
      const result = await startOllamaService(f.location, f.prepared, f.context(), { ...f.service, ...(mode === 'slow' ? { readinessMs: 300 } : {}),
        launch: async (frame, record) => { if (mode === 'race') await listen(); return f.launch(frame, record, mode === 'slow' ? 'slow' : 'ready'); } });
      if (mode === 'slow') {
        assert.equal(result.ollama, 'unavailable'); assert.equal(f.children[0]!.exitCode, null);
        assert.equal((await dependencyPort(f.target, f.location, f.options).inspect(f.location)).ollama, 'unavailable');
      } else {
        assert.equal(result.ollama, 'ready', JSON.stringify({ mode, result, workers: f.diagnostics() })); assert.equal(f.server.listening, true);
        assert.equal(f.count(), mode === 'existing' ? 0 : 1);
        if (mode === 'existing') assert.equal(existsSync(f.paths.admission), false);
        else { await until(() => existsSync(f.paths.exit)); assert.equal(JSON.parse(readFileSync(f.paths.exit, 'utf8')).endpointOwnership, 'unproven'); }
      }
    } finally { await f.cleanup(); }
  }
});

serviceTest('service-admission-cancellation-retains-only-explicitly-accepted-service-intent', async () => {
  const before = await fixture();
  try {
    const cancel = new AbortController(), owner = before.context('a'.repeat(64), cancel.signal); cancel.abort();
    await assert.rejects(startOllamaService(before.location, before.prepared, owner, before.service), { code: 'cancelled' });
    assert.equal(before.count(), 0); assert.equal(existsSync(before.paths.admission), false);
  } finally { await before.cleanup(); }
  const stalled = await fixture(); let release: (() => void) | undefined;
  try {
    const cancel = new AbortController(), owner = stalled.context('a'.repeat(64), cancel.signal);
    const check = await stalled.recheck(new AbortController().signal);
    let entered = false;
    const pending = startOllamaService(stalled.location, stalled.prepared, owner, { ...stalled.service, cleanupMs: 20,
      recheck: async () => { entered = true; await new Promise<void>(resolve => { release = resolve; }); return check; } });
    const rejected = assert.rejects(pending, { code: 'dependency-uncertain' });
    await until(() => entered); cancel.abort(); await rejected;
    assert.equal(existsSync(stalled.paths.admission), false); assert.equal(stalled.count(), 0);
    const input = join(stalled.root, 'inspection-input.json'), attempt = JSON.parse(readFileSync(stalled.record, 'utf8'));
    writeFileSync(input, canonicalJson({ schemaVersion: 1, location: stalled.location, policy: stalled.prepared.policy, attempt,
      admission: serviceAdmission(attempt, stalled.prepared.inventorySha256, 'e'.repeat(64)) }));
    assert.equal((await stalled.inspectFresh(input)).ollama, 'unavailable', 'a new process cannot bypass the unclosed finite handoff');
    await assert.rejects(startOllamaService(stalled.location, stalled.prepared, stalled.context(), stalled.service), { code: 'dependency-uncertain' });
    assert.equal(stalled.count(), 0);
    release();
    const directory = dirname(stalled.record);
    await until(() => readdirSync(directory).some(name => /\.handoff-[a-f0-9]{32}\.closed\.json$/.test(name)));
    assert.equal((await stalled.inspectFresh(input)).ollama, 'installed-not-running', 'only positive late closure clears the finite-work block');
  } finally { release?.(); await stalled.cleanup(); }
  const after = await fixture();
  try {
    const cancel = new AbortController();
    await assert.rejects(startOllamaService(after.location, after.prepared, after.context('a'.repeat(64), cancel.signal), { ...after.service,
      launch: async (frame, record) => { cancel.abort(); return after.launch(frame, record); } }), { code: 'cancelled' });
    assert.equal(after.count(), 1); await until(() => {
      assert.equal(after.children[0]!.exitCode, null, after.diagnostics());
      assert.equal(after.children[0]!.signalCode, null, after.diagnostics());
      return existsSync(join(after.state, 'ready')) && existsSync(after.paths.running);
    }, 30_000);
    assert.equal(after.children[0]!.exitCode, null); assert.equal((await dependencyPort(after.target, after.location, after.options).inspect(after.location)).ollama, 'ready');
    assert.equal(JSON.parse(readFileSync(after.paths.result, 'utf8')).state, 'unverified');
    assert.equal(JSON.parse(readFileSync(after.paths.admission, 'utf8')).retained, true);
    assert.equal(canonicalJson(JSON.parse(readFileSync(after.paths.admission, 'utf8'))), readFileSync(after.paths.admission, 'utf8'));
  } finally { await after.cleanup(); }
});

serviceTest('supervisor-log-validation-and-pre-spawn-failures-have-bounded-not-started-diagnostics', async () => {
  for (const kind of ['log', 'linked-cli', 'header', 'receipt', 'spawn-throw', 'spawn-error']) {
    const f = await fixture(); let spawns = 0, linked: ReturnType<typeof lstatSync> | undefined;
    try {
      const report = await startOllamaService(f.location, f.prepared, f.context(), { ...f.service,
        launch: async frame => {
          if (kind === 'log') writeFileSync(join(f.prepared.offer.logsDirectory, `ollama-${frame.admission.nonce}.log`), 'preserve predecessor', { mode: 0o600 });
          if (kind === 'linked-cli') { linkSync(join(f.prepared.directory, f.prepared.policy.layout.executable), join(f.root, 'linked-cli')); linked = lstatSync(join(f.root, 'linked-cli')); }
          if (kind === 'header') writeFileSync(join(f.prepared.directory, f.prepared.policy.layout.executable), Buffer.alloc(512));
          if (kind === 'receipt') writeFileSync(join(f.prepared.directory, '.ollama-receipt.json'), '{}');
          // The supervisor must execute under this installation's actual
          // resolver-selected Node, including fault-injection scenarios.
          const child = f.capture.trackChild(spawnFixture(f.options.runtime.node, [driver, f.home, f.record, `fault-${kind}`], { stdio: ['ignore', 'pipe', 'pipe'] }));
          f.children.push(child); let output = '';
          for (const stream of [child.stdout!, child.stderr!]) stream.on('data', bytes => { output = (output + String(bytes)).slice(-8192); });
          assert.deepEqual(await once(child, 'close'), [kind === 'spawn-error' ? 0 : 1, null], output);
          if (kind !== 'spawn-error') assert.equal(output.trim(), kind === 'header' ? 'archive-unsafe' : kind === 'receipt' ? 'schema-invalid' : kind === 'spawn-throw' ? 'EACCES' : 'dependency-uncertain');
          spawns = Number(existsSync(join(f.root, 'launch-arguments.json')));
          return { started: true };
        } });
      assert.notEqual(report.ollama, 'ready'); assert.equal(spawns, kind.startsWith('spawn-') ? 1 : 0);
      const exit = JSON.parse(readFileSync(f.paths.exit, 'utf8')); assert.equal(exit.state, 'not-started'); assert.equal(exit.endpointOwnership, 'unproven');
      const diagnostic = JSON.parse(readFileSync(f.paths.diagnostic, 'utf8'));
      assert.equal(diagnostic.admissionSha256, exit.admissionSha256); assert.ok(lstatSync(f.paths.diagnostic).size < 4096);
      assert.equal(diagnostic.stage, kind === 'spawn-throw' ? 'supervisor' : 'pre-spawn');
      assert.equal(existsSync(f.paths.running), false); assert.equal(existsSync(f.paths.launch), kind.startsWith('spawn-'));
      if (kind === 'log') assert.equal(readFileSync(join(f.prepared.offer.logsDirectory, `ollama-${JSON.parse(readFileSync(f.paths.admission, 'utf8')).nonce}.log`), 'utf8'), 'preserve predecessor');
    } finally {
      if (linked) {
        try {
          await f.stop(); await stopOwnedChildren(f.children);
          const path = join(f.root, 'linked-cli'), current = lstatSync(path);
          assert.equal(current.dev, linked.dev); assert.equal(current.ino, linked.ino); assert.equal(current.uid, linked.uid); assert.equal(current.nlink, 2);
          unlinkSync(path); // Exact negative-fixture link after original actor closure.
        } catch (cause) { f.capture.retain(cause); }
      }
      await f.cleanup();
    }
  }
});

serviceTest('retained-service-cancellation-is-explicit-and-total-deadline-bounds-readiness', async () => {
  for (const kind of ['overall', 'owner', 'abort', 'startup']) {
    const f = await fixture(), cancel = new AbortController();
    try {
      const prepared = kind === 'overall' ? { ...f.prepared } : f.prepared;
      const admission: { at: number | undefined } = { at: undefined };
      const context = createDependencyOperationContext(f.location, f.target.os, { ...f.context('a'.repeat(64), cancel.signal), progress(stage) {
        if (stage !== 'ollama-service-admitted') return;
        admission.at = performance.now();
        // Exercise the remaining overall budget during readiness, after real
        // runtime verification. Setup I/O must not decide which phase is tested.
        if (kind === 'overall') prepared.preparationDeadline = admission.at + 700;
      } });
      const run = startOllamaService(f.location, prepared, context, { ...f.service, readinessMs: 8000,
        launch: async () => { if (kind === 'owner') f.loseOwner(); if (kind === 'abort') cancel.abort(); if (kind === 'startup') throw new Error('known fixture startup error'); return { started: true }; } });
      if (kind === 'overall') {
        const report = await run; assert.equal(report.ollama, 'unavailable'); assert.ok(report.blockers.some(text => text.includes('Overall preparation deadline expired')));
        assert.ok(admission.at !== undefined, 'the readiness deadline case must reach durable service admission');
        assert.ok(performance.now() - admission.at < 4000, 'overall deadline must end well before the eight-second readiness window');
      } else await assert.rejects(run, (error: unknown) => {
        const value = error as { code: string; message: string };
        assert.equal(value.code, kind === 'owner' ? 'dependency-owner-lost' : kind === 'abort' ? 'cancelled' : 'dependency-start-failed');
        assert.match(value.message, /accepted.*may remain/); assert.doesNotMatch(value.message, /readiness deadline/); return true;
      });
      assert.equal(existsSync(f.paths.admission), true); assert.equal(existsSync(f.paths.exit), false, 'ambiguous launch cannot invent a service exit');
    } finally { await f.cleanup(); }
  }
});

serviceTest('pre-launch-failure-and-cancelled-failed-spawn-keep-bound-not-started-diagnostics', async () => {
  for (const kind of ['cancel-after-admission', 'callback-failure', 'owner-after-admission', 'cancel-not-started', 'owner-not-started']) {
    const f = await fixture(), cancel = new AbortController(); let calls = 0;
    try {
      const context = createDependencyOperationContext(f.location, f.target.os, { ...f.context('a'.repeat(64), cancel.signal), progress(stage) {
        if (stage !== 'ollama-service-admitted') return;
        if (kind === 'cancel-after-admission') cancel.abort();
        if (kind === 'owner-after-admission') f.loseOwner();
        if (kind === 'callback-failure') throw new Error('fixture failure immediately after admission');
      } });
      await assert.rejects(startOllamaService(f.location, f.prepared, context, { ...f.service, launch: async () => {
        calls++; if (kind === 'cancel-not-started') cancel.abort(); if (kind === 'owner-not-started') f.loseOwner(); return { started: false };
      } }), { code: kind.startsWith('cancel') ? 'cancelled' : kind.startsWith('owner') ? 'dependency-owner-lost' : 'dependency-start-failed' });
      assert.equal(calls, kind.endsWith('not-started') ? 1 : 0);
      const result = JSON.parse(readFileSync(f.paths.result, 'utf8')), diagnostic = JSON.parse(readFileSync(f.paths.diagnostic, 'utf8'));
      assert.equal(result.state, 'not-started'); assert.equal(diagnostic.admissionSha256, result.admissionSha256); assert.equal(diagnostic.stage, 'pre-spawn');
      if (kind.endsWith('not-started')) assert.equal(diagnostic.code, 'service-supervisor-not-started');
      assert.ok(lstatSync(f.paths.diagnostic).size < 4096); assert.equal(existsSync(f.paths.launch), false); assert.equal(existsSync(f.paths.running), false); assert.equal(existsSync(f.paths.exit), false);
    } finally { await f.cleanup(); }
  }
});

serviceTest('retained-facts-survive-stale-finite-marker-without-repair-or-replay', async () => {
  const f = await fixture();
  try {
    await startOllamaService(f.location, f.prepared, f.context(), f.service);
    const directory = dirname(f.record), closed = readdirSync(directory).find(name => /\.handoff-[a-f0-9]{32}\.closed\.json$/.test(name)); assert.ok(closed);
    unlinkSync(join(directory, closed));
    const before = attemptBytes(directory);
    assert.equal((await f.inspectFresh()).ollama, 'ready'); assert.deepEqual(attemptBytes(directory), before, 'read-only inspection does not repair markers');
    await assert.rejects(closedOllamaAttempts(f.location), { code: 'dependency-uncertain' }, 'strict finite census still requires positive closure');
    await cleanupOllamaInstallAttempt(f.location, createDependencyRetryContext(f.location, f.target.os, { ...f.context() }), f.policy);
    assert.equal((await closedOllamaAttempts(f.location)).length, 1); assert.equal(f.count(), 1); assert.equal(f.children[0]!.exitCode, null);
    assert.equal((await f.inspectFresh()).ollama, 'ready'); assert.equal(existsSync(f.prepared.directory), true);
  } finally { await f.cleanup(); }
});
