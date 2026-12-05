import {ScratchFindBar} from '../../scratch-find-bar.js';
import {ScratchEditorPane} from './scratch-pane-fixture.js';
import {editorViewCtx} from '@milkdown/kit/core';
import {scratchBrowserDigest} from './scratch-browser-digest.js';
const wait=async(predicate:()=>boolean)=>{const until=performance.now()+8000;while(!predicate()){if(performance.now()>until)throw Error('Consolidated Find browser deadline');await new Promise(r=>setTimeout(r,10));}};
void(async()=>{
 let moves=0;const isolated=new ScratchFindBar({query:()=>{},move:()=>{moves++;},close:()=>{},retry:()=>{}});document.body.append(isolated.element);
 isolated.update({phase:'ready',query:'alpha',total:3,index:0});const nav=isolated.element.querySelector<HTMLButtonElement>('[aria-label="Next match (Enter)"]')!;
 isolated.query.dispatchEvent(new CompositionEvent('compositionstart'));nav.dispatchEvent(new PointerEvent('pointerdown',{bubbles:true,cancelable:true,pointerId:1}));isolated.query.dispatchEvent(new CompositionEvent('compositionend'));nav.dispatchEvent(new MouseEvent('click',{bubbles:true,detail:1}));const imeGesture=moves===0;
 nav.dispatchEvent(new PointerEvent('pointerdown',{bubbles:true,cancelable:true,pointerId:2}));nav.dispatchEvent(new MouseEvent('click',{bubbles:true,detail:1}));const laterPointer=moves===1;
 isolated.query.dispatchEvent(new CompositionEvent('compositionstart'));isolated.update({phase:'ready',query:'alpha',total:3,index:1});const imeOldReply=nav.disabled;isolated.query.dispatchEvent(new CompositionEvent('compositionend'));const unchangedCommit=!nav.disabled;isolated.element.remove();
 const source='# Review\n\n'+'filler '.repeat(7000)+'\n\nalpha alpha alpha\n',root=document.createElement('main');document.body.append(root);
 const messages:unknown[]=[];const pane=new ScratchEditorPane(root,{paneSessionId:'review_browser',post:m=>messages.push(m)});
 await pane.receive({type:'document-state',paneSessionId:'review_browser',version:1,digest:await scratchBrowserDigest(source),markdown:source,locked:true});
 const view=pane['crepe']!.editor.action(ctx=>ctx.get(editorViewCtx)),original=view.state.doc,bar=root.querySelector<HTMLElement>('.scratch-find-bar')!,query=bar.querySelector<HTMLInputElement>('input')!,find=pane['find'];
 let replay:{originallyScrolled:number;before:number;after:number;revoked:boolean;presentationStillRequestsReveal:boolean}|undefined;
 // The day pre-reveal adapter is asynchronous. Observe the actual completed
 // reveal, retaining the same current-result/before-next-window boundary.
 find['deps'].observe=event=>{if(event.phase!=='reveal-complete')return;const p=find.current;if(replay||!p?.reveal||!find.isCurrent(p)||find['reveal'])return;
  const scrollport=root.querySelector<HTMLElement>('.scratch-content')!;const originallyScrolled=scrollport.scrollTop;scrollport.scrollTo({top:0,behavior:'instant'});root.querySelector('.ProseMirror p')!.dispatchEvent(new PointerEvent('pointerdown',{bubbles:true}));
  const before=scrollport.scrollTop,revoked=find['reveal']===false,presentationStillRequestsReveal=p.reveal;
  // A readonly refresh in the current-result / before-next-viewport-response window.
  replay={originallyScrolled,before,after:0,revoked,presentationStillRequestsReveal};pane['setLocked'](false);replay.after=scrollport.scrollTop;
 };
 root.querySelector<HTMLInputElement>('.scratch-find-bar input')!.focus();query.value='alpha';query.dispatchEvent(new Event('input',{bubbles:true}));
 await wait(()=>replay!==undefined);find['deps'].observe=undefined;
 await wait(()=>find.current!==undefined&&find.isCurrent(find.current));
 query.focus();const indexBefore=find.current!.result.index;
 query.dispatchEvent(new CompositionEvent('compositionstart'));query.value='composing';query.dispatchEvent(new InputEvent('input',{bubbles:true,isComposing:true}));
 const next=bar.querySelector<HTMLButtonElement>('button[aria-label="Next match (Enter)"]')!,buttonEnabled=!next.disabled;
 next.dispatchEvent(new MouseEvent('mousedown',{bubbles:true,cancelable:true}));next.click();
 await wait(()=>find.current!==undefined&&find.isCurrent(find.current));
 const indexDuring=find.current!.result.index,stillComposing=pane['findBar'].composing;
 query.dispatchEvent(new CompositionEvent('compositionend'));await wait(()=>bar.dataset['phase']==='no-match');
 pane['closeFind']();const chord=new KeyboardEvent('keydown',{key:'F',ctrlKey:true,shiftKey:true,bubbles:true,cancelable:true});view.dom.dispatchEvent(chord);const shortcut={prevented:chord.defaultPrevented,opened:find.state.phase!=='closed'};
 const output={imeGesture,laterPointer,imeOldReply,unchangedCommit,replay,shortcut,ime:{indexBefore,indexDuring,buttonEnabled,stillComposing},sourceUnchanged:view.state.doc===original,messages};
 await pane.dispose();const pre=document.createElement('pre');pre.id='scratch-result';pre.textContent=JSON.stringify(output);document.body.append(pre);
})().catch(error=>{const pre=document.createElement('pre');pre.id='scratch-error';pre.textContent=String(error?.stack??error);document.body.append(pre);});
