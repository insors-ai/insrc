/*---------------------------------------------------------------------------------------------
 *  Copyright (c) Procix Software India. All rights reserved.
 *  Licensed under the MIT License. See License.txt in the project root for license information.
 *--------------------------------------------------------------------------------------------*/

/**
 * Dependency-advisory collection (sc2), Epic add-dedicated-security-reviews, s2.
 *
 * A standalone orchestration module OUTSIDE src/workflow/review-round/ (HLD
 * decision 8.2, a2): review-round stays generic; this module owns the
 * dependency-advisory pass and populates review-round's existing
 * SecurityFinding/EvidenceProvider shapes without redefining them.
 */

import { existsSync, lstatSync, readdirSync, readFileSync } from 'node:fs';
import { dirname, join, relative, resolve } from 'node:path';

import type { Manager } from '../../daemon/tools/builtins/pkg/index.js';
import type { ReviewTargets } from '../artifact-core/types.js';

// ---------------------------------------------------------------------------
// enumerateManagers (s2/t2)
// ---------------------------------------------------------------------------

/** One manager's manifest/lockfile found in a given directory. */
export interface ManagerLocation {
	readonly manager:     Manager;
	readonly manifestDir: string;
}

/** A directory where two or more managers of the SAME family (js: npm/pnpm/yarn;
 *  python: pip/pipenv/poetry) were found -- enumerateManagers never silently
 *  picks one. */
export interface ManagerAmbiguity {
	readonly directory: string;
	readonly managers:  readonly Manager[];
}

export interface ManagerEnumeration {
	readonly managers:   readonly ManagerLocation[];
	readonly ambiguities: readonly ManagerAmbiguity[];
}

/** Manager families: two or more detected in the SAME directory is an
 *  unresolved ambiguity, never resolved by precedence. */
const FAMILIES: ReadonlyArray<readonly Manager[]> = [
	['npm', 'pnpm', 'yarn'],
	['pip', 'pipenv', 'poetry'],
	['go'],
	['cargo'],
];

/** The file(s) that, on their own, identify a manager's manifest/lockfile in a
 *  directory -- mirrors src/daemon/tools/builtins/pkg/index.ts's own
 *  detectManager pairs, but every manager is checked independently (no
 *  first-match precedence) so two managers present together are never hidden. */
const MANIFEST_FILES: ReadonlyArray<readonly [string, Manager]> = [
	['pnpm-lock.yaml', 'pnpm'],
	['yarn.lock', 'yarn'],
	['package-lock.json', 'npm'],
	['poetry.lock', 'poetry'],
	['Pipfile.lock', 'pipenv'],
	['go.sum', 'go'],
	['Cargo.lock', 'cargo'],
];
/** A bare manifest with no lockfile still identifies its manager, checked only
 *  when no lockfile already did (so e.g. package.json does not also register
 *  as a second npm hit alongside package-lock.json). */
const BARE_MANIFEST_FILES: ReadonlyArray<readonly [string, Manager]> = [
	['package.json', 'npm'],
	['requirements.txt', 'pip'],
	['pyproject.toml', 'pip'],
	['go.mod', 'go'],
	['Cargo.toml', 'cargo'],
];

/** Directories never descended into: build/dependency output that would only
 *  ever yield spurious, out-of-scope manifests. */
const SKIP_DIRS = new Set(['node_modules', '.git', 'dist', 'build', 'target', '__pycache__', '.venv', 'venv']);

function managersInDir(dir: string, entries: readonly string[]): Manager[] {
	const found = new Set<Manager>();
	for (const [file, manager] of MANIFEST_FILES) {
		if (entries.includes(file)) { found.add(manager); }
	}
	const foundFamilies = new Set([...found].map(manager => familyOf(manager).join(',')));
	for (const [file, manager] of BARE_MANIFEST_FILES) {
		// A bare manifest (package.json, requirements.txt, ...) only adds its
		// manager when no manager of that SAME FAMILY was already identified
		// by a lockfile -- package.json is pnpm's own companion manifest, not
		// independent evidence of npm, once pnpm-lock.yaml already identified
		// the project as pnpm (and likewise for yarn.lock+package.json,
		// poetry.lock+pyproject.toml, Pipfile.lock+requirements.txt, ...).
		if (entries.includes(file) && !foundFamilies.has(familyOf(manager).join(','))) { found.add(manager); }
	}
	return [...found];
}

function familyOf(manager: Manager): readonly Manager[] {
	return FAMILIES.find(f => f.includes(manager)) ?? [manager];
}

