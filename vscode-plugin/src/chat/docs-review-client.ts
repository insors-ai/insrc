/**
 * Story E20260925edb76e2e:S007 / t2 — the daemon-backed DocsReviewClient.
 *
 * The VS-Code-free boundary that maps the docs-review pane's needs onto the
 * daemon's review IPCs: `pending()` -> `workflow.pending`, `content()` ->
 * `workflow.artifactContent`, and (Story E202610138d4b90c9:S001) `decide()` ->
 * `workflow.reviewDecision`, the one call that records approve, reject or
 * feedback together with the reviewer's comments. It acts only on daemon-tracked
 * artifacts (k5) and there is no cloud path (k2). Each call normalizes the daemon's
 * structured `{ error }` arm into a thrown Error the host catches and renders as
 * an inline "unavailable" note — never a silent empty result. Mirrors
 * createDaemonConfigGateway; constructed in extension.ts from the shared client.
 *
 * Type-only vscode-free; the sole runtime dep is the shared IPC client.
 */

import type { IpcClient } from '../../../src/shared/ipc-client.js';
import type { PendingArtifact } from '../../../src/workflow/pending.js';
import type { ArtifactReviewView } from '../../../src/workflow/artifact-content.js';
import type { ReviewDecisionComment, ReviewDecisionOutcome, ReviewDecisionResult } from '../../../src/workflow/review-decision.js';
import type { FeedbackDecision } from '../../../src/workflow/artifacts/provenance/types.js';
import type { DocsArtifactSummary } from './protocol.js';

/** One pending artifact's reviewable body, adapted from the daemon's ArtifactReviewView. */
/** The daemon's `workflow.deliveryEvidence` answer for a record the review view opens by id
 *  (a document-less record, e.g. an AMD amendment). ISSUE-6dbf14435972af7a. */
interface DeliveryEvidenceView {
  readonly artifactId: string;
  readonly kind: string;
  readonly meta?: Record<string, unknown> | undefined;
  readonly body?: Record<string, unknown> | undefined;
  readonly renderedMarkdown: string | null;
}

export interface DocsContent {
 readonly reviewProgress?:ArtifactReviewView['reviewProgress'];
 readonly designReview?:ArtifactReviewView['designReview'];
 readonly designFindings?:ArtifactReviewView['designFindings'];
  readonly markdown: string;
  readonly openQuestions: readonly string[];
  readonly blocked: boolean;
  // sc1 (Epic build-vs-code-plugin-ui-integration, S001/t2) — the artifact's
  // STRUCTURED body records, carried through from ArtifactReviewView UNCHANGED:
  // no reshaping, no validation, no defaulting. s1 consumes none of them; they
  // are mirrored here so s2 (functional commitments), s3 (diagrams) and s4 (UX
  // mocks) never have to reopen this file. Each type is INDEXED off the daemon
  // view rather than restated, so the two shapes cannot drift.
  readonly functionalDefinition?: ArtifactReviewView['functionalDefinition'];
  readonly erDefinition?: ArtifactReviewView['erDefinition'];
  readonly sequenceDefinition?: ArtifactReviewView['sequenceDefinition'];
  readonly uxDefinition?: ArtifactReviewView['uxDefinition'];
  readonly companions?: ArtifactReviewView['companions'];
  // Story E202610138d4b90c9:S001: what the pane saves and shows comments with,
  // forwarded unchanged on the same terms. Each is an absent key when the daemon
  // sent none (a daemon older than the plugin).
  readonly docPath?: ArtifactReviewView['docPath'];
  readonly contentVersion?: ArtifactReviewView['contentVersion'];
  readonly feedback?: ArtifactReviewView['feedback'];
  readonly reviewer?: ArtifactReviewView['reviewer'];
  readonly state?: ArtifactReviewView['state'];
}

/** The button the reviewer pressed. */
export type ReviewDecision = FeedbackDecision;
export type { ReviewDecisionComment, ReviewDecisionOutcome, ReviewDecisionResult };

