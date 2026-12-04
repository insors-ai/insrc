/*---------------------------------------------------------------------------------------------
 *  Copyright (c) Procix Software India. All rights reserved.
 *  Licensed under the MIT License. See License.txt in the project root for license information.
 *--------------------------------------------------------------------------------------------*/

import test from 'node:test';
import assert from 'node:assert/strict';

import { markerCatalogueFactory } from '../marker-catalogue.js';
import type { EcosystemMarker } from '../markers.js';

const catalogue = markerCatalogueFactory.shipped();
const ecosystemsOf = (fileName: string): string[] => catalogue.match(fileName).map(entry => entry.ecosystem);

/** The design's list, written out again; '*' names stand here as examples of themselves. */
const LISTED: Readonly<Record<string, readonly string[]>> = {
	npm: ['package.json', 'package-lock.json', 'npm-shrinkwrap.json'],
	pnpm: ['pnpm-lock.yaml', 'pnpm-workspace.yaml'],
	yarn: ['yarn.lock'],
	bun: ['bun.lock', 'bun.lockb'],
	deno: ['deno.json', 'deno.jsonc', 'deno.lock'],
	pip: ['requirements.txt', 'requirements-dev.txt', 'setup.py', 'setup.cfg', 'pyproject.toml'],
	pipenv: ['Pipfile', 'Pipfile.lock'],
	poetry: ['poetry.lock'],
	uv: ['uv.lock'],
	conda: ['environment.yml', 'environment.yaml'],
	go: ['go.mod', 'go.sum', 'go.work'],
	cargo: ['Cargo.toml', 'Cargo.lock'],
	maven: ['pom.xml'],
	gradle: ['build.gradle', 'build.gradle.kts', 'settings.gradle', 'settings.gradle.kts'],
	sbt: ['build.sbt'],
	nuget: ['Foo.csproj', 'Foo.Tests.fsproj', 'a.vbproj', 'packages.config', 'packages.lock.json'],
	bundler: ['Gemfile', 'Gemfile.lock', 'thing.gemspec'],
	composer: ['composer.json', 'composer.lock'],
	swiftpm: ['Package.swift', 'Package.resolved'],
	cocoapods: ['Podfile', 'Podfile.lock'],
	pub: ['pubspec.yaml', 'pubspec.lock'],
	mix: ['mix.exs', 'mix.lock'],
	rebar: ['rebar.config', 'rebar.lock'],
	cabal: ['thing.cabal'],
	stack: ['stack.yaml'],
	conan: ['conanfile.txt', 'conanfile.py'],
	vcpkg: ['vcpkg.json'],
	cpan: ['cpanfile'],
};

test('every listed ecosystem file matches its ecosystem', () => {
	for (const [ecosystem, files] of Object.entries(LISTED)) {
		for (const file of files) assert.deepEqual(ecosystemsOf(file), [ecosystem], file);
	}
});

test('a different case, a non-marker file and a path match nothing', () => {
	for (const file of [
		'Package.json', 'GO.MOD', 'gemfile', 'cargo.toml', 'Requirements.txt', 'Foo.CSPROJ',
		'DESCRIPTION', 'index.ts', 'main.go', 'README.md', '', 'packageXjson', 'package.json.bak', 'my-package.json',
		'go.mod\n', ' go.mod', '.csproj', 'requirements.txt.orig', 'csproj',
		'sub/go.mod', 'sub\\go.mod', 'sub/Foo.csproj', 'sub\\Foo.csproj', 'requirements/dev.txt', 'requirements\\dev.txt', '/package.json',
	]) assert.deepEqual(ecosystemsOf(file), [], JSON.stringify(file));
});

test('version and known limit are present and every pattern is anchored', () => {
	assert.equal(catalogue.version, 1);
	assert.match(catalogue.knownLimit, /ecosystem .* not listed .* goes undetected/);
	for (const { ecosystem, fileNamePattern, toSupport } of catalogue.list()) {
		assert.doesNotThrow(() => new RegExp(fileNamePattern), ecosystem);
		// one group between the anchors, so no alternative escapes either of them
		assert.match(fileNamePattern, /^\^\(\?:[^()]*\)\$$/, ecosystem);
		assert.ok(ecosystem.length > 0 && toSupport.length > 0, ecosystem);
	}
});

test('list holds exactly what match returns and cannot be changed', () => {
	const list = catalogue.list();
	assert.deepEqual(list.map(entry => entry.ecosystem), Object.keys(LISTED));
	const matched = new Set(Object.values(LISTED).flat().flatMap(file => catalogue.match(file)));
	assert.deepEqual([...matched], [...list]);
	assert.deepEqual(markerCatalogueFactory.shipped().list(), list);

	const writes: Array<() => void> = [
		() => { (list as EcosystemMarker[]).push(list[0]!); },
		() => { (list as EcosystemMarker[])[0] = list[1]!; },
		() => { (list[0] as { ecosystem: string }).ecosystem = 'x'; },
		() => { (catalogue.match('go.mod')[0] as { fileNamePattern: string }).fileNamePattern = '.*'; },
		() => { (catalogue as { version: number }).version = 2; },
		() => { (catalogue as { list: unknown }).list = () => []; },
	];
	for (const write of writes) assert.throws(write, TypeError, String(write));
	(catalogue.match('go.mod') as EcosystemMarker[]).length = 0;
	assert.deepEqual(ecosystemsOf('go.mod'), ['go']);
});
