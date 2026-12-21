/** Every physical source is pinned and transactionally checked, including
 * read-only/foreign imports. Only the selected primary is ever mutated. */
import { lstatSync,realpathSync } from 'node:fs';
import { join } from 'node:path';
import { projectChatSessionsRoot } from './project-local-store.js';
import { DatabaseSync } from 'node:sqlite';
import { queuePathOf } from './chat-queue-identity.js';
import { readQaGenerationScope } from './qa-generation-paths.js';
import type { QaGenerationScope } from './qa-generation-paths.js';
import { acquireQaHostAdmission,assertQaNativeHostAdmission } from './qa-host-admission.js';
import type { QaHostAdmission } from './qa-host-admission.js';
import { qaLegacyLogicalDigest } from './qa-legacy-snapshot.js';
import type { QaLegacyQueueSnapshot,QaLegacySnapshot } from './qa-legacy-snapshot.js';
import { assertQaSourceSqlQuiescent,readQaSourceRetirement } from './qa-source-state.js';
import { nativeQaDomain } from './qa-native-domain.js';
import type { QaMigrationSource } from './qa-migration-metadata.js';
import { QaNativeFiles } from './qa-migration-files.js';
const fail=(reason:string):never=>{throw Error('Source queue maintenance refused: '+reason+'; retain all source evidence');};
export class QaSourceQueues {
  private readonly queues=new Map<string,{db:DatabaseSync;expected:QaLegacyQueueSnapshot;dev:bigint;ino:bigint;owned:boolean}>();
  private readonly admissions=new Map<string,QaHostAdmission>();
  private readonly transactions=new Set<string>();
  private readonly identities;
  readonly primaryPath:string;
  private readonly primaryHome:string;
  constructor(scope:QaGenerationScope,sourceScopes:readonly QaGenerationScope[],snapshot:QaLegacySnapshot,primary:DatabaseSync,private readonly files:QaNativeFiles,admission:QaHostAdmission){
    const native=readQaGenerationScope(scope);this.primaryHome=native.insrcHome;this.primaryPath=queuePathOf(native.insrcHome,native.repoKey);this.identities=sourceScopes.map(readQaGenerationScope);
    const expected=snapshot.queues;
    assertQaNativeHostAdmission(admission,native.insrcHome);this.admissions.set(native.insrcHome,admission);
    try{
      if(!expected.length||expected.length>256||new Set(expected.map(q=>q.source)).size!==expected.length||new Set(this.identities.map(i=>JSON.stringify(i))).size!==this.identities.length)return fail('source-vector');
      const equal=(a:readonly string[],b:readonly string[])=>JSON.stringify([...new Set(a)].sort())===JSON.stringify([...new Set(b)].sort());
      if(!equal(snapshot.roots.filter(r=>r.kind==='profile').map(r=>r.path),this.identities.map(i=>join(i.globalStorageRoot,'chat-sessions',i.workspaceKey)))||!equal(snapshot.roots.filter(r=>r.kind==='workspace').map(r=>r.path),this.identities.map(i=>projectChatSessionsRoot(i.workspaceRoot))))return fail('source-scope-vector');
      const physical=new Set(this.identities.map(i=>queuePathOf(i.insrcHome,i.repoKey)));
      if(physical.size!==expected.length||expected.some(q=>!physical.has(q.source)))return fail('source-vector');
      for(const home of [...new Set(this.identities.map(i=>i.insrcHome))].sort())if(!this.admissions.has(home)){
        const held=acquireQaHostAdmission(home);if(!held)return fail('source-home-busy');this.admissions.set(home,held);
      }
      for(const q of [...expected].sort((a,b)=>a.source.localeCompare(b.source))){
        const stat=lstatSync(files.path(q.source),{bigint:true});if(!stat.isFile()||stat.nlink!==1n||!process.getuid||stat.uid!==BigInt(process.getuid()))return fail('source-file');
        const owned=q.source!==this.primaryPath,db=owned?new DatabaseSync(files.path(q.source)):primary;
        this.queues.set(q.source,{db,expected:q,dev:stat.dev,ino:stat.ino,owned});db.exec('PRAGMA synchronous=FULL; PRAGMA busy_timeout=1000');
        const main=db.prepare('PRAGMA database_list').all().find(row=>row['name']==='main')?.['file'];if(typeof main!=='string'||realpathSync(main)!==q.source)return fail('source-database-scope');
      }
      if(!this.queues.has(this.primaryPath))return fail('primary-source');this.assertPinned();
    }catch(error){this.close();throw error;}
  }
  assertPinned():void {
    for(const [home,held] of this.admissions)assertQaNativeHostAdmission(held,home);
    for(const [path,q] of this.queues){const stat=lstatSync(this.files.path(path),{bigint:true});if(!stat.isFile()||stat.nlink!==1n||stat.dev!==q.dev||stat.ino!==q.ino||!process.getuid||stat.uid!==BigInt(process.getuid()))return fail('source-file-changed');}
  }
  journalSources():QaMigrationSource[]{
    return this.identities.map(i=>{const q=this.queues.get(queuePathOf(i.insrcHome,i.repoKey))!.expected;return {repoKey:i.repoKey,workspaceRoot:i.workspaceRoot,globalStorageRoot:i.globalStorageRoot,queuePath:q.source,schemaVersion:q.schemaVersion,dataVersion:q.dataVersion,logicalHash:q.logicalHash,nativeDomain:nativeQaDomain(),writers:[]};});
  }
  assertJournalSources(recorded:readonly QaMigrationSource[]):void {
    const expected=this.journalSources(),key=(s:QaMigrationSource)=>JSON.stringify([s.repoKey,s.workspaceRoot,s.globalStorageRoot,s.queuePath,s.schemaVersion,s.dataVersion,s.logicalHash]);
    if(recorded.length!==expected.length||JSON.stringify(recorded.map(key).sort())!==JSON.stringify(expected.map(key).sort()))return fail('journal-source-vector');
  }
  assertUnchanged(primaryRetired?:string):void {
    this.assertPinned();
    for(const [path,q] of this.queues){
      const retired=path===this.primaryPath?readQaSourceRetirement(q.db):undefined;
      if(path===this.primaryPath&&retired?.receipt!==primaryRetired)return fail('source-retirement-changed');
      if(Number(q.db.prepare("SELECT value FROM meta WHERE key='schema_version'").get()?.['value'])!==q.expected.schemaVersion||qaLegacyLogicalDigest(q.db,path===this.primaryPath&&primaryRetired!==undefined).hash!==q.expected.logicalHash)return fail('source-advanced');
      assertQaSourceSqlQuiescent(q.db);
    }
  }
  begin():void {
    try{this.assertPinned();for(const [path,q] of this.queues){if(q.db.isTransaction)return fail('unexpected-source-transaction');q.db.exec('BEGIN IMMEDIATE');this.transactions.add(path);}}
    catch(error){this.rollback();throw error;}
  }
  commitPrimary():void {const q=this.queues.get(this.primaryPath)!;if(!this.transactions.has(this.primaryPath)||!q.db.isTransaction)return fail('primary-lock-not-held');q.db.exec('COMMIT');this.transactions.delete(this.primaryPath);}
  rollback():void {for(const path of [...this.transactions].reverse()){const q=this.queues.get(path)!;if(q.db.isTransaction)q.db.exec('ROLLBACK');this.transactions.delete(path);}}
  close():void {
    this.rollback();for(const q of this.queues.values())if(q.owned)q.db.close();
    for(const [home,held] of this.admissions)if(home!==this.primaryHome)held.release();this.queues.clear();this.admissions.clear();
  }
}
