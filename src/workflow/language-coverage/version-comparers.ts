/*---------------------------------------------------------------------------------------------
 *  Copyright (c) Procix Software India. All rights reserved.
 *  Licensed under the MIT License. See License.txt in the project root for license information.
 *--------------------------------------------------------------------------------------------*/

/**
 * Version ordering (sc3) for the schemes this core provides: semver, Go module and a unit's own.
 * A comparison never throws and never guesses; what it cannot order is 'uncomparable'.
 */

import { compare, valid } from 'semver';

import type { VersionComparersFactory, VersionOrder } from './graph.js';
import type { LanguageUnit } from './unit.js';

const ORDERS: readonly unknown[] = ['less', 'equal', 'greater', 'uncomparable'] satisfies readonly VersionOrder[];

/** Also orders Go module versions: semver accepts their leading 'v' and ignores '+incompatible'. */
function semantic(a: string, b: string): VersionOrder {
	if (valid(a) === null || valid(b) === null) return 'uncomparable';
	const order = compare(a, b);
	return order < 0 ? 'less' : order > 0 ? 'greater' : 'equal';
}

function byHook(unit: LanguageUnit, a: string, b: string): VersionOrder {
	try {
		const answer: unknown = unit.hooks.compareVersions?.(a, b);
		// an async hook answers wrongly; its rejection must not go unhandled
		if (answer instanceof Promise) answer.catch(() => undefined);
		return ORDERS.includes(answer) ? answer as VersionOrder : 'uncomparable';
	} catch {
		return 'uncomparable';
	}
}

export const versionComparersFactory: VersionComparersFactory = {
	create: () => ({
		comparerFor(unit) {
			switch (unit.descriptor.versionScheme) {
				case 'semver':
				case 'go-module': return semantic;
				case 'custom': return (a, b) => byHook(unit, a, b);
				default: return () => 'uncomparable';
			}
		},
	}),
};
