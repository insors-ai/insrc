/*---------------------------------------------------------------------------------------------
 *  Copyright (c) Procix Software India. All rights reserved.
 *  Licensed under the MIT License. See License.txt in the project root for license information.
 *--------------------------------------------------------------------------------------------*/

import test from 'node:test';
import assert from 'node:assert/strict';
import { compare, valid } from 'semver';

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

test('numeric pre-release identifiers are ordered by value at any length', () => {
	const table: ReadonlyArray<readonly [string, string, VersionOrder]> = [
		['1.2.3-9007199254740992', '1.2.3-9007199254740993', 'less'],
		['1.2.3-a.100000000000000000001', '1.2.3-a.100000000000000000002', 'less'],
		['1.2.3-99999999999999999999', '1.2.3-100000000000000000000', 'less'],
		['1.2.3-100000000000000000001', '1.2.3-100000000000000000001', 'equal'],
		['1.2.3-100000000000000000001', '1.2.3-alpha', 'less'],
		['1.2.3-100000000000000000001', '1.2.3-100000000000000000001.0', 'less'],
		['1.2.3-100000000000000000001', '1.2.3', 'less'],
		['1.2.3-100000000000000000001', '1.2.4-1', 'less'],
	];
	assertOrders('semver', table);
	assertOrders('go-module', table.map(([a, b, order]) => [`v${a}`, `v${b}`, order] as const));
});

test('a version longer than the library reads is still ordered', () => {
	const [ones, twos] = ['1'.repeat(300), '2'.repeat(300)];
	const table: ReadonlyArray<readonly [string, string, VersionOrder]> = [
		[`1.2.3-${ones}`, `1.2.3-${twos}`, 'less'],
		[`1.2.3-${ones}`, `1.2.3-${ones}`, 'equal'],
		[`1.2.3-${'a'.repeat(300)}`, '1.2.3', 'less'],
		[`1.2.3+${'a'.repeat(300)}`, '1.2.3', 'equal'],
	];
	assertOrders('semver', table);
	assertOrders('go-module', table.map(([a, b, order]) => [`v${a}`, `v${b}`, order] as const));
	assertOrders('semver', [[`1.2.3-0${ones}`, '1.2.3', 'uncomparable'], [`${ones}.0.0`, '1.0.0', 'uncomparable']]);
});

test('a version is read exactly when the semver library reads it', () => {
	const versions = [
		'1.2.3', 'v1.2.3', ' 1.2.3 ', ' v1.2.3-a ', '1.2.3-a+b', '1.2.3+b-c', '1.2.3+001', '1.2.3-0', '1.2.3-0a', '1.2.3--', '1.2.3-a-.b',
		'', 'v', '1.2', '1.2.3.4', '01.2.3', '1.2.3-', '1.2.3+', '1.2.3-01', '1.2.3-a..b', '1.2.3-a.', '1.2.3-a b', '1.2.3 -a', '1.2.3- a',
		'1.2.3+a+b', '1.2.3+a..b', '1.2.3-a_b', 'V1.2.3', 'vv1.2.3', '=1.2.3', '-1.2.3', '+1.2.3',
	];
	const order = comparer('semver');
	for (const version of versions) assert.equal(order(version, version) !== 'uncomparable', valid(version) !== null, JSON.stringify(version));
});

test('ordinary versions are ordered as the semver library orders them', () => {
	const versions = [
		'0.0.0', '0.0.1', '0.1.0', '1.0.0-0', '1.0.0-1', '1.0.0-2', '1.0.0-10', '1.0.0-1a', '1.0.0-A', '1.0.0-a', '1.0.0-a-b', '1.0.0-a.0', '1.0.0-a.b',
		'1.0.0-alpha', '1.0.0-alpha.1', '1.0.0-alpha.beta', '1.0.0-beta.2', '1.0.0-beta.11', '1.0.0-rc.1', '1.0.0', '1.0.0+build', 'v1.0.1', '2.0.0', '10.0.0',
	];
	const order = comparer('semver');
	for (const a of versions) {
		for (const b of versions) {
			const expected = (['less', 'equal', 'greater'] as const)[compare(a, b) + 1];
			assert.equal(order(a, b), expected, `${a} against ${b}`);
		}
	}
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
