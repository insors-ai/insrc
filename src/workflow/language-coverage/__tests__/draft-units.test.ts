/*---------------------------------------------------------------------------------------------
 *  Copyright (c) Procix Software India. All rights reserved.
 *  Licensed under the MIT License. See License.txt in the project root for license information.
 *--------------------------------------------------------------------------------------------*/

/**
 * Two drafts of real, different ecosystems, written to show the descriptor can describe both
 * before later Stories rely on its shape. Neither is shipped, and no hook of theirs is called.
 */

import test from 'node:test';
import assert from 'node:assert/strict';

import { markerCatalogueFactory } from '../marker-catalogue.js';
import { languageRegistryFactory } from '../registry.js';
import type { ClaimRule, LanguageDescriptor, LanguageUnit } from '../unit.js';
import { versionComparersFactory } from '../version-comparers.js';

const neverCalled = (): never => { throw new Error('a draft hook was called'); };

const manifest = (fileName: string, projectKind: string): ClaimRule => ({ fileName, kind: 'manifest', projectKind });

/** A Gradle build with no lockfile: only Gradle itself can say what it depends on. Maven version
 *  ordering is not provided yet, so the draft orders versions by its own hook. */
const gradle = (): LanguageUnit => ({
	descriptor: {
		languageId: 'java',
		schemaVersion: 1,
		claims: ['settings.gradle', 'settings.gradle.kts', 'build.gradle', 'build.gradle.kts'].map(name => manifest(name, 'gradle')),
		sourceSuffixes: ['.java', '.kt'],
		skipDirectoryNames: ['build', '.gradle'],
		projects: [{ projectKind: 'gradle', graphSource: 'tooling', auditable: true, graphTimeoutMs: 600_000 }],
		testFileNaming: ['(^|/)src/test/.+\\.(java|kt)$', 'Test\\.(java|kt)$'],
		typecheckCommand: ['./gradlew', 'compileJava'],
		testCommand: ['./gradlew', 'test'],
		resultFormat: 'exit-code',
		versionScheme: 'custom',
	},
	hooks: { resolveWithTooling: neverCalled, compareVersions: neverCalled },
});

/** A Go module: go.mod and go.sum say what it depends on. */
const go = (): LanguageUnit => ({
	descriptor: {
		languageId: 'go',
		schemaVersion: 1,
		claims: [manifest('go.mod', 'go-module'), { fileName: 'go.sum', kind: 'lockfile', projectKind: 'go-module' }],
		sourceSuffixes: ['.go'],
		skipDirectoryNames: ['vendor'],
		projects: [{ projectKind: 'go-module', graphSource: 'files', auditable: true, graphTimeoutMs: 30_000 }],
		testFileNaming: ['_test\\.go$'],
		typecheckCommand: ['go', 'vet', './...'],
		testCommand: ['go', 'test', './...'],
		resultFormat: 'exit-code',
		versionScheme: 'go-module',
	},
	hooks: { readGraph: neverCalled },
});

/** Both drafts registered together through an empty registry, and read back. */
function readBack(): { readonly java: LanguageDescriptor; readonly golang: LanguageDescriptor; readonly units: readonly LanguageUnit[] } {
	const registry = languageRegistryFactory.empty();
	for (const unit of [gradle(), go()]) assert.deepEqual(registry.register(unit), { registered: true, languageId: unit.descriptor.languageId });
	const units = registry.units();
	assert.deepEqual(units.map(unit => unit.descriptor.languageId), ['go', 'java']);
	return { golang: units[0]!.descriptor, java: units[1]!.descriptor, units };
}

test('the draft Gradle and Go units state the files they claim and the project kind each shows', () => {
	const { java, golang } = readBack();
	assert.deepEqual(java.claims.map(rule => [rule.fileName, rule.kind, rule.projectKind]), [
		['settings.gradle', 'manifest', 'gradle'], ['settings.gradle.kts', 'manifest', 'gradle'],
		['build.gradle', 'manifest', 'gradle'], ['build.gradle.kts', 'manifest', 'gradle'],
	]);
	assert.deepEqual(golang.claims.map(rule => [rule.fileName, rule.kind, rule.projectKind]), [['go.mod', 'manifest', 'go-module'], ['go.sum', 'lockfile', 'go-module']]);

	const catalogue = markerCatalogueFactory.shipped();
	for (const [descriptor, ecosystem] of [[java, 'gradle'], [golang, 'go']] as const) {
		for (const { fileName } of descriptor.claims) assert.deepEqual(catalogue.match(fileName).map(marker => marker.ecosystem), [ecosystem], fileName);
	}
});

test('the draft Gradle project kind states graph source tooling and the draft Go project kind states files, each with its time limit', () => {
	const { java, golang } = readBack();
	assert.deepEqual(java.projects, [{ projectKind: 'gradle', graphSource: 'tooling', auditable: true, graphTimeoutMs: 600_000 }]);
	assert.deepEqual(golang.projects, [{ projectKind: 'go-module', graphSource: 'files', auditable: true, graphTimeoutMs: 30_000 }]);
});

test('the draft units keep their test-file naming, typecheck command, test command and result format through registration', () => {
	const { java, golang, units } = readBack();
	for (const [stored, draft] of [[java, gradle().descriptor], [golang, go().descriptor]] as const) {
		for (const key of ['testFileNaming', 'typecheckCommand', 'testCommand', 'resultFormat'] as const) assert.deepEqual(stored[key], draft[key], `${stored.languageId} ${key}`);
		assert.deepEqual(stored, draft, 'and nothing else changed either');
	}
	// the Go draft's versions are ordered by the comparer made for it
	const order = versionComparersFactory.create().comparerFor(units[0]!);
	assert.equal(order('v1.2.3', 'v1.10.0'), 'less');
	assert.equal(order('v2.0.0+incompatible', 'v2.0.0'), 'equal');
	assert.equal(order('v0.1.0', 'v0.0.0-20240101000000-abcdef123456'), 'greater');
});

test('the draft units keep their source suffixes through registration', () => {
	const { java, golang } = readBack();
	assert.deepEqual(java.sourceSuffixes, ['.java', '.kt']);
	assert.deepEqual(golang.sourceSuffixes, ['.go']);
});
