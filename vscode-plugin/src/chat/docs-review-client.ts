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
  /**
   * Story e1bfe4a4 s2 (sc3): why the approval is withheld, when the daemon said so. Absent on an
   * approvable document and on a load failure or correction preview (blocked with no reason).
   */
  readonly blockReason?: string;
  /** Story e1bfe4a4 s2 (sc3): with blockReason, whether an approval with a recorded reason passes the withhold. */
  readonly overridable?: boolean;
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
  /**
   * Present ONLY on a frozen correction preview (correctionPresentable()'s own content, never a second,
   * separately-timed read): the headHash of the EXACT bytes this content was rendered from. Its presence
   * marks the panel's own correction mode, so the webview never offers an ordinary approve/reject
   * decision on a head 'correct' -- not decide() -- is the one governed path to repair (code review
   * round 6 finding 1 and finding 3).
   */
  readonly correctionHeadHash?: string;
}

/**
 * Story e1bfe4a4 s2 (sc3): the approval control the pane offers for a document.
 * - 'approve': the plain approve button.
 * - 'reason':  the withhold reason, a reason field and Approve with reason (an override the daemon records).
 * - 'chat':    the withhold reason and Ask in chat; no reason field, as a reason cannot pass this withhold.
 * - 'blocked': no approval at all and no reason field: the reviewer never saw the body (a load failure)
 *              or the document is a correction preview.
 */
export type ApprovalControl =
  | { readonly kind: 'approve' }
  | { readonly kind: 'reason'; readonly reason: string }
  | { readonly kind: 'chat'; readonly reason: string }
  | { readonly kind: 'blocked' };

export function approvalControl(c: Pick<DocsContent, 'blocked' | 'blockReason' | 'overridable'>): ApprovalControl {
  if (!c.blocked) return { kind: 'approve' };
  const reason = typeof c.blockReason === 'string' ? c.blockReason.trim() : '';
  if (reason === '') return { kind: 'blocked' };
  return c.overridable === true ? { kind: 'reason', reason } : { kind: 'chat', reason };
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
   * is never itself usable for the evidence read content() needs (code review round 3 finding 1). `content`
   * is a FROZEN preview built from these SAME bytes -- the exact description/body/citations the lifecycle
   * hash covers (code review round 6 finding 2), with `correctionHeadHash` set. Returned BY VALUE, never
   * cached here by id: the caller (review-presenter.ts) threads it straight through to the host's open()
   * call, never a second, separately-timed lookup that two overlapping declarations of the same id could
   * cross (code review round 7 findings 2/3, round 8 finding 3). `content(id)` never returns this preview.
   */
  correctionPresentable(names: readonly string[]): Promise<Array<{ readonly requestedName: string; readonly id: string; readonly mdPath: ''; readonly content: DocsContent }>>;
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
  decide(mdPath: string, decision: ReviewDecision, comments: readonly ReviewDecisionComment[], overrideReason?: string): Promise<ReviewDecisionResult>;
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

    async correctionPresentable(names: readonly string[]): Promise<Array<{ readonly requestedName: string; readonly id: string; readonly mdPath: ''; readonly content: DocsContent }>> {
      if (names.length === 0) return [];
      const res = await client.rpc<{ presentable: readonly { requestedName: string; artifactId: string; mdPath: ''; headHash: string; description: string; body: Record<string, unknown>; citations: readonly unknown[] }[] } | DaemonError>(
        'workflow.correctionPresentable',
        { ...where(), names },
      );
      if (isError(res)) throw new Error(res.error);
      // Code review round 6 findings 1/2, round 8 finding 3: the preview IS this call's own read --
      // rendered from the SAME description/body/citations the digest was computed from, and returned
      // BY VALUE to the caller (review-presenter.ts), which threads it straight through to the host's
      // open() call -- never cached here by id for a LATER, separately-timed lookup. A cache keyed by id
      // let two overlapping declarations of the same id cross (whichever happened to look last up won,
      // regardless of which declaration a given open panel actually belonged to); returning the object
      // itself, with no shared mutable state in between, makes that impossible by construction.
      return res.presentable.map((p) => {
        const content: DocsContent = {
          markdown: `# ${p.artifactId}\n\n**Description:** ${p.description}\n\n\`\`\`json\n${JSON.stringify({ body: p.body, citations: p.citations }, null, 2)}\n\`\`\`\n`,
          openQuestions: [],
          // A correction target offers no ordinary approve/reject decision: 'correct' is the one governed
          // path to repair it, never decide() (code review round 6 finding 3).
          blocked: true,
          correctionHeadHash: p.headHash,
        };
        return { requestedName: p.requestedName, id: p.artifactId, mdPath: '' as const, content };
      });
    },

    async content(idOrPath: string): Promise<DocsContent> {
      // ISSUE-6dbf14435972af7a: an artifact id with no document (no mdPath mapping, e.g. an
      // AMD amendment) is read through the daemon's evidence IPC, which renders the record.
      if (noDocIds.has(idOrPath)) {
        const ev = await client.rpc<DeliveryEvidenceView | DaemonError>(
          'workflow.deliveryEvidence',
          { ...where(), artifactId: idOrPath },
        );
        if (isError(ev)) throw new Error(ev.error);
        const meta = (ev.meta ?? {}) as Record<string, unknown>;
        const state = typeof meta['approvedAt'] === 'string' ? 'approved'
          : typeof meta['rejectedAt'] === 'string' ? 'rejected' : 'pending';
        // A kind with no markdown renderer (e.g. TASK) answers renderedMarkdown: null -- the body itself
        // is what the user actually has to review, so it is rendered directly as a fenced JSON block
        // rather than a placeholder that hides it entirely.
        const markdown = ev.renderedMarkdown ?? `# ${ev.artifactId}\n\n\`\`\`json\n${JSON.stringify(ev.body ?? {}, null, 2)}\n\`\`\`\n`;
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
        // Story e1bfe4a4 s2 (sc3): the withhold's reason and whether a recorded reason passes it, only on a withheld document.
        ...(!res.approvable && typeof res.blockReason === 'string' && res.blockReason.trim() !== ''
          ? { blockReason: res.blockReason, overridable: res.overridable === true } : {}),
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

    async decide(mdPath: string, decision: ReviewDecision, comments: readonly ReviewDecisionComment[], overrideReason?: string): Promise<ReviewDecisionResult> {
      // The path as given: the id map is not consulted, so a document that is no
      // longer in the pending list can still be sent feedback.
      // Story e1bfe4a4 s2 (sc3): an override reason rides an approval only, and only when it is not blank.
      const reason = decision === 'approve' && typeof overrideReason === 'string' && overrideReason.trim() !== '' ? overrideReason.trim() : undefined;
      const res = await client.rpc<ReviewDecisionResult | DaemonError>(
        'workflow.reviewDecision',
        { ...where(), mdPath, decision, comments: [...comments], ...(reason !== undefined ? { overrideReason: reason } : {}) },
      );
      if (isError(res)) throw new Error(res.error);
      return res;
    },
  };
}
