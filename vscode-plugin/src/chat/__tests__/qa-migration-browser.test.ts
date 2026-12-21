import {test} from 'node:test';
import assert from 'node:assert/strict';
import {spawnSync} from 'node:child_process';
import {fileURLToPath} from 'node:url';
import {join} from 'node:path';
import {mkdirSync,readFileSync,writeFileSync} from 'node:fs';
import {DatabaseSync} from 'node:sqlite';
import {qaOfflineFixture} from './qa-offline-fixture.js';
import {qaBrowserFixture,click,until} from './qa-widget-browser-fixture.js';
import {publishQaGeneration} from '../qa-generation-publication.js';
import {selectQaHostGeneration,readQaVerifiedGeneration} from '../qa-generation-selection.js';
import {createQaStorageRegistration} from '../qa-storage-inventory.js';
import {createChatQueueStore} from '../chat-queue-store.js';
import type {SqliteDatabase} from '../chat-queue-store.js';
import {createSessionQueueWorker} from '../chat-queue-worker.js';
import {createQaGenerationImportAdmission} from '../qa-import-guards.js';
import {createFileChatSessionStore,sessionPaths} from '../session-file-store.js';
import {createMergedChatSessionStore} from '../session-store.js';
import {observeProcess} from '../session-lock.js';
const title='migration UX retains composer IME focus drafts and uncertain-delivery recovery';
if(process.env['INSRC_QA_MIGRATION_BROWSER_NAMESPACE']!=='1')test(title,()=>{const env={...process.env,INSRC_QA_MIGRATION_BROWSER_NAMESPACE:'1'};delete env['NODE_TEST_CONTEXT'];const child=spawnSync('unshare',['-U','--map-current-user','-pf','--mount-proc','--kill-child=SIGKILL',process.execPath,'--import','tsx','--test',fileURLToPath(import.meta.url)],{env,encoding:'utf8',timeout:120000,maxBuffer:4*1024*1024});assert.equal(child.status,0,child.stdout+child.stderr);assert.match(child.stdout,/# fail 0/);});
else test(title,async()=>{
 const native=await qaOfflineFixture();let browser:Awaited<ReturnType<typeof qaBrowserFixture>>|undefined,q:ReturnType<typeof createChatQueueStore>|undefined,closed=false;
 const shutdown=()=>{if(closed)return;closed=true;q?.close();native.close();};
 try{
  await publishQaGeneration(native.stage,native.snapshot,native.aliases);const selected=await selectQaHostGeneration(native.scope);assert.equal(selected.kind,'generation');if(selected.kind!=='generation')throw Error('generation unavailable');const {paths}=readQaVerifiedGeneration(selected.generation);
  q=createChatQueueStore({path:paths.queuePath,mode:'session-leases',qa:{},generation:selected.generation,storageRegistration:createQaStorageRegistration({...native.input,generation:selected.generation}),pluginVersion:'migration-browser',now:()=>Date.now(),openDatabase:p=>new DatabaseSync(p) as unknown as SqliteDatabase});
  const state=observeProcess(process.pid);assert.equal(state.kind,'present');if(state.kind!=='present')throw Error('actual native owner unavailable');const claim={windowKey:'browser-window',pid:process.pid,pidStartedAt:state.startedAt};
  const sessions=createMergedChatSessionStore(createFileChatSessionStore({root:paths.workspaceSessions,lockRoot:paths.fileLocks,repoKey:native.identity.repoKey}),createFileChatSessionStore({root:paths.profileSessions,lockRoot:paths.fileLocks,repoKey:native.identity.repoKey}));
  const browserRoot=join(native.root,'owned-browser');mkdirSync(browserRoot);let copy='';let exported:Uint8Array|undefined;
  const f=browser=await qaBrowserFixture({native:{},enabled:false,persistState:true,host:{importAdmission:createQaGenerationImportAdmission(selected.generation),recoveryFile:async item=>{exported=item.bytes;return true;}},external:{dir:browserRoot,repoKey:native.identity.repoKey,cwd:native.input.workspaceRoot,sessionStore:sessions,chat:sessions.get('s')!,paths:sessionPaths(paths.workspaceSessions,'s'),queue:runner=>createSessionQueueWorker({store:q!,claim,runner,now:()=>Date.now()}),recoveryText:{async copy(value){copy=value;},async export(){return false;}},close:shutdown}});
  // Standalone Chrome does not receive VS Code's injected theme variables.
  // These are explicit browser theme fixtures, not installed-editor qualification.
  const theme=async(light:boolean)=>{const vars={'--vscode-editor-font-family':'monospace','--vscode-font-family':'Arial, sans-serif','--vscode-font-size':'13px','--vscode-editor-font-size':'13px','--vscode-editor-background':light?'#ffffff':'#1e1e1e','--vscode-editorWidget-background':light?'#f3f3f3':'#252526','--vscode-foreground':light?'#333333':'#d4d4d4','--vscode-editor-foreground':light?'#333333':'#d4d4d4','--vscode-icon-foreground':light?'#424242':'#c5c5c5','--vscode-panel-border':light?'#c8c8c8':'#414141','--vscode-focusBorder':'#007fd4','--vscode-input-background':light?'#ffffff':'#3c3c3c','--vscode-input-foreground':light?'#333333':'#d4d4d4','--vscode-input-border':light?'#a0a0a0':'#555555'};await f.evaluate('Object.entries('+JSON.stringify(vars)+').forEach(([k,v])=>document.documentElement.style.setProperty(k,v))');};
  await f.rpc('Emulation.setDeviceMetricsOverride',{width:1000,height:760,deviceScaleFactor:1,mobile:false});await theme(false);
  await until(async()=>await f.evaluate('!!document.querySelector(".insrc-migration input[type=checkbox]")'),'actual migration controls');assert.equal(f.runs,0);
  assert.equal(await f.evaluate('document.querySelector(".insrc-migration input[type=checkbox]").checked'),false);
  const inventory=f.posted.filter(m=>m.payload.type==='migration-state'&&m.payload.projection).at(-1)!.payload.projection;
  const saved=inventory.retainedItems.find((item:{label:string})=>item.label==='queue / snapshot.sqlite');assert.ok(saved,'current source queue has a navigable read-only recovery entry');
  await click(f,'.insrc-migration details summary');await click(f,'.insrc-migration button[title="Export retained source item '+saved.key+'"]');await until(()=>!!exported,'actual native export callback');assert.equal(Buffer.from(exported!).subarray(0,16).toString('utf8'),'SQLite format 3\0');assert.equal(f.runs,0,'export does not release or resend work');assert.equal(await f.evaluate('(()=>{var r=document.getElementById("insrc-input").getBoundingClientRect();return r.top>=0&&r.bottom<=innerHeight;})()'),true,'retained-item expansion leaves the composer inside the viewport');
  const evidence=process.env['INSRC_QA_MIGRATION_EVIDENCE_DIR'];if(evidence){mkdirSync(evidence,{recursive:true,mode:0o700});for(const light of [false,true]){await theme(light);await f.evaluate('document.querySelector(".insrc-migration").scrollTop=0');const screenshot=await f.rpc('Page.captureScreenshot',{format:'png',captureBeyondViewport:false});writeFileSync(join(evidence,light?'migration-controls-light.png':'migration-controls-dark.png'),Buffer.from(screenshot.data,'base64'),{mode:0o600});}await theme(false);}
  await click(f,'#insrc-input');await f.rpc('Input.insertText',{text:'Unsent correction '});await f.evaluate('window.migrationIme=[];document.activeElement.addEventListener("compositionstart",()=>migrationIme.push("start"));document.activeElement.addEventListener("compositionend",()=>migrationIme.push("end"));window.originalComposer=document.activeElement;');
  await f.rpc('Input.imeSetComposition',{text:'に',selectionStart:1,selectionEnd:1});const before=await f.evaluate('({text:originalComposer.value,start:originalComposer.selectionStart,end:originalComposer.selectionEnd})');
  for(let i=0;i<3;i++){await f.send({type:'migration-query'});await f.settle();}
  assert.deepEqual(await f.evaluate('({text:originalComposer.value,start:originalComposer.selectionStart,end:originalComposer.selectionEnd})'),before);assert.equal(await f.evaluate('document.activeElement===originalComposer&&document.getElementById("insrc-input")===originalComposer'),true);assert.deepEqual(await f.evaluate('migrationIme'),['start']);
  await f.rpc('Input.insertText',{text:'日本語'});assert.deepEqual(await f.evaluate('migrationIme'),['start','end']);const draft=await f.evaluate('originalComposer.value');
  await click(f,'.insrc-migration button[title="Review resend of uncertain message 7"]');await until(async()=>await f.evaluate('!document.querySelector(".insrc-migration .mg-confirm").hidden'),'separate uncertainty warning');assert.equal(f.runs,0);
  await click(f,'.insrc-migration button[title="Cancel resend confirmation"]');assert.equal(f.runs,0);assert.equal(await f.evaluate('originalComposer.value'),draft);
  await click(f,'.insrc-migration button[title="Copy recovery message 7"]');await until(()=>copy.length>0,'native copy callback');assert.equal(copy,'draft queued text');assert.equal(f.runs,0);
  const checkbox='.insrc-migration input[aria-label="Resume queued message 2"]';await click(f,checkbox);await f.send({type:'migration-query'});await f.settle();assert.equal(await f.evaluate('document.activeElement===document.querySelector('+JSON.stringify(checkbox)+')'),true,'same checkbox survives status refresh');
  await click(f,'.insrc-migration button[title="Resume selected queued messages in a new chat"]');await until(()=>f.runs===1,'explicit selected work runs once in independent chat');assert.equal(f.runRequests.length,1);assert.equal(f.runRequests[0]?.resume,undefined);assert.equal(f.runRequests[0]?.permissionMode,'manual');assert.equal(f.decisions,0);
  assert.equal(await f.evaluate('originalComposer.value'),draft,'new chat does not consume unsent composer text');assert.deepEqual(readFileSync(native.head),native.headBytes);
  await f.send({type:'open-chat',chatId:'s'});await until(async()=>await f.evaluate('!!document.querySelector('+JSON.stringify('.insrc-migration button[title="Review resend of uncertain message 7"]')+')'),'original uncertain work remains visible');
  await click(f,'.insrc-migration button[title="Review resend of uncertain message 7"]');await until(async()=>await f.evaluate('!document.querySelector(".insrc-migration .mg-confirm").hidden'),'explicit resend warning');assert.equal(f.runs,1);await click(f,'.insrc-migration button[title="Confirm a new send despite uncertain prior delivery"]');await until(()=>f.runs===2,'confirmed independent resend');assert.equal(f.runRequests.length,2);assert.equal(f.runRequests[1]?.resume,undefined);assert.equal(f.runRequests[1]?.permissionMode,'manual');assert.equal(f.decisions,0);
  assert.equal(await f.evaluate('Array.from(document.querySelectorAll(".insrc-migration button")).every(b=>b.getAttribute("aria-label")&&b.title&&b.textContent.trim()==="")'),true);assert.deepEqual(f.errors,[]);
 }finally{if(browser)await browser.close();else shutdown();}
});
