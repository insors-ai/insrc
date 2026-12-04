/*---------------------------------------------------------------------------------------------
 *  Copyright (c) Procix Software India. All rights reserved.
 *  Licensed under the MIT License. See License.txt in the project root for license information.
 *--------------------------------------------------------------------------------------------*/

/**
 * The known-ecosystem marker catalogue contract (sc4): the files that show an ecosystem is
 * present, with the catalogue's stated limit. Types only.
 */

export interface EcosystemMarker {
	readonly ecosystem: string;
	/** An anchored regular-expression source, matched against the whole file name. */
	readonly fileNamePattern: string;
	/** Which language unit would be needed to support the ecosystem. */
	readonly toSupport: string;
}

export interface MarkerCatalogue {
	readonly version: number;
	readonly knownLimit: string;
	/** `fileName` is a file's name, without its directory. */
	match(fileName: string): readonly EcosystemMarker[];
	list(): readonly EcosystemMarker[];
}

export interface MarkerCatalogueFactory {
	shipped(): MarkerCatalogue;
}
