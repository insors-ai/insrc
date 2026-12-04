/*---------------------------------------------------------------------------------------------
 *  Copyright (c) Procix Software India. All rights reserved.
 *  Licensed under the MIT License. See License.txt in the project root for license information.
 *--------------------------------------------------------------------------------------------*/

import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

import { refusingToolingSessionProvider } from '../tooling-provider.js';
import type { ClaimedProject, ToolingSessionProvider } from '../unit.js';

const PROJECT: ClaimedProject = { languageId: 'sample', projectKind: 'plain', directory: '.', manifests: ['sample.toml'], lockfiles: [] };

test('every request is refused as permission-off, with no, a live or an aborted signal', async () => {
	const live = new AbortController();
	const aborted = new AbortController();
	aborted.abort();
	for (const signal of [undefined, live.signal, aborted.signal]) {
		assert.deepEqual(await refusingToolingSessionProvider.sessionFor(PROJECT, signal), { reason: 'permission-off', detail: 'Running project tooling is not permitted.' });
	}
	assert.throws(() => { (refusingToolingSessionProvider as { sessionFor: ToolingSessionProvider['sessionFor'] }).sessionFor = undefined as never; }, TypeError);

	// it cannot start a process: its only imports are of types, which leave no code behind
	const source = readFileSync(new URL('../tooling-provider.ts', import.meta.url), 'utf8');
	const imports = source.match(/^\s*(import|export)\b[^;]*\bfrom\b[^;]*;|\bimport\s*\(|\brequire\s*\(/gm) ?? [];
	assert.deepEqual(imports.map(line => line.trim()), ['import type { ToolingRefusal, ToolingSessionProvider } from \'./unit.js\';']);
});
