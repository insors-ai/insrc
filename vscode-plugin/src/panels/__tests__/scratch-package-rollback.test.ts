import test from 'node:test';
import {datedRollbackSources} from './fixtures/scratch-dated-rollback-source.js';
import assert from 'node:assert/strict';
import {mkdtempSync,writeFileSync,readFileSync,rmSync,existsSync,readdirSync,cpSync,symlinkSync,mkdirSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join,resolve,relative} from 'node:path';
import {fileURLToPath} from 'node:url';
import {build} from 'esbuild';
import {runInProcessGroup} from '../../../../src/shared/process-group.js';
import {scratchEditorHtml} from '../scratch-editor-html.js';
import {runScratchBrowser} from './fixtures/scratch-browser-runner.js';
import {ScratchRecoveryStore} from '../scratch-editor-recovery.js';
import {scratchDigest} from '../scratch-editor-provider.js';

const root=fileURLToPath(new URL('../../../../',import.meta.url));
const baselineRoot=fileURLToPath(new URL('./fixtures/scratch-rollback-sources/',import.meta.url));
const baseline=JSON.parse(readFileSync(join(baselineRoot,'manifest.json'),'utf8')) as {sources:{revision:string;path:string;fixture:string;sha256:string}[]};
const previousFind=baseline.sources.find(s=>s.path.endsWith('scratch-editor-webview.ts'))!.revision;
const oldCodec=baseline.sources.find(s=>s.path.endsWith('scratch-markdown-codec.ts'))!.revision;

test('real production Find rollback restore and old codec refusal preserve note and recovery bytes',async()=>{
 const dir=mkdtempSync(join(tmpdir(),'insrc-package-rollback-'));
 const source='Retain dirty&#x20;\n\n# Dirty\n\nrelease 😀\n',note=join(dir,'note.md');writeFileSync(note,source);
 const uri=new URL('file://'+note).href,recoveryRoot=join(dir,'recovery');
 const recovery=new ScratchRecoveryStore(recoveryRoot,{windowSessionId:'rollback_window'});
 const draft={type:'draft' as const,paneSessionId:'rollback_pane',draftSeq:1,editId:'edit_1',baseVersion:1,baseDigest:scratchDigest(source),apply:false,markdown:source+'\nRetained unsaved.\n'};
 await recovery.retain(uri,draft);const before=await recovery.list(uri);
 const datedRetained=[];
 for(const scenario of datedRollbackSources){const file=join(dir,scenario.name+'.md');writeFileSync(file,scenario.source);const datedUri=new URL('file://'+file).href;await recovery.retain(datedUri,{...draft,baseDigest:scratchDigest(scenario.source),markdown:scenario.source+'\nComplete unsaved draft.\n'});datedRetained.push({file,uri:datedUri,source:scenario.source,records:await recovery.list(datedUri)});}
 const recoveryBytes=Object.fromEntries(readdirSync(recoveryRoot).map(name=>[name,readFileSync(join(recoveryRoot,name))]));
 try{
  const entry=join(root,'vscode-plugin/src/panels/scratch-editor-webview.ts');
  const priorSources:Record<string,string>={};
  for(const [name,revision,match] of [
   ['rollback',previousFind,(path:string)=>path==='vscode-plugin/src/panels/scratch-editor-webview.ts'||/vscode-plugin\/src\/panels\/scratch-find[^/]*\.ts$/.test(path)],
   ['legacy',oldCodec,(path:string)=>path==='vscode-plugin/src/panels/scratch-markdown-codec.ts'||path==='vscode-plugin/src/panels/scratch-markdown.ts'||path==='vscode-plugin/src/panels/scratch-editor-webview.ts'||/vscode-plugin\/src\/panels\/scratch-find[^/]*\.ts$/.test(path)],
  ] as const){
   await build({entryPoints:[entry],outfile:join(dir,name+'.js'),bundle:true,platform:'browser',format:'iife',target:'chrome120',globalName:name==='rollback'?'RollbackScratchEditor':'LegacyScratchEditor',loader:{'.woff':'file','.woff2':'file','.ttf':'file','.svg':'dataurl'},logLevel:'silent',plugins:[{name:'pinned-historical-source',setup(builder){builder.onLoad({filter:/\.ts$/},args=>{const path=relative(root,resolve(args.path));if(!match(path))return;const selectedRevision=name==='legacy'&&(path==='vscode-plugin/src/panels/scratch-editor-webview.ts'||/vscode-plugin\/src\/panels\/scratch-find[^/]*\.ts$/.test(path))?previousFind:revision;const record=baseline.sources.find(s=>s.revision===selectedRevision&&s.path===path);assert.ok(record,`Missing historical source ${revision}:${path}`);const contents=readFileSync(join(baselineRoot,record.fixture),'utf8');assert.equal(scratchDigest(contents),record.sha256,record.fixture);priorSources[`${selectedRevision}:${path}`]=record.sha256;return{contents,loader:'ts',resolveDir:resolve(args.path,'..')};});}}]});
  }
  const retainedAssets=process.env['INSRC_SCRATCH_ROLLBACK_ASSETS'];if(retainedAssets){mkdirSync(retainedAssets,{recursive:true});for(const name of ['legacy.js','rollback.js'])cpSync(join(dir,name),join(retainedAssets,name));}
  await build({entryPoints:[fileURLToPath(new URL('./fixtures/scratch-package-rollback-browser.ts',import.meta.url))],outfile:join(dir,'fixture.js'),bundle:true,platform:'browser',format:'iife',logLevel:'silent'});
  const nonce='rollback_nonce';let html=scratchEditorHtml({script:'vscode-webview://fixture/editor.js',style:'vscode-webview://fixture/editor.css',cspSource:'vscode-webview://fixture'},nonce);
  html=html.replace('</head>',`<script defer nonce="${nonce}" src="vscode-webview://fixture/rollback.js"></script><script defer nonce="${nonce}" src="vscode-webview://fixture/legacy.js"></script><script defer nonce="${nonce}" src="vscode-webview://fixture/fixture.js"></script></head>`);writeFileSync(join(dir,'index.html'),html);
  const chrome=process.env['INSRC_CHROME_BIN']??['/usr/bin/google-chrome','/usr/bin/chromium'].find(existsSync);assert.ok(chrome);
  const output=await runScratchBrowser(chrome,dir,'scratch-result',nonce),match=/<pre id="scratch-result">([\s\S]*?)<\/pre>/.exec(output);assert.ok(match,output);
  const result=JSON.parse(match[1]!.replaceAll('&quot;','"').replaceAll('&lt;','<').replaceAll('&gt;','>').replaceAll('&#39;',"'").replaceAll('&amp;','&'));
  assert.deepEqual(result.rows.map(({name,admitted,noWrite}:any)=>({name,admitted,noWrite})),[{name:'current',admitted:true,noWrite:true},{name:'rollbackFind',admitted:true,noWrite:true},{name:'oldCodec',admitted:false,noWrite:true},{name:'restored',admitted:true,noWrite:true}]);
  assert.deepEqual(result.violations,[]);assert.equal(result.source,source);
  for(const scenario of datedRollbackSources){const actual=result.dated.find((r:any)=>r.name===scenario.name);assert.ok(actual);assert.equal(actual.source,scenario.source);assert.deepEqual(actual.rows.map(({name,admitted,noWrite}:any)=>({name,admitted,noWrite})),[{name:'current',admitted:true,noWrite:true},{name:'rollbackFind',admitted:true,noWrite:true},{name:'oldCodec',admitted:scenario.oldCodec,noWrite:true},{name:'restored',admitted:true,noWrite:true}]);}
  assert.equal(readFileSync(note,'utf8'),source);
  assert.deepEqual(await new ScratchRecoveryStore(recoveryRoot).list(uri),before,'recovery remains readable across fresh ownership, never rewritten or replayed');
  for(const dated of datedRetained){assert.equal(readFileSync(dated.file,'utf8'),dated.source);assert.deepEqual(await new ScratchRecoveryStore(recoveryRoot).list(dated.uri),dated.records);}
  assert.deepEqual(Object.fromEntries(readdirSync(recoveryRoot).map(name=>[name,readFileSync(join(recoveryRoot,name))])),recoveryBytes,'exact recovery filenames/bytes retained');
  const evidence=process.env['INSRC_SCRATCH_ROLLBACK_EVIDENCE'];if(evidence)writeFileSync(evidence,JSON.stringify({previousFind,oldCodec,priorSources,legacyAssetSha256:scratchDigest(readFileSync(join(dir,'legacy.js'),'utf8')),result,datedSources:datedRollbackSources.map(s=>({name:s.name,sha256:scratchDigest(s.source),oldCodec:s.oldCodec})),datedRecovery:'Complete source and unsaved draft records retain exact filenames and bytes',noteSha256:scratchDigest(source),recovery:before,scope:'Browser integration rollback and restore with unchanged current serializer/proof workers; separate actual old configured-codec refusal. No installer downgrade or performance qualification.'},null,2));
 }finally{rmSync(dir,{recursive:true,force:true});}
});


