/*---------------------------------------------------------------------------------------------
 *  Copyright (c) Procix Software India. All rights reserved.
 *  Licensed under the MIT License. See License.txt in the project root for license information.
 *--------------------------------------------------------------------------------------------*/

/**
 * The repository version marker (sc8). `.insrc/schema.json` records whether a
 * repository has been converted to the common model. A repository with no marker
 * and workflow record heads is version 1, unconverted; one with no marker and no
 * head has nothing to convert and reads as the current version (Story e1bfe4a4 s4),
 * and the store writes its marker with its first head (`markFirstHead`). The s9
 * conversion writes the marker, last, with `writeRepoSchema`.
 */

import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';

import { ARTIFACTS_DIR, writeAtomic } from '../storage.js';
import { RepoSchemaError } from './types.js';
import type { RepoSchema } from './types.js';

/** The marker file, relative to the repository root. */
export const REPO_SCHEMA_FILE = '.insrc/schema.json';

/** The version a repository is at once converted; also what a repository with no workflow record reads as. */
export const CURRENT_REPO_SCHEMA = 2;

/** Whether the repository holds any workflow record head (a regular `.json` file under `.insrc/artifacts`). */
export function hasWorkflowHeads(repo: string): boolean {
	const dir = join(repo, ARTIFACTS_DIR);
	return existsSync(dir) && readdirSync(dir, { withFileTypes: true }).some(e => e.isFile() && e.name.endsWith('.json'));
}

export const RepoSchemaGate = {
	/**
	 * The version the repository is at: the marker's content; with no marker, version 1 when it holds a workflow record head and
	 * the current version when it holds none (nothing to convert). Writes nothing.
	 */
	read(repo: string): RepoSchema {
		const marker = RepoSchemaGate.marker(repo);
		if (marker !== undefined) return marker;
		return { version: hasWorkflowHeads(repo) ? 1 : CURRENT_REPO_SCHEMA };
	},

	/** The marker file's content, or undefined when there is none. The conversion reads this, not {@link read}. Writes nothing. */
	marker(repo: string): RepoSchema | undefined {
		const path = join(repo, REPO_SCHEMA_FILE);
		if (!existsSync(path)) return undefined;
		let parsed: unknown;
		try { parsed = JSON.parse(readFileSync(path, 'utf8')); }
		catch (err) { throw new RepoSchemaError(`${path} cannot be read as JSON (${(err as Error).message})`); }
		if (typeof parsed !== 'object' || parsed === null || Array.isArray(parsed)) throw new RepoSchemaError(`${path} is not a JSON object`);
		const { version, convertedAt } = parsed as Record<string, unknown>;
		if (typeof version !== 'number' || !Number.isInteger(version) || version < 1) {
			throw new RepoSchemaError(`${path} has no integer version of at least 1`);
		}
		if (convertedAt !== undefined && typeof convertedAt !== 'string') throw new RepoSchemaError(`${path} has a convertedAt that is not text`);
		return { version, ...(convertedAt !== undefined ? { convertedAt } : {}) };
	},

	/** ok when the repository is at least `atLeast`; otherwise a message that names the s9 conversion. */
	require(repo: string, atLeast: number): { ok: true } | { ok: false; message: string } {
		const found = RepoSchemaGate.read(repo).version;
		if (found >= atLeast) return { ok: true };
		return {
			ok: false,
			message: `this repository is at schema version ${found} but version ${atLeast} is needed; convert it first: in VS Code run 'insrc: Convert workflow records', in JetBrains use Tools > Convert insrc Workflow Records, or in the insrc TUI add the repository again from the Repos pane`,
		};
	},
} as const;

/** Write the marker by temporary file and rename, so a reader sees the old marker or the whole new one. Only the conversion calls it. */
export function writeRepoSchema(repo: string, schema: RepoSchema): void {
	const { version, convertedAt } = schema;
	if (!Number.isInteger(version) || version < 1) throw new RepoSchemaError(`a marker needs an integer version of at least 1, not ${String(version)}`);
	writeAtomic(join(repo, REPO_SCHEMA_FILE), JSON.stringify({ version, ...(convertedAt !== undefined ? { convertedAt } : {}) }, null, 2) + '\n');
}

/**
 * Before the first head is written into a repository with neither a marker nor a head: write the current marker, so a repository
 * that starts in the new model never needs converting. A repository that already has heads (converted or not) gets none.
 */
export function markFirstHead(repo: string, now: Date = new Date()): void {
	if (existsSync(join(repo, REPO_SCHEMA_FILE)) || hasWorkflowHeads(repo)) return;
	writeRepoSchema(repo, { version: CURRENT_REPO_SCHEMA, convertedAt: now.toISOString() });
}
