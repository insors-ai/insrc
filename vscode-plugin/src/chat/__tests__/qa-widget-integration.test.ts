import { test } from 'node:test';
import assert from 'node:assert/strict';
import { qaBrowserFixture, until, click, key } from './qa-widget-browser-fixture.js';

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
 await production.post({type:'turn-event',event:{kind:'qa-request-candidate',turnId:'origin',requestId:production.request.id,request:production.request,canonical:JSON.stringify(production.request)}});await production.settle();assert.equal(await production.evaluate('document.querySelectorAll(".insrc-qa").length'),0);
 await production.send({type:'qa-resolve',target:{...production.identity,viewGeneration:production.generation},expectedRevision:1,resolutionId:'forged',outcome:{kind:'cancelled'}});assert.equal((await production.record()).phase,'pending');assert.equal(production.runs,0);assert.equal(production.decisions,0);
 assert.deepEqual(production.errors,[]);
 }finally{await production.close();}
 for(const legacy of ['selection','permission'] as const){const l=await qaBrowserFixture({legacy});try{await l.send({type:'submit-turn',text:'Exercise legacy '+legacy});await until(async()=>await l.evaluate('!!document.querySelector('+JSON.stringify(legacy==='selection'?'.insrc-select':'.insrc-approval')+')'),'legacy decision card');if(legacy==='selection'){await click(l,'.insrc-select__opt');await click(l,'.insrc-select__confirm');await until(()=>l.runs>=2,'legacy selection continuation');assert.match(l.runPrompts[1]!,/Alpha/);assert.ok(l.chat.transcript.some(r=>r.role==='selection-outcome'&&r.chosen[0]==='Alpha'));assert.ok(l.actions.some(a=>a.type==='selection-decision'&&a.selected[0]==='a'));}else{await click(l,'.insrc-approval__btn--approve');await until(()=>l.decisions===1,'legacy permission delivery');assert.deepEqual(l.decisionCalls,[['legacy','permission','approve']]);assert.ok(l.actions.some(a=>a.type==='permission-decision'&&a.decision==='approve'));}assert.equal((await l.record()).phase,'pending');assert.equal(l.actions.filter(a=>a.type==='qa-resolve').length,0);assert.deepEqual(l.errors,[]);}finally{await l.close();}}
 const f=await qaBrowserFixture();try{
 const before=await f.record(),target={...f.identity,viewGeneration:f.generation};
 await f.send({type:'new-chat',provider:'codex'});await until(async()=>await f.evaluate('document.querySelectorAll(".insrc-qa").length===0'),'widget detached');
 await f.send({type:'qa-draft',target,expectedRevision:before.revision,editId:'old-view',questionId:'go',answer:{questionId:'go',value:{type:'boolean',value:false}},activeQuestionId:'go'});await f.settle();assert.deepEqual(await f.record(),before);
 await f.post({type:'qa-state',projection:{target,record:before,editable:true,saveState:'saved',issues:[]}});assert.equal(await f.evaluate('document.querySelectorAll(".insrc-qa").length'),0);
 await f.send({type:'open-chat',chatId:f.chat.id});await until(async()=>await f.evaluate('!!document.querySelector(".insrc-qa")'),'widget rebound');assert.ok(f.generation>target.viewGeneration);assert.equal(f.runs,0);assert.equal(f.decisions,0);assert.deepEqual(f.errors,[]);
 }finally{await f.close();}
});

