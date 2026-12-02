/**
 * Running a program ABOUT a repository whose content must not decide what runs
 * (ISSUE-4070496962fd438d): the containment test and the child environment a
 * dependency audit of a reviewed repository uses.
 *
 * Containment is decided on REAL paths, so a symbolic link cannot lead back into
 * the repository unnoticed. The environment is built from a list of variables a
 * package audit needs, never copied: the daemon may have been started from a
 * shell, or an `npm run`, whose other variables carry the repository's own
 * package manager settings. The program itself is located and checked before it
 * is started.
 */

import { accessSync, closeSync, constants, openSync, readSync, realpathSync, statSync } from 'node:fs';
import { basename, delimiter, dirname, isAbsolute, join, parse, relative, resolve, sep } from 'node:path';

/**
 * Every location `path` passes through, followed the way the operating system
 * follows it: a link is followed where it stands, and `..` after a link is the
 * parent of the link's TARGET (not of the link's own folder, which is all a
 * textual clean-up of the path would give). Each name is listed as it stands in
 * its real parent folder, then as what it resolves to; the last entry is the
 * real path. A name that does not exist is kept as it is, with the rest of the
 * path appended (it could be created later).
 */
function physicalSteps(path: string): string[] {
	const absolute = isAbsolute(path) ? path : `${process.cwd()}${sep}${path}`;
	const { root } = parse(absolute);
	let current = root;
	try { current = realpathSync.native(root); } catch { /* the root as it is */ }
	const steps = [current];
	// A backslash separates names on Windows only; elsewhere it is part of a name.
	for (const name of absolute.slice(root.length).split(process.platform === 'win32' ? /[\\/]+/ : /\/+/)) {
		if (name === '' || name === '.') { continue; }
		if (name === '..') {
			current = dirname(current);
			steps.push(current);
			continue;
		}
		const stands = join(current, name);
		steps.push(stands);
		try { current = realpathSync.native(stands); } catch { current = stands; }
		steps.push(current);
	}
	return steps;
}

/** The real path of `path` (see physicalSteps). */
export function realPathOf(path: string): string {
	return physicalSteps(path).at(-1)!;
}

function contains(root: string, path: string): boolean {
	const rel = relative(root, path);
	return rel === '' || (rel !== '..' && !rel.startsWith(`..${sep}`) && !isAbsolute(rel));
}

/**
 * Whether `path` is the repository, lies inside it, or reaches its target through
 * it: the path itself and each of its parents is resolved, so a link INTO the
 * repository and a link stored IN the repository that points out both count,
 * whatever name the repository is given by.
 */
export function isInsideRepo(path: string, repoPath: string): boolean {
	const repo = realPathOf(repoPath);
	return physicalSteps(path).some(step => contains(repo, step));
}

/**
 * The environment for a program that must not be influenced by `reviewedRepo`,
 * built from `parent`. Only these are passed on; the package managers otherwise
 * read their user and system configuration files, as they would for the user.
 *
 *  - the search path, without relative (or empty) entries and without entries
 *    inside the repository;
 *  - folders and files the user's setup lives in (home, temporary and cache
 *    folders, certificates, Python's user folder, cargo and rustup homes), each
 *    only when it is an absolute path outside the repository;
 *  - locale, proxy and the two registry token variables, unless the value names
 *    the repository.
 *
 * Python is told not to import from the working directory.
 */
/** The longest value this reads for paths; a longer one cannot be judged and is not passed on. */
const MAX_VALUE_LENGTH = 2048;

/**
 * Whether anything in `value` that could be a path reaches the repository. A path can stand anywhere in a
 * value (a proxy address, a list, an option) and its own name may hold spaces and separators, so EVERY
 * stretch that starts where a path can start and ends where it can end is judged, not just the words.
 * A value too long to read that way counts as reaching it.
 */
