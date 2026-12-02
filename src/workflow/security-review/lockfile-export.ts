/*---------------------------------------------------------------------------------------------
 *  Copyright (c) Procix Software India. All rights reserved.
 *  Licensed under the MIT License. See License.txt in the project root for license information.
 *--------------------------------------------------------------------------------------------*/

/**
 * Lockfile export (s2/t5), Epic add-dedicated-security-reviews.
 *
 * For pipenv/poetry, generates a requirementsPath from Pipfile.lock/poetry.lock
 * containing only plain-PyPI-sourced, faithfully-representable entries -- a
 * git/path/url-sourced (or otherwise non-default-source) entry is excluded and
 * recorded as a non-standard-source gap. For plain pip, the same kind of file is
 * generated from requirements.txt and the files it includes with -r.
 *
 * pip treats a requirements line as an instruction: a local path or address is
 * built (running its code) and an option redirects where packages come from. The
 * repository under review writes these files, so a generated file holds ONLY
 * lines this module composed from a checked name and a checked exact version
 * (ISSUE-4070496962fd438d); everything else is recorded, never passed on.
 */

import { readFileSync, writeFileSync } from 'node:fs';
import { basename, dirname, join, relative, resolve } from 'node:path';

import { otherOptionNames, requirementsLogicalLines, requirementsReferences, requirementsWords } from './dependency-advisories.js';

export interface LockfileExportResult {
	readonly requirementsPath: string;
	readonly unresolvedDependencies: readonly string[];
	/** Exactly the package names actually written into requirementsPath,
	 *  PEP-503-normalized (see normalizePythonPackageName) -- lets a caller
	 *  reject/quarantine a pkg_audit response that names a package NOT in
	 *  this set (e.g. a package excluded here, but somehow still returned
	 *  by pip-audit) instead of accepting it as evidence, WITHOUT a false
	 *  rejection merely because pip-audit returned the same package under a
	 *  differently-spelled (but equivalent) name. */
	readonly includedNames: ReadonlySet<string>;
	/** Why nothing was exported although the file pins versions. */
	readonly refusal?: string | undefined;
}

/** A PEP 508 distribution name. */
const NAME = '[A-Za-z0-9](?:[A-Za-z0-9._-]*[A-Za-z0-9])?';
const NAME_ONLY = /^[A-Za-z0-9](?:[A-Za-z0-9._-]*[A-Za-z0-9])?$/;
/** One exact version: starts with a digit (after an optional 'v') and holds only
 *  the characters PEP 440 uses -- no space, wildcard, marker, path or address. */
const VERSION_ONLY = /^v?[0-9](?:[0-9A-Za-z.+!_-]*[0-9A-Za-z])?$/;
/** A Pipfile.lock version exactly as pipenv writes it: no space or line break anywhere. */
const PIPENV_PIN = /^==(v?[0-9](?:[0-9A-Za-z.+!_-]*[0-9A-Za-z])?)$/;
/** A plain requirement pinning one exact version: name, optional extras, '==', version. */
const PIP_PIN = /^([A-Za-z0-9](?:[A-Za-z0-9._-]*[A-Za-z0-9])?)\s*(?:\[[A-Za-z0-9._, -]*\])?\s*==\s*(v?[0-9](?:[0-9A-Za-z.+!_-]*[0-9A-Za-z])?)$/;
const MAX_SHOWN = 80;

/** Repository text as it may appear in a note: one line, shortened, with the
 *  user part and query of any address removed. */
