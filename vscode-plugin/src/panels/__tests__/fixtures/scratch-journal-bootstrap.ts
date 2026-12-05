/** Read-only production-bootstrap fixtures have no native store. This fixed
 * host stub negotiates v2 and acknowledges only an empty base; it never emits
 * an edit receipt or authorizes source, and is not durability evidence. */
export const scratchJournalBootstrap = `
function scratchFixtureJournal(message){
 const deliver=value=>queueMicrotask(()=>window.dispatchEvent(new MessageEvent('message',{data:value})));
 if(message.type==='journal-negotiate'){deliver({type:'journal-capability',schemaVersion:2,documentUri:'file:///fixture/'+message.paneSessionId+'.md',windowSessionId:'fixture_window',paneSessionId:message.paneSessionId,codecFingerprint:message.codecFingerprint});return true;}
 if(message.type==='journal-open'){const {type,markdown,startSeq,...identity}=message;deliver({...identity,type:'journal-receipt',durableThroughSeq:startSeq});return true;}
 return false;
}
`;
