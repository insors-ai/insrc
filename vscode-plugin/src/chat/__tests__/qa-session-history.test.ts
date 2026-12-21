import { test } from 'node:test';
import assert from 'node:assert/strict';
import { qaHistoryKey, qaHistoryKeySource } from '../qa-history-key.js';
import { qaHistoryRows, qaHistoryProjections, unavailableQaHistory, QA_HISTORY_UNAVAILABLE } from '../qa-session-history.js';
import { qaRecoveryTextSource } from '../qa-recovery-ui.js';
import { parseQaHostMessage } from '../qa-widget-protocol.js';
import { inspectQaSession } from '../qa-session-state.js';
import type { QaTranscriptRef } from '../qa-session-state.js';
import { renderRegistryWebviewSource, toViewModel } from '../render-registry.js';
import { transcriptPagerWebviewSource } from '../transcript-pager.js';
import { latestAssistantPin } from '../chat-panel.js';
import { QaTestDocument, QaTestNode, walk, text } from './qa-widget-dom-fixture.js';
import { qaSessionPanelFixture, qaWait } from './qa-session-panel-fixture.js';
import { qaPending, qaResolved, qaScope, qaState } from './qa-session-fixture.js';

function reference(record=qaPending()):QaTranscriptRef {return {role:'qa',at:'2026-12-07T00:00:00.000Z',identity:record.identity,requestSnapshot:record.request,...(record.terminal?{terminalSnapshot:record.terminal}:{})};}
function view(){
 const doc=new QaTestDocument(),root=doc.root as any;
 const augment=(node:QaTestNode):any=>{const n=node as any;n.style={};n.removeChild=(c:QaTestNode)=>{c.remove();return c;};n.insertBefore=(c:QaTestNode,a:QaTestNode)=>{c.remove();c.parent=node;node.children.splice(node.children.indexOf(a),0,c);return c;};Object.defineProperty(n,'firstChild',{get:()=>n.children[0]});return n;};
 const create=doc.createElement.bind(doc);doc.createElement=(t:string)=>augment(create(t));augment(root);
 Object.defineProperty(root,'scrollHeight',{get:()=>root.children.length*10});root.clientHeight=100;
 const pager=eval('('+transcriptPagerWebviewSource()+')')(root,{});
 const reg=eval('('+renderRegistryWebviewSource({qa:true})+')')(doc,(s:string,c:string)=>{const n=doc.createElement('div');n.textContent=s;n.className=c;return pager.append(n);});pager.attach(reg);pager.reset('session',0,0);
 const post:any[]=[];return {doc,root,reg,pager,post,project(p:any){assert.ok(parseQaHostMessage({type:'qa-state',projection:p}));reg.qaMessage({type:'qa-state',projection:p},(m:any)=>post.push(m));}};
}

test('Q&A transcript references paginate and deduplicate without affecting legacy roles',()=>{
 const pending=qaPending(),ref=reference(pending),v=view();
 const inspection=inspectQaSession({id:qaScope.sessionId,qaState:qaState([pending])},qaScope);
 assert.equal(inspection.kind,'supported');
 const projections=qaHistoryProjections([ref,ref],qaScope,inspection,1,{includeUnresolved:true});assert.equal(projections.length,1);
 assert.deepEqual(toViewModel(ref),v.reg.toViewModel(ref));
 v.pager.track(0,()=>v.reg.appendKeyed(v.reg.toViewModel(ref),'r0'));v.project(projections[0]);
 const anchor=v.root.children[0],widget=walk(anchor).find(n=>n.className==='insrc-qa');assert.ok(widget);
 for(let i=1;i<330;i++)v.pager.track(i,()=>v.reg.appendKeyed(v.reg.toViewModel({role:'user',text:'Message '+i,at:'t'}),'r'+i));
 assert.ok(v.pager.state().first>0);assert.ok(v.root.children.includes(anchor),'pending anchor retained');
 const first=v.pager.state().first;v.pager.prepend({sessionId:'session',before:first,firstIndex:0,rows:[ref],total:330});v.project(projections[0]);
 assert.equal(walk(v.root).filter(n=>n.className==='insrc-qa').length,1);assert.ok(walk(anchor).includes(widget));
 assert.deepEqual(v.post,[]);
 assert.equal(latestAssistantPin([ref]),null);assert.equal(latestAssistantPin([{role:'assistant',text:'Pinned',at:'t'},ref])?.text,'Pinned');
 for(const row of [{role:'user',text:'User',at:'t'},{role:'assistant',text:'Assistant',at:'t'},{role:'permission-outcome',toolName:'shell',decision:'deny',at:'t'}] as const)assert.deepEqual(v.reg.toViewModel(row),toViewModel(row));
 assert.equal(toViewModel(ref).kind,'fallback');
 const browserKey=eval('('+qaHistoryKeySource()+')');assert.equal(browserKey(pending.identity),qaHistoryKey(pending.identity));assert.equal(browserKey({...pending.identity,extra:true}),null);
 v.reg.qaReset();assert.equal(walk(v.root).filter(n=>n.className==='insrc-qa').length,0);
});

