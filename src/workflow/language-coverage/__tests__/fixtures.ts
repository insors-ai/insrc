/*---------------------------------------------------------------------------------------------
 *  Copyright (c) Procix Software India. All rights reserved.
 *  Licensed under the MIT License. See License.txt in the project root for license information.
 *--------------------------------------------------------------------------------------------*/

/** A minimal unit that may be registered, built afresh on every call. */

import type { LanguageDescriptor, LanguageHooks, LanguageUnit } from '../unit.js';

export function validDescriptor(changes: Partial<LanguageDescriptor> = {}): LanguageDescriptor {
	return {
		languageId: 'sample',
		schemaVersion: 1,
		claims: [{ fileName: 'sample.toml', kind: 'manifest', projectKind: 'plain' }],
		sourceSuffixes: ['.sample'],
		skipDirectoryNames: ['vendor'],
		projects: [{ projectKind: 'plain', graphSource: 'files', auditable: true, graphTimeoutMs: 1000 }],
		testFileNaming: ['_test\\.sample$'],
		typecheckCommand: ['sample', 'check'],
		testCommand: ['sample', 'test'],
		resultFormat: 'exit-code',
		versionScheme: 'semver',
		...changes,
	};
}

export const stubHooks = (): LanguageHooks => ({ readGraph: async () => ({ established: true, dependencies: [] }) });

export function validUnit(changes: Partial<LanguageDescriptor> = {}, hooks: LanguageHooks = stubHooks()): LanguageUnit {
	return { descriptor: validDescriptor(changes), hooks };
}
