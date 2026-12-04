/*---------------------------------------------------------------------------------------------
 *  Copyright (c) Procix Software India. All rights reserved.
 *  Licensed under the MIT License. See License.txt in the project root for license information.
 *--------------------------------------------------------------------------------------------*/

import test from 'node:test';
import assert from 'node:assert/strict';

import { checkUnit } from '../descriptor-check.js';
import { stubHooks, validDescriptor, validUnit } from './fixtures.js';

const REQUIRED = [
	'languageId', 'claims', 'sourceSuffixes', 'projects', 'testFileNaming', 'versionScheme', 'resultFormat',
	'skipDirectoryNames', 'typecheckCommand', 'testCommand',
] as const;

/** A unit whose descriptor is the valid one with some fields replaced by anything at all. */
const broken = (changes: Record<string, unknown>, hooks: unknown = stubHooks()): unknown => ({ descriptor: { ...validDescriptor(), ...changes }, hooks });

const without = (key: string): unknown => {
	const descriptor: Record<string, unknown> = { ...validDescriptor() };
	delete descriptor[key];
	return { descriptor, hooks: stubHooks() };
};

/** Asserts that the candidate breaks exactly one rule, the one described. */
function assertBreaks(candidate: unknown, expected: RegExp): void {
	const { missing, inconsistent } = checkUnit(candidate);
	assert.deepEqual(missing, [], `nothing is missing (${expected})`);
	assert.equal(inconsistent.length, 1, `one rule is broken, got ${JSON.stringify(inconsistent)}`);
	assert.match(inconsistent[0]!, expected);
}

const project = (changes: Record<string, unknown>): Record<string, unknown> => ({ projectKind: 'plain', graphSource: 'files', auditable: true, graphTimeoutMs: 1000, ...changes });
const claim = (changes: Record<string, unknown>): Record<string, unknown> => ({ fileName: 'sample.toml', kind: 'manifest', projectKind: 'plain', ...changes });

test('every missing required part is named in one refusal', () => {
	assert.deepEqual(checkUnit(validUnit()), { languageId: 'sample', missing: [], inconsistent: [] });

	const nothing = checkUnit({ descriptor: {}, hooks: {} });
	assert.deepEqual([...nothing.missing].sort(), [...REQUIRED].sort());
	assert.equal(nothing.languageId, '');

	for (const key of REQUIRED) assert.ok(checkUnit(without(key)).missing.includes(key), `${key} absent`);
	for (const key of ['claims', 'sourceSuffixes', 'projects', 'testFileNaming']) assert.ok(checkUnit(broken({ [key]: [] })).missing.includes(key), `${key} empty`);
	for (const key of ['languageId', 'versionScheme', 'resultFormat']) assert.deepEqual(checkUnit(broken({ [key]: '' })).missing, [key], `${key} empty`);

	assert.deepEqual(checkUnit(null).missing, ['descriptor', 'hooks']);
	assert.deepEqual(checkUnit(7).missing, ['descriptor', 'hooks']);
	assert.deepEqual(checkUnit({ hooks: {} }).missing, ['descriptor']);
	assert.deepEqual(checkUnit({ descriptor: validDescriptor({ projects: [{ projectKind: 'plain', graphSource: 'files', auditable: false, graphTimeoutMs: 1 }] }) }).missing, ['hooks']);
});

