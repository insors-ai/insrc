import {test} from 'node:test';
import assert from 'node:assert/strict';
import {ScratchDocumentController,scratchDigest,type ScratchTextEdit} from '../scratch-editor-provider.js';
import {ScratchRendererState} from '../scratch-editor-state.js';
import {parseScratchEditorMessage,type ScratchDraftProposal,type ScratchHostToEditor} from '../scratch-editor-protocol.js';
const tick=()=>new Promise<void>(r=>setImmediate(r));
const deferred=<T>()=>{let resolve!:(value:T)=>void,reject!:(e:Error)=>void;const promise=new Promise<T>((y,n)=>{resolve=y;reject=n;});return{promise,resolve,reject};};
async function until(check:()=>boolean){for(let n=0;!check()&&n<1000;n++)await tick();assert.ok(check(),'Concurrent validation checkpoint');}
function fixture(holdPersistence=false){
  let document={version:1,markdown:'# Source\n'},persisted=0;
  const persistence=deferred<void>(),edits:ScratchTextEdit[]=[],messages:ScratchHostToEditor[]=[],stages:Promise<void>[]=[],calls:{draft:string;gate:ReturnType<typeof deferred<{allowed:boolean}>>}[]=[];
  const controller=new ScratchDocumentController({read:()=>document,admit:async(_s,d)=>{const gate=deferred<{allowed:boolean}>();calls.push({draft:d,gate});return gate.promise;},retainDraft:async()=>{if(holdPersistence)await persistence.promise;persisted++;},draftApplied:async()=>{},warn:()=>{},applyEdit:async edit=>{edits.push(edit);document={version:document.version+1,markdown:document.markdown.slice(0,edit.start)+edit.text+document.markdown.slice(edit.end)};controller.documentChanged();return true;}});
  const panes=new Map<string,ScratchRendererState>();
  const add=(id:string)=>{const state=new ScratchRendererState(id,controller.snapshot,draft=>{const pending=controller.receive(id,draft);stages.push(pending);void pending.catch(()=>{});});panes.set(id,state);controller.addPane(id,m=>{messages.push(m);state.receive(m);},false);return state;};
  const prepare=(id:string,seq?:number)=>{const state=panes.get(id)!;return controller.validate(id,seq??state.draftSeq,`edit_${seq??state.draftSeq}`,state.snapshot.version,state.snapshot.digest);};
  const authorize=(id:string)=>{const s=panes.get(id)!;return s.authorize(s.draftSeq,s.snapshot.version,s.snapshot.digest);};
  return{controller,add,prepare,authorize,persistence,calls,edits,messages,stages,read:()=>document,persisted:()=>persisted,external:()=>{document={version:document.version+1,markdown:'# External\n'};controller.documentChanged();}};
}

test('validation intent is closed identity only and never authorizes an unstaged or mismatched draft',async()=>{
  const valid={type:'validate-draft',paneSessionId:'a',draftSeq:1,editId:'edit_1',baseVersion:1,baseDigest:'a'.repeat(64)};
  assert.ok(parseScratchEditorMessage(valid));
  for(const bad of [{...valid,markdown:'# Laundered'},{...valid,apply:true},{...valid,editId:'edit_2'},{...valid,baseVersion:NaN},{...valid,baseDigest:'wrong'},{...valid,extra:1},{...valid,paneSessionId:''}])assert.equal(parseScratchEditorMessage(bad),undefined);
  const f=fixture();f.add('a');try{
    await f.controller.validate('a',1,'edit_1',1,scratchDigest('# Source\n'));assert.equal(f.calls.length,0);
    f.add('b').stage('# B\n');const a=f.add('other');a.stage('# A\n');await Promise.all(f.stages);
    for(const args of [['absent',1,'edit_1',1,scratchDigest('# Source\n')],['other',1,'edit_2',1,scratchDigest('# Source\n')],['other',2,'edit_2',1,scratchDigest('# Source\n')],['other',1,'edit_1',2,scratchDigest('# Source\n')],['other',1,'edit_1',1,'f'.repeat(64)]] as const)await f.controller.validate(...args);
    await tick();assert.equal(f.calls.length,0);assert.equal(f.edits.length,0);f.controller.removePane('other');await f.prepare('other');assert.equal(f.calls.length,0);
  }finally{await f.controller.dispose();}
});

