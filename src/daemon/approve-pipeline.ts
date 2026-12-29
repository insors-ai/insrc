/*---------------------------------------------------------------------------------------------
 *  Copyright (c) Procix Software India. All rights reserved.
 *  Licensed under the MIT License. See License.txt in the project root for license information.
 *--------------------------------------------------------------------------------------------*/

/**
 * The approve pipeline at the daemon (Story s10): what follows an approval, step by step, each reported as a follow-on entry.
 *
 *   1. the Task reconciliation of a plan ('tasks-sync')
 *      -- withTracker false stops here --
 *   2. publishing the approved document to the tracker ('tracker-push')
 *   3. the check-in commit ('artifact-commit')
 *   4. attaching the approved document to its unit's issue ('document-attach') and the commit that records it ('attach-commit')
 *
 * A step stopped by a denied tool call (ToolDenied) is reported with ok false and the denial, and no later step runs for that artifact.
 * A denial is caught only here, at a step boundary; an ordinary failure keeps its old handling inside the step.
 */

import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { basename, join } from 'node:path';

import { getLogger } from '../shared/logger.js';
import type { ApprovalResult, FollowOnOutcome, WorkflowApproveResult } from '../workflow/gates.js';
import { resolveGithubConfig } from '../workflow/config/github.js';
import { FileSidecarStore } from '../workflow/artifact-core/sidecar-store.js';
import {
	ARTIFACTS_DIR, buildArtifactPaths, defineArtifactId, defineArtifactPaths, extendArtifactPaths, hldArtifactPaths, issueArtifactPaths, testsArtifactPaths,
	lldArtifactPaths, planArtifactPaths, workItemAnchorCreatedAt, workItemKindOf,
} from '../workflow/storage.js';
import { ArtifactIds } from '../workflow/artifact-ids.js';
import { autoPushEpicOnHld, autoPushStoryOnLld, autoPushTasksOnPlan, openTracker } from '../workflow/tracker-auto.js';
import type { AutoPushResult } from '../workflow/tracker-auto.js';
import { attachApprovedDocument, companionsOf } from '../workflow/tracker/attach-unit.js';
import type { AttachUnitResult } from '../workflow/tracker/attach-unit.js';
import { commitAndPush } from '../workflow/tracker/commit-and-push-registry.js';
import type { CommitArtifactsResult } from '../workflow/tracker/github.js';
import { isToolDenied } from '../workflow/tracker/tool-denied.js';

/** The registry's reason for a check-in with nothing staged: the one no-op that counts as success. */
const NOTHING_TO_COMMIT = 'nothing to commit (already up to date)';
const checkedIn = (c: CommitArtifactsResult): boolean => c.committed || c.reason === NOTHING_TO_COMMIT;
import { unitHeadId } from '../workflow/tracker/unit-head.js';
import { isPlanJson, reconcilePlanFollowOn } from './tasks-sync.js';
import { readAmendment } from '../workflow/amendments/store.js';
import { isDefinitionNote } from '../workflow/amendments/types.js';

const log = getLogger('approve-pipeline');

type CommitFn = typeof commitAndPush;
let commitImpl: CommitFn = commitAndPush;
/** Test seam: the commit and push the check-in runs (default commitAndPush); call with no argument to restore it. */
export function _setCheckInCommitForTests(fn?: CommitFn): void { commitImpl = fn ?? commitAndPush; }

/** Commit + push the artifact files this approval wrote/patched, so the chain
 *  is portable (anyone who pulls has the canonical JSON + MD the next stage
 *  reads). Gated on the github tracker being enabled with `commitArtifacts`
 *  (default true); best-effort — a git failure never breaks the approval. */
