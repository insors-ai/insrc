/** Owned local Chrome fixture for the real nonce chat shell and memory or native file sc2 port.
 * Browser absence is a failure: these are required qualification cases, never live-provider tests. */
import assert from 'node:assert/strict';
import { spawn, spawnSync } from 'node:child_process';
import { once } from 'node:events';
import { mkdtemp, readFile, writeFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { createHash } from 'node:crypto';
import { QaHostStore, QaRequestV1 } from '../../../../src/shared/chat-qa.js';
import type { QaRecord, QaRequestV1 as Request, QaHostStore as HostStore, QaStore, QaAnswer, QaOutcome } from '../../../../src/shared/chat-qa.js';
import { createChatPanelHost, type ChatPanelChannel, type ChatPanelHostDeps } from '../chat-panel.js';
import { createFileChatSessionStore, nodeSessionFilesFs, sessionPaths } from '../session-file-store.js';
import type { SessionFilesFs } from '../session-file-store.js';
import { projectChatSessionsRoot, resolveProjectSessionsRoot, isLocalRootContractHeld, areSessionFilesIgnored } from '../project-local-store.js';
import { qaNativeTemp } from './qa-native-temp.js';
import type { ChatSession, ChatSessionStore } from '../session-store.js';
import { createInMemoryChatSessionStore } from '../session-store.js';
import type { ProviderRegistry, TurnRequest } from '../cli-adapter.js';
const pause=(ms:number)=>new Promise(r=>setTimeout(r,ms));
export async function until(check:()=>boolean|Promise<boolean>,label:string,ms=15000){const end=Date.now()+ms;while(Date.now()<end){if(await check())return;await pause(20);}throw new Error('Timed out: '+label);}
export const basicRequest:Request={version:1,id:'Questions',title:'Structured questions',questions:[
 {id:'go',title:'Proceed?',prompt:'Choose explicitly',required:true,type:'boolean',feedback:'comment'},
 {id:'options',title:'Choose options',prompt:'Select any two',required:true,type:'multiple',feedback:'none',options:[{id:'a',label:'Alpha'},{id:'b',label:'Beta'}],minSelections:1,maxSelections:2},
 {id:'notes',title:'Notes',prompt:'Optional notes',required:false,type:'text'},
]};
export interface QaBrowserExternal {
 retainEvidence?: boolean;
 dir: string; repoKey: string; cwd: string; sessionStore: ChatSessionStore; chat: ChatSession; record?: QaRecord; port?: HostStore;
 paths: ReturnType<typeof sessionPaths>; queue: NonNullable<ChatPanelHostDeps['queue']>;
 recoveryText?: ChatPanelHostDeps['recoveryText']; close(): void | Promise<void>;
}
export async function qaBrowserFixture(opts:{host?:Pick<ChatPanelHostDeps,'importAdmission'|'migrationMaintenance'|'recoveryFile'>;external?:QaBrowserExternal; persistState?:boolean;request?:Request; enabled?:boolean; legacy?:'selection'|'permission'; store?: (port:QaStore)=>QaStore; native?: {fs?:SessionFilesFs; writeGuard?:()=>boolean; rows?:number; productionGuard?:boolean; history?:number; historicalOutcome?:QaOutcome; draftAnswers?:readonly QaAnswer[]}}={}){
 const dir=opts.external?.dir??(opts.native?qaNativeTemp('browser-'):await mkdtemp(join(tmpdir(),'insrc-qa-chrome-')));
 const request=opts.external?.record?.request??opts.request??basicRequest,repoKey=opts.external?.repoKey??(opts.native?.productionGuard?dir:'/repo'),dataRoot=opts.native?.productionGuard?projectChatSessionsRoot(dir):join(dir,'sessions');
 let rootCheck={at:Date.now(),safe:true},gitGuardChecks=0;
 if(opts.native?.productionGuard){assert.equal(spawnSync('git',['init','--quiet',dir],{encoding:'utf8'}).status,0);assert.equal(resolveProjectSessionsRoot(dir,join(dir,'fallback')),dataRoot);}
 const writeGuard=(id:string)=>{
  if(opts.native?.writeGuard&&!opts.native.writeGuard())return false;
  if(!opts.native?.productionGuard)return true;
  gitGuardChecks++;if(Date.now()-rootCheck.at>=30000)rootCheck={at:Date.now(),safe:resolveProjectSessionsRoot(dir,join(dir,'fallback'))===dataRoot};
  return rootCheck.safe&&isLocalRootContractHeld(dir)&&areSessionFilesIgnored(dir,id);
 };
 const sessionStore=opts.external?.sessionStore??(opts.native?createFileChatSessionStore({root:dataRoot,lockRoot:join(dir,'locks'),repoKey,fs:opts.native.fs??nodeSessionFilesFs,writeGuard}):createInMemoryChatSessionStore());
 let chat=opts.external?.chat??sessionStore.create('codex');if(!opts.external){chat.title='QA fixture';chat.transcript.push({role:'assistant',turnId:'origin',text:'Please answer these questions.',at:'2026-12-07T00:00:00Z'});sessionStore.save(chat);}
 let generation=0,html='',listener:((m:unknown)=>void)|undefined,disposeListener:(()=>void)|undefined,connected=false;
 const identity=opts.external?.record?.identity??{repoKey,sessionId:chat.id,originTurnId:'origin',requestId:request.id,requestHash:createHash('sha256').update(QaRequestV1.canonical(request)).digest('hex')};
 const context={identity,currentViewGeneration:()=>generation,owns:()=>true,verifiesProducer:()=>true};
 if(opts.native)for(let i=0;i<(opts.native.history??0);i++){
  const historicRequest=i===0&&opts.native.historicalOutcome?request:{version:1 as const,id:'History',title:'Earlier decision',questions:[{id:'h',title:'Earlier',prompt:'?',required:false,type:'boolean' as const,feedback:'none' as const}]};
  const historicIdentity={repoKey,sessionId:chat.id,originTurnId:'history-'+i,requestId:historicRequest.id,requestHash:createHash('sha256').update(QaRequestV1.canonical(historicRequest)).digest('hex')};
  const historical=await sessionStore.qa!.bind!({...context,identity:historicIdentity}),proof={originTurnId:historicIdentity.originTurnId,nativeSessionId:'historic-fixture-'+i,terminalObserved:true,processExitVerified:true};
  assert.ok((await historical.commitHost({kind:'admit',identity:historicIdentity,request:historicRequest,proof})).ok);assert.ok((await historical.commitHost({kind:'activate',identity:historicIdentity,expectedRevision:0,proof})).ok);
  assert.ok((await historical.mutate({kind:'resolve',target:{identity:historicIdentity,viewGeneration:0,expectedRevision:1},resolutionId:'history-resolution-'+i,outcome:i===0&&opts.native.historicalOutcome?opts.native.historicalOutcome:{kind:'cancelled'}})).ok);
 }
 const port=opts.external?.port??(opts.native?await sessionStore.qa!.bind!(context):QaHostStore.memory(context));
 const proof={originTurnId:'origin',nativeSessionId:'native',terminalObserved:true,processExitVerified:true};
 if(!opts.external)assert.equal((await port.commitHost({kind:'admit',identity,request,proof})).ok,true);
 const activated=opts.external?{ok:true as const,record:opts.external.record}:await port.commitHost({kind:'activate',identity,expectedRevision:0,proof});assert.ok(activated.ok);
 let seededRevision=activated.record?.revision??0;
 if(opts.native?.draftAnswers)for(const answer of opts.native.draftAnswers){const result=await port.mutate({kind:'patch-draft',target:{identity,viewGeneration:0,expectedRevision:seededRevision},questionId:answer.questionId,answer,activeQuestionId:request.questions[0]!.id});assert.ok(result.ok);seededRevision=result.savedRevision;}
 if(opts.native&&!opts.external){chat=sessionStore.get(chat.id)!;for(let i=0;i<(opts.native.rows??0);i++)chat.transcript.push({role:'user',text:'Message '+i,at:'2026-12-07T00:00:00Z'});sessionStore.save(chat);}
 const suppliedStore=opts.store?.(port)??port;
 const mutationTimings:Array<{kind:string;expectedRevision:number;editId?:string;startEpoch:number;elapsedMs?:number;failed?:boolean}>=[];
 const wrap=(suppliedStore:QaStore):QaStore=>({read:i=>suppliedStore.read(i),async mutate(c){const start=performance.now(),action=[...actions].reverse().find(a=>a.type==='qa-draft'&&a.expectedRevision===c.target.expectedRevision);const sample={kind:c.kind,expectedRevision:c.target.expectedRevision,editId:action?.editId,startEpoch:performance.timeOrigin+start,elapsedMs:0,failed:false};mutationTimings.push(sample);try{return await suppliedStore.mutate(c);}catch(e){sample.failed=true;throw e;}finally{sample.elapsedMs=performance.now()-start;}}});
 const boundStore=wrap(suppliedStore);
 const hostStore=opts.native?{...sessionStore,qa:{...sessionStore.qa!,async bind(view:import('../../../../src/shared/chat-qa.js').QaMemoryContext){const native=await sessionStore.qa!.bind!(view);return {...wrap(opts.store?.(native)??native),commitHost:(c:import('../../../../src/shared/chat-qa.js').QaHostMutation)=>native.commitHost(c)};}}}:sessionStore;
 const actionTimings:Array<{editId?:string;type:string;receivedEpoch:number}>=[];
 const actions:any[]=[],posted:any[]=[],errors:string[]=[],decisionCalls:any[]=[],runPrompts:string[]=[],runRequests:TurnRequest[]=[];let runs=0,decisions=0,chain=Promise.resolve(),releaseLegacy=()=>{};const legacyWait=new Promise<void>(resolve=>{releaseLegacy=resolve;});
 let rpc:((method:string,params?:Record<string,unknown>)=>Promise<any>)|undefined;
 const channel:ChatPanelChannel={setHtml(h){html=h;},postMessage(m:any){posted.push(m);if(opts.native&&m.payload.type==='session-restored')generation=m.payload.viewGeneration??0;if(connected)chain=chain.then(async()=>{if(closed||!connected)return;await rpc!('Runtime.evaluate',{allowUnsafeEvalBlockedByCSP:false,expression:'window.dispatchEvent(new MessageEvent("message",{data:'+JSON.stringify(m)+'}))'});}).catch(e=>{errors.push(String(e));});},onMessage(fn){listener=fn;},onDidDispose(fn){disposeListener=fn;},reveal(){},dispose(){disposeListener?.();}};
 const providers:ProviderRegistry={available:['codex'],get:()=>({async *run(req:TurnRequest){runs++;runPrompts.push(req.prompt);runRequests.push(req);yield {kind:'status' as const,turnId:'legacy',phase:'thinking'};if(runs===1&&opts.legacy==='selection')yield {kind:'selection-request' as const,turnId:'legacy',requestId:'selection',prompt:'Legacy selection',options:[{id:'a',label:'Alpha'}]};if(runs===1&&opts.legacy==='permission'){yield {kind:'approval-request' as const,turnId:'legacy',requestId:'permission',title:'Legacy permission',detail:'A test action'};await legacyWait;}yield {kind:'done' as const,turnId:'legacy',ok:true};},async *resume(){runs++;},async cancel(){releaseLegacy();},decide(...args){decisions++;decisionCalls.push(args);releaseLegacy();return {delivered:true};},capabilities:{resume:true}})};
 const host=createChatPanelHost({...opts.host,createPanel:()=>channel,providers,store:hostStore,cwd:()=>opts.external?.cwd??repoKey,genNonce:()=> 'qa-fixture-nonce',deriveTitle:async()=>undefined,
  ...(opts.external?{queue:opts.external.queue,recoveryText:opts.external.recoveryText}:{}),
  ...(opts.native?{qaRepoKey:repoKey}:opts.enabled===false?{}:{qaMemoryBinding(view:{sessionId:string;viewGeneration:number}){if(view.sessionId!==chat.id||!activated.record)return undefined;generation=view.viewGeneration;return {store:boundStore,initialRecord:activated.record};}})});
 let chrome:ReturnType<typeof spawn>|undefined,ws:WebSocket|undefined;let closed=false;
 const pending=new Map<number,{resolve:(v:any)=>void;reject:(e:Error)=>void;timer:ReturnType<typeof setTimeout>}>();let seq=0;
 async function close(){if(closed)return;closed=true;connected=false;host.dispose();for(const p of pending.values()){clearTimeout(p.timer);p.reject(new Error('Browser closed'));}pending.clear();
  // Ask the owned browser to close its profile/children before native fixture
  // cleanup. SIGTERM of only its launcher can race profile writes.
  if(chrome?.pid&&chrome.exitCode===null&&chrome.signalCode===null&&ws?.readyState===WebSocket.OPEN)ws.send(JSON.stringify({id:++seq,method:'Browser.close'}));
  ws?.close();
  if(chrome?.pid&&chrome.exitCode===null&&chrome.signalCode===null){const done=once(chrome,'close');let deadline:ReturnType<typeof setTimeout>|undefined;try{await Promise.race([done,new Promise(resolve=>{deadline=setTimeout(resolve,3000);})]);if(chrome.exitCode===null&&chrome.signalCode===null){chrome.kill('SIGTERM');await Promise.race([done,pause(3000)]);if(chrome.exitCode===null&&chrome.signalCode===null){chrome.kill('SIGKILL');await done;}}}finally{if(deadline)clearTimeout(deadline);}}
  if(!opts.external?.retainEvidence)await rm(join(dir,'profile'),{recursive:true,force:true,maxRetries:10,retryDelay:100});
  await opts.external?.close();
  if(!opts.external?.retainEvidence)await rm(dir,{recursive:true,force:true,maxRetries:10,retryDelay:100});
 }
 try{
  host.open();await writeFile(join(dir,'shell.html'),html);
  const binary=process.env['INSRC_QA_CHROME']??'/usr/bin/google-chrome';
  const version=spawnSync(binary,['--version'],{encoding:'utf8',timeout:5000});assert.equal(version.status,0,'Required Chrome binary is available');
  chrome=spawn(binary,['--headless=new','--no-sandbox','--disable-gpu','--no-first-run','--remote-debugging-port=0','--user-data-dir='+join(dir,'profile'),'about:blank'],{stdio:'ignore'});chrome.on('error',e=>errors.push(String(e)));
  let debug='';await until(async()=>{try{debug=await readFile(join(dir,'profile','DevToolsActivePort'),'utf8');return !!debug;}catch{return false;}},'Chrome debugging endpoint');
  const pages=await (await fetch('http://127.0.0.1:'+debug.split('\n')[0]+'/json/list')).json() as any[];
  const page=pages.find(p=>p.type==='page');assert.ok(page);ws=new WebSocket(page.webSocketDebuggerUrl);await once(ws,'open');
  rpc=(method,params={})=>new Promise((resolve,reject)=>{if(closed){reject(new Error('Browser closed'));return;}const id=++seq;const timer=setTimeout(()=>{pending.delete(id);reject(new Error('CDP timeout: '+method));},15000);pending.set(id,{resolve,reject,timer});ws!.send(JSON.stringify({id,method,params}));});
  ws.addEventListener('message',event=>{if(closed)return;const m=JSON.parse(String(event.data));if(m.id){const p=pending.get(m.id);if(p){pending.delete(m.id);clearTimeout(p.timer);m.error?p.reject(new Error(m.error.message)):p.resolve(m.result);}}
   else if(m.method==='Runtime.exceptionThrown')errors.push(m.params.exceptionDetails.text);
   else if(m.method==='Runtime.bindingCalled'&&m.params.name==='qaFixturePost'){
    try{const frame=JSON.parse(m.params.payload);actions.push(frame.payload);if(frame.payload?.type==='qa-draft')actionTimings.push({editId:frame.payload.editId,type:frame.payload.type,receivedEpoch:performance.timeOrigin+performance.now()});if(frame.payload?.type==='ready')connected=true;listener?.(frame);}catch(e){errors.push(String(e));}
   }
  });
  await rpc('Runtime.enable');await rpc('Page.enable');await rpc('Runtime.addBinding',{name:'qaFixturePost'});
  await rpc('Page.addScriptToEvaluateOnNewDocument',{source:opts.persistState?'window.acquireVsCodeApi=function(){return {postMessage:function(m){window.qaFixturePost(JSON.stringify(m));},getState:function(){return JSON.parse(sessionStorage.getItem("qa-fixture-state")||"null");},setState:function(v){sessionStorage.setItem("qa-fixture-state",JSON.stringify(v));}};};':'window.acquireVsCodeApi=function(){return {postMessage:function(m){window.qaFixturePost(JSON.stringify(m));},getState:function(){},setState:function(){}};};'});
  await rpc('Page.navigate',{url:pathToFileURL(join(dir,'shell.html')).href});
  await until(()=>connected,'nonce shell ready');listener?.({v:1,payload:{type:'open-chat',chatId:chat.id}});await chain;
  const evaluate=async(expression:string)=>{const r=await rpc!('Runtime.evaluate',{expression,returnByValue:true,awaitPromise:true,allowUnsafeEvalBlockedByCSP:false});if(r.exceptionDetails)throw new Error(r.exceptionDetails.text+': '+r.exceptionDetails.exception?.description);return r.result.value;};
  await until(async()=>opts.enabled===false?await evaluate('!!document.getElementById("insrc-input")'):opts.native?await evaluate(`Array.from(document.querySelectorAll('.insrc-qa button[title="Submit group"]')).some(n=>!n.disabled&&n.getClientRects().length>0)`):await evaluate('!!document.querySelector(".insrc-qa")'),'injected widget mount');
  return {host,port,identity,request,chat,sessionStore,actions,posted,errors,decisionCalls,runPrompts,runRequests,mutationTimings,actionTimings,html,dir,paths:opts.external?.paths??(opts.native?sessionPaths(dataRoot,chat.id):undefined),get gitGuardChecks(){return gitGuardChecks;},version:version.stdout.trim(),rpc,evaluate,close,
   get generation(){return generation;},get runs(){return runs;},get decisions(){return decisions;},
   async reload(){connected=false;await rpc!('Page.reload');await until(()=>connected,'reloaded nonce shell');await chain;},
   async record(){return await port.read(identity) as QaRecord;},
   async sendFrame(frame:unknown){listener?.(frame);await chain;},
   async send(payload:unknown){listener?.({v:1,payload});await chain;},
   async post(payload:unknown){channel.postMessage({v:1,payload} as any);await chain;},
   async settle(){await pause(30);await chain;},
  };
 }catch(e){await close();throw e;}
}
export async function click(f:Awaited<ReturnType<typeof qaBrowserFixture>>,selector:string){const box=await f.evaluate('(()=>{var n=document.querySelector('+JSON.stringify(selector)+');if(!n)throw new Error("Missing control");n.scrollIntoView({block:"center"});var r=n.getBoundingClientRect();return {x:r.x+r.width/2,y:r.y+r.height/2};})()');await f.rpc('Input.dispatchMouseEvent',{type:'mousePressed',button:'left',clickCount:1,...box});await f.rpc('Input.dispatchMouseEvent',{type:'mouseReleased',button:'left',clickCount:1,...box});}
export async function key(f:Awaited<ReturnType<typeof qaBrowserFixture>>,key:string,code=key,virtualKeyCode?:number){await f.rpc('Input.dispatchKeyEvent',{type:'keyDown',key,code,windowsVirtualKeyCode:virtualKeyCode});await f.rpc('Input.dispatchKeyEvent',{type:'keyUp',key,code,windowsVirtualKeyCode:virtualKeyCode});}
