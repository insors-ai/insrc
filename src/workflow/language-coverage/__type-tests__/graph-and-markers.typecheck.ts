/*---------------------------------------------------------------------------------------------
 *  Copyright (c) Procix Software India. All rights reserved.
 *  Licensed under the MIT License. See License.txt in the project root for license information.
 *--------------------------------------------------------------------------------------------*/

/**
 * Compile-time checks of the sc3 and sc4 shapes. Nothing here runs.
 *
 * Each @ts-expect-error line must really be an error: tsc reports an unused directive.
 */

import type {
	Coordinate, GraphOutcome, ResolvedDependency, SourceKind, VersionComparers, VersionComparersFactory, VersionOrder, VersionSchemeId,
} from '../graph.js';
import type { EcosystemMarker, MarkerCatalogue, MarkerCatalogueFactory } from '../markers.js';
import type { LanguageUnit } from '../unit.js';

/** True iff A and B are the exact same type. */
type Equal<A, B> = (<T>() => T extends A ? 1 : 2) extends (<T>() => T extends B ? 1 : 2) ? true : false;

const _sources: Equal<SourceKind,
	'public-registry' | 'declared-mirror' | 'other-registry' | 'git-url' | 'tarball-url' | 'local-path' | 'workspace' | 'undetermined'> = true;
const _schemes: Equal<VersionSchemeId, 'semver' | 'pep440' | 'go-module' | 'maven' | 'nuget' | 'gem' | 'custom'> = true;
const _orders: Equal<VersionOrder, 'less' | 'equal' | 'greater' | 'uncomparable'> = true;
const _coordinateKeys: Equal<keyof Coordinate, 'ecosystem' | 'name' | 'version'> = true;
const _dependencyKeys: Equal<keyof ResolvedDependency, 'coordinate' | 'direct' | 'source' | 'registryHost'> = true;
const _outcomeKeys: Equal<keyof GraphOutcome, 'established' | 'dependencies' | 'reason'> = true;
const _comparersKeys: Equal<keyof VersionComparers, 'comparerFor'> = true;
const _comparersFactoryKeys: Equal<keyof VersionComparersFactory, 'create'> = true;
const _markerKeys: Equal<keyof EcosystemMarker, 'ecosystem' | 'fileNamePattern' | 'toSupport'> = true;
const _catalogueKeys: Equal<keyof MarkerCatalogue, 'version' | 'knownLimit' | 'match' | 'list'> = true;
const _catalogueFactoryKeys: Equal<keyof MarkerCatalogueFactory, 'shipped'> = true;
void [_sources, _schemes, _orders, _coordinateKeys, _dependencyKeys, _outcomeKeys, _comparersKeys, _comparersFactoryKeys, _markerKeys,
	_catalogueKeys, _catalogueFactoryKeys];

const coordinate: Coordinate = { ecosystem: 'Go', name: 'example.com/m', version: 'v1.0.0' };

// The registry host and the reason are optional.
const _dependency: ResolvedDependency = { coordinate, direct: true, source: 'public-registry' };
const _hosted: ResolvedDependency = { coordinate, direct: false, source: 'other-registry', registryHost: 'host' };
const _graph: GraphOutcome = { established: true, dependencies: [_dependency, _hosted] };

// @ts-expect-error a dependency says where it came from
const _noSource: ResolvedDependency = { coordinate, direct: true };
// @ts-expect-error a graph outcome lists its dependencies, empty or not
const _noDependencies: GraphOutcome = { established: false };

declare const factory: VersionComparersFactory;
declare const unit: LanguageUnit;
const _order: VersionOrder = factory.create().comparerFor(unit)('1.0.0', '1.0.1');

declare const catalogues: MarkerCatalogueFactory;
const _matched: readonly EcosystemMarker[] = catalogues.shipped().match('go.mod');
// @ts-expect-error the catalogue's list is read-only
catalogues.shipped().list().push(_matched[0]!);

void [_graph, _noSource, _noDependencies, _order];
