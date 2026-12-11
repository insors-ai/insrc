/*---------------------------------------------------------------------------------------------
 *  Copyright (c) Procix Software India. All rights reserved.
 *  Licensed under the MIT License. See License.txt in the project root for license information.
 *--------------------------------------------------------------------------------------------*/

/**
 * Bugfix 276a059d, task t4: the records of the approval and tool state are reviewed, and the module-state
 * inventory reports nothing it did not report before that fix.
 *
 * fixtures/module-state-inventory-known-findings.txt holds what the guard reported then, all from other work.
 * Delete a line when its finding is fixed; module-state-inventory.test.ts stays failing until the list is empty.
 */

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

import { IN_DAEMON_SHARED_METHODS, SHARED_STATE_METHODS } from '../method-class.js';
import { inventoryProblems, moduleStateInventory } from './module-state-inventory.js';
import type { StateEntry } from './module-state-inventory.js';

const read = (name: string): string => readFileSync(new URL(`./fixtures/${name}`, import.meta.url), 'utf8');

test('The module-state inventory reports nothing new, with no PROVISIONAL entry under src/daemon/approval.ts or src/daemon/tools', { timeout: 120_000 }, () => {
	const entries = JSON.parse(read('module-state-inventory.json')) as Record<string, StateEntry>;
	const known = new Set(read('module-state-inventory-known-findings.txt').split('\n'));
	const sites = moduleStateInventory(fileURLToPath(new URL('../../../../', import.meta.url)));
	const found = inventoryProblems(sites, entries, new Set([...SHARED_STATE_METHODS, ...IN_DAEMON_SHARED_METHODS]));
	assert.deepEqual(found.filter(problem => !known.has(problem)), []);

	const mine = Object.entries(entries).filter(([key]) => key.startsWith('src/daemon/approval.ts#') || key.startsWith('src/daemon/tools/'));
	assert.ok(mine.some(([key]) => key === 'src/daemon/approval.ts#approvalBroker'), 'the records of this state are read');
	assert.deepEqual(mine.filter(([, e]) => e.reason.startsWith('PROVISIONAL')).map(([key]) => key), []);
});
