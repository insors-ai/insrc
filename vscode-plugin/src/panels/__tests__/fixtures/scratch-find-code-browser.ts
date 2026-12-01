import {createScratchCrepe} from '../../scratch-editor-webview.js';
import {CrepeFeature} from '@milkdown/crepe';
import {editorViewCtx} from '@milkdown/kit/core';
import {$prose} from '@milkdown/kit/utils';
import {Plugin} from '@milkdown/kit/prose/state';
import {EditorView as CMView} from '@codemirror/view';
import {foldEffect,foldedRanges} from '@codemirror/language';
import {ScratchFindView} from '../../scratch-find-view.js';
import {projectScratchFind,mapScratchFindRange,SCRATCH_FIND} from '../../scratch-find.js';
import {ScratchFindIndex} from '../../scratch-find-worker.js';
import type {ScratchFindPresentation} from '../../scratch-find-client.js';
let stage='initialize';
const delay=(ms=16)=>new Promise<void>(resolve=>setTimeout(resolve,ms));
const wait=async(predicate:()=>boolean)=>{const until=performance.now()+4000;while(!predicate()){if(performance.now()>until)throw Error('Code qualification deadline: '+stage);await delay();}};
const navBottom=(root:HTMLElement)=>root.querySelector('nav')!.getBoundingClientRect().bottom;
const ensure=(value:unknown,message:string)=>{if(!value)throw Error(message);};
async function setup(id:string,installed=true,beforeReveal?: ConstructorParameters<typeof ScratchFindView>[0]['beforeReveal']){
  const root=document.createElement('main');root.className='scratch-pane';document.body.append(root);
  const nav=document.createElement('nav'),input=document.createElement('input');nav.append(input);root.append(nav);
  const surface=document.createElement('div');root.append(surface);
  let active:ScratchFindPresentation|undefined,reveals=0,failures=0,mutations=0;
  const layer=new ScratchFindView({root,beforeReveal,current:p=>p===active,canReveal:p=>p===active&&p.reveal,unavailable:()=>{failures++;active=undefined;},viewportChanged:()=>{},documentChanged:()=>{active=undefined;},revealed:()=>{reveals++;}});
  const text='start\nouter {\n inner {\n  release needle\n }\n}\nend';
  const source='# Code Find\n\n```text\n'+text+'\n```\n\n'+Array.from({length:80},(_,i)=>`Padding paragraph ${i}.`).join('\n\n')+'\n\n```text\nlazy release needle\n```\n\n'+Array.from({length:80},(_,i)=>`More padding ${i}.`).join('\n\n')+'\n\n```text\nstale release needle\n```\n\n```latex\n\\text{release}\n```\n';
  const editor=createScratchCrepe({root:surface,defaultValue:source,featureConfigs:{[CrepeFeature.CodeMirror]:{extensions:installed?layer.code.extensions:[]}}});
  editor.editor.use($prose(()=>layer.plugin));editor.editor.use($prose(()=>new Plugin({filterTransaction:tr=>{if(tr.docChanged||tr.selectionSet||tr.steps.length)mutations++;return true;}})));
  await editor.create();mutations=0;const view=editor.editor.action(ctx=>ctx.get(editorViewCtx));
  const positions:number[]=[];view.state.doc.descendants((node,position)=>{if(node.type.spec.code){positions.push(position);return false;}return true;});
  const dom=(i:number)=>view.nodeDOM(positions[i]!) as HTMLElement;
  const cm=(i:number)=>{const element=dom(i).querySelector<HTMLElement>('.cm-editor');return element?CMView.findFromDOM(element):undefined;};
  const presentation=async(index:number)=>{const document=view.state.doc,projection=await projectScratchFind(document,{current:()=>view.state.doc===document});const matcher=new ScratchFindIndex(projection.text,'release');return {projection,reveal:true,result:{channel:SCRATCH_FIND.channel,kind:'result' as const,session:id,workerEpoch:1,docGeneration:1,queryGeneration:1,requestId:1,...matcher.window(0,projection.text.length,index)}};};
  return {root,input,editor,view,layer,text,positions,dom,cm,presentation,show:(p:ScratchFindPresentation|undefined)=>{active=p;layer.show(p);},reveals:()=>reveals,failures:()=>failures,mutations:()=>mutations,dispose:async()=>{layer.dispose();await editor.destroy();root.remove();}};
}
void(async()=>{
  const a=await setup('code_a');let b:Awaited<ReturnType<typeof setup>>|undefined;
  try{
    stage='initial CM';window.scrollTo(0,0);a.dom(0).scrollIntoView();await wait(()=>!!a.cm(0));a.input.focus();
    const originalDoc=a.view.state.doc,originalSelection=a.view.state.selection,originalMarkdown=a.editor.getMarkdown();
    const initiallyLazy=!a.cm(1)&&!a.cm(2);ensure(initiallyLazy,'Offscreen code views must genuinely be lazy');
    const modes=[];
    for(const locked of [true,false]){
      stage='mounted '+locked;a.editor.setReadonly(locked);const cm=a.cm(0)!;const doc=cm.state.doc,selection=cm.state.selection;
      const outer=a.text.indexOf('{')+1,inner=a.text.indexOf('{',outer)+1;
      cm.dispatch({effects:[foldEffect.of({from:outer,to:a.text.lastIndexOf('}')}),foldEffect.of({from:inner,to:a.text.indexOf('}',inner)})]});
      ensure(foldedRanges(cm.state).size===2,'Two real nested CM folds');
      const hidden=!cm.contentDOM.textContent?.includes('release');
      const before=a.reveals();a.show(await a.presentation(0));await wait(()=>a.reveals()>before||a.failures()>0);ensure(a.failures()===0,'Mounted reveal must succeed');
      modes.push({locked,readonly:cm.state.readOnly,hidden,folds:foldedRanges(cm.state).size,highlight:cm.contentDOM.querySelector('.scratch-find-current')?.textContent,visible:cm.contentDOM.querySelector('.scratch-find-current')!.getBoundingClientRect().top>=navBottom(a.root)&&cm.contentDOM.querySelector('.scratch-find-current')!.getBoundingClientRect().bottom<=innerHeight,
        sameDoc:cm.state.doc===doc,sameSelection:cm.state.selection.eq(selection),sameOuterDoc:a.view.state.doc===originalDoc,sameOuterSelection:a.view.state.selection===originalSelection,focus:document.activeElement===a.input});
    }
    stage='lazy';const count=(await a.presentation(1)).result.total,beforeLazy=a.reveals();a.show(await a.presentation(1));await wait(()=>a.reveals()>beforeLazy||a.failures()>0);ensure(a.failures()===0,'Lazy reveal must succeed');
    const lazy={initiallyLazy,count,highlight:a.cm(1)?.contentDOM.querySelector('.scratch-find-current')?.textContent,focus:document.activeElement===a.input};
    stage='preview';a.editor.setReadonly(true);const beforePreview=a.reveals();a.show(await a.presentation(3));await wait(()=>a.reveals()>beforePreview||a.failures()>0);ensure(a.failures()===0,'Locked preview source reveal');
    const preview={readonly:a.cm(3)?.state.readOnly,sourceVisible:!a.dom(3).querySelector('.codemirror-host.hidden'),highlight:a.cm(3)?.contentDOM.querySelector('.scratch-find-current')?.textContent,focus:document.activeElement===a.input};
    const beforeStale=a.reveals();a.show(await a.presentation(2));a.show(undefined);await delay(150);
    const stale=a.reveals()===beforeStale&&!a.root.querySelector('.scratch-find-current');
    // Foreign immutable Doc ownership must never paint a sibling pane.
    stage='sibling';b=await setup('code_b');const foreign=await a.presentation(0);b.show(foreign);const foreignRefused=!b.root.querySelector('.scratch-find-current');
    // Deliberately diverge inner presentation while its input is unfocused;
    // Find must fail before applying code-relative effects to the wrong text.
    stage='mismatch preparation';a.editor.setReadonly(false);a.dom(0).scrollIntoView();await wait(()=>!!a.cm(0));a.input.focus();const mismatch=await a.presentation(0),beforeMismatch=a.reveals();a.show(mismatch);await wait(()=>a.reveals()>beforeMismatch);const cm=a.cm(0)!;ensure(document.activeElement===a.input&&!cm.hasFocus,'Find reveal stole query focus before mismatch probe');
    cm.dispatch({changes:{from:0,to:cm.state.doc.length,insert:'diverged inner view'}});
    stage='mismatch refusal';ensure(a.view.state.doc===originalDoc,'Unfocused mismatch fixture changed PM source');const beforeFailure=a.failures();const targets=mapScratchFindRange(mismatch.projection,mismatch.result.current!)!.map(mark=>({...mark,current:true}));ensure(cm.state.doc.toString()!==a.view.state.doc.nodeAt(a.positions[0]!)!.textContent,'Fault injection must genuinely diverge inner text');a.layer.code.show(mismatch,targets);ensure(a.failures()>beforeFailure,'Mismatched code text must be refused synchronously');
    const mismatchRefused=!a.root.querySelector('.scratch-find-current')&&a.view.state.doc===originalDoc;
    const result={modes,lazy,preview,stale,foreignRefused,mismatchRefused,sameMarkdown:a.editor.getMarkdown()===originalMarkdown,sameDoc:a.view.state.doc===originalDoc,sameSelection:a.view.state.selection===originalSelection,mutations:a.mutations(),failures:a.failures()};
    // Reuse the already mounted first owner after recording the independent
    // mismatch invariants. Restore its injected inner divergence first.
    stage='passive source edit';
    cm.dispatch({changes:{from:0,to:cm.state.doc.length,insert:a.text}});
    const painted={...await a.presentation(0),reveal:false};a.show(painted);
    ensure(cm.contentDOM.querySelector('.scratch-find-current')?.textContent==='release','Paint code before source edit');
    const beforeReveal=a.reveals(),beforeFail=a.failures();
    a.view.dispatch(a.view.state.tr.insertText('x',a.positions[0]!+1));
    const retained=a.root.classList.contains('scratch-find-searching')&&cm.contentDOM.querySelector('.scratch-find-current')?.textContent==='release';
    await delay(150);
    ensure(retained&&a.reveals()===beforeReveal&&a.failures()===beforeFail,'Retain only mapped mounted code paint with reveal authority cancelled');
    a.show(undefined);ensure(!a.root.querySelector('.scratch-find-current')&&!a.root.classList.contains('scratch-find-searching'),'Closing clears passive code paint');
    // The day adapter consumes most of the same deadline; a deliberately
    // unregistered inner code view cannot obtain a second two-second budget.
    stage='shared day/code deadline';
    const timed=await setup('shared_deadline',false,async()=>{await delay(1800);return true;});
    const timedDoc=timed.view.state.doc,timedSelection=timed.view.state.selection;
    timed.input.focus(); const started=performance.now(); timed.show({...await timed.presentation(1),navigation:1});
    await wait(()=>timed.failures()===1);
    const sharedDeadline={elapsed:performance.now()-started,unchanged:timed.view.state.doc===timedDoc&&timed.view.state.selection===timedSelection,focus:document.activeElement===timed.input,reveals:timed.reveals()};
    ensure(sharedDeadline.elapsed<2700,'Code mounting must share the day expansion deadline'); await timed.dispose();
    stage='viewport reply deadline';
    const churn=await setup('churn_deadline',true,async()=>{await delay(1800);return true;});
    const base={...await churn.presentation(1),navigation:1};const churnStart=performance.now();churn.show(base);
    for(let i=1;i<=4;i++){await delay(350);churn.show({...base,result:{...base.result,requestId:base.result.requestId+i}});}
    await wait(()=>churn.failures()===1);
    const churnDeadline={elapsed:performance.now()-churnStart,reveals:churn.reveals()};
    ensure(churnDeadline.elapsed<2700,'Viewport replies cannot reset the same navigation deadline');await churn.dispose();
    const pre=document.createElement('pre');pre.id='scratch-result';pre.textContent=JSON.stringify({...result,sharedDeadline,churnDeadline});document.body.append(pre);
  }finally{await b?.dispose();await a.dispose();}
})().catch(error=>{const pre=document.createElement('pre');pre.id='scratch-error';pre.textContent=String(error?.stack??error);document.body.append(pre);});
