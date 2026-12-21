/** Native offline publication. Parsed metadata never proves quiescence, birth,
 * release approval or provider readiness. No providers or process signals here. */
import { QaSourceQueues } from './qa-source-queues.js';
import { readQaSourceRetirement,assertQaOfflineCensus,assertQaSourceSqlQuiescent,assertQaSourceFiles,syncQaMigrationQueue,retireQaLegacySource } from './qa-source-state.js';
export { readQaSourceRetirement,assertQaOfflineCensus,assertQaSourceSqlQuiescent,assertQaSourceFiles,syncQaMigrationQueue,retireQaLegacySource } from './qa-source-state.js';
import { createHash } from 'node:crypto';
import { lstatSync, readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { DatabaseSync } from 'node:sqlite';
import type { SqliteDatabase } from './chat-queue-store.js';
import { acquireQaHostAdmission, assertQaNativeHostAdmission } from './qa-host-admission.js';
import type { QaHostAdmission } from './qa-host-admission.js';
import { readQaCreatedGeneration, registerQaGenerationStagingWriter } from './qa-generation-ownership.js';
import { readQaStagedGeneration } from './qa-generation-stage.js';
import type { QaStagedGeneration } from './qa-generation-stage.js';
import { readQaCapturedSnapshot, assertQaLegacySnapshotUnambiguous } from './qa-legacy-snapshot.js';
import type { QaLegacySnapshot } from './qa-legacy-snapshot.js';
import { verifyQaAttachmentAliases } from './qa-attachment-aliases.js';
import type { QaAttachmentAliases } from './qa-attachment-aliases.js';
import { verifyQaImportGuards } from './qa-import-guards.js';
import { createQaStorageRegistration, registerQaStorageFunction } from './qa-storage-inventory.js';
import { verifyQaQueueV4 } from './qa-queue-schema.js';
import { queuePathOf } from './chat-queue-identity.js';
import { verifyQaDurableManifest,assertQaUnpublishedFileInventory } from './qa-generation-durable.js';
import type { QaAtomicFileEvent } from './qa-migration-files.js';
import { QaNativeFiles } from './qa-migration-files.js';
import { parseQaMigrationJournal, QA_MIGRATION_LIMITS } from './qa-migration-metadata.js';
import type { QaMigrationJournal } from './qa-migration-metadata.js';
import type { QaGenerationScope } from './qa-generation-paths.js';
const hash=(v:string|Uint8Array)=>createHash('sha256').update(v).digest('hex');
const quote=(s:string)=>'"'+s.replaceAll('"','""')+'"';
const norm=(s:string)=>s.trim().replace(/\s+/g,' ');
const fail=(reason:string):never=>{throw Error('Chat generation publication refused: '+reason);};
export type QaPublicationBoundary='stage-synced'|'before-retirement'|'source-transaction-ready'|'source-committed'|'source-retired'|'journal-synced'|'pointer-published'|'before-destination-commit'|'destination-committed'|'destination-published';
export interface QaPublishedGeneration { readonly kind:'native-published-chat-generation'; readonly stage:QaStagedGeneration; readonly journalHash:string }
const publications=new WeakSet<QaPublishedGeneration>();
export function readQaPublishedGeneration(token:QaPublishedGeneration):QaPublishedGeneration {if(!publications.has(token))return fail('publication-identity');return token;}
/** Installed/offline entrypoint composition follows in T8. This primitive owns
 * native admission, verifies all bytes and refuses concurrent/unknown writers. */
export async function publishQaGeneration(stage:QaStagedGeneration,snapshot:QaLegacySnapshot,aliases:QaAttachmentAliases,options:{
  sourceScopes?:readonly QaGenerationScope[];
  admission?:QaHostAdmission;
  ioCheckpoint?:((event:QaAtomicFileEvent)=>void);
  fileCheckpoint?: import('./qa-migration-files.js').QaMigrationIoCheckpoint;
  checkpoint?:((boundary:QaPublicationBoundary)=>void);
}={}):Promise<QaPublishedGeneration>{
  readQaStagedGeneration(stage);readQaCapturedSnapshot(snapshot);assertQaLegacySnapshotUnambiguous(snapshot);
  const native=readQaCreatedGeneration(stage.generation),{scope,paths,identity,generationId}=native;
  if(snapshot.migrationId!==stage.migrationId)return fail('snapshot-migration');
  const sourcePath=queuePathOf(identity.insrcHome,identity.repoKey),source=snapshot.queues.find(q=>q.source===sourcePath);
  if(!source)return fail('source-ownership');
  const admission=options.admission??acquireQaHostAdmission(identity.insrcHome);if(!admission)return fail('maintenance-busy');assertQaNativeHostAdmission(admission,identity.insrcHome);
  const files=new QaNativeFiles(options.ioCheckpoint,options.fileCheckpoint);let targetAdmission:QaHostAdmission|undefined;
  const pin=(path:string)=>{const stat=lstatSync(files.path(path),{bigint:true});if(!stat.isFile()||stat.nlink!==1n||!process.getuid||stat.uid!==BigInt(process.getuid()))return fail('native-queue-file');return stat;};
  let sourcePin:ReturnType<typeof pin>|undefined,targetPin:ReturnType<typeof pin>|undefined;
  const pinned=()=>{sourceQueues?.assertPinned();for(const [path,before] of [[sourcePath,sourcePin],[paths.queuePath,targetPin]] as const){const after=pin(path);if(!before||after.dev!==before.dev||after.ino!==before.ino)return fail('queue-file-changed');}};
  let from:DatabaseSync|undefined,to:DatabaseSync|undefined,sourceQueues:QaSourceQueues|undefined;
  const checkpoint=(point:QaPublicationBoundary)=>{options.checkpoint?.(point);if(!admission.holds())return fail('maintenance-lost');if(targetAdmission)assertQaNativeHostAdmission(targetAdmission,paths.chatHome);pinned();assertQaOfflineCensus();};
  try{
    sourcePin=pin(sourcePath);targetPin=pin(paths.queuePath);targetAdmission=acquireQaHostAdmission(paths.chatHome);if(!targetAdmission)return fail('destination-maintenance-busy');pinned();assertQaOfflineCensus();files.directory(dirname(paths.activePointer));
    try{lstatSync(files.path(paths.activePointer));return fail('existing-active-pointer');}catch(e){if((e as NodeJS.ErrnoException).code!=='ENOENT')throw e;}
    from=new DatabaseSync(files.path(sourcePath));from.exec('PRAGMA synchronous=FULL; PRAGMA busy_timeout=1000');
    if(readQaSourceRetirement(from))return fail('source-already-retired');
    const sourceScopes=options.sourceScopes??[scope];sourceQueues=new QaSourceQueues(scope,sourceScopes,snapshot,from,files,admission);sourceQueues.assertUnchanged();
    to=new DatabaseSync(files.path(paths.queuePath));to.exec('PRAGMA synchronous=FULL');
    verifyQaQueueV4(to as unknown as SqliteDatabase,paths.queuePath);
    if(!verifyQaImportGuards(to as unknown as SqliteDatabase))return fail('import-guards');
    for(const table of ['messages','presence','meta','session_leases','qa_gates','qa_continuations','qa_attempts','qa_controls','qa_transfers','qa_import_items','qa_import_holds','qa_import_queue'])for(const op of ['INSERT','UPDATE','DELETE']){
      const sql=to.prepare("SELECT sql FROM sqlite_schema WHERE type='trigger' AND name=?").get('qa_stage_'+table+'_'+op.toLowerCase())?.['sql'];
      const expected=`CREATE TRIGGER qa_stage_${table}_${op.toLowerCase()} BEFORE ${op} ON ${table} BEGIN SELECT insrc_generation_staging_writer(); END`;
      if(typeof sql!=='string'||norm(sql)!==norm(expected))return fail('incomplete-staging-fences');
    }
    const receipt=String(to.prepare("SELECT value FROM meta WHERE key='qa_migration_staged_receipt'").get()?.['value']);
    const parsed=JSON.parse(receipt) as Record<string,unknown>;
    if(parsed['migrationId']!==stage.migrationId||parsed['generationId']!==generationId||parsed['sourceSnapshotHash']!==hash(JSON.stringify(snapshot))||parsed['sourceSnapshotHash']!==hash(files.read(join(paths.chatHome,'migration','source-snapshot.json'),QA_MIGRATION_LIMITS.metadataBytes))||hash(JSON.stringify(to.prepare('SELECT * FROM qa_import_items ORDER BY key').all()))!==stage.ledgerHash)return fail('stage-receipt');
    if(to.prepare("SELECT value FROM meta WHERE key='qa_migration_stage'").get()?.['value']!=='staging'||to.prepare("SELECT 1 FROM qa_import_sessions WHERE state NOT IN ('held','read-only') OR context_verified<>0 LIMIT 1").get()||to.prepare("SELECT 1 FROM qa_import_rows WHERE state NOT IN ('held','read-only') LIMIT 1").get())return fail('initial-holds');
    await verifyQaDurableManifest(snapshot.manifest,paths.chatHome,to,files);
    for(const row of to.prepare('SELECT key,sha256,bytes,active_path FROM qa_import_items ORDER BY key').all()){
      for(const path of [join(paths.chatHome,'migration','retained',String(row['key'])),...(typeof row['active_path']==='string'?[row['active_path']]:[])]){
        const actual=files.hash(path);if(actual.hash!==row['sha256']||actual.bytes!==row['bytes'])return fail('stage-content-drift');files.sync(path);
      }
    }
    for(const row of to.prepare("SELECT active_path FROM qa_import_items WHERE active_path LIKE '%.head.json'").all()){
      const head=JSON.parse(files.read(String(row['active_path']),16*1024*1024).toString('utf8')) as {id?:unknown};
      if(typeof head.id!=='string'||!to.prepare("SELECT 1 FROM qa_import_sessions WHERE session_id=? AND migration_id=? AND state='held' AND context_verified=0").get(head.id,stage.migrationId))return fail('missing-session-hold');
    }
    await verifyQaAttachmentAliases(stage,aliases);
    assertQaUnpublishedFileInventory(scope,generationId,to,files);
    assertQaSourceFiles(snapshot,to,files);
    const sources=sourceQueues.journalSources();
    const stageHash=hash(JSON.stringify({receipt,aliases:{count:aliases.count,sha256:aliases.sha256},ledgerHash:stage.ledgerHash}));
    // This is an actual executing maintenance-module reference, not the future
    // T11 release approval/catalog. Data publication grants no Q&A authoring.
    const releaseHash=hash(readFileSync(fileURLToPath(import.meta.url)));
    const journal:QaMigrationJournal={version:1,migrationId:stage.migrationId,destination:{version:1,repoKey:identity.repoKey,generationId,releaseHash},sources,manifest:snapshot.manifest,stage:'staged',stageReceipt:stageHash,retirementReceipt:null,publicationReceipt:null,abortProof:null};
    const base=join(paths.chatHome,'migration');
    const writeJournal=(name:string,value:QaMigrationJournal)=>{const text=JSON.stringify(value);parseQaMigrationJournal(text,scope,sourceScopes);files.writeAtomic(join(base,name),Buffer.from(text));return hash(text);};
    syncQaMigrationQueue(paths.queuePath,to,files);writeJournal('journal.staged.json',journal);checkpoint('stage-synced');
    checkpoint('before-retirement');assertQaUnpublishedFileInventory(scope,generationId,to,files);assertQaSourceFiles(snapshot,to,files);
    try{
      sourceQueues.begin();sourceQueues.assertUnchanged();assertQaSourceFiles(snapshot,to,files);
      const retired=retireQaLegacySource(from,scope,generationId,stageHash,source.logicalHash,admission,stage.migrationId);
      checkpoint('source-transaction-ready');sourceQueues.commitPrimary();checkpoint('source-committed');syncQaMigrationQueue(sourcePath,from,files);sourceQueues.assertUnchanged(retired);
      if(readQaSourceRetirement(from)?.receipt!==retired)return fail('retirement-readback');
      const retiredJournal={...journal,stage:'source-retired' as const,retirementReceipt:hash(retired)};
      writeJournal('journal.retired.json',retiredJournal);checkpoint('source-retired');
      const publicationReceipt=hash(JSON.stringify({migrationId:stage.migrationId,generationId,stageHash,retirementReceipt:hash(retired)}));
      const finalJournal={...retiredJournal,stage:'published' as const,publicationReceipt};
      const journalHash=writeJournal('journal.published.json',finalJournal);
      // The prepared journal alone is not proof a pointer was published.
      checkpoint('journal-synced');
      const registration=createQaStorageRegistration({insrcHome:identity.insrcHome,workspaceRoot:identity.workspaceRoot,globalStorageRoot:identity.globalStorageRoot,generation:stage.generation});
      to.function('insrc_queue_v3_writer',()=>1);to.function('insrc_queue_v4_writer',()=>1);registerQaStorageFunction(to as unknown as SqliteDatabase,paths.queuePath,registration);registerQaGenerationStagingWriter(to as unknown as SqliteDatabase,stage.generation);
      to.prepare("INSERT INTO meta(key,value) VALUES('qa_migration_journal_hash',?)").run(journalHash);syncQaMigrationQueue(paths.queuePath,to,files);
      const pointer=JSON.stringify({version:1,repoKey:identity.repoKey,migrationId:stage.migrationId,generationId,journalHash});
      files.writeAtomic(paths.activePointer,Buffer.from(pointer));checkpoint('pointer-published');
      to.exec('BEGIN IMMEDIATE');
      try{to.prepare("UPDATE meta SET value='published' WHERE key='qa_migration_stage'").run();for(const row of to.prepare("SELECT name FROM sqlite_schema WHERE type='trigger' AND name GLOB 'qa_stage_*'").all())to.exec('DROP TRIGGER '+quote(String(row['name'])));checkpoint('before-destination-commit');to.exec('COMMIT');checkpoint('destination-committed');}catch(e){if(to.isTransaction)to.exec('ROLLBACK');throw e;}
      syncQaMigrationQueue(paths.queuePath,to,files);checkpoint('destination-published');
      const token:QaPublishedGeneration=Object.freeze({kind:'native-published-chat-generation',stage,journalHash});publications.add(token);return token;
    }catch(e){sourceQueues.rollback();throw e;}
  }finally{to?.close();sourceQueues?.close();from?.close();files.close();try{targetAdmission?.release();}finally{if(!options.admission)admission.release();}}
}
