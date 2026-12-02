import { appendFileSync } from 'node:fs';
import { join } from 'node:path';
import { closeGraphStore, declareLiveStoreOwner, getGraphStore } from '../db/graph/store.js';
import { registerUpgradeResource } from './upgrade-hooks.js';

let graph;
export async function check({ dataHome }) {
  declareLiveStoreOwner();
  registerUpgradeResource(closeGraphStore);
  graph = await getGraphStore();
  appendFileSync(join(dataHome, 'hook-trace'), 'check ' + process.execPath + '\n');
  return { needed: graph.meta.get('migrated') === undefined, reason: 'Check migrated marker' };
}

export async function run({ dataHome }) {
  appendFileSync(join(dataHome, 'hook-trace'), 'run ' + process.execPath + '\n');
  if (graph.meta.get('original') !== 'retained contents') throw new Error('Predecessor data missing');
  await graph.meta.put('migrated', 'converted contents');
  throw new Error('Fixture interruption after committing the hook-owned change');
}

export async function test({ dataHome }) {
  appendFileSync(join(dataHome, 'hook-trace'), 'test ' + process.execPath + '\n');
  return { passed: graph.meta.get('original') === 'retained contents' && graph.meta.get('migrated') === 'converted contents',
    detail: 'Original and converted graph metadata verified' };
}
