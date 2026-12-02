/*---------------------------------------------------------------------------------------------
 *  Copyright (c) Procix Software India. All rights reserved.
 *  Licensed under the MIT License. See License.txt in the project root for license information.
 *--------------------------------------------------------------------------------------------*/

/**
 * What a project's `.npmrc` contributes to a dependency audit (ISSUE-4070496962fd438d):
 * its registry settings, and nothing else. The audit folder carries only those
 * lines (audit-workspace.ts), so only those lines are bound into the content
 * identity. The rest of the file -- a credential, say -- is never read for it and
 * never needs to be a review target.
 */

import { lstatSync, readFileSync } from 'node:fs';
import { join } from 'node:path';

/** What a line contributes: its own text when it is a registry setting, the word below for
 *  a section header or a quoted name (the audit folder builder refuses the file for either,
 *  whatever they say), and nothing for any other line. A host credential ('//host/:_authToken')
 *  is none. */
const REFUSED_FORM = '(a section header or a quoted name: the file is not carried over)';
function contribution(line: string): string | undefined {
	if (line === '' || line.startsWith(';') || line.startsWith('#')) { return undefined; }
	if (/^[["']/.test(line)) { return REFUSED_FORM; }
	// Exactly the names the audit folder builder carries over ('registry' and '@scope:registry'); a setting
	// that merely has 'registry' in its name, such as omit-lockfile-registry-resolved, is not one.
	const key = ((line.split('=')[0] ?? '').trim().split(/[;#]/)[0] ?? '').trim();
	return /^(?:.*:)?registry(?:\[\])?$/i.test(key) && !key.startsWith('//') ? line : undefined;
}

/**
 * The text a change to which can change an audit's registry: the project `.npmrc`'s
 * registry-bearing lines in `dir`, or a word when the file is not an ordinary
 * readable file. Undefined when there is no `.npmrc`, or none that bears on the
 * registry.
 */
export function npmrcRegistryBinding(dir: string): string | undefined {
	const file = join(dir, '.npmrc');
	try {
		const stat = lstatSync(file);
		if (!stat.isFile()) { return 'not a regular file'; }
		const lines = readFileSync(file, 'utf8').replace(/^\uFEFF/, '').split(/\r\n|\r|\n/).map(line => contribution(line.trim()))
			.filter((text): text is string => text !== undefined);
		// The refusal is one outcome however many lines cause it.
		const kept = lines.filter((text, index) => text !== REFUSED_FORM || lines.indexOf(REFUSED_FORM) === index);
		return kept.length === 0 ? undefined : kept.join('\n');
	} catch (err) {
		return (err as NodeJS.ErrnoException).code === 'ENOENT' ? undefined : 'unreadable';
	}
}
