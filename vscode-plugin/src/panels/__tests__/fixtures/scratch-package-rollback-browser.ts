import {scratchFixtureJournalPost} from './scratch-journal-fixture-post.js';
import {datedRollbackSources} from './scratch-dated-rollback-source.js';
import {scratchBrowserDigest} from './scratch-browser-digest.js';
declare const InsrcScratchEditor:any, RollbackScratchEditor:any, LegacyScratchEditor:any;
void(async()=>{
 const source='Retain dirty&#x20;\n\n# Dirty\n\nrelease 😀\n', violations:string[]=[];
 document.addEventListener('securitypolicyviolation',e=>violations.push(e.violatedDirective));
 const all=[];
 for(const scenario of [{name:'original',source,oldCodec:false},...datedRollbackSources]){
 const rows=[];
 for(const [name,library,expected] of [['current',InsrcScratchEditor,true],['rollbackFind',RollbackScratchEditor,true],['oldCodec',LegacyScratchEditor,scenario.oldCodec],['restored',InsrcScratchEditor,true]] as const){
  const root=document.createElement('main'); document.body.append(root);const frames:any[]=[];
  const pane=new library.ScratchEditorPane(root,{paneSessionId:'rollback_'+scenario.name+'_'+name,post:scratchFixtureJournalPost(message=>frames.push(message),value=>{void pane.receive(value);})});
  try{
   await pane.receive({type:'document-state',paneSessionId:'rollback_'+scenario.name+'_'+name,version:1,digest:await scratchBrowserDigest(scenario.source),markdown:scenario.source,locked:true});
   const initialized=frames.find(m=>m.type==='editor-initialized');
   if(initialized?.success!==expected)throw Error(`${name}: unexpected admission ${JSON.stringify(initialized)}`);
   if(expected){
    const view=pane.crepe.editor.ctx.get('editorView');
    if(scenario.name==='original'&&(!view.state.doc.textContent.includes('Retain dirty ')||!view.state.doc.textContent.includes('release 😀')))throw Error(name+': canonical reference unreadable');
    if(scenario.name!=='original'&&!view.state.doc.textContent.includes('2026-12-01T20:15:00.000+05:30'))throw Error(name+': lost canonical timestamp');
    root.querySelector<HTMLButtonElement>('button[aria-label="Find in note"]')?.click();
    root.querySelector<HTMLInputElement>('.scratch-find-bar input')!.focus();
    const query=root.querySelector<HTMLInputElement>('.scratch-find-bar input')!;query.value='release';query.dispatchEvent(new Event('input',{bubbles:true}));
    const until=performance.now()+6000;
    while(root.querySelector('.scratch-find-status')?.textContent!=='1 of 1'){if(performance.now()>until)throw Error(name+': Find unavailable');await new Promise(r=>setTimeout(r,16));}
    query.dispatchEvent(new KeyboardEvent('keydown',{key:'Escape',bubbles:true,cancelable:true}));
   }
   if(!expected){const precise=scenario.name==='datedEmpty'?initialized.message==='This note contains markup without verified rich-editor preservation support. Use the text editor to edit it.':/^Markdown (semantics|structure|source syntax) changed during serialization/.test(initialized.message??'');if(!precise)throw Error(name+': expected precise fidelity refusal '+initialized.message);}
   if(pane.state?.markdown!==scenario.source)throw Error(name+': complete original source not retained');
   if(frames.some(m=>['draft','validate-draft','save','undo','redo','send-selection','lock'].includes(m.type)))throw Error(name+': unsolicited source action');
   rows.push({name,admitted:initialized.success,noWrite:true,reason:initialized.message});
  }finally{await pane.dispose();root.remove();}
 }
 all.push({name:scenario.name,source:scenario.source,rows});
 }
 const rows=all[0]!.rows;
 const pre=document.createElement('pre');pre.id='scratch-result';pre.textContent=JSON.stringify({rows,source,violations,dated:all.slice(1)});document.body.append(pre);
})().catch(error=>{const pre=document.createElement('pre');pre.id='scratch-error';pre.textContent=String(error?.stack??error);document.body.append(pre);});