test('owned oversized drafts and malformed envelopes refuse without trapping corrected edits or declines',async()=>{
 const request={version:1 as const,id:'Bounds',title:'Bounded answers',questions:[{id:'note',title:'Note',prompt:'Write a note',required:true,type:'text' as const}]};
 const large='x'.repeat(16385),f=await qaBrowserFixture({request});try{
 await click(f,'.insrc-qa textarea');await f.rpc('Input.insertText',{text:large});await until(async()=>await f.evaluate('document.querySelector(".insrc-qa .qa-status").textContent.includes("Save not confirmed")'),'owned oversized draft refusal');assert.equal((await f.record()).revision,1);assert.equal(await f.evaluate('document.querySelector(".insrc-qa textarea").value.length'),large.length);
 await f.evaluate('document.querySelector(".insrc-qa textarea").select()');await f.rpc('Input.insertText',{text:'Corrected text'});await until(async()=>(await f.record()).revision===2,'corrected draft accepted');await until(async()=>await f.evaluate('document.querySelector(".insrc-qa .qa-status").textContent.includes("Saved in this session")'),'corrected draft acknowledged');
 const before=await f.record();await f.sendFrame({v:1,extra:'forbidden',payload:{type:'qa-draft',target:{...f.identity,viewGeneration:f.generation},expectedRevision:before.revision,editId:'invalid-envelope',questionId:'note',answer:{questionId:'note',value:{type:'text',text:'Must not write'}},activeQuestionId:'note'}});await f.settle();assert.deepEqual(await f.record(),before);assert.equal(f.runs,0);assert.equal(f.decisions,0);assert.deepEqual(f.errors,[]);
 }finally{await f.close();}
 for(const kind of ['rejected','cancelled'] as const){const g=await qaBrowserFixture({request});try{await click(g,'.insrc-qa textarea');await g.rpc('Input.insertText',{text:large});await until(async()=>await g.evaluate('document.querySelector(".insrc-qa .qa-status").textContent.includes("Save not confirmed")'),'oversized refusal before decline');await click(g,'.insrc-qa button[title="'+(kind==='rejected'?'Reject group':'Cancel group')+'"]');await until(async()=>(await g.record()).phase==='resolved','decline after oversized draft');assert.deepEqual((await g.record()).terminal?.response.outcome,{kind});assert.equal((await g.record()).revision,2);assert.equal(g.runs,0);assert.equal(g.decisions,0);assert.deepEqual(g.errors,[]);}finally{await g.close();}}
 const g=await qaBrowserFixture({request});try{await click(g,'.insrc-qa button[title="Optional feedback"]');await g.rpc('Input.insertText',{text:large});await click(g,'.insrc-qa button[title="Reject group"]');await until(async()=>await g.evaluate('document.querySelector(".insrc-qa .qa-status").textContent.includes("Save not confirmed")'),'oversized terminal feedback refusal');assert.equal((await g.record()).revision,1);
 await g.evaluate('document.querySelector('+JSON.stringify('textarea[aria-label="Optional feedback for Reject or Cancel"]')+').select()');await g.rpc('Input.insertText',{text:'Short feedback'});await click(g,'.insrc-qa button[title="Reject group"]');await until(async()=>(await g.record()).phase==='resolved','corrected explicit terminal feedback');assert.deepEqual((await g.record()).terminal?.response.outcome,{kind:'rejected',feedback:'Short feedback'});assert.equal(g.runs,0);assert.equal(g.decisions,0);assert.deepEqual(g.errors,[]);
 }finally{await g.close();}
});

