/** Offline journal reconciliation. Sources and retained evidence are never
 * replaced/deleted; even abort is an additive disposition under native custody. */
import { createHash } from 'node:crypto';
import { lstatSync } from 'node:fs';
import { dirname,join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { acquireQaHostAdmission,assertQaNativeHostAdmission } from './qa-host-admission.js';
import type { QaHostAdmission } from './qa-host-admission.js';
import type { QaAtomicFileEvent } from './qa-migration-files.js';
import { QaNativeFiles } from './qa-migration-files.js';
import { qaGenerationPaths,readQaGenerationScope } from './qa-generation-paths.js';
import type { QaGenerationScope } from './qa-generation-paths.js';
import { inspectQaDurableGeneration,verifyQaDurableManifest,assertQaUnpublishedFileInventory } from './qa-generation-durable.js';
import { QaSourceQueues } from './qa-source-queues.js';
import { qaImportOriginalJson } from './qa-generation-stage.js';
import { readQaSourceRetirement,retireQaLegacySource,assertQaOfflineCensus,assertQaSourceSqlQuiescent,assertQaSourceFiles,syncQaMigrationQueue } from './qa-generation-publication.js';
import { parseQaMigrationJournal,parseQaGenerationPointer,QA_MIGRATION_LIMITS } from './qa-migration-metadata.js';
import type { QaMigrationJournal } from './qa-migration-metadata.js';
import { queuePathOf } from './chat-queue-identity.js';
import { readQaStorageCoverage } from './qa-storage-inventory.js';
import type { SqliteDatabase } from './chat-queue-store.js';
const hash=(v:string|Uint8Array)=>createHash('sha256').update(v).digest('hex');
const quote=(v:string)=>'"'+v.replaceAll('"','""')+'"';
const fail=(reason:string):never=>{throw Error('Offline chat maintenance refused: '+reason+'; retain source and destination evidence');};
const optional=(files:QaNativeFiles,path:string):string|undefined=>{try{return files.read(path,QA_MIGRATION_LIMITS.metadataBytes).toString('utf8');}catch(e){if((e as NodeJS.ErrnoException).code==='ENOENT')return undefined;throw e;}};
function writeSame(files:QaNativeFiles,path:string,text:string):void {const old=optional(files,path);if(old!==undefined){if(old!==text)return fail('conflicting-durable-record');files.completeAtomicWrite(path,Buffer.from(text));}else files.writeAtomic(path,Buffer.from(text));}
function assertUnused(db:DatabaseSync,preparedJournal=false):void {
  if(db.prepare("SELECT 1 FROM meta WHERE key='qa_generation_used' OR (?=0 AND key='qa_migration_journal_hash') LIMIT 1").get(preparedJournal?1:0))return fail('destination-used');
  for(const table of ['presence','session_leases','qa_gates','qa_continuations','qa_attempts','qa_controls','qa_transfers'])if(db.prepare('SELECT 1 FROM '+quote(table)+' LIMIT 1').get())return fail('destination-used');
  if(db.prepare("SELECT 1 FROM qa_import_sessions WHERE state NOT IN ('held','read-only') OR context_verified<>0 OR revision<>0 LIMIT 1").get()||db.prepare("SELECT 1 FROM qa_import_rows WHERE state NOT IN ('held','read-only') LIMIT 1").get())return fail('destination-used');
  const originals=new Map(db.prepare("SELECT seq,original_json FROM qa_import_queue WHERE disposition='held'").all().map(r=>[String(r['seq']),String(r['original_json'])]));
  const rows=db.prepare('SELECT * FROM messages ORDER BY seq');rows.setReadBigInts(true);let count=0;
  for(const row of rows.iterate()){if(originals.get(String(row['seq']))!==qaImportOriginalJson(row))return fail('destination-used');count++;}
  if(count!==originals.size)return fail('destination-used');
}
function writer(db:DatabaseSync,admission:QaHostAdmission,scope:QaGenerationScope,path:string,pinned:()=>void):void {
  const home=readQaGenerationScope(scope).insrcHome;
  const current=()=>{assertQaNativeHostAdmission(admission,home);pinned();readQaStorageCoverage(db as unknown as SqliteDatabase,path);return 1;};
  for(const name of ['insrc_queue_v3_writer','insrc_queue_v4_writer','insrc_queue_inventory_writer','insrc_generation_staging_writer'])db.function(name,current);
}
export type QaMaintenanceBoundary='before-abort'|'retired'|'pointer'|'complete';
export async function reconcileQaOfflineGeneration(scope:QaGenerationScope,generationId:string,action:'resume'|'abort',options:{ioCheckpoint?:((event:QaAtomicFileEvent)=>void);expectedMigrationId?:string;sourceScopes?:readonly QaGenerationScope[];checkpoint?:((point:QaMaintenanceBoundary)=>void)}={}):Promise<{state:'published'|'aborted';migrationId:string;generationId:string}>{
  const paths=qaGenerationPaths(scope,generationId),native=readQaGenerationScope(scope),sourcePath=queuePathOf(native.insrcHome,native.repoKey);
  const admission=acquireQaHostAdmission(native.insrcHome);if(!admission)return fail('maintenance-busy');
  const files=new QaNativeFiles(options.ioCheckpoint);let targetAdmission:QaHostAdmission|undefined;let to:DatabaseSync|undefined,from:DatabaseSync|undefined,sourceQueues:QaSourceQueues|undefined;
  try{
    assertQaOfflineCensus();
    const pin=(path:string)=>{const s=lstatSync(files.path(path),{bigint:true});if(!s.isFile()||s.nlink!==1n||!process.getuid||s.uid!==BigInt(process.getuid()))return fail('native-file');return s;};
    const pins=[{path:paths.queuePath,stat:pin(paths.queuePath)},{path:sourcePath,stat:pin(sourcePath)}];
    targetAdmission=acquireQaHostAdmission(paths.chatHome);if(!targetAdmission)return fail('destination-maintenance-busy');
    const pinned=()=>{sourceQueues?.assertPinned();assertQaNativeHostAdmission(admission,native.insrcHome);assertQaNativeHostAdmission(targetAdmission!,paths.chatHome);for(const p of pins){const s=pin(p.path);if(s.dev!==p.stat.dev||s.ino!==p.stat.ino)return fail('native-file-changed');}};
    to=new DatabaseSync(files.path(paths.queuePath));to.exec('PRAGMA synchronous=FULL; PRAGMA busy_timeout=1000');
    from=new DatabaseSync(files.path(sourcePath));from.exec('PRAGMA synchronous=FULL; PRAGMA busy_timeout=1000');
    const durable=inspectQaDurableGeneration(scope,generationId,to,files),base=join(paths.chatHome,'migration'),sources=options.sourceScopes??[scope];
    await verifyQaDurableManifest(durable.snapshot.manifest,paths.chatHome,to,files);pinned();
    const unused=(prepared=false)=>{assertUnused(to!,prepared);assertQaUnpublishedFileInventory(scope,generationId,to!,files);};
    const stagedText=optional(files,join(base,'journal.staged.json'));if(stagedText===undefined)return fail('no-complete-staged-journal');
    const staged=parseQaMigrationJournal(stagedText,scope,sources);
    if(options.expectedMigrationId!==undefined&&staged.migrationId!==options.expectedMigrationId)return fail('requested-migration-identity');
    if(staged.stage!=='staged'||staged.destination.generationId!==generationId||staged.migrationId!==durable.migrationId||staged.stageReceipt!==durable.stageHash||JSON.stringify(staged.manifest)!==JSON.stringify(durable.snapshot.manifest))return fail('journal-stage-identity');
    const source=staged.sources.find(s=>s.queuePath===sourcePath);if(!source)return fail('journal-source');
    sourceQueues=new QaSourceQueues(scope,sources,durable.snapshot,from,files,admission);sourceQueues.assertJournalSources(staged.sources);
    files.completeAtomicWrite(join(base,'journal.staged.json'),Buffer.from(stagedText));
    const abortedText=optional(files,join(base,'journal.aborted.json')),pointerText=optional(files,paths.activePointer),retirement=readQaSourceRetirement(from);
    writer(to,admission,scope,paths.queuePath,pinned);
    if(abortedText!==undefined){
      const aborted=parseQaMigrationJournal(abortedText,scope,sources);
      if(aborted.stage!=='aborted'||aborted.migrationId!==staged.migrationId||aborted.destination.generationId!==generationId||retirement||pointerText!==undefined)return fail('aborted-state-conflict');
      if(action!=='abort')return fail('migration-aborted');
      sourceQueues.begin();to.exec('BEGIN IMMEDIATE');sourceQueues.assertUnchanged();unused();assertQaSourceFiles(durable.snapshot,to,files);pinned();assertQaOfflineCensus();
      const proof=hash(JSON.stringify({migrationId:staged.migrationId,generationId,stageHash:durable.stageHash,sourceHash:source.logicalHash,disposition:'retain-all-evidence'}));
      if(JSON.stringify(aborted)!==JSON.stringify({...staged,stage:'aborted',stageReceipt:null,retirementReceipt:null,publicationReceipt:null,abortProof:proof}))return fail('abort-proof-conflict');
      files.completeAtomicWrite(join(base,'journal.aborted.json'),Buffer.from(abortedText));
      if(durable.phase==='staging')to.prepare("UPDATE meta SET value='aborted' WHERE key='qa_migration_stage'").run();to.exec('COMMIT');sourceQueues.rollback();syncQaMigrationQueue(paths.queuePath,to,files);
      return {state:'aborted',migrationId:staged.migrationId,generationId};
    }
    if(retirement&&action==='abort')return fail('forward-recovery-required');
    const expectedRetirement=JSON.stringify({version:1,migrationId:staged.migrationId,repoKey:native.repoKey,generationId,stageHash:durable.stageHash,sourceHash:source.logicalHash});
    if(retirement&&retirement.receipt!==expectedRetirement)return fail('retired-source-identity-or-drift');
    sourceQueues.assertUnchanged(retirement?.receipt);assertQaSourceFiles(durable.snapshot,to,files);pinned();
    if(action==='abort'){
      if(retirement||pointerText!==undefined||durable.phase!=='staging'||optional(files,join(base,'journal.retired.json'))!==undefined||optional(files,join(base,'journal.published.json'))!==undefined)return fail('forward-recovery-required');
      unused();options.checkpoint?.('before-abort');sourceQueues.begin();to.exec('BEGIN IMMEDIATE');
      try{
        pinned();assertQaOfflineCensus();unused();assertQaSourceFiles(durable.snapshot,to,files);sourceQueues.assertUnchanged();if(readQaSourceRetirement(from)||optional(files,paths.activePointer)!==undefined)return fail('abort-proof-changed');
        const abortProof=hash(JSON.stringify({migrationId:staged.migrationId,generationId,stageHash:durable.stageHash,sourceHash:source.logicalHash,disposition:'retain-all-evidence'}));
        const aborted:QaMigrationJournal={...staged,stage:'aborted',stageReceipt:null,retirementReceipt:null,publicationReceipt:null,abortProof};
        const text=JSON.stringify(aborted);parseQaMigrationJournal(text,scope,sources);
        // Additive durable abort proof precedes its SQL label. A crash is an
        // idempotent abort disposition; never deletion or source restoration.
        writeSame(files,join(base,'journal.aborted.json'),text);
        to.prepare("UPDATE meta SET value='aborted' WHERE key='qa_migration_stage'").run();to.exec('COMMIT');sourceQueues.rollback();syncQaMigrationQueue(paths.queuePath,to,files);
        return {state:'aborted',migrationId:staged.migrationId,generationId};
      }catch(e){if(to.isTransaction)to.exec('ROLLBACK');sourceQueues.rollback();throw e;}
    }
    if(durable.phase==='aborted')return fail('migration-aborted');
    if(durable.phase==='staging')unused(retirement!==undefined);
    sourceQueues.begin();sourceQueues.assertUnchanged(retirement?.receipt);assertQaSourceFiles(durable.snapshot,to,files);
    let retired=retirement?.receipt;
    if(retired===undefined){
      if(pointerText!==undefined||durable.phase!=='staging')return fail('missing-retirement-proof');
      unused();assertQaSourceFiles(durable.snapshot,to,files);
      retired=retireQaLegacySource(from,scope,generationId,durable.stageHash,source.logicalHash,admission,staged.migrationId);sourceQueues.commitPrimary();syncQaMigrationQueue(sourcePath,from,files);
    }
    sourceQueues.assertUnchanged(retired);
    if(retired!==expectedRetirement)return fail('retired-source-identity-or-drift');
    const retiredJournal:QaMigrationJournal={...staged,stage:'source-retired',retirementReceipt:hash(retired)};
    writeSame(files,join(base,'journal.retired.json'),JSON.stringify(retiredJournal));options.checkpoint?.('retired');pinned();assertQaOfflineCensus();
    const publicationReceipt=hash(JSON.stringify({migrationId:staged.migrationId,generationId,stageHash:durable.stageHash,retirementReceipt:hash(retired)}));
    const journal:QaMigrationJournal={...retiredJournal,stage:'published',publicationReceipt},text=JSON.stringify(journal);parseQaMigrationJournal(text,scope,sources);
    writeSame(files,join(base,'journal.published.json'),text);const journalHash=hash(text);
    const pointer=JSON.stringify({version:1,repoKey:native.repoKey,migrationId:staged.migrationId,generationId,journalHash});parseQaGenerationPointer(pointer,scope);
    const priorHash=to.prepare("SELECT value FROM meta WHERE key='qa_migration_journal_hash'").get()?.['value'];
    if(priorHash!==undefined&&priorHash!==journalHash)return fail('journal-stamp-conflict');
    if(pointerText!==undefined&&pointerText!==pointer)return fail('conflicting-active-pointer');
    if(priorHash===undefined)to.prepare("INSERT INTO meta(key,value) VALUES('qa_migration_journal_hash',?)").run(journalHash);
    syncQaMigrationQueue(paths.queuePath,to,files);pinned();assertQaOfflineCensus();
    if(pointerText===undefined)files.writeAtomic(paths.activePointer,Buffer.from(pointer));else files.completeAtomicWrite(paths.activePointer,Buffer.from(pointer));
    options.checkpoint?.('pointer');pinned();assertQaOfflineCensus();
    if(durable.phase==='staging'){
      to.exec('BEGIN IMMEDIATE');try{to.prepare("UPDATE meta SET value='published' WHERE key='qa_migration_stage'").run();for(const row of to.prepare("SELECT name FROM sqlite_schema WHERE type='trigger' AND name GLOB 'qa_stage_*'").all())to.exec('DROP TRIGGER '+quote(String(row['name'])));to.exec('COMMIT');}catch(e){if(to.isTransaction)to.exec('ROLLBACK');throw e;}
      syncQaMigrationQueue(paths.queuePath,to,files);
    }
    options.checkpoint?.('complete');return {state:'published',migrationId:staged.migrationId,generationId};
  }finally{if(to?.isTransaction)to.exec('ROLLBACK');to?.close();sourceQueues?.close();from?.close();files.close();try{targetAdmission?.release();}finally{admission.release();}}
}