export function shownRepositoryText(text: string): string {
	const flat = text.replace(/[\s\p{Cc}]+/gu, ' ').replace(/\/\/[^/\s'"]*@/g, '//***@').replace(/\?[^\s'"]*/g, '?***').trim();
	return flat.length > MAX_SHOWN ? `${flat.slice(0, MAX_SHOWN)}...` : flat;
}

/** Writes the checked pins, one per line, into a new requirements.txt in `outDir`. */
function writePins(outDir: string, pins: readonly { readonly name: string; readonly version: string }[], unresolvedDependencies: readonly string[]): LockfileExportResult {
	const requirementsPath = join(outDir, 'requirements.txt');
	// 'wx': never write through a file or link already standing there.
	writeFileSync(requirementsPath, pins.map(p => `${p.name}==${p.version}\n`).join(''), { flag: 'wx' });
	return { requirementsPath, unresolvedDependencies, includedNames: new Set(pins.map(p => normalizePythonPackageName(p.name))) };
}

/** PEP 503's own name-normalization rule (the one pip/PyPI/pip-audit
 *  themselves use to decide two spellings name the SAME package): runs of
 *  '-', '_', '.' collapse to a single '-', compared case-insensitively. So
 *  'typing_extensions', 'typing.extensions' and 'Typing-Extensions' are all
 *  the same package as 'typing-extensions'. Comparing raw, un-normalized
 *  names would treat equivalent spellings as different packages. */
export function normalizePythonPackageName(name: string): string {
	return name.toLowerCase().replace(/[-_.]+/g, '-');
}

interface PoetryPackage {
	readonly name: string;
	readonly version: string;
	readonly excluded: boolean;
	readonly excludedReason: string;
}

/** Strips a trailing TOML comment (from the first unquoted '#' onward) --
 *  '#' inside a '...' or "..." string is not a comment marker. */
function stripTomlComment(line: string): string {
	let quote: '"' | '\'' | undefined;
	for (let i = 0; i < line.length; i += 1) {
		const ch = line[i];
		if (quote !== undefined) {
			if (ch === quote) { quote = undefined; }
			continue;
		}
		if (ch === '"' || ch === '\'') { quote = ch; continue; }
		if (ch === '#') { return line.slice(0, i); }
	}
	return line;
}

/** The delimiter of a TOML multi-line string. */
type TomlStringDelimiter = '"""' | "'''";

/** The delimiter of the multi-line string still open after `line`, which was read
 *  starting inside `open` (undefined: outside any string). Quotes inside a comment
 *  or a one-line string open nothing. */
function openTomlStringAfter(line: string, open: TomlStringDelimiter | undefined): TomlStringDelimiter | undefined {
	let i = 0;
	while (i < line.length) {
		const ch = line[i];
		if (open !== undefined) {
			if (ch === '\\' && open === '"""') { i += 2; continue; }
			if (line.startsWith(open, i)) {
				// A closing run may hold one or two quotes of the content before the delimiter.
				while (line[i] === open[0]) { i += 1; }
				open = undefined;
				continue;
			}
			i += 1;
			continue;
		}
		if (ch === '#') { return undefined; }
		if (ch !== '"' && ch !== '\'') { i += 1; continue; }
		const triple = ch === '"' ? '"""' : "'''";
		if (line.startsWith(triple, i)) { open = triple; i += 3; continue; }
		i += 1;
		while (i < line.length && line[i] !== ch) { i += ch === '"' && line[i] === '\\' ? 2 : 1; }
		i += 1;
	}
	return open;
}

/** poetry.lock's own regular, bounded shape: repeated `[[package]]` blocks each
 *  with `name`/`version` keys, optionally followed by a `[package.source]`
 *  sub-table (or an inline `source = { ... }` table on the block itself) when
 *  the package did not come from the default PyPI index. Not a general TOML
 *  parser -- scoped to exactly this file's known structure. */
function parsePoetryLock(content: string): PoetryPackage[] {
	const packages: PoetryPackage[] = [];
	let current: { name?: string; version?: string; excluded: boolean; excludedReason: string } | undefined;
	let inSourceSection = false;
	// A package's own name and version stand before its first sub-table; a key of
	// the same name inside one (a dependency called 'name', say) is not the package's.
	let inSubTable = false;
	let openString: TomlStringDelimiter | undefined;

	const flush = (): void => {
		if (current === undefined) { return; }
		const complete = current.name !== undefined && current.version !== undefined;
		packages.push({
			name: current.name ?? '(unnamed package)', version: current.version ?? '',
			excluded: current.excluded || !complete,
			excludedReason: current.excluded ? current.excludedReason : complete ? '' : 'no readable name and version',
		});
	};
	const exclude = (reason: string): void => {
		if (current !== undefined && !current.excluded) { current.excluded = true; current.excludedReason = reason; }
	};

	for (const rawLine of content.split('\n')) {
		const startedInString = openString !== undefined;
		openString = openTomlStringAfter(rawLine, openString);
		// A line inside a multi-line string is that string's content, never a key.
		if (startedInString) { continue; }
		const line = stripTomlComment(rawLine).trim();
		if (openString !== undefined) {
			if (!inSubTable && /^(?:name|version)\s*=/.test(line)) { exclude('name or version is not a one-line string'); }
			continue;
		}
		if (line === '[[package]]') {
			flush();
			current = { excluded: false, excludedReason: '' };
			inSourceSection = false;
			inSubTable = false;
			continue;
		}
		if (current === undefined) { continue; }
		if (line === '[package.source]') {
			inSourceSection = true;
			inSubTable = true;
			continue;
		}
		if (line.startsWith('[')) {
			inSourceSection = false;
			inSubTable = true;
			continue;
		}
		// TOML allows a basic string in either "double" or 'single' quotes --
		// a [package.source]/inline source table using either must still be
		// recognized as naming a source type.
		if (inSourceSection) {
			if (/^type\s*=\s*['"]/.test(line)) { exclude('non-standard source (not plain PyPI)'); }
			continue;
		}
		if (inSubTable) { continue; }
		if (/^source\s*=\s*\{/.test(line) && /type\s*=\s*['"]/.test(line)) {
			exclude('non-standard source (not plain PyPI)');
			continue;
		}
		// A 'markers' key (poetry's environment-marker condition on the
		// package) means a bare 'name==version' line would drop the
		// condition the lock recorded it under -- not faithfully
		// representable in plain requirements.txt syntax.
		if (/^markers\s*=\s*['"]/.test(line)) {
			exclude('environment-marker-conditional, not faithfully representable as a plain pin');
			continue;
		}
		const m = /^(\w[\w.-]*)\s*=\s*(?:"((?:[^"\\]|\\.)*)"|'([^']*)')/.exec(line);
		const value = m?.[2] ?? m?.[3];
		if (value === undefined) { continue; }
		if (m?.[1] === 'name') { current.name = value; }
		else if (m?.[1] === 'version') { current.version = value; }
	}
	// Everything after an unclosed string was skipped, so the list would be partial.
	if (openString !== undefined) { throw new Error('poetry.lock holds a multi-line string that is never closed'); }
	flush();
	return packages;
}

interface PipenvPackage {
	readonly name: string;
	readonly spec: string | undefined;
	readonly excluded: boolean;
	readonly excludedReason: string;
}

/** A Pipfile.lock-named index is the default PyPI source -- not a private
 *  one -- when `_meta.sources` resolves that name to the standard PyPI
 *  simple-index URL. Pipenv writes an explicit `index: "pypi"` on an
 *  ordinary entry whenever the Pipfile names its source at all (a common,
 *  normal shape -- not evidence of a private index on its own); only a name
 *  resolving to a DIFFERENT url is actually non-default. */
function resolvePypiSourceNames(data: Record<string, unknown>): ReadonlySet<string> {
	const names = new Set<string>();
	const meta = isRecord(data._meta) ? data._meta : undefined;
	const sources = Array.isArray(meta?.sources) ? meta.sources : [];
	for (const source of sources) {
		if (!isRecord(source) || typeof source.name !== 'string' || typeof source.url !== 'string') { continue; }
		if (/^https?:\/\/pypi\.org\/simple\/?$/i.test(source.url.trim())) { names.add(source.name); }
	}
	return names;
}

function isRecord(v: unknown): v is Record<string, unknown> {
	return typeof v === 'object' && v !== null;
}

/** Whether `_meta.sources` names any index other than PyPI: an entry that does
 *  not say which index it came from may then have come from that one. */
function namesForeignSource(data: Record<string, unknown>): boolean {
	const meta = isRecord(data._meta) ? data._meta : undefined;
	const sources = Array.isArray(meta?.sources) ? meta.sources : [];
	return sources.some(source => !isRecord(source) || typeof source.url !== 'string' || !/^https?:\/\/pypi\.org\/simple\/?$/i.test(source.url.trim()));
}

/** Pipfile.lock is plain JSON -- no custom parsing needed. An entry carrying
 *  'git' / 'path' / 'file' / 'url' is a non-default source regardless of
 *  whether it also carries a 'version'; an 'index' key names a secondary
 *  (private) package index UNLESS it resolves, via `_meta.sources`, to the
 *  standard PyPI url; a 'markers' key (an environment-marker condition) is
 *  not faithfully representable as a bare pin either. */
function parsePipfileLock(content: string): PipenvPackage[] {
	const data = JSON.parse(content) as Record<string, unknown>;
	const pypiSourceNames = resolvePypiSourceNames(data);
	const foreignSource = namesForeignSource(data);
	const packages: PipenvPackage[] = [];
	for (const section of ['default', 'develop']) {
		const group = data[section];
		if (group === null || typeof group !== 'object') { continue; }
		for (const [name, raw] of Object.entries(group as Record<string, unknown>)) {
			if (raw === null || typeof raw !== 'object') { continue; }
			const entry = raw as Record<string, unknown>;
			const spec = typeof entry.version === 'string' ? entry.version : undefined;
			let excluded = false;
			let excludedReason = '';
			if (typeof entry.git === 'string' || typeof entry.path === 'string' || typeof entry.file === 'string' || typeof entry.url === 'string') {
				excluded = true;
				excludedReason = 'non-standard source (not plain PyPI)';
			} else if (typeof entry.index === 'string' && !pypiSourceNames.has(entry.index)) {
				excluded = true;
				excludedReason = 'resolved from a secondary package index (not plain PyPI)';
			} else if (foreignSource && typeof entry.index !== 'string') {
				excluded = true;
				excludedReason = 'its package index is not stated and the lockfile names one other than PyPI';
			} else if (typeof entry.markers === 'string') {
				excluded = true;
				excludedReason = 'environment-marker-conditional, not faithfully representable as a plain pin';
			}
			packages.push({ name, spec, excluded, excludedReason });
		}
	}
	return packages;
}

/**
 * Writes `outDir`/requirements.txt from `manager`'s lockfile in manifestDir,
 * holding only plain-PyPI-sourced, exactly-locked entries whose name and version
 * have the allowed form. Every other entry is recorded in unresolvedDependencies
 * rather than silently dropped. `outDir` must lie outside the reviewed repository.
 */
export function generateLockfileExport(manager: 'pipenv' | 'poetry', manifestDir: string, outDir: string): LockfileExportResult {
	const lockFile = manager === 'poetry' ? join(manifestDir, 'poetry.lock') : join(manifestDir, 'Pipfile.lock');
	const content = readFileSync(lockFile, 'utf8');
	const pins: { name: string; version: string }[] = [];
	const unresolvedDependencies: string[] = [];
	const exclude = (name: string, reason: string): void => {
		unresolvedDependencies.push(`${shownRepositoryText(name)}: ${reason} -- excluded from generated requirements export`);
	};
	const add = (name: string, version: string | undefined): void => {
		if (!NAME_ONLY.test(name)) { exclude(name, 'not an allowed package name'); }
		else if (version === undefined || !VERSION_ONLY.test(version)) { exclude(name, 'not an exact version'); }
		else { pins.push({ name, version }); }
	};

	if (manager === 'poetry') {
		for (const pkg of parsePoetryLock(content)) {
			if (pkg.excluded) { exclude(pkg.name, pkg.excludedReason); } else { add(pkg.name, pkg.version); }
		}
	} else {
		for (const pkg of parsePipfileLock(content)) {
			if (pkg.excluded || pkg.spec === undefined) { exclude(pkg.name, pkg.excludedReason || 'non-standard source (not plain PyPI)'); }
			else { add(pkg.name, PIPENV_PIN.exec(pkg.spec)?.[1]); }
		}
	}

	const result = writePins(outDir, pins, unresolvedDependencies);
	// Nothing left because the packages come from other sources: say that, not that there was no pin.
	const sourceExcluded = unresolvedDependencies.some(note => /not plain PyPI|names? one other than PyPI/.test(note));
	return pins.length === 0 && sourceExcluded
		? { ...result, refusal: 'the lockfile takes its packages from a source other than PyPI, so a pinned name cannot be looked up there' }
		: result;
}

/** pip's options that say where packages come from ('--pypi-url' is its other
 *  name for '--index-url'). */
const SOURCE_OPTIONS = ['--index-url', '--extra-index-url', '--pypi-url', '--find-links', '--no-index'] as const;

/** Whether a requirements line takes packages from somewhere other than PyPI.
 *  Read as pip reads options: quotes dropped, a long name may be shortened, a
 *  value may be glued on. */
function namesOtherSource(line: string): boolean {
	const words = requirementsWords(line);
	return words.some((word, index) => {
		let option: string | undefined;
		let value: string | undefined;
		if (word.startsWith('--')) {
			const equals = word.indexOf('=');
			const name = equals < 0 ? word : word.slice(0, equals);
			option = name.length > 2 ? SOURCE_OPTIONS.find(full => full.startsWith(name)) : undefined;
			value = equals < 0 ? words[index + 1] : word.slice(equals + 1);
		} else if (/^-[if]/.test(word)) {
			option = word.startsWith('-i') ? '--index-url' : '--find-links';
			value = word.length > 2 ? word.slice(2) : words[index + 1];
		}
		if (option === undefined) { return false; }
		// Another folder of packages, or none of PyPI, whatever the value.
		if (option === '--find-links' || option === '--no-index') { return true; }
		return !/^https:\/\/pypi\.org\/simple\/?$/i.test(value ?? '');
	});
}

/** The entries of `root` and of every file it includes ('-r') or constrains with
 *  ('-c') that take packages from somewhere other than PyPI, or that name a file
 *  whose content cannot be read here but pip could fetch. */
function foreignSourceNotes(root: string, manifestDir: string): string[] {
	const notes: string[] = [];
	const seen = new Set<string>();
	const scan = (file: string, content: string): void => {
		seen.add(file);
		const shownFile = shownRepositoryText(relative(manifestDir, file) || basename(file));
		const note = (index: number, why: string): void => { notes.push(`${shownFile} entry ${index + 1}: ${why}`); };
		if (content.includes('\0')) { notes.push(`${shownFile}: is not plain text, so the sources it names cannot be read`); return; }
		// pip does not continue a comment line, and ends a line at more than '\n':
		// both readings are searched.
		const readings = [requirementsLogicalLines(content), content.replace(/^\uFEFF/, '').split(/\r\n|[\n\r\v\f\x1c-\x1e\x85\u2028\u2029]/)];
		for (const lines of readings) {
			lines.forEach((raw, index) => {
				const line = raw.replace(/(^|\s)#.*$/, '').trim();
				if (namesOtherSource(line)) { note(index, 'names a package source other than PyPI'); }
				// pip expands ${NAME} (capitals, digits and underscore) before it reads the line, from the environment
				// of whoever installs: an option or a path built that way is unknown here.
				if (/\$\{[A-Z0-9_]+\}/.test(line)) { note(index, 'uses an environment variable, so what the line names is unknown'); }
				for (const reference of requirementsReferences(line)) {
					const included = resolve(dirname(file), reference.path);
					if (seen.has(included)) { continue; }
					let text: string;
					try {
						text = readFileSync(included, 'utf8');
					} catch {
						// A file that cannot be read here may name any source: it is never taken as saying nothing.
						note(index, 'includes a file that cannot be read here, so its package sources are unknown');
						continue;
					}
					scan(included, text);
				}
			});
		}
	};
	scan(root, readFileSync(root, 'utf8'));
	return [...new Set(notes)];
}

/**
 * Writes `outDir`/requirements.txt from plain pip's requirements.txt in
 * manifestDir and every file it includes with -r, keeping exact pins only (extras,
 * hashes and trailing comments dropped). Ranges, markers, addresses, local paths,
 * options and editable entries are recorded, never written; a note says that
 * transitive dependencies were not resolved. A note names an entry by file, line
 * and package name only, so an address or credential in it is never repeated.
 * A name and version do not say which package is meant when any of the files
 * takes packages from somewhere other than PyPI: then no pin is written, each is
 * recorded, and `refusal` says why. Throws when requirements.txt itself cannot be
 * read.
 */
export function generatePipRequirementsExport(manifestDir: string, outDir: string): LockfileExportResult {
	const pins: { name: string; version: string }[] = [];
	const unresolvedDependencies: string[] = [];
	const seen = new Set<string>();

	const read = (file: string, content: string): void => {
		seen.add(file);
		const shownFile = shownRepositoryText(relative(manifestDir, file) || basename(file));
		requirementsLogicalLines(content).forEach((raw, index) => {
			const line = raw.replace(/(^|\s)#.*$/, '').trim();
			if (line.length === 0) { return; }
			const where = `${shownFile} entry ${index + 1}`;
			const includes = requirementsReferences(line).filter(reference => reference.kind === 'requirement');
			if (includes.length > 0) {
				// Other options on the same line are recorded like any other option.
				for (const option of otherOptionNames(line)) { unresolvedDependencies.push(`${where}: ${shownRepositoryText(option)} not applied -- not audited`); }
				// A constraint on the same line is not applied either; its file is only scanned for sources.
				if (requirementsReferences(line).some(reference => reference.kind === 'constraint')) { unresolvedDependencies.push(`${where}: -c not applied -- not audited`); }
				for (const reference of includes) {
					const included = resolve(dirname(file), reference.path);
					if (seen.has(included)) { continue; }
					let text: string;
					try {
						text = readFileSync(included, 'utf8');
					} catch {
						unresolvedDependencies.push(`${where}: the included file could not be read -- not audited`);
						continue;
					}
					read(included, text);
				}
				return;
			}
			if (line.startsWith('-')) {
				const option = /^(--?[A-Za-z][A-Za-z-]*)/.exec(line)?.[1] ?? 'an option';
				unresolvedDependencies.push(`${where}: ${shownRepositoryText(option)} not applied -- not audited`);
				return;
			}
			const requirement = line.replace(/\s--hash(?:=|\s+)\S+/g, '').trim();
			const pin = PIP_PIN.exec(requirement);
			if (pin?.[1] !== undefined && pin[2] !== undefined) {
				pins.push({ name: pin[1], version: pin[2] });
				return;
			}
			// A leading name is only a package name when a specifier, extras, marker or ' @ ' follows it.
			const name = new RegExp(`^(${NAME})(?=\\s*(?:$|[\\[<>=!~;]|@\\s))`).exec(requirement)?.[1];
			if (name === undefined) {
				unresolvedDependencies.push(`${where}: an address or local path -- not audited`);
				return;
			}
			const reason = requirement.includes(';') ? 'has an environment marker'
				: /^[^<>=!~]*@/.test(requirement) ? 'names an address'
				: 'version-uncertain';
			unresolvedDependencies.push(`${shownRepositoryText(name)}: ${reason} (${where}) -- not audited`);
		});
	};

	const root = join(manifestDir, 'requirements.txt');
	read(root, readFileSync(root, 'utf8'));
	// Said however the export ends.
	unresolvedDependencies.push('only the exact pins listed in requirements.txt and its included files were audited; transitive dependencies were not resolved');
	const otherSources = foreignSourceNotes(root, manifestDir);
	if (otherSources.length > 0) {
		unresolvedDependencies.push(...otherSources, ...pins.map(pin => `${shownRepositoryText(pin.name)}: its source is not established as PyPI -- not audited`));
		return {
			...writePins(outDir, [], unresolvedDependencies),
			refusal: 'the requirements name a package source other than PyPI, so a pinned name cannot be looked up there',
		};
	}
	return writePins(outDir, pins, unresolvedDependencies);
}

/**
 * Scans plain pip's own requirements.txt (never rewritten) for an entry that
 * is not an exact '==' pin, recording each as version-uncertain.
 */
export function findVersionUncertainPipRequirements(requirementsPath: string): string[] {
	const content = readFileSync(requirementsPath, 'utf8');
	const uncertain: string[] = [];
	for (const rawLine of content.split('\n')) {
		const line = rawLine.replace(/\s+#.*$/, '').trim();
		if (line.length === 0 || line.startsWith('#') || line.startsWith('-')) { continue; }
		const withoutMarker = (line.split(';')[0] ?? line).trim();
		const m = /^([A-Za-z0-9][A-Za-z0-9._-]*)(\[[^\]]*\])?\s*(.*)$/.exec(withoutMarker);
		if (m?.[1] === undefined) { continue; }
		const [, name, , rest] = m;
		// '==2.*' is pip's wildcard match syntax, not an exact pin -- a '*'
		// anywhere in the version makes it a range, however it is spelled.
		const isExactPin = /^==\s*[^,;\s*]+$/.test((rest ?? '').trim());
		if (!isExactPin) {
			uncertain.push(`${name}: version-uncertain (${line})`);
		}
	}
	return uncertain;
}
