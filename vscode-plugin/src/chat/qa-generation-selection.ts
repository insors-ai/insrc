/** Host-only reopening of an existing publication. No creation, source mutation,
 * maintenance authority or release qualification is manufactured here. */
import { createHash } from 'node:crypto';
import { lstatSync } from 'node:fs';
import { createRequire } from 'node:module';
import { join } from 'node:path';
import type { DatabaseSync } from 'node:sqlite';
import { captureQaGenerationScope, readQaGenerationScope, qaGenerationPaths, QaGenerationRefused } from './qa-generation-paths.js';
import type { QaGenerationScope } from './qa-generation-paths.js';
import { QaNativeFiles } from './qa-migration-files.js';
import { parseQaGenerationPointer, parseQaMigrationJournal, QA_MIGRATION_LIMITS } from './qa-migration-metadata.js';
import { inspectQaDurableGeneration, verifyQaDurableManifest } from './qa-generation-durable.js';
import { readQaSourceRetirement } from './qa-source-state.js';
import { projectChatSessionsRoot } from './project-local-store.js';
import { queuePathOf } from './chat-queue-identity.js';
import type { AttachmentRef } from './attachment-store.js';
import { QA_ATTACHMENT_ALIAS_DIRECTORY } from './qa-attachment-alias-paths.js';
const hash=(v:string|Uint8Array)=>createHash('sha256').update(v).digest('hex');
const database=(path:string)=>{const {DatabaseSync}=createRequire(import.meta.url)('node:sqlite') as typeof import('node:sqlite');return new DatabaseSync(path,{readOnly:true});};
const fail=():never=>{throw new QaGenerationRefused();};
export interface QaVerifiedGeneration {readonly kind:'native-verified-chat-generation'}
interface Binding {scope:QaGenerationScope;generationId:string;pointer:string;journal:string;dev:bigint;ino:bigint;queueDev:bigint;queueIno:bigint}
const verified=new WeakMap<QaVerifiedGeneration,Binding>();
function pin(files:QaNativeFiles,path:string,directory=false){const s=lstatSync(files.path(path),{bigint:true});if(!process.getuid||s.uid!==BigInt(process.getuid())||(directory?(!s.isDirectory()||!!(s.mode&0o077n)):(!s.isFile()||s.nlink!==1n)))return fail();return s;}
function read(files:QaNativeFiles,path:string){return files.read(path,QA_MIGRATION_LIMITS.metadataBytes).toString('utf8');}
/** Every use rechecks current native scope, pinned names and publication bytes.
 * Large retained manifests are checked once on opening, away from typing. */