export async function commitApprovedArtifacts(approval: ApprovalResult): Promise<CommitArtifactsResult | undefined> {
	let meta: { repoPath?: string; epicHash?: string; issueHash?: string; epicSlug?: string; storyId?: string; createdAt?: string; epicCreatedAt?: string; standalone?: boolean };
	try { meta = ((JSON.parse(readFileSync(approval.path, 'utf8')) as { meta?: typeof meta }).meta) ?? {}; }
	catch { return undefined; }
	const { repoPath, epicSlug, storyId } = meta;
	// an ISSUE is its own work item, keyed by its issueHash
	const epicHash = meta.epicHash ?? meta.issueHash;
	if (typeof repoPath !== 'string' || typeof epicHash !== 'string') return undefined;

	const cfg = await resolveGithubConfig(repoPath);
	if (cfg.type !== 'github' || cfg.commitArtifacts === false) return undefined;

	// sc2 folder args from the approved artifact's own meta — its epicCreatedAt
	// anchor is the Epic's define createdAt, so the Define (added alongside on
	// epic/story approvals) resolves to the same work-item folder.
	const anchor = workItemAnchorCreatedAt(meta);
	const kind = workItemKindOf(meta);

	// The files this approval touched (Story e1bfe4a4 s2): the approved artifact's json, md, change log and feedback lines and every
	// companion it lists that exists; the Define's json, md and change log where the approval belongs to an Epic's Define (an HLD, an
	// LLD or a Story extension, and the Define itself); and the head of the unit whose issue the push bound (the EPIC or STORY head).
	const files = new Set<string>();
	const add = (p: { md: string; json: string }) => { files.add(p.md); files.add(p.json); };
	const addHead = (id: string | undefined): void => { if (id !== undefined) for (const f of headFiles(repoPath, id)) files.add(f); };
	const id = basename(approval.path).replace(/\.json$/, '');
	const artifactKind = ArtifactIds.parse(id)?.kind;
	const story = typeof storyId === 'string' ? storyId : undefined;
	const withDefine = (): void => { add(defineArtifactPaths(repoPath, epicHash, anchor, kind, epicSlug)); addHead(defineArtifactId(epicHash)); };
	// a note's head carries no Epic folder of its own: the Define's page is found from the Define's own meta, where the
	// approval re-rendered it
	const addDefineOfNote = (): void => {
		addHead(defineArtifactId(epicHash));
		try {
			const define = (JSON.parse(readFileSync(join(repoPath, ARTIFACTS_DIR, `${defineArtifactId(epicHash)}.json`), 'utf8')) as { meta: Record<string, unknown> }).meta;
			files.add(defineArtifactPaths(repoPath, epicHash, workItemAnchorCreatedAt(define), workItemKindOf(define), typeof define['epicSlug'] === 'string' ? define['epicSlug'] : undefined).md);
		} catch (err) { log.warn({ id, err: (err as Error).message }, 'definition note check-in: the Define page path could not be read'); }
	};
	// a definition note (Story e1bfe4a4 s6) also re-rendered the Define page: the Define's json, md and log go with it
	if (artifactKind === 'AMD') { if (isDefinitionNoteHead(repoPath, id)) addDefineOfNote(); /* its own head and the records it flagged, below */ }
	else if (approval.workflow === 'design.epic') { add(hldArtifactPaths(repoPath, epicHash, anchor, kind, epicSlug)); withDefine(); }
	else if (approval.workflow === 'design.story' && story !== undefined) {
		add(lldArtifactPaths(repoPath, epicHash, story, anchor, kind, epicSlug)); withDefine();
		// publishing the Story ensures its parent Epic issue, which can write the Epic head
		addHead(unitHeadId({ unit: 'epic', epicHash }));
	}
	else if (approval.workflow === 'plan' && story !== undefined) { add(planArtifactPaths(repoPath, epicHash, story, anchor, kind, epicSlug)); }
	else if (artifactKind === 'EXT' && story !== undefined) { add(extendArtifactPaths(repoPath, epicHash, story, anchor, kind, epicSlug)); withDefine(); }
	else if (artifactKind === 'ISSUE') { add(issueArtifactPaths(repoPath, epicHash, anchor, kind, epicSlug)); }
	else if (artifactKind === 'BUILD' && story !== undefined) {
		add(buildArtifactPaths(repoPath, epicHash, story, anchor, kind, epicSlug));
		add(testsArtifactPaths(repoPath, epicHash, story, anchor, kind, epicSlug));
		// completing the Story writes its PLAN and TESTS heads, and can complete the Epic too
		addHead(ArtifactIds.make({ kind: 'TESTS', epicHash, story }));
		addHead(ArtifactIds.make({ kind: 'PLAN', epicHash, story }));
		addHead(unitHeadId({ unit: 'epic', epicHash }));
		// the completion ensures a STORY head for every Story the Define declares
		for (const sid of storyHeadIds(repoPath, epicHash)) addHead(sid);
	}
	else { withDefine(); }

	addHead(id);
	// the records this approval flagged as drifted (Story e1bfe4a4 s3): their heads and logs changed with it. Read from disk as
	// well as from the result, so a retried check-in of an approval that already stands still commits them.
	// An amendment and a BUILD flag records, and a bugfix BUILD flags those its ISSUE names (anywhere in the repository,
	// with the ISSUE as cause): read them back from disk too, for a retry.
	const flaggedOnDisk = artifactKind === 'AMD' || artifactKind === 'BUILD' ? flaggedBy(repoPath, epicHash, id) : [];
	if (artifactKind === 'BUILD') flaggedOnDisk.push(...flaggedBy(repoPath, undefined, ArtifactIds.make({ kind: 'ISSUE', epicHash })));
	for (const flagged of new Set([...(approval.driftFlagged ?? []), ...flaggedOnDisk])) addHead(flagged);
	for (const rel of companionsOf(repoPath, id)) { const abs = join(repoPath, rel); if (existsSync(abs)) files.add(abs); }
	if (artifactKind !== 'AMD') addHead(unitHeadOf(approval.workflow, epicHash, storyId));
	const result = await commitImpl(repoPath, [...files], `chore(workflow): ${approval.workflow} approved — check in artifacts + tracker refs`);
	log.info({ workflow: approval.workflow, committed: result.committed, pushed: result.pushed, reason: result.reason }, 'approve: artifact check-in');
	return result;
}

