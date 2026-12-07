import { test } from 'node:test';
import assert from 'node:assert/strict';
import { qaBrowserFixture, until, click } from './qa-widget-browser-fixture.js';

test('injected memory QA runs through the existing targeted chat shell',async()=>{
 const f=await qaBrowserFixture();try{
 assert.match(f.html,/script nonce="qa-fixture-nonce"/);assert.doesNotMatch(f.html,/unsafe-eval/);
 await click(f,'.insrc-qa input[type=radio]');await until(async()=>(await f.record()).revision===2,'committed answer');
 await until(async()=>await f.evaluate('document.querySelector(".insrc-qa .qa-status").textContent.includes("Saved in this session")'),'ack shown');
 assert.deepEqual((await f.record()).draft.answers[0]?.value,{type:'boolean',value:true});assert.ok(f.actions.some(a=>a.type==='qa-draft'));assert.ok(f.posted.some(m=>m.payload?.type==='qa-ack'));
 await click(f,'.insrc-qa [role=tab]:nth-child(2)');await click(f,'.insrc-qa [role=tabpanel]:nth-child(2) input');await until(async()=>(await f.record()).draft.answers.length===2,'second answer');
 await click(f,'.insrc-qa button[title="Submit group"]');await until(async()=>(await f.record()).phase==='resolved','terminal recorded');await until(async()=>await f.evaluate('document.querySelector(".insrc-qa .qa-status").textContent.includes("Outcome recorded")'),'terminal summary');
 assert.equal((await f.record()).delivery?.state,'ready');assert.equal(f.runs,0);assert.equal(f.decisions,0);assert.deepEqual(f.errors,[]);
 assert.equal(await f.evaluate('Array.from(document.querySelectorAll(".insrc-qa button")).filter(b=>!b.hidden&&!b.disabled&&b.getClientRects().length).length'),0);
 }finally{await f.close();}
});
test('production defaults legacy decisions and chat switching remain unchanged',async()=>{
 const production=await qaBrowserFixture({enabled:false});try{
 assert.doesNotMatch(production.html,/qaFactory|insrc-qa-anchor/);
 await production.post({type:'turn-event',event:{kind:'qa-candidate',turnId:'origin',request:production.request}});await production.settle();assert.equal(await production.evaluate('document.querySelectorAll(".insrc-qa").length'),0);
 await production.send({type:'qa-resolve',target:{...production.identity,viewGeneration:production.generation},expectedRevision:1,resolutionId:'forged',outcome:{kind:'cancelled'}});assert.equal((await production.record()).phase,'pending');assert.equal(production.runs,0);assert.equal(production.decisions,0);
 // Existing selection renderer still posts its own decision dialect.
 await production.post({type:'turn-event',event:{kind:'selection-request',turnId:'legacy',requestId:'selection',title:'Legacy',options:[{id:'a',label:'Alpha'}],multiple:false}});
 assert.equal(await production.evaluate('document.querySelectorAll(".insrc-select").length'),1);
 assert.deepEqual(production.errors,[]);
 }finally{await production.close();}
 const f=await qaBrowserFixture();try{
 const before=await f.record(),target={...f.identity,viewGeneration:f.generation};
 await f.send({type:'new-chat',provider:'codex'});await until(async()=>await f.evaluate('document.querySelectorAll(".insrc-qa").length===0'),'widget detached');
 await f.send({type:'qa-draft',target,expectedRevision:before.revision,editId:'old-view',questionId:'go',answer:{questionId:'go',value:{type:'boolean',value:false}},activeQuestionId:'go'});await f.settle();assert.deepEqual(await f.record(),before);
 await f.post({type:'qa-state',projection:{target,record:before,editable:true,saveState:'saved',issues:[]}});assert.equal(await f.evaluate('document.querySelectorAll(".insrc-qa").length'),0);
 await f.send({type:'open-chat',chatId:f.chat.id});await until(async()=>await f.evaluate('!!document.querySelector(".insrc-qa")'),'widget rebound');assert.ok(f.generation>target.viewGeneration);assert.equal(f.runs,0);assert.equal(f.decisions,0);assert.deepEqual(f.errors,[]);
 }finally{await f.close();}
});
