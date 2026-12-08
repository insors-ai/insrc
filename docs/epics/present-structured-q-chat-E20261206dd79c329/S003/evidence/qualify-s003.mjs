/** S003 evidence driver. Reuses the canonical owned build/test coordinator unchanged. */
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFileSync, writeFileSync, readdirSync } from 'node:fs';
import { dirname, join, relative, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { build, stop } from 'esbuild';
import ts from 'typescript';
import { createRun, participantContext } from '../../../../../scripts/test-harness/context.mjs';
import { withRun } from '../../../../../scripts/test-harness/process.mjs';
import { buildStages, fingerprint, inputFingerprint, REQUIRED_ARTIFACTS } from '../../../../../scripts/test-harness/build.mjs';
import { parseArgs, runHarness } from '../../../../../scripts/test-harness/run.mjs';

const root = resolve(fileURLToPath(new URL('../../../../../', import.meta.url)));
const here = dirname(fileURLToPath(import.meta.url));
const driver = relative(root, fileURLToPath(import.meta.url));
const hash = value => createHash('sha256').update(value).digest('hex');
const readJson = path => JSON.parse(readFileSync(path, 'utf8'));
const pure = ['src/shared/chat-qa.ts', 'src/shared/chat-qa-schema.ts', 'src/shared/chat-qa-validation.ts', 'src/shared/chat-qa-state.ts'];
const chat = name => `vscode-plugin/src/chat/__tests__/${name}.test.ts`;
const predecessorFiles = [
  'src/shared/__tests__/chat-qa-schema.test.ts', 'src/shared/__tests__/chat-qa-validation.test.ts', 'src/shared/__tests__/chat-qa-state.test.ts',
  ...['qa-widget-protocol','qa-widget-controller','qa-widget-renderer','qa-widget-integration','qa-widget-browser','qa-widget-performance','protocol','render-registry','chat-shell','qa-envelope-decoder', 'qa-adapter', 'cli-adapter', 'cli-adapter-correlation', 'cli-adapter-utf8', 'markers', 'stream-events',
    'chat-panel', 'turn-lifecycle', 'session-store', 'session-file-store', 'merged-session-store', 'session-output',
    'approval-queue', 'chat-queue-store', 'chat-queue-worker', 'chat-queue-runner'].map(chat),
];
const additions = [...readdirSync(join(root,'vscode-plugin/src/chat/__tests__')).filter(name=>/^qa-session.*\.test\.ts$/.test(name)).map(name=>'vscode-plugin/src/chat/__tests__/'+name),...['project-local-store','session-file-store.integration','transcript-pager','transcript-window'].map(chat)];
const files=[...new Set([...predecessorFiles,...additions])];
const nativeSources=[...readdirSync(join(root,'vscode-plugin/src/chat')).filter(name=>name.startsWith('qa-')&&name.endsWith('.ts')).map(name=>'vscode-plugin/src/chat/'+name),...['session-file-store','session-file-lock','session-row-backup','session-store','project-local-store','transcript-window','transcript-pager'].map(name=>'vscode-plugin/src/chat/'+name+'.ts'),'vscode-plugin/src/extension.ts',...readdirSync(join(root,'vscode-plugin/src/chat/__tests__')).filter(name=>name.startsWith('qa-')&&name.endsWith('.ts')).map(name=>'vscode-plugin/src/chat/__tests__/'+name)];
const sources = [...pure, ...['qa-widget-protocol','qa-widget-controller','qa-widget-renderer','qa-widget-client','protocol','render-registry','qa-envelope-decoder','cli-adapter','stream-events','markers','protocol-contract','session-store','turn-lifecycle','chat-panel'].map(name => `vscode-plugin/src/chat/${name}.ts`), ...files, ...nativeSources, ...['qa-widget-dom-fixture','qa-widget-browser-fixture','qa-widget-evidence'].map(name => `vscode-plugin/src/chat/__tests__/${name}.ts`), driver, 'docs/epics/present-structured-q-chat-E20261206dd79c329/S003/evidence/SELF-REVIEW.md'];
const sourceManifest = () => Object.fromEntries([...new Set(sources)].sort().map(path => [path, hash(readFileSync(join(root, path)))]));

function approvedArtifacts() {
  return [
    ['HLD-dd79c32976299859', 'docs/epics/present-structured-q-chat-E20261206dd79c329/HLD.md'],
    ['LLD-dd79c32976299859-s3', 'docs/epics/present-structured-q-chat-E20261206dd79c329/S003/LLD.md'],
    ['PLAN-dd79c32976299859-s3', 'docs/epics/present-structured-q-chat-E20261206dd79c329/S003/PLAN.md'],
  ].map(([id, document]) => {
    const record = readJson(join(root, '.insrc/artifacts', `${id}.json`)), life = record.meta.lifecycle;
    assert.equal(life.status, 'approved', id); assert.equal(life.approval.revision, life.revision.number, id);
    return { id, revision: life.revision.number, contentHash: life.revision.contentHash, document, documentSha256: hash(readFileSync(join(root, document))) };
  });
}

async function bundleProbe() {
  const context = participantContext(root);
  let result,historyKey;
  try {
    result = await build({ entryPoints: [join(root, 'vscode-plugin/src/chat/qa-widget-client.ts')], bundle: true, platform: 'browser', format: 'esm', target: 'chrome120', write: false, metafile: true, logLevel: 'silent' });
    historyKey=await build({entryPoints:[join(root,'vscode-plugin/src/chat/qa-history-key.ts')],bundle:true,platform:'browser',format:'esm',target:'chrome120',write:false,metafile:true,logLevel:'silent'});
    assert.deepEqual(Object.keys(historyKey.metafile.inputs),['vscode-plugin/src/chat/qa-history-key.ts']);
    assert.equal(/(?:eval\(|new Function)/.test(historyKey.outputFiles[0].text),false);
  } finally { stop(); }
  const inputs = Object.keys(result.metafile.inputs).map(path => path.replaceAll('\\', '/'));
  const sourceInputs = inputs.filter(path => /^(src|vscode-plugin\/src)\//.test(path)).sort();
  assert.deepEqual(sourceInputs, ['vscode-plugin/src/chat/qa-widget-client.ts','vscode-plugin/src/chat/qa-widget-renderer.ts'], 'Browser runtime imports must be only the private client and renderer, never Ajv, shared facade, daemon, provider, storage or filesystem.');
  assert.equal(inputs.some(path => path.includes('node_modules/')), false);
  assert.equal(/(?:eval\(|new Function)/.test(result.outputFiles[0].text),false);
  assert.equal(Object.values(result.metafile.outputs).some(output => output.imports.some(item => item.external)), false);
  const probe = { historyKey:{sourceInputs:Object.keys(historyKey.metafile.inputs),javascriptSha256:hash(historyKey.outputFiles[0].contents)}, result: 'pass', platform: 'browser', sourceInputs, dependencyInputCount: inputs.length,
    javascriptBytes: result.outputFiles[0].contents.length, javascriptSha256: hash(result.outputFiles[0].contents),
    extensionOutputFingerprint: fingerprint(root, ['vscode-plugin/out']) };
  writeFileSync(join(context.workspace, 'qa-bundle-probe.json'), JSON.stringify(probe, null, 2) + '\n', { mode: 0o600 });
}

async function qualify() {
  const bindings = approvedArtifacts(), beforeSources = sourceManifest();
  const baseline=readJson(join(root,'docs/epics/present-structured-q-chat-E20261206dd79c329/S001/evidence/qualification.json'));
  for(const path of pure)assert.equal(hash(readFileSync(join(root,path))),baseline.sourceManifest[path],`S001 pure contract changed: ${path}`);
  const selection = parseArgs(root, ['--concurrency=1', ...files]);
  const run = createRun(root, { selectedFiles: selection.files, budgets: selection.budgets });
  let captured, failure;
  const stages = [...buildStages(run),
    ['node_modules/typescript/bin/tsc', '-p', 'vscode-plugin/tsconfig.json'],
    ['node_modules/typescript/bin/tsc', '-p', 'vscode-plugin/tsconfig.webview.json'],
    ['vscode-plugin/esbuild.mjs'], [driver, '--bundle-probe'],
  ];
  try {
    await withRun(run, async scope => {
      const result = await runHarness(root, selection, { ownedRun: run, ownedScope: scope, syncAssets: true,
        buildOptions: { stages, requiredArtifacts: [...REQUIRED_ARTIFACTS, 'vscode-plugin/out/extension.js', 'vscode-plugin/out/uninstall.js', 'vscode-plugin/out/scratch-editor/editor.js'] },
        // Limit forced completion to the legacy fixture with retained handles.
        // Some Node 22 synchronous suites lose case reports with force-exit.
        testArgs: file => ['--import', 'tsx', '--test', ...(file === chat('chat-panel') ? ['--test-force-exit'] : []), '--test-reporter=tap', file],
      });
      assert.equal(result.code, 0, 'Selected fixture qualification failed.');
      const report = readJson(join(run.workspace, 'results.json'));
      assert.equal(report.incomplete, false);
      const totals = { tests: 0, pass: 0, fail: 0, cancelled: 0, skipped: 0, todo: 0 };
      for (const item of report.results) {
        assert.equal(item.code, 0, item.file); assert.equal(item.timedOut, false, item.file);
        assert.equal(item.coverage.status, 'reported', item.file);
        const counts = item.coverage.counts;
        assert.ok(counts.tests > 0, item.file); assert.equal(counts.pass, counts.tests, item.file);
        for (const key of ['fail', 'cancelled', 'skipped', 'todo']) assert.equal(counts[key], 0, `${item.file}: ${key}`);
        const source = ts.createSourceFile(item.file, readFileSync(join(root, item.file), 'utf8'), ts.ScriptTarget.Latest, true);
        const log = readFileSync(join(root, item.log), 'utf8');
        // Verify every explicitly declared top-level case, independently of TAP
        // totals: an internally consistent but partial report must never pass.
        for (const statement of source.statements) {
          if (!ts.isExpressionStatement(statement) || !ts.isCallExpression(statement.expression)) continue;
          const call = statement.expression, title = call.arguments[0];
          if (call.expression.getText(source) !== 'test' || !title || !ts.isStringLiteral(title)) continue;
          const escaped = title.text.replaceAll('\\', '\\\\').replaceAll('#', '\\#');
          assert.ok(log.includes('# Subtest: ' + escaped + '\n'), `${item.file}: missing declared test ${title.text}`);
        }
        for (const key of Object.keys(totals)) totals[key] += counts[key];
      }
      const selected=new Set(report.results.map(item=>item.file));
      for(const file of predecessorFiles)assert.ok(selected.has(file),'missing predecessor file: '+file);
      const taskRecord=readJson(join(root,'.insrc/artifacts/TESTS-dd79c32976299859-s3.json'));
      const mapped=[];
      for(let number=1;number<=11;number++){
        const task=taskRecord.body.tasks.find(task=>task.taskId==='t'+number);assert.ok(task&&task.testsPassed,'missing passed task t'+number);
        for(const test of task.tests)for(const c of test.cases??[]){
          const item=report.results.find(item=>item.file===c.file);assert.ok(item,'missing task file: '+c.file);
          const escaped=c.title.replaceAll('\\','\\\\').replaceAll('#','\\#');assert.ok(readFileSync(join(root,item.log),'utf8').includes('# Subtest: '+escaped+'\n'),'missing task case '+c.title);
          mapped.push({task:task.taskId,name:test.name,file:c.file,title:c.title,result:'pass'});
        }
      }
      const prepared = readJson(join(run.workspace, 'prepared.json')), probe = readJson(join(run.workspace, 'qa-bundle-probe.json'));
      assert.equal(fingerprint(root, ['vscode-plugin/out']), probe.extensionOutputFingerprint, 'Extension output drifted during tests.');
      const manifest = sourceManifest();
      assert.deepEqual(manifest,beforeSources,'Qualification source changed during the run.');
      assert.equal(inputFingerprint(root, selection.files), prepared.inputFingerprint, 'Sources drifted after test completion.');
      assert.deepEqual(approvedArtifacts(), bindings, 'Approved design/plan references changed.');
      const browserEvidence=Object.fromEntries(['browser-interactions.json','browser-layouts.json','performance.json','performance-delayed.json'].map(name=>{const path=join(here,'predecessor',name),value=readJson(path);assert.equal(value.result,'pass',name);for(const [source,sha] of Object.entries(value.sources))assert.equal(hash(readFileSync(join(root,source))),sha,`${name}: stale ${source}`);return [name,{sha256:hash(readFileSync(path)),data:value}];}));
      const performanceEvidence=browserEvidence['performance.json'].data;
      const percentile=values=>[...values].sort((a,b)=>a-b)[Math.ceil(values.length*.95)-1];
      assert.ok(performanceEvidence.raw.inputs.length>=100&&performanceEvidence.raw.tabs.length>=40);
      for(const [key,values,budget] of [['inputPaint',performanceEvidence.raw.inputs.map(s=>s.ms),100],['tabPaint',performanceEvidence.raw.tabs.map(s=>s.ms),150],['mutationToAck',performanceEvidence.raw.mutationToAck.map(s=>s.ms),500]]){assert.equal(percentile(values),performanceEvidence.p95Ms[key]);assert.ok(percentile(values)<=budget);}
      const nativeEvidence=Object.fromEntries(['native-crash-boundaries.json','native-browser-restoration.json','native-browser-retries.json','native-performance.json'].map(name=>{const path=join(here,name),value=readJson(path);return [name,{sha256:hash(readFileSync(path)),data:value}];}));
      const nativePerformance=nativeEvidence['native-performance.json'].data;assert.equal(nativePerformance.result,'pass');assert.equal(nativePerformance.filesystem.type,0xef53);assert.equal(nativePerformance.historicGroups,100);assert.equal(nativePerformance.headBytes.after>1000000,true);
      for(const [source,sha]of Object.entries(nativePerformance.sources))assert.equal(hash(readFileSync(join(root,source))),sha,'stale native source '+source);
      for(const [key,values,budget]of [['inputPaint',nativePerformance.raw.inputs.map(s=>s.ms),100],['tabPaint',nativePerformance.raw.tabs.map(s=>s.ms),150],['hostToAck',nativePerformance.raw.mutationToAck.map(s=>s.hostToAckMs),500]]){assert.equal(percentile(values),nativePerformance.p95Ms[key]);assert.ok(percentile(values)<=budget);}
      const crashes=nativeEvidence['native-crash-boundaries.json'].data;assert.equal(crashes.filesystemType,0xef53);assert.equal(crashes.cases.filter(c=>!c.category).length,17);assert.equal(crashes.cases.filter(c=>c.category==='native-exception').length,15);
      const companions=['docs/epics/present-structured-q-chat-E20261206dd79c329/S003/sequence-diagram.html','docs/epics/present-structured-q-chat-E20261206dd79c329/S002/ux-mock.html'].map(path=>{const content=readFileSync(join(root,path),'utf8');assert.ok(content.includes('./LLD.md'),path);return {path,sha256:hash(content)};});
      captured = { mappedTaskCases:mapped, nativeEvidence, browserEvidence, companions, result: 'pass', totals, report, prepared, bundleProbe: probe, sourceManifest: manifest,
        testLogSha256: Object.fromEntries(report.results.map(item => [item.log, hash(readFileSync(join(root, item.log)))])) };
    });
  } catch (error) { failure = { code: error.code ?? 'qualification-failed', message: error.message }; }
  const cleanup = readJson(join(run.workspace, 'cleanup.json'));
  const evidence = { schemaVersion: 1, story: 'dd79c32976299859/s3', completedAt: new Date().toISOString(),
    sourceCommit: process.env.INSRC_QA_SOURCE_COMMIT ?? null, platform: process.platform, arch: process.arch, runtime: run.runtime,
    runId: run.runId, workspace: relative(root, run.workspace), result: failure || !cleanup.confirmedClosed ? 'fail' : 'pass',
    testMode: 'node --test; chat-panel only uses --test-force-exit; owned per-file budgets and literal top-level test-name completeness checks', buildStages: stages, approvedArtifacts: bindings,
    ...captured, ...(failure ? { failure } : {}), cleanup,
    limitations: ['Provider streams are fixtures; no Claude/Codex/Vibe native-session delivery qualification is claimed (S004).',
      'Storage and restoration are qualified; production authoring, serial queue/protected compatibility cutover and native-provider continuation remain disabled for S004.',
      'Only legacy chat-panel uses force-exit; natural disposal inside that fixture is not claimed. All other selected files must naturally close; coordinator child closure is recorded.',
      'Real Chrome runs the actual nonce shell with native ext4 file/Git guards; installed VSCode GUI is not qualified.',
      'SIGKILL proves local process-loss boundaries and real synchronization ordering, not physical power loss. Performance is reference-machine scoped; no universal hardware guarantee.',
      'This is all required and affected S001/S002/S003 coverage, not the repository-wide test sweep.'],
  };
  if (failure || !cleanup.confirmedClosed) evidence.result = 'fail';
  writeFileSync(join(here, 'qualification.json'), JSON.stringify(evidence, null, 2) + '\n');
  process.stdout.write(JSON.stringify({ result: evidence.result, runId: run.runId, totals: captured?.totals, evidence: relative(root, join(here, 'qualification.json')), failure }) + '\n');
  if (evidence.result !== 'pass') process.exitCode = 1;
}

if (process.argv.includes('--bundle-probe')) await bundleProbe();
else {process.env.INSRC_QA_EVIDENCE_DIR=join(here,'predecessor');await qualify();}
