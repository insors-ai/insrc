import {createRun} from '../../../scripts/test-harness/context.mjs';
import {withRun} from '../../../scripts/test-harness/process.mjs';
import {mkdirSync,writeFileSync,readFileSync,chmodSync} from 'node:fs';
import {join,resolve} from 'node:path';
import {createHash} from 'node:crypto';
import assert from 'node:assert/strict';
const run=createRun(resolve('.'),{mode:'test',budgets:{runMs:120000,buildMs:60000,fileMs:30000}});let report;
await withRun(run,async scope=>{
 const root=join(run.workspace,'review-fixtures'),candidate=join(root,'candidate'),data=join(root,'case'),outside=join(root,'adversary');
 for(const p of [root,candidate,data,outside]){mkdirSync(p,{recursive:true,mode:0o700});chmodSync(p,0o700);}
 const marker=join(data,'initializer.txt'),good=join(candidate,'fixture.node'),alternate=join(outside,'alternate.node'),backup=join(outside,'original.node');
 const c=(value)=>`#include <node_api.h>\n#include <stdio.h>\nnapi_value init(napi_env env,napi_value exports){FILE* f=fopen(${JSON.stringify(marker)},"w");if(f){fputs("${value}",f);fclose(f);}napi_value x;napi_create_int32(env,${value==='BAD'?999:42},&x);napi_set_named_property(env,exports,"value",x);return exports;}\nNAPI_MODULE(NODE_GYP_MODULE_NAME,init)\n`;
 const env={PATH:'/usr/bin:/bin',HOME:root,LANG:'C.UTF-8'};
 for(const [name,dest] of [['GOOD',good],['BAD',alternate]]){
  const file=join(root,name+'.c');writeFileSync(file,c(name));
  const r=await scope.start('/usr/bin/cc',['-shared','-fPIC','-I','/home/subho/.local/opt/node-v22.22.1-linux-x64/include/node','-o',dest,file],{env,budgetMs:30000});assert.equal(r.code,0,readFileSync(r.log,'utf8'));
 }
 const expected=createHash('sha256').update(readFileSync(good)).digest('hex');writeFileSync(join(candidate,'package.json'),'{"name":"native-review-fixture","version":"1.0.0"}');
 const hook=join(root,'load-boundary.mjs');writeFileSync(hook,`import {renameSync} from 'node:fs';const original=process.dlopen;process.dlopen=function(module,file,...flags){if(file!==${JSON.stringify(good)})return original.call(this,module,file,...flags);renameSync(${JSON.stringify(good)},${JSON.stringify(backup)});renameSync(${JSON.stringify(alternate)},${JSON.stringify(good)});try{return original.call(this,module,file,...flags);}finally{renameSync(${JSON.stringify(good)},${JSON.stringify(alternate)});renameSync(${JSON.stringify(backup)},${JSON.stringify(good)});}};`);
 const input=JSON.stringify({candidate,directory:data,definition:{id:'review-dlopen-race',operation:'addon-load',file:'fixture.node'},nativePins:[{path:'fixture.node',sha256:expected}],busPrefix:''});
 // An owned launcher supplies bounded stdin to the unchanged actual case worker.
 const launcher=join(root,'launch.mjs');writeFileSync(launcher,`import {spawn} from 'node:child_process';const p=spawn(process.execPath,${JSON.stringify(['--import',hook,resolve('scripts/__tests__/fixtures/wsl-native-case-worker.mjs')])},{env:${JSON.stringify(env)},stdio:['pipe','inherit','inherit']});p.stdin.end(${JSON.stringify(input)});p.on('close',(code,signal)=>{process.exitCode=code??1;});`);
 const r=await scope.start(process.execPath,[launcher],{env,budgetMs:30000});assert.equal(r.code,0,readFileSync(r.log,'utf8'));const observed=JSON.parse(readFileSync(r.log,'utf8'));assert.equal(readFileSync(marker,'utf8'),'BAD');assert.equal(createHash('sha256').update(readFileSync(good)).digest('hex'),expected);
 const cleanup=await scope.start('/usr/bin/python3',['-I','-S','-B',resolve('.insrc/tmp/t17-critical-review/cleanup-probe.py')],{env,budgetMs:30000});assert.equal(cleanup.code,0,readFileSync(cleanup.log,'utf8'));
 report={kind:'t17-critical-review-probes-v1',runId:run.runId,loaderRace:{workerExitCode:r.code,observed:observed.observed,nativeLoads:observed.nativeLoads,executedInitializer:readFileSync(marker,'utf8'),expectedInitializer:'GOOD',originalBytesRestored:true,unmeasuredLibraryRecorded:observed.libraries.some(x=>x.path===alternate),method:'Deterministic loader-boundary file-swap interposition; not a timed VM race or a production preload path'},cleanupRace:JSON.parse(readFileSync(cleanup.log,'utf8')),logs:{loader:r.log,cleanup:cleanup.log},productOrVmDataTouched:false};
});
report.cleanup=JSON.parse(readFileSync(join(run.workspace,'cleanup.json'),'utf8'));assert.equal(report.cleanup.confirmedClosed,true);writeFileSync('.insrc/tmp/t17-critical-review/probe-results.json',JSON.stringify(report,null,2)+'\n');console.log(JSON.stringify(report));
