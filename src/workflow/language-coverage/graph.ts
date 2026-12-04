/*---------------------------------------------------------------------------------------------
 *  Copyright (c) Procix Software India. All rights reserved.
 *  Licensed under the MIT License. See License.txt in the project root for license information.
 *--------------------------------------------------------------------------------------------*/

/**
 * The coordinate, provenance, graph and version model (sc3): how a resolved dependency is
 * identified and where it came from, what a graph hook returns, and how versions are compared.
 * Types only.
 */

import type { LanguageUnit } from './unit.js';

/** 'declared-mirror': the project's own files put the host in place of the public registry.
 *  'other-registry': any other registry. */
export type SourceKind = 'public-registry' | 'declared-mirror' | 'other-registry' | 'git-url' | 'tarball-url' | 'local-path' | 'workspace' | 'undetermined';

export type VersionSchemeId = 'semver' | 'pep440' | 'go-module' | 'maven' | 'nuget' | 'gem' | 'custom';

export interface Coordinate {
	/** The name the advisory service uses for the ecosystem. */
	readonly ecosystem: string;
	readonly name: string;
	readonly version: string;
}

export interface ResolvedDependency {
	readonly coordinate: Coordinate;
	readonly direct: boolean;
	readonly source: SourceKind;
	readonly registryHost?: string | undefined;
}

export interface GraphOutcome {
	readonly established: boolean;
	readonly dependencies: readonly ResolvedDependency[];
	readonly reason?: string | undefined;
}

export type VersionOrder = 'less' | 'equal' | 'greater' | 'uncomparable';

export interface VersionComparers {
	comparerFor(unit: LanguageUnit): (a: string, b: string) => VersionOrder;
}

export interface VersionComparersFactory {
	create(): VersionComparers;
}
