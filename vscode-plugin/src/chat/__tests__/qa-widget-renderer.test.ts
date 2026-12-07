import { test } from 'node:test';
import assert from 'node:assert/strict';
import { qaWidgetRendererSource, QA_WIDGET_STYLE } from '../qa-widget-renderer.js';
import type { QaRenderer, QaRendererCallbacks } from '../qa-widget-renderer.js';
import type { QaProjection } from '../qa-widget-protocol.js';
import type { QaQuestion, QaAnswer } from '../../../../src/shared/chat-qa.js';
import { QaTestDocument, walk, text } from './qa-widget-dom-fixture.js';
function projection(questions:readonly QaQuestion[]):QaProjection {
  const identity={repoKey:'repo',sessionId:'session',originTurnId:'turn',requestId:'request',requestHash:'a'.repeat(64)};
  return {target:{...identity,viewGeneration:1},editable:true,saveState:'saved',issues:[],record:{identity,revision:1,phase:'pending',request:{version:1,id:'request',title:'Questions',questions},draft:{answers:[],activeQuestionId:questions[0]!.id}}};
}
const options=[{id:'a',label:'Alpha'},{id:'b',label:'Beta',description:'second'}];
function questions():QaQuestion[]{const out:QaQuestion[]=[];for(const required of [true,false])for(const type of ['boolean','single','multiple','text'] as const)for(const feedback of type==='text'?['none'] as const:['none','comment','alternative'] as const){const base={id:'q'+out.length,title:'Title '+out.length,prompt:'Prompt',required};out.push(type==='text'?{...base,type}:type==='boolean'?{...base,type,feedback}:type==='single'?{...base,type,feedback,options}:{...base,type,feedback,options,minSelections:1,maxSelections:2});}return out;}
function fixture(p:QaProjection){const doc=new QaTestDocument(),edits:any[]=[],navigations:string[]=[],resolutions:any[]=[];const callbacks:QaRendererCallbacks={edit(...a){edits.push(a);},navigate(id){navigations.push(id);},resolve(...a){resolutions.push(a);},composition(){},retry(){},reload(){}};const factory=eval('('+qaWidgetRendererSource()+')');const renderer=factory(doc,doc.root,p,callbacks) as QaRenderer;return {doc,renderer,edits,navigations,resolutions,all:()=>walk(doc.root)};}
test('native QA controls cover all configurations and immutable terminal summaries',()=>{
 const qs=questions();assert.equal(qs.length,20);const p=projection(qs),f=fixture(p);
 assert.equal(f.all().filter(n=>n.attrs.role==='tab').length,20);assert.match(text(f.doc.root),/Select 1 to 2 options/);
 assert.equal(f.all().filter(n=>n.tagName==='INPUT'&&n.name.endsWith('-answer')&&n.checked).length,0);
 for(const [index,q] of qs.entries()){
  const panel=f.all().find(n=>n.id.endsWith(index+'-panel'))!;const controls=walk(panel);const selection=controls.filter(n=>n.tagName==='INPUT'&&n.name.endsWith('-answer'));
  assert.equal(selection.length,q.type==='text'?0:2);assert.ok(controls.some(n=>n.tagName==='TEXTAREA')=== (q.type==='text'||q.feedback!=='none'));
  if(q.type==='text'){const t=controls.find(n=>n.tagName==='TEXTAREA')!;t.value='line one\nline two';t.fire('input');assert.deepEqual(f.edits.at(-1)[1],{questionId:q.id,value:{type:'text',text:t.value}});}
  else {selection[1]!.click();assert.deepEqual(f.edits.at(-1)[1].value,q.type==='boolean'?{type:'boolean',value:false}:q.type==='single'?{type:'single',optionId:'b'}:{type:'multiple',optionIds:['b']});
   if(q.feedback==='comment'){const t=controls.find(n=>n.tagName==='TEXTAREA')!;t.value='comment';t.fire('input');assert.equal(f.edits.at(-1)[1].comment,'comment');}
   if(q.feedback==='alternative'){const mode=controls.filter(n=>n.name.endsWith('-mode'))[1]!;mode.click();const t=controls.find(n=>n.tagName==='TEXTAREA')!;t.value='Different';t.fire('input');assert.deepEqual(f.edits.at(-1)[1],{questionId:q.id,value:{type:'alternative',text:'Different'}});}
  }
 }
 const answer:QaAnswer={questionId:qs[0]!.id,value:{type:'boolean',value:false}};
 for(const phase of ['preparing','blocked','pending','resolved'] as const){const terminal=phase==='resolved'?{resolutionId:'r',at:'now',response:{version:1 as const,resolutionId:'r',requestId:'request',requestHash:'a'.repeat(64),outcome:{kind:'submitted' as const,answers:[answer],omittedQuestionIds:[]}}}:undefined;f.renderer.update({...p,editable:false,record:{...p.record,phase,draft:{...p.record.draft,answers:[answer]},...(terminal?{terminal,delivery:{state:'ready' as const,resolutionId:'r'}}:{})}});assert.ok(f.all().filter(n=>n.tagName==='BUTTON'&&n.className==='qa-icon').every(n=>n.hidden&&n.disabled));assert.match(text(f.doc.root),/No/);}
 for(const kind of ['rejected','cancelled'] as const){f.renderer.update({...p,editable:false,record:{...p.record,phase:'resolved',terminal:{resolutionId:'r',at:'now',response:{version:1,resolutionId:'r',requestId:'request',requestHash:'a'.repeat(64),outcome:{kind,feedback:'Explicit feedback'}}},delivery:{state:'blocked',resolutionId:'r',reason:'failed',message:'Delivery unavailable'}}});assert.match(text(f.doc.root),new RegExp(kind));assert.match(text(f.doc.root),/Explicit feedback/);assert.match(text(f.doc.root),/delivery blocked/);}
 const single=fixture(projection([qs[0]!]));assert.equal(single.all().filter(n=>n.attrs.role==='tablist').length,0);
});
test('labelled tabs icon actions and escaped text preserve keyboard and theme semantics',()=>{
 const qs=questions().slice(0,3).map(q=>({...q,title:'<img onerror=bad()>',prompt:'<script>bad()</script>'})),p=projection(qs),f=fixture(p);
 assert.match(text(f.doc.root),/<script>bad\(\)<\/script>/);assert.ok(!f.all().some(n=>['SCRIPT','IMG'].includes(n.tagName)));
 const tabs=f.all().filter(n=>n.attrs.role==='tab');assert.match(tabs[0]!.attrs['aria-label']!,/required, Unanswered/);assert.equal(tabs[0]!.tabIndex,0);tabs[0]!.fire('keydown',{key:'End'});assert.equal(f.doc.activeElement,tabs[2]);assert.equal(tabs[2]!.attrs['aria-selected'],'true');assert.equal(f.navigations.at(-1),qs[2]!.id);tabs[2]!.fire('keydown',{key:'ArrowRight'});assert.equal(f.doc.activeElement,tabs[0]);
 const icons=f.all().filter(n=>n.className==='qa-icon');for(const icon of icons){assert.ok(icon.attrs['aria-label']);assert.equal(icon.attrs.title,icon.attrs['aria-label']);assert.equal(icon.textContent,'');assert.equal(walk(icon).find(n=>n.tagName==='PATH')!.attrs.stroke,'currentColor');}
 const ids=f.all().filter(n=>n.id).map(n=>n.id);assert.equal(new Set(ids).size,ids.length);const secondRoot=f.doc.createElement('div');f.doc.root.appendChild(secondRoot);const second=eval('('+qaWidgetRendererSource()+')')(f.doc,secondRoot,p,{edit(){},navigate(){},resolve(){},composition(){},retry(){},reload(){}});const combined=f.all().filter(n=>n.id).map(n=>n.id);assert.equal(new Set(combined).size,combined.length);second.dispose();secondRoot.remove();
 f.renderer.update({...p,saveState:'error',issues:[{questionId:qs[1]!.id,property:'answer',code:'missing-required',message:'Required answer'}]});assert.equal(f.doc.activeElement?.attrs['aria-invalid'],'true');assert.equal(tabs[1]!.attrs['aria-selected'],'true');assert.match(text(f.doc.root),/Required answer/);
 const altAnswer:QaAnswer={questionId:qs[2]!.id,value:{type:'alternative',text:''}};f.renderer.update({...p,saveState:'error',record:{...p.record,draft:{...p.record.draft,answers:[altAnswer]}},issues:[{questionId:qs[2]!.id,property:'answer',code:'invalid-answer',message:'Alternative is blank'}]});const altPanel=f.all().find(n=>n.id.endsWith('2-panel'))!;const altText=walk(altPanel).find(n=>n.tagName==='TEXTAREA')!;assert.equal(f.doc.activeElement,altText);assert.equal(altText.hidden,false);assert.equal(altPanel.hidden,false);
 const input=f.all().find(n=>n.tagName==='INPUT')!;input.fire('keydown',{key:'Enter'});input.fire('blur');assert.equal(f.resolutions.length,0);
 icons.find(n=>n.attrs.title==='Reject group')!.click();assert.deepEqual(f.resolutions,[['rejected',undefined]]);const feedback=f.all().find(n=>n.attrs['aria-label']==='Optional feedback for Reject or Cancel')!;assert.equal(feedback.hidden,true);icons.find(n=>n.attrs.title==='Optional feedback')!.click();assert.equal(feedback.hidden,false);assert.equal(f.doc.activeElement,feedback);feedback.value='Please revise';icons.find(n=>n.attrs.title==='Cancel group')!.click();assert.deepEqual(f.resolutions.at(-1),['cancelled','Please revise']);
 assert.match(QA_WIDGET_STYLE,/--vscode-input-background/);assert.match(QA_WIDGET_STYLE,/--vscode-focusBorder/);assert.doesNotMatch(qaWidgetRendererSource(),/innerHTML|eval\(|new Function|https:\/\//);
 f.renderer.dispose();assert.equal(f.doc.root.children.length,0);
});
