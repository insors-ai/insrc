/*---------------------------------------------------------------------------------------------
 *  Copyright (c) Procix Software India. All rights reserved.
 *  Licensed under the MIT License. See License.txt in the project root for license information.
 *--------------------------------------------------------------------------------------------*/

/**
 * The check a unit passes before it is registered. It is pure and takes any value, because code
 * that is not type-checked can register anything, and it reports every problem in one pass. It
 * does not guard against a property read that throws; the registry does.
 */

import type { VersionSchemeId } from './graph.js';
import type { RegistrationRefusal } from './unit.js';

/** The descriptor schema version of this release. */
export const DESCRIPTOR_SCHEMA_VERSION = 1;

const KNOWN_SCHEMA_VERSIONS: readonly unknown[] = [DESCRIPTOR_SCHEMA_VERSION];
const PROVIDED_SCHEMES: readonly unknown[] = ['semver', 'go-module', 'custom'] satisfies readonly VersionSchemeId[];
/** Each is added, with its tests, by the language epic that needs it. */
const LATER_SCHEMES: readonly unknown[] = ['pep440', 'maven', 'nuget', 'gem'] satisfies readonly VersionSchemeId[];
export const HOOK_NAMES = ['readGraph', 'resolveWithTooling', 'compareVersions'] as const;
const GRAPH_HOOKS: Readonly<Record<string, (typeof HOOK_NAMES)[number]>> = { files: 'readGraph', tooling: 'resolveWithTooling' };

export type Fields = Record<string, unknown>;

export const isFields = (value: unknown): value is Fields => typeof value === 'object' && value !== null && !Array.isArray(value);
const isWord = (value: unknown): value is string => typeof value === 'string' && value.length > 0;
const isAbsent = (value: unknown): boolean => value === undefined || value === null || value === '';
/** A path separator, or the NUL no file or folder name can hold. */
const unnameable = (value: string): boolean => value.includes('/') || value.includes('\\') || value.includes('\0');

/** Never throws: a value of the wrong type may have no text form. */
function shown(value: unknown): string {
	if (typeof value === 'string') return `'${value}'`;
	try {
		return String(value);
	} catch {
		return 'a value that cannot be written out';
	}
}

/** An exact file name, or one leading '*' followed by a suffix. */
function isClaimName(name: string): boolean {
	const rest = name.startsWith('*') ? name.slice(1) : name;
	return rest.length > 0 && !rest.includes('*') && !unnameable(rest) && name !== '.' && name !== '..';
}

const isSuffix = (suffix: string): boolean => suffix.length > 1 && suffix.startsWith('.') && !suffix.includes('*') && !unnameable(suffix);
const isDirectoryName = (name: string): boolean => name !== '.' && name !== '..' && !unnameable(name);

function compiles(source: string): boolean {
	try {
		new RegExp(source);
		return true;
	} catch {
		return false;
	}
}

/**
 * Every missing part and every broken rule of a candidate unit; both lists empty when it may be
 * registered. `languageId` is '' when the candidate gives none. That an id is already registered
 * is the registry's to say.
 */
