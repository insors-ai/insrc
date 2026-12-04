import test from 'node:test';
import assert from 'node:assert/strict';
import { setTimeout as wait } from 'node:timers/promises';
import { EditorState } from '@milkdown/kit/prose/state';
import { findWrapping, liftTarget, ReplaceAroundStep } from '@milkdown/kit/prose/transform';
import { createScratchBackgroundCodec } from '../scratch-markdown-codec.js';
import { ScratchDatedProjection } from '../scratch-dated-projection.js';
import { mapScratchDateLabels,scanScratchDateLabels,scratchDateLabelAt,scratchDateLabelOwner,currentScratchDateLabels } from '../scratch-date-labels.js';
import { ScratchDatedHiddenRanges } from '../scratch-dated-hidden.js';
import { ScratchDatedMap } from '../scratch-dated-map.js';
import { SCRATCH_JOURNAL_BYTES } from '../scratch-pending-journal.js';
import { scanScratchDated } from '../scratch-dated-model.js';
const events=new EventTarget();Object.assign(globalThis,{addEventListener:events.addEventListener.bind(events),removeEventListener:events.removeEventListener.bind(events),dispatchEvent:events.dispatchEvent.bind(events)});
const codec=await createScratchBackgroundCodec();
const source='# Notes\n\n## 2026-12-04\n\n### 2026-12-04T14:50:59.999+05:30\n\nBody.\n\n## 2026-12-03\n\n### 2026-12-03T14:50:00.001-00:00\n\nOlder.\n';
function consume<T>(scan:Generator<void,T,void>):T{for(;;){const next=scan.next();if(next.done)return next.value;}}
async function ready(pane:ScratchDatedProjection){const end=Date.now()+15000;while(!pane.state.shape||!pane.mappingReady){assert.ok(Date.now()<end,'mapped classification ready');await wait(2);}}

test('ScratchMappedTypingPresentation: twenty body edits keep lazy exact-Doc owners without reading or cloning the classified header table',async()=>{
 const pane=new ScratchDatedProjection(undefined,{delayMs:0,mappedBody:()=>true});
 try{
  let state=EditorState.create({doc:codec.parse(source),plugins:[pane.plugin]});await ready(pane);
  const baseline=pane.state.shape!;assert.equal(baseline.kind,'dated');if(baseline.kind!=='dated')return;
  const days=baseline.days,position=days[0]!.entries[0]!.headerTo+1,oldPosition=days[1]!.from;
  let labels=consume(scanScratchDateLabels(state.doc,baseline,1))!;const first=labels,owner=labels.labels[2]!.ownerId;
  Object.defineProperty(baseline,'days',{configurable:true,get:()=>{throw Error('Full classified table read during input');}});
  try{for(let i=0;i<20;i++){
    const tr=state.tr.insertText('x',position+i);state=state.apply(tr);
    const value=pane.state;assert.ok(value.mapped);assert.equal(value.document,state.doc);assert.equal(value.shape?.document,state.doc);
    labels=mapScratchDateLabels(labels,value.mapped)!;assert.ok(labels);assert.equal(typeof Object.getOwnPropertyDescriptor(labels,'labels')?.get,'function');
    assert.equal(currentScratchDateLabels(state.doc,labels),true);assert.equal(currentScratchDateLabels(state.doc,first),false);
    const mapped=scratchDateLabelOwner(labels,owner)!;assert.equal(mapped.nodePosition,oldPosition+i+1);assert.equal(mapped.sourceText,'2026-12-03');assert.equal(scratchDateLabelAt(labels,mapped.nodePosition),mapped);
    // A caller mutating its own transaction mapping cannot alter a published
    // ownership prefix: accepted maps were copied into the private chain.
    (tr.mapping.maps as unknown[]).length=0;assert.equal(scratchDateLabelOwner(labels,owner)?.nodePosition,oldPosition+i+1);
  }}finally{Object.defineProperty(baseline,'days',{value:days,configurable:true});}
  assert.equal(first.labels[2]!.nodePosition,oldPosition);assert.equal(scratchDateLabelOwner(first,owner)?.nodePosition,oldPosition);
  const latest=pane.state.shape!;assert.equal(latest.kind,'dated');if(latest.kind==='dated'){assert.equal(latest.days[1]!.from,oldPosition+20);assert.equal(latest.days[0]!.entries[0]!.stamp,days[0]!.entries[0]!.stamp);}
  assert.match(codec.serialize(state.doc),/14:50:59\.999\+05:30/);assert.match(codec.serialize(state.doc),/14:50:00\.001-00:00/);
  pane.compact();await ready(pane);const end=Date.now()+15000;while(pane.state.mapped){assert.ok(Date.now()<end);await wait(2);}
  assert.equal(pane.state.mapping?.prefix,0);assert.equal(pane.state.mapping?.byteLength,0);assert.equal(pane.state.shape?.document,state.doc);
 }finally{pane.dispose();}
});

