/*---------------------------------------------------------------------------------------------
 *  Copyright (c) Procix Software India. All rights reserved.
 *  Licensed under the MIT License. See License.txt in the project root for license information.
 *--------------------------------------------------------------------------------------------*/

/**
 * The record-format status repo.add reports (sc5, Story e1bfe4a4 s4). After registering, repo.add says whether the repository's
 * workflow records are current, absent or in the older format, and for an older repository runs the read-only conversion preview,
 * so a client can offer the conversion. Nothing here writes a file: the preview opens no store, no sidecar and no tracker.
 * Registration never fails because of the record format: any error is reported as conversion 'failed' with its reason.
 */

import { isAbsolute, relative } from 'node:path';

import { getLogger } from '../shared/logger.js';
import { CURRENT_REPO_SCHEMA, hasWorkflowHeads, RepoSchemaGate } from '../workflow/artifact-core/repo-schema.js';
import { CONVERSION_RULES } from '../workflow/convert/apply.js';
import { planConversion } from '../workflow/convert/plan.js';
import { ConversionRefused } from '../workflow/convert/types.js';
import type { ConversionPlan } from '../workflow/convert/types.js';

const log = getLogger('daemon:repo-add-conversion');

/** One thing the conversion could not convert, or a refusal: a path relative to the repository and why. */
export interface ConversionFailure {
	readonly path: string;
	readonly reason: string;
}

/** The `conversion` field of the repo.add result (sc5). repo.add never reports 'converted': repo.convert apply does. */
export interface RepoAddConversion {
	readonly schema: 'current' | 'older' | 'none';
	readonly conversion: 'not-needed' | 'offered' | 'failed';
	readonly failures?: readonly ConversionFailure[] | undefined;
	/** For 'offered': how many changes the preview lists. */
	readonly changes?: number | undefined;
}

/** The read-only preview, replaceable in tests. */
export type ConversionPreview = (repo: string) => Promise<ConversionPlan>;

const defaultPreview: ConversionPreview = repo => planConversion(repo, { rules: CONVERSION_RULES });

const messageOf = (err: unknown): string => (err instanceof Error ? err.message : String(err));

const relativeTo = (repo: string, path: string): string => (isAbsolute(path) ? relative(repo, path) || '.' : path);

/** Classify the repository's record format, running the preview for an older one. Never throws. */
export async function classifyConversion(repo: string, preview: ConversionPreview = defaultPreview): Promise<RepoAddConversion> {
	try {
		const marker = RepoSchemaGate.marker(repo);
		if (marker !== undefined && marker.version >= CURRENT_REPO_SCHEMA) return { schema: 'current', conversion: 'not-needed' };
		if (marker === undefined && !hasWorkflowHeads(repo)) return { schema: 'none', conversion: 'not-needed' };
	} catch (err) {
		// an unreadable marker: the repository cannot be classified, and the conversion would refuse it too
		return { schema: 'older', conversion: 'failed', failures: [{ path: '.insrc/schema.json', reason: messageOf(err) }] };
	}
	try {
		const plan = await preview(repo);
		if (plan.problems.length > 0) {
			return { schema: 'older', conversion: 'failed', failures: plan.problems.map(p => ({ path: relativeTo(repo, p.file), reason: p.reason })) };
		}
		return { schema: 'older', conversion: 'offered', changes: plan.changes.length };
	} catch (err) {
		const reason = messageOf(err);
		log.info({ repo, reason }, 'repo.add: the conversion preview refused the repository');
		// a refusal that names paths (uncommitted changes) lists each; any other (not a git repository, a crash) is one failure
		const paths = err instanceof ConversionRefused ? err.paths : [];
		return {
			schema: 'older', conversion: 'failed',
			failures: paths.length > 0 ? paths.map(p => ({ path: relativeTo(repo, p), reason })) : [{ path: '.', reason }],
		};
	}
}
