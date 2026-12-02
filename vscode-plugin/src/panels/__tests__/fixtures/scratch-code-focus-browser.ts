/** Fixed small configured-runtime compatibility probe, not release integration. */
import { createScratchCrepe } from '../../scratch-editor-webview.js';
import { editorViewCtx } from '@milkdown/kit/core';
import { NodeSelection, TextSelection } from '@milkdown/kit/prose/state';
import { scratchMilkdownCodec } from '../../scratch-markdown-milkdown.js';
import { EditorView as CodeView } from '@codemirror/view';
import { installFocusCandidate, explicitFocusCandidate, focusAudit } from './scratch-code-focus-candidate.js';
const ensure = (ok: unknown, message: string) => { if (!ok) throw Error(message); };
async function run() {
  const root = document.createElement('main'), field = document.createElement('input'); root.className='scratch-pane'; document.body.append(field,root);
  const source='# Focus\n\nBefore paragraph.\n\n```javascript\nfunction demo() { return 1; }\n```\n\nAfter paragraph.\n';
  const crepe=createScratchCrepe({root,defaultValue:source});crepe.setReadonly(true);await crepe.create();
  const view=crepe.editor.action(ctx=>ctx.get(editorViewCtx)),codec=crepe.editor.action(scratchMilkdownCodec);
  view.dom.tabIndex=0;
  const original=codec.serialize(view.state.doc),initialDoc=view.state.doc;
  const fixtureGlobal=globalThis as typeof globalThis & { __scratchCodeFocusMode?: boolean };
  const enabled=fixtureGlobal.__scratchCodeFocusMode===true;
  const control=installFocusCandidate(view,enabled);
  let codePosition=-1,paragraphPosition=-1;view.state.doc.forEach((node,pos)=>{if(node.type.name==='code_block')codePosition=pos;if(node.type.name==='paragraph'&&paragraphPosition<0)paragraphPosition=pos;});
  ensure(codePosition>=0&&paragraphPosition>=0,'Configured source nodes exist');
  // Public selection operations are intentional fixture setup, not diagnostic
  // focus repair. No source-changing transaction or artificial input is sent.
  document.body.dataset['focusProbeReady']='true';
  const readyDeadline=Date.now()+5000;while(!root.querySelector('.cm-editor')&&Date.now()<readyDeadline)await new Promise(resolve=>setTimeout(resolve,20));
  ensure(!!root.querySelector('.cm-editor'),'Trusted pointer initialized the actual lazy CodeMirror');
  control.explicit(true,()=>{view.dispatch(view.state.tr.setSelection(TextSelection.create(view.state.doc,codePosition+2)));view.focus();});
  await new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve)));
  ensure(!!root.querySelector('.cm-editor'),'Actual lazy CodeMirror mounted; '+JSON.stringify({audit:focusAudit,active:document.activeElement?.outerHTML.slice(0,200),selection:view.state.selection.toJSON(),html:root.innerHTML.slice(0,1500)}));
  const selection=view.state.selection.toJSON();field.focus();const blockedBefore=focusAudit.blocked;
  view.updateState(view.state);ensure(document.activeElement===field,'Public current-state synchronization keeps sibling field focus');
  ensure(view.state.doc===initialDoc&&codec.serialize(view.state.doc)===original,'No source or document mutation');
  ensure(JSON.stringify(view.state.selection.toJSON())===JSON.stringify(selection),'Model selection preserved');
  if(enabled){control.explicit(false,()=>view.focus());ensure(document.activeElement===field,'Refused intentional scope cannot acquire focus');}
  explicitFocusCandidate(view,true,()=>view.focus());ensure(root.contains(document.activeElement),'Explicit public return reaches editor');
  ensure(JSON.stringify(view.state.selection.toJSON())===JSON.stringify(selection),'Explicit return retains current model selection');
  const cmElement=root.querySelector<HTMLElement>('.cm-editor');
  const cm=cmElement?CodeView.findFromDOM(cmElement):undefined;
  ensure(!!cm,'Actual public CM view found');
  const innerReturn={model:view.state.selection.toJSON(),inner:cm!.state.selection.toJSON(),active:document.activeElement?.className,audit:{...focusAudit}};
  ensure(!enabled || (cm!.state.selection.main.anchor===view.state.selection.anchor-codePosition-1 && cm!.state.selection.main.head===view.state.selection.head-codePosition-1),'Current inner selection on explicit text return: '+JSON.stringify(innerReturn));
  const nodeSnapshots: unknown[]=[];
  const snapshot=(phase: string)=>({phase,selection:view.state.selection.toJSON(),selected:!!root.querySelector('.milkdown-code-block.selected'),active:document.activeElement?.className,calls:{...focusAudit.calls}});
  nodeSnapshots.push(snapshot('before'));
  control.explicit(true,()=>view.dispatch(view.state.tr.setSelection(NodeSelection.create(view.state.doc,codePosition))));
  nodeSnapshots.push(snapshot('immediate'));
  await Promise.resolve();
  const selectedMicrotask=snapshot('microtask');nodeSnapshots.push(selectedMicrotask);
  await new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve)));
  nodeSnapshots.push(snapshot('two-frames'));
  const stylingMatchesSelection=()=>!!root.querySelector('.milkdown-code-block.selected')===(view.state.selection instanceof NodeSelection && view.state.selection.from===codePosition);
  ensure(stylingMatchesSelection(),'Styling matches the actual current selection after native CodeMirror transition');
  ensure((focusAudit.calls['selectNode']??0)>0,'Public selectNode adapter called');
  ensure(selectedMicrotask.selection.type!=='node'||selectedMicrotask.selected,'Selected styling present while node selection is current');
  control.explicit(true,()=>view.dispatch(view.state.tr.setSelection(TextSelection.create(view.state.doc,paragraphPosition+2))));
  await new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve)));
  ensure(!root.querySelector('.milkdown-code-block.selected'),'Public deselection styling retained');
  ensure((focusAudit.calls['deselectNode']??0)>0,'Original deselectNode callback forwarded');
  ensure(!enabled || focusAudit.originalSelects===0,'Adapted selection display never calls original selectNode');
  ensure(codec.serialize(view.state.doc)===original,'Source remains exact after selected-node cycle');
  // A background model synchronization must also preserve external focus when
  // its current selection changes to a whole code node. Do not repair focus
  // afterwards: retain the original callback behavior for the feasibility gate.
  field.focus();
  const backgroundBefore=snapshot('background-before');
  const requested=NodeSelection.create(view.state.doc,codePosition);
  view.dispatch(view.state.tr.setSelection(requested));
  const backgroundImmediate=snapshot('background-immediate');
  await new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve)));
  const backgroundAfter=snapshot('background-two-frames');
  const backgroundFocusPreserved=document.activeElement===field;
  const backgroundModelPreserved=view.state.selection===requested;
  const backgroundSelected=!!root.querySelector('.milkdown-code-block.selected');
  const causalPass=enabled?backgroundFocusPreserved&&backgroundModelPreserved&&backgroundSelected:!backgroundFocusPreserved&&!backgroundModelPreserved;
  const sourceUnchanged=codec.serialize(view.state.doc)===original;
  await crepe.destroy();control.dispose();ensure(focusAudit.created===focusAudit.destroyed,'Every wrapped NodeView destroyed exactly once');
  return {passed:causalPass,mode:enabled?'candidate':'baseline',baselineReproduced:!enabled&&causalPass,failure:causalPass?undefined:'Background selection focus/model compatibility failed',innerReturn,backgroundModelPreserved,backgroundSelected,nodeSnapshots,backgroundBefore,backgroundImmediate,backgroundAfter,backgroundFocusPreserved,sourceUnchanged,sourceBytes:new TextEncoder().encode(source).length,explicitTextReturnSelectionPreserved:true,nodeStyling:true,blockedDuringSiblingSync:focusAudit.blocked-blockedBefore,audit:focusAudit,scope:'Public configured-browser feasibility only; native causal baseline/candidate still mandatory.'};
}
void run().then(result=>{const p=document.createElement('pre');p.id='scratch-result';p.textContent=JSON.stringify(result);document.body.append(p);}).catch(error=>{const p=document.createElement('pre');p.id='scratch-error';p.textContent=String(error)+'\n'+error.stack;document.body.append(p);});
