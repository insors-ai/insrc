import { readFileSync, writeFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { randomUUID } from 'node:crypto';
import { createQaCandidateDomain, readQaCandidateDomain } from '../qa-candidate-domain.js';
import { qaOfflineSourceFixture } from './qa-offline-fixture.js';
import { captureQaLegacySnapshot } from '../qa-legacy-snapshot.js';
import { stageQaGeneration } from '../qa-generation-stage.js';
import { installQaImportedExecutionGuards } from '../qa-import-guards.js';
import { prepareQaAttachmentAliases } from '../qa-attachment-aliases.js';
import { publishQaGeneration } from '../qa-generation-publication.js';
import { qaGenerationPaths } from '../qa-generation-paths.js';
import { observeProcess } from '../session-lock.js';
import { qaPending, qaResolved, qaState } from './qa-session-fixture.js';
import { qaImportOriginalJson } from '../qa-generation-stage.js';
import { durable, fileInventory, ioName, atomicName, preservationPoints } from './qa-preservation-matrix.js';
import type { MatrixSetup } from './qa-preservation-matrix.js';
const [control,point,fault]=process.argv.slice(2);
if(!control||!point||!preservationPoints.includes(point as never)||!['SIGKILL','EIO','ENOSPC'].includes(fault??''))throw Error('Invalid private matrix arguments');
const domain=createQaCandidateDomain(control),roots=readQaCandidateDomain(domain),f=qaOfflineSourceFixture(domain);
// Real independent large attachment creates an actual mid-copy observation.
writeFileSync(join(dirname(f.asset),'large-unreferenced.bin'),Buffer.alloc(600*1024,73),{mode:0o600});
// Historical decision bytes are fixture data, never current native execution or census proof.
const record=qaResolved(qaPending({repoKey:f.identity.repoKey,sessionId:'s'}));
const head=JSON.parse(readFileSync(f.head,'utf8'));head.qaState=qaState([record]);head.rows=1;
writeFileSync(f.head,JSON.stringify(head,null,2));
writeFileSync(f.rows,JSON.stringify({role:'qa',at:'2026-12-07T00:00:00.000Z',identity:record.identity,requestSnapshot:record.request,terminalSnapshot:record.terminal})+'\n');
writeFileSync(join(f.sessions,'unknown.head.json'),JSON.stringify({v:1,id:'unknown',provider:'codex',qaState:{version:999,fixture:'retain exact bytes'}}),{mode:0o600});
const rows=f.old.prepare('SELECT * FROM messages ORDER BY seq');rows.setReadBigInts(true);const messages=JSON.stringify([...rows.iterate()].map(qaImportOriginalJson));f.old.close();
const observation=observeProcess(process.pid);if(observation.kind!=='present')throw Error('Actual matrix actor identity unavailable');
const migrationId=randomUUID(),generationId=randomUUID(),paths=qaGenerationPaths(f.scope,generationId);
const files=[...fileInventory(f.sessions),...fileInventory(join(f.input.insrcHome,'chat-attachments')),...fileInventory(f.output),...fileInventory(join(f.input.insrcHome,'chat-known-ids.txt'))];
const setup:MatrixSetup={version:1,point,fault:fault as MatrixSetup['fault'],pid:process.pid,startedAt:observation.startedAt,root:roots.root,input:f.input,migrationId,generationId,source:f.queue,messages,files};
durable(join(control,'setup.json'),setup);
let reached=false;
const hit=(name:string,event?:unknown)=>{
  if(name!==point||reached)return;reached=true;durable(join(control,'reached.json'),{point,fault,pid:process.pid,startedAt:observation.startedAt,event});
  if(fault==='SIGKILL')Atomics.wait(new Int32Array(new SharedArrayBuffer(4)),0,0);
  throw Object.assign(Error('Injected native matrix '+fault),{code:fault});
};
try{
  const snapshot=await captureQaLegacySnapshot(f.scope,migrationId,{fileCheckpoint:event=>hit(ioName('snapshot',event,f.queue,paths.queuePath),event)});
  const stage=await stageQaGeneration(f.scope,generationId,snapshot,{fileCheckpoint:event=>hit(ioName('stage',event,f.queue,paths.queuePath),event)});
  await installQaImportedExecutionGuards(stage);hit('guards:installed');
  const aliases=await prepareQaAttachmentAliases(stage,{fileCheckpoint:event=>hit(ioName('aliases',event,f.queue,paths.queuePath),event)});hit('aliases:complete');
  await publishQaGeneration(stage,snapshot,aliases,{checkpoint:name=>hit('publication:'+name),ioCheckpoint:event=>hit(atomicName(event),event),fileCheckpoint:event=>hit(ioName('publication',event,f.queue,paths.queuePath),event)});
  throw Error('Requested native matrix boundary was not reached');
}catch(error){
  durable(join(control,'outcome.json'),{reached,kind:reached?'injected-refusal':'unexpected',error:error instanceof Error?error.message:'unknown'});
  if(!reached)process.exitCode=1;
}
// No cleanup: source, partial files, journals and stage are retained evidence.
