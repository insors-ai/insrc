import { register } from 'tsx/esm/api';
register();
import assert from 'node:assert/strict';
import { existsSync, mkdirSync, readFileSync, readdirSync, realpathSync, renameSync, writeFileSync } from 'node:fs';
import fs from 'node:fs';
import io from 'node:fs/promises';
import { syncBuiltinESMExports } from 'node:module';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createRun } from '../../../scripts/test-harness/context.mjs';
import { withRun } from '../../../scripts/test-harness/process.mjs';
import { createDevPayloadRepository } from './dev-source-fixture.mjs';
import {createDevManagerPeers} from './dev-manager-peers-fixture.mjs';
const { DevWorkerInput, executeDevWorker } = await import('../dev-worker.ts');
const { createDevPreparationWork, verifyDevPayload, readDevPayloadMetadata } = await import('../dev-payload.ts');
const { devDelivery } = await import('../dev-delivery.ts');
const { resolveInstallationLocation } = await import('../location.ts');
const { requireTerminal } = await import('../terminal-admission.ts');
const { managerFixture } = await import('./_manager-fixture.ts');
const { assertIntegrityOperationCurrent } = await import('../operation-integrity.ts');
const { selectInstalledTui, retryCommand } = await import('../installed-launcher.ts');
const { devWorkerPaths, readVerifiedDevBuildResult } = await import('../dev-worker.ts');
const { ControllerStore } = await import('../controller-store.ts');
const { canonicalJson } = await import('../release-descriptor.ts');
const { runtimeArchive, runtimeStorePaths } = await import('../runtime-policy.ts');
const self = fileURLToPath(import.meta.url), privateRuntime = process.platform === 'win32' ? dirname(process.execPath) : dirname(dirname(process.execPath));
const mode = process.argv[2];
if (mode === '--dev-preparation-worker') {
  const channel = new DevWorkerInput(process.stdin);
  try {
    const launch = await channel.launch, record = launch.checkpoint, home = process.argv[3];
    const location = resolveInstallationLocation(record.installationId, { home });
    const predecessor = record.predecessorId ? (await readDevPayloadMetadata(join(home, 'releases', record.predecessorId), record.sourceOffer.target)).receipt : undefined;
    await executeDevWorker(home, launch, { environment: process.env, signal: channel.controller.signal,
      work: createDevPreparationWork(location, record, { ...(predecessor ? { predecessor } : {}) }) });
  } catch (error) { process.stderr.write(`${error.code ?? 'worker-error'}: controlled preparation refused\n`); process.exitCode = 2; }
  finally { channel.dispose(); }
} else if (mode === '--readonly') {
  const [home, runtimeDirectory, targetJson, releaseId] = process.argv.slice(3), target = JSON.parse(targetJson), f = await createDevManagerPeers(home, runtimeDirectory, target, self);
  // No source tools or worker entrypoint is available to this new adapter.
  f.peers.dev = devDelivery(target, { workerEntrypoint: join(home, 'missing-worker'), environment: () => ({ PATH: '' }) });
  const candidate = await f.peers.dev.open(f.location, releaseId); await f.peers.dev.verify(candidate, f.location);
  f.state.observation = { state: 'present', identity: { protocolVersion: 1, installationId: 'fixture', instanceId: 'selected', releaseId, state: 'ready' }, endpoint: f.location.daemonEndpoint };
  const result = await f.manager().execute({ protocolVersion: 1, installationId: 'fixture', operationId: 'readonly-start', action: 'start' });
  assert.equal(result.state.phase, 'ready'); assert.equal(f.state.activations.length, 0); assert.equal(f.state.migrations.length, 0);
} else {
  const [parent, runtimeDirectory, scenario] = process.argv.slice(2), root = join(parent, scenario === 'pinned' ? 'n' : scenario === 'profile' ? 'q' : scenario[0]); mkdirSync(root);
  const base = createRun(root, { mode: 'build' }), run = { ...base, environment: () => ({ ...base.environment(), INSRC_BUILD_CONFIRM_CLOSURE: '1' }) };
  const target = { os: process.platform, arch: process.arch, baseline: 'fixture' }, runtime = { version: '22.22.1', target, sha256: runtimeArchive(target).sha256, relativeExecutable: process.platform === 'win32' ? 'node.exe' : 'bin/node' };
  await withRun(run, async scope => {
    const repository = join(root, 'repo'), {git, delivery, offer} = await createDevPayloadRepository(run, scope, repository, target, runtime);
    const home = join(root, 'h'); mkdirSync(home); const f = await createDevManagerPeers(home, runtimeDirectory, target, self);
    let publications = 0, originalIntegrity;
    const appReads = new Map(), asyncOpen = io.open;
    const publish = ControllerStore.prototype.publishCandidate;
    ControllerStore.prototype.publishCandidate = function(...args) { this.assertHeld(); publications++; return publish.apply(this, args); };
    const write = fs.writeFileSync, managerBudgets = [];
    if (scenario === 'profile') {
      fs.writeFileSync = (path, data, ...args) => {
        if (/\/insrc-dev-manager-[^/]+\/\.insrc\/tmp\/test-harness\/active\/run\.json$/.test(String(path).replaceAll('\\', '/'))) {
          managerBudgets.push(JSON.parse(String(data)).budgets);
        }
        return write(path, data, ...args);
      };
      syncBuiltinESMExports();
    }
    const admission = requireTerminal({ stdin: {isTTY:true}, stdout: {isTTY:true}, stderr: {isTTY:true} });
    try {
      const originalPrepare = f.port.prepare.bind(f.port);
      f.port.prepare = async (lease, accepted, context) => {
        assert.deepEqual(Object.keys(lease).sort(), ['assertHeld','ensureRuntime','inspect','location','publishCandidate']);
        assert.equal('manifest' in accepted, false); assert.equal('descriptorSha256' in accepted, false);
        const saved = JSON.parse(readFileSync(join(home,'install/operations',context.operationId,'dev-source.json'),'utf8'));
        assert.deepEqual(saved.sourceOffer,accepted); lease.assertHeld();
        if(scenario!=='integrity')return originalPrepare(lease,accepted,context);
        const integrity=context.integrity;
        originalIntegrity=integrity;
        assert.equal(assertIntegrityOperationCurrent(integrity,lease.location,context.operationId),true,'real manager supplies original live operation authority');
        io.open=async(...args)=>{const path=String(args[0]);if(typeof args[1]==='number'&&(/\/node_modules\/@insrc\/fixture\/dist\/(?:index\.js|addon\.node)$/.test(path)))appReads.set(path,(appReads.get(path)??0)+1);return asyncOpen(...args);};syncBuiltinESMExports();
        const prepared=await originalPrepare(lease,accepted,context);
        assert.equal(appReads.size,2);assert.deepEqual([...appReads.values()],[1,1],'authoritative parent hashes JS/native once after closed source/build proof');
        await f.port.verify(prepared,f.location,integrity);await f.port.verify(prepared,f.location,integrity);
        assert.deepEqual([...appReads.values()],[1,1],'same private preparation proof crosses publication without another full check');
        return prepared;
      };
      const installed = await f.manager().install(admission, 'initial', delivery); assert.equal(installed.state.phase, 'ready', installed.state.message);
      if(scenario==='integrity')assert.deepEqual([...appReads.values()],[1,1],'real manager migration and activation reuse its original parent verification');
      assert.equal(publications,1); const selected = await f.port.open(f.location,offer.releaseId);
      assert.notEqual(selected.descriptorSha256,offer.sourceSha256); assert.equal(selected.releaseId,offer.releaseId);
      const checkpoint = JSON.parse(readFileSync(join(home,'install/operations/initial/dev-preparation.json'),'utf8'));
      assert.equal(checkpoint.stage,'prepared');assert.equal(checkpoint.sourceOffer.sourceSha256,offer.sourceSha256);
      const candidateRecord = JSON.parse(readFileSync(join(home,'install/operations/initial/candidate.json'),'utf8'));
      assert.equal(candidateRecord.descriptorSha256,selected.descriptorSha256);
      async function advance(text) { writeFileSync(join(repository,'src/main.ts'),`export const source = ${text};\n`);await git(['commit','--quiet','-am',`source ${text}`],repository); }
      if(scenario==='integrity') {
        assert.throws(()=>assertIntegrityOperationCurrent(originalIntegrity,f.location,'initial'),{code:'candidate-conflict'},'completed manager invalidates original authority');
        const started=await f.manager().execute({protocolVersion:1,installationId:'fixture',operationId:'bounded-start',action:'start'});
        assert.equal(started.state.phase,'ready',started.state.message);
        const selectedNode=join(runtimeStorePaths(home,runtime).directory,runtime.relativeExecutable);
        assert.equal((await selectInstalledTui(f.location,target,f.peers,started)).node,selectedNode);
        assert.ok((await retryCommand(f.location,target,offer.releaseId)).includes(selectedNode));
        assert.deepEqual([...appReads.values()],[1,1],'ordinary start, readiness, TUI and Retry never scan application files');
        f.state.badReady=true;
        const restart=await f.manager().execute({protocolVersion:1,installationId:'fixture',operationId:'recover-control',action:'restart'});
        assert.equal(restart.state.phase,'blocked');assert.equal(restart.state.errorCode,'readiness-uncertain');f.state.badReady=false;
        const activations=f.state.activations.length,migrations=f.state.migrations.length;
        const recover=()=>f.manager().execute({protocolVersion:1,installationId:'fixture',operationId:'recover-control',action:'retry-migration'});
        for(const name of ['index.js','addon.node']) {
          const path=join(selected.directory,'node_modules/@insrc/fixture/dist',name),original=readFileSync(path);
          try {
            writeFileSync(path,Buffer.alloc(original.length,33));
            const blocked=await recover();assert.equal(blocked.state.phase,'blocked');assert.equal(blocked.state.errorCode,'archive-unsafe');
            assert.equal(f.state.activations.length,activations);assert.equal(f.state.migrations.length,migrations);
          } finally {writeFileSync(path,original);}
        }
        appReads.clear();const recovered=await recover();assert.equal(recovered.state.phase,'ready',recovered.state.message);
        assert.deepEqual([...appReads.values()],[1,1],'fresh recovery hashes application once before activation reconciliation');
        const shutdowns=f.state.shutdowns.length;
        // A genuine closed source worker may stage bad bytes. Parent integrity,
        // before publication/shutdown, remains authoritative.
        await advance(2);
        f.peers.dev=devDelivery(target,{workerEntrypoint:self,environment:()=>({...process.env,INSRC_DEV_PAYLOAD_CASE:'tamper'})});
        const proposed=await f.manager().checkUpgrade();
        const rejected=await f.manager().execute({protocolVersion:1,installationId:'fixture',operationId:'bad-stage',action:'upgrade',acceptedOfferId:proposed.offerId});
        assert.equal(rejected.state.phase,'preparing');assert.equal(rejected.state.errorCode,'archive-unsafe');
        const failed=JSON.parse(readFileSync(join(home,'install/operations/bad-stage/dev-preparation.json'),'utf8'));
        assert.equal((await readVerifiedDevBuildResult(home,failed)).outcome,'prepared');
        const failedPaths=devWorkerPaths(home,failed);
        await assert.rejects(verifyDevPayload(failedPaths.stage,target,f.location),{code:'archive-unsafe',message:'Immutable payload membership differs'});
        assert.equal(publications,1);assert.equal(f.state.shutdowns.length,shutdowns);
        assert.equal(f.manager().inspect().snapshot.installation.activeReleaseId,offer.releaseId);
      } else if (scenario === 'profile') {
        assert.equal(process.env.INSRC_QUALIFICATION_PROFILE,'slow-vm');
        assert.equal(run.budgets.runMs,14400000);
        const observation=JSON.parse(readFileSync(join(home,checkpoint.checkoutRelativePath,'.insrc/tmp/dev-preparation/profile-observation.json'),'utf8'));
        assert.equal(observation.profile,'slow-vm');assert.equal(observation.budgets.runMs,14400000);
        assert.equal(observation.budgets.cleanupMs,30000);
        assert.ok(managerBudgets.length>0);
        for(const budgets of managerBudgets)assert.deepEqual(budgets,{buildMs:2400000,fileMs:2400000,runMs:14400000,cleanupMs:120000});
        assert.ok(observation.node.startsWith(join(home,'runtimes')));
        assert.match(observation.npm,/npm[\\/]bin[\\/]npm-cli\.js$/);
        assert.equal(existsSync(join(home,checkpoint.checkoutRelativePath,'.insrc/tmp/test-harness/active')),false);
      } else if (scenario === 'publish') {
        // Reuse fully verified same-source bytes with a fresh adapter, without
        // another worker, checkpoint or publication under the immutable ID.
        const store=ControllerStore.acquire(f.location), prior=store.inspect().snapshot;
        store.commit({...prior,revision:prior.revision+1,installation:{...prior.installation,operationId:'reuse'},operation:{operationId:'reuse',phase:'preparing',predecessorId:offer.releaseId}},prior.revision);
        const lease={ensureRuntime:(...args)=>store.ensureRuntime(...args),location:store.location,assertHeld:()=>store.assertHeld(),inspect:()=>store.inspect(),publishCandidate:(...args)=>store.publishCandidate(...args)};
        try {
          const fresh=devDelivery(target,{workerEntrypoint:join(home,'missing-worker')});
          const reused=await fresh.prepare(lease,offer,{operationId:'reuse',readCheckpoint:()=>undefined,checkpoint:()=>assert.fail('reuse launched a new attempt')});
          assert.deepEqual(reused,selected); assert.equal(publications,1);
          const current=store.inspect().snapshot;store.commit({...current,revision:current.revision+1,installation:{...current.installation,operationId:undefined},operation:undefined},current.revision);
        } finally {store.close();}
        // A worker that closes without private completion evidence cannot clear
        // an unfinished preparing operation or trigger incumbent shutdown.
        await advance(2);const empty=join(root,'empty.mjs');writeFileSync(empty,"process.stdin.resume();process.stdin.once('data',()=>process.stdin.destroy());");
        f.peers.dev=devDelivery(target,{workerEntrypoint:empty});const proposed=await f.manager().checkUpgrade();
        const blocked=await f.manager().execute({protocolVersion:1,installationId:'fixture',operationId:'uncertain',action:'upgrade',acceptedOfferId:proposed.offerId});
        assert.equal(blocked.state.phase,'blocked');assert.equal(blocked.state.errorCode,'preparation-uncertain');
        assert.equal(f.manager().inspect().snapshot.installation.activeReleaseId,offer.releaseId);assert.equal(f.state.shutdowns.length,0);
        assert.equal(f.manager().inspect().snapshot.lastResult.phase,'ready');assert.equal(publications,1);
        await assert.rejects(f.manager().execute({protocolVersion:1,installationId:'fixture',operationId:'independent',action:'start'}),{code:'phase-conflict'});
      } else if (scenario === 'pinned') {
        assert.deepEqual(f.state.migrations, [], 'first install runs no migration hooks');
        await advance(2);const shown=await f.manager().checkUpgrade(), before=readFileSync(join(home,'install/controller.json'),'utf8');
        await advance(3);
        await assert.rejects(f.manager().execute({protocolVersion:1,installationId:'fixture',operationId:'stale',action:'upgrade',acceptedOfferId:shown.offerId}),{code:'offer-stale'});
        assert.equal(readFileSync(join(home,'install/controller.json'),'utf8'),before);assert.equal(existsSync(join(home,'install/operations/stale/intent.json')),false);assert.equal(publications,1);assert.equal(f.state.shutdowns.length,0);
        const refreshed=await f.manager().checkUpgrade(), accepted=await f.port.resolve(delivery);
        const prepare=f.port.prepare.bind(f.port);let moved=false;
        f.port.prepare=async(...args)=>{if(!moved){moved=true;await advance(4);}return prepare(...args);};
        const request={protocolVersion:1,installationId:'fixture',operationId:'upgrade',action:'upgrade',acceptedOfferId:refreshed.offerId};
        const upgraded=await f.manager().execute(request);assert.equal(upgraded.state.phase,'ready',upgraded.state.message);
        const final=await f.port.open(f.location,accepted.releaseId);assert.equal(final.manifest.sourceCommit,accepted.sourceCommit);
        assert.notEqual(final.manifest.sourceCommit,(await git(['rev-parse','HEAD'],repository)).text.trim());
        assert.equal(publications,2);assert.equal(f.state.shutdowns.length,1);
        assert.deepEqual(f.state.migrations.map(({operationId})=>operationId),['upgrade']);
        await f.manager().execute(request);assert.equal(publications,2);
        assert.deepEqual(f.state.migrations.map(({operationId})=>operationId),['upgrade']);
      } else {
        // Installed opening is independent of the source checkout and original
        // adapter cache. Only a future upgrade needs retained-source preflight.
        renameSync(repository,`${repository}-offline`);renameSync(join(home,'dev/checkouts'),join(home,'dev/checkouts-offline'));
        const result=await scope.start(process.execPath,[self,'--readonly',home,runtimeDirectory,JSON.stringify(target),offer.releaseId],{env:{...process.env,PATH:'',NODE_OPTIONS:'',NODE_PATH:''}});
        assert.equal(result.code,0,readFileSync(result.log,'utf8'));assert.equal(publications,1);
        const asset=join(selected.directory,'out/assets/runtime.json');writeFileSync(asset,'changed');
        await f.port.open(f.location,offer.releaseId); // Installed control does not hash app data.
        await assert.rejects(verifyDevPayload(selected.directory,target,f.location));
        writeFileSync(join(selected.directory,'bootstrap.mjs'),'changed control');
        await assert.rejects(f.port.open(f.location,offer.releaseId));
      }
    } finally {ControllerStore.prototype.publishCandidate=publish;fs.writeFileSync=write;io.open=asyncOpen;syncBuiltinESMExports();}
  });
}