export function checkUnit(candidate: unknown): RegistrationRefusal {
	const missing: string[] = [];
	const inconsistent: string[] = [];
	const { descriptor, hooks } = isFields(candidate) ? candidate : {} as Fields;
	if (!isFields(descriptor)) missing.push('descriptor');
	if (!isFields(hooks)) missing.push('hooks');

	const hasHook = (name: string): boolean => isFields(hooks) && typeof hooks[name] === 'function';
	for (const name of HOOK_NAMES) {
		// a hook key that is there at all must hold a function, even when it holds undefined
		if (isFields(hooks) && name in hooks && !hasHook(name)) inconsistent.push(`hook ${name} is not a function`);
	}
	if (!isFields(descriptor)) return { languageId: '', missing, inconsistent };

	/** The entries of a list that must hold at least one. */
	const required = (name: string): readonly unknown[] => {
		const value = descriptor[name];
		if (isAbsent(value) || (Array.isArray(value) && value.length === 0)) missing.push(name);
		else if (!Array.isArray(value)) inconsistent.push(`${name} is not a list`);
		return Array.isArray(value) ? value : [];
	};

	const { languageId, schemaVersion, skipDirectoryNames, resultFormat, versionScheme } = descriptor;
	if (isAbsent(languageId)) missing.push('languageId');
	else if (typeof languageId !== 'string' || !/^[a-z0-9-]+$/.test(languageId)) {
		inconsistent.push(`languageId ${shown(languageId)} is not lower-case letters, digits and hyphens`);
	}

	if (!KNOWN_SCHEMA_VERSIONS.includes(schemaVersion)) {
		inconsistent.push(`descriptor schema version ${shown(schemaVersion)} is not known; this release knows version ${KNOWN_SCHEMA_VERSIONS.join(', ')}`);
	}

	const declared = new Set<string>();
	for (const project of required('projects')) {
		if (!isFields(project)) { inconsistent.push(`project kind ${shown(project)} is not an object`); continue; }
		const { projectKind, graphSource, auditable, graphTimeoutMs } = project;
		const label = `project kind ${shown(projectKind)}`;
		if (!isWord(projectKind)) inconsistent.push(`${label} has no name`);
		else if (declared.has(projectKind)) inconsistent.push(`${label} is declared more than once`);
		else declared.add(projectKind);
		const hook = typeof graphSource === 'string' && Object.hasOwn(GRAPH_HOOKS, graphSource) ? GRAPH_HOOKS[graphSource] : undefined;
		if (hook === undefined) inconsistent.push(`${label} has graphSource ${shown(graphSource)}, not 'files' or 'tooling'`);
		if (typeof auditable !== 'boolean') inconsistent.push(`${label} has auditable ${shown(auditable)}, not true or false`);
		if (!(Number.isSafeInteger(graphTimeoutMs) && (graphTimeoutMs as number) > 0)) {
			inconsistent.push(`${label} has graphTimeoutMs ${shown(graphTimeoutMs)}, not a positive whole number`);
		}
		if (auditable === true && hook !== undefined && !hasHook(hook)) inconsistent.push(`${label} is auditable from ${shown(graphSource)} but there is no ${hook} hook`);
	}

	const claimed = new Set<string>();
	for (const rule of required('claims')) {
		if (!isFields(rule)) { inconsistent.push(`claim rule ${shown(rule)} is not an object`); continue; }
		const { fileName, kind, projectKind } = rule;
		const label = `claim rule ${shown(fileName)}`;
		if (!isWord(fileName) || !isClaimName(fileName)) inconsistent.push(`${label} is neither a plain file name nor one leading '*' and a suffix`);
		if (kind !== 'manifest' && kind !== 'lockfile') inconsistent.push(`${label} has kind ${shown(kind)}, not 'manifest' or 'lockfile'`);
		if (typeof projectKind !== 'string' || !declared.has(projectKind)) inconsistent.push(`${label} names project kind ${shown(projectKind)}, which is not declared`);
		if (typeof fileName !== 'string' || typeof projectKind !== 'string') continue;
		const pair = JSON.stringify([fileName, projectKind]);
		if (claimed.has(pair)) inconsistent.push(`${label} is repeated for project kind ${shown(projectKind)}`);
		claimed.add(pair);
	}

	for (const suffix of required('sourceSuffixes')) {
		if (!isWord(suffix) || !isSuffix(suffix)) inconsistent.push(`source suffix ${shown(suffix)} is not a '.' followed by the end of a file name`);
	}

	if (isAbsent(skipDirectoryNames)) missing.push('skipDirectoryNames');
	else if (!Array.isArray(skipDirectoryNames)) inconsistent.push('skipDirectoryNames is not a list');
	else for (const name of skipDirectoryNames as readonly unknown[]) {
		if (!isWord(name) || !isDirectoryName(name)) inconsistent.push(`skip directory ${shown(name)} is not a directory name`);
	}

	for (const pattern of required('testFileNaming')) {
		if (!isWord(pattern) || !compiles(pattern)) inconsistent.push(`test file pattern ${shown(pattern)} is not a regular expression`);
	}

	for (const key of ['typecheckCommand', 'testCommand'] as const) {
		const command = descriptor[key];
		if (command === undefined) missing.push(key);
		else if (command !== null && (!Array.isArray(command) || command.length === 0)) inconsistent.push(`${key} is neither null nor a command`);
		else if (Array.isArray(command) && !Array.from(command as readonly unknown[]).every(isWord)) inconsistent.push(`${key} holds an empty word`);
	}

	if (isAbsent(resultFormat)) missing.push('resultFormat');
	else if (resultFormat !== 'tap' && resultFormat !== 'exit-code') inconsistent.push(`resultFormat ${shown(resultFormat)} is not 'tap' or 'exit-code'`);

	if (isAbsent(versionScheme)) missing.push('versionScheme');
	else if (LATER_SCHEMES.includes(versionScheme)) inconsistent.push(`version scheme ${shown(versionScheme)} is not yet provided`);
	else if (!PROVIDED_SCHEMES.includes(versionScheme)) inconsistent.push(`version scheme ${shown(versionScheme)} is not a known scheme`);
	else if (versionScheme === 'custom' && !hasHook('compareVersions')) inconsistent.push('version scheme \'custom\' has no compareVersions hook');

	return { languageId: typeof languageId === 'string' ? languageId : '', missing, inconsistent };
}