test('every inconsistent part is named in one refusal', () => {
	assertBreaks(broken({ schemaVersion: 2 }), /schema version 2 is not known; this release knows version 1/);
	assertBreaks(broken({ languageId: 'Sample' }), /languageId 'Sample' is not lower-case/);
	for (const languageId of ['sample\n', 'sample\r', '\nsample', 'sam ple', 'sam_ple']) assertBreaks(broken({ languageId }), /is not lower-case letters, digits and hyphens/);
	assertBreaks(broken({ claims: [claim({ projectKind: 'other' })] }), /names project kind 'other', which is not declared/);
	assertBreaks(broken({ claims: [claim({ kind: 'config' })] }), /has kind 'config'/);
	assertBreaks(broken({ claims: [claim({}), claim({ kind: 'lockfile' })] }), /is repeated for project kind 'plain'/);
	assertBreaks(broken({ sourceSuffixes: ['sample'] }), /source suffix 'sample'/);
	assertBreaks(broken({ projects: [project({}), project({})] }), /project kind 'plain' is declared more than once/);
	assertBreaks(broken({ projects: [project({}), project({ projectKind: '', auditable: false })] }), /has no name/);
	assertBreaks(broken({ projects: [project({ graphSource: 'network' })] }), /graphSource 'network'/);
	assertBreaks(broken({ projects: [project({ graphSource: 'toString' })] }), /graphSource 'toString'/);
	assertBreaks(broken({ projects: [project({ auditable: 'yes' })] }), /auditable 'yes'/);
	for (const name of ['', '.', '..', 'a/b', 'a\\b']) assertBreaks(broken({ skipDirectoryNames: [name] }), /is not a directory name/);
	assertBreaks(broken({ resultFormat: 'junit' }), /resultFormat 'junit'/);
	assertBreaks(broken({ testCommand: 'sample test' }), /testCommand is neither null nor a command/);
	for (const compareVersions of ['semver', null, undefined]) assertBreaks(broken({}, { ...stubHooks(), compareVersions }), /hook compareVersions is not a function/);
	assertBreaks(broken({ claims: ['sample.toml'] }), /claim rule 'sample\.toml' is not an object/);
	assertBreaks(broken({ projects: [project({}), 'extra'] }), /project kind 'extra' is not an object/);
	assertBreaks(broken({ sourceSuffixes: '.sample' }), /sourceSuffixes is not a list/);
	assertBreaks(broken({ skipDirectoryNames: 'vendor' }), /skipDirectoryNames is not a list/);

	// every rule at once, in one answer; the unknown version does not stop the other checks
	const all = checkUnit(broken({
		languageId: 'Sample', schemaVersion: 9,
		projects: [project({ graphTimeoutMs: 0 }), project({})],
		claims: [claim({ kind: 'config' }), claim({ fileName: 'a/b', projectKind: 'other' })],
		sourceSuffixes: ['x'], skipDirectoryNames: ['..'], testFileNaming: ['('],
		typecheckCommand: [], testCommand: [''], resultFormat: 'junit', versionScheme: 'maven',
	}, { resolveWithTooling: 1 }));
	assert.deepEqual(all.missing, []);
	for (const expected of [
		/hook resolveWithTooling is not a function/, /languageId 'Sample'/, /schema version 9 is not known; this release knows version 1/,
		/graphTimeoutMs 0/, /declared more than once/, /no readGraph hook/, /has kind 'config'/, /neither a plain file name/,
		/'other', which is not declared/, /source suffix 'x'/, /skip directory '\.\.'/, /test file pattern '\('/,
		/typecheckCommand is neither null nor a command/, /testCommand holds an empty word/, /resultFormat 'junit'/, /'maven' is not yet provided/,
	]) {
		assert.ok(all.inconsistent.some(entry => expected.test(entry)), `${expected} among ${JSON.stringify(all.inconsistent)}`);
	}
});

test('a claim fileName that is not a plain name or a leading-star suffix is refused', () => {
	for (const fileName of ['', '.', '..', '*', 'go.*', '**.csproj', 'a*b', 'src/go.mod', 'src\\go.mod', '*/go.mod', 'go\0.mod', '*.s\0']) {
		assertBreaks(broken({ claims: [claim({ fileName })] }), /neither a plain file name nor one leading '\*'/);
	}
	for (const fileName of ['go.mod', 'Gemfile', '.npmrc', '*.csproj']) assert.deepEqual(checkUnit(broken({ claims: [claim({ fileName })] })).inconsistent, [], fileName);
});

test('a graphTimeoutMs that is not a positive whole number is refused', () => {
	for (const graphTimeoutMs of [0, -1, 1.5, Number.NaN, Number.POSITIVE_INFINITY, '10', undefined]) {
		assertBreaks(broken({ projects: [project({ graphTimeoutMs })] }), /graphTimeoutMs .*not a positive whole number/);
	}
});