test('mapped owners refuse metadata deletion foreign Docs and inserted headings without changing an old prefix',()=>{
 const document=codec.parse(source),shape=consume(scanScratchDated(document));assert.equal(shape.kind,'dated');if(shape.kind!=='dated')return;
 const mapper=consume(ScratchDatedMap.scan(shape)),state=EditorState.create({doc:document}),before=mapper.snapshot();
 assert.throws(()=>consume(ScratchDatedMap.scan({kind:'legacy',document,titleTo:0,undated:{from:0,headerTo:-1,to:document.content.size,count:1}})),/range/);
 const header=shape.days[0]!.entries[0]!;
 assert.equal(mapper.append(state.tr.insertText('x',header.from+1)),undefined);
 assert.equal(mapper.append(state.tr.delete(header.from,header.headerTo)),undefined);
 assert.equal(mapper.append(EditorState.create({doc:codec.parse(source)}).tr.insertText('x',header.headerTo+1)),undefined);
 const heading=state.schema.nodes['heading']!.create({level:2},state.schema.text('2026-12-02'));
 assert.equal(mapper.append(state.tr.insert(header.headerTo+1,heading)),undefined);
 assert.equal(mapper.snapshot().document,before.document);assert.equal(mapper.snapshot().prefix,0);
 const accepted=mapper.append(state.tr.insertText('safe',header.headerTo+1));assert.ok(accepted);assert.notEqual(accepted.snapshot.document,accepted.snapshot.baseline.document);
 // A wrapper's unchanged gap still moves intervening metadata under a new
 // parent. Its two changed endpoints cannot be checked as separate bodies.
 const range=document.resolve(header.headerTo).blockRange(document.resolve(shape.days[1]!.entries[0]!.to));assert.ok(range);
 const wrapping=findWrapping(range,state.schema.nodes['blockquote']!);assert.ok(wrapping);
 const wrap=state.tr.wrap(range,wrapping);assert.ok(wrap.steps[0] instanceof ReplaceAroundStep);
 assert.equal(consume(ScratchDatedMap.scan(shape)).append(wrap),undefined);
 const localRange=document.resolve(header.headerTo).blockRange(document.resolve(header.to));assert.ok(localRange);
 const localWrapping=findWrapping(localRange,state.schema.nodes['blockquote']!);assert.ok(localWrapping);
 assert.ok(consume(ScratchDatedMap.scan(shape)).append(state.tr.wrap(localRange,localWrapping)),'one-body wrapping remains valid');
 const literal=source.replace('Body.','#### 2026-02-30\n\nBody.');
 const literalDoc=codec.parse(literal),literalShape=consume(scanScratchDated(literalDoc));assert.equal(literalShape.kind,'dated');if(literalShape.kind!=='dated')return;
 const literalState=EditorState.create({doc:literalDoc}),literalAt=literalShape.days[0]!.entries[0]!.headerTo;
 const attr=literalState.tr.setNodeAttribute(literalAt,'level',2);
 assert.equal(consume(scanScratchDated(attr.doc)).kind,'invalid');
 assert.equal(consume(ScratchDatedMap.scan(literalShape)).append(attr),undefined);
 assert.equal(consume(ScratchDatedMap.scan(literalShape)).append(literalState.tr.insertText('x',literalAt+1)),undefined,'literal heading text is reclassified');
 const strong=literalState.schema.marks['strong']!;
 assert.equal(consume(ScratchDatedMap.scan(literalShape)).append(literalState.tr.addMark(literalAt+1,literalAt+4,strong.create())),undefined,'literal heading marks are reclassified');
 const nestedDoc=codec.parse(source.replace('Body.','> ## 2026-02-30'));
 const nestedShape=consume(scanScratchDated(nestedDoc));assert.equal(nestedShape.kind,'dated');if(nestedShape.kind!=='dated')return;
 const nestedState=EditorState.create({doc:nestedDoc}),nestedAt=nestedShape.days[0]!.entries[0]!.headerTo+2;
 const liftRange=nestedDoc.resolve(nestedAt).blockRange();assert.ok(liftRange);const liftDepth=liftTarget(liftRange);assert.equal(liftDepth,0);
 const lifted=nestedState.tr.lift(liftRange,liftDepth!);assert.ok(lifted.steps[0] instanceof ReplaceAroundStep);
 assert.equal(consume(scanScratchDated(lifted.doc)).kind,'invalid');
 assert.equal(consume(ScratchDatedMap.scan(nestedShape)).append(lifted),undefined,'lifting preserved headings must reclassify');
});