/**
 * Walks repoPath to find every manager's manifest/lockfile. `targets` is
 * accepted for API symmetry with computeContentIdentity/collectDependencyAdvisories
 * (sc2's other functions all take the same (repoPath, targets) pair); enumeration
 * itself is a plain filesystem discovery pass over repoPath, not scoped by targets.
 *
 * Two managers of the SAME family found in one directory are never resolved by
 * precedence: that directory's family is recorded as an ambiguity instead of a
 * ManagerLocation.
 */
export function enumerateManagers(repoPath: string, _targets: ReviewTargets): ManagerEnumeration {
	const managers: ManagerLocation[] = [];
	const ambiguities: ManagerAmbiguity[] = [];

	const walk = (dir: string): void => {
		let entries: import('node:fs').Dirent[];
		try {
			entries = readdirSync(dir, { withFileTypes: true });
		} catch {
			return;
		}
		const fileNames = entries.filter(e => e.isFile()).map(e => e.name);
		const detected = managersInDir(dir, fileNames);
		const byFamily = new Map<readonly Manager[], Manager[]>();
		for (const manager of detected) {
			const family = familyOf(manager);
			const list = byFamily.get(family) ?? [];
			list.push(manager);
			byFamily.set(family, list);
		}
		for (const [, familyManagers] of byFamily) {
			if (familyManagers.length > 1) {
				ambiguities.push({ directory: dir, managers: familyManagers });
			} else {
				managers.push({ manager: familyManagers[0] as Manager, manifestDir: dir });
			}
		}
		for (const entry of entries) {
			if (!entry.isDirectory() || SKIP_DIRS.has(entry.name)) { continue; }
			walk(join(dir, entry.name));
		}
	};

	walk(repoPath);
	return { managers, ambiguities };
}

// ---------------------------------------------------------------------------
// verifyManagerClosureCoverage (s2/t4)
// ---------------------------------------------------------------------------

export type ClosureCoverage =
	| { readonly covered: true; readonly requirements?: RequirementsSnapshot }
	| { readonly covered: false; readonly missing: readonly string[] };

/** The lines of a requirements file as pip reads them: a line ending in a trailing
 *  '\' is joined with the physical line that follows it -- a '-r' directive split
 *  that way names one reference, not a path ending in '\'. */
export function requirementsLogicalLines(content: string): string[] {
	// pip ends a line at every separator Python's splitlines knows, not only at '\n', and drops a leading byte order mark.
	return content.replace(/^\uFEFF/, '').split(/\r\n|[\n\r\v\f\x1c-\x1e\x85\u2028\u2029]/).reduce<string[]>((lines, raw) => {
		const prev = lines.at(-1);
		// pip does not continue a comment line: whatever follows it stands alone.
		if (prev !== undefined && prev.endsWith('\\') && !/^\s*#/.test(prev)) {
			lines[lines.length - 1] = prev.slice(0, -1) + raw;
		} else {
			lines.push(raw);
		}
		return lines;
	}, []);
}

/** The words of a requirements line as pip reads them (it splits the line as a shell does):
 *  quotes group and are dropped, a backslash takes the next character, a comment
 *  ('#' at the start or after a space) ends the line. */
export function requirementsWords(line: string): string[] {
	const words: string[] = [];
	let word: string | undefined;
	let quote: string | undefined;
	for (let i = 0; i < line.length; i += 1) {
		const ch = line[i]!;
		if (quote !== undefined) {
			// Inside double quotes a backslash takes only a quote or a backslash (as Python's shlex does);
			// inside single quotes it takes nothing.
			if (ch === '\\' && quote === '"' && (line[i + 1] === '"' || line[i + 1] === '\\')) {
				word += line[i + 1]!;
				i += 1;
			} else if (ch === quote) {
				quote = undefined;
			} else {
				word += ch;
			}
		} else if (ch === '"' || ch === '\'') {
			quote = ch;
			word ??= '';
		} else if (ch === '\\' && i + 1 < line.length) {
			word = (word ?? '') + line[i + 1]!;
			i += 1;
		} else if (' \t\r\n'.includes(ch)) {
			// Only these four separate words, as in Python's shlex: a no-break space or any other
			// space character stays inside the word.
			if (word !== undefined) { words.push(word); word = undefined; }
		} else if (ch === '#' && word === undefined) {
			break;
		} else {
			word = (word ?? '') + ch;
		}
	}
	if (word !== undefined) { words.push(word); }
	return words;
}

/** Every file a requirements line includes ('-r') or constrains with ('-c'), wherever on the line the
 *  option stands: pip's option parser reads each word, takes the value glued on ('-rfile'), after '='
 *  or as the next word, and accepts any unambiguous start of a long name ('--constr'). A start that is
 *  also another option's makes pip fail, so reading it as an include costs nothing. */
