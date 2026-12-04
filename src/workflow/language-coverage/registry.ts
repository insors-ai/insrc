/*---------------------------------------------------------------------------------------------
 *  Copyright (c) Procix Software India. All rights reserved.
 *  Licensed under the MIT License. See License.txt in the project root for license information.
 *--------------------------------------------------------------------------------------------*/

/**
 * The registry of language units (sc1), the one list of units this release ships and the factory
 * over it. A registry stores a copy of a unit and checks that copy, so what it holds is what
 * passed: the descriptor's fields, copied deep and frozen, and the hooks bound to the object
 * they were given on. What a hook reads through that object is not copied.
 */

import { checkUnit, HOOK_NAMES, isFields } from './descriptor-check.js';
import type {
	ClaimRule, LanguageDescriptor, LanguageRegistry, LanguageRegistryFactory, LanguageUnit, ProjectKindDescriptor, RegistrationRefusal,
} from './unit.js';

/** The units this release ships. A language epic adds its unit here. */
export const SHIPPED_LANGUAGE_UNITS: readonly LanguageUnit[] = Object.freeze([]);

/** Every field a descriptor or one of its entries declares. */
const DECLARED_FIELDS = Object.keys({
	languageId: true, schemaVersion: true, claims: true, sourceSuffixes: true, skipDirectoryNames: true, projects: true,
	testFileNaming: true, typecheckCommand: true, testCommand: true, resultFormat: true, versionScheme: true,
	fileName: true, kind: true, projectKind: true, graphSource: true, auditable: true, graphTimeoutMs: true,
} satisfies Record<keyof LanguageDescriptor | keyof ClaimRule | keyof ProjectKindDescriptor, true>);

function frozenCopy(value: unknown): unknown {
	if (Array.isArray(value)) return Object.freeze(value.map(frozenCopy));
	if (!isFields(value)) return value;
	// a declared field may be answered by a getter or a prototype, which the object's own keys leave out
	const names = new Set([...Object.keys(value), ...DECLARED_FIELDS.filter(name => name in value)]);
	return Object.freeze(Object.fromEntries([...names].map(name => [name, frozenCopy(value[name])])));
}

/** The hooks that are there, each bound; one that is not a function stays as it is, to be refused. */
function boundHooks(hooks: unknown): unknown {
	if (!isFields(hooks)) return hooks;
	return Object.freeze(Object.fromEntries(HOOK_NAMES.filter(name => name in hooks).map(name => {
		const hook = hooks[name];
		return [name, typeof hook === 'function' ? hook.bind(hooks) as unknown : hook];
	})));
}

function copyOf(unit: unknown): unknown {
	if (!isFields(unit)) return unit;
	return Object.freeze({ descriptor: frozenCopy(unit['descriptor']), hooks: boundHooks(unit['hooks']) });
}

/** The result of a read that may throw, or '' when it does or gives no string. */
function textOf(read: () => unknown): string {
	try {
		const value = read();
		return typeof value === 'string' ? value : '';
	} catch {
		return '';
	}
}

/** Never throws: code that is not type-checked can register anything, or throw anything. */
function examine(unit: unknown): { readonly copy: unknown; readonly refusal: RegistrationRefusal } {
	try {
		const copy = copyOf(unit);
		return { copy, refusal: checkUnit(copy) };
	} catch (error) {
		const languageId = textOf(() => (unit as Partial<LanguageUnit>).descriptor?.languageId);
		const why = textOf(() => error instanceof Error ? `: ${error.message}` : '');
		return { copy: undefined, refusal: { languageId, missing: [], inconsistent: [`the unit could not be read${why}`] } };
	}
}

function createRegistry(): LanguageRegistry {
	const stored = new Map<string, LanguageUnit>();
	return {
		register(unit) {
			const { copy, refusal } = examine(unit);
			const { languageId, missing } = refusal;
			const inconsistent = stored.has(languageId)
				? [...refusal.inconsistent, `languageId '${languageId}' is already registered`]
				: refusal.inconsistent;
			if (missing.length > 0 || inconsistent.length > 0) return { registered: false, refusal: { languageId, missing, inconsistent } };
			stored.set(languageId, copy as LanguageUnit);
			return { registered: true, languageId };
		},
		units: () => [...stored.values()].sort((a, b) => a.descriptor.languageId < b.descriptor.languageId ? -1 : 1),
	};
}

const described = ({ languageId, missing, inconsistent }: RegistrationRefusal): string =>
	`'${languageId}' (missing: ${missing.join(', ') || 'nothing'}; inconsistent: ${inconsistent.join(', ') || 'nothing'})`;

/** A factory whose shipped registry holds the given list. */
export function languageRegistryFactoryOver(shippedUnits: readonly LanguageUnit[]): LanguageRegistryFactory {
	return {
		empty: createRegistry,
		shipped() {
			const registry = createRegistry();
			const refusals: string[] = [];
			for (const unit of shippedUnits) {
				const outcome = registry.register(unit);
				if (!outcome.registered) refusals.push(described(outcome.refusal));
			}
			// a shipped language left out would later look like an unsupported ecosystem
			if (refusals.length > 0) throw new Error(`shipped language units were refused: ${refusals.join('; ')}`);
			return registry;
		},
	};
}

export const languageRegistryFactory: LanguageRegistryFactory = languageRegistryFactoryOver(SHIPPED_LANGUAGE_UNITS);
