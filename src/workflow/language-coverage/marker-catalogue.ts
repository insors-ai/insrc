/*---------------------------------------------------------------------------------------------
 *  Copyright (c) Procix Software India. All rights reserved.
 *  Licensed under the MIT License. See License.txt in the project root for license information.
 *--------------------------------------------------------------------------------------------*/

/**
 * The version-1 catalogue of ecosystem marker files (sc4). It is a constant: a change to what it
 * lists is a change of version.
 */

import type { EcosystemMarker, MarkerCatalogue, MarkerCatalogueFactory } from './markers.js';

/** A character of a file name: a name holds no path separator, so a path matches nothing. */
const NAME_CHARACTER = '[^/\\\\]';

/** One file name as a pattern. A leading '*' stands for at least one character, any other for none or more. */
const patternFor = (name: string): string => name
	.replaceAll('.', '\\.')
	.replace(/^\*/, `${NAME_CHARACTER}+`)
	.replace('*', `${NAME_CHARACTER}*`);

function marker(ecosystem: string, language: string, ...names: readonly string[]): EcosystemMarker {
	return Object.freeze({
		ecosystem,
		fileNamePattern: `^(?:${names.map(patternFor).join('|')})$`,
		toSupport: `a language unit for ${language} that reads ${ecosystem} projects`,
	});
}

// R's DESCRIPTION file is left out: the name is too common to show anything.
const MARKERS: readonly EcosystemMarker[] = Object.freeze([
	marker('npm', 'JavaScript and TypeScript', 'package.json', 'package-lock.json', 'npm-shrinkwrap.json'),
	marker('pnpm', 'JavaScript and TypeScript', 'pnpm-lock.yaml', 'pnpm-workspace.yaml'),
	marker('yarn', 'JavaScript and TypeScript', 'yarn.lock'),
	marker('bun', 'JavaScript and TypeScript', 'bun.lock', 'bun.lockb'),
	marker('deno', 'JavaScript and TypeScript', 'deno.json', 'deno.jsonc', 'deno.lock'),
	// pyproject.toml marks pip; a unit that claims it decides what it is
	marker('pip', 'Python', 'requirements*.txt', 'setup.py', 'setup.cfg', 'pyproject.toml'),
	marker('pipenv', 'Python', 'Pipfile', 'Pipfile.lock'),
	marker('poetry', 'Python', 'poetry.lock'),
	marker('uv', 'Python', 'uv.lock'),
	marker('conda', 'Python', 'environment.yml', 'environment.yaml'),
	marker('go', 'Go', 'go.mod', 'go.sum', 'go.work'),
	marker('cargo', 'Rust', 'Cargo.toml', 'Cargo.lock'),
	marker('maven', 'Java and the JVM', 'pom.xml'),
	marker('gradle', 'Java and the JVM', 'build.gradle', 'build.gradle.kts', 'settings.gradle', 'settings.gradle.kts'),
	marker('sbt', 'Scala', 'build.sbt'),
	marker('nuget', '.NET', '*.csproj', '*.fsproj', '*.vbproj', 'packages.config', 'packages.lock.json'),
	marker('bundler', 'Ruby', 'Gemfile', 'Gemfile.lock', '*.gemspec'),
	marker('composer', 'PHP', 'composer.json', 'composer.lock'),
	marker('swiftpm', 'Swift', 'Package.swift', 'Package.resolved'),
	marker('cocoapods', 'Swift and Objective-C', 'Podfile', 'Podfile.lock'),
	marker('pub', 'Dart', 'pubspec.yaml', 'pubspec.lock'),
	marker('mix', 'Elixir', 'mix.exs', 'mix.lock'),
	marker('rebar', 'Erlang', 'rebar.config', 'rebar.lock'),
	marker('cabal', 'Haskell', '*.cabal'),
	marker('stack', 'Haskell', 'stack.yaml'),
	marker('conan', 'C and C++', 'conanfile.txt', 'conanfile.py'),
	marker('vcpkg', 'C and C++', 'vcpkg.json'),
	marker('cpan', 'Perl', 'cpanfile'),
]);

const COMPILED = MARKERS.map(entry => ({ entry, pattern: new RegExp(entry.fileNamePattern) }));

const CATALOGUE: MarkerCatalogue = Object.freeze({
	version: 1,
	knownLimit: 'An ecosystem whose files are not listed in this catalogue goes undetected.',
	match: (fileName: string) => COMPILED.filter(({ pattern }) => pattern.test(fileName)).map(({ entry }) => entry),
	list: () => MARKERS,
});

export const markerCatalogueFactory: MarkerCatalogueFactory = { shipped: () => CATALOGUE };
