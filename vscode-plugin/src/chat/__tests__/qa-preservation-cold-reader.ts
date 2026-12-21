/** Independent cold process: no in-memory snapshot/stage creation token survives. */
import assert from 'node:assert/strict';
import { existsSync, lstatSync, readFileSync, readdirSync } from 'node:fs';
import { randomUUID } from 'node:crypto';
import { startQaOfflineMigration } from '../../qa-maintenance.js';
import { dirname, join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { captureQaGenerationScope, qaGenerationPaths } from '../qa-generation-paths.js';
import { reconcileQaOfflineGeneration } from '../qa-offline-maintenance.js';
import { readQaSourceRetirement } from '../qa-generation-publication.js';
import { openQaPublishedGeneration, resolveQaPublishedAttachment, readQaVerifiedGeneration } from '../qa-generation-selection.js';
import { readQaMigrationManifest } from '../qa-migration-metadata.js';
import { qaImportOriginalJson } from '../qa-generation-stage.js';
import { qaMetadataHash } from '../qa-origin-binding.js';
import { QaNativeFiles } from '../qa-migration-files.js';
import { durable, digest } from './qa-preservation-matrix.js';
import type { MatrixSetup } from './qa-preservation-matrix.js';
const control=process.argv[2];if(!control)throw Error('Missing private matrix control');
const setup=JSON.parse(readFileSync(join(control,'setup.json'),'utf8')) as MatrixSetup;
assert.equal(dirname(setup.root),control);assert.equal(setup.input.insrcHome,join(setup.root,'home'));assert.equal(setup.input.workspaceRoot,join(setup.root,'workspace'));assert.equal(setup.input.globalStorageRoot,join(setup.root,'profile'));
const scope=captureQaGenerationScope(setup.input);
let migrationId=setup.migrationId,generationId=setup.generationId,paths=qaGenerationPaths(scope,generationId),recovery='same-journal';
function source(){
  const db=new DatabaseSync(setup.source,{readOnly:true});
  try{assert.equal(db.prepare("SELECT value FROM meta WHERE key='schema_version'").get()?.['value'],'3');assert.equal(db.prepare("SELECT value FROM meta WHERE key='qa_storage_birth'").get(),undefined);
    const rows=db.prepare('SELECT * FROM messages ORDER BY seq');rows.setReadBigInts(true);assert.equal(JSON.stringify([...rows.iterate()].map(qaImportOriginalJson)),setup.messages);return !!readQaSourceRetirement(db);
  }finally{db.close();}
}
const before=source();
for(const file of setup.files){const s=lstatSync(file.path);assert.ok(s.isFile()&&!s.isSymbolicLink()&&s.nlink===1);const bytes=readFileSync(file.path);assert.equal(bytes.length,file.bytes);assert.equal(digest(bytes),file.sha256);}
const staged=join(paths.chatHome,'migration/journal.staged.json');let completeJournal=false;
try{const v=JSON.parse(readFileSync(staged,'utf8'));completeJournal=v.stage==='staged'&&v.migrationId===setup.migrationId&&v.destination.generationId===setup.generationId;}catch{/* Incomplete metadata is retained, never trusted. */}
if(!completeJournal){
  assert.equal(before,false,'incomplete pre-retirement evidence cannot retire the source');assert.equal(existsSync(paths.activePointer),false);
  await assert.rejects(reconcileQaOfflineGeneration(scope,generationId,'resume',{expectedMigrationId:migrationId}));
  assert.equal(source(),false);assert.equal(existsSync(paths.activePointer),false);
  if(process.argv.includes('--retry-incomplete')){
    // Explicit fixture operator action: a new recorded import, no adoption or
    // deletion of the incomplete destination and no combining old snapshots.
    migrationId=randomUUID();generationId=randomUUID();recovery='fresh-import-after-incomplete-refusal';
    const result=await startQaOfflineMigration(scope,migrationId,generationId);assert.equal(result.state,'published');
    paths=qaGenerationPaths(scope,generationId);completeJournal=true;
  }
}
let mappings=0,aliases=0,state:'retained-incomplete'|'published'='retained-incomplete';
if(completeJournal){
  const result=await reconcileQaOfflineGeneration(scope,generationId,'resume',{expectedMigrationId:migrationId});assert.equal(result.state,'published');
  assert.deepEqual(await reconcileQaOfflineGeneration(scope,generationId,'resume',{expectedMigrationId:migrationId}),result);
  const generation=await openQaPublishedGeneration(scope),selected=readQaVerifiedGeneration(generation);assert.equal(selected.generationId,generationId);
  const db=new DatabaseSync(paths.queuePath,{readOnly:true}),files=new QaNativeFiles();
  try{
    assert.equal(db.prepare("SELECT value FROM meta WHERE key='schema_version'").get()?.['value'],'4');
    const birth=JSON.parse(String(db.prepare("SELECT value FROM meta WHERE key='qa_storage_birth'").get()?.['value']));assert.equal(birth.queuePath,paths.queuePath);
    const snapshot=JSON.parse(readFileSync(join(paths.chatHome,'migration/source-snapshot.json'),'utf8'));
    const imported=db.prepare('SELECT original_json FROM qa_import_queue ORDER BY seq').all().map(r=>r['original_json']);assert.equal(JSON.stringify(imported),setup.messages);
    assert.equal(db.prepare('SELECT COUNT(*) AS n FROM session_leases').get()?.['n'],0);
    assert.equal(db.prepare('SELECT COUNT(*) AS n FROM presence').get()?.['n'],0);
    for(const table of ['qa_gates','qa_continuations','qa_attempts','qa_controls','qa_transfers'])assert.equal(db.prepare('SELECT COUNT(*) AS n FROM '+table).get()?.['n'],0,'historical execution authority is not imported');
    for(const q of snapshot.queues){const saved=new DatabaseSync(q.snapshot,{readOnly:true});try{assert.deepEqual(saved.prepare('PRAGMA integrity_check').all().map(r=>r['integrity_check']),['ok']);assert.equal(saved.prepare("SELECT value FROM meta WHERE key='schema_version'").get()?.['value'],'3');assert.equal(saved.prepare("SELECT value FROM meta WHERE key='qa_storage_birth'").get(),undefined);}finally{saved.close();}}
    assert.equal(db.prepare("SELECT COUNT(*) AS n FROM qa_import_sessions WHERE state NOT IN ('held','read-only') OR context_verified<>0").get()?.['n'],0);
    assert.equal(db.prepare("SELECT COUNT(*) AS n FROM qa_import_rows WHERE state NOT IN ('held','read-only')").get()?.['n'],0);
    for await(const chunk of readQaMigrationManifest(snapshot.manifest,async c=>readFileSync(join(paths.chatHome,'migration/source-manifest',c.name),'utf8'))){
      for(const item of chunk){const row=db.prepare('SELECT * FROM qa_import_items WHERE key=?').get(item.key);assert.ok(row);assert.equal(row['source'],item.source);assert.equal(row['sha256'],item.sha256);assert.equal(row['bytes'],item.bytes);
        const retained=join(paths.chatHome,'migration/retained',item.key);assert.equal(row['retained'],retained);files.verifiedRange(retained,item.sha256,item.bytes,0,0);mappings++;
      }
    }
    assert.equal(mappings,snapshot.manifest.items);assert.equal(db.prepare('SELECT COUNT(*) AS n FROM qa_import_items').get()?.['n'],mappings);
    for(const row of db.prepare('SELECT ref_json,content_hash,bytes FROM qa_attachment_aliases').all()){
      const ref=JSON.parse(String(row['ref_json'])),resolved=resolveQaPublishedAttachment(generation,ref);assert.equal(digest(readFileSync(resolved)),row['content_hash']);assert.equal(lstatSync(resolved).size,row['bytes']);aliases++;
    }
    assert.ok(aliases>0);assert.ok(mappings>=setup.files.length);
    // A cold reader independently verifies the immutable head and decision row.
    for(const name of ['s.head.json','s.rows.ndjson']){const expected=setup.files.find(f=>f.path===join(setup.input.workspaceRoot,'.insrc/chat-sessions',name));assert.ok(expected);assert.equal(digest(readFileSync(join(paths.workspaceSessions,name))),expected.sha256);}
    const unknown=setup.files.find(f=>f.path.endsWith('/unknown.head.json'));assert.ok(unknown);assert.ok(db.prepare('SELECT 1 FROM qa_import_items WHERE sha256=? AND disposition=?').get(unknown.sha256,'read-only'));
  }finally{files.close();db.close();}
  assert.equal(source(),true);state='published';
  const old=new DatabaseSync(setup.source);try{assert.throws(()=>old.prepare('UPDATE messages SET text=? WHERE seq=2').run('must refuse'),/retired/);}finally{old.close();}
}
// Preserve all independently incomplete atomic temporary bytes after recovery.
const evidence={version:1,migrationId,generationId,recovery,originalMigrationId:setup.migrationId,originalGenerationId:setup.generationId,point:setup.point,fault:setup.fault,state,mappings,aliases,sourceFiles:setup.files.length,sourceSchema:3,destinationSchema:state==='published'?4:null,originalRowsDigest:qaMetadataHash(setup.messages),pid:process.pid,retainedRoot:setup.root};
durable(join(control,'cold.json'),evidence);process.stdout.write(JSON.stringify({state,mappings,aliases})+'\n');
