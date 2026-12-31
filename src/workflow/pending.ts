/*---------------------------------------------------------------------------------------------
 *  Copyright (c) Procix Software India. All rights reserved.
 *  Licensed under the MIT License. See License.txt in the project root for license information.
 *--------------------------------------------------------------------------------------------*/

/**
 * S001 (Epic ide-artifact-review-panel-jetbrains-plugin, sc1) — the daemon-side
 * enumeration of PENDING-APPROVAL workflow artifacts.
 *
 * `listPendingArtifacts` is a pure filesystem scan of the canonical artifact
 * store (`.insrc/artifacts/<KIND>-<hash>.json`): it keeps every artifact whose
 * approval state is pending — neither approved nor rejected in meta.lifecycle
 * (the state the approve/reject path writes) — and whose KIND is a
 * reviewer-approvable kind, mapping each to the sc1 `PendingArtifact` descriptor.
 * It reads the single source of truth, so the IDE's pending list can never
 * disagree with real approval state (k1/k5), and it does one bounded directory
 * scan per call — no DB, no embedding, no event emitter (k7). The daemon
 * `workflow.pending` IPC handler (src/daemon/index.ts) wraps this; the plugin
 * only renders + transports.
 */

import { closeSync, existsSync, openSync, readdirSync, readFileSync, readSync } from 'node:fs';
import { join } from 'node:path';

import { getLogger } from '../shared/logger.js';
import { approvalDeferralReasonOf, approvalStateOf } from './artifact-core/approval-view.js';
import { headHashOf } from './artifact-core/journal.js';
import { driftViewOf, type DriftView } from './amendments/staleness.js';

/** The optional drift field: present only when the head carries a flag. */
function driftField(meta: unknown): { drift?: DriftView } {
	const drift = driftViewOf(meta);
	return drift !== undefined ? { drift } : {};
}
import { ARTIFACTS_DIR } from './storage.js';
import { ArtifactIds } from './artifact-ids.js';
import { resolveArtifactMdPath, type ArtifactKind, type WorkItemKind } from './path-scheme.js';

const log = getLogger('workflow-pending');

// ---------------------------------------------------------------------------
// sc1 contract types
// ---------------------------------------------------------------------------

/** The reviewer-approvable artifact kinds the pending list surfaces. A BUILD
 *  record is listed while it is pending, tracked-epic or standalone, with or
 *  without a code review record: automated code review has been removed, so a
 *  Story's CR record is no longer written (ISSUE-b977a6ac8c921cd5; earlier a
 *  tracked-epic BUILD waited for one, Story E20261013dd277f9c:S001). EXT (a Story extension,
 *  document-backed by EXT.md) and AMD (an HLD amendment, a JSON record with no
 *  document of its own) are listed too, so every artifact awaiting the user's
 *  decision can be presented and decided in the review pane
 *  (ISSUE-6dbf14435972af7a). STUB stays excluded. */
export const PENDING_KINDS = ['SPEC', 'DEF', 'HLD', 'LLD', 'PLAN', 'ISSUE', 'BUILD', 'CR', 'EXT', 'AMD'] as const;
export type PendingKind = typeof PENDING_KINDS[number];

export interface PendingArtifact {
	readonly artifactId:        string;    // canonical file identity, e.g. 'LLD-<hash>-s5' / 'DEF-<hash>'
	readonly kind:              PendingKind;
	readonly title:             string;
	readonly mdPath:            string;    // rendered .md path under docs/ (best-effort; '' when unresolvable)
	readonly documentHash:      string;    // journal.ts's headHashOf of the exact mdPath bytes at scan time ('' exactly when mdPath is ''; 'absent' when the file cannot be read)
	readonly workItemId?:       string;    // the artifact id of the Epic or Story (SPEC / ISSUE id for a run with no Epic) when derivable
	readonly openQuestionCount: number;
	readonly state:             'pending'; // neither approved nor rejected in the lifecycle
	/** The journal headHashOf of the head file bytes this scan read: what a confirmed end or resume binds to. */
	readonly headHash?:         string;
	/** An approved ISSUE whose bugfix chain is held by a deferral; listed so it is not forgotten. */
	readonly deferred?:         true;
	/** Story e1bfe4a4 s3 (sc4): the record's drift flag, when it carries one. */
	readonly drift?:            DriftView;
}

export interface WorkflowPendingRequest { readonly repo: string }
export interface WorkflowPendingResult { readonly artifacts: readonly PendingArtifact[] }

/** A structured failure the daemon relays verbatim — repo-unresolved or a store
 *  the scanner could not read. DISTINCT from an empty `{ artifacts: [] }` (an
 *  all-approved / absent store), which is a success (ac2/ac3). */
export interface WorkflowPendingError { readonly error: string }

/**
 * The `workflow.pending` IPC core (S001 / t2): resolve the repo (params.repo,
 * else the passed INSRC_REPO fallback), scan, and map any failure to a
 * structured `{ error }` — NEVER a silent empty list. Extracted from the daemon
 * handler so the repo-resolution + error-mapping contract is integration-tested
 * without booting the daemon (like `approveWorkflowTarget`).
 */
