/** Shared native source checks; no destination publication or provider access. */
import { lstatSync,realpathSync } from 'node:fs';
import { join } from 'node:path';
import type { DatabaseSync } from 'node:sqlite';
import { captureQaNativeProcesses,isQaPotentialWriterProcess } from './qa-cutover-census.js';
import { nativeQaDomain,verifyQaCensusDomain } from './qa-native-domain.js';
import { observeProcess } from './session-lock.js';
import { assertQaNativeHostAdmission } from './qa-host-admission.js';
import type { QaHostAdmission } from './qa-host-admission.js';
import { qaLegacyLogicalDigest } from './qa-legacy-snapshot.js';
import type { QaLegacySnapshot } from './qa-legacy-snapshot.js';
import { QaNativeFiles } from './qa-migration-files.js';
import { readQaGenerationScope } from './qa-generation-paths.js';
import type { QaGenerationScope } from './qa-generation-paths.js';
import { queuePathOf } from './chat-queue-identity.js';
const quote=(s:string)=>'"'+s.replaceAll('"','""')+'"';
const norm=(s:string)=>s.trim().replace(/\s+/g,' ');
const fail=(reason:string):never=>{throw Error('Chat generation publication refused: '+reason);};
const retirementSchema='CREATE TABLE qa_source_retirement(id INTEGER PRIMARY KEY CHECK(id=1),receipt TEXT NOT NULL)';
const retirementFence=(table:string,op:string)=>`CREATE TRIGGER ${quote('qa_retired_'+table+'_'+op.toLowerCase())} BEFORE ${op} ON ${quote(table)} BEGIN SELECT RAISE(ABORT,'legacy chat source retired'); END`;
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
  for(const actor of captureQaNativeProcesses())if(isQaPotentialWriterProcess(actor))return fail('live-supported-writer');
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
  const visit=(path:string,kind:string,depth=0):void=>{
    if(++visited>65536||depth>64)return fail('source-file-capacity');
    let stat;try{stat=lstatSync(files.path(path));}catch(e){if((e as NodeJS.ErrnoException).code==='ENOENT')return;throw e;}
    if(stat.isSymbolicLink())return fail('source-symbolic-path');
    if(stat.isDirectory()){for(const name of files.names(path))visit(join(path,name),kind,depth+1);return;}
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
  const localTransaction=!db.isTransaction;if(localTransaction)db.exec('BEGIN IMMEDIATE');
  try{
    assertQaOfflineCensus();assertQaSourceSqlQuiescent(db);if(qaLegacyLogicalDigest(db).hash!==sourceHash)return fail('source-sql-drift');
    const retired=JSON.stringify({version:1,migrationId,repoKey:native.repoKey,generationId,stageHash,sourceHash});
    if(db.prepare("SELECT 1 FROM sqlite_schema WHERE name GLOB 'qa_retired_*' OR name='qa_source_retirement' LIMIT 1").get())return fail('unreconciled-source-retirement');
    db.exec(retirementSchema);db.prepare('INSERT INTO qa_source_retirement VALUES(1,?)').run(retired);
    for(const row of db.prepare("SELECT name FROM sqlite_schema WHERE type='table' AND name NOT LIKE 'sqlite_%' ORDER BY name").all())for(const op of ['INSERT','UPDATE','DELETE'])db.exec(retirementFence(String(row['name']),op));
    if(localTransaction)db.exec('COMMIT');return retired;
  }catch(e){if(localTransaction&&db.isTransaction)db.exec('ROLLBACK');throw e;}
}
