/** Owned crash actor. Kernel closure, not a timeout label, retires its lifetime. */
import { qaOfflineFixture } from './qa-offline-fixture.js';
import { basename,dirname,join } from 'node:path';
import { createQaCandidateDomain } from '../qa-candidate-domain.js';
import { observeProcess } from '../session-lock.js';
import { durable } from './qa-preservation-matrix.js';
import { reconcileQaOfflineGeneration } from '../qa-offline-maintenance.js';
import { publishQaGeneration } from '../qa-generation-publication.js';
const [point,marker]=process.argv.slice(2);if(!point||!marker)throw Error('missing crash actor arguments');
const f=await qaOfflineFixture(createQaCandidateDomain(dirname(marker)),{retainEvidence:true});
const observed=observeProcess(process.pid);if(observed.kind!=='present')throw Error('Native offline actor unavailable');
const evidence={root:f.root,input:f.input,generationId:f.paths.chatHome.split('/').pop(),migrationId:f.stage.migrationId,source:f.queue,pid:process.pid,startedAt:observed.startedAt};
durable(join(dirname(marker),'setup.json'),evidence);
const pause=(key:string)=>{if(key!==point)return;durable(marker,{...evidence,reached:key});Atomics.wait(new Int32Array(new SharedArrayBuffer(4)),0,0);};
const ioCheckpoint=(event:{path:string;point:string})=>pause((event.path.endsWith('.active.json')?'pointer':basename(event.path))+':'+event.point);
try{
  try{await publishQaGeneration(f.stage,f.snapshot,f.aliases,{ioCheckpoint,checkpoint(boundary){if(point.startsWith('journal.aborted.json:')&&boundary==='stage-synced')throw Error('enter native abort');pause(boundary);}});}
  catch(error){if(!point.startsWith('journal.aborted.json:'))throw error;await reconcileQaOfflineGeneration(f.scope,f.paths.chatHome.split('/').pop()!,'abort',{ioCheckpoint});}
  throw Error('crash boundary not reached');
}finally{f.close();}
