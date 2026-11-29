import '../src/installer/qualification-time-budgets.mjs';
/** Explicit native foundation qualification, never a release-enablement receipt.
 * Live source build and isolated native/bootstrap checks in a fresh captured
 * home. Never activates a daemon or Ollama. Build the checkout with the canonical
 * coordinator before invoking with Node 22.
 */
import assert from 'node:assert/strict';
import fs from 'node:fs';
import io from 'node:fs/promises';
import { createHash } from 'node:crypto';
import { syncBuiltinESMExports } from 'node:module';
import { register } from 'tsx/esm/api'; register();
const { ownedRuntimeHome } = await import('../src/installer/__tests__/_owned-runtime-home.ts');
const { allowDevFixtureLinks } = await import('../src/installer/__tests__/_dev-fixture-links.ts');
import { copyFileSync, existsSync, lstatSync, mkdirSync, mkdtempSync, readFileSync, realpathSync, writeFileSync } from 'node:fs';
import { tmpdir, release } from 'node:os';
import { dirname, isAbsolute, join, relative } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { createRun } from './test-harness/context.mjs';
import { withRun } from './test-harness/process.mjs';
import { bundleControlEntrypoint } from './package-installer.mjs';
import { QUALIFICATION_TIME_BUDGETS as timeBudgets } from '../src/installer/qualification-time-budgets.mjs';
import { withQualificationDeadline } from './qualification-containment.mjs';

const source = realpathSync(fileURLToPath(new URL('../', import.meta.url)));
const load = name => import(pathToFileURL(join(source, 'out/installer', `${name}.js`)).href);
const read = file => JSON.parse(readFileSync(file, 'utf8'));
const contained = (parent, child) => { const part = relative(parent, child); return part === '' || (part !== '..' && !part.startsWith('../') && !part.startsWith('..\\') && !isAbsolute(part)); };

export async function qualifyRuntimeFoundation(options = {}) {
  return withQualificationDeadline(clock => qualify(options, clock));
}