/** Whether the AMD head `id` is a definition note; false when it cannot be read. */
function isDefinitionNoteHead(repoPath: string, id: string): boolean {
	try { return isDefinitionNote(readAmendment(repoPath, id).amendment); } catch { return false; }
}

const isAmendmentPath = (path: string): boolean => ArtifactIds.parse(basename(path).replace(/\.json$/, ''))?.kind === 'AMD';

/** The heads of the Epic `epicHash` whose drift flag names `causeId` as its upstream. */
function flaggedBy(repoPath: string, epicHash: string | undefined, causeId: string): string[] {
	try {
		return readdirSync(join(repoPath, ARTIFACTS_DIR))
			.filter(n => n.endsWith('.json') && (epicHash === undefined || n.includes(`-${epicHash}`)) && !n.startsWith(`${causeId}.`))
			.filter(n => {
				try {
					const meta = (JSON.parse(readFileSync(join(repoPath, ARTIFACTS_DIR, n), 'utf8')) as { meta?: { lifecycle?: { stale?: { upstream?: { entityId?: unknown } } } } }).meta;
					return meta?.lifecycle?.stale?.upstream?.entityId === causeId;
				} catch { return false; }
			})
			.map(n => n.slice(0, -'.json'.length));
	} catch { return []; }
}

/** The STORY heads of the Epic `epicHash` on disk. */
function storyHeadIds(repoPath: string, epicHash: string): string[] {
	try {
		const prefix = `STORY-${epicHash}-`;
		return readdirSync(join(repoPath, ARTIFACTS_DIR)).filter(n => n.startsWith(prefix) && n.endsWith('.json')).map(n => n.slice(0, -'.json'.length));
	} catch { return []; }
}

/** The files of the head `id` that exist: its json and its change log and feedback lines. */
function headFiles(repoPath: string, id: string): string[] {
	const sidecar = new FileSidecarStore(repoPath);
	return [`${ARTIFACTS_DIR}/${id}.json`, sidecar.filesOf(id).log, sidecar.filesOf(id).feedback].map(rel => join(repoPath, rel)).filter(f => existsSync(f));
}

