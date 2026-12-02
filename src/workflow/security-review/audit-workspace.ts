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
 *  - npm: a package.json reduced to names and dependency tables, a lockfile
 *    rebuilt from fields whose package names and paths have the allowed form, and
 *    an .npmrc holding the project's literal registry lines, if it has any;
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
import type { RequirementsSnapshot } from './dependency-advisories.js';
import { isRegistrySettingName, quotedSettingName } from './npmrc-registry.js';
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

/** A package's own name, where one is given: held to the same form. */
function checkOwnName(file: string, name: unknown): string | undefined {
	if (name === undefined) { return undefined; }
	if (typeof name !== 'string') { refuseEntry(file, String(name)); }
	if (name !== '') { checkName(file, name); }
	return name;
}

/** A path: relative, with no parent part and nothing that could spell one (a
 *  percent escape, a backslash). Leading './' and a trailing '/' are ordinary. */
function checkPath(file: string, path: string, shownAs: string = path): void {
	const bare = path.replace(/^(?:\.\/)+/, '').replace(/\/$/, '');
	if (/^(?:[/~]|[A-Za-z]:)/.test(bare) || bare.includes('\\') || bare.includes('%') || bare.includes('://') || /[\p{Cc}]/u.test(bare)
		|| bare.split('/').some(part => ['', '.', '..'].includes(part.trim()))) {
		refuseEntry(file, shownAs);
	}
}

/**
 * One value that may name a package, a path or an address, read as npm reads it:
 * an alias ('npm:<name>@<range>') names a second package; 'file:' and 'link:', in
 * any letter case, name a path, and so does a value without a scheme that is
 * written as one. Every path is held to checkPath and every name to the name
 * form. A range, or an address of another scheme, is data npm does not open
 * during an audit -- except one reaching a local file ('git+file:').
 * `mustBePath` is for a source or a link target, where no scheme means a path.
 */
function checkReference(file: string, value: string, mustBePath: boolean): void {
	const text = value.trim();
	const found = /^([A-Za-z][A-Za-z0-9+.-]*):(.*)$/s.exec(text);
	const scheme = found?.[1]!.toLowerCase();
	const rest = found?.[2] ?? '';
	if (scheme === undefined) {
		if (mustBePath || /[\\/]/.test(text) || text.startsWith('.')) { checkPath(file, text, value); }
	} else if (scheme === 'npm') {
		const at = rest.lastIndexOf('@');
		// A refusal shows the whole value: cutting it could expose a credential in an address.
		if (!isNpmName(at > 0 ? rest.slice(0, at) : rest)) { refuseEntry(file, value); }
	} else if (scheme === 'file' || scheme === 'link') {
		checkPath(file, rest, value);
	} else if (scheme.length === 1 || scheme.includes('file')) {
		refuseEntry(file, value);
	}
}

/** A dependency spec or version. */
function checkSpec(file: string, spec: unknown): string {
	if (typeof spec !== 'string') { refuseEntry(file, String(spec)); }
	checkReference(file, spec, false);
	return spec;
}

function checkDependencyTable(file: string, table: unknown): Record<string, string> | undefined {
	if (table === undefined) { return undefined; }
	if (!isRecord(table)) { refuseEntry(file, String(table)); }
	return Object.fromEntries(Object.entries(table).map(([name, spec]) => {
		checkName(file, name);
		return [name, checkSpec(file, spec)];
	}));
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
		if (isRecord(value)) { checkOverrides(value); } else { checkSpec(file, value); }
	}
}

// --- the lockfile ------------------------------------------------------------------
//
// The copy npm reads is BUILT from checked fields, never filtered: a field this
// module does not check is not in it.

const LOCK = 'package-lock.json';
const ENTRY_FLAGS = ['link', 'dev', 'optional', 'devOptional', 'peer', 'inBundle', 'bundled', 'hasInstallScript'] as const;

/** Adds `value` under `key` when there is one. */
function keep(target: Record<string, unknown>, key: string, value: unknown): void {
	if (value !== undefined) { target[key] = value; }
}

/** Where an entry comes from. A link's target and a 'file:' source are paths of the
 *  project, and so is a source with no scheme; an address with another scheme is
 *  data npm does not open during an audit. */
function checkResolved(resolved: unknown, link: boolean): string | undefined {
	if (resolved === undefined && !link) { return undefined; }
	if (typeof resolved !== 'string') { refuseEntry(LOCK, String(resolved)); }
	// A link's target is always a path, so only 'file:' may stand before it.
	if (link) { checkPath(LOCK, resolved.trim().replace(/^file:/i, ''), resolved); }
	else { checkReference(LOCK, resolved, true); }
	return resolved;
}

