/** T26 uses the existing owned writer; it does not install or activate a plugin. */
import assert from 'node:assert/strict';
import { readFileSync, writeFileSync, realpathSync, mkdirSync, existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { join } from 'node:path';
import { withSpecializedOwnership } from '../../../../../../scripts/test-harness/specialized.mjs';
import { inputFingerprint, npmEntrypoint } from '../../../../../../scripts/test-harness/build.mjs';
const root=fileURLToPath(new URL('../../../../../../',import.meta.url));
const selected=['vscode-plugin/src/chat/__tests__/qa-approved-companions.test.ts'];
const before=inputFingerprint(root,selected), stages=[]; let owner;
await withSpecializedOwnership(root,async execute=>{
 owner=JSON.parse(readFileSync(join(root,'.insrc/tmp/test-harness/active/run.json'),'utf8'));
 const npm=npmEntrypoint(process.env);
 const logs=new URL('builds-'+owner.runId+'/',import.meta.url);mkdirSync(logs,{recursive:false});
 for(const [name,args] of [['extension-host-webview',[npm,'run','build','--prefix','vscode-plugin']],['extension-bundle',[npm,'run','bundle','--prefix','vscode-plugin']]]){
  const log=join(fileURLToPath(logs),name+'.log');
  const result=await execute(args,log);stages.push({name,command:[realpathSync(process.execPath),...args],log,code:result.code,signal:result.signal});
  assert.equal(result.code,0,name+' must pass; inspect '+log);
 }
});
const cleanup=JSON.parse(readFileSync(join(owner.workspace,'cleanup.json'),'utf8'));
assert.equal(cleanup.confirmedClosed,true);assert.equal(inputFingerprint(root,selected),before,'source drift during extension qualification');
if(existsSync(new URL('builds.json',import.meta.url))){const prior=readFileSync(new URL('builds.json',import.meta.url));const id=JSON.parse(prior).runId;const history=new URL('build-record-'+id+'.json',import.meta.url);if(!existsSync(history))writeFileSync(history,prior);}
writeFileSync(new URL('builds.json',import.meta.url),JSON.stringify({runId:owner.runId,workspace:owner.workspace,inputFingerprint:before,runtime:process.version,stages,cleanup,installed:false,authoringEnabled:false},null,2)+'\n');
