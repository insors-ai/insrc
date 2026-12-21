/** Native offline publication. Parsed metadata never proves quiescence, birth,
 * release approval or provider readiness. No providers or process signals here. */
import { createHash, randomUUID } from 'node:crypto';
import { fsyncSync, lstatSync, linkSync, readFileSync, realpathSync, unlinkSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { DatabaseSync } from 'node:sqlite';
import type { SqliteDatabase } from './chat-queue-store.js';
import { acquireQaHostAdmission, assertQaNativeHostAdmission } from './qa-host-admission.js';
import type { QaHostAdmission } from './qa-host-admission.js';
import { captureQaNativeProcesses, isQaPotentialWriter } from './qa-cutover-census.js';
import { nativeQaDomain, verifyQaCensusDomain } from './qa-native-domain.js';
import { observeProcess } from './session-lock.js';
import { readQaCreatedGeneration, registerQaGenerationStagingWriter } from './qa-generation-ownership.js';
import { readQaStagedGeneration } from './qa-generation-stage.js';
import type { QaStagedGeneration } from './qa-generation-stage.js';
import { readQaCapturedSnapshot, assertQaLegacySnapshotUnambiguous, qaLegacyLogicalDigest } from './qa-legacy-snapshot.js';
import type { QaLegacySnapshot } from './qa-legacy-snapshot.js';
import { verifyQaAttachmentAliases } from './qa-attachment-aliases.js';
import type { QaAttachmentAliases } from './qa-attachment-aliases.js';
import { verifyQaImportGuards } from './qa-import-guards.js';
import { createQaStorageRegistration, registerQaStorageFunction } from './qa-storage-inventory.js';
import { verifyQaQueueV4 } from './qa-queue-schema.js';
import { queuePathOf } from './chat-queue-identity.js';
import { verifyQaDurableManifest,assertQaUnpublishedFileInventory } from './qa-generation-durable.js';
import { QaNativeFiles } from './qa-migration-files.js';
import { parseQaMigrationJournal, QA_MIGRATION_LIMITS } from './qa-migration-metadata.js';
import type { QaMigrationJournal } from './qa-migration-metadata.js';
import { readQaGenerationScope } from './qa-generation-paths.js';
import type { QaGenerationScope } from './qa-generation-paths.js';
const hash=(v:string|Uint8Array)=>createHash('sha256').update(v).digest('hex');
const quote=(s:string)=>'"'+s.replaceAll('"','""')+'"';
const norm=(s:string)=>s.trim().replace(/\s+/g,' ');
const fail=(reason:string):never=>{throw Error('Chat generation publication refused: '+reason);};
const retirementSchema='CREATE TABLE qa_source_retirement(id INTEGER PRIMARY KEY CHECK(id=1),receipt TEXT NOT NULL)';
const retirementFence=(table:string,op:string)=>`CREATE TRIGGER ${quote('qa_retired_'+table+'_'+op.toLowerCase())} BEFORE ${op} ON ${quote(table)} BEGIN SELECT RAISE(ABORT,'legacy chat source retired'); END`;
export type QaPublicationBoundary='stage-synced'|'before-retirement'|'source-retired'|'journal-synced'|'pointer-published'|'destination-published';
export interface QaPublishedGeneration { readonly kind:'native-published-chat-generation'; readonly stage:QaStagedGeneration; readonly journalHash:string }
const publications=new WeakSet<QaPublishedGeneration>();
export function readQaPublishedGeneration(token:QaPublishedGeneration):QaPublishedGeneration {if(!publications.has(token))return fail('publication-identity');return token;}
/** Inspects an immutable source receipt, not permission to reopen its writers. */
export function readQaSourceRetirement(db:DatabaseSync): {receipt:string;tables:readonly string[]} | undefined {
  if(!db.prepare("SELECT 1 FROM sqlite_schema WHERE type='table' AND name='qa_source_retirement'").get())return undefined;
  const schema=db.prepare("SELECT sql FROM sqlite_schema WHERE name='qa_source_retirement'").get()?.['sql'];
  if(typeof schema!=='string'||norm(schema)!==norm(retirementSchema))return fail('retirement-schema');
  const rows=db.prepare('SELECT receipt FROM qa_source_retirement').all();if(rows.length!==1||typeof rows[0]?.['receipt']!=='string')return fail('retirement-receipt');
  const tables=db.prepare("SELECT name FROM sqlite_schema WHERE type='table' AND name NOT LIKE 'sqlite_%' ORDER BY name").all().map(r=>String(r['name']));
  for(const table of tables)for(const op of ['INSERT','UPDATE','DELETE']){
    const sql=db.prepare("SELECT sql FROM sqlite_schema WHERE type='trigger' AND name=?").get('qa_retired_'+table+'_'+op.toLowerCase())?.['sql'];
    if(typeof sql!=='string'||norm(sql)!==norm(retirementFence(table,op)))return fail('retirement-fence');
  }
  return {receipt:rows[0]['receipt'],tables};
}
export function assertQaOfflineCensus():void {
  if(nativeQaDomain()==='unavailable')return fail('native-domain');
  for(const process of captureQaNativeProcesses())if(isQaPotentialWriter(process.command))return fail('live-supported-writer');
}
function absentWriter(pid:unknown,startedAt:unknown):void {
  if(!Number.isSafeInteger(pid)||Number(pid)<1||!Number.isSafeInteger(startedAt)||Number(startedAt)<1)return fail('unknown-writer-lifetime');
  if(observeProcess(Number(pid)).kind!=='absent')return fail('live-or-unknown-writer');
}
export function assertQaSourceSqlQuiescent(db:DatabaseSync):void {
  for(const table of ['presence','lease','session_leases']){
    if(!db.prepare("SELECT 1 FROM sqlite_schema WHERE type='table' AND name=?").get(table))continue;
    for(const row of db.prepare('SELECT * FROM '+quote(table)).all()){
      // Missing historical PID domains cannot be relabeled as this namespace.
      verifyQaCensusDomain(db.prepare("SELECT value FROM meta WHERE key='qa_native_domain'").get()?.['value']);
      absentWriter(row['pid'],row['pid_started_at']);
      if(row['cli_pid']!=null){
        absentWriter(row['cli_pid'],row['cli_started_at']);
        if(captureQaNativeProcesses().some(p=>p.group===row['cli_pid']))return fail('live-cli-group');
      }
      if(row['process_scope_json']!=null)return fail('unreconciled-execution-scope');
    }
  }
}
export function assertQaSourceFiles(snapshot:QaLegacySnapshot,db:DatabaseSync,files:QaNativeFiles):void {
  const expected=new Map<string,{sha256:string;bytes:number}>();
  for(const row of db.prepare('SELECT source,sha256,bytes FROM qa_import_items').all()){
    const [rootId,...parts]=String(row['source']).split('/'),root=snapshot.roots.find(r=>r.id===rootId);if(!root)continue;
    const path=root.kind==='chat-known-ids'?root.path:join(root.path,...parts.map(decodeURIComponent));
    expected.set(path,{sha256:String(row['sha256']),bytes:Number(row['bytes'])});
  }
  let visited=0;
  const visit=(path:string,kind:string):void=>{
    if(++visited>65536)return fail('source-file-capacity');
    let stat;try{stat=lstatSync(files.path(path));}catch(e){if((e as NodeJS.ErrnoException).code==='ENOENT')return;throw e;}
    if(stat.isSymbolicLink())return fail('source-symbolic-path');
    if(stat.isDirectory()){for(const name of files.names(path))visit(join(path,name),kind);return;}
    if(!stat.isFile())return fail('source-file-type');
    const wanted=expected.get(path);if(!wanted)return fail('new-source-file');
    const actual=files.hash(path);if(actual.hash!==wanted.sha256||actual.bytes!==wanted.bytes)return fail('source-file-drift');
    expected.delete(path);
    if(kind==='chat-locks'||kind==='chat-file-locks')return fail('unreconciled-source-lock');
    if(path.endsWith('.head.json')){
      const head=JSON.parse(files.read(path,16*1024*1024).toString('utf8')) as Record<string,unknown>;
      if(head['liveTurn']!==undefined)return fail('unreconciled-live-head');
    }
  };
  for(const root of snapshot.roots)visit(root.path,root.kind);
  if(expected.size)return fail('missing-source-file');
}
export function syncQaMigrationQueue(path:string,db:DatabaseSync,files:QaNativeFiles):void {
  const checkpoint=db.prepare('PRAGMA wal_checkpoint(FULL)').get();if(Number(checkpoint?.['busy']??0)!==0)return fail('queue-checkpoint-busy');
  files.sync(path);for(const suffix of ['-wal'])try{files.sync(path+suffix);}catch(e){if((e as NodeJS.ErrnoException).code!=='ENOENT')throw e;}
}
/** The caller owns actual native maintenance; no synthetic writer function is
 * capable of bypassing the one-way retirement triggers. */
export function retireQaLegacySource(db:DatabaseSync,scope:QaGenerationScope,generationId:string,stageHash:string,sourceHash:string,admission:QaHostAdmission,migrationId:string):string {
  const native=readQaGenerationScope(scope);assertQaNativeHostAdmission(admission,native.insrcHome);
  const main=db.prepare('PRAGMA database_list').all().find(row=>row['name']==='main')?.['file'];
  if(typeof main!=='string'||realpathSync(main)!==queuePathOf(native.insrcHome,native.repoKey))return fail('source-database-scope');
  db.exec('BEGIN IMMEDIATE');
  try{
    assertQaOfflineCensus();assertQaSourceSqlQuiescent(db);if(qaLegacyLogicalDigest(db).hash!==sourceHash)return fail('source-sql-drift');
    const retired=JSON.stringify({version:1,migrationId,repoKey:native.repoKey,generationId,stageHash,sourceHash});
    db.exec(retirementSchema);db.prepare('INSERT INTO qa_source_retirement VALUES(1,?)').run(retired);
    for(const row of db.prepare("SELECT name FROM sqlite_schema WHERE type='table' AND name NOT LIKE 'sqlite_%' ORDER BY name").all())for(const op of ['INSERT','UPDATE','DELETE'])db.exec(retirementFence(String(row['name']),op));
    db.exec('COMMIT');return retired;
  }catch(e){if(db.isTransaction)db.exec('ROLLBACK');throw e;}
}
/** Installed/offline entrypoint composition follows in T8. This primitive owns
 * native admission, verifies all bytes and refuses concurrent/unknown writers. */
export async function publishQaGeneration(stage:QaStagedGeneration,snapshot:QaLegacySnapshot,aliases:QaAttachmentAliases,options:{
  sourceScopes?:readonly QaGenerationScope[];
  admission?:QaHostAdmission;
  checkpoint?:((boundary:QaPublicationBoundary)=>void);
}={}):Promise<QaPublishedGeneration>{
  readQaStagedGeneration(stage);readQaCapturedSnapshot(snapshot);assertQaLegacySnapshotUnambiguous(snapshot);
  const native=readQaCreatedGeneration(stage.generation),{scope,paths,identity,generationId}=native;
  if(snapshot.migrationId!==stage.migrationId)return fail('snapshot-migration');
  const sourcePath=queuePathOf(identity.insrcHome,identity.repoKey),source=snapshot.queues.find(q=>q.source===sourcePath);
  if(!source)return fail('source-ownership');
  const admission=options.admission??acquireQaHostAdmission(identity.insrcHome);if(!admission)return fail('maintenance-busy');assertQaNativeHostAdmission(admission,identity.insrcHome);
  const files=new QaNativeFiles();let targetAdmission:QaHostAdmission|undefined;
  const pin=(path:string)=>{const stat=lstatSync(files.path(path),{bigint:true});if(!stat.isFile()||stat.nlink!==1n||!process.getuid||stat.uid!==BigInt(process.getuid()))return fail('native-queue-file');return stat;};
  let sourcePin:ReturnType<typeof pin>|undefined,targetPin:ReturnType<typeof pin>|undefined;
  const pinned=()=>{for(const [path,before] of [[sourcePath,sourcePin],[paths.queuePath,targetPin]] as const){const after=pin(path);if(!before||after.dev!==before.dev||after.ino!==before.ino)return fail('queue-file-changed');}};
  let from:DatabaseSync|undefined,to:DatabaseSync|undefined;
  const checkpoint=(point:QaPublicationBoundary)=>{options.checkpoint?.(point);if(!admission.holds())return fail('maintenance-lost');if(targetAdmission)assertQaNativeHostAdmission(targetAdmission,paths.chatHome);pinned();assertQaOfflineCensus();};
  try{
    sourcePin=pin(sourcePath);targetPin=pin(paths.queuePath);targetAdmission=acquireQaHostAdmission(paths.chatHome);if(!targetAdmission)return fail('destination-maintenance-busy');pinned();assertQaOfflineCensus();files.directory(dirname(paths.activePointer));
    try{lstatSync(files.path(paths.activePointer));return fail('existing-active-pointer');}catch(e){if((e as NodeJS.ErrnoException).code!=='ENOENT')throw e;}
    from=new DatabaseSync(files.path(sourcePath));from.exec('PRAGMA synchronous=FULL; PRAGMA busy_timeout=1000');
    if(readQaSourceRetirement(from))return fail('source-already-retired');
    assertQaSourceSqlQuiescent(from);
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
    const sourceScopes=options.sourceScopes??[scope],sources=snapshot.queues.flatMap(q=>{
      const owners=sourceScopes.map(readQaGenerationScope).filter(s=>queuePathOf(s.insrcHome,s.repoKey)===q.source);if(!owners.length)return fail('unknown-source-scope');
      const db=q.source===sourcePath?from!:new DatabaseSync(files.path(q.source),{readOnly:true});
      try{if(qaLegacyLogicalDigest(db).hash!==q.logicalHash)return fail('source-sql-drift');assertQaSourceSqlQuiescent(db);}finally{if(db!==from)db.close();}
      return owners.map(owner=>({repoKey:owner.repoKey,workspaceRoot:owner.workspaceRoot,globalStorageRoot:owner.globalStorageRoot,queuePath:q.source,schemaVersion:q.schemaVersion,dataVersion:q.dataVersion,logicalHash:q.logicalHash,nativeDomain:nativeQaDomain(),writers:[]}));
    });
    const stageHash=hash(JSON.stringify({receipt,aliases:{count:aliases.count,sha256:aliases.sha256},ledgerHash:stage.ledgerHash}));
    // This is an actual executing maintenance-module reference, not the future
    // T11 release approval/catalog. Data publication grants no Q&A authoring.
    const releaseHash=hash(readFileSync(fileURLToPath(import.meta.url)));
    const journal:QaMigrationJournal={version:1,migrationId:stage.migrationId,destination:{version:1,repoKey:identity.repoKey,generationId,releaseHash},sources,manifest:snapshot.manifest,stage:'staged',stageReceipt:stageHash,retirementReceipt:null,publicationReceipt:null,abortProof:null};
    const base=join(paths.chatHome,'migration');
    const writeJournal=(name:string,value:QaMigrationJournal)=>{const text=JSON.stringify(value);parseQaMigrationJournal(text,scope,sourceScopes);files.write(join(base,name),Buffer.from(text));return hash(text);};
    syncQaMigrationQueue(paths.queuePath,to,files);writeJournal('journal.staged.json',journal);checkpoint('stage-synced');
    checkpoint('before-retirement');assertQaUnpublishedFileInventory(scope,generationId,to,files);assertQaSourceFiles(snapshot,to,files);
    try{
      const retired=retireQaLegacySource(from,scope,generationId,stageHash,source.logicalHash,admission,stage.migrationId);
      syncQaMigrationQueue(sourcePath,from,files);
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
      const pointer=JSON.stringify({version:1,repoKey:identity.repoKey,migrationId:stage.migrationId,generationId,journalHash}),temp=paths.activePointer+'.'+randomUUID()+'.pending';
      files.write(temp,Buffer.from(pointer));linkSync(files.path(temp),files.path(paths.activePointer));unlinkSync(files.path(temp));fsyncSync(files.directory(dirname(paths.activePointer)));files.check();checkpoint('pointer-published');
      to.exec('BEGIN IMMEDIATE');
      try{to.prepare("UPDATE meta SET value='published' WHERE key='qa_migration_stage'").run();for(const row of to.prepare("SELECT name FROM sqlite_schema WHERE type='trigger' AND name GLOB 'qa_stage_*'").all())to.exec('DROP TRIGGER '+quote(String(row['name'])));to.exec('COMMIT');}catch(e){if(to.isTransaction)to.exec('ROLLBACK');throw e;}
      syncQaMigrationQueue(paths.queuePath,to,files);checkpoint('destination-published');
      const token:QaPublishedGeneration=Object.freeze({kind:'native-published-chat-generation',stage,journalHash});publications.add(token);return token;
    }catch(e){if(from.isTransaction)from.exec('ROLLBACK');throw e;}
  }finally{to?.close();from?.close();files.close();try{targetAdmission?.release();}finally{if(!options.admission)admission.release();}}
}
