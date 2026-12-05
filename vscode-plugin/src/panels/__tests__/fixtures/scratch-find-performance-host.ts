/** Native production Find measurements. Clocks start at trusted input/key events. */
import * as vscode from 'vscode';
import assert from 'node:assert/strict';
import {readFile,writeFile} from 'node:fs/promises';
import {join} from 'node:path';
import {createHash} from 'node:crypto';
import {cpus,totalmem,loadavg} from 'node:os';
import {createScratchStore} from '../../../chat/scratch-store.js';
import {registerScratchEditor} from '../../scratch-editor-native.js';
import {ScratchRecoveryStore} from '../../scratch-editor-recovery.js';
import {ScratchLockPreference} from '../../scratch-editor-lock.js';
import {scratchIdleProbeAssets} from './scratch-idle-native-assets.js';
import {nativeBrowserAction} from './scratch-native-cdp.js';
import {createFindSampleObserver} from './scratch-find-sample-observer.js';
import {nearestP95} from './scratch-list-performance-data.js';
const hash=(s:string)=>createHash('sha256').update(s).digest('hex');
export function activate(){}
export async function run(){
 const root=process.env['INSRC_NATIVE_FIXTURE_ROOT']!,port=Number(process.env['INSRC_NATIVE_DEBUG_PORT']),out=process.env['INSRC_NATIVE_FIXTURE_EXTENSION']!;
 const header='Find performance',prose='Prose probe K k 😀 café café '+ 'x'.repeat(4096),code='function demo() {\n  return "probe probe";\n}',caption='caption probe';
 const head='# '+header+'\n\n'+prose+'\n\n',tail='\n\n```javascript\n'+code+'\n```\n\n![hidden](data:image/png;base64,iVBORw0KGgo= "'+caption+'")\n\n![other](data:image/png;base64,iVBORw0KGgo= "'+caption+'")\n';
 const filler='a'.repeat(1048576-Buffer.byteLength(head+tail)),source=head+filler+tail,semantic=[header,prose,filler,code,caption,caption].join('\0');
 assert.equal(Buffer.byteLength(source),1048576);
 const queries=['probe','a','k','😀','café','café','x'.repeat(4096),'absent-needle'];
 const expected=(query:string)=>[...semantic.matchAll(new RegExp(query,'gui'))].length;
 const assets=await scratchIdleProbeAssets(out,root,'observe','find-performance'),path=join(assets.extensionPath,'out/scratch-editor/editor.js'),base=await readFile(path,'utf8');
 const prefix=`{const state=globalThis.__findResource={workers:0,scans:[],replies:[]};const Parent=Worker;globalThis.Worker=class extends Parent{constructor(...args){super(...args);this.addEventListener('message',e=>{const m=e.data;if(m?.channel==='scratch-find-v1')state.replies.push({kind:m.kind,total:m.total,window:m.ranges?.length/2,bytes:new TextEncoder().encode(JSON.stringify(m)).length,requestId:m.requestId});});}postMessage(m,...args){if(m?.channel==='scratch-find-v1'&&m.kind==='scan'){if(!this.find){this.find=true;state.workers++;}state.scans.push({bytes:new TextEncoder().encode(m.text).length,envelope:new TextEncoder().encode(JSON.stringify(m)).length,queryBytes:new TextEncoder().encode(m.query).length,requestId:m.requestId});}return super.postMessage(m,...args);}};}\n`;
 const bindings=[...base.matchAll(/session:([\w$]+)\.paneSessionId,document:/g)];assert.equal(bindings.length,1,'Exactly one private Find dependency binding');
 const observed=base.replace(/session:([\w$]+)\.paneSessionId,document:/, 'session:$1.paneSessionId,observe:e=>globalThis.__findSampleObserver?.observe(e),document:');
 await writeFile(path,prefix+observed);
 const store=createScratchStore({root:join(root,'scratches')}),host=registerScratchEditor({api:vscode,extensionPath:assets.extensionPath,store,recovery:new ScratchRecoveryStore(join(root,'recovery')),preference:new ScratchLockPreference({get:<T>()=>true as T,update:async()=>{}}),warn:()=>{}});
 const rows:any[]=[],resources:any[]=[],notes:any[]=[];
 const result:any={passed:false,hardware:{vscode:vscode.version,electron:process.versions.electron,node:process.version,platform:process.platform,cpu:cpus()[0]?.model,totalmem:totalmem(),load:loadavg(),privateDisplay:process.env['INSRC_NATIVE_PRIVATE_DISPLAY']==='1'},bytes:Buffer.byteLength(source),sourceSha256:hash(source),semanticSha256:hash(semantic),queries:queries.map(query=>({query,expected:expected(query)})),probe:{...assets.evidence,observedEditor:hash(prefix+observed),observerBinding:'fixed copied-asset private dependency only',observationMode:process.env['INSRC_FIND_OBSERVER_ACTION_READS']==='1'?'original-action-reads':'context-fenced-observe',observationOnly:true},rows,resources,notes,clocks:'Same renderer performance.now: capture-phase trusted input/keydown through complete count and visible exact current decoration after two RAFs. Includes75ms debounce/projection/worker. Cold destroys/recreates worker; lazy reveal measured separately. All failures/slow samples retained.'};
 const act=(selector:string,options:Parameters<typeof nativeBrowserAction>[2]={})=>nativeBrowserAction(port,selector,{timeoutMs:60000,...options});
 const query='.scratch-find-bar input';
 let contextFence:string|undefined;
 const observe=async(selector:string,expression:string)=>{if(process.env['INSRC_FIND_OBSERVER_ACTION_READS']==='1')return act(selector,{expression});const read=await act(selector,{mode:'observe',...(contextFence?{contextFence}:{}),expression});contextFence=read.contextFence;return read.value;};
 const expectedTarget=(q:string,index:number)=>{let ordinal=0;const blocks=[{kind:'text',text:header,selector:'.ProseMirror > h1',owner:0},{kind:'text',text:prose,selector:'.ProseMirror > p',owner:0},{kind:'text',text:filler,selector:'.ProseMirror > p',owner:1},{kind:'code',text:code,owner:0},{kind:'caption',text:caption,owner:0},{kind:'caption',text:caption,owner:1}];for(const block of blocks)for(const match of block.text.matchAll(new RegExp(q,'gui'))){if(++ordinal!==index)continue;const before=block.text.slice(0,match.index);return{kind:block.kind,selector:block.selector,owner:block.owner,offset:match.index,length:match[0].length,match:match[0],line:before.split('\n').length-1,column:before.length-(before.lastIndexOf('\n')+1)};}return undefined;};
 const open=async(i:number)=>{contextFence=undefined;const note=await store.createScratch('Full Find '+i,source),resolved=await store.resolveScratch(note.id);await host.openDocument(note.id);const doc=await vscode.workspace.openTextDocument(vscode.Uri.file(resolved.filePath));assert.equal(doc.getText(),source);assert.equal(doc.isDirty,false);notes.push({id:note.id,sourceSha256:hash(doc.getText())});
  await observe('.scratch-pane',`const pane=el,p={rows:[],pending:null};globalThis.__findPerf=p;globalThis.__findSampleObserver=(${createFindSampleObserver.toString()})(pane,p);window.addEventListener('pagehide',()=>globalThis.__findSampleObserver.dispose(),{once:true});const visible=()=>[...pane.querySelectorAll('.scratch-find-current')].some(el=>{return [...el.getClientRects()].some(r=>r.width>0&&r.height>0&&r.top>=pane.querySelector('.scratch-content').getBoundingClientRect().top&&r.bottom<=pane.querySelector('.scratch-content').getBoundingClientRect().bottom);});const check=()=>{const row=p.pending;if(!row?.started)return;globalThis.__findSampleObserver.frame(performance.now());if(row.observationError){row.error=row.observationError;p.pending=null;return;}const bar=pane.querySelector('.scratch-find-bar'),status=pane.querySelector('.scratch-find-status').textContent;if(bar.dataset.phase==='unavailable'){row.error=status;p.pending=null;return;}if(status===row.label&&bar.dataset.phase===(row.total?'ready':'no-match')&&(!row.total||visible())&&globalThis.__findSampleObserver.exact()){requestAnimationFrame(()=>{globalThis.__findSampleObserver.frame(performance.now());requestAnimationFrame(()=>{const endpoint=performance.now();globalThis.__findSampleObserver.frame(endpoint);if(p.pending!==row)return;if(pane.querySelector('.scratch-find-status').textContent!==row.label||row.total&&!visible()||!globalThis.__findSampleObserver.exact()){requestAnimationFrame(check);return;}row.elapsedMs=endpoint-row.started;row.passed=true;row.workers=globalThis.__findResource.workers;p.pending=null;});});}else if(performance.now()-row.started>5000){row.error='Paint deadline';p.pending=null;}else requestAnimationFrame(check);};document.addEventListener('input',e=>{if(e.target===pane.querySelector('.scratch-find-bar input')&&p.pending?.kind==='query'){p.pending.started=performance.now();p.pending.trusted=e.isTrusted;p.pending.visibility=document.visibilityState;p.pending.documentFocus=document.hasFocus();requestAnimationFrame(check);}},true);document.addEventListener('keydown',e=>{if(e.target===pane.querySelector('.scratch-find-bar input')&&e.key==='Enter'&&p.pending?.kind==='navigation'){p.pending.started=performance.now();p.pending.trusted=e.isTrusted;p.pending.visibility=document.visibilityState;p.pending.documentFocus=document.hasFocus();requestAnimationFrame(check);}},true);return true;`);return doc;};
 const inspect=()=>observe('.scratch-pane','return {rows:globalThis.__findPerf.rows,pending:globalThis.__findPerf.pending,resource:globalThis.__findResource,phase:el.querySelector(".scratch-find-bar").dataset.phase};');
 const persist=(final=false)=>writeFile(join(root,final?'find-performance.json':'find-performance-progress.json'),JSON.stringify(result,null,2));
 const measure=async(cohort:string,q:string,kind='query',index=1,shift=false)=>{
  const total=expected(q),row:any={cohort,query:q,kind,total,index,expected:expectedTarget(q,index),phases:[],transitions:[],frames:{count:0},label:total?index+' of '+total:'No matches',passed:false};
  // Retain the attempt before delivery: a lost input/context is incomplete
  // evidence, never an omitted sample or a reason to replay trusted input.
  rows.push(row);
  try {
   await observe('.scratch-pane','const row='+JSON.stringify(row)+';globalThis.__findPerf.rows.push(row);globalThis.__findPerf.pending=row;return true;');
   if(kind==='query')await act(query,{keys:[{key:'a',ctrl:true}],text:q});else await act(query,{keys:[{key:'Enter',shift}]});
   const end=Date.now()+15000;
   while(true){const state=await inspect();Object.assign(row,state.rows.at(-1));if(!state.pending)break;if(Date.now()>end){row.error='Native measurement deadline';break;}await new Promise(r=>setTimeout(r,20));}
   assert.equal(row.passed,true,JSON.stringify(row));assert.equal(row.trusted,true);assert.equal(row.visibility,'visible');assert.equal(row.documentFocus,true);return row;
  } catch(error) { row.error??=String(error);throw error; }
  finally { await persist(); }
 };
 try{
  let doc=await open(0);await act('.scratch-find-bar input:not(:disabled)',{click:true});
  for(let i=0;i<20;i++){
   await act(query,{click:true,keys:[{key:'a',ctrl:true},{key:'Backspace'},{key:'Escape'}]});await act('.scratch-find-bar input:not(:disabled)',{click:true});await measure('cold',queries[i%queries.length]!);
  }
  for(let i=0;i<40;i++)await measure('warm',queries[(i+4)%queries.length]!);
  await measure('mounted-setup','a');for(let i=0;i<20;i++)await measure('mounted','a','navigation',i+2);
  resources.push((await inspect()).resource);assert.equal(doc.getText(),source);assert.equal(doc.isDirty,false);
  for(let i=0;i<5;i++){
   if(i){await vscode.commands.executeCommand('workbench.action.closeActiveEditor');doc=await open(i);await act('.scratch-find-bar input:not(:disabled)',{click:true});}
   await measure('lazy-setup','probe');assert.equal(await observe('.scratch-pane','return !!el.querySelector(".cm-editor");'),false,'Each lazy sample starts with a genuinely absent CM view');
   await measure('lazy','probe','navigation',2);
   if(i===0){
    for(let j=0;j<20;j++)await measure('mounted-code','probe','navigation',j%2?2:3,j%2===1);
    await measure('caption-setup','probe','navigation',3);await measure('caption-setup','probe','navigation',4);
    for(let j=0;j<20;j++)await measure('mounted-caption','probe','navigation',j%2?4:5,j%2===1);
   }
   assert.equal(doc.getText(),source);assert.equal(doc.isDirty,false);resources.push((await inspect()).resource);
  }
  const coldRows=rows.filter(r=>r.cohort==='cold'),warmRows=rows.filter(r=>r.cohort==='warm');assert.ok(coldRows.every((r,i)=>r.workers===i+1),'Cold queries each bootstrap a fresh worker');assert.ok(warmRows.every(r=>r.workers===20),'Warm queries reuse the indexed worker session');
  const cohorts=Object.fromEntries(['cold','warm','mounted','mounted-code','mounted-caption','lazy'].map(cohort=>[cohort,{count:rows.filter(r=>r.cohort===cohort).length,p95Ms:nearestP95(rows.filter(r=>r.cohort===cohort).map(r=>r.elapsedMs)),maxMs:Math.max(...rows.filter(r=>r.cohort===cohort).map(r=>r.elapsedMs))}]));
  for(const resource of resources){assert.ok(resource.scans.every((s:any)=>s.bytes<=2097152&&s.envelope<=4194304&&s.queryBytes<=4096));assert.ok(resource.replies.every((r:any)=>r.kind!=='result'||r.window<=1000&&r.bytes<=32768&&Math.ceil(r.total/4096)*4096*8<=16777216));}
  result.cohorts=cohorts;result.passed=rows.every(row=>row.phases.length<=64&&row.transitions.length<=32&&!row.observationError)&&cohorts.cold.p95Ms<=500&&cohorts.warm.p95Ms<=500&&cohorts.mounted.p95Ms<=150&&cohorts['mounted-code'].p95Ms<=150&&cohorts['mounted-caption'].p95Ms<=150&&cohorts.lazy.maxMs<=2000;result.budgets={queryP95Ms:500,mountedP95Ms:150,lazyMaxMs:2000};await persist(true);assert.equal(result.passed,true,JSON.stringify(cohorts));
 }catch(error){result.error=String(error);result.stack=error instanceof Error?error.stack:undefined;try{result.finalProbe=await inspect();}catch{}await persist(true);throw error;}
 finally{await host.dispose();}
}
