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

const NUMERIC = /^[0-9]+$/;

/** One pre-release identifier against another, numbers by value at any length. */
function identifierOrder(a: string, b: string): number {
	const numeric = NUMERIC.test(a);
	if (numeric !== NUMERIC.test(b)) return numeric ? -1 : 1;
	// valid() refuses a leading zero, so the longer of two numbers is the larger
	if (numeric && a.length !== b.length) return a.length - b.length;
	return a < b ? -1 : a > b ? 1 : 0;
}

function prereleaseOrder(a: readonly string[], b: readonly string[]): number {
	// a version without a pre-release is above every pre-release of it
	if (a.length === 0 || b.length === 0) return b.length - a.length;
	for (let i = 0; i < Math.min(a.length, b.length); i++) {
		const order = identifierOrder(a[i]!, b[i]!);
		if (order !== 0) return order;
	}
	return a.length - b.length;
}

/** The release and the pre-release identifiers of a version as valid() writes it. */
function parts(version: string): { readonly release: string; readonly prerelease: readonly string[] } {
	const dash = version.indexOf('-');
	return dash === -1 ? { release: version, prerelease: [] } : { release: version.slice(0, dash), prerelease: version.slice(dash + 1).split('.') };
}

/** Also orders Go module versions: semver accepts their leading 'v' and ignores '+incompatible'.
 *  The library compares only the releases, which it bounds; it rounds long pre-release numbers. */
function semantic(a: string, b: string): VersionOrder {
	const [first, second] = [valid(a), valid(b)];
	if (first === null || second === null) return 'uncomparable';
	const [x, y] = [parts(first), parts(second)];
	const order = compare(x.release, y.release) || prereleaseOrder(x.prerelease, y.prerelease);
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
