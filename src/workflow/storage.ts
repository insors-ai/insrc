import { assertNoSessionPersistence } from '../shared/connection-persistence.js';
/*---------------------------------------------------------------------------------------------
 *  Copyright (c) Procix Software India. All rights reserved.
 *  Licensed under the MIT License. See License.txt in the project root for license information.
 *--------------------------------------------------------------------------------------------*/

/**
 * Storage helpers for workflow artifacts + run logs.
 *
 * Split between two on-disk locations:
 *
 *   docs/                    — human-facing markdown, in a NESTED, work-item-first
 *                              tree keyed by identity (sc2, see `./path-scheme.js`)
 *     epics/<slug>-E<date><hash8>/DEF.md HLD.md      — item-root singletons
 *     epics/<slug>-E<date><hash8>/S<nnn>/LLD.md …    — per-story artifacts
 *     standalone/<slug>-E<date><hash8>/…             — triage-routed features
 *
 *   .insrc/artifacts/        — canonical JSON, hidden, git-tracked,
 *                              named by HASH (the stable identity) — UNCHANGED
 *     DEF-<h16>.json
 *     HLD-<h16>.json
 *     LLD-<h16>-<storyId>.json
 *     AMD-<h16>-<n>.json     — Phase E amendments
 *
 *   ~/.insrc/workflow-runs/  — trace logs, OUTSIDE the repo, ephemeral
 *     <epicHash>/<workflow>-<runId>.jsonl
 *
 * `<h16>` is the canonical 16-char Epic hash (see `workflow/hash.ts`);
 * `<slug>` is the human-readable `meta.epicSlug` (a LABEL only — identity comes
 * from the `E<date><hash8>` segment, never the filename). The bare `<KIND>.md`
 * carries an `<!-- insrc:artifact <ID> -->` marker (see `artifactIdMarker`) so it
 * resolves back to its hash-named canonical `.json` (see `gates.jsonPathForMd`).
 * A caller that only needs the JSON uses `artifactJsonPath` (identity-free).
 *
 * Every write goes through `writeAtomic` — write to `<path>.tmp` then
 * rename — so a mid-write crash leaves the previous version intact.
 * Directories are created on demand.
 */

