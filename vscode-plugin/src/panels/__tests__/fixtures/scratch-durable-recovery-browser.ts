import { ScratchEditorPane } from './scratch-pane-fixture.js';
import { ScratchRecoveryAssembly, scratchRecoveryPackets } from '../../scratch-recovery-transfer.js';
import { createScratchBackgroundCodec } from '../../scratch-markdown-codec.js';
void (async () => {
  const records = JSON.parse(document.getElementById('durable-records')!.textContent!);
  const formats = JSON.parse(document.getElementById('durable-formats')?.textContent ?? '[]');
  const copies = [];
  for (const [index,record] of records.entries()) {
    const root=document.createElement('main');document.body.append(root);
    const paneSessionId=`recovery_${index}`,requestId=`request_${index}`,assembly=new ScratchRecoveryAssembly('journal-recovery-output',paneSessionId,requestId);
    let result:{text:string;format:'markdown'|'plain-text'}|undefined;
    const pending:Promise<void>[]=[],posted:any[]=[];
    const pane=new ScratchEditorPane(root,{paneSessionId,post:message=>{
      posted.push(message);
      if(message.type==='journal-recovery-output')pending.push(assembly.receive(message).then(copy=>{if(copy)result=copy;}));
      if(message.type==='asset-request'&&message.action==='resolve-image')queueMicrotask(()=>{void pane.receive({type:'asset-result',paneSessionId,requestId:message.requestId,href:message.href,displayUrl:message.href});});
    }});
    try {
      // Recovery is also available before the editor's asynchronous opening
      // finishes: its transfer must not consume the small state-message queue.
      const format=formats[index]??'markdown';
      const packets=await scratchRecoveryPackets('journal-recovery-input',paneSessionId,requestId,JSON.stringify(record),format);
      for(const packet of packets)await pane.receive(packet);
      for(const job of pending)await job;
      if(!result)throw Error('Missing recovered copy');
      if(posted.some(message=>['draft','journal-draft','send-selection'].includes(message.type)))throw Error('Recovery gained source/chat authority');
      let plainReferenceExact=false;
      if(format==='plain-text'){
        const reference=JSON.parse(document.getElementById('durable-reference')!.textContent!);
        const codec=await createScratchBackgroundCodec(),expected=codec.parse(reference);
        plainReferenceExact=result.text===expected.textBetween(0,expected.content.size,'\n','\n');
        if(!plainReferenceExact)throw Error('Plain copy differs from independent golden Markdown projection');
      }
      copies.push({...result,plainReferenceExact,checkpoint:{draftSeq:record.durableThroughSeq}});
    } finally { await pane.dispose();root.remove(); }
  }
  const pre=document.createElement('pre');pre.id='scratch-result';pre.textContent=JSON.stringify(copies);document.body.append(pre);
})().catch(error=>{const pre=document.createElement('pre');pre.id='scratch-error';pre.textContent=String(error?.stack??error);document.body.append(pre);});