function mentionsRepository(value: string, reviewedRepo: string): boolean {
	if (value.length > MAX_VALUE_LENGTH) { return true; }
	const starts: number[] = [];
	for (const match of value.matchAll(/\/|[A-Za-z]:[\\/]|\\\\/g)) { starts.push(match.index); }
	const ends = [value.length];
	for (const match of value.matchAll(/[\s=:;,'"()?&]/g)) { ends.push(match.index); }
	return starts.some(start => ends.some(end => end > start && isInsideRepo(value.slice(start, end), reviewedRepo)));
}

export function reviewedRepoEnvironment(reviewedRepo: string, parent: NodeJS.ProcessEnv = process.env): NodeJS.ProcessEnv {
	const paths = new Set([
		'HOME', 'USERPROFILE', 'TMPDIR', 'TMP', 'TEMP', 'XDG_CACHE_HOME', 'XDG_CONFIG_HOME', 'XDG_DATA_HOME',
		'SSL_CERT_FILE', 'SSL_CERT_DIR', 'NODE_EXTRA_CA_CERTS', 'REQUESTS_CA_BUNDLE', 'CURL_CA_BUNDLE',
		'PYTHONUSERBASE', 'CARGO_HOME', 'RUSTUP_HOME',
		'APPDATA', 'LOCALAPPDATA', 'PROGRAMDATA', 'PROGRAMFILES', 'SYSTEMROOT', 'WINDIR', 'COMSPEC',
	]);
	const values = new Set([
		'USER', 'LOGNAME', 'LANG', 'LANGUAGE', 'LC_ALL', 'LC_CTYPE', 'LC_MESSAGES', 'TZ', 'PATHEXT', 'HOMEDRIVE', 'HOMEPATH',
		'HTTP_PROXY', 'HTTPS_PROXY', 'NO_PROXY', 'ALL_PROXY', 'http_proxy', 'https_proxy', 'no_proxy', 'all_proxy',
		'NPM_TOKEN', 'NODE_AUTH_TOKEN',
	]);
	const repositoryNames = [resolve(reviewedRepo), realPathOf(reviewedRepo)];
	const env: NodeJS.ProcessEnv = {};
	for (const [name, value] of Object.entries(parent)) {
		if (value === undefined) { continue; }
		// Windows environment names ignore case ('Path').
		const key = process.platform === 'win32' ? name.toUpperCase() : name;
		if (key === 'PATH') {
			// Each entry is passed on as the real folder it was checked as, so the child searches what was checked.
			env[name] = value.split(delimiter).filter(entry => isAbsolute(entry) && !isInsideRepo(entry, reviewedRepo)).map(realPathOf).join(delimiter);
		} else if (paths.has(key)) {
			if (value.split(delimiter).every(entry => isAbsolute(entry) && !isInsideRepo(entry, reviewedRepo))) { env[name] = value; }
		} else if (values.has(key)) {
			// A path in the value is judged on its real location, whatever spelling or link reaches the repository.
			if (!repositoryNames.some(repository => value.includes(repository)) && !mentionsRepository(value, reviewedRepo)) { env[name] = value; }
		}
	}
	env['PYTHONSAFEPATH'] = '1';
	return env;
}

export type ProgramLookup =
	| { readonly ok: true; readonly path: string }
	| { readonly ok: false; readonly reason: string };

/** The first executable file called `name` on `env`'s search path. */
function onSearchPath(name: string, env: NodeJS.ProcessEnv): string | undefined {
	const searchPath = Object.entries(env).find(([key]) => (process.platform === 'win32' ? key.toUpperCase() : key) === 'PATH')?.[1] ?? '';
	// Windows finds a program by its extension, never by the bare name.
	const extensions = process.platform === 'win32' ? (env['PATHEXT'] ?? '.COM;.EXE;.BAT;.CMD').split(';') : [''];
	for (const dir of searchPath.split(delimiter).filter(entry => isAbsolute(entry))) {
		for (const extension of extensions) {
			const candidate = join(dir, `${name}${extension}`);
			try {
				if (!statSync(candidate).isFile()) { continue; }
				if (process.platform !== 'win32') { accessSync(candidate, constants.X_OK); }
				return candidate;
			} catch { /* not there, or not executable: the next one */ }
		}
	}
	return undefined;
}

/** Thrown when a '#!' line cannot be read the way the system reads it. */
class AmbiguousInterpreterLine extends Error {}

/** The most of a script's first line the system reads for its interpreter (a longer line is cut). */
const INTERPRETER_LINE_LIMIT = 255;

/**
 * The words of a script's '#!' line, or undefined for a file that has none. Words are cut only at
 * spaces and tabs, as the system cuts them: no other character is trimmed or taken for a space, and a
 * line holding any control character, or one the system would cut short, is refused rather than guessed at.
 */
function interpreterLine(file: string): string[] | undefined {
	const head = Buffer.alloc(INTERPRETER_LINE_LIMIT + 2);
	const handle = openSync(file, 'r');
	let length: number;
	try { length = readSync(handle, head, 0, head.length, 0); } finally { closeSync(handle); }
	const bytes = head.subarray(0, length);
	if (bytes[0] !== 0x23 || bytes[1] !== 0x21) { return undefined; }
	const newline = bytes.indexOf(0x0a);
	if (newline < 0 && length === head.length) { throw new AmbiguousInterpreterLine('the interpreter line is longer than the system reads'); }
	const lineBytes = newline < 0 ? bytes : bytes.subarray(0, newline);
	if (lineBytes.length > INTERPRETER_LINE_LIMIT) { throw new AmbiguousInterpreterLine('the interpreter line is longer than the system reads'); }
	const line = lineBytes.toString('utf8');
	// Decoding replaces a byte that is not valid text, which would make a different name from the one the system uses.
	if (!Buffer.from(line, 'utf8').equals(lineBytes)) { throw new AmbiguousInterpreterLine('the interpreter line is not valid text'); }
	if (/[\u0000-\u0008\u000a-\u001f\u007f]/.test(line)) { throw new AmbiguousInterpreterLine('the interpreter line holds a control character'); }
	return line.slice(2).replace(/^[ \t]+|[ \t]+$/g, '').split(/[ \t]+/);
}

/**
 * The search environment for `cargo-audit`, the program `cargo audit` would
 * start: cargo looks in its home's `bin` folder before the search path, so the
 * same order is used. `env` is the reduced environment, whose cargo home (if any)
 * is already known to lie outside the repository.
 */
export function cargoAuditSearchEnvironment(env: NodeJS.ProcessEnv, reviewedRepo: string): NodeJS.ProcessEnv {
	const cargoHome = env['CARGO_HOME'] ?? (env['HOME'] !== undefined && isAbsolute(env['HOME']) ? join(env['HOME'], '.cargo') : undefined);
	if (cargoHome === undefined || !isAbsolute(cargoHome)) { return env; }
	// The home is outside the repository, but its `bin` folder may be a link that leads in.
	const bin = `${cargoHome}${sep}bin`;
	if (isInsideRepo(bin, reviewedRepo)) { return env; }
	const key = Object.keys(env).find(name => (process.platform === 'win32' ? name.toUpperCase() : name) === 'PATH') ?? 'PATH';
	const searchPath = env[key];
	return { ...env, [key]: [realPathOf(bin), ...(searchPath === undefined || searchPath === '' ? [] : [searchPath])].join(delimiter) };
}

/** How many interpreters deep a script may be started through (the system itself gives up after a few). */
const MAX_INTERPRETER_DEPTH = 4;

/**
 * Why the interpreters `file` is started through cannot be allowed, or undefined. The chain is followed
 * to its end: an interpreter may itself be a script with an interpreter line of its own.
 */
function interpreterRefusal(file: string, label: string, reviewedRepo: string, env: NodeJS.ProcessEnv, depth: number): string | undefined {
	const missing = (program: string): string => `${program} not found on the search path outside the reviewed repository`;
	if (depth > MAX_INTERPRETER_DEPTH) { return `${label} is started through more interpreters than can be checked; it was not started`; }
	let words: string[] | undefined;
	try { words = interpreterLine(file); } catch (e) {
		return e instanceof AmbiguousInterpreterLine ? `${label}: ${e.message}, so its interpreter cannot be checked; it was not started` : `${label} cannot be read; it was not started`;
	}
	if (words?.[0] === undefined) { return undefined; }
	// 'env' under whatever name a link gives it.
	const viaEnv = basename(words[0]) === 'env' || basename(realPathOf(words[0])) === 'env';
	// Whatever the interpreter is, it is handed the rest of the line: a path in it is a file it may load or run.
	const rest = words.slice(1);
	if (!viaEnv && rest.length > 0 && mentionsRepository(rest.join(' '), reviewedRepo)) {
		return `the interpreter of ${label} leads into the reviewed repository; it was not started`;
	}
	// A path that starts neither at the root nor after an '=' or ':' is taken from the directory it starts in.
	if (!viaEnv && rest.some(word => word.includes('/') && !/(^|[=:])\//.test(word))) {
		return `the interpreter line of ${label} names a relative path, which depends on the directory it starts in; it was not started`;
	}
	// 'env' with options or assignments can change the search path it uses, which cannot be checked from here.
	if (viaEnv && (words.length !== 2 || words[1]!.startsWith('-') || words[1]!.includes('='))) {
		return `the interpreter line of ${label} gives env options or assignments, so its interpreter cannot be checked; it was not started`;
	}
	// A relative path with a slash is taken from the child's working directory, not found on the search path.
	if (viaEnv && !isAbsolute(words[1]!) && words[1]!.includes('/')) {
		return `the interpreter line of ${label} names a relative path, which depends on the directory it starts in; it was not started`;
	}
	const interpreters = [words[0]];
	if (viaEnv) {
		const resolved = isAbsolute(words[1]!) ? words[1]! : onSearchPath(words[1]!, env);
		if (resolved === undefined) { return missing(words[1]!); }
		interpreters.push(resolved);
	}
	if (interpreters.some(interpreter => !isAbsolute(interpreter) || isInsideRepo(interpreter, reviewedRepo))) {
		return `the interpreter of ${label} leads into the reviewed repository; it was not started`;
	}
	for (const interpreter of interpreters) {
		// What the interpreter line names must be a program that can start.
		try {
			if (!statSync(interpreter).isFile()) { throw new Error('not a file'); }
			if (process.platform !== 'win32') { accessSync(interpreter, constants.X_OK); }
		} catch {
			return `the interpreter of ${label} (${basename(interpreter)}) is missing or cannot be started; it was not started`;
		}
		// ... and what it is started through, in turn.
		const deeper = interpreterRefusal(interpreter, basename(interpreter), reviewedRepo, env, depth + 1);
		if (deeper !== undefined) { return deeper; }
	}
	return undefined;
}

/**
 * Where `name` is on `env`'s search path, provided neither it nor any interpreter it is
 * started through (the '#!' line of it, of that, and so on) reaches into `reviewedRepo` -- a
 * program outside the repository may be a link into it. The caller starts exactly the path returned.
 */
export function findReviewedProgram(name: string, reviewedRepo: string, env: NodeJS.ProcessEnv): ProgramLookup {
	const found = onSearchPath(name, env);
	if (found === undefined) { return { ok: false, reason: `${name} not found on the search path outside the reviewed repository` }; }
	if (isInsideRepo(found, reviewedRepo)) { return { ok: false, reason: `${name} leads into the reviewed repository; it was not started` }; }
	const refusal = interpreterRefusal(found, name, reviewedRepo, env, 0);
	return refusal === undefined ? { ok: true, path: found } : { ok: false, reason: refusal };
}
