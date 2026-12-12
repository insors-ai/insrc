/** T26 evidence driver. Reuses S003's canonical owned coordinator and final native matrices. */
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {readFileSync,writeFileSync,readdirSync,mkdirSync,existsSync,copyFileSync} from 'node:fs';
import {join,resolve,relative,dirname,basename} from 'node:path';
import {fileURLToPath} from 'node:url';
import {build,stop} from 'esbuild';
import ts from 'typescript';
import {createRun,participantContext} from '../../../../../../scripts/test-harness/context.mjs';
import {withRun} from '../../../../../../scripts/test-harness/process.mjs';
import {buildStages,fingerprint,inputFingerprint,REQUIRED_ARTIFACTS} from '../../../../../../scripts/test-harness/build.mjs';
import {parseArgs,runHarness} from '../../../../../../scripts/test-harness/run.mjs';
const root=resolve(fileURLToPath(new URL('../../../../../../',import.meta.url))),here=dirname(fileURLToPath(import.meta.url)),driver=relative(root,fileURLToPath(import.meta.url));
const epic='docs/epics/present-structured-q-chat-E20261206dd79c329',sha=v=>createHash('sha256').update(v).digest('hex'),json=p=>JSON.parse(readFileSync(resolve(root,p),'utf8'));
const chat='vscode-plugin/src/chat/',tests=chat+'__tests__/';
const walk=directory=>existsSync(directory)?readdirSync(directory,{withFileTypes:true}).flatMap(e=>e.isDirectory()?walk(join(directory,e.name)):[join(directory,e.name)]):[];
const old=[1,2,3].map(n=>json(epic+'/S00'+n+'/evidence/qualification.json'));
const records=[1,2,3,4].map(n=>json('.insrc/artifacts/TESTS-dd79c32976299859-s'+n+'.json'));
const mapped=records.flatMap((r,n)=>r.body.tasks.filter(t=>n!==3||Number(t.taskId.slice(1))<=25).flatMap(t=>{assert.equal(t.testsPassed,true,'prior task '+t.taskId);return t.tests.flatMap(test=>(test.cases??[]).map(c=>({story:'s'+(n+1),task:t.taskId,name:test.name,...c})));}));
const files=[...new Set([...old.flatMap(x=>x.report.selectedFiles),...mapped.map(c=>c.file),
 ...readdirSync(resolve(root,tests)).filter(n=>/^qa-.*\.test\.ts$/.test(n)).map(n=>tests+n),
 ...['attachment-store','chat-queue-fault-injection','chat-queue-outbox-host','chat-queue-routing','chat-queue-setup','extension-chat-wiring','session-lock','session-index','session-title'].map(n=>tests+n+'.test.ts'),
 ...walk(resolve(root,'src/shared/__tests__')).filter(p=>/chat-qa.*\.test\.ts$/.test(p)).map(p=>relative(root,p)),
 ...walk(resolve(root,'src/artifact-theme/__tests__')).filter(p=>p.endsWith('.test.ts')).map(p=>relative(root,p)),
 ...walk(resolve(root,'src/workflow/artifacts/companion/__tests__')).filter(p=>p.endsWith('.test.ts')).map(p=>relative(root,p)),
])].sort();
const sources=[...new Set([...files,...['src/shared',chat,tests,'src/artifact-theme','src/workflow/artifacts/companion','scripts/test-harness'].flatMap(dir=>walk(resolve(root,dir)).filter(p=>/\.(ts|mjs|py)$/.test(p)).map(p=>relative(root,p))),
 'vscode-plugin/src/extension.ts','docs/structured-qa-recovery.md',driver,relative(root,join(here,'qualify-builds.mjs')),relative(root,join(here,'regenerate-companions.mjs')),
 ...['HLD.md','S001/LLD.md','S002/LLD.md','S003/LLD.md','S004/LLD.md','S004/PLAN.md','S004/er-model.html','S004/sequence-diagram.html','S004/ux-mock.html'].map(p=>epic+'/'+p)
])].sort();
const sourceManifest=()=>Object.fromEntries(sources.map(p=>[p,sha(readFileSync(resolve(root,p)))]));
const sort=v=>Array.isArray(v)?v.map(sort):v&&typeof v==='object'?Object.fromEntries(Object.keys(v).sort().map(k=>[k,sort(v[k])])):v;
function approvals(){return ['HLD-dd79c32976299859',...[1,2,3,4].flatMap(n=>['LLD','PLAN'].map(k=>k+'-dd79c32976299859-s'+n))].map(id=>{
 const a=json('.insrc/artifacts/'+id+'.json'),l=a.meta.lifecycle;assert.ok(['approved','completed'].includes(l.status),id);assert.equal(l.approval.revision,l.revision.number,id);
 const hash=sha(JSON.stringify(sort({description:a.meta.envelope.description,body:a.body,citations:a.citations})));assert.equal(hash,l.revision.contentHash,id+' content integrity');
 return {id,revision:l.revision.number,contentHash:hash,status:l.status,approval:l.approval};
});}
async function probe(){
 const c=participantContext(root);let widget,history;
 try{widget=await build({entryPoints:[resolve(root,chat+'qa-widget-client.ts')],bundle:true,platform:'browser',format:'esm',write:false,metafile:true});history=await build({entryPoints:[resolve(root,chat+'qa-history-key.ts')],bundle:true,platform:'browser',format:'esm',write:false,metafile:true});}finally{stop();}
 assert.deepEqual(Object.keys(widget.metafile.inputs).sort(),[chat+'qa-widget-client.ts',chat+'qa-widget-renderer.ts']);assert.deepEqual(Object.keys(history.metafile.inputs),[chat+'qa-history-key.ts']);
 for(const bundle of [widget,history]){assert.doesNotMatch(bundle.outputFiles[0].text,/(?:eval\(|new Function|node:|require\()/);assert.equal(Object.values(bundle.metafile.outputs).some(o=>o.imports.some(i=>i.external)),false);}
 writeFileSync(join(c.workspace,'qa-bundle-probe.json'),JSON.stringify({result:'pass',widgetInputs:Object.keys(widget.metafile.inputs),widgetHash:sha(widget.outputFiles[0].contents),historyInputs:Object.keys(history.metafile.inputs),historyHash:sha(history.outputFiles[0].contents),extensionOutputFingerprint:fingerprint(root,['vscode-plugin/out'])},null,2)+'\n');
}
function verifyReport(report){
 assert.equal(report.incomplete,false);assert.equal(report.effectiveConcurrency,1);assert.equal(report.liveTests,'1');assert.deepEqual(report.results.map(r=>r.file).sort(),files);
 const totals={tests:0,pass:0,fail:0,skipped:0,cancelled:0,todo:0},logs=new Map();
 for(const item of report.results){assert.equal(item.code,0,item.file);assert.equal(item.timedOut,false,item.file);assert.equal(item.coverageIncomplete,false,item.file);assert.equal(item.coverage.status,'reported',item.file);
  const counts=item.coverage.counts;assert.ok(counts.tests>0,item.file);assert.equal(counts.tests,counts.pass,item.file);for(const k of ['fail','skipped','cancelled','todo'])assert.equal(counts[k],0,item.file+': '+k);
  const text=readFileSync(resolve(root,item.log),'utf8');logs.set(item.file,text);const source=ts.createSourceFile(item.file,readFileSync(resolve(root,item.file),'utf8'),ts.ScriptTarget.Latest,true);
  for(const statement of source.statements){if(!ts.isExpressionStatement(statement)||!ts.isCallExpression(statement.expression))continue;const c=statement.expression,t=c.arguments[0];if(c.expression.getText(source)!=='test'||!t||!ts.isStringLiteral(t))continue;assert.ok(text.includes('# Subtest: '+t.text.replaceAll('\\','\\\\').replaceAll('#','\\#')+'\n'),'missing literal case '+item.file+' '+t.text);}
  for(const k of Object.keys(totals))totals[k]+=counts[k];
 }
 for(const c of mapped){assert.ok(logs.has(c.file),'missing mapped file '+c.file);assert.ok(logs.get(c.file).includes('# Subtest: '+c.title.replaceAll('\\','\\\\').replaceAll('#','\\#')+'\n'),'missing mapped case '+c.title);}
 return totals;
}
function nativeProofs(paths){
 const proof=paths.filter(p=>p.endsWith('.json')).flatMap(path=>{try{const data=json(path);return data.evidenceClass==='native'&&data.binary&&data.finishedAt?[{path,sha256:sha(readFileSync(path)),data}]:[];}catch{return [];}});
 const summary=[];
 for(const provider of ['claude','codex','vibe']){
  const all=proof.filter(p=>p.data.provider===provider);assert.ok(all.length>=8,provider+' complete actual native matrix evidence');
  for(const p of all){const d=p.data;assert.equal(d.globalConfigMutation,false);assert.deepEqual(d.sources,d.sourcesAfter,p.path);assert.deepEqual(d.globalConfigBefore,d.globalConfigAfter,p.path);assert.equal(d.finalProcesses.length,d.processes.length,p.path);for(const child of d.finalProcesses)assert.equal(child.state,'departed',p.path);
   for(const [source,hash]of Object.entries(d.sources))assert.equal(sha(readFileSync(resolve(root,source))),hash,p.path+' source '+source);
   for(const artifact of d.binary.artifacts)assert.equal(sha(readFileSync(artifact.path)),artifact.sha256,p.path+' runtime '+artifact.path);
  }
  for(const outcome of ['submitted','rejected','cancelled']){const p=all.find(p=>basename(p.path)===outcome+'.json');assert.ok(p,provider+' '+outcome);assert.equal(p.data.status,'complete',p.path);assert.ok(p.data.requests.every(r=>r.terminalOk===true));assert.ok(p.data.nativeReceipts?.length);}
  const permission=all.find(p=>basename(p.path)==='independent-permission.json');assert.ok(permission,provider+' independent permission');assert.equal(permission.data.permissionProbe.effectAbsent,true);assert.equal(permission.data.permissionProbe.qaOutcomeGrantedPermission,false);assert.equal(permission.data.permissionProbe.builtInToolAllowlistClaim,false);
  summary.push({provider,binary:all[0].data.binary,launches:all.reduce((n,p)=>n+p.data.processes.length,0),verifiedClosures:all.reduce((n,p)=>n+p.data.finalProcesses.length,0),evidence:all.map(p=>({path:p.path,sha256:p.sha256,status:p.data.status,role:basename(p.path,'.json'),blockedReason:p.data.blockedReason}))});
 }
 return summary;
}
async function qualify(){
 assert.equal(process.env.INSRC_LIVE_TESTS,'1');assert.equal(process.env.INSRC_QA_NATIVE_QUALIFY,'1');
 const before=sourceManifest(),bindings=approvals(),oldFiles=new Set(walk(resolve(root,epic+'/S004/evidence'))),namespaceRoot=resolve(root,'.insrc/tmp/qa-native'),oldNamespaces=new Set(walk(namespaceRoot).filter(p=>p.endsWith('/closure.json')));
 for(let n=1;n<=25;n++)assert.equal(json('.insrc/artifacts/BUILD-dd79c32976299859-s4.json').body.tasks.find(t=>t.id==='t'+n)?.passed,true,'registered T'+n);
 const selection=parseArgs(root,['--concurrency=1','--file-ms=1800000','--run-ms=5400000',...files]),run=createRun(root,{selectedFiles:selection.files,budgets:selection.budgets}),destination=join(here,'run-'+run.runId);mkdirSync(destination,{recursive:false});
 const env={INSRC_QA_EVIDENCE_DIR:join(destination,'s2'),INSRC_QA_S003_EVIDENCE_DIR:join(destination,'s3'),INSRC_QA_RECOVERY_EVIDENCE_DIR:join(destination,'recovery-ui'),...Object.fromEntries([17,18,19,20,21,22,23,24].map(n=>['INSRC_QA_T'+n+'_EVIDENCE_DIR',join(destination,'T'+n)]))};
 const saved=Object.fromEntries(Object.keys(env).map(k=>[k,process.env[k]]));Object.assign(process.env,env);let captured,failure;
 const stages=[...buildStages(run),['node_modules/typescript/bin/tsc','-p','vscode-plugin/tsconfig.json'],['node_modules/typescript/bin/tsc','-p','vscode-plugin/tsconfig.webview.json'],['vscode-plugin/esbuild.mjs'],[driver,'--bundle-probe']];
 writeFileSync(join(destination,'frozen.json'),JSON.stringify({runId:run.runId,workspace:run.workspace,files,sourceManifest:before,approvedArtifacts:bindings,isolatedEvidence:env,stages,startedAt:new Date().toISOString()},null,2)+'\n',{flag:'wx'});
 try{
  await withRun(run,async scope=>{
   const result=await runHarness(root,selection,{ownedRun:run,ownedScope:scope,syncAssets:true,buildOptions:{stages,requiredArtifacts:[...REQUIRED_ARTIFACTS,'vscode-plugin/out/extension.js','vscode-plugin/out/uninstall.js','vscode-plugin/out/scratch-editor/editor.js']},testArgs:file=>['--import','tsx','--test',...(file===tests+'chat-panel.test.ts'?['--test-force-exit']:[]),'--test-concurrency=1','--test-reporter=tap',file]});
   const report=json(join(run.workspace,'results.json')),totals=verifyReport(report);assert.equal(result.code,0);assert.deepEqual(sourceManifest(),before,'frozen source drift');assert.deepEqual(approvals(),bindings,'approved bindings drift');
   const prepared=json(join(run.workspace,'prepared.json')),bundle=json(join(run.workspace,'qa-bundle-probe.json'));assert.equal(inputFingerprint(root,files),prepared.inputFingerprint);assert.equal(fingerprint(root,['vscode-plugin/out']),bundle.extensionOutputFingerprint);
   const newFiles=walk(resolve(root,epic+'/S004/evidence')).filter(p=>!oldFiles.has(p)),native=nativeProofs(newFiles);
   const performancePaths=newFiles.filter(p=>p.endsWith('/healthy.json')&&p.includes('/T24/'));assert.equal(performancePaths.length,1);const perf=json(performancePaths[0]);assert.equal(perf.result,'pass');assert.equal(perf.diagnosticProfile,false,'CPU-profiled latency cannot qualify a release');assert.equal(perf.qaVersion,2);assert.equal(perf.history,100);assert.ok(perf.headAfter.bytes>1000000);for(const [key,limit]of [['inputPaint',100],['tabPaint',150],['durableMutationToAck',500],['fullHostToAck',500]])assert.ok(perf.p95Ms[key]<=limit,key);
   const namespaces=walk(namespaceRoot).filter(p=>p.endsWith('/closure.json')&&!oldNamespaces.has(p)).map(p=>({path:p,data:json(p)}));assert.ok(namespaces.length>8);for(const n of namespaces){assert.equal(n.data.waitpidECHILD,true,n.path);assert.equal(n.data.rootExitCode,0,n.path);}
   const companion=join(here,'companions-'+run.runId,'manifest.json');assert.ok(existsSync(companion));assert.equal(json(companion).closed,true);
   captured={result:'pass',totals,report,prepared,bundleProbe:bundle,native,performance:{path:performancePaths[0],sha256:sha(readFileSync(performancePaths[0])),p95Ms:perf.p95Ms,headBefore:perf.headBefore,headAfter:perf.headAfter},namespaceClosures:namespaces,mappedTaskCases:mapped,sourceManifest:before,approvedArtifacts:bindings,companionManifest:companion,
    evidenceFiles:Object.fromEntries(newFiles.filter(p=>!p.startsWith(destination)).map(p=>[relative(root,p),sha(readFileSync(p))])),testLogSha256:Object.fromEntries(report.results.map(r=>[r.log,sha(readFileSync(resolve(root,r.log)))]))};
  });
 }catch(error){failure={code:error.code??'qualification-failed',message:error.message,stack:error.stack};}
 finally{for(const[k,v]of Object.entries(saved)){if(v===undefined)delete process.env[k];else process.env[k]=v;}}
 const cleanup=json(join(run.workspace,'cleanup.json'));
 const record={schemaVersion:1,story:'dd79c32976299859/s4',task:'t26',runId:run.runId,workspace:relative(root,run.workspace),finishedAt:new Date().toISOString(),...captured,result:failure||!cleanup.confirmedClosed?'fail':'pass',...(failure?{failure}:{}),cleanup,
  sourceScope:'Exact frozen working-tree input fingerprint plus explicit source hashes; unrelated dirty files are not committed by this task.',testMode:'Canonical owned coordinator; serial actual native providers; only legacy chat-panel uses forced exit; all other cases finish naturally.',limitations:['No installed VS Code GUI, physical power-loss, universal-machine performance, builtin tool allowlist or remote exactly-once guarantee.','Production authoring stays disabled; fresh human S004 BUILD approval and a separate reviewed host activation/install change are required.','Native denial proves independent CLI policy, not consumption of host-sent Deny where the provider already ended the turn.','Negative/permission-only native records remain blocked with explicit roles; only complete outcome records qualify that positive behavior.']};
 writeFileSync(join(destination,'qualification.json'),JSON.stringify(record,null,2)+'\n',{flag:'wx'});
 process.stdout.write(JSON.stringify({result:record.result,runId:run.runId,files:files.length,totals:record.totals,evidence:relative(root,join(destination,'qualification.json')),failure})+'\n');
 if(record.result!=='pass')process.exitCode=1;
}
if(process.argv.includes('--bundle-probe'))await probe();else await qualify();