/** What both lockfile shapes say about one installed package. */
function commonFields(entry: Record<string, unknown>): Record<string, unknown> {
	const out: Record<string, unknown> = {};
	if (entry['version'] !== undefined) { out['version'] = checkSpec(LOCK, entry['version']); }
	keep(out, 'resolved', checkResolved(entry['resolved'], entry['link'] === true));
	if (typeof entry['integrity'] === 'string') { out['integrity'] = entry['integrity']; }
	for (const flag of ENTRY_FLAGS) {
		if (typeof entry[flag] === 'boolean') { out[flag] = entry[flag]; }
	}
	return out;
}

function names(value: unknown): unknown {
	if (value === undefined || typeof value === 'boolean') { return value; }
	if (!Array.isArray(value)) { refuseEntry(LOCK, String(value)); }
	return value.map(name => { checkName(LOCK, String(name)); return String(name); });
}

/** The root's workspace patterns: paths inside the project, possibly negated. */
function workspacePatterns(value: unknown): unknown {
	if (value === undefined) { return undefined; }
	if (isRecord(value)) { return { packages: workspacePatterns(value['packages']) }; }
	if (!Array.isArray(value)) { refuseEntry(LOCK, String(value)); }
	return value.map(pattern => {
		if (typeof pattern !== 'string') { refuseEntry(LOCK, String(pattern)); }
		checkPath(LOCK, pattern.replace(/^!/, ''), pattern);
		return pattern;
	});
}