test('an auditable project kind without the hook its graph source needs is refused', () => {
	assertBreaks(broken({}, {}), /auditable from 'files' but there is no readGraph hook/);
	assertBreaks(broken({ projects: [project({ graphSource: 'tooling' })] }), /auditable from 'tooling' but there is no resolveWithTooling hook/);
	assert.deepEqual(checkUnit(broken({ projects: [project({ graphSource: 'tooling' })] }, { resolveWithTooling: async () => ({ established: false, dependencies: [] }) })).inconsistent, []);
});

test('a named scheme with no ordering yet is refused as not yet provided', () => {
	for (const versionScheme of ['pep440', 'maven', 'nuget', 'gem']) assertBreaks(broken({ versionScheme }), new RegExp(`'${versionScheme}' is not yet provided`));
	assertBreaks(broken({ versionScheme: 'calendar' }), /'calendar' is not a known scheme/);
	assertBreaks(broken({ versionScheme: 'custom' }), /'custom' has no compareVersions hook/);
	assert.deepEqual(checkUnit(broken({ versionScheme: 'custom' }, { ...stubHooks(), compareVersions: () => 'equal' })).inconsistent, []);
	assert.deepEqual(checkUnit(broken({ versionScheme: 'go-module' })).inconsistent, []);
});

test('an invalid or empty test-file pattern, an empty command and an absent command key are refused', () => {
	assertBreaks(broken({ testFileNaming: ['('] }), /test file pattern '\(' is not a regular expression/);
	assertBreaks(broken({ testFileNaming: [''] }), /test file pattern '' is not a regular expression/);
	for (const key of ['typecheckCommand', 'testCommand']) {
		assertBreaks(broken({ [key]: [] }), new RegExp(`${key} is neither null nor a command`));
		assertBreaks(broken({ [key]: ['sample', ''] }), new RegExp(`${key} holds an empty word`));
		assertBreaks(broken({ [key]: new Array(1) }), new RegExp(`${key} holds an empty word`));
		assert.deepEqual(checkUnit(without(key)), { languageId: 'sample', missing: [key], inconsistent: [] });
		assert.deepEqual(checkUnit(broken({ [key]: undefined })).missing, [key]);
		assert.deepEqual(checkUnit(broken({ [key]: null })), { languageId: 'sample', missing: [], inconsistent: [] });
	}
});

test('an absent or empty suffix list and a malformed suffix are refused', () => {
	assert.deepEqual(checkUnit(without('sourceSuffixes')), { languageId: 'sample', missing: ['sourceSuffixes'], inconsistent: [] });
	assert.deepEqual(checkUnit(broken({ sourceSuffixes: [] })), { languageId: 'sample', missing: ['sourceSuffixes'], inconsistent: [] });
	for (const suffix of ['', 'ts', '.', './ts', '.a\\b', '.*', '*.ts', '.s\0']) assertBreaks(broken({ sourceSuffixes: [suffix] }), /source suffix .* is not a '\.' followed/);
});

test('a skipped folder name that no folder can have is refused', () => {
	for (const name of ['', '.', '..', 'a/b', 'a\\b', 'vendor\0']) assertBreaks(broken({ skipDirectoryNames: [name] }), /skip directory .* is not a directory name/);
});

test('the allowed repeats, suffixes, extra hooks and hook-free non-auditable kinds are accepted', () => {
	const accepted = (candidate: unknown): void => assert.deepEqual(checkUnit(candidate), { languageId: 'sample', missing: [], inconsistent: [] });
	accepted(validUnit({
		claims: [claim({ fileName: 'pyproject.toml' }), claim({ fileName: 'pyproject.toml', projectKind: 'second' })] as never,
		projects: [project({}), project({ projectKind: 'second' })] as never,
	}));
	accepted(validUnit({ sourceSuffixes: ['.r', '.R', '.d.ts'] }));
	accepted(validUnit({}, { ...stubHooks(), compareVersions: () => 'equal', resolveWithTooling: async () => ({ established: false, dependencies: [] }) }));
	accepted(validUnit({ projects: [{ projectKind: 'plain', graphSource: 'tooling', auditable: false, graphTimeoutMs: 1 }] }, {}));
	accepted(validUnit({ typecheckCommand: null, testCommand: null, skipDirectoryNames: [] }));
	class Hooks { async resolveWithTooling() { return { established: false, dependencies: [] }; } }
	accepted(broken({ projects: [project({ graphSource: 'tooling' })] }, new Hooks()));
});