test('mapped body boundaries include newly inserted paragraphs and preserve exact metadata ends',async()=>{
 const pane=new ScratchDatedProjection(undefined,{delayMs:0,mappedBody:()=>true});
 try{
  let state=EditorState.create({doc:codec.parse(source),plugins:[pane.plugin]});await ready(pane);
  const shape=pane.state.shape!;assert.equal(shape.kind,'dated');if(shape.kind!=='dated')return;
  const start=shape.days[0]!.entries[0]!.headerTo;
  let labels=consume(scanScratchDateLabels(state.doc,shape,1))!;
  const tr=state.tr.insert(start,state.schema.nodes['paragraph']!.create());state=state.apply(tr);
  assert.ok(pane.state.mapped);labels=mapScratchDateLabels(labels,pane.state.mapped)!;
  for(let i=0;i<20;i++){
   state=state.apply(state.tr.insertText('x',start+1+i));assert.ok(pane.state.mapped);
   labels=mapScratchDateLabels(labels,pane.state.mapped)!;assert.ok(labels);
  }
  const mapped=pane.state.shape!;assert.equal(mapped.kind,'dated');if(mapped.kind!=='dated')return;
  assert.equal(mapped.days[0]!.entries[0]!.headerTo,start);
  const fresh=consume(scanScratchDated(state.doc));assert.equal(fresh.kind,'dated');if(fresh.kind!=='dated')return;
  assert.deepEqual(mapped.days,fresh.days);
  assert.deepEqual(labels.labels,consume(scanScratchDateLabels(state.doc,fresh,2))!.labels);
 }finally{pane.dispose();}
});

