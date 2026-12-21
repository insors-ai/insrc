import { QUEUE_RECORD_BOUND } from './chat-queue-store.js';
import { MAX_ATTACHMENTS_PER_MESSAGE } from './attachment-store.js';
import { QA_MIGRATION_LIMITS } from './qa-migration-metadata.js';
import { qaImportOriginalJson } from './qa-generation-stage.js';
import { join,basename } from 'node:path';
import { QaNativeFiles } from './qa-migration-files.js';
import { projectChatSessionsRoot } from './project-local-store.js';
import { queuePathOf } from './chat-queue-identity.js';
import type { QaLegacySnapshot } from './qa-legacy-snapshot.js';
/** Native migration action ledger. Browser packets contain choices, never roots,
 * creation proofs, historical grants or permission to restore a provider handle. */
import { createHash } from 'node:crypto';
import type { LeaseClaim,SqliteDatabase } from './chat-queue-store.js';
import type { QaTransferLedger,QaTransferReservation,QaTransferReceipt } from './qa-transfer-ledger.js';
import { qaTransferRowHash } from './qa-transfer-ledger.js';
import type { QaTransferDestinationResult } from './qa-transfer-destination.js';
import { readQaVerifiedGeneration,resolveQaPublishedAttachment } from './qa-generation-selection.js';
import type { QaVerifiedGeneration } from './qa-generation-selection.js';
import { observeProcess,processDeparted } from './session-lock.js';
import { verifyQaImportGuards } from './qa-import-guards.js';
import type { AttachmentRef } from './attachment-store.js';
import type { QaProducerIntent } from './qa-origin-binding.js';
import { readQaProducerIntent } from './qa-origin-binding.js';
const digest=(v:unknown)=>createHash('sha256').update(JSON.stringify(v)).digest('hex');
const id=(v:unknown):v is string=>typeof v==='string'&&/^[a-zA-Z0-9_-]{1,128}$/.test(v);
export interface QaMigrationTarget {readonly repoKey:string;readonly sessionId:string;readonly generationId:string;readonly migrationId:string;readonly viewGeneration:number}
export interface QaMigrationSelection {readonly seq:number;readonly hash:string}
export interface QaMigrationAction {readonly type:'migration-action';readonly target:QaMigrationTarget;readonly revision:number;readonly actionId:string;readonly action:'resume'|'skip'|'fresh-chat'|'review-resend'|'confirm-resend'|'continue';readonly selected:readonly QaMigrationSelection[];readonly confirmation?:string|undefined;readonly operationId?:string|undefined}
export interface QaMigrationProjection {readonly target:QaMigrationTarget;readonly revision:number;readonly rows:readonly {seq:number;hash:string;kind:'never-started'|'uncertain';state:string;preview:string}[];readonly unavailableRows:number;readonly retained:number;readonly canRecover:boolean;readonly retainedOffset:number;readonly retainedItems:readonly {key:string;label:string;bytes:number}[];readonly retainedNext?:number|undefined;readonly pendingAction?:string|undefined;readonly completedAction?:string|undefined}
export type QaMigrationResult={kind:'stale'|'retained';message:string}|{kind:'warning';confirmation:string;message:string}|{kind:'committed';actionId:string;destinationSessionId?:string|undefined};
export interface QaMigrationTransferAuthority {readonly kind:'native-migration-transfer'}
interface TransferProof {current():boolean;allows(row:Record<string,unknown>):boolean;resolve(ref:AttachmentRef):string}
const transfers=new WeakMap<QaMigrationTransferAuthority,TransferProof>();
export function readQaMigrationTransfer(token:QaMigrationTransferAuthority|undefined):TransferProof|undefined {const p=token&&transfers.get(token);return p?.current()?p:undefined;}
const stale=():QaMigrationResult=>({kind:'stale',message:'Migration state or selection changed. Refresh status; saved work remains held.'});
function closed(v:unknown,keys:readonly string[]):v is Record<string,unknown>{return !!v&&typeof v==='object'&&!Array.isArray(v)&&Object.keys(v).every(k=>keys.includes(k));}
export function parseQaMigrationAction(v:unknown):QaMigrationAction|undefined{
  if(!closed(v,['type','target','revision','actionId','action','selected','confirmation','operationId'])||v['type']!=='migration-action'||!id(v['actionId'])||!Number.isSafeInteger(v['revision'])||Number(v['revision'])<0||!['resume','skip','fresh-chat','review-resend','confirm-resend','continue'].includes(String(v['action']))||!closed(v['target'],['repoKey','sessionId','generationId','migrationId','viewGeneration'])||Object.keys(v['target']).length!==5)return undefined;
  const t=v['target'];if(!['repoKey','sessionId','generationId','migrationId'].every(k=>typeof t[k]==='string'&&String(t[k]).length>0&&String(t[k]).length<=256)||!Number.isSafeInteger(t['viewGeneration'])||Number(t['viewGeneration'])<0||!Array.isArray(v['selected'])||v['selected'].length>QUEUE_RECORD_BOUND||v['selected'].some(s=>!closed(s,['seq','hash'])||Object.keys(s).length!==2||!Number.isSafeInteger(s['seq'])||Number(s['seq'])<1||typeof s['hash']!=='string'||!/^[a-f0-9]{64}$/.test(s['hash']))||new Set(v['selected'].map(s=>s['seq'])).size!==v['selected'].length||v['confirmation']!==undefined&&!id(v['confirmation'])||v['operationId']!==undefined&&!id(v['operationId']))return undefined;
  return structuredClone(v) as unknown as QaMigrationAction;
}
export function parseQaMigrationCopy(value:unknown):{target:QaMigrationTarget;revision:number;selected:readonly QaMigrationSelection[]}|undefined{
  if(!closed(value,['type','target','revision','selected'])||value['type']!=='migration-copy'||Object.keys(value).length!==4)return undefined;
  const parsed=parseQaMigrationAction({...value,type:'migration-action',actionId:'copy',action:'skip'});return parsed?{target:parsed.target,revision:parsed.revision,selected:parsed.selected}:undefined;
}
interface Operation {version:1;command:QaMigrationAction;fingerprint:string;owner:LeaseClaim;intent:QaProducerIntent;phase:'warning'|'prepared'|'committed';confirmation?:string;destinationSessionId?:string}
export interface QaMigrationRecovery {
  project(sessionId:string,viewGeneration:number,retainedAfter?:number):QaMigrationProjection|undefined;
  bytes(target:QaMigrationTarget,revision:number,key:string):{name:string;bytes:Buffer}|undefined;
  text(target:QaMigrationTarget,revision:number,selected:readonly QaMigrationSelection[]):string|undefined;
  execute(action:QaMigrationAction,owner:LeaseClaim,intent:QaProducerIntent,prepare:(r:QaTransferReservation)=>Promise<QaTransferDestinationResult>):Promise<QaMigrationResult>;
}
export function createQaMigrationRecovery(db:SqliteDatabase,generation:QaVerifiedGeneration,ledger:QaTransferLedger,write:<T>(f:()=>T)=>T):QaMigrationRecovery{
  const opened=readQaVerifiedGeneration(generation),repoKey=opened.identity.repoKey,migrationId=String((JSON.parse(String(db.prepare("SELECT value FROM meta WHERE key='qa_migration_staged_receipt'").get()?.['value'])) as {migrationId:string}).migrationId);
  const sourceFiles=new QaNativeFiles();let snapshot:QaLegacySnapshot;
  try{const bytes=sourceFiles.read(join(opened.paths.chatHome,'migration','source-snapshot.json'),QA_MIGRATION_LIMITS.metadataBytes);const receipt=JSON.parse(String(db.prepare("SELECT value FROM meta WHERE key='qa_migration_staged_receipt'").get()?.['value'])) as {sourceSnapshotHash:string};if(createHash('sha256').update(bytes).digest('hex')!==receipt.sourceSnapshotHash)throw Error('Retained inventory changed');snapshot=JSON.parse(bytes.toString('utf8')) as QaLegacySnapshot;}finally{sourceFiles.close();}
  const identity=opened.identity,visibleRoots=new Map(snapshot.roots.filter(r=>r.kind==='workspace'?r.path===projectChatSessionsRoot(identity.workspaceRoot):r.kind==='profile'?r.path===join(identity.globalStorageRoot,'chat-sessions',identity.workspaceKey):r.path.startsWith(identity.insrcHome+'/')).map(r=>[r.id,r]));
  const ownQueue=createHash('sha256').update(queuePathOf(identity.insrcHome,identity.repoKey)).digest('hex');
  const retained=db.prepare('SELECT key,source,sha256,bytes FROM qa_import_items WHERE active_path IS NULL ORDER BY key').all().filter(row=>visibleRoots.has(String(row['source']).split('/')[0]!)||String(row['source']).split('/')[0]===ownQueue);
  const previews=new Map<number,{hash:string;preview:string}>();
  const originalMatches=(row:Record<string,unknown>,seq:number):boolean=>{
    const text=db.prepare('SELECT original_json FROM qa_import_queue WHERE seq=?').get(seq)?.['original_json'];if(typeof text!=='string')return false;
    const expected=JSON.parse(text) as Record<string,unknown>,normalized=Object.fromEntries(Object.entries(row).map(([k,v])=>{const e=expected[k];return [k,e&&typeof e==='object'&&Object.keys(e).join(',')==='integer'&&typeof v==='number'&&Number.isSafeInteger(v)?BigInt(v):v];}));
    return qaImportOriginalJson(normalized)===text;
  };
  const supported=(row:Record<string,unknown>):boolean=>{
    if(typeof row['text']!=='string'||row['text'].includes('\0')||typeof row['attachments_json']!=='string'||typeof row['turn_id']!=='string'||typeof row['key']!=='string'||!['typed','review-pane'].includes(String(row['origin']))||!['seq','attempts','created_at','updated_at'].every(k=>typeof row[k]==='number'&&Number.isSafeInteger(row[k])&&Number(row[k])>=0))return false;
    try{const refs=JSON.parse(row['attachments_json']) as unknown;return Array.isArray(refs)&&refs.length<=MAX_ATTACHMENTS_PER_MESSAGE&&refs.every(r=>!!r&&typeof r==='object'&&Object.keys(r).sort().join(',')==='id,kind,name,path,size');}catch{return false;}
  };
  // One bounded row at a time during native opening. Status refreshes consume
  // only IDs/classes and cached previews; they never rehash full message bodies.
  for(const entry of db.prepare("SELECT seq FROM qa_import_rows WHERE state='held'").all()){
    const seq=Number(entry['seq']),row=db.prepare('SELECT * FROM messages WHERE seq=?').get(seq);
    if(row&&supported(row)&&originalMatches(row,seq))previews.set(seq,{hash:qaTransferRowHash(row),preview:Buffer.from(String(row['text']).slice(0,160)).toString('utf8')});
  }
  const views=new Map<string,QaMigrationTarget>(),flights=new Map<string,Promise<QaMigrationResult>>();let acting=false;
  const current=()=>{const n=readQaVerifiedGeneration(generation);if(n.paths.queuePath!==opened.paths.queuePath||!verifyQaImportGuards(db))throw Error('Migration custody changed');};
  db.function?.('insrc_generation_import_action_writer',()=>{current();if(!acting)throw Error('Migration action is not admitted');return 1;});
  const mutate=<T>(fn:()=>T):T=>write(()=>{current();acting=true;try{return fn();}finally{acting=false;}});
  const pendingKey=(sessionId:string)=>'qa_migration_pending/'+digest([migrationId,sessionId]);
  const key=(actionId:string)=>'qa_migration_action/'+digest([migrationId,actionId]);
  const saved=(actionId:string):Operation|undefined=>{const text=db.prepare('SELECT value FROM meta WHERE key=?').get(key(actionId))?.['value'];if(text===undefined)return undefined;const value=JSON.parse(String(text)) as Operation;if(value.version!==1||value.command.actionId!==actionId||!parseQaMigrationAction(value.command)||!['warning','prepared','committed'].includes(value.phase)||!readQaProducerIntent(value.intent)||value.intent.resumeSessionId!==undefined||value.fingerprint!==digest(value.command))throw Error('Migration operation changed');return value;};
  const save=(op:Operation)=>db.prepare('INSERT INTO meta(key,value) VALUES(?,?) ON CONFLICT(key) DO UPDATE SET value=excluded.value').run(key(op.command.actionId),JSON.stringify(op));
  const native=(owner:LeaseClaim)=>{const actual=observeProcess(process.pid),presence=db.prepare('SELECT pid,pid_started_at FROM presence WHERE window_key=?').get(owner.windowKey);return actual.kind==='present'&&owner.pid===process.pid&&owner.pidStartedAt===actual.startedAt&&presence?.['pid']===process.pid&&presence['pid_started_at']===actual.startedAt;};
  const session=(sessionId:string)=>db.prepare('SELECT * FROM qa_import_sessions WHERE session_id=? AND migration_id=?').get(sessionId,migrationId);
  const revision=(sessionId:string)=>Number(session(sessionId)?.['revision']??0);
  const validTarget=(t:QaMigrationTarget)=>t.repoKey===repoKey&&t.generationId===opened.generationId&&t.migrationId===migrationId&&JSON.stringify(views.get(t.sessionId))===JSON.stringify(t);
  const selectedRows=(a:QaMigrationAction)=>a.selected.map(s=>{const row=db.prepare('SELECT * FROM messages WHERE seq=? AND session_id=?').get(s.seq,a.target.sessionId),hold=db.prepare('SELECT * FROM qa_import_rows WHERE seq=? AND session_id=?').get(s.seq,a.target.sessionId);if(!row||!hold||hold['state']!=='held'||!supported(row)||!originalMatches(row,s.seq)||qaTransferRowHash(row)!==s.hash||db.prepare('SELECT session_id FROM session_leases WHERE seq=?').get(s.seq)){previews.delete(s.seq);throw Error('Migration selection changed');}return {row,hold};});
  const acceptedReceipt=(op:Operation):QaTransferReceipt|undefined=>{const receipt=ledger.receipt(op.command.actionId);if(!receipt)return undefined;if(receipt.commandHash!==digest({repoKey,queuePath:opened.paths.queuePath,sourceSessionId:op.command.target.sessionId,recoveryId:op.command.actionId,selected:[...op.command.selected].sort((a,b)=>a.seq-b.seq),intent:op.intent})||receipt.sourceSessionId!==op.command.target.sessionId||receipt.moved.length!==op.command.selected.length||receipt.moved.some((m,i)=>m.sourceSeq!==[...op.command.selected].sort((a,b)=>a.seq-b.seq)[i]?.seq))throw Error('Migration transfer differs from admitted selection');return receipt;};
  const finish=(op:Operation,receipt?:QaTransferReceipt):QaMigrationResult=>mutate(()=>{
    const prior=saved(op.command.actionId);if(!prior||prior.fingerprint!==op.fingerprint)return stale();
    if(prior.phase==='committed')return {kind:'committed',actionId:op.command.actionId,...(prior.destinationSessionId?{destinationSessionId:prior.destinationSessionId}:{})};
    for(const item of op.command.selected)db.prepare("UPDATE qa_import_rows SET state=? WHERE seq=? AND session_id=? AND state='held'").run(op.command.action==='skip'?'skipped':'released',item.seq,op.command.target.sessionId);
    const done:Operation={...op,phase:'committed',...(receipt?{destinationSessionId:receipt.destinationSessionId}:{})};save(done);
    return {kind:'committed',actionId:op.command.actionId,...(receipt?{destinationSessionId:receipt.destinationSessionId}:{})};
  });
  const port:QaMigrationRecovery={
    project(sessionId,viewGeneration,retainedAfter=0){try{current();if(!id(sessionId)||!Number.isSafeInteger(viewGeneration)||viewGeneration<0||!Number.isSafeInteger(retainedAfter)||retainedAfter<0||retainedAfter>retained.length)return undefined;const target={repoKey,sessionId,generationId:opened.generationId,migrationId,viewGeneration};views.set(sessionId,target);
      const rows=db.prepare("SELECT r.seq,r.class,r.state AS import_state,m.seq AS present FROM qa_import_rows r LEFT JOIN messages m ON r.seq=m.seq WHERE r.session_id=? AND r.state='held' ORDER BY r.seq").all(sessionId);
      return {target,revision:revision(sessionId),rows:rows.flatMap(r=>{const cached=r['present']!=null?previews.get(Number(r['seq'])):undefined;return cached?[{seq:Number(r['seq']),hash:cached.hash,kind:r['class']==='never-started'?'never-started' as const:'uncertain' as const,state:String(r['import_state']),preview:cached.preview}]:[];}),unavailableRows:rows.filter(r=>r['present']==null||!previews.has(Number(r['seq']))).length,retained:retained.length,canRecover:!!session(sessionId),retainedOffset:retainedAfter,retainedItems:retained.slice(retainedAfter,retainedAfter+20).map(row=>{const [root,...parts]=String(row['source']).split('/');return {key:String(row['key']),label:(visibleRoots.get(root!)?.kind??'queue')+' / '+parts.map(decodeURIComponent).join('/'),bytes:Number(row['bytes'])};}),...(retainedAfter+20<retained.length?{retainedNext:retainedAfter+20}:{}),...(()=>{const pending=db.prepare('SELECT value FROM meta WHERE key=?').get(pendingKey(sessionId))?.['value'];if(typeof pending!=='string')return {};const record=saved(pending);return record?.phase==='prepared'?{pendingAction:pending}:record?.phase==='committed'&&record.destinationSessionId&&acceptedReceipt(record)?{completedAction:pending}:{};})()};
    }catch{return undefined;}},
    bytes(target,expectedRevision,key){const files=new QaNativeFiles();try{current();if(!validTarget(target)||revision(target.sessionId)!==expectedRevision||!/^[a-f0-9]{64}$/.test(key))return undefined;const row=retained.find(r=>r['key']===key);if(!row||Number(row['bytes'])>16*1024*1024)return undefined;const bytes=files.verifiedRange(join(opened.paths.chatHome,'migration','retained',key),String(row['sha256']),Number(row['bytes']),0,Math.max(1,Number(row['bytes'])));const name=basename(decodeURIComponent(String(row['source']).split('/').at(-1)!));return {name:/^[a-zA-Z0-9._-]{1,128}$/.test(name)?name:'recovery-'+key+'.bin',bytes};}catch{return undefined;}finally{files.close();}},
    text(target,expectedRevision,selection){try{current();if(!validTarget(target)||revision(target.sessionId)!==expectedRevision||selection.length>QUEUE_RECORD_BOUND)return undefined;const budget=selection.length?db.prepare('SELECT SUM(length(CAST(text AS BLOB))) AS n FROM messages WHERE session_id=? AND seq IN ('+selection.map(()=>'?').join(',')+')').get(target.sessionId,...selection.map(s=>s.seq))?.['n']:0;if(Number(budget)>16*1024*1024)return undefined;return selectedRows({type:'migration-action',target,revision:revision(target.sessionId),actionId:'copy',action:'skip',selected:selection}).map(s=>String(s.row['text'])).join('\n\n');}catch{return undefined;}},
    async execute(unsafe,owner,unsafeIntent,prepare){
      const parsed=parseQaMigrationAction(unsafe),intent=readQaProducerIntent(unsafeIntent);if(!parsed||!intent||intent.resumeSessionId!==undefined)return stale();let action:QaMigrationAction=parsed;
      let op:Operation;
      try{const admitted=mutate(()=>{
        if(!validTarget(action!.target)||!native(owner)||!session(action!.target.sessionId))return undefined;
        if(action!.action==='continue'){
          if(!action!.operationId||action!.selected.length||revision(action!.target.sessionId)!==action!.revision)return undefined;
          const prior=saved(action!.operationId);if(!prior||prior.command.target.sessionId!==action!.target.sessionId||prior.phase==='warning')return undefined;
          if(prior.phase==='committed')return prior;
          const same=prior.owner.windowKey===owner.windowKey&&prior.owner.pid===owner.pid&&prior.owner.pidStartedAt===owner.pidStartedAt;
          if(!same&&!processDeparted(observeProcess(prior.owner.pid),prior.owner.pidStartedAt))return undefined;
          const resumed={...prior,owner:{...owner}};save(resumed);return resumed;
        }
        const prior=saved(action!.actionId);
        if(prior){if(prior.fingerprint!==digest(action)||prior.owner.windowKey!==owner.windowKey||prior.owner.pid!==owner.pid||prior.owner.pidStartedAt!==owner.pidStartedAt)return undefined;return prior;}
        if(revision(action.target.sessionId)!==action.revision||session(action.target.sessionId)?.['state']==='read-only'&&action.action!=='fresh-chat')return undefined;
        const pending=db.prepare('SELECT value FROM meta WHERE key=?').get(pendingKey(action.target.sessionId))?.['value'];if(typeof pending==='string'&&saved(pending)?.phase==='prepared')return undefined;
        const rows=selectedRows(action);if(action.action!=='fresh-chat'&&!rows.length||action.action==='fresh-chat'&&rows.length)return undefined;
        if(action.action==='resume'&&rows.some(r=>r.hold['class']!=='never-started'||r.row['state']!=='queued'||r.row['attempts']!==0))return undefined;
        if(['review-resend','confirm-resend'].includes(action.action)&&rows.some(r=>r.hold['class']==='never-started'))return undefined;
        if(action.action==='confirm-resend'){
          const warning=action.confirmation&&saved(action.confirmation);if(!warning||warning.phase!=='warning'||warning.command.action!=='review-resend'||warning.command.revision!==action.revision||JSON.stringify(warning.command.target)!==JSON.stringify(action.target)||JSON.stringify(warning.command.selected)!==JSON.stringify(action.selected))return undefined;
        }
        const next:Operation={version:1,command:action,fingerprint:digest(action),owner:{...owner},intent,phase:action.action==='review-resend'?'warning':'prepared'};
        if(next.phase==='warning')next.confirmation=action.actionId;else db.prepare('UPDATE qa_import_sessions SET revision=revision+1 WHERE session_id=?').run(action.target.sessionId);
        save(next);if(next.phase==='prepared')db.prepare('INSERT INTO meta(key,value) VALUES(?,?) ON CONFLICT(key) DO UPDATE SET value=excluded.value').run(pendingKey(action.target.sessionId),action.actionId);return next;
      });if(!admitted)return stale();op=admitted;}catch{return stale();}
      action=op.command;
      if(op.phase==='warning')return {kind:'warning',confirmation:op.confirmation!,message:'This message may already have been delivered. Confirming creates a new send in an independent chat; the prior outcome remains uncertain.'};
      if(op.phase==='committed'){if(op.command.action!=='skip'&&!acceptedReceipt(op))return stale();return {kind:'committed',actionId:action.actionId,...(op.destinationSessionId?{destinationSessionId:op.destinationSessionId}:{})};}
      const existing=flights.get(action.actionId);if(existing)return existing;
      const work=(async():Promise<QaMigrationResult>=>{try{
        if(action.action==='skip')return finish(op);
        let receipt=acceptedReceipt(op);
        if(!receipt){
          const proof:QaMigrationTransferAuthority=Object.freeze({kind:'native-migration-transfer'});
          const live=()=>{try{current();const record=saved(action.actionId);return record?.phase==='prepared'&&record.fingerprint===op.fingerprint&&native(owner);}catch{return false;}};
          transfers.set(proof,{current:live,allows(row){if(!live()||row['session_id']!==action.target.sessionId)return false;const selected=action.selected.find(s=>s.seq===row['seq']);if(!selected||selected.hash!==qaTransferRowHash(row))return false;const hold=db.prepare('SELECT class,state FROM qa_import_rows WHERE seq=?').get(selected.seq);return hold?.['state']==='held'&&(action.action==='resume'?hold['class']==='never-started':action.action==='confirm-resend'&&hold['class']!=='never-started');},resolve(ref){if(!live()||!selectedRows(action).some(s=>(JSON.parse(String(s.row['attachments_json'])) as AttachmentRef[]).some(a=>JSON.stringify(a)===JSON.stringify(ref))))throw Error('Migration attachment is outside admitted selection');return resolveQaPublishedAttachment(generation,ref);}});
          const reserved=ledger.reserve({sourceSessionId:action.target.sessionId,recoveryId:action.actionId,selected:action.selected,intent:op.intent},owner,proof);if(!reserved)return {kind:'retained',message:'Recovery could not be reserved. Keep this operation ID and refresh status.'};
          if(reserved.kind!=='committed')await prepare(reserved);
          receipt=acceptedReceipt(op);if(!receipt)return {kind:'retained',message:'Recovery preparation is retained. Refresh and resume the same operation; nothing was silently resent.'};
        }
        return finish(op,receipt);
      }catch{return {kind:'retained',message:'Recovery evidence is retained. Refresh status and retry the same operation.'};}})();flights.set(action.actionId,work);try{return await work;}finally{flights.delete(action.actionId);}
    },
  };return port;
}