export function handleWorkflowPending(
	params: { repo?: string } | undefined,
	repoEnv: string | undefined,
): WorkflowPendingResult | WorkflowPendingError {
	const p = params ?? {};
	const repoPath = (p.repo !== undefined && p.repo.length > 0 ? p.repo : repoEnv) ?? '';
	if (repoPath.length === 0) {
		return { error: 'workflow.pending: `repo` is required' };
	}
	try {
		return { artifacts: listPendingArtifacts(repoPath) };
	} catch (err) {
		return { error: `workflow.pending: ${(err as Error).message}` };
	}
}

// ---------------------------------------------------------------------------
// Enumeration
// ---------------------------------------------------------------------------

const PENDING_KIND_SET: ReadonlySet<string> = new Set(PENDING_KINDS);

interface ArtifactShape {
	readonly meta?: Record<string, unknown>;
	readonly body?: Record<string, unknown>;
	/** Legacy flat AMD records carry their decision at the top level. */
	readonly status?: unknown;
	readonly [key: string]: unknown;
}

/** The KIND prefix of an artifact filename (`LLD-<hash>-s5.json` -> `LLD`). */
function kindFromFilename(filename: string): string {
	const dash = filename.indexOf('-');
	return dash < 0 ? filename.replace(/\.json$/, '') : filename.slice(0, dash);
}

/** Scan `.insrc/artifacts` and return the pending descriptors. Pure over the
 *  filesystem (no DB / daemon state). Returns [] when the store is absent; a
 *  single malformed file is skipped (logged) rather than failing the scan.
 *
 *  @throws only when the store directory itself cannot be read (the caller maps
 *          that to an { error } result — never a silent empty list). */
export function listPendingArtifacts(repoPath: string): readonly PendingArtifact[] {
	const dir = join(repoPath, ARTIFACTS_DIR);
	if (!existsSync(dir)) return [];

	// Sorted, so the list's order is the names' order on every platform.
	const files = readdirSync(dir).filter(f => f.endsWith('.json')).sort();
	const out: PendingArtifact[] = [];

	for (const file of files) {
		const kind = kindFromFilename(file);
		if (!PENDING_KIND_SET.has(kind)) continue;   // non-reviewer-approvable kind

		let art: ArtifactShape;
		let bytes: string;
		try {
			bytes = readFileSync(join(dir, file), 'utf8');
			art = JSON.parse(bytes) as ArtifactShape;
		} catch (err) {
			log.warn({ file, err: (err as Error).message }, 'workflow.pending: skipping malformed artifact file');
			continue;   // one bad file must not drop the rest
		}

		const meta = art.meta ?? {};
		// A deferred ISSUE is approved, but its bugfix chain waits on a confirmed resume: it stays in the list.
		if (kind === 'ISSUE' && approvalDeferralReasonOf(meta) !== undefined) {
			out.push({ ...toDescriptor(repoPath, file, kind, art), headHash: headHashOf(bytes), deferred: true, ...driftField(meta) });
			continue;
		}
		// Pending = neither approved nor rejected in the lifecycle, the state approve and reject write.
		// Current AMD heads use the same lifecycle as other artifacts. Only a
		// legacy flat record (no meta) uses its top-level decision status.
		if (kind === 'AMD' && art.meta === undefined) {
			if (art['status'] !== 'pending') continue;
		} else if (approvalStateOf(meta) !== 'pending') continue;


		out.push({ ...toDescriptor(repoPath, file, kind as PendingKind, art), headHash: headHashOf(bytes), ...driftField(meta) });
	}
	return out;
}

function toDescriptor(repoPath: string, file: string, kind: PendingKind, art: ArtifactShape): PendingArtifact {
	const artifactId = file.replace(/\.json$/, '');
	const meta = art.meta ?? {};
	const body = art.body ?? {};

	const workItemId = deriveWorkItemId(meta);
	const openQuestions = body['openQuestions'];
	const openQuestionCount = Array.isArray(openQuestions) ? openQuestions.length : 0;

	const mdPath = kind === 'BUILD' ? buildRecordMdPath(repoPath, artifactId, meta)
		: kind === 'AMD' ? ''   // an amendment is a JSON record with no document; the pane opens it by id (ISSUE-6dbf14435972af7a)
		: deriveMdPath(repoPath, kind, meta);
	const descriptor: {
		artifactId: string; kind: PendingKind; title: string; mdPath: string; documentHash: string;
		workItemId?: string; openQuestionCount: number; state: 'pending';
	} = {
		artifactId,
		kind,
		title:  deriveTitle(kind, meta, body, workItemId, artifactId),
		mdPath,
		documentHash: documentHashOfMdPath(mdPath),
		openQuestionCount,
		state:  'pending',
	};
	if (workItemId !== undefined) descriptor.workItemId = workItemId;
	return descriptor;
}

