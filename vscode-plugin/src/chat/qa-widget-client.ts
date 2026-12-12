/** Browser-only optimistic state around the native renderer. No canonical state authority. */
import { qaWidgetRendererSource } from './qa-widget-renderer.js';
import type { QaHostMessage } from './qa-widget-protocol.js';
export interface QaWidgetClient { snapshot(): unknown; receive(message: QaHostMessage): void; dispose(): void }
export function qaWidgetClientSource(): string { return String.raw`function(document, root, initial, post, options) {
  var renderFactory = (${qaWidgetRendererSource()});
  var readOnly=initial.record.phase==='pending'&&!initial.editable,terminalLatched=!!initial.record.terminal;
  var base=initial, target=initial.target, active=initial.record.draft.activeQuestionId, sequence=0, dirty=new Map(), composing=new Set();
  var flight=null, failed=null, intent=null, blocked=false, disposed=false, timer=null, scheduled=null, errorIssues=[], renderer;
  var retryMs=options&&options.retryMs||2000;
  if(!Number.isSafeInteger(retryMs)||retryMs<1||retryMs>30000)throw new Error('Invalid QA retry timeout.');
  function copy(v){return JSON.parse(JSON.stringify(v));}
  function same(t){return t&&['repoKey','sessionId','originTurnId','requestId','requestHash','viewGeneration'].every(function(k){return t[k]===target[k];});}
  function live(){return !disposed&&base.editable&&base.record.phase==='pending';}
  function clearTimer(){if(timer!==null){clearTimeout(timer);timer=null;}}
  function answers(){return base.record.request.questions.map(function(q){var d=dirty.get(q.id);return d?d.answer:base.record.draft.answers.find(function(a){return a.questionId===q.id;});}).filter(Boolean);}
  function paint(){if(disposed)return;var p=Object.assign({},base,{saveState:blocked?'error':live()&&(flight||dirty.size||intent)?'saving':base.saveState,issues:errorIssues.length?errorIssues:base.issues});renderer.update(p,answers(),active,!!intent,!!flight);}
  function error(message){blocked=true;errorIssues=[{property:'',code:'transport',message:message||'Save not confirmed. Your local edits are retained; retry or reload authoritative answers.'}];paint();}
  function arm(){clearTimer();timer=setTimeout(function(){timer=null;if(!flight||disposed)return;if(flight.retries<1){flight.retries++;transmit();}else error();},retryMs);}
  function transmit(){if(!flight||disposed)return;var command=copy(flight.command);arm();try{post(command);}catch{error();}}
  function start(command,captured){flight={command:copy(command),captured:captured,retries:0,ack:null,intent:intent};failed=null;transmit();paint();}
  function editedAfterValidation(){if(failed&&failed.validation){failed=null;intent=null;blocked=false;errorIssues=[];base=Object.assign({},base,{saveState:'saved',issues:[]});}}
  function schedule(){if(disposed||scheduled!==null)return;scheduled=setTimeout(function(){scheduled=null;pump();},0);}
  function pump(){
    if(!live()||flight||blocked||composing.size)return;
    if(intent&&intent.kind!=='submitted'){start({type:'qa-resolve',target:target,expectedRevision:base.record.revision,resolutionId:intent.resolutionId,outcome:intent.outcome},null);return;}
    var entry=dirty.entries().next().value;
    if(entry){var id=entry[0],d=entry[1];start({type:'qa-draft',target:target,expectedRevision:base.record.revision,editId:crypto.randomUUID(),questionId:id,answer:d.answer,activeQuestionId:active},{id:id,sequence:d.sequence});return;}
    if(intent)start({type:'qa-resolve',target:target,expectedRevision:base.record.revision,resolutionId:intent.resolutionId,outcome:intent.outcome},null);
    else paint();
  }
  function acknowledged(){
    if(!flight||flight.command.type!=='qa-draft'||!flight.ack)return;
    if(flight.ack.savedRevision<base.record.revision){clearTimer();failed=flight;flight=null;if(intent&&intent.kind!=='submitted'){failed=null;blocked=false;errorIssues=[];paint();schedule();return;}intent=null;error('Answers changed in another view. Reload authoritative answers to continue.');return;}
    if(flight.ack.savedRevision!==base.record.revision)return;
    var d=dirty.get(flight.captured.id);if(d&&d.sequence===flight.captured.sequence)dirty.delete(flight.captured.id);
    clearTimer();flight=null;blocked=false;errorIssues=[];paint();schedule();
  }
  var callbacks={
    edit:function(id,answer,activeId){if(!live()||intent&&!composing.has(id)||!base.record.request.questions.some(function(q){return q.id===id;}))return;
      active=activeId;dirty.set(id,{sequence:++sequence,answer:answer?copy(answer):null});editedAfterValidation();paint();schedule();},
    navigate:function(id){if(!live())return;active=id;if(intent){paint();return;}var d=dirty.get(id),answer=d?d.answer:base.record.draft.answers.find(function(a){return a.questionId===id;});dirty.set(id,{sequence:++sequence,answer:answer?copy(answer):null});paint();schedule();},
    composition:function(id,on){if(disposed)return;if(on)composing.add(id);else{composing.delete(id);if(!composing.size&&intent&&intent.outcome===null)intent.outcome={kind:'submitted',answers:copy(answers()),omittedQuestionIds:[]};paint();schedule();}},
    resolve:function(kind,feedback){if(!live()||intent||kind==='submitted'&&blocked)return;
      var outcome=kind==='submitted'?(composing.size?null:{kind:kind,answers:copy(answers()),omittedQuestionIds:[]}):Object.assign({kind:kind},feedback?{feedback:feedback}:{});
      intent={kind:kind,outcome:outcome,resolutionId:crypto.randomUUID()};
      // A declined group fences unsent edits. Keep the overlay for recovery, but
      // never flush it before Reject/Cancel or require draft completeness.
      if(kind!=='submitted'){blocked=false;errorIssues=[];}
      paint();schedule();},
    retry:function(){if(!live())return;blocked=false;errorIssues=[];
      if(flight){flight.retries=0;transmit();paint();}
      else if(failed){flight=failed;intent=failed.intent;failed=null;flight.retries=0;transmit();paint();}
      else{paint();schedule();}},
    reload:function(){if(!live()||flight)return;clearTimer();dirty.clear();composing.clear();intent=null;failed=null;blocked=false;errorIssues=[];base=Object.assign({},base,{saveState:'saved',issues:[]});active=base.record.draft.activeQuestionId;
      // Explicit recovery is the one operation allowed to discard inactive mode buffers.
      renderer.dispose();renderer=renderFactory(document,root,base,callbacks);paint();}
  };
  renderer=renderFactory(document,root,base,callbacks);
  function receive(message){
    if(disposed||!message)return;
    if(message.type==='qa-ack'){
      if(!same(message.target)||!flight||flight.command.type!=='qa-draft'||message.editId!==flight.command.editId||message.savedRevision!==flight.command.expectedRevision+1)return;
      flight.ack=copy(message);acknowledged();return;
    }
    if(message.type!=='qa-state'||!same(message.projection.target))return;
    var p=message.projection;if(terminalLatched&&p.record.phase==='pending')return;if(p.record.terminal)terminalLatched=true;if(!Number.isSafeInteger(p.record.revision)||p.record.revision<base.record.revision)return;
    // Capability refusals last for this view. Older equal-revision saved states
    // cannot reopen it or replace the refusal with a false Saved status.
    if(readOnly&&p.record.phase==='pending'&&p.editable)return;
    if(p.record.phase==='pending'&&!p.editable)readOnly=true;
    base=p;
    if(!live()){clearTimer();flight=null;failed=null;intent=null;blocked=false;errorIssues=[];composing.clear();paint();return;}
    if(p.saveState==='error'){
      blocked=true;errorIssues=p.issues;
      var uncertain=p.issues.some(function(i){return i.code==='storage'||i.code==='transport'||i.code==='busy';});
      if(flight&&!uncertain){clearTimer();failed=flight;flight=null;
        if(intent&&intent.kind!=='submitted'&&failed.command.type==='qa-draft'){failed=null;blocked=false;errorIssues=[];paint();schedule();return;}
        failed.validation=p.issues.length>0&&!p.issues.some(function(i){return ['stale','storage','storage-refused','transport','busy','not-owner','unsupported'].indexOf(i.code)>=0;});if(failed.validation&&failed.command.type==='qa-draft'){var newer=dirty.get(failed.captured.id);if(newer&&newer.sequence>failed.captured.sequence){failed=null;blocked=false;errorIssues=[];base=Object.assign({},base,{saveState:'saved',issues:[]});paint();schedule();return;}}
        failed.intent=intent;intent=null;
      }
      paint();return;
    }
    if(flight&&flight.command.type==='qa-resolve'){
      // Only an immutable terminal state confirms a resolve, never a pending state.
      paint();return;
    }
    acknowledged();paint();
  }
  return {snapshot:function(){return {target:target,record:copy(base.record),snapshotOnly:base.issues.some(function(issue){return issue.code==='snapshot-only';}),localAnswers:copy(answers()),activeQuestionId:active,unsaved:!!(dirty.size||flight||failed||intent),buffers:renderer.snapshot()};},receive:receive,dispose:function(){if(disposed)return;disposed=true;clearTimer();if(scheduled!==null)clearTimeout(scheduled);dirty.clear();composing.clear();flight=null;failed=null;intent=null;renderer.dispose();}};
}`; }