/** The vscode-free client the docs-review host drives over the shared daemon IPC. */
export interface DocsReviewClient {
  /** All daemon-tracked pending artifacts, mapped to the sc3 summary shape. */
  pending(): Promise<DocsArtifactSummary[]>;
  /**
   * Story E20261013e62a9269:S001: each pending document's id with its .md path (one with no
   * path is skipped), in the daemon's order. It leaves what pending() retained alone.
   */
  pendingDocuments(): Promise<Array<{ readonly id: string; readonly mdPath: string }>>;
  /**
   * Which of `names` is a hash-mismatched artifact pendingDocuments() never carries (a TASK, or an
   * already-approved head -- exactly a correction target). `requestedName` is exactly the declared name
   * this result answers (resolved individually and deterministically server-side, so the presenter matches
   * it exactly rather than guessing); `id` is the RESOLVED canonical artifact id -- a declared path alias
   * is never itself usable for the evidence read content() needs (code review round 3 finding 1). `mdPath`
   * is always '': a correction target is never opened from its rendered document, which can be stale
   * relative to the canonical head that is what 'correct' is actually about to certify -- content() is
   * told so (this call seeds its document-less id cache), so it reads the canonical head instead.
   */
  correctionPresentable(names: readonly string[]): Promise<Array<{ readonly requestedName: string; readonly id: string; readonly mdPath: '' }>>;
  /**
   * One artifact's verbatim rendered body + open questions + block state. The arg is the
   * artifact's id (the sc3 summary drops mdPath, so the client resolves the .md path the
   * daemon needs from the id->mdPath map pending() retained; a raw path is accepted too).
   */
  content(idOrPath: string): Promise<DocsContent>;
  /**
   * Record one review decision with its comments, in one daemon call. `mdPath` is the
   * repo-relative path of the artifact's .md, taken from the content's docPath: a path
   * only, never an id (so it works for a document that is no longer pending). An approval
   * the review gate withheld is not an error: it comes back as outcome 'withheld'.
   */
  decide(mdPath: string, decision: ReviewDecision, comments: readonly ReviewDecisionComment[]): Promise<ReviewDecisionResult>;
}

export interface DocsReviewClientOptions {
  /** The repository the pane reviews: the workspace folder. */
  readonly repo?: (() => string | undefined) | undefined;
}

/** The `{ error }` arm every daemon review IPC may return in place of a result. */
interface DaemonError {
  readonly error: string;
}

function isError(v: unknown): v is DaemonError {
  return typeof v === 'object' && v !== null && typeof (v as { error?: unknown }).error === 'string';
}

/**
 * Build the DocsReviewClient over the shared daemon client. Every method throws
 * on the daemon's structured `{ error }` arm (repo unresolved / unreadable store
 * / path guard) or a socket rejection, so the host renders "unavailable" rather
 * than a blank pane. A review-blocked artifact is NOT an error — decide()
 * surfaces it as outcome 'withheld' with the reason, which the host relays.
 */
