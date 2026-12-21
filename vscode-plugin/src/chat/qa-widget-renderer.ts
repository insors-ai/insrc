/** Private S002 native DOM renderer. Emitted into the existing nonce script;
 * trusted host projections enter here, never agent-authored HTML. No runtime imports. */
import type { QaAnswer, QaOutcome } from '../../../src/shared/chat-qa.js';
import type { QaProjection } from './qa-widget-protocol.js';
export interface QaRendererCallbacks {
  edit(questionId: string, answer: QaAnswer | null, activeQuestionId: string): void;
  navigate(questionId: string): void;
  resolve(kind: QaOutcome['kind'], feedback?: string): void;
  composition(questionId: string, active: boolean): void;
  retry(): void;
  reload(): void;
}
export interface QaRenderer {
  update(projection: QaProjection, answers?: readonly QaAnswer[], activeQuestionId?: string, frozen?: boolean, unsettled?: boolean): void;
  dispose(): void;
}
export const QA_WIDGET_STYLE = `
.insrc-qa { border:1px solid var(--vscode-panel-border); padding:12px; color:var(--vscode-foreground); min-width:0; font-family:var(--vscode-font-family,system-ui); font-size:var(--vscode-font-size,13px); }
.insrc-qa p,.insrc-qa pre { white-space:pre-wrap; overflow-wrap:anywhere; font:inherit; }
.insrc-qa h3 { font-size:1em; margin:0 0 8px; }
.insrc-qa [role=tablist] { display:flex; gap:4px; overflow-x:auto; margin:8px 0; }
.insrc-qa [role=tab] { flex-shrink:0; border:1px solid var(--vscode-panel-border); color:inherit; background:transparent; padding:6px; max-width:18em; overflow:hidden; text-overflow:ellipsis; white-space:nowrap; }
.insrc-qa [role=tab][aria-selected=true] { border-bottom:2px solid var(--vscode-focusBorder); }
.insrc-qa fieldset { border:0; padding:0; margin:8px 0; min-width:0; }
.insrc-qa label { display:block; padding:4px 0; overflow-wrap:anywhere; }
.insrc-qa textarea { display:block; box-sizing:border-box; width:100%; min-height:64px; resize:vertical; font:inherit; color:var(--vscode-input-foreground); background:var(--vscode-input-background); border:1px solid var(--vscode-input-border,var(--vscode-panel-border)); }
.insrc-qa textarea::placeholder { color:var(--vscode-input-placeholderForeground,var(--vscode-descriptionForeground)); opacity:1; }
.insrc-qa input { accent-color:var(--vscode-focusBorder); }
.insrc-qa [hidden] { display:none !important; }
.insrc-qa .qa-actions { display:flex; justify-content:flex-end; gap:8px; margin-top:8px; position:sticky; bottom:0; background:var(--vscode-editor-background); }
.insrc-qa .qa-icon { display:inline-flex; align-items:center; justify-content:center; width:30px; height:30px; padding:5px; border:1px solid var(--vscode-button-border,transparent); color:var(--vscode-icon-foreground,var(--vscode-foreground)); background:var(--vscode-toolbar-hoverBackground,transparent); }
.insrc-qa button:disabled { opacity:.5; }
.insrc-qa :focus-visible { outline:1px solid var(--vscode-focusBorder); outline-offset:2px; }
.insrc-qa .qa-error { color:var(--vscode-errorForeground); white-space:pre-wrap; }
.insrc-qa .qa-status { color:var(--vscode-descriptionForeground); margin-top:8px; }
`;
/** Literal JS avoids transpiler-injected helpers in function.toString(). */
export function qaWidgetRendererSource(): string { return String.raw`function(document, root, initial, callbacks) {
  var serial = (document.__insrcQaSerial || 0) + 1; document.__insrcQaSerial = serial;
  var prefix = 'insrc-qa-' + serial + '-', projection, answers = [], active, frozen = false, disposed = false;
  var nodes = new Map(), tabs = new Map(), lastFocusIssue='', feedbackOpen=false, request = initial.record.request;
  var widget = el('section', root); widget.className = 'insrc-qa'; widget.setAttribute('aria-label', request.title);
  el('h3', widget, request.title); if (request.description) el('p', widget, request.description);
  var tablist = request.questions.length > 1 ? el('div', widget) : null;
  if (tablist) { tablist.setAttribute('role', 'tablist'); tablist.setAttribute('aria-label', request.title + ' questions'); }
  var body = el('div', widget), summary = el('div', widget), terminalFeedback = el('textarea', widget);
  terminalFeedback.setAttribute('aria-label', 'Optional feedback for Reject or Cancel');terminalFeedback.setAttribute('placeholder','Optional feedback for Reject or Cancel');
  var status = el('div', widget); status.className = 'qa-status'; status.setAttribute('role', 'status'); status.setAttribute('aria-live', 'polite');
  var groupError = el('div', widget); groupError.className = 'qa-error'; groupError.setAttribute('role', 'alert');
  var actions = el('div', widget); actions.className = 'qa-actions';
  var feedbackToggle = icon('Optional feedback', 'M2 2h12v9H6l-4 3z', function(){feedbackOpen=!feedbackOpen;terminalFeedback.hidden=!feedbackOpen;feedbackToggle.setAttribute('aria-expanded',String(feedbackOpen));if(feedbackOpen)terminalFeedback.focus();});
  feedbackToggle.setAttribute('aria-expanded','false');
  var submit = icon('Submit group', 'M3 8l3 3 7-7', function(){ resolve('submitted'); });
  var reject = icon('Reject group', 'M4 4l8 8M12 4l-8 8', function(){ resolve('rejected'); });
  var cancel = icon('Cancel group', 'M4 4h8v8H4z', function(){ resolve('cancelled'); });
  var retry = icon('Retry saving', 'M12 5a5 5 0 1 0 1 5M12 1v4H8', function(){ callbacks.retry(); });
  var reload = icon('Reload authoritative answers', 'M2 5h9L8 2M14 11H5l3 3', function(){ callbacks.reload(); });
  function el(tag, parent, text) { var n = document.createElement(tag); if (text !== undefined) n.textContent = text; if (parent) parent.appendChild(n); return n; }
  function icon(label, path, action) {
    var b = el('button', actions); b.type = 'button'; b.className = 'qa-icon'; b.setAttribute('aria-label', label); b.setAttribute('title', label);
    var svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg'); svg.setAttribute('width','16'); svg.setAttribute('height','16'); svg.setAttribute('viewBox','0 0 16 16'); svg.setAttribute('aria-hidden','true');
    var p = document.createElementNS('http://www.w3.org/2000/svg','path'); p.setAttribute('d',path); p.setAttribute('stroke','currentColor'); p.setAttribute('fill','none'); p.setAttribute('stroke-width','1.5'); svg.appendChild(p); b.appendChild(svg);
    b.addEventListener('click', function(){ if (!disposed && !b.disabled && !b.hidden) action(); }); return b;
  }
  function editable() { return !disposed && projection.editable && projection.record.phase === 'pending' && !frozen; }
  function unboundComment(){return request.questions.find(function(q){var n=nodes.get(q.id);return n.comment&&n.comment.value.trim()&&!answers.some(function(a){return a.questionId===q.id;});});}
  function resolve(kind) { if (!editable())return;if(kind==='submitted'){var q=unboundComment();if(q){active=q.id;paintTabs();var n=nodes.get(q.id);n.error.textContent='Choose an answer before submitting its comment, or clear the comment.';n.comment.setAttribute('aria-invalid','true');n.comment.focus();return;}}callbacks.resolve(kind, kind === 'submitted' || !terminalFeedback.value.trim() ? undefined : terminalFeedback.value); }
  function labelInput(parent, label, type, name) { var l = el('label', parent), i = el('input', l); i.type = type; i.name = name; el('span', l, label); return i; }
  function emit(q, n, compositionEnd) {
    if (disposed || !editable()&&!compositionEnd) return;
    var value;
    if (n.alternative && n.alternative.checked) value = {type:'alternative',text:n.alternativeText.value};
    else if (q.type === 'text') value = {type:'text',text:n.text.value};
    else if (q.type === 'multiple') value = {type:'multiple',optionIds:n.choices.filter(function(x){return x.input.checked;}).map(function(x){return x.value;})};
    else { var chosen = n.choices.find(function(x){return x.input.checked;}); if (chosen) value = q.type === 'boolean' ? {type:'boolean',value:chosen.value} : {type:'single',optionId:chosen.value}; }
    n.selection.hidden = !!(n.alternative && n.alternative.checked);
    if (n.alternativeText) n.alternativeText.hidden = !n.alternative.checked;
    if (n.comment) n.comment.hidden = !!(n.alternative && n.alternative.checked);
    callbacks.edit(q.id, value ? Object.assign({questionId:q.id,value:value}, n.comment && n.comment.value ? {comment:n.comment.value} : {}) : null, active);
  }
  request.questions.forEach(function(q, index){
    var id = prefix + index, panel = el('div', body); panel.id = id + '-panel'; panel.setAttribute('role', tablist ? 'tabpanel' : 'group');
    var heading = el('h3',panel,q.title + (q.required ? ' (required)' : ' (optional)')); heading.id=id+'-heading'; panel.setAttribute('aria-labelledby',heading.id);
    var prompt = el('p',panel,q.prompt); prompt.id=id+'-prompt';
    var field = el('fieldset',panel), legend = el('legend',field,'Answer'); field.setAttribute('aria-describedby',prompt.id);
    if(q.type==='multiple')el('p',field,'Select '+q.minSelections+' to '+q.maxSelections+' options.');
    var n = {panel:panel,field:field,selection:el('div',field),choices:[],error:el('div',panel),controls:[]};
    n.error.id=id+'-error'; n.error.className='qa-error'; n.error.setAttribute('role','alert');
    if (q.type === 'text') { n.text = el('textarea', n.selection); n.text.setAttribute('aria-label',q.title); n.controls.push(n.text); }
    else {
      var choices = q.type === 'boolean' ? [{id:true,label:'Yes'},{id:false,label:'No'}] : q.options;
      choices.forEach(function(o){ var i=labelInput(n.selection,o.label,q.type==='multiple'?'checkbox':'radio',id+'-answer'); n.choices.push({input:i,value:o.id}); n.controls.push(i); if (o.description) el('p',n.selection,o.description); });
    }
    if (q.type !== 'text' && q.feedback === 'comment') { var l=el('label',field,'Comment (optional)'); n.comment=el('textarea',l); n.controls.push(n.comment); }
    if (q.type !== 'text' && q.feedback === 'alternative') {
      var modes=el('fieldset',field); el('legend',modes,'Answer mode'); n.selectionMode=labelInput(modes,'Use selection','radio',id+'-mode'); n.alternative=labelInput(modes,'Alternative answer','radio',id+'-mode');
      n.selectionMode.checked=true; var l=el('label',field,'Alternative answer'); n.alternativeText=el('textarea',l); n.alternativeText.hidden=true; n.controls.push(n.selectionMode,n.alternative,n.alternativeText);
    }
    n.controls.forEach(function(i){ i.setAttribute('aria-describedby',prompt.id+' '+n.error.id); i.addEventListener(i.tagName.toLowerCase()==='textarea'?'input':'change',function(){emit(q,n);});
      if (i.tagName.toLowerCase()==='textarea') { i.addEventListener('compositionstart',function(){if(editable()) callbacks.composition(q.id,true);}); i.addEventListener('compositionend',function(){emit(q,n,true);callbacks.composition(q.id,false);}); }
    }); nodes.set(q.id,n);
    if (tablist) {
      var tab=el('button',tablist,q.title); tab.type='button'; tab.id=id+'-tab'; tab.setAttribute('role','tab'); tab.setAttribute('aria-controls',panel.id); panel.setAttribute('aria-labelledby',tab.id); tabs.set(q.id,tab);
      tab.addEventListener('click',function(){navigate(q.id,false);});
      tab.addEventListener('keydown',function(e){ var next=index; if(e.key==='ArrowRight')next=(index+1)%request.questions.length;else if(e.key==='ArrowLeft')next=(index+request.questions.length-1)%request.questions.length;else if(e.key==='Home')next=0;else if(e.key==='End')next=request.questions.length-1;else return;e.preventDefault();navigate(request.questions[next].id,true); });
    }
  });
  function navigate(id, focus) { if(disposed)return; active=id; paintTabs();if(focus && tabs.has(id))tabs.get(id).focus();if(projection.editable&&projection.record.phase==='pending')callbacks.navigate(id); }
  function paintTabs() { nodes.forEach(function(n,id){n.panel.hidden=id!==active;}); tabs.forEach(function(t,id){t.tabIndex=id===active?0:-1;t.setAttribute('aria-selected',String(id===active));var q=request.questions.find(function(q){return q.id===id;}),a=answers.find(function(a){return a.questionId===id;});var entered=!!a&&(a.value.type==='boolean'||a.value.type==='single'||a.value.type==='multiple'&&a.value.optionIds.length>0||(a.value.type==='text'||a.value.type==='alternative')&&!!a.value.text.trim());var state=projection.issues.some(function(i){return i.questionId===id;})?'Error':entered?'Answer entered':'Unanswered';t.setAttribute('aria-label',q.title+', '+(q.required?'required':'optional')+', '+state);}); }
  function valueText(q,a) { if(!a)return 'No answer';var v=a.value;if(v.type==='boolean')return v.value?'Yes':'No';if(v.type==='single')return (q.options.find(function(o){return o.id===v.optionId;})||{}).label||'Unknown option';if(v.type==='multiple')return q.options.filter(function(o){return v.optionIds.indexOf(o.id)>=0;}).map(function(o){return o.label;}).join(', ')||'No selection';return v.text; }
  function update(p, localAnswers, activeId, isFrozen, unsettled) {
    if(disposed)return; projection=p; answers=localAnswers||p.record.draft.answers; frozen=!!isFrozen;active=activeId||p.record.draft.activeQuestionId;
    if(!nodes.has(active))active=request.questions[0].id;
    var can=editable(); body.hidden=!p.editable||p.record.phase!=='pending'; if(tablist)tablist.hidden=body.hidden;
    terminalFeedback.hidden=body.hidden||!feedbackOpen;terminalFeedback.disabled=!can;feedbackToggle.hidden=body.hidden;feedbackToggle.disabled=!can;submit.hidden=reject.hidden=cancel.hidden=body.hidden;submit.disabled=reject.disabled=cancel.disabled=!can;
    retry.hidden=reload.hidden=body.hidden||p.saveState!=='error';retry.disabled=!p.editable||p.record.phase!=='pending';reload.disabled=retry.disabled||!!unsettled;submit.disabled=submit.disabled||p.saveState==='error';
    nodes.forEach(function(n,id){ var a=answers.find(function(x){return x.questionId===id;}); var v=a&&a.value;
      n.controls.forEach(function(i){i.disabled=!can;});
      if(!v||v.type!=='alternative')n.choices.forEach(function(c){c.input.checked=!!v&&((v.type==='boolean'&&c.value===v.value)||(v.type==='single'&&c.value===v.optionId)||(v.type==='multiple'&&v.optionIds.indexOf(c.value)>=0));});
      function setValue(i,value){if(i && i.value!==value)i.value=value;}
      if(n.text)setValue(n.text,v&&v.type==='text'?v.text:'');
      if(n.comment&&a)setValue(n.comment,a.comment||'');
      if(n.alternative){n.alternative.checked=!!v&&v.type==='alternative';n.selectionMode.checked=!n.alternative.checked;n.selection.hidden=n.alternative.checked;n.alternativeText.hidden=!n.alternative.checked;if(n.alternative.checked)setValue(n.alternativeText,v.text);}
      var issues=p.issues.filter(function(i){return i.questionId===id;});n.error.textContent=issues.map(function(i){return i.message;}).join('\n');n.controls.forEach(function(i){i.setAttribute('aria-invalid',String(issues.length>0));});
    });
    paintTabs(); groupError.textContent=p.issues.filter(function(i){return !i.questionId;}).map(function(i){return i.message;}).join('\n');
    var terminal=p.record.terminal, delivery=p.record.delivery;
    status.textContent=p.issues.some(function(i){return i.code==='snapshot-only';})?'Question snapshot — current state unavailable':terminal?'Outcome recorded'+(delivery&&delivery.state==='blocked'?' — delivery blocked':delivery&&delivery.state==='completed'?' — delivery completed':delivery&&delivery.state==='skipped'?' — delivery skipped by you':' — waiting for delivery'):p.record.phase==='blocked'?'Questions blocked':p.record.phase==='preparing'?'Preparing questions':p.saveState==='error'?'Save not confirmed — local edits retained':p.saveState==='saving'?'Saving in this session…':'Saved in this session';
    if(!body.hidden&&unboundComment())status.textContent='Comment retained in this view; choose an answer to save it.';
    summary.hidden=!body.hidden;
    if(body.hidden){summary.replaceChildren();if(terminal)el('p',summary,terminal.response.outcome.kind);var outcome=terminal&&terminal.response.outcome;
      if(outcome&&outcome.kind!=='submitted'){if(outcome.feedback)el('pre',summary,outcome.feedback);}else request.questions.forEach(function(q){el('h3',summary,q.title);var a=(outcome?outcome.answers:answers).find(function(a){return a.questionId===q.id;});el('pre',summary,valueText(q,a));if(a&&a.comment)el('pre',summary,a.comment);});
      if(delivery&&delivery.state==='blocked')el('p',summary,delivery.message);
    }
    var first=p.issues.find(function(i){return i.questionId&&nodes.has(i.questionId);});
    var focusIssue=first?JSON.stringify(first):'';if(first && focusIssue!==lastFocusIssue && p.saveState==='error' && can){active=first.questionId;paintTabs();var n=nodes.get(active);var focusControl=n.alternative&&n.alternative.checked?n.alternativeText:n.controls[0];if(focusControl)focusControl.focus();}lastFocusIssue=focusIssue;
  }
  update(initial);
  return {update:update,snapshot:function(){return {feedback:terminalFeedback.value,questions:request.questions.map(function(q){var n=nodes.get(q.id);return {questionId:q.id,text:n.text&&n.text.value,comment:n.comment&&n.comment.value,alternative:n.alternativeText&&n.alternativeText.value};})};},dispose:function(){disposed=true;widget.remove();}};
}`; }
