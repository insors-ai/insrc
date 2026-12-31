import {test} from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {qaMigrationUiSource,QA_MIGRATION_STYLE} from '../qa-migration-ui.js';
import {QaTestDocument,walk,text} from './qa-widget-dom-fixture.js';
import {parseQaMigrationAction} from '../qa-migration-recovery.js';
test('migration controls keep explicit selections and scoped confirmations without touching the composer',()=>{
 const document=new QaTestDocument(),posted:any[]=[],timers=new Map<number,()=>void>();let tick=0;
 const target={repoKey:'repo',sessionId:'chat',generationId:randomUUID(),migrationId:randomUUID(),viewGeneration:3};
 const factory=new Function('crypto','setTimeout','clearTimeout','return ('+qaMigrationUiSource()+')')({randomUUID},(fn:()=>void)=>{timers.set(++tick,fn);return tick;},(id:number)=>timers.delete(id));
 const ui=factory(document,document.root,(m:unknown)=>posted.push(m),(candidate?:typeof target)=>candidate?candidate.sessionId===target.sessionId&&candidate.viewGeneration===target.viewGeneration:target);
 const state={type:'migration-state',sessionId:'chat',viewGeneration:3,projection:{target,revision:0,retained:3,canRecover:true,retainedItems:[],retainedOffset:0,rows:[{seq:2,hash:'a'.repeat(64),kind:'never-started',state:'held',preview:'Queued intent'},{seq:7,hash:'b'.repeat(64),kind:'uncertain',state:'held',preview:'Prior attempt'}]}};
 const button=(label:string)=>{const n=walk(document.root).find(n=>n.attrs['aria-label']===label);assert.ok(n,label);return n;};
 try{
  ui.update(state);const checkbox=button('Resume queued message 2');assert.equal(checkbox.checked,false);assert.equal(button('Resume selected queued messages in a new chat').disabled,true);checkbox.click();checkbox.focus();ui.update(state);assert.equal(document.activeElement,checkbox);assert.equal(checkbox.checked,true);
  button('Resume selected queued messages in a new chat').click();assert.ok(parseQaMigrationAction(posted.at(-1)));assert.deepEqual(posted.at(-1).selected,[{seq:2,hash:'a'.repeat(64)}]);
  ui.result({type:'migration-result',target,actionId:'late-other',result:{kind:'committed'}});assert.equal(button('Resume selected queued messages in a new chat').disabled,true);
  ui.result({type:'migration-result',target,actionId:posted.at(-1).actionId,result:{kind:'stale',message:'Refresh state'}});assert.match(text(document.root),/Refresh state/);
  button('Review resend of uncertain message 7').click();const review=posted.at(-1);assert.equal(review.action,'review-resend');ui.result({type:'migration-result',target,actionId:review.actionId,result:{kind:'warning',confirmation:review.actionId,message:'May already have been sent'}});assert.match(text(document.root),/May already/);
  const count=posted.length;button('Cancel resend confirmation').click();assert.equal(posted.length,count);
  button('Review resend of uncertain message 7').click();const next=posted.at(-1);ui.result({type:'migration-result',target,actionId:next.actionId,result:{kind:'warning',confirmation:next.actionId,message:'May already have been sent'}});button('Confirm a new send despite uncertain prior delivery').click();assert.ok(parseQaMigrationAction(posted.at(-1)));assert.equal(posted.at(-1).action,'confirm-resend');assert.equal(posted.at(-1).confirmation,next.actionId);
  for(const fn of [...timers.values()])fn();assert.match(text(document.root),/still unconfirmed/);assert.equal(posted.at(-1).type,'migration-query');
  for(const n of walk(document.root).filter(n=>n.tagName==='BUTTON')){assert.ok(n.attrs['aria-label']);assert.ok(n.attrs['title']);assert.equal(n.textContent,'');}
  assert.match(QA_MIGRATION_STYLE,/currentColor|--vscode-icon-foreground/);assert.match(QA_MIGRATION_STYLE,/\[hidden\].*display:none!important/);
 }finally{ui.dispose();}
});
function partSetup(){
 const document=new QaTestDocument(),posted:any[]=[],target={repoKey:'repo',sessionId:'chat',generationId:randomUUID(),migrationId:randomUUID(),viewGeneration:3};
 const factory=new Function('crypto','setTimeout','clearTimeout','return ('+qaMigrationUiSource()+')')({randomUUID},()=>1,()=>{});
 const ui=factory(document,document.root,(m:unknown)=>posted.push(m),()=>target);
 const projection={target,revision:0,retained:1,canRecover:true,retainedItems:[{key:'k1',label:'Old queue',bytes:4}],retainedOffset:0,rows:[{seq:2,hash:'a'.repeat(64),kind:'never-started',state:'held',preview:'Queued intent'},{seq:7,hash:'b'.repeat(64),kind:'uncertain',state:'held',preview:'Prior attempt'}]};
 const send=(extra:Record<string,unknown>)=>ui.update({type:'migration-state',sessionId:'chat',viewGeneration:3,...extra});
 /** The labels and texts a reader sees: everything under a hidden node is left out. */
 const visible=():string=>{const out:string[]=[];const visit=(n:any):void=>{if(n.hidden)return;if(n.attrs?.['aria-label'])out.push(n.attrs['aria-label']);if(n.textContent)out.push(n.textContent);for(const c of n.children??[])visit(c);};visit(document.root);return out.join('\n');};
 const node=(label:string)=>walk(document.root).find(n=>n.attrs['aria-label']===label);
 return {send,projection,visible,node,posted,ui};
}
const ROW_ACTIONS='Resume selected queued messages in a new chat',SENTENCE=/Saved chats verified|verified generation storage/;