test('completed draft refusal permits declines and frozen navigation survives acknowledgements',async()=>{
 const request={version:1 as const,id:'Refusal',title:'Group',questions:[{id:'a',title:'A',prompt:'Required',required:true,type:'text' as const},{id:'b',title:'B',prompt:'Optional',required:false,type:'text' as const}]};
 for(const kind of ['rejected','cancelled'] as const){for(const timing of ['before-click','after-click']){
  let release!:()=>void;const held=new Promise<void>(r=>{release=r;});
  const f=await qaBrowserFixture({request,store:port=>({read:i=>port.read(i),async mutate(c){if(c.kind==='patch-draft'){await held;return {ok:false as const,code:'storage' as const,current:(await port.read(c.target.identity))!};}return port.mutate(c);}})});
  try{
   await click(f,'.insrc-qa textarea');await f.rpc('Input.insertText',{text:'Unsaved text'});await until(()=>f.actions.some(a=>a.type==='qa-draft'),'draft in flight');
   if(timing==='before-click'){release();await until(async()=>await f.evaluate('document.querySelector(".qa-status").textContent.includes("Save not confirmed")'),'settled refusal');assert.equal(await f.evaluate('document.querySelector(".insrc-qa textarea").value'),'Unsaved text');}
   await click(f,'.insrc-qa button[title="'+(kind==='rejected'?'Reject group':'Cancel group')+'"]');release();
   await until(async()=>(await f.record()).phase==='resolved','non-answer outcome after completed storage refusal');await f.settle();
   assert.deepEqual((await f.record()).terminal?.response.outcome,{kind});assert.equal((await f.record()).revision,2);assert.equal(f.actions.filter(a=>a.type==='qa-draft').length,1);assert.equal(f.actions.filter(a=>a.type==='qa-resolve').length,1);assert.equal(f.runs,0);assert.equal(f.decisions,0);assert.deepEqual(f.errors,[]);
  }finally{release();await f.close();}
 }}
 let refusedWrites=0;const readonly=await qaBrowserFixture({request,store:p=>({read:i=>p.read(i),async mutate(c){refusedWrites++;return {ok:false as const,code:'not-owner' as const,current:(await p.read(c.target.identity))!};}})});
 try{await click(readonly,'.insrc-qa textarea');await readonly.rpc('Input.insertText',{text:'Unsaved local text'});await until(async()=>await readonly.evaluate('Array.from(document.querySelectorAll(".insrc-qa button")).every(n=>!n.getClientRects().length)'),'read-only view');assert.match(await readonly.evaluate('document.querySelector(".qa-status").textContent'),/Save not confirmed/);await readonly.post({type:'qa-state',projection:{target:{...readonly.identity,viewGeneration:readonly.generation},record:await readonly.record(),editable:true,saveState:'saved',issues:[]}});assert.equal(await readonly.evaluate('Array.from(document.querySelectorAll(".insrc-qa button")).filter(n=>!n.disabled&&n.getClientRects().length).length'),0);assert.match(await readonly.evaluate('document.querySelector(".qa-status").textContent'),/Save not confirmed/);assert.equal(refusedWrites,1);assert.deepEqual(readonly.errors,[]);}finally{await readonly.close();}
 // Cross both the controller's uncertainty deadline and the client's automatic retry.
 let patches=0;const slow=await qaBrowserFixture({request,store:p=>({read:i=>p.read(i),async mutate(c){if(c.kind==='patch-draft'){patches++;await new Promise(r=>setTimeout(r,2300));return {ok:false as const,code:'storage' as const,current:(await p.read(c.target.identity))!};}return p.mutate(c);}})});
 try{await click(slow,'.insrc-qa textarea');await slow.rpc('Input.insertText',{text:'Delayed refusal'});await until(()=>slow.actions.some(a=>a.type==='qa-draft'),'slow draft');await click(slow,'.insrc-qa button[title="Cancel group"]');await until(async()=>(await slow.record()).phase==='resolved','decline after timed retry settles');assert.equal(patches,1);assert.equal(slow.actions.filter(a=>a.type==='qa-draft').length,2);assert.equal(slow.actions.filter(a=>a.type==='qa-resolve').length,1);assert.deepEqual((await slow.record()).terminal?.response.outcome,{kind:'cancelled'});assert.deepEqual(slow.errors,[]);}finally{await slow.close();}
 let terminalCalls=0;const changed=await qaBrowserFixture({request,store:p=>({read:i=>p.read(i),async mutate(c){terminalCalls++;if(terminalCalls===1){await new Promise(r=>setTimeout(r,2300));return {ok:false as const,code:'storage' as const,current:(await p.read(c.target.identity))!};}await new Promise(r=>setTimeout(r,150));return p.mutate(c);}})});
 try{await click(changed,'.insrc-qa button[title="Cancel group"]');await until(async()=>await changed.evaluate('!document.querySelector('+JSON.stringify('button[title="Reject group"]')+').disabled&&document.querySelector(".qa-status").textContent.includes("Save not confirmed")'),'completed terminal refusal');assert.equal((await changed.record()).phase,'pending');await click(changed,'.insrc-qa button[title="Reject group"]');await until(async()=>(await changed.record()).phase==='resolved','new explicit outcome');assert.equal(terminalCalls,2);assert.deepEqual((await changed.record()).terminal?.response.outcome,{kind:'rejected'});assert.deepEqual(changed.errors,[]);}finally{await changed.close();}
 let releaseDraft!:()=>void,releaseResolve!:()=>void;const draftGate=new Promise<void>(r=>{releaseDraft=r;}),resolveGate=new Promise<void>(r=>{releaseResolve=r;});
 const f=await qaBrowserFixture({request,store:port=>({read:i=>port.read(i),async mutate(c){await(c.kind==='patch-draft'?draftGate:resolveGate);return port.mutate(c);}})});
 try{
  await click(f,'.insrc-qa textarea');await f.rpc('Input.insertText',{text:'Final answer'});await until(()=>f.actions.some(a=>a.type==='qa-draft'),'draft sent');await click(f,'.insrc-qa button[title="Submit group"]');await click(f,'.insrc-qa [role=tab]:nth-child(2)');
  await key(f,'Home','Home',36);await key(f,'ArrowRight','ArrowRight',39);
  const view=()=>f.evaluate('({selected:document.querySelector(".insrc-qa [role=tab][aria-selected=true]").textContent,focused:document.activeElement.textContent})');assert.deepEqual(await view(),{selected:'B',focused:'B'});
  releaseDraft();await until(()=>f.actions.some(a=>a.type==='qa-resolve'),'resolve after acknowledged draft');assert.deepEqual(await view(),{selected:'B',focused:'B'});assert.equal(f.actions.filter(a=>a.type==='qa-draft').length,1);
  releaseResolve();await until(async()=>(await f.record()).phase==='resolved','submitted final snapshot');assert.deepEqual((await f.record()).terminal?.response.outcome,{kind:'submitted',answers:[{questionId:'a',value:{type:'text',text:'Final answer'}}],omittedQuestionIds:['b']});assert.deepEqual(f.errors,[]);
 }finally{releaseDraft();releaseResolve();await f.close();}
});