export function readQaVerifiedGeneration(token:QaVerifiedGeneration){
  const b=verified.get(token);if(!b)return fail();const identity=readQaGenerationScope(b.scope),paths=qaGenerationPaths(b.scope,b.generationId),files=new QaNativeFiles();
  try{const d=pin(files,paths.chatHome,true),q=pin(files,paths.queuePath);if(d.dev!==b.dev||d.ino!==b.ino||q.dev!==b.queueDev||q.ino!==b.queueIno||read(files,paths.activePointer)!==b.pointer||read(files,join(paths.chatHome,'migration','journal.published.json'))!==b.journal)return fail();}
  finally{files.close();}
  return {scope:b.scope,identity,paths,generationId:b.generationId};
}
export async function openQaPublishedGeneration(scope:QaGenerationScope):Promise<QaVerifiedGeneration>{
  const native=readQaGenerationScope(scope),files=new QaNativeFiles();let db:DatabaseSync|undefined,source:DatabaseSync|undefined;
  try{
    const pointerPath=join(native.insrcHome,'chat-queue',native.repoKey+'.active.json'),pointerText=read(files,pointerPath),pointer=parseQaGenerationPointer(pointerText,scope),paths=qaGenerationPaths(scope,pointer.generationId);
    const directory=pin(files,paths.chatHome,true),queue=pin(files,paths.queuePath),base=join(paths.chatHome,'migration'),text=read(files,join(base,'journal.published.json'));
    if(hash(text)!==pointer.journalHash)return fail();
    // Recapture journal source names as native scopes, then run the closed parser.
    // Serialized fields alone never authorize paths or profile registration.
    const raw=JSON.parse(text) as {sources?:unknown};if(!Array.isArray(raw.sources)||!raw.sources.length||raw.sources.length>256)return fail();
    const scopes=raw.sources.map((value:unknown)=>{if(!value||typeof value!=='object')return fail();const s=value as Record<string,unknown>;if(typeof s['workspaceRoot']!=='string'||typeof s['globalStorageRoot']!=='string')return fail();return captureQaGenerationScope({insrcHome:native.insrcHome,workspaceRoot:s['workspaceRoot'],globalStorageRoot:s['globalStorageRoot']});});
    const journal=parseQaMigrationJournal(text,scope,scopes),staged=parseQaMigrationJournal(read(files,join(base,'journal.staged.json')),scope,scopes),retired=parseQaMigrationJournal(read(files,join(base,'journal.retired.json')),scope,scopes);
    const owner=scopes.find(s=>readQaGenerationScope(s).repoKey===native.repoKey);if(!owner)return fail();
    db=database(files.path(paths.queuePath));db.exec('PRAGMA synchronous=FULL');
    const durable=inspectQaDurableGeneration(owner,pointer.generationId,db,files);await verifyQaDurableManifest(durable.snapshot.manifest,paths.chatHome,db,files);
    if(!['published','verified'].includes(durable.phase)||journal.stage!=='published'||staged.stage!=='staged'||journal.migrationId!==pointer.migrationId||journal.destination.generationId!==pointer.generationId||durable.migrationId!==pointer.migrationId||staged.stageReceipt!==durable.stageHash||db.prepare("SELECT value FROM meta WHERE key='qa_migration_journal_hash'").get()?.['value']!==pointer.journalHash)return fail();
    if(JSON.stringify(staged.manifest)!==JSON.stringify(durable.snapshot.manifest))return fail();
    const samePaths=(a:readonly string[],b:readonly string[])=>JSON.stringify([...new Set(a)].sort())===JSON.stringify([...new Set(b)].sort());
    const identities=scopes.map(readQaGenerationScope);
    if(!samePaths(durable.snapshot.roots.filter(r=>r.kind==='profile').map(r=>r.path),identities.map(i=>join(i.globalStorageRoot,'chat-sessions',i.workspaceKey)))||!samePaths(durable.snapshot.roots.filter(r=>r.kind==='workspace').map(r=>r.path),identities.map(i=>projectChatSessionsRoot(i.workspaceRoot))))return fail();
    const expectedQueues=new Map(durable.snapshot.queues.map(q=>[q.source,q]));
    if(new Set(journal.sources.map(s=>s.queuePath)).size!==expectedQueues.size||journal.sources.some(s=>{const q=expectedQueues.get(s.queuePath);return !q||q.schemaVersion!==s.schemaVersion||q.dataVersion!==s.dataVersion||q.logicalHash!==s.logicalHash;}))return fail();
    const sourcePath=queuePathOf(native.insrcHome,native.repoKey),sourceVector=journal.sources.find(s=>s.queuePath===sourcePath);if(!sourceVector)return fail();
    pin(files,sourcePath);source=database(files.path(sourcePath));
    const receipt=JSON.stringify({version:1,migrationId:pointer.migrationId,repoKey:native.repoKey,generationId:pointer.generationId,stageHash:durable.stageHash,sourceHash:sourceVector.logicalHash});
    if(readQaSourceRetirement(source)?.receipt!==receipt)return fail();
    const expectedRetired={...staged,stage:'source-retired',retirementReceipt:hash(receipt)},publicationReceipt=hash(JSON.stringify({migrationId:pointer.migrationId,generationId:pointer.generationId,stageHash:durable.stageHash,retirementReceipt:hash(receipt)}));
    if(JSON.stringify(retired)!==JSON.stringify(expectedRetired)||text!==JSON.stringify({...expectedRetired,stage:'published',publicationReceipt}))return fail();
    const token:QaVerifiedGeneration=Object.freeze({kind:'native-verified-chat-generation'});
    verified.set(token,{scope,generationId:pointer.generationId,pointer:pointerText,journal:text,dev:directory.dev,ino:directory.ino,queueDev:queue.dev,queueIno:queue.ino});readQaVerifiedGeneration(token);return token;
  }finally{source?.close();db?.close();files.close();}
}
export type QaHostSelection={kind:'legacy';qa:boolean}|{kind:'generation';generation:QaVerifiedGeneration}|{kind:'recovery';message:string};
/** No pointer is legacy only while its source has no retirement receipt. */
export async function selectQaHostGeneration(scope:QaGenerationScope):Promise<QaHostSelection>{
  const n=readQaGenerationScope(scope),files=new QaNativeFiles();let db:DatabaseSync|undefined;
  try{
    const path=join(n.insrcHome,'chat-queue',n.repoKey+'.active.json');
    let exists=true;try{lstatSync(files.path(path));}catch(error){if((error as NodeJS.ErrnoException).code!=='ENOENT')throw error;exists=false;}
    if(exists)return {kind:'generation',generation:await openQaPublishedGeneration(scope)};
    const source=queuePathOf(n.insrcHome,n.repoKey);try{lstatSync(files.path(source));}catch(error){if((error as NodeJS.ErrnoException).code==='ENOENT')return {kind:'legacy',qa:false};throw error;}
    pin(files,source);db=database(files.path(source));
    if(readQaSourceRetirement(db))return fail();
    return {kind:'legacy',qa:db.prepare("SELECT value FROM meta WHERE key='schema_version'").get()?.['value']==='4'};
  }catch{return {kind:'recovery',message:'Chat generation verification failed. Saved chats are retained. Keep drafts in recovery and resume the same migration using the approved offline helper; never reopen the retired source for writing.'};}
  finally{db?.close();files.close();}
}
/** Exact host-owned historical reference; browser messages supply only an ID. */
export function resolveQaPublishedAttachment(token:QaVerifiedGeneration,ref:AttachmentRef):string{
  const {paths}=readQaVerifiedGeneration(token),db=database(paths.queuePath),files=new QaNativeFiles();
  try{
    const text=JSON.stringify({id:ref.id,name:ref.name,kind:ref.kind,size:ref.size,path:ref.path}),key=hash(text),row=db.prepare('SELECT * FROM qa_attachment_aliases WHERE ref_hash=?').get(key);
    if(!row){const path=files.path(ref.path);if(!path.startsWith(paths.attachmentRoot+'/'))return fail();return path;}
    if(row['ref_json']!==text||row['bytes']!==ref.size||typeof row['content_hash']!=='string'||!/^[a-f0-9]{64}$/.test(row['content_hash']))return fail();
    const path=join(paths.attachmentRoot,QA_ATTACHMENT_ALIAS_DIRECTORY,key,row['content_hash']);files.verifiedRange(path,row['content_hash'],ref.size,0,0);return path;
  }finally{db.close();files.close();}
}
