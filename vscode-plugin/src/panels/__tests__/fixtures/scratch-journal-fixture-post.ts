/** In-memory journal compatibility for legacy test hosts. Never durability or
 * native source-proof evidence; production qualification uses the real store. */
import {ScratchPendingJournal,type ScratchJournalHeader} from '../../scratch-pending-journal.js';
import type {ScratchEditorToHost} from '../../scratch-editor-protocol.js';
export function scratchFixtureJournalPost(post:(message:ScratchEditorToHost)=>void,deliver:(value:unknown)=>void):(message:ScratchEditorToHost)=>void{
 let journal:ScratchPendingJournal|undefined;
 const send=(value:unknown)=>queueMicrotask(()=>deliver(value));
 const receipt=(header:ScratchJournalHeader,through:number)=>{const {type:_type,markdown:_markdown,startSeq:_startSeq,...identity}=header;send({...identity,type:'journal-receipt',durableThroughSeq:through});};
 return message=>{
  if(message.type==='journal-negotiate'){send({type:'journal-capability',schemaVersion:2,documentUri:`file:///fixture/${message.paneSessionId}.md`,windowSessionId:'fixture_window',paneSessionId:message.paneSessionId,codecFingerprint:message.codecFingerprint});return;}
  if(message.type==='journal-open'){journal=new ScratchPendingJournal(message);receipt(journal.header,journal.throughSeq);return;}
  if(message.type==='journal-frame'){if(!journal)throw Error('Missing fixture journal');journal.admit(message);receipt(journal.header,journal.throughSeq);return;}
  post(message.type==='journal-draft'?message.draft:message);
 };
}