import { appendFileSync, existsSync, mkdirSync, readdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';

import { PATHS } from '../shared/paths.js';
import { ArtifactIds, MissingAnchorError, type PathIntent } from './artifact-ids.js';
import { fileSeg, resolveArtifactMdPath, type WorkItemKind } from './path-scheme.js';
import { assertLegalStatusChange, contentHash, reconcileLifecycle } from './artifact-core/lifecycle.js';
import type { ContentView } from './artifact-core/lifecycle.js';
import { ArtifactShapeError } from './artifact-core/types.js';
import type { Actor, Lifecycle, Signoff, Status } from './artifact-core/types.js';
import { emptyLifecycle } from './artifact-core/decode.js';

// ---------------------------------------------------------------------------
// Repo-relative dir constants
// ---------------------------------------------------------------------------

/** Root for canonical JSON artifacts INSIDE the repo. Hidden (dot-
 *  prefix) so it doesn't clutter the repo tree, but git-tracked so
 *  a shared reviewer sees exactly what the daemon produced. */
export const ARTIFACTS_DIR = '.insrc/artifacts';

/** Side-by-side stub dir (demo `stub` workflow). Retained: a stub's md + json
 *  sit side-by-side under one slug basename and it carries no work-item identity,
 *  so it stays flat rather than joining the nested sc2 tree. */
export const STUB_DIR    = 'docs/stub';

// The six flat per-type docs dirs (DEFINES/DESIGNS/PLANS/BUILDS/SPECS/REVIEWS)
// and their DOCS_ARTIFACT_DIRS allow-list are RETIRED (S002 sc2): every
// work-item artifact md now lives in the nested tree resolved by
// `./path-scheme.js` (docs/{epics|standalone}/<slug>-E<date><hash8>/[S<nnn>/]).

// ---------------------------------------------------------------------------
// Atomic write
// ---------------------------------------------------------------------------

/** Write `content` to `absPath` atomically. Creates parent dirs as
 *  needed. Uses `renameSync` which is atomic within a single
 *  filesystem — no partial writes visible to a concurrent reader.
 *
 *  Refuses when `absPath` looks suspicious (relative, or empty).
 *  Callers should validate paths themselves for the gitignore + is-
 *  under-repo checks; this function is a low-level primitive.
 */
export function writeAtomic(absPath: string, content: string): void {
	assertNoSessionPersistence();
	if (typeof absPath !== 'string' || absPath.length === 0) {
		throw new Error(`writeAtomic: empty path`);
	}
	if (!absPath.startsWith('/')) {
		throw new Error(`writeAtomic: path must be absolute (got '${absPath}')`);
	}
	mkdirSync(dirname(absPath), { recursive: true });
	const tmp = `${absPath}.tmp`;
	writeFileSync(tmp, content, 'utf8');
	renameSync(tmp, absPath);
}

// ---------------------------------------------------------------------------
// Artifact JSON writer (sc3): revision minting + tracker-block carry
// ---------------------------------------------------------------------------

/** `content` when the body, citations or anything a signoff covers changed;
 *  `meta-only` for stamps, review stamps, tracker patches and resolutions. */
export type WriteKind = 'content' | 'meta-only';

function isRecord(v: unknown): v is Record<string, unknown> {
	return typeof v === 'object' && v !== null && !Array.isArray(v);
}

/** `meta.revision` of a parsed artifact, or 0 when absent or malformed. */
export function readRevision(artifact: unknown): number {
	if (!isRecord(artifact) || !isRecord(artifact['meta'])) return 0;
	const r = artifact['meta']['revision'];
	return typeof r === 'number' && Number.isInteger(r) && r >= 0 ? r : 0;
}

/** The artifact already on disk, or undefined when there is none. An existing file that
 *  cannot be read or parsed throws and is left untouched: it must not restart its revision
 *  history or lose its tracker refs. */
function readPrior(path: string, replaceUnreadable: boolean): Record<string, unknown> | undefined {
	if (!existsSync(path)) return undefined;
	let parsed: unknown;
	try { parsed = JSON.parse(readFileSync(path, 'utf8')); }
	catch (err) { if (replaceUnreadable) return undefined; throw new Error(`writeArtifact: the existing artifact at ${path} cannot be read (${(err as Error).message}); it was left untouched`); }
	if (!isRecord(parsed)) { if (replaceUnreadable) return undefined; throw new Error(`writeArtifact: the existing artifact at ${path} is not a JSON object; it was left untouched`); }
	return parsed;
}

/** The whole prior `meta.tracker` block carried into a replacement: every
 *  key of `next` wins, `units` merge key by key. */
export function carryTracker(prior: unknown, next: unknown): Record<string, unknown> | undefined {
	const p = isRecord(prior) ? prior : undefined;
	const n = isRecord(next) ? next : undefined;
	if (p === undefined && n === undefined) return undefined;
	const merged: Record<string, unknown> = { ...(p ?? {}), ...(n ?? {}) };
	const pu = isRecord(p?.['units']) ? p['units'] : undefined;
	const nu = isRecord(n?.['units']) ? n['units'] : undefined;
	if (pu !== undefined || nu !== undefined) merged['units'] = { ...(pu ?? {}), ...(nu ?? {}) };
	return merged;
}

/**
 * The envelope of a content write with the binding and attachments of the head already on disk (s6). They are written only by
 * the tracker binding module, as meta-only patches, so a content write that prepares after a patch has to keep them: for an
 * existing head the on-disk values win over the caller's, and a head with no envelope yet takes what the caller gave.
 */
export function carryBinding(prior: unknown, next: unknown): Record<string, unknown> | undefined {
	if (!isRecord(prior)) return isRecord(next) ? next : undefined;
	const merged: Record<string, unknown> = { ...(isRecord(next) ? next : {}) };
	if (prior['binding'] !== undefined) merged['binding'] = prior['binding']; else delete merged['binding'];
	if (Array.isArray(prior['attachments'])) merged['attachments'] = prior['attachments'];
	return merged;
}

function withoutRevision(artifact: Record<string, unknown>): string {
	const meta = isRecord(artifact['meta']) ? { ...artifact['meta'] } : {};
	delete meta['revision'];
	return JSON.stringify({ ...artifact, meta });
}

function sameApartFromRevision(a: Record<string, unknown>, b: Record<string, unknown>): boolean {
	return withoutRevision(a) === withoutRevision(b);
}

/**
 * The single artifact JSON writer. Returns the `meta.revision` now on disk
 * (0 when the file has none).
 *
 *  - `content`: revision = (revision of the file already at `path`, or 0) + 1,
 *    unless the write changes nothing (then the revision is kept); the whole
 *    prior `meta.tracker` block, and the binding and attachments of the prior
 *    `meta.envelope`, are carried into `next`.
 *  - `meta-only`: the on-disk revision is copied into `next` (or left absent
 *    when the file has none), so a meta-only write never changes it.
 *
 * Throws `TypeError` (leaving the file untouched) when `next` is not an
 * object with a `meta` object.
 */
export function writeArtifact(path: string, next: unknown, kind: WriteKind, opts: { readonly replaceUnreadable?: boolean | undefined } = {}): number {
	const prepared = prepareArtifactWrite(path, next, kind, opts);
	writeAtomic(path, prepared.bytes);
	return prepared.revision;
}

const LIFECYCLE_STATUSES: readonly Status[] = [
	'draft', 'pending-review', 'approved', 'in-signoff', 'changes-requested', 'signed-off', 'rejected', 'completed', 'withdrawn', 'superseded',
];
const DEFAULT_ACTOR: Actor = { id: 'insrc:system', kind: 'system', properties: {} };

/** The description, body and citations of a raw head, with the lifecycle it carries (a draft one when it has none). */
function contentViewOf(head: Record<string, unknown>, revision: number): ContentView {
	const meta = isRecord(head['meta']) ? head['meta'] : {};
	const envelope = isRecord(meta['envelope']) ? meta['envelope'] : undefined;
	const lifecycle = isRecord(meta['lifecycle'])
		? meta['lifecycle'] as unknown as Lifecycle
		: { status: 'draft', revision: { number: revision, contentHash: '', at: '', by: DEFAULT_ACTOR }, signoffs: [] } satisfies Lifecycle;
	return {
		description: typeof envelope?.['description'] === 'string' ? envelope['description'] : '',
		payload:     { body: head['body'], citations: head['citations'] ?? [] },
		lifecycle,
	};
}

function reconcileLifecycleOf(
	prior: Record<string, unknown> | undefined, next: Record<string, unknown>, meta: Record<string, unknown>, revisionNumber: number,
	opts: { readonly by?: Actor | undefined; readonly at?: string | undefined },
): { readonly lifecycle: Lifecycle; readonly contentChanged: boolean } {
	const status = (meta['lifecycle'] as { status?: unknown }).status;
	if (!LIFECYCLE_STATUSES.includes(status as Status)) throw new ArtifactShapeError(`the lifecycle has an unknown status '${String(status)}'`);
	const priorRevision = readRevision(prior);
	const priorView = prior === undefined ? undefined : contentViewOf(prior, priorRevision);
	const nextView = contentViewOf({ ...next, meta }, priorRevision);
	// the number moves only with the content, whichever number the caller offers for a change
	const unchanged = priorView !== undefined
		&& contentHash(priorView.description, priorView.payload) === contentHash(nextView.description, nextView.payload);
	return reconcileLifecycle(priorView, nextView, unchanged ? priorView.lifecycle.revision.number : revisionNumber, opts.by ?? DEFAULT_ACTOR, opts.at ?? new Date().toISOString());
}

/** The Signoff entries a head's lifecycle carries (none when it has no lifecycle). */
function signoffsOfHead(meta: Record<string, unknown> | undefined): readonly Signoff[] {
	const lifecycle = meta?.['lifecycle'];
	return isRecord(lifecycle) && Array.isArray(lifecycle['signoffs']) ? lifecycle['signoffs'] as Signoff[] : [];
}

/**
 * The lifecycle a content write stores when the prior head has Signoff entries and the next head carries none (s8): the entries
 * are history the write must not lose, or the request a revision is sent back to could no longer be found. A next head with
 * no lifecycle gets the prior lifecycle when the content is unchanged, and a draft one holding the entries when it changed
 * (approval and review belong to the revision they were made at, so they are not carried). Undefined leaves the write as it was.
 */
function lifecycleKeepingSignoffs(prior: Record<string, unknown>, next: Record<string, unknown>, meta: Record<string, unknown>): Lifecycle | undefined {
	const priorMeta = isRecord(prior['meta']) ? prior['meta'] : undefined;
	const history = signoffsOfHead(priorMeta);
	if (history.length === 0 || signoffsOfHead(meta).length > 0) return undefined;
	if (isRecord(meta['lifecycle'])) return { ...meta['lifecycle'] as unknown as Lifecycle, signoffs: [...history] };
	const priorView = contentViewOf(prior, readRevision(prior));
	const nextView = contentViewOf({ ...next, meta }, readRevision(prior));
	if (contentHash(priorView.description, priorView.payload) === contentHash(nextView.description, nextView.payload)) return priorView.lifecycle;
	return { ...emptyLifecycle(readRevision(prior) + 1), signoffs: [...history] };
}

/**
 * A finished workflow artifact with the lifecycle its write should store. No prior head, or one with no lifecycle: a draft. A prior
 * lifecycle with unchanged content: that lifecycle. A prior lifecycle with changed content: a draft for the new revision that keeps
 * the Signoff entries, because approval and review belong to the revision they were made at.
 */
export function withWorkflowLifecycle<T>(path: string, next: T): T {
	if (!isRecord(next) || !isRecord(next['meta'])) return next;   // writeArtifact refuses it
	const prior = readPrior(path, false);
	const priorLifecycle = isRecord(prior?.['meta']) ? prior['meta']['lifecycle'] : undefined;
	if (prior === undefined || !isRecord(priorLifecycle)) return { ...next, meta: { ...next['meta'], lifecycle: emptyLifecycle(0) } };
	const revision = readRevision(prior);
	const priorView = contentViewOf(prior, revision);
	const nextView = contentViewOf(next, revision);
	const lifecycle = contentHash(priorView.description, priorView.payload) === contentHash(nextView.description, nextView.payload)
		? priorView.lifecycle
		: { ...emptyLifecycle(revision + 1), signoffs: [...signoffsOfHead(prior['meta'] as Record<string, unknown>)] };
	return { ...next, meta: { ...next['meta'], lifecycle } };
}

/** What a write would put on disk. */
export interface PreparedArtifactWrite {
	/** The exact file text. */
	readonly bytes:          string;
	/** The `meta.revision` the file will carry (0 when it has none). */
	readonly revision:       number;
	/** True for a `content` write that changes the artifact, including a first write. */
	readonly contentChanged: boolean;
}

/**
 * The pure half of {@link writeArtifact}: reads the file already at `path` (if any)
 * and returns the bytes, revision and whether content changed. Writes nothing.
 * Throws as `writeArtifact` does.
 */
export function prepareArtifactWrite(
	path: string, next: unknown, kind: WriteKind,
	opts: { readonly replaceUnreadable?: boolean | undefined; readonly by?: Actor | undefined; readonly at?: string | undefined; readonly clearSignoffs?: boolean | undefined } = {},
): PreparedArtifactWrite {
	assertNoSessionPersistence();
	if (!isRecord(next) || !isRecord(next['meta'])) {
		throw new TypeError(`writeArtifact: ${path}: the artifact must be an object with a meta object`);
	}
	const prior = readPrior(path, opts.replaceUnreadable === true);
	const priorMeta = isRecord(prior?.['meta']) ? prior['meta'] : undefined;
	const meta: Record<string, unknown> = { ...next['meta'] };
	let contentChanged = false;
	if (kind === 'content') {
		const tracker = carryTracker(priorMeta?.['tracker'], meta['tracker']);
		if (tracker !== undefined) meta['tracker'] = tracker;
		const envelope = carryBinding(priorMeta?.['envelope'], meta['envelope']);
		if (envelope !== undefined) meta['envelope'] = envelope;
		// A content write that changes nothing keeps the revision: the revision
		// names the content, so rewriting identical content must not invalidate
		// anything bound to it.
		// A head that carries meta.lifecycle is judged by the canonical hash of its description, body and
		// citations instead, so metadata and key order cannot mint a revision.
		// A prior head with Signoff entries keeps them through the write (s8) -- EXCEPT when the caller (the
		// 'correct' lifecycle operation) explicitly says the signoffs it already cleared must stay cleared: an
		// ordinary content change bumps revision.number, so a kept signoff (tagged with the OLD number) stops
		// matching signoffViewOf's own current-revision lookup on its own; 'correct' never bumps that number
		// (lifecycle.ts's own invariant), so the usual "keep them, they'll naturally stop applying" reasoning
		// does not hold for it (code review round 2 finding 3) -- it has to clear them for real.
		const kept = prior === undefined || opts.clearSignoffs === true ? undefined : lifecycleKeepingSignoffs(prior, next, meta);
		if (kept !== undefined) meta['lifecycle'] = kept;
		const unchanged = !isRecord(meta['lifecycle']) && prior !== undefined && sameApartFromRevision(prior, { ...next, meta });
		if (isRecord(meta['lifecycle'])) {
			const reconciled = reconcileLifecycleOf(prior, next, meta, readRevision(prior) + 1, opts);
			meta['lifecycle'] = reconciled.lifecycle;
			if (reconciled.contentChanged) {
				meta['revision'] = readRevision(prior) + 1;
				contentChanged = true;
			} else if (priorMeta !== undefined && 'revision' in priorMeta) meta['revision'] = priorMeta['revision'];
			else delete meta['revision'];
		} else if (unchanged) {
			if (priorMeta !== undefined && 'revision' in priorMeta) meta['revision'] = priorMeta['revision'];
			else delete meta['revision'];
		} else {
			meta['revision'] = readRevision(prior) + 1;
			contentChanged = true;
		}
	} else {
		// A meta-only write never moves the revision: the lifecycle keeps the revision (number, hash, time, author) already stored.
		const priorLifecycle = priorMeta?.['lifecycle'];
		if (isRecord(meta['lifecycle']) && isRecord(priorLifecycle) && isRecord(priorLifecycle['revision'])) {
			// a status change without a content change has to be a step of the closed table, whichever kind of write makes it
			const from = priorLifecycle['status'] as Status;
			const to = meta['lifecycle']['status'] as Status;
			if (!LIFECYCLE_STATUSES.includes(to)) throw new ArtifactShapeError(`the lifecycle has an unknown status '${String(to)}'`);
			if (LIFECYCLE_STATUSES.includes(from)) assertLegalStatusChange(from, to);
			meta['lifecycle'] = { ...meta['lifecycle'], revision: priorLifecycle['revision'] };
		}
		if (priorMeta !== undefined && 'revision' in priorMeta) meta['revision'] = priorMeta['revision'];
		else delete meta['revision'];
	}
	const out = { ...next, meta };
	return { bytes: JSON.stringify(out, null, 2) + '\n', revision: readRevision(out), contentChanged };
}

// ---------------------------------------------------------------------------
// Workflow-runs jsonl
// ---------------------------------------------------------------------------

/** Directory holding this Epic's jsonl traces. Keyed by the Epic
 *  hash — every workflow for the Epic (define / design.epic /
 *  design.story per Story / tracker.*) writes into the same dir. */
export function runsDirFor(epicHash: string): string {
	return join(PATHS.insrc, 'workflow-runs', epicHash);
}

/** Path to the jsonl trace for a single (workflow, runId). */
export function runLogPathFor(
	epicHash: string,
	workflow: string,
	runId:    string,
): string {
	return join(runsDirFor(epicHash), `${workflow}-${runId}.jsonl`);
}

/** Append one line to the run's jsonl. Records are best-effort: a
 *  failing append never aborts the run (logging failure is worse
 *  than losing a trace line). */
export function appendRunLog(
	epicHash: string,
	workflow: string,
	runId:    string,
	record:   Record<string, unknown>,
): void {
	assertNoSessionPersistence();
	const path = runLogPathFor(epicHash, workflow, runId);
	try {
		mkdirSync(dirname(path), { recursive: true });
		appendFileSync(path, JSON.stringify(record) + '\n', 'utf8');
	} catch { /* trace is best-effort */ }
}

/** Rolling, tailable progress log at `~/.insrc/progress.log`. Long
 *  `workflow.run` / `analyze.run` operations append one human line per phase
 *  here so a user can WATCH progress live (`tail -f ~/.insrc/progress.log`, or
 *  a controller relays it via a monitor) — independent of whether the calling
 *  MCP client surfaces `notifications/progress`. Best-effort. */
export function appendProgressLog(runId: string, op: string, phase: string, detail?: string): void {
	assertNoSessionPersistence();
	try {
		const ts = new Date().toISOString().slice(11, 19);
		const line = `[${ts}] ${op} ${runId} · ${phase}${detail !== undefined && detail.length > 0 ? ' — ' + detail : ''}\n`;
		appendFileSync(join(PATHS.insrc, 'progress.log'), line, 'utf8');
	} catch { /* best-effort */ }
}

// ---------------------------------------------------------------------------
// Canonical artifact IDs (hash-based) + in-markdown resolution marker
// ---------------------------------------------------------------------------

// `fileSeg` is homed in `./path-scheme.js` (imported above) so this module can
// delegate its md paths to the resolver without an import cycle.

/** Canonical `.json` basename ID for a Define artifact (hash-based —
 *  this is the stable identity, independent of the display slug). */
export function defineArtifactId(epicHash: string): string { return ArtifactIds.make({ kind: 'DEF', epicHash }); }
/** Canonical `.json` basename ID for an HLD artifact. */
export function hldArtifactId(epicHash: string): string { return ArtifactIds.make({ kind: 'HLD', epicHash }); }
/** Canonical `.json` basename ID for an LLD artifact. */
export function lldArtifactId(epicHash: string, storyId: string): string {
	return ArtifactIds.make({ kind: 'LLD', epicHash, story: storyId });
}
/** Canonical `.json` basename ID for a Plan artifact — one per Story. */
export function planArtifactId(epicHash: string, storyId: string): string {
	return ArtifactIds.make({ kind: 'PLAN', epicHash, story: storyId });
}
/** Canonical `.json` basename ID for a Build artifact — one per Story. */
export function buildArtifactId(epicHash: string, storyId: string): string {
	return ArtifactIds.make({ kind: 'BUILD', epicHash, story: storyId });
}
/** Canonical `.json` basename ID for a brainstorm SpecArtifact (S006/sc1) —
 *  hash-based identity, independent of the display slug. Not Epic-scoped. */
export function specArtifactId(specHash: string): string { return ArtifactIds.make({ kind: 'SPEC', epicHash: specHash }); }
/** Canonical `.json` basename ID for a bugfix IssueArtifact (sc2 / S002) —
 *  hash-based identity, independent of the display slug. Like a SPEC, the issue
 *  is its own first-stage work item, keyed by its own run-derived `issueHash`. */
export function issueArtifactId(issueHash: string): string { return ArtifactIds.make({ kind: 'ISSUE', epicHash: issueHash }); }
/** Canonical `.json` basename ID for a code-review record (code-review S006 /
 *  sc4) — one per Story, in its OWN `CR-` namespace so it never collides with
 *  or overwrites the design-artifact review or the `BUILD-` record. */
export function codeReviewArtifactId(epicHash: string, storyId: string): string {
	return ArtifactIds.make({ kind: 'CR', epicHash, story: storyId });
}

/** The id prefix of a Story's test record. */
export const TESTS_ID_PREFIX = 'TESTS-';

/** A Story's test record: what the build validation gate ran for each Task and
 *  what each test case did. Its own namespace, like `CR-`: it is a record, not
 *  an approvable artifact. */
export function testsArtifactId(epicHash: string, storyId: string): string {
	return ArtifactIds.make({ kind: 'TESTS', epicHash, story: storyId });
}

/** The id prefix of a Story's VerificationReceipt record, the direct peer of
 *  `TESTS_ID_PREFIX` for a security review round. */
export const RECEIPTS_ID_PREFIX = 'RECEIPTS-';

/** A Story's receipts record: one VerificationReceipt per sandbox/mutation
 *  checkpoint run, for a security review round. Its own namespace, like
 *  `TESTS-`: it is a record, not an approvable artifact. */
export function receiptsArtifactId(epicHash: string, storyId: string): string {
	return ArtifactIds.make({ kind: 'RECEIPTS', epicHash, story: storyId });
}

/** The work item's stable anchor createdAt — the record's `meta.epicCreatedAt`
 *  stamp. This is the value the md-path resolver keys the `E<date>` folder
 *  segment on, so every artifact of one work item lands in one folder. Pure:
 *  reads meta only, and never falls back to the record's own `createdAt` or to
 *  the clock, because either would fork the folder on a day boundary.
 *
 *  @throws {MissingAnchorError} when the record carries no stamp. */
export function workItemAnchorCreatedAt(meta: { readonly epicCreatedAt?: string | undefined }): string {
	const stamp = meta.epicCreatedAt;
	if (typeof stamp !== 'string' || stamp.length === 0) {
		throw new MissingAnchorError(
			'this record carries no epicCreatedAt, so its work-item folder cannot be located; ' +
			'a record stored before the s9 conversion has to be stamped by it',
		);
	}
	return stamp;
}

/** The sc2 top-level split for an artifact: `standalone` for a triage-routed
 *  feature (`meta.standalone === true`), else `epic`. A brainstorm SpecArtifact
 *  precedes the Epic chain and is always its own standalone work item, so SPEC
 *  callers pass `'standalone'` directly rather than through this. */
export function workItemKindOf(meta: { readonly standalone?: boolean | undefined }): WorkItemKind {
	return meta.standalone === true ? 'standalone' : 'epic';
}

/** Read an Epic's anchor createdAt = its `define` artifact's `meta.createdAt`,
 *  the stable timestamp every epic-parented artifact's folder segment is keyed
 *  on. Best-effort: returns `undefined` when the DEF is absent or unreadable
 *  (callers fall back to the artifact's own createdAt). Reads the hash-flat JSON
 *  store — the epic's DEF always pre-exists before any HLD/LLD/PLAN/BUILD/CR, so
 *  this is a finalize-time stamp helper, never called during path resolution. */
/**
 * S001/t7 — the work item's LABEL, inherited from its definition head.
 *
 * The one shape shared by every finalizer that has to name a work item's folder:
 * take the definition head's slug when it has one, otherwise derive a fresh one.
 * An EMPTY slug counts as absent, so a stored empty string can never compose a
 * folder name beginning with '-'.
 *
 * Extracted so it is reachable by a test. The two orchestrator finalizers that
 * carried this inline are module-private `async` functions with no seam, which is
 * how t3's and t4a's changes came to be the only ones in this Story with no
 * covering test — the mutation sweep at t7 caught both as mutations that did not
 * bite, because there was nothing asserting on them.
 */
export function inheritedEpicSlug(repoPath: string, epicHash: string, fallback: string): string {
	const inherited = readEpicDefinitionCore(repoPath, epicHash).epicSlug;
	return inherited !== undefined && inherited.length > 0 ? inherited : fallback;
}

/**
 * S001/t7 — the work item's PLACEMENT (`docs/epics` vs `docs/standalone`),
 * inherited from its definition head with an optional caller-supplied fallback
 * (the LLD's own flag, where the caller has one).
 *
 * Returns `true` ONLY for an explicit true, so callers can spread
 * `...(flag === true ? { standalone: true } : {})` and never write a `false`.
 * Writing false is what an earlier fix removed: it flipped a standalone record at
 * completion time, relocating its markdown out of docs/standalone and orphaning
 * the original. Omitting the key instead lets mergeWithPrior carry a prior true
 * forward, so that bug cannot return through this path.
 */
export function inheritedStandalone(
	repoPath: string,
	epicHash: string,
	fallback?: boolean | undefined,
): boolean | undefined {
	return readEpicDefinitionCore(repoPath, epicHash).standalone ?? fallback;
}

/**
 * A STORY's placement: {@link inheritedStandalone} widened by one more source,
 * the Story's own LLD.
 *
 * The definition head alone is not enough. A triage-routed Small story has NO
 * definition head — its only upstream artifact is a standalone LLD — so a
 * head-only read returned nothing, the BUILD record was written without its
 * `standalone` flag, and it was filed under docs/epics/ with a raw-hash folder
 * name (ISSUE-0855311b). The head still wins when both speak, for the reason
 * ISSUE-3a98d279 gives: the head is authoritative, the LLD is the fallback.
 *
 * Same contract as {@link inheritedStandalone}: callers write only an explicit
 * true, never a false.
 */
export function inheritedStoryStandalone(
	repoPath: string,
	epicHash: string,
	storyId:  string,
	fallback?: boolean | undefined,
): boolean | undefined {
	return readEpicDefinitionCore(repoPath, epicHash).standalone
		?? readArtifactCore(repoPath, lldArtifactId(epicHash, storyId)).standalone
		?? fallback;
}

/**
 * The Epic's creation time, resolved from the work item's head by kind: a DEF or
 * ISSUE head contributes its own `createdAt` (it IS the Epic's origin); a
 * standalone LLD head contributes only its stamped `epicCreatedAt`, because the
 * LLD's own clock is just the day it happened to be written. `undefined` when
 * there is no head or the head carries no usable time.
 *
 * This is the one place the Epic's creation time is resolved. It never returns
 * the current time and never an unstamped record's own `createdAt`.
 */
export function resolveEpicAnchor(repoPath: string, epicHash: string): string | undefined {
	const createdAt = readEpicDefinitionCore(repoPath, epicHash).createdAt;
	return createdAt !== undefined && createdAt.length > 0 ? createdAt : undefined;
}

/**
 * The Epic's creation time for a producer that cannot proceed without it: the same resolution as
 * {@link resolveEpicAnchor}, but a work item with no anchor raises {@link MissingAnchorError} instead of
 * returning `undefined`, so the caller fails before it writes a file or calls out.
 *
 * @throws {MissingAnchorError} when the work item's head carries no usable time.
 */
export function requireEpicAnchor(repoPath: string, epicHash: string): string {
	const anchor = resolveEpicAnchor(repoPath, epicHash);
	if (anchor === undefined) {
		throw new MissingAnchorError(
			`no Epic anchor for ${epicHash}: its head (a Define, an Issue or a stamped standalone LLD) carries no creation time`,
		);
	}
	return anchor;
}

/**
 * The `meta.epicCreatedAt` a ROOT producer stores: the anchor that already exists
 * for the work item, else the root record's own creation time (it is the first
 * record, so its clock is the Epic's). Called only by the root producers
 * (finalizeDefine, finalizeBrainstorm, finalizeIssue, finalizeStandaloneLld);
 * every later record reads the stamp instead of using its own clock.
 */
export function stampRootAnchor(repoPath: string, epicHash: string, ownCreatedAt: string): string {
	return resolveEpicAnchor(repoPath, epicHash) ?? ownCreatedAt;
}

/** A work item's epic-level properties, as carried on its definition artifact.
 *
 *  These three travel together because they answer one question — where does
 *  this work item's folder live and what is it called — and because a single
 *  read is what lets {@link readEpicDefinitionCore} express the
 *  DEF-equals-ISSUE equivalence in exactly one place. */
export interface EpicDefinitionCore {
	readonly createdAt?:  string;
	readonly epicSlug?:   string;
	readonly standalone?: boolean;
	/** Which artifact headed the work item. Set only by
	 *  {@link readEpicDefinitionCore}, never by a single-artifact read. */
	readonly headKind?:   WorkItemHeadKind;
}

/** The artifact kinds that can head a work item, in precedence order. */
export type WorkItemHeadKind = 'DEF' | 'ISSUE' | 'LLD';

/** Read `meta.createdAt` + `meta.epicSlug` + `meta.standalone` from a canonical
 *  artifact JSON. Best-effort — returns `{}` when absent/unreadable.
 *
 *  `standalone` is reported only when it is genuinely a boolean, so a malformed
 *  value is indistinguishable from an absent one. That matters downstream:
 *  `workItemKindOf` treats only an explicit `true` as standalone, and this read
 *  must not manufacture one. */
function readArtifactCore(repoPath: string, artifactId: string): EpicDefinitionCore {
	assertNoSessionPersistence();
	const json = join(repoPath, ARTIFACTS_DIR, `${artifactId}.json`);
	if (!existsSync(json)) return {};
	try {
		const parsed = JSON.parse(readFileSync(json, 'utf8')) as {
			meta?: { createdAt?: unknown; epicSlug?: unknown; standalone?: unknown };
		};
		const createdAt  = typeof parsed.meta?.createdAt  === 'string'  ? parsed.meta.createdAt  : undefined;
		const epicSlug   = typeof parsed.meta?.epicSlug   === 'string'  ? parsed.meta.epicSlug   : undefined;
		const standalone = typeof parsed.meta?.standalone === 'boolean' ? parsed.meta.standalone : undefined;
		return {
			...(createdAt  !== undefined ? { createdAt }  : {}),
			...(epicSlug   !== undefined ? { epicSlug }   : {}),
			...(standalone !== undefined ? { standalone } : {}),
		};
	} catch {
		return {};
	}
}

/** An artifact's stamped `meta.epicCreatedAt`, when it carries a non-empty one.
 *  Best-effort like {@link readArtifactCore}: absent, unreadable or malformed is
 *  `undefined`. Kept out of {@link EpicDefinitionCore} because it is a property
 *  of a downstream artifact, not of the definition head. */
function readEpicCreatedAtStamp(repoPath: string, artifactId: string): string | undefined {
	const json = join(repoPath, ARTIFACTS_DIR, `${artifactId}.json`);
	if (!existsSync(json)) return undefined;
	try {
		const stamp = (JSON.parse(readFileSync(json, 'utf8')) as { meta?: { epicCreatedAt?: unknown } }).meta?.epicCreatedAt;
		return typeof stamp === 'string' && stamp.length > 0 ? stamp : undefined;
	} catch {
		return undefined;
	}
}

/** The work item's HEAD artifact core: `DEF-<hash>` first, then
 *  `ISSUE-<hash>`, then the lowest-ordinal `LLD-<hash>-<story>` (a standalone
 *  feature's only head). `headKind` names which one answered. This is the one
 *  place the head order is decided: the tracker resolver's identity read
 *  delegates here, so naming and task resolution cannot disagree.
 *
 *  An ISSUE **is** a DEF — the epic-level definition artifact, formerly named
 *  DEF — so both answer the same question and the read ORDER is the only thing
 *  that distinguishes them.
 *
 *  FIRST-READABLE-WINS, not first-present-wins. `readArtifactCore` degrades a
 *  missing file AND a parse failure to `{}` alike, so a corrupt DEF falls
 *  through to the ISSUE rather than poisoning the result. "Readable" here means
 *  it yielded at least one usable field: a DEF that parses but carries none of
 *  the three is as useless as one that does not parse.
 *
 *  Never throws — no readable head is an empty result, which every caller
 *  already handles via its own fallback.
 */
export function readEpicDefinitionCore(repoPath: string, epicHash: string): EpicDefinitionCore {
	for (const [headKind, artifactId] of [
		['DEF',   defineArtifactId(epicHash)],
		['ISSUE', issueArtifactId(epicHash)],
	] as const) {
		const core = readArtifactCore(repoPath, artifactId);
		if (hasUsableField(core)) return { ...core, headKind };
	}

	// ISSUE-c00559b7 — a standalone feature writes no DEF and no ISSUE; its LLD is
	// the first artifact of the work item, so the LLD heads it. Without this the
	// tracker resolver could not see the work item at all, and the build tool
	// refused every task of its plan. Only the lowest-ordinal Story's LLD is
	// consulted, so every Story of the item shares one label and anchor; a
	// malformed one is no head, as before the fix.
	const lldId = lowestOrdinalLldId(repoPath, epicHash);
	if (lldId === undefined) return {};
	const lld = readArtifactCore(repoPath, lldId);
	if (!hasUsableField(lld)) return {};
	// A work item headed by an LLD has no DEF, so it is never an epic: report it
	// standalone even when a legacy LLD carries no flag, so every placement
	// consumer files it under docs/standalone. Its anchor is the one its own
	// folder is keyed on (workItemAnchorCreatedAt).
	// Only its stamp counts as the anchor; the LLD's own `createdAt` is dropped so
	// no consumer can mistake the day it was written for the Epic's creation time.
	const stamp = readEpicCreatedAtStamp(repoPath, lldId);
	const { createdAt: _own, ...rest } = lld;
	return {
		...rest,
		...(stamp !== undefined ? { createdAt: stamp } : {}),
		standalone: true,
		headKind:   'LLD',
	};
}

/** The ONE story id an ISSUE-anchored work item is taken to have: the bugfix
 *  route is exactly one story at ordinal 1. This constant is the single place
 *  the rule lives — the tracker resolver's story-existence check and the chain
 *  report's implied story both read it, so the two can never diverge again. */
export const IMPLIED_ISSUE_STORY_ID = 's1';

/** The story set an ISSUE declares: exactly one implied story
 *  ({@link IMPLIED_ISSUE_STORY_ID}), titled with the ISSUE's own title. An
 *  ISSUE carries no story list, so this single entry IS its declaration. */
export function impliedIssueStories(issue: { readonly body: { readonly title: string } }): readonly { readonly id: string; readonly title: string }[] {
	return [{ id: IMPLIED_ISSUE_STORY_ID, title: issue.body.title }];
}

/** A head is usable when it yielded at least one of the three epic-level fields. */
function hasUsableField(core: EpicDefinitionCore): boolean {
	return core.createdAt !== undefined || core.epicSlug !== undefined || core.standalone !== undefined;
}


/** The artifact id of the work item's lowest-ordinal Story LLD (`s1` before
 *  `s2`), or undefined when it has none. Ordinals compare
 *  numerically, with the id itself as the tie-break, so the pick is stable. */
function lowestOrdinalLldId(repoPath: string, epicHash: string): string | undefined {
	let files: readonly string[];
	try {
		files = readdirSync(join(repoPath, ARTIFACTS_DIR));
	} catch {
		return undefined;
	}
	const prefix = lldFilenamePrefix(epicHash);
	const storyIds = files
		.filter(f => f.startsWith(prefix) && f.endsWith('.json'))
		.map(f => f.slice(prefix.length, -'.json'.length))
		.filter(id => id.length > 0);
	if (storyIds.length === 0) return undefined;
	const [first] = [...storyIds].sort(compareStoryOrdinal);
	return first === undefined ? undefined : lldArtifactId(epicHash, first);
}

/** Orders Story ids by ordinal (`s2` before `s10`), the id
 *  itself breaking ties, so the pick is stable. The ONE rule for which Story's
 *  LLD heads a work item: the docs migrator sorts with it too, so the migrated
 *  folder and the runtime head can never disagree. */
export function compareStoryOrdinal(a: string, b: string): number {
	// The strict `s<n>` ordinal; an id that is not one sorts last.
	const ordinal = (id: string): number => ArtifactIds.storyOrdinal(id) ?? Number.MAX_SAFE_INTEGER;
	return ordinal(a) - ordinal(b) || a.localeCompare(b);
}

/** Resolve the sc2 folder args (anchor + top-level split + slug label) for a
 *  BUILD or TESTS record, which carries only minimal meta. The record must land
 *  in the SAME work-item folder as the story it builds, so the anchor is the
 *  first of: the persisted BUILD record's stamp, the persisted TESTS record's
 *  stamp, the Epic anchor resolved from the work item's head
 *  ({@link resolveEpicAnchor}), and — for a write only — the root the caller is
 *  about to stamp. A read that finds none of them raises
 *  {@link MissingAnchorError} instead of inventing a day.
 *
 *  @throws {MissingAnchorError} on a read with no anchor, or a write whose root
 *    carries no time. */
export function buildRecordFolderArgs(
	repoPath:   string,
	epicHash:   string,
	storyId:    string,
	standalone: boolean,
	intent:     PathIntent,
): { readonly epicCreatedAt: string; readonly workItemKind: WorkItemKind; readonly epicSlug: string | undefined } {
	// The LABEL comes from the DEFINITION HEAD on BOTH routes (ISSUE-3a98d279): the
	// nearest upstream (the LLD, on the standalone route) can have re-derived its
	// own slug, and a work item whose definition and LLD disagreed ended up with
	// two folders. The upstream label stays the FALLBACK so a work item with no
	// definition artifact keeps whatever label its LLD carries instead of
	// degrading to a raw-hash folder.
	const upstream = standalone
		? readArtifactCore(repoPath, lldArtifactId(epicHash, storyId))
		: readEpicDefinitionCore(repoPath, epicHash);
	const head = standalone ? readEpicDefinitionCore(repoPath, epicHash) : upstream;
	// An EMPTY stored label counts as ABSENT, matching inheritedEpicSlug's own
	// guard: fileSeg turns an empty label into the literal segment 'artifact'.
	const headLabel = head.epicSlug !== undefined && head.epicSlug.length > 0 ? head.epicSlug : undefined;

	const stamped = readEpicCreatedAtStamp(repoPath, buildArtifactId(epicHash, storyId))
		?? readEpicCreatedAtStamp(repoPath, testsArtifactId(epicHash, storyId))
		?? resolveEpicAnchor(repoPath, epicHash);
	return {
		epicCreatedAt: stamped ?? rootAnchor(intent, `${epicHash}/${storyId}`),
		workItemKind:  standalone ? 'standalone' : 'epic',
		epicSlug:      headLabel ?? upstream.epicSlug,
	};
}

/** The time a write may stamp when nothing anchors yet; a read has none. */
function rootAnchor(intent: PathIntent, what: string): string {
	if (intent.kind === 'write' && typeof intent.root.createdAt === 'string' && intent.root.createdAt.length > 0) {
		return intent.root.createdAt;
	}
	throw new MissingAnchorError(
		`no Epic anchor for ${what}: neither the records nor the work item's head carry one` +
		(intent.kind === 'write' ? ' and the write brought no root time' : ''),
	);
}

/**
 * The folder a Story's RECORDS (BUILD, code review) belong in, resolved from
 * the work item on disk rather than from whatever the calling writer happens to
 * be holding.
 *
 * ONE derivation for every record writer, so a Story's BUILD and its code review
 * cannot be filed apart. Each used to assemble these arguments itself: the BUILD
 * writer from its own `meta.standalone`, the code-review writer from the LLD it
 * had been handed, falling back to the build record it had been handed. A writer
 * holding neither — the MCP code-review path is given no build record — defaulted
 * to `epic`, no label and today's date, and wrote the review to
 * docs/epics/<hash>-E<today>/ (ISSUE-0855311b, ISSUE-b2e16601).
 *
 * Placement is the Story's ({@link inheritedStoryStandalone}), with the persisted
 * BUILD record's flag and then the caller's as fallbacks. The record's own anchor
 * is the persisted BUILD record's `createdAt`, so a review of a Trivial build
 * (no head, no LLD) lands in the folder that build was written to.
 *
 * When there is NO persisted BUILD record, a persisted test record stands in
 * for it: the gate writes a Story's test record before the judge, so on a first
 * validate turn it exists before any BUILD record does, and its `createdAt` and
 * flag are then the record anchor. The caller's own values come last.
 */
export function storyRecordFolderArgs(
	repoPath: string,
	epicHash: string,
	storyId:  string,
	fallback: { readonly standalone?: boolean | undefined },
	intent:   PathIntent,
): { readonly epicCreatedAt: string; readonly workItemKind: WorkItemKind; readonly epicSlug: string | undefined } {
	const build = readArtifactCore(repoPath, buildArtifactId(epicHash, storyId));
	const tests = build.createdAt === undefined ? readArtifactCore(repoPath, testsArtifactId(epicHash, storyId)) : {};
	const standalone = inheritedStoryStandalone(
		repoPath, epicHash, storyId, build.standalone ?? tests.standalone ?? fallback.standalone,
	) === true;
	return buildRecordFolderArgs(repoPath, epicHash, storyId, standalone, intent);
}

/**
 * The work-item identity a Story record was filed under, as the meta fields the
 * path resolver reads back (`epicSlug ?? hash`, `epicCreatedAt ?? createdAt`,
 * `standalone`). A ledger writer (BUILD, TESTS, CR) resolves its folder from the
 * work item, not from its own meta; storing what placed it keeps the two in
 * agreement, so a path derived from the record's meta finds its md
 * (ISSUE-764b88ed). The label is omitted when the work item has none (the hash
 * is then the label) and the flag is only ever set to true.
 */
export function folderIdentityMeta(fa: {
	readonly epicCreatedAt: string;
	readonly workItemKind: WorkItemKind;
	readonly epicSlug:     string | undefined;
}): { readonly epicCreatedAt: string; readonly epicSlug?: string; readonly standalone?: true } {
	return {
		epicCreatedAt: fa.epicCreatedAt,
		...(fa.epicSlug !== undefined && fa.epicSlug.length > 0 ? { epicSlug: fa.epicSlug } : {}),
		...(fa.workItemKind === 'standalone' ? { standalone: true as const } : {}),
	};
}

/** Absolute path to a canonical artifact JSON from its (hash-based) id. The
 *  JSON store is hash-flat and identity-free, so a caller that only needs to
 *  READ the canonical record — before it knows the artifact's `createdAt` —
 *  resolves it from just the id, without the `createdAtISO` / `workItemKind`
 *  the md side (sc2) requires. `<x>ArtifactPaths().json` is byte-identical to
 *  `artifactJsonPath(repoPath, <x>ArtifactId(...))`; this is the JSON-only door. */
export function artifactJsonPath(repoPath: string, artifactId: string): string {
	return join(repoPath, ARTIFACTS_DIR, `${artifactId}.json`);
}

/** HTML-comment marker embedded at the top of every rendered markdown
 *  artifact. Because the `.md` is named by slug while the `.json` is
 *  named by hash, the marker is what lets `gates.jsonPathForMd` map a
 *  slug-named `.md` back to its canonical hash-named `.json`. */
export function artifactIdMarker(id: string): string {
	return `<!-- insrc:artifact ${id} -->`;
}

/** Extracts the `<ID>` from an `artifactIdMarker` line. */
export const ARTIFACT_ID_MARKER_RE = /<!--\s*insrc:artifact\s+([A-Za-z0-9._-]+)\s*-->/;

// ---------------------------------------------------------------------------
// Artifact paths — per workflow shape
// ---------------------------------------------------------------------------

/** `stub` writes to `docs/stub/<slug>.{md,json}` since it's a demo
 *  workflow that doesn't have an Epic hash. */
export function stubArtifactPaths(repoPath: string, slug: string): {
	readonly md:   string;
	readonly json: string;
} {
	return {
		md:   join(repoPath, STUB_DIR, `${fileSeg(slug)}.md`),
		json: join(repoPath, STUB_DIR, `${fileSeg(slug)}.json`),
	};
}

/** Paths for a Define artifact: md at the Epic's nested item-root
 *  `DEF.md` (sc2, via resolveArtifactMdPath), canonical JSON (named by `epicHash`) in
 *  `.insrc/artifacts/`. Omit `epicSlug` when only the JSON is needed —
 *  the markdown half then falls back to the hash. */
export function defineArtifactPaths(
	repoPath:     string,
	epicHash:     string,
	createdAtISO: string,
	workItemKind: WorkItemKind,
	epicSlug?:    string,
): {
	readonly md:   string;
	readonly json: string;
} {
	return {
		md:   resolveArtifactMdPath(repoPath, { epicHash: epicHash, epicCreatedAt: createdAtISO }, 'DEF', workItemKind, epicSlug ?? epicHash),
		json: join(repoPath, ARTIFACTS_DIR, `${defineArtifactId(epicHash)}.json`),
	};
}

/** Paths for a brainstorm SpecArtifact (S006/sc1): md at the standalone
 *  item's nested `SPEC.md` (sc2), canonical JSON (named by `specHash`) in
 *  `.insrc/artifacts/`. A Spec precedes the Epic chain, so it is keyed by
 *  its own run-derived `specHash`, not an `epicHash`. Omit `slug` when only
 *  the JSON is needed — the markdown half then falls back to the hash. */
export function specArtifactPaths(
	repoPath:     string,
	specHash:     string,
	createdAtISO: string,
	workItemKind: WorkItemKind,
	slug?:        string,
): {
	readonly md:   string;
	readonly json: string;
} {
	return {
		md:   resolveArtifactMdPath(repoPath, { epicHash: specHash, epicCreatedAt: createdAtISO }, 'SPEC', workItemKind, slug ?? specHash),
		json: join(repoPath, ARTIFACTS_DIR, `${specArtifactId(specHash)}.json`),
	};
}

/** Paths for a bugfix IssueArtifact (sc2 / S002): md at the item's nested
 *  `ISSUE.md` (sc2, item-root singleton), canonical JSON (named by `issueHash`)
 *  in `.insrc/artifacts/`. Like a SPEC, the issue is its own first-stage work
 *  item, keyed by its own run-derived `issueHash`. Omit `slug` when only the
 *  JSON is needed — the markdown half then falls back to the hash. */
export function issueArtifactPaths(
	repoPath:     string,
	issueHash:    string,
	createdAtISO: string,
	workItemKind: WorkItemKind,
	slug?:        string,
): {
	readonly md:   string;
	readonly json: string;
} {
	return {
		md:   resolveArtifactMdPath(repoPath, { epicHash: issueHash, epicCreatedAt: createdAtISO }, 'ISSUE', workItemKind, slug ?? issueHash),
		json: join(repoPath, ARTIFACTS_DIR, `${issueArtifactId(issueHash)}.json`),
	};
}

/** Paths for an HLD (design.epic) artifact. See `defineArtifactPaths`
 *  for the slug-vs-hash split. */
export function hldArtifactPaths(
	repoPath:     string,
	epicHash:     string,
	createdAtISO: string,
	workItemKind: WorkItemKind,
	epicSlug?:    string,
): {
	readonly md:   string;
	readonly json: string;
} {
	return {
		md:   resolveArtifactMdPath(repoPath, { epicHash: epicHash, epicCreatedAt: createdAtISO }, 'HLD', workItemKind, epicSlug ?? epicHash),
		json: join(repoPath, ARTIFACTS_DIR, `${hldArtifactId(epicHash)}.json`),
	};
}

/** Paths for an LLD (design.story) artifact — one per Story. See
 *  `defineArtifactPaths` for the slug-vs-hash split; `epicSlug` is the
 *  trailing optional so existing `(repo, hash, storyId)` callers that
 *  only read the JSON keep working. */
export function lldArtifactPaths(
	repoPath:     string,
	epicHash:     string,
	storyId:      string,
	createdAtISO: string,
	workItemKind: WorkItemKind,
	epicSlug?:    string,
): {
	readonly md:   string;
	readonly json: string;
} {
	return {
		md:   resolveArtifactMdPath(repoPath, { epicHash: epicHash, epicCreatedAt: createdAtISO, story: storyId }, 'LLD', workItemKind, epicSlug ?? epicHash),
		json: join(repoPath, ARTIFACTS_DIR, `${lldArtifactId(epicHash, storyId)}.json`),
	};
}

/** Paths for a Plan (`plan`) artifact — one per Story. Nested
 *  `S<nnn>/PLAN.md` (sc2), canonical hash-named JSON under
 *  `.insrc/artifacts/`. The direct peer of `lldArtifactPaths`; `epicSlug`
 *  is the trailing optional so `(repo, hash, storyId)` JSON-only callers
 *  keep working. */
export function planArtifactPaths(
	repoPath:     string,
	epicHash:     string,
	storyId:      string,
	createdAtISO: string,
	workItemKind: WorkItemKind,
	epicSlug?:    string,
): {
	readonly md:   string;
	readonly json: string;
} {
	return {
		md:   resolveArtifactMdPath(repoPath, { epicHash: epicHash, epicCreatedAt: createdAtISO, story: storyId }, 'PLAN', workItemKind, epicSlug ?? epicHash),
		json: join(repoPath, ARTIFACTS_DIR, `${planArtifactId(epicHash, storyId)}.json`),
	};
}

/** Paths for a Build (`build`) artifact — one per Story. Nested
 *  `S<nnn>/BUILD.md` (sc2), canonical hash-named JSON under
 *  `.insrc/artifacts/`. The direct peer of `planArtifactPaths`; `epicSlug`
 *  is the trailing optional so `(repo, hash, storyId)` JSON-only callers
 *  keep working. */
export function buildArtifactPaths(
	repoPath:     string,
	epicHash:     string,
	storyId:      string,
	createdAtISO: string,
	workItemKind: WorkItemKind,
	epicSlug?:    string,
): {
	readonly md:   string;
	readonly json: string;
} {
	return {
		md:   resolveArtifactMdPath(repoPath, { epicHash: epicHash, epicCreatedAt: createdAtISO, story: storyId }, 'BUILD', workItemKind, epicSlug ?? epicHash),
		json: join(repoPath, ARTIFACTS_DIR, `${buildArtifactId(epicHash, storyId)}.json`),
	};
}

/** Paths for a Story's test record. The direct peer of `buildArtifactPaths`:
 *  nested `S<nnn>/TESTS.md`, canonical hash-named JSON in the `TESTS-` namespace. */
export function testsArtifactPaths(
	repoPath:     string,
	epicHash:     string,
	storyId:      string,
	createdAtISO: string,
	workItemKind: WorkItemKind,
	epicSlug?:    string,
): {
	readonly md:   string;
	readonly json: string;
} {
	return {
		md:   resolveArtifactMdPath(repoPath, { epicHash: epicHash, epicCreatedAt: createdAtISO, story: storyId }, 'TESTS', workItemKind, epicSlug ?? epicHash),
		json: join(repoPath, ARTIFACTS_DIR, `${testsArtifactId(epicHash, storyId)}.json`),
	};
}

/** Paths for a Story's receipts record. The direct peer of `testsArtifactPaths`:
 *  nested `S<nnn>/RECEIPTS.md`, canonical hash-named JSON in the `RECEIPTS-` namespace. */
export function receiptsArtifactPaths(
	repoPath:     string,
	epicHash:     string,
	storyId:      string,
	createdAtISO: string,
	workItemKind: WorkItemKind,
	epicSlug?:    string,
): {
	readonly md:   string;
	readonly json: string;
} {
	return {
		md:   resolveArtifactMdPath(repoPath, { epicHash: epicHash, epicCreatedAt: createdAtISO, story: storyId }, 'RECEIPTS', workItemKind, epicSlug ?? epicHash),
		json: join(repoPath, ARTIFACTS_DIR, `${receiptsArtifactId(epicHash, storyId)}.json`),
	};
}

/** Paths for a code-review record (code-review S006/sc4) — one per Story. The
 *  direct peer of `buildArtifactPaths`: nested `S<nnn>/CR.md` (sc2),
 *  canonical hash-named JSON under `.insrc/artifacts/` in the `CR-` namespace.
 *  `epicSlug` is the trailing optional so `(repo, hash, storyId)` JSON-only
 *  callers keep working. */
export function codeReviewArtifactPaths(
	repoPath:     string,
	epicHash:     string,
	storyId:      string,
	createdAtISO: string,
	workItemKind: WorkItemKind,
	epicSlug?:    string,
): {
	readonly md:   string;
	readonly json: string;
} {
	return {
		md:   resolveArtifactMdPath(repoPath, { epicHash: epicHash, epicCreatedAt: createdAtISO, story: storyId }, 'CR', workItemKind, epicSlug ?? epicHash),
		json: join(repoPath, ARTIFACTS_DIR, `${codeReviewArtifactId(epicHash, storyId)}.json`),
	};
}

/** Canonical id + paths for an Extend artifact (`define` extend branch).
 *  One per (Epic, new Story). Md at the nested `S<nnn>/EXT.md` (sc2), JSON
 *  under `.insrc/artifacts/` (hash). */
export function extendArtifactId(epicHash: string, storyId: string): string { return ArtifactIds.make({ kind: 'EXT', epicHash, story: storyId }); }
export function extendArtifactPaths(
	repoPath:     string,
	epicHash:     string,
	storyId:      string,
	createdAtISO: string,
	workItemKind: WorkItemKind,
	epicSlug?:    string,
): {
	readonly md:   string;
	readonly json: string;
} {
	return {
		md:   resolveArtifactMdPath(repoPath, { epicHash: epicHash, epicCreatedAt: createdAtISO, story: storyId }, 'EXT', workItemKind, epicSlug ?? epicHash),
		json: join(repoPath, ARTIFACTS_DIR, `${extendArtifactId(epicHash, storyId)}.json`),
	};
}

/** Where the `scope.assess` step caches its analyze bundles (outside the
 *  repo, keyed by Epic hash) so the later design phase can reuse the
 *  exploration instead of re-running analyze. */
export function scopeAnalyzeCachePath(epicHash: string): string {
	return join(runsDirFor(epicHash), 'scope-analyze.json');
}

/** Repo-relative markdown paths (nested, identity-keyed), for links embedded in
 *  GitHub issue bodies. Single source of the doc-path naming so the links can't
 *  drift from the actual filenames — they delegate to the same `resolveArtifactMdPath`
 *  as the writer helpers, with an empty repo root so the result is repo-relative
 *  (`docs/<epics|standalone>/<slug>-<epicSegment>/[S<nnn>/]<KIND>.md`). */
export function defineMdRel(epicHash: string, createdAtISO: string, workItemKind: WorkItemKind, epicSlug: string): string {
	return resolveArtifactMdPath('', { epicHash: epicHash, epicCreatedAt: createdAtISO }, 'DEF', workItemKind, epicSlug);
}
export function hldMdRel(epicHash: string, createdAtISO: string, workItemKind: WorkItemKind, epicSlug: string): string {
	return resolveArtifactMdPath('', { epicHash: epicHash, epicCreatedAt: createdAtISO }, 'HLD', workItemKind, epicSlug);
}
export function lldMdRel(epicHash: string, createdAtISO: string, workItemKind: WorkItemKind, epicSlug: string, storyId: string): string {
	return resolveArtifactMdPath('', { epicHash: epicHash, epicCreatedAt: createdAtISO, story: storyId }, 'LLD', workItemKind, epicSlug);
}
export function planMdRel(epicHash: string, createdAtISO: string, workItemKind: WorkItemKind, epicSlug: string, storyId: string): string {
	return resolveArtifactMdPath('', { epicHash: epicHash, epicCreatedAt: createdAtISO, story: storyId }, 'PLAN', workItemKind, epicSlug);
}
export function buildMdRel(epicHash: string, createdAtISO: string, workItemKind: WorkItemKind, epicSlug: string, storyId: string): string {
	return resolveArtifactMdPath('', { epicHash: epicHash, epicCreatedAt: createdAtISO, story: storyId }, 'BUILD', workItemKind, epicSlug);
}
export function specMdRel(specHash: string, createdAtISO: string, workItemKind: WorkItemKind, slug: string): string {
	return resolveArtifactMdPath('', { epicHash: specHash, epicCreatedAt: createdAtISO }, 'SPEC', workItemKind, slug);
}

/** Path for a single amendment record. The amendmentId is already
 *  `AMD-<epicHash>-<n>` (see `amendments/store.ts`). */
export function amendmentArtifactPath(repoPath: string, amendmentId: string): string {
	return join(repoPath, ARTIFACTS_DIR, `${amendmentId}.json`);
}

/** Directory holding every amendment for an Epic. Amendments are
 *  flat files under `.insrc/artifacts/AMD-<epicHash>-*.json`, so
 *  the "dir" is really just the artifacts root — kept as a helper
 *  for callers that need to `readdir` amendments by prefix. */
export function amendmentsRootDir(repoPath: string): string {
	return join(repoPath, ARTIFACTS_DIR);
}

/** Filename prefix that identifies every amendment belonging to an
 *  Epic. Callers filter `readdir(amendmentsRootDir(...))` by this
 *  prefix + `.json` suffix. */
export function amendmentFilenamePrefix(epicHash: string): string {
	return `AMD-${epicHash}-`;
}

/** Filename prefix that identifies every LLD belonging to an Epic. */
export function lldFilenamePrefix(epicHash: string): string {
	return `LLD-${epicHash}-`;
}

// ---------------------------------------------------------------------------
// Workflow → on-disk artifact paths (shared router)
// ---------------------------------------------------------------------------

/** Route a finalized workflow run to its `{md, json}` paths. The single
 *  source of truth for where each workflow's artifact lands — used by both
 *  the MCP `synthesize` phase and the daemon workflow runner so the two
 *  can't diverge. `epicHash`/`epicSlug`/`storyId` come from the finalized
 *  artifact's meta; `storyIdParam` is `intent.params.storyId` (design.story
 *  reads it from params). `epicKey` is the trace-log dir key (stub uses it
 *  as the slug). */
export function pathsForWorkflow(args: {
	readonly workflow:      string;
	readonly repoPath:      string;
	readonly epicKey:       string;
	readonly runId:         string;
	readonly epicCreatedAt?: string | undefined;  // from finalized meta.epicCreatedAt — supplies the E<date> folder segment
	readonly epicHash?:     string | undefined;
	readonly epicSlug?:     string | undefined;
	readonly specHash?:     string | undefined;   // from finalized meta (brainstorm)
	readonly issueHash?:    string | undefined;   // from finalized meta (bugfix issue)
	readonly storyId?:      string | undefined;   // from finalized meta
	readonly storyIdParam?: string | undefined;   // from intent.params
	readonly standalone?:   boolean | undefined;  // from finalized meta — triage-routed feature (no Epic parent)
}): { readonly md: string; readonly json: string } {
	const { workflow, repoPath, epicKey, runId, epicCreatedAt, epicHash, epicSlug, specHash, issueHash, storyId, storyIdParam, standalone } = args;
	// Epic-parented vs triage-routed standalone selects the docs/epics vs
	// docs/standalone top-level (sc2). A brainstorm spec precedes the Epic chain,
	// so it is always a standalone work item.
	const workItemKind: WorkItemKind = standalone === true ? 'standalone' : 'epic';
	// The folder date is the Epic's stamp and nothing else; a workflow that needs it and has none fails here, before any file.
	const anchor = (): string => workItemAnchorCreatedAt({ epicCreatedAt });
	if (workflow === 'stub') return stubArtifactPaths(repoPath, epicKey);
	// A brainstorm SpecArtifact is NOT Epic-scoped — it is keyed by its own
	// run-derived specHash (S006/sc1). Routed before the epicHash guard.
	if (workflow === 'brainstorm') {
		if (specHash === undefined) {
			throw new Error(`pathsForWorkflow: workflow 'brainstorm' finalized without meta.specHash`);
		}
		return specArtifactPaths(repoPath, specHash, anchor(), 'standalone', epicSlug);
	}
	// A bugfix IssueArtifact (sc2 / S002) is keyed by its own run-derived
	// issueHash — like a SPEC it heads the flow and is its own work item.
	// Routed before the epicHash guard.
	if (workflow === 'issue') {
		if (issueHash === undefined) {
			throw new Error(`pathsForWorkflow: workflow 'issue' finalized without meta.issueHash`);
		}
		return issueArtifactPaths(repoPath, issueHash, anchor(), workItemKind, epicSlug);
	}
	if (epicHash === undefined) {
		throw new Error(`pathsForWorkflow: workflow '${workflow}' finalized without meta.epicHash`);
	}
	if (workflow === 'define') {
		// The `define` extend branch emits an ExtendArtifact (meta carries a
		// storyId) → route to EXT-*, not DEF-*.
		if (typeof storyId === 'string' && storyId.length > 0) {
			return extendArtifactPaths(repoPath, epicHash, storyId, anchor(), workItemKind, epicSlug);
		}
		return defineArtifactPaths(repoPath, epicHash, anchor(), workItemKind, epicSlug);
	}
	if (workflow === 'design.epic') return hldArtifactPaths(repoPath, epicHash, anchor(), workItemKind, epicSlug);
	if (workflow === 'design.story') {
		if (typeof storyIdParam !== 'string' || storyIdParam.length === 0) {
			throw new Error(`design.story synthesize requires params.storyId`);
		}
		return lldArtifactPaths(repoPath, epicHash, storyIdParam, anchor(), workItemKind, epicSlug);
	}
	if (workflow === 'plan') {
		const sid = storyId ?? storyIdParam;
		if (typeof sid !== 'string' || sid.length === 0) {
			throw new Error(`plan synthesize requires params.storyId`);
		}
		return planArtifactPaths(repoPath, epicHash, sid, anchor(), workItemKind, epicSlug);
	}
	if (workflow === 'build') {
		const sid = storyId ?? storyIdParam;
		if (typeof sid !== 'string' || sid.length === 0) {
			throw new Error(`build synthesize requires params.storyId`);
		}
		return buildArtifactPaths(repoPath, epicHash, sid, anchor(), workItemKind, epicSlug);
	}
	if (workflow === 'tracker.push' || workflow === 'tracker.sync' || workflow === 'tracker.post') {
		const dir = runsDirFor(epicHash);
		return {
			md:   join(dir, `${workflow}-${runId}.md`),
			json: join(dir, `${workflow}-${runId}.json`),
		};
	}
	throw new Error(`pathsForWorkflow: workflow '${workflow}' not yet supported`);
}
