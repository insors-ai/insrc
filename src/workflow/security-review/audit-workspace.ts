/*---------------------------------------------------------------------------------------------
 *  Copyright (c) Procix Software India. All rights reserved.
 *  Licensed under the MIT License. See License.txt in the project root for license information.
 *--------------------------------------------------------------------------------------------*/

/**
 * The private folder a dependency audit runs in (ISSUE-4070496962fd438d).
 *
 * A package manager takes instructions from the files of the folder it runs in:
 * which program to run, which plugins or hooks to load, where to send requests.
 * An audit of a repository under review therefore never runs inside it. It runs
 * in a new folder outside the repository that holds checked dependency data only:
 *
 *  - npm: a package.json reduced to names and dependency tables, the lockfile
 *    after every package name and path in it has the allowed form, and an .npmrc
 *    holding the project's literal registry lines, if it has any;
 *  - pip, pipenv, poetry: a generated requirements file of exact pins;
 *  - cargo: Cargo.lock alone.
 *
 * A folder that cannot be built this way is refused with a reason; the manager is
 * then not run.
 */

import { chmodSync, existsSync, lstatSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

import { isInsideRepo } from '../../daemon/tools/reviewed-repo-env.js';
import { getLogger } from '../../shared/logger.js';
import { PATHS } from '../../shared/paths.js';
import { generateLockfileExport, generatePipRequirementsExport, shownRepositoryText } from './lockfile-export.js';

const log = getLogger('workflow:audit-workspace');

/** The managers a review audits. pnpm, yarn and go are never run. */
export type AuditableManager = 'npm' | 'pip' | 'pipenv' | 'poetry' | 'cargo';

export interface AuditWorkspace {
	/** The folder to run in; owner-only, outside the repository. */
	readonly dir: string;
	/** Python only: the generated requirements file inside `dir`. */
	readonly requirementsPath?: string | undefined;
	/** Python only: the normalized names written to it. */
	readonly includedNames?: ReadonlySet<string> | undefined;
	/** Dependency entries left out of the folder, and what was not resolved. */
	readonly unresolvedDependencies: readonly string[];
	/** Deletes the folder. A failure is logged, never thrown. */
	remove(): void;
}

export type AuditWorkspaceResult =
	| { readonly ok: true; readonly workspace: AuditWorkspace }
	| { readonly ok: false; readonly reason: string; readonly unresolvedDependencies: readonly string[] };

/** A reason not to run the manager, thrown while its folder is filled. */
class Refusal extends Error {
	constructor(reason: string, readonly unresolvedDependencies: readonly string[] = []) { super(reason); }
}

interface Filled {
	readonly requirementsPath?: string | undefined;
	readonly includedNames?: ReadonlySet<string> | undefined;
	readonly unresolvedDependencies: readonly string[];
}

function isRecord(v: unknown): v is Record<string, unknown> {
	return typeof v === 'object' && v !== null && !Array.isArray(v);
}

function write(dir: string, name: string, content: string): void {
	writeFileSync(join(dir, name), content, { flag: 'wx', mode: 0o600 });
}

/** The content of the manifest folder's `name`; refuses when there is none. */
function required(manifestDir: string, name: string): string {
	const file = join(manifestDir, name);
	if (!existsSync(file)) { throw new Refusal(`no ${name} in this directory`); }
	return readFileSync(file, 'utf8');
}

function jsonObject(text: string, name: string): Record<string, unknown> {
	let value: unknown;
	try {
		value = JSON.parse(text);
	} catch {
		// The parser's own message repeats file content; it is left out.
		throw new Refusal(`${name} is not valid JSON`);
	}
	if (!isRecord(value)) { throw new Refusal(`${name} is not a JSON object`); }
	return value;
}

// --- npm -------------------------------------------------------------------------

/** An npm package name, scoped or not, including the characters legacy names use.
 *  No ':', no '/' outside the scope, no space: never an address or a path. */
const NPM_NAME = /^(?:@[A-Za-z0-9~*'!()-][A-Za-z0-9._~*'!()-]*\/)?[A-Za-z0-9~*'!()-][A-Za-z0-9._~*'!()-]*$/;
const DEPENDENCY_TABLES = ['dependencies', 'devDependencies', 'optionalDependencies', 'peerDependencies'] as const;

function refuseEntry(file: string, entry: string): never {
	throw new Refusal(`${file} holds a package name or path of a form that is not allowed: '${shownRepositoryText(entry)}'`);
}

function isNpmName(name: string): boolean {
	return name.length <= 214 && NPM_NAME.test(name);
}

function checkName(file: string, name: string): void {
	if (!isNpmName(name)) { refuseEntry(file, name); }
}

/** An alias spec ('npm:<name>@<range>') names a second package, held to the same form. */
function checkAlias(file: string, spec: unknown): void {
	if (typeof spec !== 'string' || !spec.startsWith('npm:')) { return; }
	const target = spec.slice('npm:'.length);
	const at = target.lastIndexOf('@');
	// A refusal shows the whole spec: cutting it could expose a credential in an address.
	if (!isNpmName(at > 0 ? target.slice(0, at) : target)) { refuseEntry(file, spec); }
}

function checkDependencyTable(file: string, table: unknown): void {
	if (table === undefined) { return; }
	if (!isRecord(table)) { refuseEntry(file, String(table)); }
	for (const [name, spec] of Object.entries(table)) {
		checkName(file, name);
		checkAlias(file, spec);
	}
}

/** A package's own name, where one is given: held to the same form. */
function checkOwnName(file: string, name: unknown): void {
	if (name === undefined || name === '') { return; }
	if (typeof name !== 'string') { refuseEntry(file, String(name)); }
	checkName(file, name);
}

/** A path a lockfile names: relative, with no parent, empty or '.' part. */
function checkPath(path: string, shownAs: string = path): void {
	if (path.startsWith('/') || path.includes('\\') || path.includes('://') || /[\p{Cc}]/u.test(path)
		|| path.split('/').some(part => part === '' || part === '.' || part === '..') || /^[A-Za-z]:/.test(path)) {
		refuseEntry('package-lock.json', shownAs);
	}
}

/** A lockfile `packages` key: '' for the root, else a path whose every part after
 *  a 'node_modules/' is a package name. */
function checkPackagePath(key: string): void {
	if (key === '') { return; }
	checkPath(key);
	for (const name of key.split(/(?:^|\/)node_modules\//).slice(1)) { checkName('package-lock.json', name); }
}

/** Where an entry comes from. A link's target and a 'file:' source are paths of the
 *  project (npm writes './x' as 'file:x'); so is a source with no scheme at all.
 *  An address with another scheme is data npm does not open during an audit. */
function checkSource(entry: Record<string, unknown>): void {
	const { resolved, version, link } = entry;
	if (link === true) {
		if (typeof resolved !== 'string') { refuseEntry('package-lock.json', String(resolved)); }
		checkPath(resolved.replace(/^file:/, ''), resolved);
	}
	for (const source of [resolved, version]) {
		if (typeof source !== 'string' || !source.startsWith('file:')) { continue; }
		checkPath(source.slice('file:'.length), source);
	}
	if (typeof resolved === 'string' && !/^[A-Za-z][A-Za-z0-9+.-]+:/.test(resolved)) { checkPath(resolved); }
}

/** An `overrides` table: '.' or '<name>[@<range>]' keys, nested to any depth. */
function checkOverrides(overrides: unknown): void {
	if (overrides === undefined) { return; }
	const file = 'package.json';
	if (!isRecord(overrides)) { refuseEntry(file, String(overrides)); }
	for (const [key, value] of Object.entries(overrides)) {
		if (key !== '.') {
			const at = key.lastIndexOf('@');
			if (!isNpmName(at > 0 ? key.slice(0, at) : key)) { refuseEntry(file, key); }
		}
		if (isRecord(value)) { checkOverrides(value); } else { checkAlias(file, value); }
	}
}

/** Every name and path of a lockfile, in both its `packages` and `dependencies` shapes. */
function checkLockfile(lock: Record<string, unknown>): void {
	const file = 'package-lock.json';
	checkOwnName(file, lock['name']);
	if (lock['packages'] !== undefined) {
		if (!isRecord(lock['packages'])) { refuseEntry(file, 'packages'); }
		for (const [key, entry] of Object.entries(lock['packages'])) {
			checkPackagePath(key);
			if (!isRecord(entry)) { refuseEntry(file, key); }
			checkOwnName(file, entry['name']);
			checkSource(entry);
			checkAlias(file, entry['version']);
			for (const table of DEPENDENCY_TABLES) { checkDependencyTable(file, entry[table]); }
		}
	}
	const walk = (dependencies: unknown): void => {
		if (dependencies === undefined) { return; }
		if (!isRecord(dependencies)) { refuseEntry(file, 'dependencies'); }
		for (const [name, entry] of Object.entries(dependencies)) {
			checkName(file, name);
			if (!isRecord(entry)) { refuseEntry(file, name); }
			checkSource(entry);
			checkAlias(file, entry['version']);
			checkDependencyTable(file, entry['requires']);
			walk(entry['dependencies']);
		}
	};
	walk(lock['dependencies']);
}

/** The project .npmrc's registry lines, rewritten as `key=url`. Only a literal
 *  http or https address is carried: any other registry setting refuses npm, so
 *  the audit never goes to the public registry for a project naming another one.
 *  A reason never repeats a value. */
function registryLines(manifestDir: string): string[] {
	const file = join(manifestDir, '.npmrc');
	let stat;
	try {
		stat = lstatSync(file);
	} catch (err) {
		if ((err as NodeJS.ErrnoException).code === 'ENOENT') { return []; }
		throw new Refusal('the project .npmrc cannot be read');
	}
	if (!stat.isFile()) { throw new Refusal('the project .npmrc is a symbolic link or not a regular file'); }
	const refuse = (line: number, why: string): never => {
		throw new Refusal(`the project .npmrc line ${line} ${why}, so its registry cannot be carried over`);
	};
	const carried: string[] = [];
	readFileSync(file, 'utf8').replace(/^﻿/, '').split(/\r\n|\r|\n/).forEach((raw, index) => {
		const line = raw.trim();
		const number = index + 1;
		if (line === '' || line.startsWith(';') || line.startsWith('#')) { return; }
		if (line.startsWith('[')) { refuse(number, 'is a section header'); }
		// A quoted key may spell any setting name.
		if (line.startsWith('"') || line.startsWith('\'')) { refuse(number, 'has a quoted setting name'); }
		const equals = line.indexOf('=');
		const key = (equals < 0 ? line : line.slice(0, equals)).trim();
		// '//host/:_authToken=...' is a credential for one host, not a registry setting.
		// npm reads a name only up to a ';' or '#', so the name is tested both ways.
		const readByNpm = key.split(/[;#]/)[0]!.trim();
		if (key.startsWith('//') || !/^(?:.*:)?registry(?:\[\])?$/i.test(readByNpm)) { return; }
		if (!/^(?:@[A-Za-z0-9~-][A-Za-z0-9._~-]*:)?registry$/.test(key) || equals < 0) { refuse(number, 'is a registry setting of a form that is not allowed'); }
		let value = line.slice(equals + 1).trim();
		const quoted = /^(["'])(.*)\1$/.exec(value);
		if (quoted?.[2] !== undefined) { value = quoted[2]; }
		if (/[\s;#$\\"'{}]/.test(value)) { refuse(number, 'holds a variable, a comment or another character that is not allowed'); }
		let url: URL | undefined;
		try { url = new URL(value); } catch { refuse(number, 'is not an address'); }
		if (url === undefined || (url.protocol !== 'http:' && url.protocol !== 'https:')) { refuse(number, 'is not an http or https address'); }
		else if (url.username !== '' || url.password !== '' || url.search !== '') { refuse(number, 'carries credentials or a query'); }
		carried.push(`${key}=${value}`);
	});
	return carried;
}

function fillNpm(dir: string, manifestDir: string): Filled {
	const manifest = jsonObject(required(manifestDir, 'package.json'), 'package.json');
	const lock = jsonObject(required(manifestDir, 'package-lock.json'), 'package-lock.json');
	checkOwnName('package.json', manifest['name']);
	for (const table of DEPENDENCY_TABLES) { checkDependencyTable('package.json', manifest[table]); }
	checkOverrides(manifest['overrides']);
	checkLockfile(lock);
	const registries = registryLines(manifestDir);

	const reduced: Record<string, unknown> = {};
	for (const key of ['name', 'version', ...DEPENDENCY_TABLES, 'overrides']) {
		if (manifest[key] !== undefined) { reduced[key] = manifest[key]; }
	}
	write(dir, 'package.json', `${JSON.stringify(reduced, null, 2)}\n`);
	// Rewritten from the parsed value, so npm reads exactly what was checked.
	write(dir, 'package-lock.json', `${JSON.stringify(lock, null, 2)}\n`);
	if (registries.length > 0) { write(dir, '.npmrc', `${registries.join('\n')}\n`); }
	return { unresolvedDependencies: [] };
}

// --- python and cargo ------------------------------------------------------------

function fillPython(dir: string, manager: 'pip' | 'pipenv' | 'poetry', manifestDir: string): Filled {
	if (manager === 'pip' && !existsSync(join(manifestDir, 'requirements.txt'))) {
		throw new Refusal('no requirements.txt in this directory');
	}
	let exported;
	try {
		exported = manager === 'pip' ? generatePipRequirementsExport(manifestDir, dir) : generateLockfileExport(manager, manifestDir, dir);
	} catch (err) {
		const source = manager === 'pip' ? 'its requirements files' : 'its lockfile';
		throw new Refusal(`could not generate requirementsPath from ${source} (${shownRepositoryText(err instanceof Error ? err.message : String(err))})`);
	}
	if (exported.includedNames.size === 0) {
		throw new Refusal('no exact pin to audit', exported.unresolvedDependencies);
	}
	return { requirementsPath: exported.requirementsPath, includedNames: exported.includedNames, unresolvedDependencies: exported.unresolvedDependencies };
}

function fillCargo(dir: string, manifestDir: string): Filled {
	write(dir, 'Cargo.lock', required(manifestDir, 'Cargo.lock'));
	return { unresolvedDependencies: [] };
}

// --- the folder ------------------------------------------------------------------

function remove(dir: string): void {
	try {
		rmSync(dir, { recursive: true, force: true });
	} catch (err) {
		log.warn({ dir, err: err instanceof Error ? err.message : String(err) }, 'could not remove a dependency audit folder');
	}
}

/**
 * A new audit folder for `manager`'s project in `manifestDir` of the repository
 * at `repoPath`, under `parentDir` (the insrc home's temporary folder). Nothing
 * is created when that parent lies inside the repository.
 */
export function buildAuditWorkspace(repoPath: string, manager: AuditableManager, manifestDir: string, parentDir: string = PATHS.tmp): AuditWorkspaceResult {
	const refused = (reason: string, unresolvedDependencies: readonly string[] = []): AuditWorkspaceResult => ({ ok: false, reason, unresolvedDependencies });
	const inside = 'the audit folder would lie inside the reviewed repository';
	let dir: string;
	try {
		if (isInsideRepo(parentDir, repoPath)) { return refused(inside); }
		mkdirSync(parentDir, { recursive: true });
		dir = mkdtempSync(join(parentDir, 'security-audit-'));
		chmodSync(dir, 0o700);
	} catch (err) {
		return refused(`the audit folder could not be created (${err instanceof Error ? err.message : String(err)})`);
	}
	try {
		if (isInsideRepo(dir, repoPath)) { throw new Refusal(inside); }
		const filled = manager === 'npm' ? fillNpm(dir, manifestDir)
			: manager === 'cargo' ? fillCargo(dir, manifestDir)
			: fillPython(dir, manager, manifestDir);
		return { ok: true, workspace: { dir, ...filled, remove: () => remove(dir) } };
	} catch (err) {
		remove(dir);
		if (err instanceof Refusal) { return refused(err.message, err.unresolvedDependencies); }
		return refused(`the audit folder could not be filled (${shownRepositoryText(err instanceof Error ? err.message : String(err))})`);
	}
}