test("Upgrade panel: 'controls' shows the action row, groups and retained list without the sentence, with or without a projection",()=>{
 const t=partSetup();
 try{
  t.send({part:'controls',projection:t.projection});
  for(const want of [ROW_ACTIONS,'Refresh upgrade status','Resume queued message 2','Queued messages to resume','Earlier delivery needs review','Retained source items (read-only)','Copy retained source item k1'])assert.ok(t.visible().includes(want),want);
  assert.doesNotMatch(t.visible(),SENTENCE);
  t.send({part:'controls',message:'This chat uses verified generation storage.'});
  assert.ok(t.visible().includes(ROW_ACTIONS));assert.doesNotMatch(t.visible(),SENTENCE);
  for(const gone of ['Resume queued message 2','Queued messages to resume','Earlier delivery needs review','Retained source items (read-only)','Copy retained source item k1'])assert.ok(!t.visible().includes(gone),gone);
  assert.equal(t.node(ROW_ACTIONS)!.disabled,true);
 }finally{t.ui.dispose();}
});

test("Upgrade panel: 'status' shows the sentence only and removes controls drawn earlier",()=>{
 const t=partSetup();
 try{
  t.send({part:'controls',projection:t.projection});t.node('Resume queued message 2')!.click();
  t.send({part:'status',projection:t.projection});
  assert.match(t.visible(),/Saved chats verified\. 1 queued messages paused; 1 earlier deliveries need review\. 1 retained recovery items\./);
  for(const gone of [ROW_ACTIONS,'Refresh upgrade status','Queued messages to resume','Retained source items (read-only)','Confirm a new send despite uncertain prior delivery'])assert.ok(!t.visible().includes(gone),gone);
  assert.equal(t.node('Resume queued message 2'),undefined);assert.equal(t.node('Copy retained source item k1'),undefined);
  t.send({part:'status',message:'This chat uses verified generation storage.'});
  assert.match(t.visible(),/verified generation storage/);assert.ok(!t.visible().includes(ROW_ACTIONS));
  // a note that arrives late, from a button pressed in another chat, adds nothing beside the sentence
  t.ui.note({type:'migration-note',sessionId:'chat',viewGeneration:3,text:'Approved offline command copied.'});
  assert.ok(!t.visible().includes('Approved offline command copied.'));
  // back in a chat that can be typed in: the controls return, without the old selection
  t.send({part:'controls',projection:t.projection});
  assert.ok(t.visible().includes(ROW_ACTIONS));assert.equal(t.node('Resume queued message 2')!.checked,false);assert.doesNotMatch(t.visible(),SENTENCE);
 }finally{t.ui.dispose();}
});

test('Upgrade panel: without a part the warning and buttons show as before',()=>{
 const t=partSetup();
 try{
  t.send({message:'Upgrade not verified.'});
  for(const want of ['Upgrade not verified.',ROW_ACTIONS,'Refresh upgrade status','Copy approved offline maintenance or forward-resume command'])assert.ok(t.visible().includes(want),want);
  t.ui.note({type:'migration-note',sessionId:'chat',viewGeneration:3,text:'Approved offline command copied.'});
  assert.ok(t.visible().includes('Approved offline command copied.'),'a chat with the buttons still shows their notes');
  t.send({part:'status',message:'This chat uses verified generation storage.'});t.send({message:'Upgrade not verified.'});
  assert.ok(t.visible().includes('Upgrade not verified.')&&t.visible().includes(ROW_ACTIONS));
  t.send({projection:t.projection});
  assert.match(t.visible(),SENTENCE);assert.ok(t.visible().includes(ROW_ACTIONS)&&t.visible().includes('Resume queued message 2'));
 }finally{t.ui.dispose();}
});