test('ScratchMappedTypingPresentation: configured browser widgets and collapse stay stable across trusted prose code and table edits plus idle compaction',async()=>{
 const {mkdtemp,writeFile,rm}=await import('node:fs/promises'),{existsSync}=await import('node:fs'),{tmpdir}=await import('node:os'),{join}=await import('node:path'),{fileURLToPath}=await import('node:url'),{build}=await import('esbuild');
 const {runScratchBrowser}=await import('./fixtures/scratch-browser-runner.js'),{nativeBrowserAction}=await import('./fixtures/scratch-native-cdp.js');
 const chrome=process.env['INSRC_CHROME_BIN']??['/usr/bin/google-chrome','/usr/bin/chromium'].find(existsSync);assert.ok(chrome);
 const dir=await mkdtemp(join(tmpdir(),'scratch-mapped-typing-'));
 try{
  await build({entryPoints:[fileURLToPath(new URL('./fixtures/scratch-mapped-typing-browser.ts',import.meta.url))],outfile:join(dir,'fixture.js'),bundle:true,platform:'browser',format:'iife',loader:{'.woff':'file','.woff2':'file','.ttf':'file'},logLevel:'silent'});
  await writeFile(join(dir,'index.html'),'<!doctype html><meta charset="utf-8"><link rel="stylesheet" href="fixture.css"><script defer src="fixture.js"></script>');
  const output=await runScratchBrowser(chrome,dir,'scratch-result','',async port=>{
   const act=(selector:string,options:Parameters<typeof nativeBrowserAction>[2])=>nativeBrowserAction(port,selector,options);
   const end=Date.now()+30000;while(!(await act('body',{mode:'observe',expression:'return globalThis.mappedTypingReady===true;'})).value){assert.ok(Date.now()<end);await wait(20);}
   await act('.ProseMirror > p',{expression:"el.scrollIntoView({block:'center'});return true;"});await act('.ProseMirror > p',{click:true,keys:[{key:'End'}]});
   for(let i=0;i<20;i++)await act('.ProseMirror',{text:'x'});
   await act('.ProseMirror',{keys:[{key:'Enter'}],text:'new paragraph'});
   await act('.milkdown-code-block',{expression:"el.scrollIntoView({block:'center'});return true;"});await act('.cm-content',{click:true,keys:[{key:'End'}],text:' codeTyped'});
   await act('.ProseMirror td p',{expression:"el.scrollIntoView({block:'center'});return true;"});await act('.ProseMirror td p',{click:true,keys:[{key:'End'}],text:'tableTyped'});
   await act('body',{expression:'globalThis.mappedTypingDone=true;return true;'});
  });
  const match=/<pre id="scratch-result">([\s\S]*?)<\/pre>/.exec(output);assert.ok(match,output);const row=JSON.parse(match[1]!.replaceAll('&quot;','"').replaceAll('&lt;','<').replaceAll('&gt;','>').replaceAll('&amp;','&'));
  assert.ok(row.mapped>=22);assert.equal(row.removed,0);for(const key of ['widgets','collapse','owner','code','table','compacted'])assert.equal(row[key],true,key);assert.equal(row.scans,1,'one explicit yielded idle compaction only');
  if(process.env['INSRC_MAPPED_EVIDENCE'])await writeFile(process.env['INSRC_MAPPED_EVIDENCE'],JSON.stringify(row,null,2));
 }finally{await rm(dir,{recursive:true,force:true});}
});


test('mapped position history reaches its fixed eight MiB bound and refuses atomically without retaining historical Docs',()=>{
 let state=EditorState.create({doc:codec.parse(source)});const shape=consume(scanScratchDated(state.doc));assert.equal(shape.kind,'dated');if(shape.kind!=='dated')return;
 const mapper=consume(ScratchDatedMap.scan(shape)),position=shape.days[0]!.entries[0]!.headerTo+1;
 let last=mapper.snapshot(),refused=false;
 for(let i=0;i<=Math.ceil(SCRATCH_JOURNAL_BYTES/18);i++){
  const tr=i%2===0?state.tr.insertText('x',position):state.tr.delete(position,position+1);state=state.apply(tr);
  const change=mapper.append(tr);
  if(!change){const kept=mapper.snapshot();assert.equal(kept.document,last.document);assert.equal(kept.prefix,last.prefix);assert.equal(kept.byteLength,last.byteLength);assert.ok(kept.byteLength<=SCRATCH_JOURNAL_BYTES);assert.ok(SCRATCH_JOURNAL_BYTES-kept.byteLength<64);refused=true;break;}
  last=change.snapshot;
 }
 assert.equal(refused,true,'the actual fixed bound must be reached, without reducing the test budget');
});


test('mapped hidden ranges stay protected during same-Doc compaction and clear on failed classification',()=>{
 const shape=consume(scanScratchDated(codec.parse(source)));assert.equal(shape.kind,'dated');if(shape.kind!=='dated')return;
 const hidden=new ScratchDatedHiddenRanges();hidden.update({generation:1,document:shape.document,shape});assert.equal(hidden.hide(shape.days[1]!.day),true);
 const ranges=hidden.ranges;hidden.update({generation:2,document:shape.document,shape});assert.equal(hidden.ranges,ranges);
 hidden.update({generation:3,document:shape.document,shape:undefined,error:'failed'});assert.deepEqual(hidden.ranges,[]);
 hidden.update({generation:4,document:shape.document,shape});hidden.hide(shape.days[1]!.day);
 Object.defineProperty(shape,'days',{get:()=>{throw Error('Clearing hidden intervals must not enumerate all metadata');}});
 hidden.replace(new Set());assert.deepEqual(hidden.ranges,[]);
});
