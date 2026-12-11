import { test } from 'node:test';
import assert from 'node:assert/strict';
import { qaBrowserFixture, until, click } from './qa-widget-browser-fixture.js';
import { maximumQaRequest, writeQaEvidence } from './qa-widget-evidence.js';
import { p95, observe, typeKey, saved, validateFrames } from './qa-widget-timing.js';

test('trusted maximum size input and tab transitions meet recorded p95 budgets',async()=>{
 const request=maximumQaRequest(),f=await qaBrowserFixture({request});try{
 await observe(f);await click(f,'.insrc-qa [role=tabpanel]:nth-child(1) textarea');
 for(let i=1;i<=10;i++){await typeKey(f,i);await saved(f);} // warm up input, renderer, host validation and port
 // Warm up native tab handling separately, returning to the text question.
 await click(f,'.insrc-qa [role=tab]:nth-child(2)');await saved(f);await click(f,'.insrc-qa [role=tab]:nth-child(1)');await saved(f);await until(async()=>await f.evaluate('qaTiming.tabs.length')>=2,'warm tab paints');
 await click(f,'.insrc-qa [role=tabpanel]:nth-child(1) textarea');await f.evaluate('qaTiming.inputs=[];qaTiming.tabs=[];qaTiming.acks=[];');const mutationStart=f.mutationTimings.length;
 for(let i=1;i<=100;i++){await typeKey(f,i);await saved(f);}
 for(let i=1;i<=40;i++){await click(f,'.insrc-qa [role=tab]:nth-child('+((i%32)+1)+')');await until(async()=>await f.evaluate('qaTiming.tabs.length')>=i,'tab paint observation');await saved(f);}
 const raw=await f.evaluate('qaTiming');validateFrames(raw.inputs,100,100);validateFrames(raw.tabs,40,150);
 const mutationToAck=f.mutationTimings.slice(mutationStart).map(m=>{const ack=raw.acks.find((a:any)=>a.editId===m.editId);assert.ok(ack,'real store mutation has a received browser acknowledgement');return {...m,receivedEpoch:ack.receivedEpoch,ms:ack.receivedEpoch-m.startEpoch};});assert.ok(mutationToAck.length>=100);assert.ok(mutationToAck.every(m=>!m.failed));assert.ok(p95(mutationToAck.map(m=>m.ms))<=500);
 writeQaEvidence('performance.json',{result:'pass',browser:f.version,requestBytes:Buffer.byteLength(JSON.stringify(request)),questions:32,optionsPerChoice:32,warmup:{edits:10,tabs:2},definition:'Trusted native input/click capture to the second real requestAnimationFrame after the event; port mutation start to the matching browser-received qa-ack using same-machine epoch-aligned performance clocks.',percentile:'nearest rank: sorted[ceil(0.95*n)-1]',budgetsMs:{inputPaint:100,tabPaint:150,mutationToAck:500},p95Ms:{inputPaint:p95(raw.inputs.map((s:any)=>s.ms)),tabPaint:p95(raw.tabs.map((s:any)=>s.ms)),mutationToAck:p95(mutationToAck.map(m=>m.ms))},raw:{...raw,mutationToAck},limits:['Memory binding only; no filesystem durability/storage latency or native-provider delivery qualification.','Recorded reference machine and browser; no claim of universal hardware performance.']});assert.deepEqual(f.errors,[]);
 }finally{await f.close();}
});

test('delayed memory acknowledgements remain truthful without blocking input paint',async()=>{
 let release!:()=>void;const held=new Promise<void>(resolve=>{release=resolve;});let entered=false;
 const f=await qaBrowserFixture({request:maximumQaRequest(),store:port=>({read:i=>port.read(i),async mutate(c){entered=true;await held;return port.mutate(c);}})});let delayed:any;
 try{await observe(f);await click(f,'.insrc-qa [role=tabpanel]:nth-child(1) textarea');for(let i=1;i<=20;i++)await typeKey(f,i);assert.equal(entered,true);assert.equal((await f.record()).revision,1);assert.equal(await f.evaluate('document.querySelector(".insrc-qa textarea").value.length'),20);assert.equal(await f.evaluate('qaTiming.acks.length'),0);assert.equal(await f.evaluate('document.querySelector(".insrc-qa .qa-status").textContent.includes("Saved in this session")'),false);
 delayed=await f.evaluate('qaTiming');validateFrames(delayed.inputs,20,100);release();await saved(f);assert.equal((await f.record()).draft.answers[0]?.value.type,'text');const answer=(await f.record()).draft.answers[0]?.value;assert.ok(answer?.type==='text'&&answer.text.length===20);assert.deepEqual(f.errors,[]);
 }finally{release();await f.close();}
 const g=await qaBrowserFixture({request:maximumQaRequest(),store:port=>({read:i=>port.read(i),async mutate(){throw new Error('Fixture private failure details');}})});try{await observe(g);await click(g,'.insrc-qa [role=tabpanel]:nth-child(1) textarea');for(let i=1;i<=20;i++)await typeKey(g,i);await until(async()=>await g.evaluate('document.querySelector(".insrc-qa .qa-status").textContent.includes("Save not confirmed")'),'failed save status');const failed=await g.evaluate('qaTiming');validateFrames(failed.inputs,20,100);assert.equal(await g.evaluate('document.querySelector(".insrc-qa textarea").value.length'),20);assert.equal(await g.evaluate('document.querySelector(".insrc-qa .qa-status").textContent.includes("Saved in this session")'),false);assert.equal(await g.evaluate('document.querySelector(".insrc-qa").textContent.includes("Fixture private failure details")'),false);assert.equal((await g.record()).revision,1);assert.equal(failed.acks.length,0);assert.equal(g.runs,0);assert.deepEqual(g.errors,[]);
 writeQaEvidence('performance-delayed.json',{result:'pass',browser:g.version,requestBytes:262144,definition:'Trusted native input capture to second real rAF; actual injected store held until after typing, then a separately throwing store. No synthetic acknowledgements.',p95Ms:{heldInputPaint:p95(delayed.inputs.map((s:any)=>s.ms)),failedInputPaint:p95(failed.inputs.map((s:any)=>s.ms))},raw:{delayedInputs:delayed.inputs,failedInputs:failed.inputs},checks:{noPrematureSaved:true,retainedText:true,recoveredAfterRelease:true,noFailedWriteAcknowledgement:true,noPrivateExceptionBody:true},limits:['Intentional delayed/failed writes are not included in the healthy <=500ms memory acknowledgement budget.','No filesystem or provider qualification.']});
 }finally{await g.close();}
});
