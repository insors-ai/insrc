/** Cold native inspection, never a new birth/adoption or a writer capability. */
import { QA_ATTACHMENT_ALIAS_DIRECTORY } from './qa-attachment-alias-paths.js';
import { lstatSync,fstatSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { join } from 'node:path';
import type { DatabaseSync } from 'node:sqlite';
import type { SqliteDatabase } from './chat-queue-store.js';
import { qaGenerationPaths,readQaGenerationScope } from './qa-generation-paths.js';
import type { QaGenerationScope } from './qa-generation-paths.js';
import { verifyQaQueueV4 } from './qa-queue-schema.js';
import { verifyQaImportGuards } from './qa-import-guards.js';
import { QaNativeFiles } from './qa-migration-files.js';
import { QA_MIGRATION_LIMITS,readQaMigrationManifest } from './qa-migration-metadata.js';
import type { QaMigrationManifest } from './qa-migration-metadata.js';
import type { QaLegacySnapshot } from './qa-legacy-snapshot.js';
const hash=(s:string|Uint8Array)=>createHash('sha256').update(s).digest('hex');
const fail=():never=>{throw Error('Durable chat generation is unavailable or changed; retain evidence');};
export function inspectQaDurableGeneration(scope:QaGenerationScope,generationId:string,db:DatabaseSync,files:QaNativeFiles){
  const paths=qaGenerationPaths(scope,generationId),native=readQaGenerationScope(scope);
  const directory=fstatSync(files.directory(paths.chatHome),{bigint:true});if(!process.getuid||directory.uid!==BigInt(process.getuid())||directory.mode&0o077n)return fail();
  verifyQaQueueV4(db as unknown as SqliteDatabase,paths.queuePath);
  if(!verifyQaImportGuards(db as unknown as SqliteDatabase))return fail();
  if(!db.prepare("SELECT value FROM meta WHERE key GLOB 'qa_storage_host/*'").all().some(row=>{
    const f=JSON.parse(String(row['value'])) as Record<string,unknown>;
    return f['version']===2&&f['generationId']===generationId&&f['insrcHome']===native.insrcHome&&f['workspaceRoot']===native.workspaceRoot&&f['globalStorageRoot']===native.globalStorageRoot;
  }))return fail();
  const receipt=String(db.prepare("SELECT value FROM meta WHERE key='qa_migration_staged_receipt'").get()?.['value']),r=JSON.parse(receipt) as Record<string,unknown>;
  if(r['generationId']!==generationId||typeof r['migrationId']!=='string')return fail();
  const raw=files.read(join(paths.chatHome,'migration','source-snapshot.json'),QA_MIGRATION_LIMITS.metadataBytes);
  if(hash(raw)!==r['sourceSnapshotHash'])return fail();
  const snapshot=JSON.parse(new TextDecoder('utf-8',{fatal:true}).decode(raw)) as QaLegacySnapshot;
  if(snapshot.kind!=='retained-legacy-snapshot'||snapshot.migrationId!==r['migrationId']||!Array.isArray(snapshot.roots)||!Array.isArray(snapshot.queues)||snapshot.ambiguousSessions.length||snapshot.unresolvedSources.length)return fail();
  const items=db.prepare('SELECT * FROM qa_import_items ORDER BY key').all(),ledgerHash=hash(JSON.stringify(items));
  if(ledgerHash!==r['ledgerHash']||items.length!==r['items'])return fail();
  const phase=db.prepare("SELECT value FROM meta WHERE key='qa_migration_stage'").get()?.['value'];if(!['staging','published','verified','aborted'].includes(String(phase)))return fail();
  for(const row of items){
    if(typeof row['key']!=='string'||!/^[a-f0-9]{64}$/.test(row['key'])||typeof row['sha256']!=='string'||!Number.isSafeInteger(row['bytes']))return fail();
    const retained=join(paths.chatHome,'migration','retained',row['key']);
    if(row['retained']!==retained)return fail();
    for(const path of [retained,...((phase==='staging'||phase==='aborted')&&typeof row['active_path']==='string'?[row['active_path']]:[])]){
      files.verifiedRange(path,row['sha256'],Number(row['bytes']),0,0);
    }
  }
  const aliasText=String(db.prepare("SELECT value FROM meta WHERE key='qa_migration_attachment_receipt'").get()?.['value']),alias=JSON.parse(aliasText) as Record<string,unknown>;
  if(JSON.stringify(alias)!==aliasText||Object.keys(alias).sort().join(',')!=='count,ledgerHash,migrationId,sha256,version'||alias['version']!==1||alias['migrationId']!==r['migrationId']||alias['ledgerHash']!==ledgerHash||!Number.isSafeInteger(alias['count'])||Number(alias['count'])<0||Number(alias['count'])>65536)return fail();
  const rows=db.prepare('SELECT * FROM qa_attachment_aliases ORDER BY ref_hash').all();
  if(rows.length!==alias['count']||hash(JSON.stringify(rows))!==alias['sha256'])return fail();
  for(const row of rows){
    if(typeof row['ref_hash']!=='string'||!/^[a-f0-9]{64}$/.test(row['ref_hash'])||typeof row['content_hash']!=='string'||!/^[a-f0-9]{64}$/.test(row['content_hash'])||typeof row['ref_json']!=='string'||hash(row['ref_json'])!==row['ref_hash']||!Number.isSafeInteger(row['bytes'])||Number(row['bytes'])<0)return fail();
    files.verifiedRange(join(paths.attachmentRoot,QA_ATTACHMENT_ALIAS_DIRECTORY,row['ref_hash'],row['content_hash']),row['content_hash'],Number(row['bytes']),0,0);
  }
  if(phase==='staging'||phase==='aborted'){
    const norm=(v:string)=>v.trim().replace(/\s+/g,' ');
    for(const table of ['messages','presence','meta','session_leases','qa_gates','qa_continuations','qa_attempts','qa_controls','qa_transfers','qa_import_items','qa_import_holds','qa_import_queue'])for(const op of ['INSERT','UPDATE','DELETE']){
      const sql=db.prepare("SELECT sql FROM sqlite_schema WHERE type='trigger' AND name=?").get('qa_stage_'+table+'_'+op.toLowerCase())?.['sql'];
      if(typeof sql!=='string'||norm(sql)!==norm(`CREATE TRIGGER qa_stage_${table}_${op.toLowerCase()} BEFORE ${op} ON ${table} BEGIN SELECT insrc_generation_staging_writer(); END`))return fail();
    }
  }
  const stageHash=hash(JSON.stringify({receipt,aliases:{count:alias['count'],sha256:alias['sha256']},ledgerHash}));
  return {paths,native,receipt,snapshot,migrationId:r['migrationId'],stageHash,ledgerHash,phase:String(phase)};
}

/** Exhaust every bounded chunk and reconcile it against independent custody. */
export async function verifyQaDurableManifest(manifest:QaMigrationManifest,chatHome:string,db:DatabaseSync,files:QaNativeFiles):Promise<void>{
  const seen=new Set<string>();
  for await(const chunk of readQaMigrationManifest(manifest,async c=>new TextDecoder('utf-8',{fatal:true}).decode(files.read(join(chatHome,'migration','source-manifest',c.name),QA_MIGRATION_LIMITS.chunkBytes)))){
    for(const item of chunk){
      if(seen.has(item.key))return fail();seen.add(item.key);
      const row=db.prepare('SELECT source,sha256,bytes FROM qa_import_items WHERE key=?').get(item.key);
      if(!row||row['source']!==item.source||row['sha256']!==item.sha256||row['bytes']!==item.bytes)return fail();
    }
  }
  if(seen.size!==Number(db.prepare('SELECT COUNT(*) AS n FROM qa_import_items').get()?.['n']))return fail();
}

/** Positive unused-data proof: absence of SQL activity is insufficient. Inspect
 * the whole generation session namespace, not just registered profile subroots,
 * plus attachments, output, known IDs and locks. Unrecognized files, partial
 * writes and new profiles are use, never an excuse to discard their contents. */
export function assertQaUnpublishedFileInventory(scope:QaGenerationScope,generationId:string,db:DatabaseSync,files:QaNativeFiles):void {
  const paths=qaGenerationPaths(scope,generationId),expected=new Map<string,{sha256:string;bytes:number}>();
  const roots=[join(paths.chatHome,'chat-sessions'),paths.attachmentRoot,paths.sessionLocks,paths.fileLocks,join(paths.chatHome,'chat-output'),join(paths.chatHome,'chat-known-ids.txt')];
  for(const row of db.prepare('SELECT active_path,sha256,bytes FROM qa_import_items WHERE active_path IS NOT NULL').all()){
    if(typeof row['active_path']!=='string'||!roots.some(root=>row['active_path']===root||String(row['active_path']).startsWith(root+'/'))||typeof row['sha256']!=='string'||!Number.isSafeInteger(row['bytes']))return fail();
    expected.set(row['active_path'],{sha256:row['sha256'],bytes:Number(row['bytes'])});
  }
  for(const row of db.prepare('SELECT ref_hash,content_hash,bytes FROM qa_attachment_aliases').all()){
    if(typeof row['ref_hash']!=='string'||!/^[a-f0-9]{64}$/.test(row['ref_hash'])||typeof row['content_hash']!=='string'||!/^[a-f0-9]{64}$/.test(row['content_hash'])||!Number.isSafeInteger(row['bytes']))return fail();
    expected.set(join(paths.attachmentRoot,QA_ATTACHMENT_ALIAS_DIRECTORY,row['ref_hash'],row['content_hash']),{sha256:row['content_hash'],bytes:Number(row['bytes'])});
  }
  let seen=0;
  const visit=(path:string,depth:number):void=>{
    if(++seen>65536||depth>64)throw Error('Offline chat maintenance refused: unused destination inventory capacity; retain evidence');
    let stat;try{stat=lstatSync(files.path(path));}catch(error){if((error as NodeJS.ErrnoException).code==='ENOENT')return;throw error;}
    if(stat.isDirectory()){for(const name of files.names(path))visit(join(path,name),depth+1);return;}
    const wanted=expected.get(path);
    if(!stat.isFile()||!wanted)throw Error('Offline chat maintenance refused: destination-file-used; retain evidence');
    files.verifiedRange(path,wanted.sha256,wanted.bytes,0,0);expected.delete(path);
  };
  for(const root of roots)visit(root,0);
  if(expected.size)return fail();
}
