import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtempSync,writeFileSync,readFileSync,rmSync,existsSync,readdirSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join,resolve,relative} from 'node:path';
import {fileURLToPath} from 'node:url';
import {execFileSync} from 'node:child_process';
import {build} from 'esbuild';
import {scratchEditorHtml} from '../scratch-editor-html.js';
import {runScratchBrowser} from './fixtures/scratch-browser-runner.js';
import {ScratchRecoveryStore} from '../scratch-editor-recovery.js';
import {scratchDigest} from '../scratch-editor-provider.js';

const root=fileURLToPath(new URL('../../../../',import.meta.url));
const previousFind='97fbce363a4dd0760596ef6567eabc0fb7af3d82';
const oldCodec=execFileSync('git',['rev-parse','9958e07ab^'],{cwd:root,encoding:'utf8'}).trim();

test('real production Find rollback restore and old codec refusal preserve note and recovery bytes',async()=>{
 const dir=mkdtempSync(join(tmpdir(),'insrc-package-rollback-'));
 const source='Retain dirty&#x20;\n\n# Dirty\n\nrelease 😀\n',note=join(dir,'note.md');writeFileSync(note,source);
 const uri=new URL('file://'+note).href,recoveryRoot=join(dir,'recovery');
 const recovery=new ScratchRecoveryStore(recoveryRoot,{windowSessionId:'rollback_window'});
 const draft={type:'draft' as const,paneSessionId:'rollback_pane',draftSeq:1,editId:'edit_1',baseVersion:1,baseDigest:scratchDigest(source),apply:false,markdown:source+'\nRetained unsaved.\n'};
 await recovery.retain(uri,draft);const before=await recovery.list(uri);
 const recoveryBytes=Object.fromEntries(readdirSync(recoveryRoot).map(name=>[name,readFileSync(join(recoveryRoot,name))]));
 try{
  const entry=join(root,'vscode-plugin/src/panels/scratch-editor-webview.ts');
  const priorSources:Record<string,string>={};
  for(const [name,revision,match] of [
   ['rollback',previousFind,(path:string)=>path==='vscode-plugin/src/panels/scratch-editor-webview.ts'||/vscode-plugin\/src\/panels\/scratch-find[^/]*\.ts$/.test(path)],
   ['legacy',oldCodec,(path:string)=>path==='vscode-plugin/src/panels/scratch-markdown-codec.ts'],
  ] as const){
   await build({entryPoints:[entry],outfile:join(dir,name+'.js'),bundle:true,platform:'browser',format:'iife',target:'chrome120',globalName:name==='rollback'?'RollbackScratchEditor':'LegacyScratchEditor',loader:{'.woff':'file','.woff2':'file','.ttf':'file','.svg':'dataurl'},logLevel:'silent',plugins:[{name:'pinned-historical-source',setup(builder){builder.onLoad({filter:/\.ts$/},args=>{const path=relative(root,resolve(args.path));if(!match(path))return;const contents=execFileSync('git',['show',`${revision}:${path}`],{cwd:root,encoding:'utf8'});priorSources[`${revision}:${path}`]=scratchDigest(contents);return{contents,loader:'ts',resolveDir:resolve(args.path,'..')};});}}]});
  }
  await build({entryPoints:[fileURLToPath(new URL('./fixtures/scratch-package-rollback-browser.ts',import.meta.url))],outfile:join(dir,'fixture.js'),bundle:true,platform:'browser',format:'iife',logLevel:'silent'});
  const nonce='rollback_nonce';let html=scratchEditorHtml({script:'vscode-webview://fixture/editor.js',style:'vscode-webview://fixture/editor.css',cspSource:'vscode-webview://fixture'},nonce);
  html=html.replace('</head>',`<script defer nonce="${nonce}" src="vscode-webview://fixture/rollback.js"></script><script defer nonce="${nonce}" src="vscode-webview://fixture/legacy.js"></script><script defer nonce="${nonce}" src="vscode-webview://fixture/fixture.js"></script></head>`);writeFileSync(join(dir,'index.html'),html);
  const chrome=process.env['INSRC_CHROME_BIN']??['/usr/bin/google-chrome','/usr/bin/chromium'].find(existsSync);assert.ok(chrome);
  const output=await runScratchBrowser(chrome,dir,'scratch-result',nonce),match=/<pre id="scratch-result">([\s\S]*?)<\/pre>/.exec(output);assert.ok(match,output);
  const result=JSON.parse(match[1]!.replaceAll('&quot;','"').replaceAll('&lt;','<').replaceAll('&gt;','>').replaceAll('&#39;',"'").replaceAll('&amp;','&'));
  assert.deepEqual(result.rows.map(({name,admitted,noWrite}:any)=>({name,admitted,noWrite})),[{name:'current',admitted:true,noWrite:true},{name:'rollbackFind',admitted:true,noWrite:true},{name:'oldCodec',admitted:false,noWrite:true},{name:'restored',admitted:true,noWrite:true}]);
  assert.deepEqual(result.violations,[]);assert.equal(result.source,source);
  assert.equal(readFileSync(note,'utf8'),source);
  assert.deepEqual(await new ScratchRecoveryStore(recoveryRoot).list(uri),before,'recovery remains readable across fresh ownership, never rewritten or replayed');
  assert.deepEqual(Object.fromEntries(readdirSync(recoveryRoot).map(name=>[name,readFileSync(join(recoveryRoot,name))])),recoveryBytes,'exact recovery filenames/bytes retained');
  const evidence=process.env['INSRC_SCRATCH_ROLLBACK_EVIDENCE'];if(evidence)writeFileSync(evidence,JSON.stringify({previousFind,oldCodec,priorSources,result,noteSha256:scratchDigest(source),recovery:before,scope:'Browser integration rollback and restore with unchanged current serializer/proof workers; separate actual old configured-codec refusal. No installer downgrade or performance qualification.'},null,2));
 }finally{rmSync(dir,{recursive:true,force:true});}
});