test('canonical terminal history and unsupported reference fallback remain nonactionable',async()=>{
 const pending=qaPending(),resolved=qaResolved(pending),ref=reference(pending),inspection=inspectQaSession({id:qaScope.sessionId,qaState:qaState([resolved])},qaScope);
 const canonical=qaHistoryProjections([ref],qaScope,inspection,2);assert.equal(canonical[0]?.record.phase,'resolved');assert.equal(canonical[0]?.editable,false);
 const v=view();v.project(canonical[0]);assert.match(text(v.root),/Outcome recorded/);
 const answers=walk(v.root).find(n=>n.className==='insrc-qa');assert.ok(answers);
 assert.ok(walk(answers).filter(n=>n.tagName==='BUTTON').every(n=>n.hidden||n.disabled||n.attrs.role==='tab'),'accepted answers remain nonactionable');
 const recovery=walk(v.root).find(n=>n.className==='insrc-qa-recovery');assert.ok(recovery);
 const visible=(n:QaTestNode):boolean=>{let at:QaTestNode|undefined=n;while(at){if(at.hidden)return false;at=at.parent;}return true;};
 assert.deepEqual(walk(recovery).filter(n=>n.tagName==='BUTTON'&&!n.disabled&&visible(n)).map(n=>n.attrs['aria-label']).sort(),['Copy recovery text','Export recovery text','Recover in a new chat','Show retained recovery text'].sort(),'only separate observational or independent escape controls are initially available');
 assert.deepEqual(v.post,[]);
 const unsupported=unavailableQaHistory();for(const row of [ref,reference(resolved)]){
   const p=qaHistoryProjections([row],qaScope,unsupported,2);assert.equal(p[0]?.editable,false);const fallback=view();fallback.project(p[0]);assert.match(text(fallback.root),/Question snapshot/);assert.doesNotMatch(text(fallback.root),/Outcome recorded|Saved in this session/);const formatter=new Function('return ('+qaRecoveryTextSource()+')')();const recoveryCopy=formatter({questions:fallback.reg.qaSnapshot()});assert.match(recoveryCopy,/Unverified saved snapshot/);assert.doesNotMatch(recoveryCopy,/Recorded outcome:|Delivery: (completed|skipped)/,'export must not promote an unverified snapshot to current authority');assert.deepEqual(fallback.post,[]);fallback.reg.qaReset();
 }
 const bad={...ref,requestSnapshot:{...ref.requestSnapshot,title:'<img src=x onerror=alert(1)>'}},wrong={...ref,identity:{...ref.identity,sessionId:'other'}};
 for(const row of [bad,wrong,{...ref,unexpected:'raw secret'}]){
   const rows=qaHistoryRows([row as QaTranscriptRef],qaScope);assert.equal(rows[0]?.role,'marker');assert.equal((rows[0] as any).text,QA_HISTORY_UNAVAILABLE);assert.equal(qaHistoryProjections([row as QaTranscriptRef],qaScope,unsupported,2).length,0);
 }
 const mismatch={...resolved,identity:{...resolved.identity,requestHash:'a'.repeat(64)}};
 const orphan=qaHistoryProjections([ref],qaScope,{...inspection,records:[mismatch]},2);assert.equal(orphan[0]?.issues[0]?.code,'snapshot-only');assert.equal(orphan[0]?.record.phase,'blocked');
 const deferred=qaHistoryProjections([ref],qaScope,inspection,2,{deferIdentity:pending.identity});assert.equal(deferred.length,0);
 v.reg.qaReset();
 const native=await qaSessionPanelFixture({rows:220,preparing:true});try{
   await qaWait(()=>native.posted.some(m=>m.payload.type==='qa-state'),'normal native history restore');
   const restored=native.posted.findLast(m=>m.payload.type==='session-restored').payload;assert.ok(restored.firstIndex>0);
   const pendingProjection=native.posted.findLast(m=>m.payload.type==='qa-state').payload.projection;assert.equal(pendingProjection.editable,false);assert.equal(pendingProjection.record.phase,'preparing');
   native.send({type:'load-older',sessionId:qaScope.sessionId,before:2});
   await qaWait(()=>native.posted.some(m=>m.payload.type==='transcript-page'),'native earlier page');
   const page=native.posted.findLast(m=>m.payload.type==='transcript-page').payload;assert.equal(page.rows[1].role,'qa');assert.equal(page.viewGeneration,native.generation);
   assert.equal(native.runs,0);assert.equal(native.decisions,0);
 }finally{native.close();}
});


test('valid maximum Unicode identities retain one bounded Q&A presentation key',()=>{
 const initial=qaPending(),record={...initial,identity:{...initial.identity,originTurnId:'😀'.repeat(1024)}},ref=reference(record);
 const inspection=inspectQaSession({id:qaScope.sessionId,qaState:qaState([record])},qaScope);assert.equal(inspection.kind,'supported');
 const [projection]=qaHistoryProjections([ref,ref],qaScope,inspection,3,{includeUnresolved:true});assert.ok(projection);assert.ok(parseQaHostMessage({type:'qa-state',projection}));
 const browserKey=eval('('+qaHistoryKeySource()+')');assert.equal(browserKey(record.identity),qaHistoryKey(record.identity));assert.ok(qaHistoryKey(record.identity));
 const v=view();v.reg.appendKeyed(v.reg.toViewModel(ref),'r0');v.project(projection);v.reg.appendKeyed(v.reg.toViewModel(ref),'r1');assert.equal(walk(v.root).filter(n=>n.className==='insrc-qa').length,1);assert.deepEqual(v.post,[]);v.reg.qaReset();
 assert.equal(qaHistoryKey({...record.identity,originTurnId:'😀'.repeat(1025)}),undefined);assert.equal(browserKey({...record.identity,originTurnId:'😀'.repeat(1025)}),null);
});