/** How much of a BUILD.md is read to find its artifact marker. */
const MARKER_HEAD_CHARS = 512;

/** The raw file hash (journal.ts's headHashOf) of the exact mdPath content at
 *  scan time, so a presentation descriptor binds the version it read. ''
 *  exactly when mdPath is '' — a nonempty path whose file cannot be read hashes
 *  to 'absent' (the journal's own spelling for a head that did not exist),
 *  never a failed scan and never a silent '' that would be indistinguishable
 *  from a document-less record. */
function documentHashOfMdPath(mdPath: string): string {
	if (mdPath === '') return '';
	try {
		return headHashOf(readFileSync(mdPath, 'utf8'));
	} catch {
		return headHashOf(undefined);
	}
}

/**
 * A BUILD record's .md path: the derived path only when that file exists and
 * its head carries THIS record's artifact marker, else ''. Two older shapes
 * fail: a record without `epicCreatedAt` whose build began on a later day than
 * its work item derives a folder that does not exist, and a BUILD.md written
 * before the marker was introduced cannot be resolved by the content and
 * decision calls. Such a record is listed by its id with no path.
 */
function buildRecordMdPath(repoPath: string, artifactId: string, meta: Readonly<Record<string, unknown>>): string {
	const derived = deriveMdPath(repoPath, 'BUILD', meta);
	if (derived === '' || !existsSync(derived)) return '';
	let head: string;
	try {
		const fd = openSync(derived, 'r');
		try {
			// 4 bytes a character at most: the head is whole however it is encoded.
			const buf = Buffer.alloc(MARKER_HEAD_CHARS * 4);
			head = buf.toString('utf8', 0, readSync(fd, buf, 0, buf.length, 0)).slice(0, MARKER_HEAD_CHARS);
		} finally {
			closeSync(fd);
		}
	} catch {
		return '';
	}
	return head.includes(`<!-- insrc:artifact ${artifactId} -->`) ? derived : '';
}

/** The artifact id of the work item the meta belongs to: the Story (`STORY-<h>-s1`) or the Epic (`EPIC-<h>`), or the
 *  SPEC or ISSUE id for a run that has no Epic hash; undefined when the meta carries no valid hash. */
function deriveWorkItemId(meta: Record<string, unknown>): string | undefined {
	const epicHash = str(meta['epicHash']);
	if (epicHash !== undefined) {
		const story = str(meta['storyId']);
		return ArtifactIds.tryMake(story !== undefined ? { kind: 'STORY', epicHash, story } : { kind: 'EPIC', epicHash });
	}
	const specHash = str(meta['specHash']);
	if (specHash !== undefined) return ArtifactIds.tryMake({ kind: 'SPEC', epicHash: specHash });
	const issueHash = str(meta['issueHash']);
	return issueHash !== undefined ? ArtifactIds.tryMake({ kind: 'ISSUE', epicHash: issueHash }) : undefined;
}

/** A short human label for the list. Prefers the artifact body's own title
 *  (SPEC/ISSUE), else the work item's artifact id, else the file identity. */
function deriveTitle(
	kind: PendingKind, meta: Record<string, unknown>, body: Record<string, unknown>,
	workItemId: string | undefined, artifactId: string,
): string {
	const bodyTitle = str(body['title']);
	if (bodyTitle !== undefined) return bodyTitle;
	// An AMD amendment carries its rationale, not a title: label it by id.
	if (kind === 'AMD') return `Amendment ${artifactId}`;
	if (workItemId !== undefined) return `${kind} ${workItemId}`;
	return artifactId;
}

/** Best-effort rendered .md path under docs/. Returns '' when the meta lacks
 *  the fields needed to resolve it (the list still shows kind + title). Also the
 *  delivery read model's fallback when a record's work-item folder is not found. */
export function deriveMdPath(repoPath: string, kind: ArtifactKind, meta: Readonly<Record<string, unknown>>): string {
	const hash = str(meta['epicHash']) ?? str(meta['specHash']) ?? str(meta['issueHash']);
	const createdAt = str(meta['epicCreatedAt']);
	if (hash === undefined || createdAt === undefined) return '';
	// A brainstorm SPEC artifact is always written under docs/standalone/ (storage.ts
	// pathsForWorkflow's 'brainstorm' branch), regardless of meta.standalone, and that
	// write path never stamps the flag back — so the generic check below would
	// otherwise resolve 'epic' and read from the wrong folder.
	const workItemKind: WorkItemKind = kind === 'SPEC' || meta['standalone'] === true ? 'standalone' : 'epic';
	const slug = str(meta['epicSlug']) ?? hash;
	try {
		const story = str(meta['storyId']);
		return resolveArtifactMdPath(repoPath, { epicHash: hash, epicCreatedAt: createdAt, ...(story !== undefined ? { story } : {}) }, kind, workItemKind, slug);
	} catch {
		return '';
	}
}

function str(v: unknown): string | undefined {
	return typeof v === 'string' && v.length > 0 ? v : undefined;
}