/** One entry of the `packages` shape, keyed by its path. */
function packageEntry(key: string, entry: unknown): Record<string, unknown> {
	// '' is the root; any other key is a path whose parts after 'node_modules/' are package names.
	if (key !== '') {
		checkPath(LOCK, key);
		for (const name of key.split(/(?:^|\/)node_modules\//).slice(1)) { checkName(LOCK, name); }
	}
	if (!isRecord(entry)) { refuseEntry(LOCK, key); }
	const out = commonFields(entry);
	keep(out, 'name', checkOwnName(LOCK, entry['name']));
	for (const table of DEPENDENCY_TABLES) { keep(out, table, checkDependencyTable(LOCK, entry[table])); }
	const meta = entry['peerDependenciesMeta'];
	if (meta !== undefined) {
		if (!isRecord(meta)) { refuseEntry(LOCK, String(meta)); }
		out['peerDependenciesMeta'] = Object.fromEntries(Object.entries(meta).map(([name, value]) => {
			checkName(LOCK, name);
			return [name, { optional: isRecord(value) && value['optional'] === true }];
		}));
	}
	keep(out, 'bundleDependencies', names(entry['bundleDependencies']));
	keep(out, 'bundledDependencies', names(entry['bundledDependencies']));
	keep(out, 'workspaces', workspacePatterns(entry['workspaces']));
	return out;
}

/** The older `dependencies` shape: entries keyed by name, nested. */
function dependencyTree(dependencies: unknown): Record<string, unknown> | undefined {
	if (dependencies === undefined) { return undefined; }
	if (!isRecord(dependencies)) { refuseEntry(LOCK, 'dependencies'); }
	return Object.fromEntries(Object.entries(dependencies).map(([name, entry]) => {
		checkName(LOCK, name);
		if (!isRecord(entry)) { refuseEntry(LOCK, name); }
		const out = commonFields(entry);
		keep(out, 'requires', checkDependencyTable(LOCK, entry['requires']));
		keep(out, 'dependencies', dependencyTree(entry['dependencies']));
		return [name, out];
	}));
}

/** The lockfile npm is given: every name and path checked, nothing else carried. */
function checkedLockfile(lock: Record<string, unknown>): Record<string, unknown> {
	const out: Record<string, unknown> = {};
	keep(out, 'name', checkOwnName(LOCK, lock['name']));
	if (lock['version'] !== undefined) { out['version'] = checkSpec(LOCK, lock['version']); }
	if (typeof lock['lockfileVersion'] === 'number') { out['lockfileVersion'] = lock['lockfileVersion']; }
	if (typeof lock['requires'] === 'boolean') { out['requires'] = lock['requires']; }
	const packages = lock['packages'];
	if (packages !== undefined) {
		if (!isRecord(packages)) { refuseEntry(LOCK, 'packages'); }
		out['packages'] = Object.fromEntries(Object.entries(packages).map(([key, entry]) => [key, packageEntry(key, entry)]));
	}
	keep(out, 'dependencies', dependencyTree(lock['dependencies']));
	return out;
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
	readFileSync(file, 'utf8').replace(/^\uFEFF/, '').split(/\r\n|\r|\n/).forEach((raw, index) => {
		const line = raw.trim();
		const number = index + 1;
		if (line === '' || line.startsWith(';') || line.startsWith('#')) { return; }
		if (line.startsWith('[')) { refuse(number, 'is a section header'); }
		// A quoted key may spell any setting name: it is read as the ini reader reads it, and only a registry
		// setting (or one that cannot be read) stops the project; any other is not the audit's business.
		if (line.startsWith('"') || line.startsWith('\'')) {
			const name = quotedSettingName(line);
			if (name === null || isRegistrySettingName(name)) { refuse(number, 'has a quoted setting name that is, or may be, a registry setting'); }
			return;
		}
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
	if (manifest['version'] !== undefined) { checkSpec('package.json', manifest['version']); }
	for (const table of DEPENDENCY_TABLES) { checkDependencyTable('package.json', manifest[table]); }
	checkOverrides(manifest['overrides']);
	const checked = checkedLockfile(lock);
	const registries = registryLines(manifestDir);

	const reduced: Record<string, unknown> = {};
	for (const key of ['name', 'version', ...DEPENDENCY_TABLES, 'overrides']) {
		if (manifest[key] !== undefined) { reduced[key] = manifest[key]; }
	}
	write(dir, 'package.json', `${JSON.stringify(reduced, null, 2)}\n`);
	write(dir, 'package-lock.json', `${JSON.stringify(checked, null, 2)}\n`);
	if (registries.length > 0) { write(dir, '.npmrc', `${registries.join('\n')}\n`); }
	return { unresolvedDependencies: [] };
}

// --- python and cargo ------------------------------------------------------------

function fillPython(dir: string, manager: 'pip' | 'pipenv' | 'poetry', manifestDir: string, requirements?: RequirementsSnapshot): Filled {
	if (manager === 'pip' && !existsSync(join(manifestDir, 'requirements.txt'))) {
		throw new Refusal('no requirements.txt in this directory');
	}
	let exported;
	try {
		exported = manager === 'pip' ? generatePipRequirementsExport(manifestDir, dir, requirements) : generateLockfileExport(manager, manifestDir, dir);
	} catch (err) {
		const source = manager === 'pip' ? 'its requirements files' : 'its lockfile';
		throw new Refusal(`could not generate requirementsPath from ${source} (${shownRepositoryText(err instanceof Error ? err.message : String(err))})`);
	}
	if (exported.includedNames.size === 0) {
		throw new Refusal(exported.refusal ?? 'no exact pin to audit', exported.unresolvedDependencies);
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
export function buildAuditWorkspace(repoPath: string, manager: AuditableManager, manifestDir: string, parentDir: string = PATHS.tmp, requirements?: RequirementsSnapshot): AuditWorkspaceResult {
	const refused = (reason: string, unresolvedDependencies: readonly string[] = []): AuditWorkspaceResult => ({ ok: false, reason, unresolvedDependencies });
	const inside = 'the audit folder would lie inside the reviewed repository';
	let dir: string;
	let created: string | undefined;
	try {
		if (isInsideRepo(parentDir, repoPath)) { return refused(inside); }
		mkdirSync(parentDir, { recursive: true });
		created = mkdtempSync(join(parentDir, 'security-audit-'));
		dir = created;
		chmodSync(dir, 0o700);
	} catch (err) {
		// A folder that was made but could not be secured is not left behind.
		if (created !== undefined) { remove(created); }
		return refused(`the audit folder could not be created (${err instanceof Error ? err.message : String(err)})`);
	}
	try {
		if (isInsideRepo(dir, repoPath)) { throw new Refusal(inside); }
		const filled = manager === 'npm' ? fillNpm(dir, manifestDir)
			: manager === 'cargo' ? fillCargo(dir, manifestDir)
			: fillPython(dir, manager, manifestDir, requirements);
		return { ok: true, workspace: { dir, ...filled, remove: () => remove(dir) } };
	} catch (err) {
		remove(dir);
		if (err instanceof Refusal) { return refused(err.message, err.unresolvedDependencies); }
		return refused(`the audit folder could not be filled (${shownRepositoryText(err instanceof Error ? err.message : String(err))})`);
	}
}
