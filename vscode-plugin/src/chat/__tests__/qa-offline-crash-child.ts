/** Owned crash actor. Kernel closure, not a timeout label, retires its lifetime. */
import { writeFileSync } from 'node:fs';
import { qaOfflineFixture } from './qa-offline-fixture.js';
import { basename } from 'node:path';
import { reconcileQaOfflineGeneration } from '../qa-offline-maintenance.js';
import { publishQaGeneration } from '../qa-generation-publication.js';
const [point,marker]=process.argv.slice(2);if(!point||!marker)throw Error('missing crash actor arguments');
const f=await qaOfflineFixture();
const pause=(key:string)=>{if(key!==point)return;writeFileSync(marker,JSON.stringify({root:f.root,input:f.input,generationId:f.paths.chatHome.split('/').pop(),migrationId:f.stage.migrationId,source:f.queue,reached:key}));Atomics.wait(new Int32Array(new SharedArrayBuffer(4)),0,0);};
const ioCheckpoint=(event:{path:string;point:string})=>pause((event.path.endsWith('.active.json')?'pointer':basename(event.path))+':'+event.point);
try{
  try{await publishQaGeneration(f.stage,f.snapshot,f.aliases,{ioCheckpoint,checkpoint(boundary){if(point.startsWith('journal.aborted.json:')&&boundary==='stage-synced')throw Error('enter native abort');pause(boundary);}});}
  catch(error){if(!point.startsWith('journal.aborted.json:'))throw error;await reconcileQaOfflineGeneration(f.scope,f.paths.chatHome.split('/').pop()!,'abort',{ioCheckpoint});}
  throw Error('crash boundary not reached');
}finally{f.close();}
