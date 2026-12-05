import {scratchFixtureJournalPost} from './scratch-journal-fixture-post.js';
import type {ScratchEditorPane} from './scratch-pane-fixture.js';
import {scratchBrowserDigest} from './scratch-browser-digest.js';
declare const InsrcScratchEditor:{ScratchEditorPane:new(root:HTMLElement,options:any)=>ScratchEditorPane};
const delay=(ms=16)=>new Promise<void>(resolve=>setTimeout(resolve,ms));
const wait=async(predicate:()=>boolean,label:string,ms=6000)=>{const until=performance.now()+ms;while(!predicate()){if(performance.now()>until)throw Error(label);await delay();}};
const ensure=(condition:unknown,label:string)=>{if(!condition)throw Error(label);};
const key=(element:Element,key:string,extra:KeyboardEventInit={})=>element.dispatchEvent(new KeyboardEvent('keydown',{key,bubbles:true,cancelable:true,...extra}));
void(async()=>{
 const violations:string[]=[];document.addEventListener('securitypolicyviolation',e=>violations.push(e.violatedDirective));
 const make=async(id:string,source:string,locked=true)=>{
  const root=document.createElement('main');document.body.append(root);const frames:any[]=[];
  const pane=new InsrcScratchEditor.ScratchEditorPane(root,{paneSessionId:id,post:scratchFixtureJournalPost(message=>frames.push(message),value=>{void pane.receive(value);})});
  await pane.receive({type:'document-state',paneSessionId:id,version:1,digest:await scratchBrowserDigest(source),markdown:source,locked});
  ensure(frames.some(m=>m.type==='editor-initialized'&&m.success),'Production initialization: '+root.textContent?.slice(0,600));
  const view=pane['crepe']!.editor.ctx.get('editorView') as any;
  const query=root.querySelector<HTMLInputElement>('.scratch-find-bar input')!,bar=root.querySelector<HTMLElement>('.scratch-find-bar')!,status=root.querySelector<HTMLElement>('.scratch-find-status')!;
  const open=()=>root.querySelector<HTMLInputElement>('.scratch-find-bar input')!.focus();
  const search=async(value:string,total:number)=>{open();query.value=value;query.dispatchEvent(new Event('input',{bubbles:true}));await wait(()=>bar.dataset['phase']===(total?'ready':'no-match')&&(total?status.textContent!.endsWith(' of '+total):status.textContent==='No matches'),'Search '+JSON.stringify(value)+' expected '+total+' actual '+status.textContent);};
  return{root,frames,pane,view,query,bar,status,open,search,async replace(version:number,text:string,lock=locked){await pane.receive({type:'document-state',paneSessionId:id,version,digest:await scratchBrowserDigest(text),markdown:text,locked:lock});},async dispose(){await pane.dispose();root.remove();}};
 };
 const corpus='# Heading release\n\nre**lea**se\n\n[release](https://hidden.invalid/URL_ONLY_TOKEN)\n\nfirst  \nsecond\n\n| release | table |\n| --- | --- |\n| cell | other |\n\n```text\nconst release = "[] .* + ?";\n```\n\n![ALT_ONLY_TOKEN](data:image/png;base64,iVBORw0KGgo= "caption release")\n\né é K k İ 😀A😀a\n\nInline $MATH_SOURCE_TOKEN$ formula\n';
 const a=await make('production_corpus',corpus+'\n'+'release '.repeat(1200)+'\n');const cases:any[]=[];
 try{
  const doc=a.view.state.doc,markdown=a.pane['crepe']!.getMarkdown();
  for(const [query,total]of [['release',1206],['[] .* + ?',1],['.*',1],['é',1],['é',1],['K',2],['İ',1],['😀a',2],['URL_ONLY_TOKEN',0],['ALT_ONLY_TOKEN',0],['MATH_SOURCE_TOKEN',0],['firstsecond',0],['first second',0],['release table',0],['**',0],['[release]',0]] as const){await a.search(query,total);if(query==='release'){key(a.query,'Enter',{shiftKey:true});await wait(()=>a.status.textContent==='1206 of 1206'&&a.pane['find'].current?.result.index===1205&&a.pane['find'].isCurrent(a.pane['find'].current!),'Complete navigation beyond window limit');ensure(a.pane['find'].current!.result.ranges.length<=2000,'Bounded production window');}cases.push({query,total});}
  const noWrite=a.frames.every(m=>!['draft','validate-draft','save','undo','redo','send-selection','lock'].includes(m.type));
  const unchanged=a.view.state.doc===doc&&a.pane['crepe']!.getMarkdown()===markdown;
  await a.search('release',1206);a.query.value='absent';a.query.dispatchEvent(new Event('input'));a.query.value='release';a.query.dispatchEvent(new Event('input'));await a.search('release',1206);
  key(a.query,'Escape');await delay(100);const closed=!a.bar.hidden&&a.bar.dataset['phase']==='closed'&&!a.root.querySelector('.scratch-find-match,.scratch-find-caption');
  await a.replace(2,'external REPLACED release\n');await a.search('REPLACED',1);await a.replace(3,'external undone release\n');await wait(()=>a.status.textContent==='No matches','Undo-shaped external replacement');
  await a.replace(4,'external REPLACED release\n');await wait(()=>a.status.textContent?.endsWith(' of 1')===true,'Redo-shaped external replacement');
  const replacement=a.pane['state']!.snapshot.version===4&&a.view.state.doc.textContent==='external REPLACED release';
  const result={cases,noWrite,unchanged,closed,replacement,violations};
  const pre=document.createElement('pre');pre.id='scratch-result';pre.textContent=JSON.stringify(result);document.body.append(pre);
 }finally{await a.dispose();}
})().catch(error=>{const pre=document.createElement('pre');pre.id='scratch-error';pre.textContent=String(error?.stack??error);document.body.append(pre);});
