/** Public NodeView contract cases on actual exported code-block instances, separate from user-input probes. */
import { editorViewCtx } from '@milkdown/kit/core';
import type { NodeView } from '@milkdown/kit/prose/view';
import { EditorView as CodeView } from '@codemirror/view';
import { createScratchCrepe } from '../../scratch-editor-webview.js';
import { scratchMilkdownCodec } from '../../scratch-markdown-milkdown.js';
import { installFocusCandidate, explicitFocusCandidate, focusAudit } from './scratch-code-focus-candidate.js';
const frames=()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve)));
async function wait(check:()=>boolean){const end=performance.now()+8000;while(!check()){if(performance.now()>end)throw Error('Actual code view did not mount');await new Promise(resolve=>setTimeout(resolve,20));}}
async function run(){
 const rows:{name:string;passed:boolean;actual:unknown}[]=[];const field=document.createElement('input');field.style.cssText='position:fixed;right:0;top:0';document.body.append(field);
 for(const hook of [false,true])for(const invalid of ['duplicate','detached','source-mismatch']){
  const root=document.createElement('main');document.body.append(root);const fence='`'.repeat(3),source='# Policy\n\n'+fence+'text\nabcdef\n'+fence+'\n\nAfter.\n';const crepe=createScratchCrepe({root,defaultValue:source});
  let control:ReturnType<typeof installFocusCandidate>|undefined,facade:NodeView|undefined,originalNode:NodeView|undefined,delegateCalls=0,receiverOk=true,nonselectionResult=true;
  const check=(name:string,passed:unknown,actual:unknown=null)=>rows.push({name:`${hook?'present':'absent'}-${invalid}-${name}`,passed:Boolean(passed),actual});
  try{
   await crepe.create();const view=crepe.editor.action(ctx=>ctx.get(editorViewCtx)),codec=crepe.editor.action(scratchMilkdownCodec),before=view.state.doc;view.dom.tabIndex=0;
   const base=view.props.nodeViews?.['code_block'];if(!base)throw Error('Configured factory missing');
   view.setProps({nodeViews:{...view.props.nodeViews,code_block:(...args)=>{const node=base(...args);originalNode=node;if(hook)node.ignoreMutation=function(mutation){delegateCalls++;receiverOk&&=this===node;return mutation.type==='selection'?false:nonselectionResult;};return node;}}});
   control=installFocusCandidate(view,true);
   const adapted=view.props.nodeViews?.['code_block'];if(!adapted)throw Error('Adapted factory missing');
   view.setProps({nodeViews:{...view.props.nodeViews,code_block:(...args)=>{const node=adapted(...args);facade=node;return node;}}});
   root.scrollIntoView({block:'start'});await wait(()=>!!root.querySelector('.cm-editor'));await frames();
   const element=root.querySelector<HTMLElement>('.cm-editor'),cm=element?CodeView.findFromDOM(element):undefined;if(!cm||!facade?.ignoreMutation||!originalNode)throw Error('Actual public owner missing');
   cm.focus();cm.dispatch({selection:{anchor:2,head:1}});await frames();
   const call=()=>facade!.ignoreMutation!({type:'selection',target:cm.contentDOM});let count=delegateCalls;
   check('owned-text-inclusion',call()===true&&delegateCalls===count);
   field.focus();count=delegateCalls;check('foreign-focus-delegates-or-defaults',call()===false&&delegateCalls===count+(hook?1:0));
   // Real MutationRecord generated outside PM-owned DOM: pure callback delegation, no forged user input.
   const mutations=new MutationObserver(()=>{});mutations.observe(root,{attributes:true});root.dataset['probe']='one';const record=mutations.takeRecords()[0];mutations.disconnect();if(!record)throw Error('Mutation record missing');
   nonselectionResult=false;count=delegateCalls;check('nonselection-result-and-receiver',facade.ignoreMutation(record)===(hook?false:true)&&delegateCalls===count+(hook?1:0)&&receiverOk);nonselectionResult=true;
   if(invalid==='duplicate'){
    cm.focus();await frames();const duplicate=cm.dom.cloneNode(true);originalNode.dom.appendChild(duplicate);count=delegateCalls;check('duplicate-owner-declines-special-policy',call()===false&&delegateCalls===count+(hook?1:0));duplicate.parentNode?.removeChild(duplicate);
   }else{
    field.focus();if(invalid==='detached')cm.dom.remove();else cm.dispatch({changes:{from:0,to:cm.state.doc.length,insert:'mismatched inner source'}});
    let entered=false,refused=false;try{explicitFocusCandidate(view,true,()=>{entered=true;view.focus();});}catch{refused=true;}
    check('invalid-owner-refuses-before-focus',refused&&!entered&&document.activeElement===field,{refused,entered,active:document.activeElement?.className});
   }
   check('callback-contract-preserves-model-and-source',view.state.doc===before&&codec.serialize(view.state.doc)===source&&receiverOk);
  }catch(error){check('structural-error',false,String(error));}
  finally{try{await crepe.destroy();}catch(error){check('destroy-error',false,String(error));}try{control?.dispose();}catch(error){check('dispose-error',false,String(error));}root.remove();}
 }
 rows.push({name:'all-registered-nodeviews-destroyed',passed:focusAudit.created===focusAudit.destroyed,actual:structuredClone(focusAudit)});
 return{passed:rows.every(row=>row.passed),rows,scope:'Direct public callback and malformed-owner contract tests on real exported instances; not claimed as trusted user-input or native history coverage.'};
}
void run().then(result=>{const output=document.createElement('pre');output.id='scratch-result';output.textContent=JSON.stringify(result);document.body.append(output);});