test('durable preparation joins either completion order without writing from one result alone',async()=>{
  for(const order of ['host-first','configured-first'] as const){const f=fixture(true),state=f.add('a');try{
    state.stage('# A\n');await f.prepare('a');assert.equal(f.calls.length,0,'Full host check waits for durable bytes');
    f.persistence.resolve();await until(()=>f.calls.length===1);assert.ok(f.persisted()>0);assert.equal(f.edits.length,0);
    if(order==='host-first'){f.calls[0]!.gate.resolve({allowed:true});await tick();assert.equal(f.edits.length,0,'Host proof alone is read-only');f.authorize('a');}
    else{f.authorize('a');await tick();assert.equal(f.edits.length,0,'Configured authorization alone waits for exact host result');f.calls[0]!.gate.resolve({allowed:true});}
    await f.controller.flush();assert.equal(f.edits.length,1);assert.equal(f.calls.length,1,'No duplicate host check for same generation/base');assert.equal(f.read().markdown,'# A\n');assert.equal(state.hasPending,false);
  }finally{f.persistence.resolve();for(const c of f.calls)c.gate.resolve({allowed:true});await f.controller.dispose();}}
});

test('preparation coalesces latest durable intent and bounds active and queued work across panes',async()=>{
  const f=fixture(true),a=f.add('a');try{
    for(let i=1;i<=30;i++){a.stage(`# A${i}\n`);await f.prepare('a');}
    assert.equal(f.calls.length,0);f.persistence.resolve();await until(()=>f.calls.length===1);assert.equal(f.calls[0]!.draft,'# A30\n');
    const stagesBefore=f.persisted();
    for(let i=0;i<20;i++){const id=`pane${i}`,s=f.add(id);s.stage(`# ${id}\n`);await f.prepare(id);}
    await Promise.all(f.stages);assert.ok(f.persisted()>stagesBefore,'Persistence is not behind the running full check');assert.equal(f.calls.length,1,'Only one actual host check is active');
    const internal=f.controller as unknown as {queuedPreparation?:{draft:ScratchDraftProposal};validationIntent?:unknown};assert.equal(internal.queuedPreparation?.draft.markdown,'# pane19\n');
    f.calls[0]!.gate.resolve({allowed:true});await until(()=>f.calls.length===2);assert.equal(f.calls[1]!.draft,'# pane19\n');assert.equal(f.edits.length,0);f.calls[1]!.gate.resolve({allowed:true});await tick();assert.equal(f.calls.length,2);
  }finally{f.persistence.resolve();for(const c of f.calls)c.gate.resolve({allowed:true});await f.controller.dispose();}
});

test('captured application cannot be evicted by later read-only preparation',async()=>{
  const f=fixture(),a=f.add('a'),b=f.add('b');try{
    a.stage('# A\n');await Promise.all(f.stages);await f.prepare('a');await until(()=>f.calls.length===1);
    b.stage('# B\n');f.authorize('b');await Promise.all(f.stages);await tick();
    for(let i=0;i<10;i++){const id=`later${i}`,s=f.add(id);s.stage(`# ${id}\n`);await Promise.all(f.stages);await f.prepare(id);}
    assert.equal(f.calls.length,1);f.calls[0]!.gate.resolve({allowed:true});await until(()=>f.calls.length===2);assert.equal(f.calls[1]!.draft,'# B\n','The required join retains its bounded queue slot');assert.equal(f.edits.length,0);
    f.calls[1]!.gate.resolve({allowed:true});await f.controller.flush();assert.equal(f.edits.length,1);assert.equal(f.read().markdown,'# B\n');
  }finally{for(const c of f.calls)c.gate.resolve({allowed:true});await f.controller.dispose();}
});

test('stale preparation outcomes source conflicts refusal and closure cannot apply or freeze newer typing',async()=>{
  for(const mode of ['newer-success','newer-error','external','refused','closed','disposed'] as const){const f=fixture(),s=f.add('a');try{
    s.stage('# A\n');await Promise.all(f.stages);await f.prepare('a');await until(()=>f.calls.length===1);f.authorize('a');await Promise.all(f.stages);await tick();
    if(mode.startsWith('newer')){s.stage('# Latest\n');await Promise.all(f.stages);}
    if(mode==='external')f.external();if(mode==='closed')f.controller.removePane('a');
    if(mode==='disposed'){await f.controller.dispose();assert.equal(f.edits.length,0);}
    if(mode==='newer-error')f.calls[0]!.gate.reject(new Error('Obsolete worker failure'));else f.calls[0]!.gate.resolve({allowed:mode!=='refused'});
    await f.controller.flush();assert.equal(f.edits.length,0,mode);
    if(mode.startsWith('newer')){assert.equal(s.conflicted,false);assert.equal(s.markdown,'# Latest\n');assert.equal(s.phase,'waiting-idle');}
  }finally{for(const c of f.calls)c.gate.resolve({allowed:true});await f.controller.dispose();}}
});

