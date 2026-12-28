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
test('a hidden migration status hides the panel, and the next shown one brings it back without the old selection', () => {
 const document=new QaTestDocument(),target={repoKey:'repo',sessionId:'chat',generationId:randomUUID(),migrationId:randomUUID(),viewGeneration:3};
 const factory=new Function('crypto','setTimeout','clearTimeout','return ('+qaMigrationUiSource()+')')({randomUUID},()=>1,()=>{});
 const ui=factory(document,document.root,()=>{},()=>target);
 const state={type:'migration-state',sessionId:'chat',viewGeneration:3,projection:{target,revision:0,retained:1,canRecover:true,retainedItems:[],retainedOffset:0,rows:[{seq:2,hash:'a'.repeat(64),kind:'never-started',state:'held',preview:'Queued intent'}]}};
 const panel=()=>walk(document.root).find(n=>n.attrs['aria-label']==='Saved-chat upgrade')!;
 const box=()=>walk(document.root).find(n=>n.attrs['aria-label']==='Resume queued message 2');
 try{
  ui.update(state);assert.equal(panel().hidden,false);box()!.click();assert.equal(box()!.checked,true);
  ui.update({type:'migration-state',sessionId:'chat',viewGeneration:3,hidden:true});assert.equal(panel().hidden,true);
  ui.update(state);assert.equal(panel().hidden,false);assert.equal(box()!.checked,false);
 }finally{ui.dispose();}
});

