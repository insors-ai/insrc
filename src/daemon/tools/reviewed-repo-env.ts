/**
 * Running a program ABOUT a repository whose content must not decide what runs
 * (ISSUE-4070496962fd438d): the containment test and the child environment a
 * dependency audit of a reviewed repository uses.
 *
 * Containment is decided on REAL paths, so a symbolic link cannot lead back into
 * the repository unnoticed. The environment keeps the daemon's own variables
 * except those that would let a file of the repository be found or loaded.
 */

import { realpathSync } from 'node:fs';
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
 * `parent` for a program that must not be influenced by `reviewedRepo`: the
 * search path loses every relative (or empty) entry and every entry inside the
 * repository, the variables above are removed, and Python is told not to import
 * from the working directory.
 */
export function reviewedRepoEnvironment(reviewedRepo: string, parent: NodeJS.ProcessEnv = process.env): NodeJS.ProcessEnv {
	const env: NodeJS.ProcessEnv = {};
	// Variables that make Python or Node load code from a named place.
	const removed = new Set(['PYTHONPATH', 'PYTHONHOME', 'NODE_PATH', 'NODE_OPTIONS', 'VIRTUAL_ENV']);
	for (const [name, value] of Object.entries(parent)) {
		// Windows environment names ignore case ('Path').
		const key = process.platform === 'win32' ? name.toUpperCase() : name;
		if (value === undefined || removed.has(key)) { continue; }
		env[name] = key === 'PATH'
			? value.split(delimiter).filter(entry => isAbsolute(entry) && !isInsideRepo(entry, reviewedRepo)).join(delimiter)
			: value;
	}
	env['PYTHONSAFEPATH'] = '1';
	return env;
}
