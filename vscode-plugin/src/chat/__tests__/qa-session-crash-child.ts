/** Owned child for S003 native publication qualification. Only fixture data; stdout is status-only. */
import { createHash } from 'node:crypto';
import { qaCanonicalJson } from '../../../../src/shared/chat-qa-validation.js';
import { writeSync } from 'node:fs';
import { join } from 'node:path';
import { createFileChatSessionStore, nodeSessionFilesFs, sessionPaths } from '../session-file-store.js';
import type { SessionFilesFs } from '../session-file-store.js';
import { createQaFileBinding } from '../qa-session-store.js';
import { qaPending, qaScope } from './qa-session-fixture.js';
const [dir,mode,point='none',value='false']=process.argv.slice(2);if(!dir||!mode)throw new Error('Missing fixture args');
const root=join(dir,'sessions'),lockRoot=join(dir,'locks'),paths=sessionPaths(root,qaScope.sessionId),record=qaPending();
const status=(data:unknown)=>writeSync(1,JSON.stringify(data)+'\n');
const freeze=new Int32Array(new SharedArrayBuffer(4));let appended=false,renamed=false;
function boundary(name:string){if(name===point){status({paused:name,pid:process.pid});Atomics.wait(freeze,0,0);}}
const fs:SessionFilesFs={...nodeSessionFilesFs,
 appendText(p,data){nodeSessionFilesFs.appendText(p,data);if(p===paths.rows){appended=true;boundary('rows');}},
 writeExclusive(p,data){nodeSessionFilesFs.writeExclusive!(p,data);if(p.startsWith(paths.head+'.'))boundary('temp');},
 writeText(p,data){nodeSessionFilesFs.writeText(p,data);if(mode==='metadata'&&p.startsWith(paths.head+'.'))boundary('temp');},
 syncFile(p){nodeSessionFilesFs.syncFile!(p);if(p===paths.rows&&appended)boundary('rows-sync');if(p.startsWith(paths.head+'.'))boundary('temp-sync');},
 rename(from,to){nodeSessionFilesFs.rename(from,to);if(to===paths.head){renamed=true;boundary('rename');}},
 syncDirectory(p){nodeSessionFilesFs.syncDirectory!(p);if(renamed&&p===root)boundary('directory');},
};
const store=createFileChatSessionStore({root,lockRoot,repoKey:qaScope.repoKey,fs});
const port=createQaFileBinding({root,lockRoot,paths,fs,context:{identity:record.identity,currentViewGeneration:()=>1,owns:()=>true,verifiesProducer:()=>true}});
if(mode==='read'){
 const inspection=await port.inspect();const r=inspection.records[0];const canonical=r?qaCanonicalJson(r):undefined;status({recordSha256:canonical?.ok?createHash('sha256').update(canonical.value).digest('hex'):undefined,read:true,kind:inspection.kind,capable:inspection.capability.safeToMutate,revision:r?.revision,phase:r?.phase,delivery:r?.delivery?.state,terminal:!!r?.terminal});
}else{
 let result;
 if(mode==='admit')result=await port.commitHost({kind:'admit',identity:record.identity,request:record.request,proof:{originTurnId:'origin',nativeSessionId:'test-native',terminalObserved:false,processExitVerified:false}});
 else if(mode==='resolve')result=await port.mutate({kind:'resolve',target:{identity:record.identity,expectedRevision:1,viewGeneration:1},resolutionId:'resolution',outcome:{kind:'cancelled'}});
 else if(mode==='patch')result=await port.mutate({kind:'patch-draft',target:{identity:record.identity,expectedRevision:1,viewGeneration:1},questionId:'q',answer:{questionId:'q',value:{type:'boolean',value:value==='true'}},activeQuestionId:'q'});
 else if(mode==='metadata'){const s=store.get(qaScope.sessionId);if(!s)throw new Error('Missing session');s.title='After metadata rewrite';store.save(s);result={ok:true};}
 else throw new Error('Unknown fixture mode');
 boundary('commit');status({done:true,ok:result.ok,...('record'in result?{revision:result.record.revision}:{}),...('code'in result?{code:result.code,current:result.current?.revision}:{})});
}
