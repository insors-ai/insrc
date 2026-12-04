/*---------------------------------------------------------------------------------------------
 *  Copyright (c) Procix Software India. All rights reserved.
 *  Licensed under the MIT License. See License.txt in the project root for license information.
 *--------------------------------------------------------------------------------------------*/

import test from 'node:test';
import assert from 'node:assert/strict';

import type { VersionOrder, VersionSchemeId } from '../graph.js';
import type { LanguageHooks } from '../unit.js';
import { versionComparersFactory } from '../version-comparers.js';
import { validUnit } from './fixtures.js';

const comparer = (versionScheme: VersionSchemeId, hooks?: LanguageHooks) => versionComparersFactory.create().comparerFor(validUnit({ versionScheme }, hooks));

const REVERSED: Readonly<Record<VersionOrder, VersionOrder>> = { less: 'greater', greater: 'less', equal: 'equal', uncomparable: 'uncomparable' };

/** Asserts each pair's order, and the opposite order with the pair swapped. */
function assertOrders(scheme: VersionSchemeId, table: ReadonlyArray<readonly [string, string, VersionOrder]>): void {
	const order = comparer(scheme);
	for (const [a, b, expected] of table) {
		assert.equal(order(a, b), expected, `${scheme}: ${a} against ${b}`);
		assert.equal(order(b, a), REVERSED[expected], `${scheme}: ${b} against ${a}`);
	}
}

test('semver and go-module versions are ordered, including build metadata and pseudo-versions', () => {
	assertOrders('semver', [
		['1.2.3', '1.2.3', 'equal'], ['1.2.3', '1.2.4', 'less'], ['1.10.0', '1.9.0', 'greater'], ['2.0.0', '10.0.0', 'less'],
		['1.0.0-alpha', '1.0.0', 'less'], ['1.0.0-alpha.2', '1.0.0-alpha.10', 'less'], ['1.0.0+one', '1.0.0+two', 'equal'],
	]);
	assertOrders('go-module', [
		['v1.2.3', 'v1.2.3', 'equal'], ['v1.2.3', 'v1.2.3+incompatible', 'equal'], ['v2.0.0+incompatible', 'v1.9.9', 'greater'],
		['v0.0.0-20240101000000-abcdef123456', 'v0.1.0', 'less'],
		['v0.0.0-20240101000000-abcdef123456', 'v0.0.0-20240201000000-000000000000', 'less'],
		['v1.2.4-0.20240101000000-abcdef123456', 'v1.2.3', 'greater'], ['v1.2.4-0.20240101000000-abcdef123456', 'v1.2.4', 'less'],
	]);
});

test('a version the scheme cannot parse is uncomparable', () => {
	for (const scheme of ['semver', 'go-module'] as const) {
		assertOrders(scheme, [
			['1.2', '1.2.0', 'uncomparable'], ['v1.2', 'v1.2.0', 'uncomparable'], ['', '1.0.0', 'uncomparable'], ['latest', 'latest', 'uncomparable'],
			['^1.0.0', '1.0.0', 'uncomparable'], ['1.0.0.0', '1.0.0', 'uncomparable'], ['99999999999999999999.0.0', '1.0.0', 'uncomparable'],
		]);
		for (const odd of [undefined, null, 1, {}]) assert.equal(comparer(scheme)(odd as never, '1.0.0'), 'uncomparable', String(odd));
	}
});

test('a custom scheme follows the unit\'s hook, and a throwing or invalid hook is uncomparable', async () => {
	const seen: string[][] = [];
	const answering = (answer: unknown) => comparer('custom', { compareVersions: (a, b) => { seen.push([a, b]); return answer as VersionOrder; } });
	for (const answer of ['less', 'equal', 'greater', 'uncomparable'] as const) assert.equal(answering(answer)('one', 'two'), answer);
	assert.deepEqual(seen, Array.from({ length: 4 }, () => ['one', 'two']));
	for (const answer of [undefined, null, -1, 0, 'LESS', 'newer', {}]) assert.equal(answering(answer)('1.0.0', '2.0.0'), 'uncomparable', String(answer));

	assert.equal(comparer('custom', { compareVersions: () => { throw new Error('boom'); } })('1.0.0', '2.0.0'), 'uncomparable');
	assert.equal(comparer('custom', { compareVersions: () => Promise.reject(new Error('late')) as never })('1.0.0', '2.0.0'), 'uncomparable');
	assert.equal(comparer('custom', {})('1.0.0', '2.0.0'), 'uncomparable');
	// an unhandled rejection would fail this test before it ends
	await new Promise(done => setImmediate(done));
});

test('a scheme that is not provided is uncomparable, and a semver unit never calls its extra hook', () => {
	for (const scheme of ['pep440', 'maven', 'nuget', 'gem', 'calendar'] as const) assert.equal(comparer(scheme as VersionSchemeId)('1.0.0', '2.0.0'), 'uncomparable', scheme);
	let calls = 0;
	const hooks: LanguageHooks = { compareVersions: () => { calls += 1; return 'greater'; } };
	for (const scheme of ['semver', 'go-module'] as const) assert.equal(comparer(scheme, hooks)('1.0.0', '2.0.0'), 'less');
	assert.equal(comparer('pep440', hooks)('1.0.0', '2.0.0'), 'uncomparable');
	assert.equal(calls, 0);
});