export function requirementsReferences(line: string): { readonly kind: 'requirement' | 'constraint'; readonly path: string }[] {
	const words = requirementsWords(line);
	const found: { kind: 'requirement' | 'constraint'; path: string }[] = [];
	for (let i = 0; i < words.length; i += 1) {
		const word = words[i]!;
		let kind: 'requirement' | 'constraint' | undefined;
		let path: string | undefined;
		if (/^-[rc]/.test(word)) {
			kind = word[1] === 'c' ? 'constraint' : 'requirement';
			path = word.length > 2 ? word.slice(2) : words[i + 1];
			if (word.length === 2) { i += 1; }
		} else if (word.startsWith('--') && word.length > 2) {
			const equals = word.indexOf('=');
			const name = equals < 0 ? word : word.slice(0, equals);
			const long = (['--requirement', '--constraint'] as const).find(full => name.length > 2 && full.startsWith(name));
			if (long === undefined) { continue; }
			kind = long === '--constraint' ? 'constraint' : 'requirement';
			path = equals < 0 ? words[i + 1] : word.slice(equals + 1);
			if (equals < 0) { i += 1; }
		}
		if (kind !== undefined && path !== undefined && path.length > 0) { found.push({ kind, path }); }
	}
	return found;
}

/** The names of the options on a line other than the include and constraint options and their values. */
export function otherOptionNames(line: string): string[] {
	const words = requirementsWords(line);
	const names: string[] = [];
	for (let i = 0; i < words.length; i += 1) {
		const word = words[i]!;
		if (/^-[rc]/.test(word)) { if (word.length === 2) { i += 1; } continue; }
		if (word.startsWith('--') && word.length > 2) {
			const equals = word.indexOf('=');
			const name = equals < 0 ? word : word.slice(0, equals);
			if ((['--requirement', '--constraint'] as const).some(full => name.length > 2 && full.startsWith(name))) {
				if (equals < 0) { i += 1; }
				continue;
			}
			names.push(name);
		} else if (word.startsWith('-') && word.length > 1) {
			names.push(word.slice(0, 2));
		}
	}
	return names;
}

/** The first file a requirements line names (see requirementsReferences). */
export function requirementsReference(line: string): { readonly kind: 'requirement' | 'constraint'; readonly path: string } | undefined {
	return requirementsReferences(line)[0];
}

/** Where pip ends a physical line: more than '\n' (the form its own reader splits on). */
const PHYSICAL_LINE_END = /\r\n|[\n\r\v\f\x1c-\x1e\x85\u2028\u2029]/;

/** The physical lines of a requirements file (no joining of continuations, comments included). */
export function requirementsPhysicalLines(content: string): string[] {
	return content.replace(/^\uFEFF/, '').split(PHYSICAL_LINE_END);
}

/**
 * The requirements files a manifest names, read ONCE: the root file and every file reachable from
 * it with '-r' or '-c', as pip reads the directives (continued lines joined). The source scan reads the
 * physical lines too, but only to look for package sources: it follows no file the walk did not reach. A file is read only when it is admitted
 * (a review target, when `admitted` is given) and a plain file; any other stays in `reached` so
 * coverage reports it, is never read and never followed. Everything that later needs a file's text
 * (the source scan, the pin export) takes it from `files`, never from the path again.
 */
export interface RequirementsSnapshot {
	/** The text of each file that was read, by resolved path. */
	readonly files: ReadonlyMap<string, string>;
	/** Every file the walk reached, root first, whether or not it was read. */
	readonly reached: readonly string[];
	/** Reached files that exist but are not plain files (a link, a pipe, a folder): never read. */
	readonly notPlain: ReadonlySet<string>;
}

export function readRequirementsSnapshot(root: string, admitted?: ReadonlySet<string>): RequirementsSnapshot {
	const files = new Map<string, string>();
	const reached: string[] = [];
	const notPlain = new Set<string>();
	const walk = (file: string): void => {
		if (reached.includes(file)) { return; }
		reached.push(file);
		if (admitted !== undefined && !admitted.has(file)) { return; }
		let content: string;
		try {
			if (!lstatSync(file).isFile()) {
				notPlain.add(file);
				return;
			}
			content = readFileSync(file, 'utf8');
		} catch {
			return;
		}
		files.set(file, content);
		// Files are followed from the merged (logical) directives only, as pip reads them: a physical fragment of a
		// continued line (`-r more.txt \`) is no directive of its own and must not name a path of its own.
		for (const line of requirementsLogicalLines(content)) {
			for (const reference of requirementsReferences(line)) { walk(resolve(dirname(file), reference.path)); }
		}
	};
	walk(resolve(root));
	return { files, reached, notPlain };
}