export function createDocsReviewClient(client: IpcClient, opts: DocsReviewClientOptions = {}): DocsReviewClient {
  // Every call names the repository, so the pane does not depend on the daemon having a
  // default one (a daemon started outside the IDE has none). Absent when no folder is open:
  // the daemon then answers with its own "repo is required" error, which the pane shows.
  const where = (): { repo?: string } => {
    const repo = opts.repo?.();
    return typeof repo === 'string' && repo !== '' ? { repo } : {};
  };
  // id -> mdPath, retained across pending() so content() can resolve the .md
  // path the daemon requires from the artifactId the host holds (k5, daemon-tracked only).
  const mdPathById = new Map<string, string>();
  // The pending ids whose mdPath is empty (document-less records, e.g. AMD): only these
  // take the evidence read in content() — an id the map simply does not know yet still
  // falls back to artifactContent with the id, as before (ISSUE-6dbf14435972af7a).
  const noDocIds = new Set<string>();
  // Correction targets ADD to this set permanently (code review round 4 finding 1): pending()'s own
  // mdPathById/noDocIds reset on every refresh (a panel's own periodic poll), which would otherwise wipe
  // out what correctionPresentable() just resolved between that seed and the panel's next read. A
  // correction target being document-less is a durable fact about that id for this client's lifetime,
  // never invalidated by an ordinary pending-list refresh.
  const correctionDocIds = new Set<string>();
  const resolvePath = (idOrPath: string): string => mdPathById.get(idOrPath) ?? idOrPath;

  return {
    async pending(): Promise<DocsArtifactSummary[]> {
      const res = await client.rpc<{ artifacts: readonly PendingArtifact[] } | DaemonError>(
        'workflow.pending',
        where(),
      );
      if (isError(res)) throw new Error(res.error);
      mdPathById.clear();
      noDocIds.clear();
      // Skip an empty mdPath (deriveMdPath's "unresolvable" sentinel) so resolvePath's `??`
      // fallback fires instead of sending an empty string the daemon would reject.
      for (const a of res.artifacts) {
        if (a.mdPath) mdPathById.set(a.artifactId, a.mdPath);
        else noDocIds.add(a.artifactId);
      }
      return res.artifacts.map((a): DocsArtifactSummary => ({
        id: a.artifactId,
        kind: a.kind,
        title: a.title,
        status: a.state,
        ...(typeof a.openQuestionCount === 'number' ? { openQuestions: a.openQuestionCount } : {}),
        ...(typeof a.workItemId === 'string' && a.workItemId !== '' ? { workItemId: a.workItemId } : {}),
      }));
    },

    async pendingDocuments(): Promise<Array<{ readonly id: string; readonly mdPath: string }>> {
      const res = await client.rpc<{ artifacts: readonly PendingArtifact[] } | DaemonError>(
        'workflow.pending',
        where(),
      );
      if (isError(res)) throw new Error(res.error);
      // ISSUE-6dbf14435972af7a: every pending record is presentable, including one with no
      // document file (an empty mdPath, e.g. an AMD amendment) — it is presented by id.
      return res.artifacts.map((a) => ({ id: a.artifactId, mdPath: a.mdPath }));
    },

    async correctionPresentable(names: readonly string[]): Promise<Array<{ readonly requestedName: string; readonly id: string; readonly mdPath: '' }>> {
      if (names.length === 0) return [];
      const res = await client.rpc<{ presentable: readonly { requestedName: string; artifactId: string; mdPath: '' }[] } | DaemonError>(
        'workflow.correctionPresentable',
        { ...where(), names },
      );
      if (isError(res)) throw new Error(res.error);
      // Every correction target is document-less by design (gates.ts's own hashMismatchedArtifact never
      // returns a real mdPath): seed noDocIds so content(id) reads the canonical head through
      // workflow.deliveryEvidence, never workflow.artifactContent with an empty mdPath (code review round
      // 3 finding 1 -- the daemon handler rejects that call outright).
      for (const p of res.presentable) correctionDocIds.add(p.artifactId);
      // Code review round 5 finding 4: correctionDocIds is additive-only by design (round 4 finding 1 --
      // it must survive an unrelated pending() refresh), but that also means it never forgets an id that
      // WAS a correction target and no longer is (the artifact got corrected and returned to ordinary
      // review). Self-heals here: whenever a NAME this call was asked about IS an id already in the
      // cache, but the fresh daemon answer no longer names that id presentable, the cache entry is stale
      // and is removed -- content(id) then falls through to the ordinary routes again. This only
      // reconciles ids this call actually re-checked; the real fix is calling this again, not clearing
      // speculatively.
      const stillPresentable = new Set(res.presentable.map((p) => p.artifactId));
      for (const name of names) if (correctionDocIds.has(name) && !stillPresentable.has(name)) correctionDocIds.delete(name);
      return res.presentable.map((p) => ({ requestedName: p.requestedName, id: p.artifactId, mdPath: '' as const }));
    },

    async content(idOrPath: string): Promise<DocsContent> {
      // ISSUE-6dbf14435972af7a: an artifact id with no document (no mdPath mapping, e.g. an
      // AMD amendment) is read through the daemon's evidence IPC, which renders the record.
      // correctionDocIds (code review round 4 finding 1): a correction target is ALWAYS document-less,
      // checked here too so a stale noDocIds miss (e.g. right after a pending() refresh raced the seed)
      // still reaches the canonical-head read, never workflow.artifactContent with an empty mdPath.
      if (noDocIds.has(idOrPath) || correctionDocIds.has(idOrPath)) {
        const ev = await client.rpc<DeliveryEvidenceView | DaemonError>(
          'workflow.deliveryEvidence',
          { ...where(), artifactId: idOrPath },
        );
        if (isError(ev)) throw new Error(ev.error);
        const meta = (ev.meta ?? {}) as Record<string, unknown>;
        const state = typeof meta['approvedAt'] === 'string' ? 'approved'
          : typeof meta['rejectedAt'] === 'string' ? 'rejected' : 'pending';
        // A correction target NEVER uses renderedMarkdown, even when it exists: that file is read
        // separately from disk (delivery/handlers.ts's renderedMarkdownOf), independent of record.body --
        // exactly the kind of staleness a hash-mismatch represents (code review round 5 finding 2). An
        // ordinary document-less record (e.g. AMD, never a correction target) keeps preferring it, since
        // for THAT kind the rendered file is the intentional, canonical content, not a stale shadow of it.
        const markdown = correctionDocIds.has(idOrPath)
          ? `# ${ev.artifactId}\n\n\`\`\`json\n${JSON.stringify(ev.body ?? {}, null, 2)}\n\`\`\`\n`
          // A kind with no markdown renderer (e.g. TASK) answers renderedMarkdown: null -- the body itself
          // is what the user actually has to review (a correction target's whole point), so it is rendered
          // directly as a fenced JSON block rather than a placeholder that hides it entirely (code review
          // round 4 finding 1).
          : ev.renderedMarkdown ?? `# ${ev.artifactId}\n\n\`\`\`json\n${JSON.stringify(ev.body ?? {}, null, 2)}\n\`\`\`\n`;
        return {
          markdown,
          openQuestions: [],
          blocked: false,
          state,
        };
      }
      const res = await client.rpc<ArtifactReviewView | DaemonError>(
        'workflow.artifactContent',
        { ...where(), mdPath: resolvePath(idOrPath) },
      );
      if (isError(res)) throw new Error(res.error);
      return {
        markdown: res.renderedMarkdown,
        ...(res.reviewProgress!==undefined?{reviewProgress:res.reviewProgress}:{}),
        ...(res.designReview!==undefined?{designReview:res.designReview}:{}),
        ...(res.designFindings!==undefined?{designFindings:res.designFindings}:{}),
        openQuestions: res.openQuestions.map((q) => q.text),
        blocked: !res.approvable,
        // Strict pass-through (t2): each record is forwarded byte-identical, and an
        // absent one stays an ABSENT KEY rather than a key holding undefined, so a
        // consumer's `=== undefined` check behaves the same on both sides of the IPC.
        ...(res.functionalDefinition !== undefined ? { functionalDefinition: res.functionalDefinition } : {}),
        ...(res.erDefinition !== undefined ? { erDefinition: res.erDefinition } : {}),
        ...(res.sequenceDefinition !== undefined ? { sequenceDefinition: res.sequenceDefinition } : {}),
        ...(res.uxDefinition !== undefined ? { uxDefinition: res.uxDefinition } : {}),
        ...(res.companions !== undefined ? { companions: res.companions } : {}),
        ...(res.docPath !== undefined ? { docPath: res.docPath } : {}),
        ...(res.contentVersion !== undefined ? { contentVersion: res.contentVersion } : {}),
        ...(res.feedback !== undefined ? { feedback: res.feedback } : {}),
        ...(res.reviewer !== undefined ? { reviewer: res.reviewer } : {}),
        ...(res.state !== undefined ? { state: res.state } : {}),
      };
    },

    async decide(mdPath: string, decision: ReviewDecision, comments: readonly ReviewDecisionComment[]): Promise<ReviewDecisionResult> {
      // The path as given: the id map is not consulted, so a document that is no
      // longer in the pending list can still be sent feedback.
      const res = await client.rpc<ReviewDecisionResult | DaemonError>(
        'workflow.reviewDecision',
        { ...where(), mdPath, decision, comments: [...comments] },
      );
      if (isError(res)) throw new Error(res.error);
      return res;
    },
  };
}
