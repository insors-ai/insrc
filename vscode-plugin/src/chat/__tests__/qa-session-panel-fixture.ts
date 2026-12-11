/** Actual local file store + normal host. No memory Q&A binding or provider delivery. */
import assert from 'node:assert/strict';
import type { QaRecord } from '../../../../src/shared/chat-qa.js';
import { randomUUID } from 'node:crypto';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createFileChatSessionStore, sessionPaths } from '../session-file-store.js';
import { createChatPanelHost, type ChatPanelChannel } from '../chat-panel.js';
import type { ChatSessionStore } from '../session-store.js';
import type { ProviderRegistry } from '../cli-adapter.js';
import { qaPending, qaScope } from './qa-session-fixture.js';
export async function qaSessionPanelFixture(options:{rows?:number; preparing?:boolean; record?:QaRecord; adapt?: (store:ChatSessionStore)=>ChatSessionStore}={}){
 const dir=mkdtempSync(join(tmpdir(),'insrc-qa-panel-')),root=join(dir,'sessions');
 let created=0;
 const store=createFileChatSessionStore({root,lockRoot:join(dir,'locks'),repoKey:qaScope.repoKey,genId:()=>created++===0?qaScope.sessionId:randomUUID()});
 const initial=store.create('codex');initial.transcript.push({role:'assistant',text:'Please answer',at:'2026-12-07T00:00:00Z'});store.save(initial);
 let generation=0;const record=options.record??qaPending(),identity=record.identity;
 const port=await store.qa!.bind!({identity,currentViewGeneration:()=>generation,owns:()=>true,verifiesProducer:()=>true});
 const proof={originTurnId:identity.originTurnId,nativeSessionId:'test-producer',terminalObserved:true,processExitVerified:true};
 assert.ok((await port.commitHost({kind:'admit',identity,request:record.request,proof})).ok);
 if(!options.preparing)assert.ok((await port.commitHost({kind:'activate',identity,expectedRevision:0,proof})).ok);
 const chat=store.get(initial.id)!;for(let i=0;i<(options.rows??0);i++)chat.transcript.push({role:'user',text:'Message '+i,at:'2026-12-07T00:00:00Z'});store.save(chat);
 let listener:((m:unknown)=>void)|undefined,disposeListener:(()=>void)|undefined,html='',runs=0,decisions=0;
 const posted:any[]=[];
 const channel:ChatPanelChannel={setHtml(h){html=h;},postMessage(m){posted.push(m);if(m.payload.type==='session-restored')generation=m.payload.viewGeneration??0;},onMessage(fn){listener=fn;},onDidDispose(fn){disposeListener=fn;},reveal(){},dispose(){disposeListener?.();}};
 const providers:ProviderRegistry={available:['codex'],get:()=>({async *run(){runs++;yield {kind:'done' as const,turnId:'ordinary',ok:true};},async *resume(){runs++;},cancel(){},decide(){decisions++;return {delivered:true};},capabilities:{resume:true}})};
 const host=createChatPanelHost({createPanel:()=>channel,store:options.adapt?.(store)??store,providers,qaRepoKey:qaScope.repoKey,cwd:()=>'/repo',genNonce:()=> 'qa-file-fixture',deriveTitle:async()=>undefined});
 host.open();
 const send=(payload:unknown)=>listener?.({v:1,payload});send({type:'open-chat',chatId:initial.id});
 return {dir,root,store,port,host,posted,identity,paths:sessionPaths(root,initial.id),send,get html(){return html;},get generation(){return generation;},get runs(){return runs;},get decisions(){return decisions;},close(){host.dispose();rmSync(dir,{recursive:true,force:true});}};
}
export async function qaWait(check:()=>boolean|Promise<boolean>,label:string){const until=Date.now()+10000;while(Date.now()<until){if(await check())return;await new Promise(r=>setTimeout(r,10));}throw new Error('Timed out: '+label);}