/** The only directory never part of a go module's required-input closure:
 *  VCS metadata, which the go build never reads. Deliberately NOT 'vendor'
 *  (a vendored dependency IS compiled by `go build` when present -- excluding
 *  it would under-report the closure the same way an extension allowlist
 *  did) and NOT src/daemon/tools/builtins/pkg's or this module's own
 *  enumerateManagers SKIP_DIRS (build/dist/target are JS/Rust output-directory
 *  conventions, not reserved names in Go). */
const GO_CLOSURE_SKIP_DIRS = new Set(['.git']);

/**
 * A go module's full source tree under manifestDir: EVERY regular file,
 * recursively, except .git/vendor. Deliberately not an extension allowlist
 * (.go/.s/.c/.h/... can never be exhaustive -- Go/cgo also link .S, .cc,
 * .m, .f90 and others; go:embed can name any file at all) -- any such list
 * is always one more real extension away from an incomplete closure. A full
 * walk also trivially includes every //go:embed-referenced file: Go itself
 * forbids an embed pattern from reaching outside the package's own directory
 * ('..' and a leading '/' are rejected), so an embedded file is always
 * already somewhere under manifestDir.
 */
function resolveGoClosure(manifestDir: string): string[] {
	const files: string[] = [];
	const walk = (dir: string): void => {
		let entries: import('node:fs').Dirent[];
		try {
			entries = readdirSync(dir, { withFileTypes: true });
		} catch {
			return;
		}
		for (const entry of entries) {
			if (entry.isDirectory()) {
				if (!GO_CLOSURE_SKIP_DIRS.has(entry.name)) { walk(join(dir, entry.name)); }
				continue;
			}
			files.push(join(dir, entry.name));
		}
	};
	walk(manifestDir);
	return files;
}

const DEFAULT_CLOSURE_FILES: Partial<Record<Manager, readonly string[]>> = {
	npm:   ['package.json', 'package-lock.json'],
	pnpm:  ['package.json', 'pnpm-lock.yaml'],
	yarn:  ['package.json', 'yarn.lock'],
	cargo: ['Cargo.toml', 'Cargo.lock'],
};

/** This manager's own required-input closure, re-resolved fresh (never cached)
 *  on every call: nested -r/-c references for pip-family, the full source
 *  tree for go, the manifest+lockfile pair for the rest.
 *
 *  Only the GUESSED default names (npm/pnpm/yarn/cargo's own manifest+lockfile
 *  pair, which this function does not know for certain both exist) are
 *  filtered by existsSync. pip/go's own closures are actually DISCOVERED (a
 *  real -r/-c reference the manifest names, or a file readdirSync found) --
 *  filtering those by existence would silently drop a genuinely-referenced
 *  but missing file from the closure instead of correctly reporting it as
 *  missing from targets.entries. */
function resolveClosure(manager: Manager, manifestDir: string, scoped: ReadonlySet<string>): { files: string[]; notPlain: ReadonlySet<string>; requirements?: RequirementsSnapshot } {
	const plain = (files: string[]): { files: string[]; notPlain: ReadonlySet<string> } => ({ files, notPlain: new Set() });
	if (manager === 'go') { return plain(resolveGoClosure(manifestDir)); }
	if (manager === 'pip') {
		const requirements = readRequirementsSnapshot(join(manifestDir, 'requirements.txt'), scoped);
		return { files: [...requirements.reached], notPlain: requirements.notPlain, requirements };
	}
	if (manager === 'pipenv') { return plain([join(manifestDir, 'Pipfile.lock')]); }
	if (manager === 'poetry') { return plain([join(manifestDir, 'poetry.lock')]); }
	return plain((DEFAULT_CLOSURE_FILES[manager] ?? []).map(name => join(manifestDir, name)).filter(existsSync));
}

/**
 * Re-resolves `manager`'s required-input closure AT THE TIME OF THE CALL (not
 * a cached result) and checks whether every file currently in it is present
 * in targets.entries. Never mutates targets.entries, manifestDir or any other
 * input -- purely a read-only coverage check.
 */
export async function verifyManagerClosureCoverage(repoPath: string, targets: ReviewTargets, manager: Manager, manifestDir: string): Promise<ClosureCoverage> {
	const scoped = new Set(targets.entries.map(e => resolve(repoPath, e.path)));
	const closure = resolveClosure(manager, manifestDir, scoped);
	const missing = closure.files.filter(f => closure.notPlain.has(f) || !scoped.has(resolve(f))).map(f => relative(repoPath, f));
	return missing.length === 0
		? { covered: true, ...(closure.requirements !== undefined ? { requirements: closure.requirements } : {}) }
		: { covered: false, missing };
}