async function qualify({ parent = realpathSync(tmpdir()), baseline = 'native-foundation' }, clock) {
  assert.match(process.version, /^v22\./, 'Use a Node 22 development orchestrator');
  assert.ok(['darwin', 'linux', 'win32'].includes(process.platform));
  assert.ok(['arm64', 'x64'].includes(process.arch));
  if (process.platform !== 'win32') assert.ok(process.getuid() > 0, 'Run qualification as an ordinary user');
  assert.match(baseline, /^[A-Za-z0-9][A-Za-z0-9._-]{0,63}$/);
  const target = { os: process.platform, arch: process.arch, baseline };
  const [{ ControllerStore }, { resolveInstallationLocation }, { controlBinding }, { privateRuntimeIdentity, privateRuntimePaths },
    { ownedDevGit }, { devDelivery }, { parseDevPreparation }, { verifyDevPayload }, { devWorkerPaths, readVerifiedDevSourceResult },
    { resolveInstalledControl }, { createIntegrityOperation, invalidateIntegrityOperation }] = await Promise.all([
    load('controller-store'), load('location'), load('native'), load('runtime-policy'), load('dev-git'), load('dev-delivery'),
    load('dev'), load('dev-payload'), load('dev-worker'), load('installed-receipt'), load('operation-integrity'),
  ]);
  clock.check();
  const root = mkdtempSync(join(realpathSync(parent), 'iq-'));
  const capture = await ownedRuntimeHome('h', { parent: root }), home = capture.root;
  try {
    return await qualifyCaptured();
  } catch (cause) {
    if (cause.code === 'resource-close-uncertain') capture.retain(cause);
    try { await capture.cleanup(); } catch (cleanup) { throw new AggregateError([cause, cleanup], 'Qualification failed; captured home retained if closure is uncertain'); }
    throw cause;
  }

  async function qualifyCaptured() {
    assert.ok(!contained(home, realpathSync(process.execPath)), 'Orchestrator must remain outside its disposable home');
    assert.ok(!contained(home, realpathSync(join(source, 'out/installer/native/control.node'))), 'Loaded control must remain outside its disposable home');
    const native = controlBinding();
    if (process.platform === 'win32') native.protect(root);
    if (process.platform === 'win32') native.protect(home);
    const location = resolveInstallationLocation('native-qualification', { home,
      ...(process.platform === 'win32' ? { userSid: native.userSid() } : {}) });
    const identity = privateRuntimeIdentity(target);
    const report = { schemaVersion: 1, kind: 'native-runtime-foundation', target, platformRelease: release(),
      orchestrator: { executable: realpathSync(process.execPath), version: process.version }, root, home,
      profile: timeBudgets.profile, timeBudgets,
      startedAt: new Date().toISOString(), releaseEnablement: false, status: 'running' };
    const resultFile = join(root, 'result.json');
    const save = () => writeFileSync(resultFile, JSON.stringify(report, null, 2) + '\n');
    const cancellation = clock;
    let originalScope, originalRun, originalClosure;
    let preparationStarted = false, preparationClosed = false;
    process.stdout.write(`Native qualification evidence: ${resultFile}\n`); save();
    try {
      const binary = `node_modules/@esbuild/${target.os}-${target.arch}/${target.os === 'win32' ? 'esbuild.exe' : 'bin/esbuild'}`;
      mkdirSync(dirname(join(root, binary)), { recursive: true }); copyFileSync(join(source, binary), join(root, binary));
      mkdirSync(join(root, 'native')); copyFileSync(join(source, 'out/installer/native/control.node'), join(root, 'native/control.node'));
      clock.check();
      const base = createRun(root, { mode: 'build', budgets: timeBudgets.qualification });
      const run = { ...base, environment: () => ({ ...base.environment(), INSRC_BUILD_CONFIRM_CLOSURE: '1',
        ONNXRUNTIME_NODE_INSTALL_CUDA: process.env.ONNXRUNTIME_NODE_INSTALL_CUDA ?? 'skip' }) };
      originalRun = run;
      const work = withRun(run, async scope => {
        originalScope = scope;
        report.runId = run.runId; save(); clock.attach(scope);
        const git = ownedDevGit(run, scope, cancellation.signal);
        const head = (await git(['rev-parse', '--verify', 'HEAD'], source)).text.trim();
        // The source worker builds the actual committed checkout. Dirty compiler
        // inputs must never be silently excluded from the qualifying source.
        const { BUILD_INPUTS, inputFingerprint, fingerprint } = await import('./test-harness/build.mjs');
        assert.equal((await git(['status', '--porcelain', '--untracked-files=all', '--', ...BUILD_INPUTS], source)).text.trim(), '', 'Commit build inputs first');
        report.sourceCommit = head;
        const sourcePin = inputFingerprint(source), outputPin = fingerprint(source, ['out', 'packages/project-memory/dist']);
        report.sourceDigests = { inputFingerprint: sourcePin, outputFingerprint: outputPin,
          qualifier: createHash('sha256').update(readFileSync(fileURLToPath(import.meta.url))).digest('hex') };
        let store = ControllerStore.acquire(location), runtime;
        try {
          assert.equal(existsSync(join(home, 'runtimes')), false, 'First acquisition needs an empty home');
          // Deliberately no injected transport, cached archive or runtime fixture.
          const stat = fs.lstatSync; let beforePublication;
          fs.lstatSync = (...args) => {
            const value = stat(...args), path = String(args[0]);
            if (process.platform !== 'win32' && contained(join(home, 'install'), path) && path.endsWith('/candidate')
              && existsSync(join(path, 'completion.json')) && existsSync(join(path, 'inventory.json'))
              && (stat(join(path, 'completion.json')).mode & 0o7777) === 0o400
              && (stat(join(path, 'inventory.json')).mode & 0o7777) === 0o400) {
              assert.equal(value.mode & 0o7777, 0o700);
              const inventory = read(join(path, 'inventory.json'));
              for (const item of inventory.files) assert.equal(stat(join(path, 'distribution', item.path)).mode & 0o7777, item.mode & ~0o222);
              const directories = directory => { for (const entry of fs.readdirSync(directory, { withFileTypes: true })) if (entry.isDirectory()) {
                const child = join(directory, entry.name); assert.equal(stat(child).mode & 0o7777, 0o500); directories(child);
              } };
              directories(path); beforePublication = { dev: value.dev, ino: value.ino, mode: value.mode & 0o7777 };
            }
            return value;
          }; syncBuiltinESMExports();
          const { runtimeStorePaths } = await load('runtime-policy'), paths = runtimeStorePaths(home, identity), open = io.open;
          let injected = false;
          if (process.platform !== 'win32') io.open = async (...args) => {
            if (!injected && String(args[0]) === paths.root && existsSync(paths.root)) {
              injected = true; assert.equal(stat(paths.root).mode & 0o7777, 0o700);
              throw Error('qualification fault immediately after native rename before root sealing');
            }
            return open(...args);
          }; syncBuiltinESMExports();
          try {
            if (process.platform === 'win32') runtime = await store.ensureRuntime(identity, { signal: cancellation.signal });
            else await store.ensureRuntime(identity, { signal: cancellation.signal }).then(
              () => assert.fail('Expected the injected native publication interruption'),
              error => {
                // Acquisition/protection can fail before the deliberate fault.
                // Preserve that error instead of masking it with a probe assertion.
                if (!injected) throw error;
                assert.equal(error.code, 'resource-close-uncertain');
              });
          } finally { io.open = open; fs.lstatSync = stat; syncBuiltinESMExports(); }
          if (process.platform !== 'win32') {
            const interrupted = stat(paths.root); assert.equal(interrupted.mode & 0o7777, 0o700);
            await assert.rejects(privateRuntimePaths(location, identity), { code: 'runtime-invalid',
              message: `Shared Node runtime publication is unfinished at "${paths.root}". Re-run the authenticated installer to verify and finish protecting the entry; no bytes will be replaced.` });
            store.close(); store = ControllerStore.acquire(location);
            let requests = 0;
            runtime = await store.ensureRuntime(identity, { signal: cancellation.signal, transport: async () => { requests++; throw Error('Interrupted root finalization must stay offline'); } });
            assert.equal(requests, 0); assert.equal(stat(paths.root).ino, interrupted.ino);
            report.interruptedPublication = { faultAfterActualNativeRename: true, rootBeforeRecovery: { dev: interrupted.dev, ino: interrupted.ino, mode: interrupted.mode & 0o7777 },
              refusedReadOnlyResolution: true, recoveredUnderFreshController: true, offlineNetworkRequests: requests,
              retainedOriginalStage: fs.readdirSync(join(home, 'install')).filter(name => name.startsWith('runtime-stage-')) };
            assert.equal(report.interruptedPublication.retainedOriginalStage.length, 1);
          }
          if (process.platform !== 'win32') {
            assert.ok(beforePublication, 'Observe protected root0700 before the actual native publication');
            const { runtimeStorePaths } = await load('runtime-policy'), paths = runtimeStorePaths(home, identity), published = lstatSync(paths.root);
            assert.equal(published.dev, beforePublication.dev); assert.equal(published.ino, beforePublication.ino); assert.equal(published.mode & 0o7777, 0o500);
            assert.throws(() => fs.appendFileSync(runtime.node, 'forbidden'), { code: 'EACCES' });
            assert.throws(() => writeFileSync(join(paths.root, 'forbidden'), 'forbidden'), { code: 'EACCES' });
            assert.throws(() => fs.unlinkSync(runtime.node), { code: 'EACCES' });
            report.protectedPublication = { beforePublication, published: { dev: published.dev, ino: published.ino, mode: published.mode & 0o7777 },
              actualNativeCrossParentRename: true, ordinaryUid: process.getuid(), overwriteCreateUnlinkDenied: true };
          }
        } finally { store.close(); }
        assert.ok(!contained(runtime.directory, realpathSync(process.execPath)), 'Publication stage must not contain the running Node');
        assert.ok(!contained(runtime.directory, realpathSync(join(source, 'out/installer/native/control.node'))), 'Publication stage must not contain the loaded control library');
        const before = lstatSync(runtime.node), nodePath = realpathSync(runtime.node);
        const resolved = await privateRuntimePaths(location, identity, { signal: cancellation.signal });
        assert.equal(resolved.node, nodePath);
        let networkRequests = 0;
        store = ControllerStore.acquire(location);
        try {
          const reused = await store.ensureRuntime(identity, { signal: cancellation.signal, transport: async () => {
            networkRequests++; throw new Error('Offline reuse attempted network access');
          } });
          assert.equal(reused.node, nodePath); assert.equal(lstatSync(reused.node).ino, before.ino);
        } finally { store.close(); }
        assert.equal(networkRequests, 0);
        const binding = pathToFileURL(join(source, 'out/installer/runtime-binding.js')).href;
        const runtimeProbe = await scope.start(runtime.node, ['--input-type=module', '-e',
          `import{resolveControlRuntime}from ${JSON.stringify(binding)};await resolveControlRuntime(${JSON.stringify(location)},${JSON.stringify(identity)});process.stdout.write(JSON.stringify({version:process.version,executable:process.execPath}));`],
        { env: { ...run.environment(), PATH: '', NODE_OPTIONS: '', NODE_PATH: '' } });
        assert.equal(runtimeProbe.code, 0, readFileSync(runtimeProbe.log, 'utf8'));
        const bindingObserved = read(runtimeProbe.log); assert.equal(realpathSync(bindingObserved.executable), nodePath); assert.equal(bindingObserved.version, 'v22.22.1');
        const npm = await scope.start(runtime.node, [runtime.npmCli, '--version'], { env: { ...run.environment(), NODE_OPTIONS: '', NODE_PATH: '' } });
        assert.equal(npm.code, 0, readFileSync(npm.log, 'utf8')); assert.equal(readFileSync(npm.log, 'utf8').trim(), '10.9.4');
        assert.ok(existsSync(join(runtime.headers, 'include/node/node.h')));
        if (target.os === 'win32') {
          assert.ok(existsSync(runtime.nodeLib)); assert.match(location.daemonEndpoint.address, /^\\\\\.\\pipe\\insrc-/);
          assert.equal(native.safePath(home, true, true), true);
          assert.equal(native.safePath(runtime.directory, true, true), true);
        }
        report.runtime = { identity, directory: runtime.directory, executable: nodePath, inventorySha256: runtime.inventorySha256,
          liveFirstAcquisition: true, offlineNetworkRequests: networkRequests, sameExecutableInode: true,
          bindingProbeLog: runtimeProbe.log, npmVersion: '10.9.4', nodeLib: runtime.nodeLib,
          publicationOutsideRunningNodeAndLoadedControl: true, ...(target.os === 'win32' ? { userSid: native.userSid(), privateAcl: true, endpoint: location.daemonEndpoint } : {}) };
        save();
        if (target.os !== 'win32') {
          const shell = realpathSync('/bin/sh');
          if (target.os === 'linux') assert.ok(shell.endsWith('/dash'), 'Linux cancellation qualification requires actual /bin/sh=dash');
          const title = 'bootstrap uses real native publication exact helper exit and a fresh manager lock without host Node|bootstrap cancellation closes its publication child before cleanup and never launches the manager';
          const shellProbe = await scope.start(process.execPath, ['--import', pathToFileURL(join(source, 'src/installer/qualification-time-budgets.mjs')).href,
            '--import', 'tsx', '--test', '--test-concurrency=1', '--test-name-pattern=' + title, join(source, 'src/installer/__tests__/bootstrap.test.ts')],
            { cwd: source, env: { ...run.environment(), NODE_OPTIONS: '', NODE_PATH: '', NODE_TEST_CONTEXT: undefined } });
          const tap = readFileSync(shellProbe.log, 'utf8'); assert.equal(shellProbe.code, 0, tap); assert.match(tap, /^# pass 2$/m); assert.match(tap, /^# fail 0$/m);
          report.bootstrap = { shell, nativePlatform: target.os, currentSourceCommit: head, log: shellProbe.log,
            actualHelperStagedExecutableCompared: true, actualForegroundGroupSignals: ['SIGINT', 'SIGTERM', 'SIGHUP'],
            shellPidOnlyOrPreForkPromptCancellationClaimed: false, controlledAssetTransport: true, daemonLifecycleTested: false };
          save();
        }
        const bare = join(root, 'source.git');
        await git(['init', '--quiet', '--bare', `--object-format=${head.length === 64 ? 'sha256' : 'sha1'}`, bare]);
        await git(['--git-dir', bare, 'fetch', '--quiet', '--depth=1', '--no-tags', '--no-recurse-submodules', source, `${head}:refs/heads/qualification`]);
        const bootstrap = join(root, 'bootstrap.mjs');
        await bundleControlEntrypoint(run, scope, join(source, 'src/installer/terminal-entry.ts'), bootstrap, target);
        const environment = () => run.environment(), port = devDelivery(target, { workerEntrypoint: bootstrap, environment });
        const delivery = { mode: 'dev', repository: bare, branch: 'qualification' }, offered = await port.resolve(delivery);
        assert.equal(offered.sourceCommit, head);
        const operationId = 'native-preparation';
        store = ControllerStore.acquire(location);
        let candidate, record, receipt, inventory, integrity;
        try {
          store.commit({ schemaVersion: 1, revision: 0,
            installation: { schemaVersion: 1, installationId: location.installationId, dataHome: home, delivery, operationId },
            operation: { operationId, phase: 'preparing' } }, null);
          // This validation-only client owns only the preparation seam. It does
          // not compose fake lifecycle/migration ports or claim daemon readiness.
          const readCheckpoint = () => { const value = store.readOperationData(operationId, 'dev-preparation'); return value === undefined ? undefined : parseDevPreparation(value); };
          integrity = createIntegrityOperation(location, operationId, () => { store.assertHeld(); clock.check(); }, cancellation.signal);
          candidate = await port.prepare(store, offered, { operationId, signal: cancellation.signal, readCheckpoint, integrity,
            checkpoint: input => {
              store.assertHeld(); const value = parseDevPreparation(input);
              assert.equal(value.operationId, operationId); assert.deepEqual(value.sourceOffer, offered);
              preparationStarted = true;
              store.writeOperationData(operationId, 'dev-preparation', value, readCheckpoint() !== undefined);
            } });
          record = readCheckpoint(); assert.equal(record.stage, 'prepared');
          assert.equal(store.inspect().snapshot.operation.phase, 'preparing');
          ({ receipt, inventory } = await verifyDevPayload(candidate.directory, target, location, { signal: cancellation.signal, integrity }));
          preparationClosed = true;
        } finally { invalidateIntegrityOperation(integrity); store.close(); }
        assert.equal((await readVerifiedDevSourceResult(home, record)).outcome, 'prepared');
        assert.equal(receipt.sourceOffer.sourceCommit, head); assert.equal(receipt.schemaVersion, 2);
        assert.equal(inventory.files.some(file => /^(tools\/node|runtime|ollama)\//.test(file.path)), false);
        for (const path of ['out/bin/insrc-mcp.js', 'node_modules/@insrc/project-memory/dist/index.js']) assert.ok(inventory.files.some(file => file.path === path));
        const selected = await resolveInstalledControl(location, candidate.releaseId, target);
        assert.equal(selected.runtime.node, runtime.node);
        const probeLock = join(run.workspace, 'native-probe.lock');
        const program = `const{createRequire}=require('node:module');const r=createRequire(process.cwd()+'/package.json');for(const n of ['lmdb','@lancedb/lancedb','@duckdb/node-api','tree-sitter','onnxruntime-node','@parcel/watcher'])r(n);const c=r('./native/control.node'),h=c.acquire(${JSON.stringify(probeLock)});if(!c.held(h))throw Error('native lock');c.close(h);process.stdout.write(JSON.stringify({version:process.version,executable:process.execPath,sharedObjects:process.report.getReport().sharedObjects}));`;
        const probe = await scope.start(runtime.node, ['-e', program], { cwd: candidate.directory, env: { ...run.environment(), PATH: '', NODE_OPTIONS: '', NODE_PATH: '' } });
        assert.equal(probe.code, 0, readFileSync(probe.log, 'utf8'));
        const nativeObserved = read(probe.log); assert.equal(realpathSync(nativeObserved.executable), nodePath); assert.equal(nativeObserved.version, 'v22.22.1');
        assert.ok(nativeObserved.sharedObjects.some(path => existsSync(path) && realpathSync(path) === realpathSync(join(candidate.directory, 'native/control.node'))), 'The actual native control library must be loaded');
        const request = { protocolVersion: 1, installationId: location.installationId, operationId: 'fresh-inspect', action: 'inspect' };
        const inspected = await scope.start(runtime.node, [join(candidate.directory, 'manager.mjs'), '--home', home, '--installation-id', location.installationId],
          { env: { ...run.environment(), PATH: '', NODE_OPTIONS: '', NODE_PATH: '' }, ownerChannel: { initial: JSON.stringify(request) + '\n', connect: channel => { channel.end(); } } });
        assert.equal(inspected.code, 0, readFileSync(inspected.log, 'utf8'));
        const event = JSON.parse(readFileSync(inspected.log, 'utf8').trim().split('\n').at(-1));
        assert.equal(event.kind, 'result'); assert.equal(event.state.phase, 'preparing');
        const policy = read(join(devWorkerPaths(home, record).workspace, 'dev-build-policy.json'));
        assert.equal(policy.nodeVersion, '22.22.1'); assert.equal(policy.npmVersion, '10.9.4');
        report.application = { releaseId: candidate.releaseId, sourceCommit: receipt.manifest.sourceCommit,
          files: inventory.files.length, payloadBytes: inventory.files.reduce((sum, file) => sum + file.bytes, 0),
          receiptVersion: receipt.schemaVersion, privateBuildPolicy: policy, nativeProbeLog: probe.log, freshManagerLog: inspected.log,
          controllerPhase: 'preparing', daemonActivationTested: false, ollamaInstalledOrStarted: false };
        // Real writes go only to the positively owned source SDK copy. This is
        // qualification work, after original source actors have returned closed.
        const paths = devWorkerPaths(home, record), sdk = join(paths.workspace, 'writable-sdk');
        for (const directory of [join(sdk, 'include/node'), join(sdk, target.os === 'win32' ? 'node_modules/npm' : 'lib/node_modules/npm')]) {
          const file = join(directory, '.qualification-write'); writeFileSync(file, 'owned SDK write', { flag: 'wx', mode: 0o600 }); fs.unlinkSync(file);
        }
        assert.equal((await privateRuntimePaths(location, identity, { signal: cancellation.signal })).node, nodePath);
        assert.equal(lstatSync(nodePath).ino, before.ino);
        report.writableSdk = { directory: sdk, ordinaryWritesSucceeded: true, canonicalStrictReverification: true, sameExecutableInode: true };
        const retained = join(root, 'source-worker-evidence'); mkdirSync(retained);
        for (const name of ['cleanup.json', 'child-admissions.jsonl', 'child-results.jsonl', 'child-disposals.jsonl', 'prepared.json', 'dev-build-policy.json', ...fs.readdirSync(paths.workspace).filter(name => name.endsWith('.log'))]) {
          const from = join(paths.workspace, name); if (existsSync(from)) copyFileSync(from, join(retained, name));
        }
        for (const [name, from] of Object.entries({ 'source-result.json': paths.result, 'source-closure.json': paths.closure, 'receipt.json': join(candidate.directory, '.dev-release.json'), 'inventory.json': join(candidate.directory, 'inventory.json') })) copyFileSync(from, join(retained, name));
        report.sourceWorkerEvidence = retained;
        assert.equal(inputFingerprint(source), sourcePin); assert.equal(fingerprint(source, ['out', 'packages/project-memory/dist']), outputPin);
        clock.finishWork();
      });
      originalClosure = work.then(() => {}, async error => {
        if (error.code === 'resource-close-uncertain' || (preparationStarted && !preparationClosed)
          || !await originalScope.drain()) throw error;
      });
      capture.trackResource(originalClosure);
      await work;
      const cleanup = read(join(run.workspace, 'cleanup.json'));
      assert.equal(cleanup.confirmedClosed, true); assert.equal(cleanup.closureMode, 'owned-groups');
      assert.deepEqual(cleanup.evidenceErrors, []); assert.deepEqual(cleanup.cancellationErrors, []);
      assert.equal(existsSync(run.active), false);
      report.status = 'pass'; report.confirmedClosed = true;
    } catch (error) {
      report.status = 'fail'; report.error = { message: error.message, code: error.code };
      if (error.code === 'resource-close-uncertain' || (preparationStarted && !preparationClosed)) capture.retain(error);
      throw error;
    } finally {
      try {
        // Disposal uses the retained original scope, never a PID or a serialized
        // cleanup claim. Work failure is separate from positive resource closure.
        if (originalScope && !await originalScope.drain()) throw Error('Original qualification scope remains unclosed');
        if (originalRun) report.finalActorCleanup = read(join(originalRun.workspace, 'cleanup.json'));
        if (originalClosure) await originalClosure;
        await allowDevFixtureLinks(capture); await capture.cleanup();
        report.homeCleanup = { status: 'disposed', capturedOriginalRoot: home,
          actorDisposition: originalScope ? 'original-scope-confirmed-closed' : 'not-admitted' };
      } catch (error) {
        capture.retain(error); report.status = 'fail';
        report.homeCleanup = { status: 'retained', capturedOriginalRoot: home, code: error.code, message: error.message };
        report.error ??= { message: error.message, code: error.code };
        throw error;
      } finally { report.finishedAt = new Date().toISOString(); save(); }
    }
    return resultFile;
  }
}

if (process.argv[1] && realpathSync(process.argv[1]) === realpathSync(fileURLToPath(import.meta.url))) {
  const args = process.argv.slice(2), options = {};
  for (let index = 0; index < args.length; index += 2) {
    assert.ok(['--parent', '--baseline'].includes(args[index]) && args[index + 1], 'Expected --parent PATH or --baseline LABEL');
    options[args[index].slice(2)] = args[index + 1];
  }
  qualifyRuntimeFoundation(options).catch(error => { process.stderr.write(`${error.stack}\n`); process.exitCode = 1; });
}
