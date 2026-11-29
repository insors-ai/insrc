import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdir, readFile, writeFile, readdir } from 'node:fs/promises';
import { join } from 'node:path';
import { cpus, totalmem, freemem, loadavg, release } from 'node:os';
import { randomUUID } from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { nativeScratchRun } from './fixtures/scratch-native-runner.js';
import { startNativeSavedDaemon, startNativeScratchDisplay } from './fixtures/scratch-list-native-services.js';
import { auditSavedTimings, createSavedPerformanceCorpus, copySavedPerformanceCorpus, fullBoundScratchSource, savedPerformanceQueries, scratchHash, nearestP95 } from './fixtures/scratch-list-performance-data.js';
const delay = (ms: number) => new Promise(resolve => setTimeout(resolve, ms));
const digest = async (file: string) => scratchHash(await readFile(file));
const traces = async (root: string) => (await readFile(join(root, 'daemon-ready.json.queries.jsonl'), 'utf8')).trim().split('\n').filter(Boolean).map(line => JSON.parse(line));
test('full saved-corpus native query paint and concurrent full-bound typing qualification on floor or current', { skip: process.env['INSRC_NATIVE_SAVED_PERF'] !== '1', timeout: 1200000 }, async t => {
  const target = process.env['INSRC_NATIVE_SAVED_TARGET']; assert.ok(target === 'floor' || target === 'current');
  const binary = target === 'floor' ? '/home/subho/.insrc/native-tools/VSCode-linux-x64/code' : '/usr/share/code/code';
  const version = target === 'floor' ? '1.141.0' : JSON.parse(await readFile('/usr/share/code/resources/app/package.json', 'utf8')).version;
  const h = await nativeScratchRun('./scratch-list-performance-host.ts', { timeoutMs: 600000 });
  t.diagnostic(`Retained ${target} full qualification: ${h.root}`);
  const sourceBase = join(h.root, 'corpus'), corpus = await createSavedPerformanceCorpus(sourceBase), cold: any[] = [], warm: any[] = [], startup: any[] = [];
  const load: any[] = [], updates: any[] = [], health: any[] = [], outcomes: any[] = [];
  const sourceFiles = ['scratch-list-performance-host.ts', 'scratch-list-performance-data.ts', 'scratch-editor-performance-host.ts', 'scratch-native-runner.ts', 'scratch-native-cdp.ts', 'scratch-list-native-services.ts', 'scratch-native-list-models.ts', 'scratch-owned-process.ts', 'scratch-proof-probe.ts', 'scratch-idle-native-assets.ts'];
  const sourceHashes = Object.fromEntries(await Promise.all(sourceFiles.map(async file => [file, await digest(fileURLToPath(new URL(`./fixtures/${file}`, import.meta.url)))])));
  const toolHashes = { code: await digest(binary), node: await digest(process.execPath), xvfb: await digest('/home/subho/.insrc/native-tools/root/usr/bin/Xvfb'), xclip: await digest('/home/subho/.insrc/native-tools/root/usr/bin/xclip') };
  const qualificationSourceHash=await digest(fileURLToPath(import.meta.url));
  const runtimeHashes=Object.fromEntries(await Promise.all(['out/daemon/threads/scratchpad-index-worker.js','out/daemon/threads/scratchpad-query-worker.js','out/scratchpads/query.js','out/scratchpads/query-service.js','out/scratchpads/reconcile.js','out/scratchpads/projection.js','out/scratchpads/store.js','out/shared/scratchpad-list.js','src/scratchpads/__tests__/fixtures/saved-list-daemon.mjs'].map(async file=>[file,await digest(file)])));
  const searchBundleHash=await digest(join(h.root,'extension','out','fixture.cjs'));
  const hardware = { cpu: cpus()[0]?.model, logicalCpus: cpus().length, totalmem: totalmem(), freemem: freemem(), loadavg: loadavg(), release: release(), platform: process.platform };
  const priorTrace = process.env['INSRC_NATIVE_QUERY_TRACE']; process.env['INSRC_NATIVE_QUERY_TRACE'] = '1';
  const { participantContext } = await import(new URL('../../../../scripts/test-harness/context.mjs', import.meta.url).href);
  const context = participantContext(), prepared = JSON.parse(await readFile(join(context.workspace, 'prepared.json'), 'utf8'));
  let daemon: Awaited<ReturnType<typeof startNativeSavedDaemon>> | undefined, display: Awaited<ReturnType<typeof startNativeScratchDisplay>> | undefined;
  let error: unknown, audit: unknown, searchResult: any, baselineResult: any, typingResult: any, typingRoot: string | undefined, loading = false, loadError: unknown;
  let jobs: Promise<void>[] = [];
  const record = async () => writeFile(join(h.root, 'S002-performance-result.json'), JSON.stringify({ passed: !error && !!audit && (audit as { passed: boolean }).passed && typingResult?.passed === true, target, version, hardware, sourceHashes, qualificationSourceHash, runtimeHashes, searchBundleHash, toolHashes, corpus, cold, warm, startup, load, updates, health, outcomes, audit, searchResult, baselineResult, typingResult, typingRoot, retainedRoot: h.root, coordinator: { runId: context.runId, inputFingerprint: prepared.inputFingerprint, outputFingerprint: prepared.outputFingerprint }, clocks: { query: 'same daemon performance.now at service entry after route validation through response-ready, includes queue and preparation', paint: 'same renderer performance.now at actual last input through production two-RAF paint, includes150msdebounce', typing: 'unchanged S001 native beforeinput->render/apply-ack, includes300ms idle' }, queryCadenceMs:150,noProviderCalls: true, ...(error ? { error: String(error) } : {}) }, null, 2));
  async function start(root: string, ordinal: number) {
    await mkdir(root, { recursive: true }); await copySavedPerformanceCorpus(sourceBase, join(root, 'home', '.insrc', 'scratches'), corpus);
    const began=performance.now(),owner=await startNativeSavedDaemon(root);
    const progress=(await readFile(join(root,'daemon-ready.json.startup.jsonl'),'utf8')).trim().split('\n').filter(Boolean).map(line=>JSON.parse(line));
    startup.push({ordinal,elapsedMs:performance.now()-began,clock:'parent monotonic launch through ready; progress uses its own daemon monotonic origin',progress,root});return owner;
  }
  try {
    const queries = savedPerformanceQueries(), coldMix = [0, 1, 2, 3, 20, 21, 22, 23, 40, 41, 42, 43, 60, 61, 62, 63, 70, 71, 72, 73];
    for (const [ordinal, queryIndex] of coldMix.entries()) {
      const root = join(h.root, `cold-${ordinal}`); let owner;
      try {
        owner = await start(root, ordinal); const query = queries[queryIndex]!, requestId = randomUUID();
        const result = await owner.control.query({ protocolVersion: 1, requestId, surface: 'panel', limit: 20, search: query.query });
        const coldTrace=await traces(root);assert.equal(coldTrace.length,1,'A cold sample must be the first saved-list query of its fresh daemon/read workers');const raw=coldTrace.find(row => row.requestId === requestId); assert.ok(raw?.passed); assert.equal(result.totalNotes, 1020); assert.equal(result.totalMatches, query.expected); assert.equal(result.status, 'ready');
        cold.push({ ordinal, ...query, requestId, elapsedMs: raw.elapsedMs, passed: true, indexEpoch: result.indexEpoch, generation: result.generation, root });
      } catch (failure) { cold.push({ ordinal, passed: false, error: String(failure), root }); throw failure; }
      finally { await owner?.close(); await record(); }
    }
    daemon = await start(h.root, 20); display = await startNativeScratchDisplay(h.root);
    const env = { HOME: daemon.fixtureHome, DISPLAY: display.display, INSRC_NATIVE_PRIVATE_DISPLAY: '1', INSRC_NATIVE_OWNED_CODE: '1', INSRC_NATIVE_NO_AI: '1', INSRC_CODE_BIN: binary, INSRC_NATIVE_SAVED_DAEMON: '1', INSRC_NATIVE_SAVED_SOURCE: daemon.ready.source, INSRC_NATIVE_SAVED_SOCKET: daemon.ready.socket };
    searchResult = await h.launch('search-performance', env); outcomes.push(searchResult);
    assert.equal(searchResult.passed, true, String(searchResult.error)); assert.equal(searchResult.vscode, version); assert.equal(searchResult.disposal?.state, 'confirmed'); assert.equal(searchResult.evidenceError, undefined); assert.equal(searchResult.exitCode, 0); assert.equal(searchResult.timedOut, false);
    const raw = await traces(h.root);
    for (const final of searchResult.warm) {
      const query = raw.find(row => row.requestId === final.requestId); assert.ok(query?.passed); assert.equal(query.totalNotes, 1020); assert.equal(query.totalMatches, final.expected); assert.equal(query.queryHash, final.queryHash);
      warm.push({ ...final, queryMs: query.elapsedMs, indexEpoch: query.indexEpoch, generation: query.generation });
    }
    assert.equal(new Set(warm.map(row=>row.requestId)).size,80,'Every final sample has its own actual request');
    audit = auditSavedTimings(cold, warm); await record();
    // Keep all samples before asserting the timing budget, including an
    // unsuccessful final cohort. Never silently select only its fast rows.
    assert.equal((audit as { passed: boolean }).passed, true, JSON.stringify(audit));
    const baseline=await nativeScratchRun('./scratch-editor-performance-host.ts',{timeoutMs:600000});
    try{baselineResult=await baseline.launch('performance',{...env,INSRC_NATIVE_PERF_NOTE_ID:'full-00.md'});outcomes.push({baselineRoot:baseline.root,baseline:baselineResult});}
    finally{await baseline.dispose({retainFiles:true});}
    assert.equal(baselineResult.passed,true,String(baselineResult.error));assert.equal(baselineResult.disposal?.state,'confirmed');assert.equal(baselineResult.exitCode,0);assert.equal(baselineResult.evidenceError,undefined);assert.equal(baselineResult.timedOut,false);
    assert.equal(baselineResult.hardware.vscode,version);assert.equal(baselineResult.samples.length,40);
    await writeFile(join(daemon.ready.source,'full-00.md'),fullBoundScratchSource());
    await daemon.control.reconcile({protocolVersion:1,requestId:randomUUID()});
    loading = true; const pendingUpdates: any[] = [];
    jobs = [
      (async () => { let ordinal = 0,nextQuery=performance.now(); while (loading || pendingUpdates.length) {
        // Model the production trailing-search debounce ceiling, without a
        // zero-gap raw-RPC saturation loop that the UI cannot generate.
        await delay(Math.max(0,nextQuery-performance.now()));nextQuery=performance.now()+150;
        const update = pendingUpdates[0], query = update?.marker ?? (ordinal++ % 2 ? 'shared' : 'Readable'), requestId = randomUUID(), began = performance.now();
        const attempt:any={requestId,queryHash:scratchHash(query),wallAt:Date.now(),began,passed:false,terminal:'pending'};load.push(attempt);
        try{
          const result=await daemon!.control.query({protocolVersion:1,requestId,surface:'panel',limit:20,search:query});
          Object.assign(attempt,{elapsedMs:performance.now()-began,totalNotes:result.totalNotes,totalMatches:result.totalMatches,status:result.status,indexEpoch:result.indexEpoch,generation:result.generation,passed:true,terminal:'response'});
          assert.equal(result.status,'ready');assert.equal(result.totalNotes,1020);
          const complete=update&&result.entries.find(card=>card.ref.stableId===update.id&&card.sourceDigest===update.sha256&&card.size===1048576);
          if(update&&result.totalMatches===1&&complete){update.observedAt=performance.now();update.convergedMs=update.observedAt-update.writtenAt;update.generation=result.generation;update.observedDigest=complete.sourceDigest;update.observedBytes=complete.size;pendingUpdates.shift();}
        }catch(failure){Object.assign(attempt,{elapsedMs:performance.now()-began,passed:false,terminal:'failed',error:String(failure)});throw failure;}
        if (update) assert.ok(performance.now() - update.writtenAt < 15000, 'Saved ingestion did not converge under load');
      } })(),
      (async () => { let ordinal = 0, next = performance.now() + 400; const full = fullBoundScratchSource(); while (loading) {
        await delay(Math.max(0, next - performance.now())); if (!loading) break; const began = performance.now(), marker = `update_${String(ordinal).padStart(8, '0')}`, id = `full-${String(ordinal % 19 + 1).padStart(2, '0')}.md`, offset = '# Performance\n\n'.length;
        const text = full.slice(0, offset) + marker + full.slice(offset + marker.length); assert.equal(Buffer.byteLength(text), 1048576);
        await writeFile(join(daemon!.ready.source, id), text); const row = { ordinal: ordinal++, id, marker, scheduledAt: next, began, writtenAt: performance.now(), wallAt: Date.now(), bytes: Buffer.byteLength(text), sha256: scratchHash(text) }; updates.push(row); pendingUpdates.push(row); next += 400;
      } })(),
      (async () => { while (loading) { const began = performance.now(), state = await daemon!.state(); health.push({ wallAt: Date.now(), elapsedMs: performance.now() - began, ...state }); assert.equal(state.registry, 0); assert.equal(state.entities, 0); assert.equal(state.health.state, 'ok'); await delay(100); } })(),
    ].map(job => job.catch(failure => { loadError ??= failure; loading = false; }));
    const typing = await nativeScratchRun('./scratch-editor-performance-host.ts', { timeoutMs: 600000 }); typingRoot = typing.root;
    try { typingResult = await typing.launch('performance', { ...env, INSRC_NATIVE_PERF_NOTE_ID: 'full-00.md' }); outcomes.push(typingResult); }
    finally { loading = false; await Promise.all(jobs); await typing.dispose({ retainFiles: true }); }
    if (loadError) throw loadError;
    assert.equal(typingResult.passed, true, String(typingResult.error)); assert.equal(typingResult.vscode ?? typingResult.hardware?.vscode, version); assert.equal(typingResult.disposal?.state, 'confirmed'); assert.equal(typingResult.exitCode, 0); assert.equal(typingResult.evidenceError, undefined); assert.equal(typingResult.timedOut, false);
    assert.ok(updates.length >= 20 && updates.every(row => Number.isFinite(row.convergedMs)&&row.observedDigest===row.sha256&&row.observedBytes===1048576)); assert.ok(load.length >= 20 && health.length >= 20);
    assert.ok(typingResult.medianRenderMs <= 150 && typingResult.p95AckMs <= 1500); assert.equal(typingResult.samples.length, 40);
    const finalCorpus = await Promise.all((await readdir(daemon.ready.source)).filter(file => file.endsWith('.md')).sort().map(async file => ({ file, sha256: await digest(join(daemon!.ready.source, file)) })));
    const loadSummary = { queries: load.length, updates: updates.length, healthP95Ms: nearestP95(health.map(row => row.elapsedMs)), ingestionP95Ms: nearestP95(updates.map(row => row.convergedMs)), finalCorpus };
    outcomes.push(loadSummary); assert.equal(finalCorpus.length, 1020);
    assert.equal(await digest(binary), toolHashes.code, 'VSCode binary changed during the qualification'); if (target === 'current') assert.equal(JSON.parse(await readFile('/usr/share/code/resources/app/package.json', 'utf8')).version, version);
  } catch (failure) { error = failure; }
  finally {
    loading = false; await Promise.all(jobs); try { await display?.close(); } catch (failure) { error ??= failure; } try { await daemon?.close(); } catch (failure) { error ??= failure; }
    await record(); if (priorTrace === undefined) delete process.env['INSRC_NATIVE_QUERY_TRACE']; else process.env['INSRC_NATIVE_QUERY_TRACE'] = priorTrace; await h.dispose({ retainFiles: true });
  }
  if (error) throw error;
});