/** The head of the unit an approval belongs to: the EPIC head for a design.epic approval or an Epic-level one, else the STORY head. */
function unitHeadOf(workflow: string, epicHash: string, storyId: unknown): string | undefined {
	return unitHeadId({ unit: workflow === 'design.epic' || typeof storyId !== 'string' ? 'epic' : 'story', epicHash, ...(typeof storyId === 'string' ? { storyId } : {}) });
}

/** After the check-in commit the approved files are clean, so their permalinks name that commit: attach the approved document (and its
 *  companions) to the unit's issue, then commit the unit head that records the attachments, in a second commit. Without a commit
 *  there is nothing to link to, and the reason is stated. */
export async function attachApprovedDocuments(approval: ApprovalResult, commit: CommitArtifactsResult | undefined): Promise<{ attach: AttachUnitResult | { skipped: string }; commit?: CommitArtifactsResult } | undefined> {
	if (approval.workflow !== 'design.epic' && approval.workflow !== 'design.story' && approval.workflow !== 'plan') return undefined;
	let meta: { repoPath?: string; epicHash?: string; epicSlug?: string; storyId?: string; epicCreatedAt?: string; createdAt?: string; standalone?: boolean };
	try { meta = ((JSON.parse(readFileSync(approval.path, 'utf8')) as { meta?: typeof meta }).meta) ?? {}; }
	catch { return undefined; }
	const { repoPath, epicHash, epicSlug, storyId } = meta;
	if (typeof repoPath !== 'string' || typeof epicHash !== 'string') return undefined;
	if (commit === undefined) return { attach: { skipped: 'attachments skipped: the artifacts are not committed' } };
	const gate = await openTracker(repoPath);
	if ('skip' in gate) return undefined;
	const result = await attachApprovedDocument(approval.workflow, { repoPath, epicHash, ...(storyId !== undefined ? { storyId } : {}) }, gate.port);
	if ('error' in result || result.attached.length + result.reconciled.length === 0) return { attach: result };
	// the attachments are recorded on the unit's head
	const headId = unitHeadOf(approval.workflow, epicHash, storyId);
	if (headId === undefined) return { attach: result };
	// the head, and the log and feedback lines recording the attachment on it
	const second = await commitAndPush(repoPath, headFiles(repoPath, headId), `chore(workflow): ${approval.workflow} approved — record the attached documents`);
	log.info({ workflow: approval.workflow, committed: second.committed, pushed: second.pushed, reason: second.reason }, 'approve: attachment records check-in');
	return { attach: result, commit: second };
}


const DESIGN_WORKFLOWS = new Set(['design.epic', 'design.story', 'plan']);
/** Approvals that are checked in and nothing more: no publication, no attachment (Story e1bfe4a4 s2). An extension's workflow is define. */
const CHECK_IN_ONLY_WORKFLOWS = new Set(['define', 'issue', 'build']);

/** The published-document step of one approved artifact: epic, story or Task issues, by what was approved. */
async function publish(approval: ApprovalResult): Promise<AutoPushResult | undefined> {
	if (approval.workflow === 'design.epic')  return await autoPushEpicOnHld(approval.path);
	if (approval.workflow === 'design.story') return await autoPushStoryOnLld(approval.path);
	if (approval.workflow === 'plan')         return await autoPushTasksOnPlan(approval.path);
	return undefined;
}

/** The check-in of an approval that is only checked in: the artifact-commit entry, a denial reported the same way, or nothing when the tracker does not commit. */
async function checkInEntry(result: ApprovalResult, path: string): Promise<FollowOnOutcome | undefined> {
	let commit: CommitArtifactsResult | undefined;
	try { commit = await commitApprovedArtifacts(result); }
	catch (err) {
		if (!isToolDenied(err)) {
			log.warn({ workflow: result.workflow, err: (err as Error).message }, 'approve: the check-in failed');
			return { kind: 'artifact-commit', artifactPath: path, ok: false, note: (err as Error).message };
		}
		return deniedEntry('artifact-commit', path, 'the check-in commit', err);
	}
	if (commit === undefined) return undefined;
	return { kind: 'artifact-commit', artifactPath: path, ok: checkedIn(commit), commit, ...(commit.reason !== undefined ? { note: commit.reason } : {}) };
}

