import { ScratchEditorPane } from './scratch-pane-fixture.js';

import { editorViewCtx } from '@milkdown/kit/core';
import type { Transaction } from '@milkdown/kit/prose/state';


import { scratchHeadingIdsOnly } from '../../scratch-presentation-transaction.js';
import { scratchJournalCodecFingerprint, scratchIntentDigest, scratchConfiguredCodec } from '../../scratch-markdown-codec.js';
import { ScratchCompileClient, createScratchBrowserCompiler } from '../../scratch-compile-client.js';
import { createScratchBrowserValidator } from '../../scratch-browser-validation.js';
import { scratchBrowserDigest } from './scratch-browser-digest.js';
import type { ScratchJournalHeader, ScratchJournalFrame } from '../../scratch-pending-journal.js';
const ensure=(value:unknown,label:string)=>{if(!value)throw Error(label);};
const wait=async(check:()=>boolean,label:string)=>{const end=performance.now()+30000;while(!check()){if(performance.now()>end)throw Error(label);await new Promise(r=>setTimeout(r,10));}};
void(async()=>{
 const trusted=JSON.parse(document.getElementById('scratch-validator-source')!.textContent!) as string;
 const probe=JSON.parse(document.getElementById('scratch-compile-probe')!.textContent!) as string;
 const rich='# Compile fixture\n\nBody **bold** and [link](https://example.test).\n\n![kept alt](data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+aZ1sAAAAASUVORK5CYII= "caption")\n\n```text\nconst codeValue = 1;\n```\n\n| Name | Value |\n| --- | --- |\n| row | cellValue |\n\nTail.\n';
 const cases=[{name:'LF-rich',source:rich},{name:'CRLF-rich',source:rich.replaceAll('\n','\r\n')},{name:'dated-empty',source:rich.replace('# Compile fixture\n','# Compile fixture\n\n## 2026-12-04\n\n### 2026-12-04T14:50:59.999+05:30\n\n<br />\n')}];
 const rows:any[]=[];
 for(const [index,item]of cases.entries()){
  const root=document.createElement('main');root.id='compile-pane';document.body.append(root);
  const audit:any[]=[],url=URL.createObjectURL(new Blob([probe],{type:'text/javascript'})),worker=new Worker(url);
  const compiler=new ScratchCompileClient({post:value=>worker.postMessage(value),listen:(message,error)=>{const receive=(event:MessageEvent)=>{if(event.data?.type==='compile-audit')audit.push(event.data);else message(event.data);};const failed=()=>error();worker.addEventListener('message',receive);worker.addEventListener('error',failed);worker.addEventListener('messageerror',failed);return()=>{worker.removeEventListener('message',receive);worker.removeEventListener('error',failed);worker.removeEventListener('messageerror',failed);};},terminate:()=>{worker.terminate();URL.revokeObjectURL(url);}});
  const production=createScratchBrowserCompiler(trusted),validator=createScratchBrowserValidator(trusted);
  const posted:any[]=[];
  const pane=new ScratchEditorPane(root,{paneSessionId:`fixture_${index}`,post:message=>{posted.push(message);if(message.type==='asset-request'&&message.action==='resolve-image')queueMicrotask(()=>{void pane.receive({type:'asset-result',paneSessionId:`fixture_${index}`,requestId:message.requestId,href:message.href,displayUrl:message.href});});}});
  let active=false,sequence=0;const frames:ScratchJournalFrame[]=[],pending:Promise<void>[]=[];
  const fingerprint=await compiler.ready;ensure(await production.ready===fingerprint,'packaged and instrumented fingerprint');
  const header:ScratchJournalHeader={type:'journal-open',schemaVersion:2,documentUri:`file:///fixture/${item.name}.md`,windowSessionId:'fixture_window',paneSessionId:`fixture_${index}`,epoch:`epoch_${index}`,codecFingerprint:fingerprint,baseVersion:1,baseDigest:await scratchBrowserDigest(item.source),startSeq:0,markdown:item.source};
  const{type:_,markdown:__,startSeq:___,...identity}=header;
  const mirror=(transaction:Transaction)=>{if(!active||!transaction.docChanged||scratchHeadingIdsOnly(transaction))return;
   const frame:ScratchJournalFrame={...identity,type:'journal-frame',fromSeq:sequence,toSeq:++sequence,editId:`edit_${sequence}`,steps:transaction.steps.map(step=>step.toJSON())};frames.push(frame);pane['state']!.reserve(frame,pane['crepe']!.editor.action(ctx=>ctx.get(editorViewCtx).state.doc));pane['flusher'].changed();const job=compiler.mirror(frame);void job.catch(()=>{});pending.push(job);
  };
  try{
   await pane.receive({type:'document-state',paneSessionId:`fixture_${index}`,version:1,digest:header.baseDigest,markdown:item.source,locked:false});
   const crepe=pane['crepe'];ensure(crepe&&!pane['failed'],'actual pane opening '+pane['status'].textContent);
   pane['observer']!.deactivate();pane['compiler']?.dispose();pane['compiler']=undefined;pane['captureActive']=false; // isolate the foundation's explicitly owned manual epoch from production rollover
   const view=crepe!.editor.action(ctx=>ctx.get(editorViewCtx)),dispatch=view.props.dispatchTransaction;
   view.setProps({dispatchTransaction:transaction=>{const before=view.state.doc;if(dispatch)dispatch.call(view,transaction);else view.updateState(view.state.applyTransaction(transaction).state);if(view.state.doc!==before)mirror(transaction);}});ensure(await scratchJournalCodecFingerprint(view.state.schema)===fingerprint,'live configured schema fingerprint');
   await compiler.begin(header);await production.begin(header);await validator.ready;pane['state']!.beginPendingEpoch(header);
   await wait(()=>audit.some(a=>a.after==='begun'),'initialization audit');
   const initialized=audit.filter(a=>a.after==='begun').at(-1).counts;
   ensure(initialized.parse===1&&initialized.serialize===0&&initialized.equivalent===0&&initialized.intent===0,'bounded epoch initialization');
   active=true;Object.assign(globalThis,{compileReady:index,compileDone:-1});await wait(()=>(globalThis as any).compileDone===index,'trusted body code and table inputs');
   for(const job of pending)await job;await wait(()=>audit.some(a=>a.after==='mirrored'&&a.throughSeq===sequence),'all mirrors audited');
   const before=audit.filter(a=>a.after==='mirrored').at(-1).counts;ensure(JSON.stringify(before)===JSON.stringify(initialized),'zero full-document work during mirrors '+JSON.stringify({initialized,before}));
   const checkpoint={...identity,type:'journal-checkpoint' as const,draftSeq:sequence,editId:`edit_${sequence}`,admissionVersion:1,admissionDigest:header.baseDigest};
   ensure(pane['state']!.compiledMarkdown===undefined,'reserved candidate has no old Markdown recovery snapshot');
   let requested:ReturnType<typeof compiler.compile>|undefined;
   pane['observer']={...pane['observer']!,expedite:captured=>{if(captured!==sequence)return false;requested=compiler.compile(checkpoint);return true;}};
   view.dom.dispatchEvent(new KeyboardEvent('keydown',{key:'s',ctrlKey:true,bubbles:true,cancelable:true}));
   ensure(requested,'actual Save action expedites its captured reserved generation');
   ensure(!posted.some(message=>message.type==='save'),'Save cannot post before compile/proof/ack');
   const compiled=await requested!;ensure(compiled.allowed,'compiled candidate allowed');if(!compiled.allowed)throw Error(compiled.reason);
   ensure(pane['state']!.checkpoint(checkpoint,view.state.doc,compiled.markdown),'fill reserved identity without creating another edit');
   ensure(pane['state']!.validating(sequence,1,header.baseDigest),'independent proof admission');
   const actualIntent=await scratchIntentDigest(view.state.doc,view.state.schema);ensure(compiled.expectedIntent===actualIntent,'worker replay matches actual live document intent');
   if(item.name==='CRLF-rich')ensure(!/(?<!\r)\n/.test(compiled.markdown),'preserve CRLF');
   for(const frame of frames)await production.mirror(frame);const packaged=await production.compile(checkpoint);ensure(packaged.allowed&&packaged.markdown===compiled.markdown&&packaged.expectedIntent===actualIntent,'actual packaged compiler fidelity');
   const proofIdentity={paneSessionId:header.paneSessionId,draftSeq:sequence,editId:`edit_${sequence}`,baseVersion:1,baseDigest:header.baseDigest};
   const proof=await validator.run({source:item.source,draft:compiled.markdown,baseKey:`1:${header.baseDigest}`,expectedIntent:actualIntent,identity:proofIdentity,qualification:true});ensure(proof.allowed&&proof.ticket,'separate configured-codec proof required '+JSON.stringify({name:item.name,proof,source:item.source,draft:compiled.markdown,actual:view.state.doc.toJSON(),parsed:crepe!.editor.action(ctx=>scratchConfiguredCodec(ctx).parse(compiled.markdown).toJSON())}));
   ensure(pane['flusher'].waiting&&!posted.some(message=>message.type==='save'),'completed proof does not finish Save');
   pane['validator']=validator;pane['candidateProof']=proof.ticket;ensure(validator.acceptCandidate(proof.ticket),'browser proof acceptance');
   ensure(pane['state']!.authorize(sequence,1,header.baseDigest,proof.ticket?.digest),'same reserved sequence authorizes only after proof');
   ensure(!posted.some(message=>message.type==='save'),'authorization alone is not native acknowledgement');
   await pane.receive({type:'apply-ack',paneSessionId:header.paneSessionId,draftSeq:sequence,editId:`edit_${sequence}`,version:2,digest:await scratchBrowserDigest(compiled.markdown),markdown:compiled.markdown});
   await wait(()=>posted.filter(message=>message.type==='save').length===1,'captured Save waits for exact acknowledgement');
   const copy=await production.recover(checkpoint);ensure(copy.text===compiled.markdown&&copy.format==='markdown','explicit replay recovery copy');
   const recovery=createScratchBrowserCompiler(trusted);try{await recovery.ready;await recovery.begin(header);for(const frame of frames)await recovery.mirror(frame);const replay=await recovery.recover(checkpoint);ensure(replay.text===compiled.markdown,'fresh worker durable-prefix replay');}finally{recovery.dispose();}
   // Markdown cannot represent a mark applied to whitespace alone. Preserve
   // strict intended-document proof; compilation never grants source authority.
   let space=-1;view.state.doc.descendants((node,at)=>{if(space<0&&node.isText&&node.text?.startsWith('Body '))space=at+4;});ensure(space>=0,'negative mark target');
   view.dispatch(view.state.tr.addMark(space,space+1,view.state.schema.marks['strong']!.create({marker:'*'})));await pending.at(-1);
   const negativeCheckpoint={...checkpoint,draftSeq:sequence,editId:`edit_${sequence}`},negative=await compiler.compile(negativeCheckpoint);ensure(negative.allowed,'negative compiles but cannot authorize');
   if(negative.allowed){const refused=await validator.run({source:item.source,draft:negative.markdown,baseKey:`1:${header.baseDigest}`,expectedIntent:negative.expectedIntent,identity:{...proofIdentity,draftSeq:sequence,editId:`edit_${sequence}`}});ensure(!refused.allowed&&!refused.ticket,'nonrepresentable intent refuses without ticket');}
   const localText=view.state.doc.textBetween(0,view.state.doc.content.size,'\n','\n');
   pane['fail']('Explicit pending recovery qualification');
   ensure(pane['retainedDraft'].hidden&&pane['retainedDraft'].value==='','uncompiled failure never exposes the older Markdown checkpoint');
   ensure(!pane['recoveryPlain'].hidden,'explicit pending recovery action remains available');
   pane['recoveryPlain'].click();await wait(()=>!pane['retainedDraft'].hidden,'current local plain text recovery');
   ensure(pane['retainedDraft'].value===localText,'explicit replay reconstructs the latest reserved local Doc');
   rows.push({name:item.name,source:item.source,markdown:compiled.markdown,actualIntent,expectedIntent:compiled.expectedIntent,fingerprint,header,durableFrames:frames.filter(frame=>frame.toSeq<=compiled.checkpoint.draftSeq),unpersistedTail:frames.at(-1),frames:compiled.checkpoint.draftSeq,before,explicitSave:true,localRecovery:true,nonrepresentableRefused:true,proof:proof.proof,recovery:true,packaged:true});
  }finally{active=false;compiler.dispose();production.dispose();validator.dispose();await pane.dispose();root.remove();}
 }
 const pre=document.createElement('pre');pre.id='scratch-result';pre.textContent=JSON.stringify({rows});document.body.append(pre);
})().catch(error=>{const pre=document.createElement('pre');pre.id='scratch-error';pre.textContent=String(error?.stack??error);document.body.append(pre);});
