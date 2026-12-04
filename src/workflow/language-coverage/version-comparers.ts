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
const IDENTIFIER = /^[0-9A-Za-z-]+$/;
const LEADING_ZERO = /^0[0-9]+$/;

/** One pre-release identifier against another, numbers by value at any length. */
function identifierOrder(a: string, b: string): number {
	const numeric = NUMERIC.test(a);
	if (numeric !== NUMERIC.test(b)) return numeric ? -1 : 1;
	// a number with a leading zero is not read, so the longer of two numbers is the larger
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

interface Parsed {
	readonly release: string;
	readonly prerelease: readonly string[];
}

/** A semantic version of any length, or null. The library judges the release, whose numbers it
 *  bounds. It refuses a long version and rounds long pre-release numbers, so the rest is read here. */
function parsed(version: string): Parsed | null {
	if (typeof version !== 'string') return null;
	const text = version.trim();
	const plus = text.indexOf('+');
	const ordered = plus === -1 ? text : text.slice(0, plus);
	const dash = ordered.indexOf('-');
	const head = dash === -1 ? ordered : ordered.slice(0, dash);
	const release = head === head.trim() ? valid(head) : null;
	const prerelease = dash === -1 ? [] : ordered.slice(dash + 1).split('.');
	const build = plus === -1 ? [] : text.slice(plus + 1).split('.');
	const sound = [...prerelease, ...build].every(id => IDENTIFIER.test(id)) && !prerelease.some(id => LEADING_ZERO.test(id));
	return release !== null && sound ? { release, prerelease } : null;
}

/** Also orders Go module versions: the library accepts their leading 'v', and '+incompatible' is
 *  build metadata, which does not order. */
function semantic(a: string, b: string): VersionOrder {
	const [x, y] = [parsed(a), parsed(b)];
	if (x === null || y === null) return 'uncomparable';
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
