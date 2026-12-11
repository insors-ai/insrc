// Prints what the module-state inventory guard reports on a source tree, one finding per line.
// Run from a checkout with node_modules: node --import tsx <this file> <tree>
import { readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';

const tree = join(resolve(process.argv[2] ?? '.'), '/');
const load = path => import(pathToFileURL(join(tree, path)).href);
const { inventoryProblems, moduleStateInventory } = await load('src/daemon/threads/__tests__/module-state-inventory.ts');
const { IN_DAEMON_SHARED_METHODS, SHARED_STATE_METHODS } = await load('src/daemon/threads/method-class.ts');
const fixture = JSON.parse(readFileSync(join(tree, 'src/daemon/threads/__tests__/fixtures/module-state-inventory.json'), 'utf8'));
const findings = inventoryProblems(moduleStateInventory(tree), fixture, new Set([...SHARED_STATE_METHODS, ...IN_DAEMON_SHARED_METHODS]));
process.stdout.write(findings.map(f => `${f}\n`).join(''));
