/** Owned crash actor. Kernel closure, not a timeout label, retires its lifetime. */
import { writeFileSync } from 'node:fs';
import { qaOfflineFixture } from './qa-offline-fixture.js';
import { publishQaGeneration } from '../qa-generation-publication.js';
const [point,marker]=process.argv.slice(2);if(!point||!marker)throw Error('missing crash actor arguments');
const f=await qaOfflineFixture();
try{
  await publishQaGeneration(f.stage,f.snapshot,f.aliases,{checkpoint(boundary){if(boundary!==point)return;writeFileSync(marker,JSON.stringify({root:f.root,input:f.input,generationId:f.stage.generation&&f.paths.chatHome.split('/').pop(),migrationId:f.stage.migrationId,source:f.queue}));Atomics.wait(new Int32Array(new SharedArrayBuffer(4)),0,0);}});
  throw Error('crash boundary not reached');
}finally{f.close();}