const deniedEntry = (kind: FollowOnOutcome['kind'], artifactPath: string, step: string, err: { toolId: string; reason: string }): FollowOnOutcome => ({
	kind, artifactPath, ok: false, denied: { toolId: err.toolId, reason: err.reason },
	note: `${step} stopped: ${err.toolId} was denied (${err.reason}); repeat the approval to finish it`,
});

/**
 * The pipeline after an approval, for every approved artifact: Task reconciliation of a plan, then (with `withTracker`) publication,
 * the check-in commit and the attachment. Never throws for a denial or an ordinary failure; each is the step's entry.
 */
export async function approvePipelineFollowOn(approved: WorkflowApproveResult['approved'], opts: { readonly withTracker: boolean }): Promise<FollowOnOutcome[]> {
	const out: FollowOnOutcome[] = [];
	for (const { path, result } of approved) {
		// An amendment is checked in, never published: its meta says design.epic, but it is not the HLD (Story e1bfe4a4 s3).
		if (CHECK_IN_ONLY_WORKFLOWS.has(result.workflow) || isAmendmentPath(path)) {
			if (opts.withTracker) {
				const entry = await checkInEntry(result, path);
				if (entry !== undefined) out.push(entry);
			}
			continue;
		}
		if (!DESIGN_WORKFLOWS.has(result.workflow)) continue;
		if (isPlanJson(path)) {
			const r = await reconcilePlanFollowOn(path);
			out.push(r.entry);
			if (r.stop) continue;
		}
		if (!opts.withTracker) continue;

		let tracker: AutoPushResult | undefined;
		try { tracker = await publish(result); }
		catch (err) {
			if (!isToolDenied(err)) throw err;
			out.push(deniedEntry('tracker-push', path, 'the publication', err));
			continue;
		}
		if (tracker !== undefined) out.push({ kind: 'tracker-push', artifactPath: path, ok: tracker.status !== 'failed', tracker, ...(tracker.status === 'failed' ? { note: tracker.reason } : {}) });

		// Commit + push AFTER the tracker push, so the checked-in MD carries the re-rendered `**Tracker:**` link and the issue bodies link the committed blob.
		let commit: CommitArtifactsResult | undefined;
		try { commit = await commitApprovedArtifacts(result); }
		catch (err) {
			if (isToolDenied(err)) out.push(deniedEntry('artifact-commit', path, 'the check-in commit', err));
			else {
				log.warn({ workflow: result.workflow, err: (err as Error).message }, 'approve: the check-in failed');
				out.push({ kind: 'artifact-commit', artifactPath: path, ok: false, note: (err as Error).message });
			}
			continue;
		}
		if (commit !== undefined) out.push({ kind: 'artifact-commit', artifactPath: path, ok: checkedIn(commit), commit, ...(commit.reason !== undefined ? { note: commit.reason } : {}) });

		let attached: { attach: AttachUnitResult | { skipped: string }; commit?: CommitArtifactsResult } | undefined;
		try { attached = await attachApprovedDocuments(result, commit); }
		catch (err) {
			if (isToolDenied(err)) { out.push(deniedEntry('document-attach', path, 'the attachment', err)); continue; }
			log.warn({ workflow: result.workflow, err: (err as Error).message }, 'approve: attaching the approved document failed');
			attached = { attach: { error: (err as Error).message } };
		}
		if (attached === undefined) continue;
		const failed = 'error' in attached.attach || ('failed' in attached.attach && attached.attach.failed.length > 0);
		out.push({ kind: 'document-attach', artifactPath: path, ok: !failed, attach: attached.attach, ...('error' in attached.attach ? { note: attached.attach.error } : 'skipped' in attached.attach && typeof attached.attach.skipped === 'string' ? { note: attached.attach.skipped } : {}) });
		if (attached.commit !== undefined) out.push({ kind: 'attach-commit', artifactPath: path, ok: attached.commit.committed || /nothing to commit/.test(attached.commit.reason ?? ''), commit: attached.commit, ...(attached.commit.reason !== undefined ? { note: attached.commit.reason } : {}) });
	}
	return out;
}