test('evicted prepared proof falls back to a fresh exact independent check',async()=>{
  const f=fixture(),a=f.add('a'),b=f.add('b');try{
    a.stage('# A\n');await Promise.all(f.stages);await f.prepare('a');await until(()=>f.calls.length===1);f.calls[0]!.gate.resolve({allowed:true});await tick();
    b.stage('# B\n');await Promise.all(f.stages);await f.prepare('b');await until(()=>f.calls.length===2);f.calls[1]!.gate.resolve({allowed:true});await tick();
    f.authorize('a');await until(()=>f.calls.length===3);assert.equal(f.calls[2]!.draft,'# A\n');assert.equal(f.edits.length,0);f.calls[2]!.gate.resolve({allowed:true});await f.controller.flush();assert.equal(f.edits.length,1);
  }finally{for(const c of f.calls)c.gate.resolve({allowed:true});await f.controller.dispose();}
});

test('current independent executor failure rejects the join and retains staged text',async()=>{
  const f=fixture(),s=f.add('a');try{
    s.stage('# Retained\n');await Promise.all(f.stages);await f.prepare('a');await until(()=>f.calls.length===1);f.authorize('a');await Promise.all(f.stages);f.calls[0]!.gate.reject(new Error('Background validation timed out'));await f.controller.flush();assert.equal(f.edits.length,0);assert.equal(s.markdown,'# Retained\n');assert.equal(s.conflicted,true);assert.ok(f.persisted()>0);
  }finally{await f.controller.dispose();}
});

test('closed unapplied pane sessions release snapshots while durable recovery and accepted work own their lifetime',async()=>{
  const f=fixture();f.add('kept');try{
    for(let i=0;i<50;i++){const id=`closed${i}`,s=f.add(id);s.stage('# Retained draft\n');await Promise.all(f.stages);await f.prepare(id);f.controller.removePane(id);}
    const internal=f.controller as unknown as {panes:Map<string,unknown>;queuedPreparation?:unknown};assert.deepEqual([...internal.panes.keys()],['kept']);assert.equal(internal.queuedPreparation,undefined);assert.equal(f.edits.length,0);assert.equal(f.persisted(),50);
    for(const c of f.calls)c.gate.resolve({allowed:true});await tick();assert.deepEqual([...internal.panes.keys()],['kept']);
  }finally{for(const c of f.calls)c.gate.resolve({allowed:true});await f.controller.dispose();}
});

test('newer typing during failed validation recovery persistence survives and can be freshly authorized',async()=>{
  const recovery=deferred<void>(),entered=deferred<void>(),checks:ReturnType<typeof deferred<{allowed:boolean}>>[]=[],pending:Promise<void>[]=[],frames:ScratchHostToEditor[]=[];
  let recovering=false,document={version:1,markdown:'# Source\n'},edits=0;
  const controller=new ScratchDocumentController({read:()=>document,retainDraft:async d=>{if(recovering&&d.draftSeq===1){entered.resolve();await recovery.promise;}},draftApplied:async()=>{},warn:()=>{},admit:async()=>{const gate=deferred<{allowed:boolean}>();checks.push(gate);return gate.promise;},applyEdit:async edit=>{edits++;document={version:document.version+1,markdown:document.markdown.slice(0,edit.start)+edit.text+document.markdown.slice(edit.end)};controller.documentChanged();return true;}});
  const state=new ScratchRendererState('a',controller.snapshot,d=>{const p=controller.receive('a',d);pending.push(p);void p.catch(()=>{});});controller.addPane('a',m=>{frames.push(m);state.receive(m);},false);
  try{
    state.stage('# First\n');state.authorize(1,1,state.snapshot.digest);await Promise.all(pending);await until(()=>checks.length===1);recovering=true;checks[0]!.reject(new Error('Old peer failure'));await entered.promise;
    state.stage('# Latest\n');await Promise.all(pending);recovery.resolve();await controller.flush();assert.equal(edits,0);assert.equal(state.conflicted,false);assert.equal(state.markdown,'# Latest\n');assert.ok(frames.some(m=>m.type==='admission-superseded'&&m.draftSeq===1));
    state.authorize(2,state.snapshot.version,state.snapshot.digest);await until(()=>checks.length===2);checks[1]!.resolve({allowed:true});await controller.flush();assert.equal(edits,1);assert.equal(document.markdown,'# Latest\n');assert.equal(state.hasPending,false);
  }finally{recovery.resolve();for(const c of checks)c.resolve({allowed:true});await controller.dispose();}
});
