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
export async function qaOfflineFixture(){
  const f=legacySnapshotFixture();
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
  const snapshot=await captureQaLegacySnapshot(f.scope,randomUUID()),stage=await stageQaGeneration(f.scope,randomUUID(),snapshot);
  await installQaImportedExecutionGuards(stage);const aliases=await prepareQaAttachmentAliases(stage),{paths}=readQaCreatedGeneration(stage.generation);
  return {...f,old,prepared,original,headBytes,assetBytes,snapshot,stage,aliases,paths,close(){old.close();f.done();}};
}
