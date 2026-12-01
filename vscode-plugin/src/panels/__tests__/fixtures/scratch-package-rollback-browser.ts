import {scratchBrowserDigest} from './scratch-browser-digest.js';
declare const InsrcScratchEditor:any, RollbackScratchEditor:any, LegacyScratchEditor:any;
void(async()=>{
 const source='Retain dirty&#x20;\n\n# Dirty\n\nrelease 😀\n', violations:string[]=[];
 document.addEventListener('securitypolicyviolation',e=>violations.push(e.violatedDirective));
 const rows=[];
 for(const [name,library,expected] of [['current',InsrcScratchEditor,true],['rollbackFind',RollbackScratchEditor,true],['oldCodec',LegacyScratchEditor,false],['restored',InsrcScratchEditor,true]] as const){
  const root=document.createElement('main'); document.body.append(root);const frames:any[]=[];
  const pane=new library.ScratchEditorPane(root,{paneSessionId:'rollback_'+name,post:(message:any)=>frames.push(message)});
  try{
   await pane.receive({type:'document-state',paneSessionId:'rollback_'+name,version:1,digest:await scratchBrowserDigest(source),markdown:source,locked:true});
   const initialized=frames.find(m=>m.type==='editor-initialized');
   if(initialized?.success!==expected)throw Error(`${name}: unexpected admission ${JSON.stringify(initialized)}`);
   if(expected){
    const view=pane.crepe.editor.ctx.get('editorView');
    if(!view.state.doc.textContent.includes('Retain dirty ')||!view.state.doc.textContent.includes('release 😀'))throw Error(name+': canonical reference unreadable');
    root.querySelector<HTMLButtonElement>('button[aria-label="Find in note"]')!.click();
    const query=root.querySelector<HTMLInputElement>('.scratch-find-bar input')!;query.value='release';query.dispatchEvent(new Event('input',{bubbles:true}));
    const until=performance.now()+6000;
    while(root.querySelector('.scratch-find-status')?.textContent!=='1 of 1'){if(performance.now()>until)throw Error(name+': Find unavailable');await new Promise(r=>setTimeout(r,16));}
    query.dispatchEvent(new KeyboardEvent('keydown',{key:'Escape',bubbles:true,cancelable:true}));
   }
   if(!expected&&!/^Markdown (semantics|structure|source syntax) changed during serialization/.test(initialized.message??''))throw Error(name+': expected precise fidelity refusal '+initialized.message);
   if(frames.some(m=>['draft','validate-draft','save','undo','redo','send-selection','lock'].includes(m.type)))throw Error(name+': unsolicited source action');
   rows.push({name,admitted:initialized.success,noWrite:true,reason:initialized.message});
  }finally{await pane.dispose();root.remove();}
 }
 const pre=document.createElement('pre');pre.id='scratch-result';pre.textContent=JSON.stringify({rows,source,violations});document.body.append(pre);
})().catch(error=>{const pre=document.createElement('pre');pre.id='scratch-error';pre.textContent=String(error?.stack??error);document.body.append(pre);});
