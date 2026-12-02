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

/** Whether a setting name is one the audit folder builder acts on: exactly 'registry' or '@scope:registry'
 *  (npm also reads a name only up to a ';' or '#'; a host credential '//host/:_authToken' is none). A setting
 *  that merely has 'registry' in its name, such as omit-lockfile-registry-resolved, is not one. */
export function isRegistrySettingName(name: string): boolean {
	const key = (name.trim().split(/[;#]/)[0] ?? '').trim();
	return /^(?:.*:)?registry(?:\[\])?$/i.test(key) && !key.startsWith('//');
}

/**
 * The name a quoted setting line spells (`"name"=...` or `'name'=...`), decoded the way the ini reader
 * decodes it: a double-quoted name is a JSON string (so `"\u0072egistry"` is `registry`), a single-quoted
 * one is taken as written. Null when the line cannot be decoded, which callers treat as unknown, never as
 * unrelated.
 */
export function quotedSettingName(line: string): string | null {
	const quote = line[0];
	let end = -1;
	if (quote === '"') {
		for (let i = 1; i < line.length; i += line[i] === '\\' ? 2 : 1) {
			if (line[i] === '"') { end = i; break; }
		}
	} else if (quote === '\'') {
		end = line.indexOf('\'', 1);
	}
	if (end < 0) { return null; }
	const rest = line.slice(end + 1).trim();
	if (rest !== '' && !rest.startsWith('=')) { return null; }
	if (quote === '\'') { return line.slice(1, end); }
	try {
		const decoded: unknown = JSON.parse(line.slice(0, end + 1));
		return typeof decoded === 'string' ? decoded : null;
	} catch {
		return null;
	}
}

/** What a line contributes: its own text when it is a registry setting, the word below for a section
 *  header or a quoted name that cannot be decoded (the audit folder builder refuses the file for those,
 *  whatever they say), and nothing for any other line -- a quoted name that decodes to some other setting
 *  included. A quoted name that decodes to a registry setting contributes its own text, as an unquoted one does. A host credential ('//host/:_authToken') is none. */
const REFUSED_FORM = '(a section header or a quoted name that cannot be read: the file is not carried over)';
function contribution(line: string): string | undefined {
	if (line === '' || line.startsWith(';') || line.startsWith('#')) { return undefined; }
	if (line.startsWith('[')) { return REFUSED_FORM; }
	if (line.startsWith('"') || line.startsWith('\'')) {
		const name = quotedSettingName(line);
		if (name === null) { return REFUSED_FORM; }
		// A quoted registry setting is a registry line like any other: its own text binds (the builder refuses the file for it).
		return isRegistrySettingName(name) ? line : undefined;
	}
	const key = ((line.split('=')[0] ?? '').trim().split(/[;#]/)[0] ?? '').trim();
	return isRegistrySettingName(key) ? line : undefined;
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
