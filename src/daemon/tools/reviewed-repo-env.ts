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
import { basename, delimiter, dirname, isAbsolute, join, relative, resolve, sep } from 'node:path';

/** The real path of `path`; of a path that does not exist, the real path of its
 *  deepest existing ancestor with the rest appended (it could be created later). */
function realPathOf(path: string): string {
	const absolute = resolve(path);
	try {
		return realpathSync.native(absolute);
	} catch {
		const parent = dirname(absolute);
		return parent === absolute ? absolute : join(realPathOf(parent), basename(absolute));
	}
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
	for (let current = resolve(path); ; current = dirname(current)) {
		if (contains(repo, realPathOf(current))) { return true; }
		if (dirname(current) === current) { return false; }
	}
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
			env[name] = value.split(delimiter).filter(entry => isAbsolute(entry) && !isInsideRepo(entry, reviewedRepo)).join(delimiter);
		} else if (paths.has(key)) {
			if (value.split(delimiter).every(entry => isAbsolute(entry) && !isInsideRepo(entry, reviewedRepo))) { env[name] = value; }
		} else if (values.has(key)) {
			if (!repositoryNames.some(repository => value.includes(repository))) { env[name] = value; }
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

/** The words of a script's '#!' line, or undefined for a file that has none. */
function interpreterLine(file: string): string[] | undefined {
	const head = Buffer.alloc(512);
	const handle = openSync(file, 'r');
	let length: number;
	try { length = readSync(handle, head, 0, head.length, 0); } finally { closeSync(handle); }
	const first = head.toString('utf8', 0, length).split('\n')[0] ?? '';
	return first.startsWith('#!') ? first.slice(2).trim().split(/\s+/) : undefined;
}

/**
 * Where `name` is on `env`'s search path, provided neither it nor the
 * interpreter its '#!' line names reaches into `reviewedRepo` -- a program
 * outside the repository may be a link into it. The caller starts exactly the
 * path returned.
 */
export function findReviewedProgram(name: string, reviewedRepo: string, env: NodeJS.ProcessEnv): ProgramLookup {
	const refused = (reason: string): ProgramLookup => ({ ok: false, reason });
	const missing = (program: string): ProgramLookup => refused(`${program} not found on the search path outside the reviewed repository`);
	const found = onSearchPath(name, env);
	if (found === undefined) { return missing(name); }
	if (isInsideRepo(found, reviewedRepo)) { return refused(`${name} leads into the reviewed repository; it was not started`); }
	let words: string[] | undefined;
	try { words = interpreterLine(found); } catch { return refused(`${name} cannot be read; it was not started`); }
	if (words?.[0] !== undefined) {
		const viaEnv = basename(words[0]) === 'env';
		const wanted = viaEnv ? words.slice(1).find(word => !word.startsWith('-') && !word.includes('=')) : undefined;
		const interpreters = [words[0]];
		if (wanted !== undefined) {
			const resolved = isAbsolute(wanted) ? wanted : onSearchPath(wanted, env);
			if (resolved === undefined) { return missing(wanted); }
			interpreters.push(resolved);
		}
		if (interpreters.some(interpreter => !isAbsolute(interpreter) || isInsideRepo(interpreter, reviewedRepo))) {
			return refused(`the interpreter of ${name} leads into the reviewed repository; it was not started`);
		}
	}
	return { ok: true, path: found };
}
