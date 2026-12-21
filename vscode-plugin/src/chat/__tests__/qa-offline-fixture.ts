import { legacySnapshotFixture } from './qa-legacy-fixture.js';
import { readFileSync,writeFileSync,rmSync } from 'node:fs';
import { join } from 'node:path';
import { randomUUID } from 'node:crypto';
import { DatabaseSync } from 'node:sqlite';
import { captureQaLegacySnapshot } from '../qa-legacy-snapshot.js';
import { stageQaGeneration } from '../qa-generation-stage.js';
import { installQaImportedExecutionGuards } from '../qa-import-guards.js';
import { prepareQaAttachmentAliases } from '../qa-attachment-aliases.js';
import { createFileChatSessionStore } from '../session-file-store.js';
import { readQaCreatedGeneration } from '../qa-generation-ownership.js';
import type { QaCandidateDomain } from '../qa-candidate-domain.js';
export function qaOfflineSourceFixture(domain?:QaCandidateDomain,options:{retainEvidence?:boolean}={}){
  const f=legacySnapshotFixture('s',domain);
  // Construct an offline source, rather than fabricating absent observations for
  // the deliberately uncertain/live source used by the preservation tests.
  const row=JSON.parse(readFileSync(f.rows,'utf8'));row.at='2026-12-07T00:00:00.000Z';
  rmSync(f.head);rmSync(f.rows);
  const sessions=createFileChatSessionStore({root:f.sessions,lockRoot:join(f.input.insrcHome,'chat-file-locks'),genId:()=> 's'});
  const chat=sessions.create('codex');chat.title='kept';chat.draft='unsent';sessions.save(chat);sessions.append(chat.id,row);
  for(const name of ['orphan.rows.previous.ndjson','invalid.rows.ndjson'])rmSync(join(f.sessions,name));
  const old=new DatabaseSync(f.queue);old.exec('DELETE FROM presence; DELETE FROM session_leases');
  const prepared=old.prepare('UPDATE messages SET text=? WHERE seq=2');prepared.run('earlier queued text');
  const original=JSON.stringify(old.prepare('SELECT * FROM messages ORDER BY seq').all()),headBytes=readFileSync(f.head),assetBytes=readFileSync(f.asset);
  return {...f,old,prepared,original,headBytes,assetBytes,close(){old.close();if(!options.retainEvidence)f.done();}};
}
export async function qaOfflineFixture(domain?:QaCandidateDomain,options:{retainEvidence?:boolean}={}){
  const f=qaOfflineSourceFixture(domain,options);
  const snapshot=await captureQaLegacySnapshot(f.scope,randomUUID()),stage=await stageQaGeneration(f.scope,randomUUID(),snapshot);
  await installQaImportedExecutionGuards(stage);const aliases=await prepareQaAttachmentAliases(stage),{paths}=readQaCreatedGeneration(stage.generation);
  return {...f,snapshot,stage,aliases,paths};
}

/** Two distinct real source queues in the same supported native home. */
export async function qaMultipleSourceFixture(domain?:QaCandidateDomain,options:{retainEvidence?:boolean}={}){
  const first=await qaOfflineFixture(domain,options),input={insrcHome:first.input.insrcHome,workspaceRoot:join(first.root,'secondary-workspace'),globalStorageRoot:join(first.root,'secondary-profile')};
  const {mkdirSync}=await import('node:fs');mkdirSync(input.workspaceRoot);mkdirSync(input.globalStorageRoot);
  const {captureQaGenerationScope,readQaGenerationScope}=await import('../qa-generation-paths.js'),scope=captureQaGenerationScope(input),identity=readQaGenerationScope(scope);
  const {queuePathOf}=await import('../chat-queue-identity.js'),{createChatQueueStore}=await import('../chat-queue-store.js'),path=queuePathOf(input.insrcHome,identity.repoKey);
  const queue=createChatQueueStore({path,mode:'session-leases',now:()=>1000,pluginVersion:'actual-secondary-source',openDatabase:p=>new DatabaseSync(p) as unknown as import('../chat-queue-store.js').SqliteDatabase});
  const sessions=createFileChatSessionStore({root:join(input.workspaceRoot,'.insrc','chat-sessions'),lockRoot:join(input.insrcHome,'chat-file-locks'),genId:()=> 'secondary'});sessions.create('codex');
  const queued=queue.enqueue({key:'secondary::intent',sessionId:'secondary',turnId:'intent',windowKey:'B',origin:'typed',text:'secondary original intent',attachments:[]});if(!queued.ok)throw Error('native secondary source enqueue failed');
  const scopes=[first.scope,scope],snapshot=await captureQaLegacySnapshot(first.scope,randomUUID(),{sourceScopes:scopes}),stage=await stageQaGeneration(first.scope,randomUUID(),snapshot);
  await installQaImportedExecutionGuards(stage);const aliases=await prepareQaAttachmentAliases(stage),{paths}=readQaCreatedGeneration(stage.generation),secondary=new DatabaseSync(path);
  return {...first,snapshot,stage,aliases,paths,sourceScopes:scopes,secondary,secondaryPath:path,close(){secondary.close();queue.close();first.close();}};
}