test('rollback qualification runs from a Git-free source snapshot',async()=>{
 const snapshot=mkdtempSync(join(tmpdir(),'insrc-rollback-gitless-'));
 try{
  mkdirSync(join(snapshot,'vscode-plugin'));
  cpSync(join(root,'vscode-plugin/src'),join(snapshot,'vscode-plugin/src'),{recursive:true});
  cpSync(join(root,'src'),join(snapshot,'src'),{recursive:true});
  cpSync(join(root,'vscode-plugin/esbuild.mjs'),join(snapshot,'vscode-plugin/esbuild.mjs'));
  for(const file of ['package.json','tsconfig.json'])cpSync(join(root,file),join(snapshot,file));
  cpSync(join(root,'vscode-plugin/package.json'),join(snapshot,'vscode-plugin/package.json'));
  symlinkSync(join(root,'node_modules'),join(snapshot,'node_modules'),'dir');
  for(const name of ['node_modules','scripts','vendor'])cpSync(join(root,'vscode-plugin',name),join(snapshot,'vscode-plugin',name),{recursive:true});
  cpSync(join(root,'vscode-plugin/package-lock.json'),join(snapshot,'vscode-plugin/package-lock.json'));
  assert.equal(existsSync(join(snapshot,'.git')),false);
  const {childEnvironment,runtimeContext}=await import(new URL('../../../../scripts/test-harness/context.mjs',import.meta.url).href);
  const result=await runInProcessGroup(process.execPath,['--import','tsx','--test','--test-name-pattern=^real production Find rollback','vscode-plugin/src/panels/__tests__/scratch-package-rollback.test.ts'],{cwd:snapshot,env:childEnvironment(runtimeContext()),timeoutMs:120000});
  assert.equal(result.exitCode,0,result.stderr+'\n'+result.stdout);assert.equal(result.timedOut,false);
  assert.match(result.stdout,/ok 1 - real production Find rollback/);
 }finally{rmSync(snapshot,{recursive:true,force:true});}
});
