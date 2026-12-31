<!-- insrc:artifact LLD-e1bfe4a4e63b6e95-s1 -->

# LLD: STORY-e1bfe4a4e63b6e95-s1 — End a record as withdrawn or superseded, with the user's confirmation

## Summary

**Epic:** `close-workflow-lifecycle-approval-gaps`
**HLD base run:** `wf-1797921684890-qs7qhd`
**HLD effective hash:** `e4f124c0afa0...`

Adds one human-gated MCP tool, insrc_workflow_end, that ends an open record as withdrawn (with a reason) or superseded (naming its replacement) through the existing withdraw and supersede lifecycle operations, bound to the head digest insrc_present now returns for every presented record. It also lets an ISSUE be approved but deferred: insrc_workflow_approve takes an optional defer reason, the approval records it, and the bugfix chain does not start until a confirmed insrc_workflow_resume call returns the chain's next step; deferred ISSUEs stay in the pending list so they are not forgotten. The insrc_workflow_step description stops naming CLI commands that no longer exist. Defer and resume go beyond the DEF's six s1 criteria; they were added at the user's direction on 2026-12-22 and are recorded on sc2 through the approved amendment AMD-e1bfe4a4e63b6e95-1.

## Contents

1. [HLD context](#1-hld-context)
2. [Contract details](#2-contract-details)
3. [Data model changes](#3-data-model-changes)
4. [Diagrams](#4-diagrams)
5. [Interaction with shared contracts](#5-interaction-with-shared-contracts)
6. [Error paths](#6-error-paths)
7. [Test strategy](#7-test-strategy)
8. [Migration](#8-migration)
9. [Alternatives considered](#9-alternatives-considered)
10. [References](#10-references)

## 1. HLD context

> See **HLD-e1bfe4a4e63b6e95** § 2. Framework summary

**Rollout phase:** Phase A — ending records and the confirmation binding
**Owns:** `sc1` (Human confirmation binding), `sc2` (End-record request and result)

**Adjacent scope (owned by other stories — do NOT implement here):**
- `s2`: The review-pane rendering of the blocked state and the override control in the VS Code and JetBrains clients, the widened file set the approve follow-on commits, and how the supported revision path reuses the correction tool's draft-return behaviour. — owns `sc3`
- `s3`: How a later approved change determines which earlier records it contradicts, where the flag is shown, and the acknowledgement flow, which applies the existing ack-stale operation only on the user's confirmation. — owns `sc4`
- `s4`: Older-format detection during repo.add, the converter extension for flat legacy amendments, and leaving original records intact when conversion fails part-way. — owns `sc5`
- `s5`: The on-disk layout and write path of the durable store under the daemon's own directory, reload on start, and pruning by the existing 100-entry LRU and 1-hour idle TTL. — owns `sc6`

## 2. Contract details

**Surface level:** public

### 2.1 `ConfirmationBinding`

```typescript
interface ConfirmationBinding { artifactPath: string; expectedHeadHash: string }
type ConfirmationRefusal =
  | { error: 'confirmation-required'; detail: string }
  | { error: 'head-changed'; detail: string; currentHeadHash: string };
```

**Parameters:**
- `artifactPath: string` — Artifact id, or a repo-relative / absolute path of the record's .json or .md, inside the named repo.
- `expectedHeadHash: string` — The headHash insrc_present returned for this record in its headDigests (or correctionDigests) map.

**Returns:** `void` — A binding is a precondition carried by a human-gated request; it returns nothing on its own.

**Errors:**
- `confirmation-required` when expectedHeadHash is missing or empty.
- `head-changed` when The record's head file no longer hashes to expectedHeadHash when the write runs under the record's lock.

**Preconditions:**
- insrc_present reported the record as presented in this turn and returned its digest.
- The user gave an explicit in-chat yes naming this record and the action.

**Postconditions:**
- The bound write applies only to the head content the digest was computed from.

### 2.2 `EndRecordRequest`

```typescript
// MCP tool insrc_workflow_end -> unaryRpc('workflow.end') -> handleWorkflowEnd (src/daemon/workflow-end.ts)
type EndRecordRequest = ConfirmationBinding & { repo: string } & (
  | { op: 'withdraw'; reason: string }
  | { op: 'supersede'; supersededBy: string; reason?: string | undefined }
);
interface EndRecordResult { artifactId: string; status: 'withdrawn' | 'superseded'; supersededBy?: string | undefined; revision: number }
type EndRecordRefusal = ConfirmationRefusal
  | { error: 'not-endable'; detail: string; currentStatus: string }
  | { error: 'replacement-not-found'; detail: string }
  | { error: 'invalid-request'; detail: string };
function handleWorkflowEnd(params: unknown, deps?: WorkflowEndDeps): Promise<EndRecordResult | EndRecordRefusal>;
```

**Parameters:**
- `repo: string` — Absolute path of the registered repo; the MCP tool fills it from the session workspace when omitted.
- `artifactPath: string` — The record to end (see ConfirmationBinding).
- `expectedHeadHash: string` — Digest from insrc_present (see ConfirmationBinding).
- `op: 'withdraw' | 'supersede'` — Which end state to apply.
- `reason: string` _(optional)_ — Why the record ends; required for withdraw, optional extra note for supersede. Recorded in the change-log entry.
- `supersededBy: string` _(optional)_ — Artifact id of the replacing record; required for supersede.

**Returns:** `EndRecordResult | EndRecordRefusal` — The record's new status and revision, or a structured refusal naming why nothing changed.

**Errors:**
- `invalid-request` when repo or artifactPath missing, op not withdraw/supersede, withdraw without a non-blank reason, or supersede without supersededBy.
- `confirmation-required` when expectedHeadHash missing.
- `not-endable` when The record's status is not draft, pending-review or rejected (for example approved, in-signoff, completed, withdrawn, superseded).
- `replacement-not-found` when supersededBy does not parse as an artifact id, names the record itself, or has no head in the store.
- `head-changed` when The head changed after insrc_present computed the digest (store's under-lock check).
- `ArtifactNotFoundError` when artifactPath resolves to no record; folded into an { error } string as workflow.correct does.

**Preconditions:**
- The daemon dispatcher has checked repo is absolute and registered and artifactPath lies inside it (audit row: modifying, repoParam repo, pathParams artifactPath).

**Postconditions:**
- On success the head's lifecycle.status is withdrawn or superseded, its description, payload and citations are unchanged, and one change-log entry records op, actor and reason (outcome result 'withdrawn' with the reason as summary for withdraw).
- For supersede the head's references gain { entityId: supersededBy, type: <replacement kind>, relation: 'supersedes' }.
- No approve follow-on, tracker push, commit or chain advance runs.
- On any refusal the head and change log are unchanged.

### 2.3 `handleWorkflowApprove`

```typescript
// MCP src/mcp/server.ts and daemon src/daemon/workflow-approve.ts
interface WorkflowApproveArgs { artifactPath?: string; epicHash?: string; repo?: string; overrideReview?: string; defer?: string | undefined }
function handleWorkflowApprove(params: unknown, deps?: WorkflowApproveDeps): Promise<WorkflowApproveResult | { error: string }>;
```

**Parameters:**
- `defer: string | undefined` _(optional)_ — New, optional: the reason to approve the ISSUE now but not start its bugfix chain. Accepted only with a single artifactPath naming an ISSUE.

**Returns:** `WorkflowApproveResult | { error: string }` — Unchanged shape; for a deferred ISSUE, followOn carries one { kind: 'bugfix-deferred', artifactPath, ok: true, note: <reason> } entry instead of a 'bugfix-advance' entry, and the approve pipeline (check-in, attach) still runs.

**Errors:**
- `{ error: 'workflow.approve: defer applies only to a single ISSUE' }` when defer given with epicHash, or the target is not an ISSUE.
- `{ error: 'workflow.approve: defer reason is blank' }` when defer is an empty or whitespace string.

**Preconditions:**
- Unchanged: the user's explicit in-chat yes after insrc_present; for defer, the yes names the deferral.

**Postconditions:**
- The ISSUE is approved; lifecycle.approval.deferral = { reason } and the change-log entry's outcome is { result: 'deferred', summary: reason }.
- advanceApprovedBugfixes does not stamp a parent or return a nextCall for it.

### 2.4 `advanceApprovedBugfixes`

```typescript
function advanceApprovedBugfixes(approved: readonly { readonly path: string }[], opts: { readonly repoPath: string } & AdvanceApprovedDeps): Promise<FollowOnOutcome[]>;
```

**Parameters:**
- `approved: readonly { path: string }[]` — Unchanged.

**Returns:** `FollowOnOutcome[]` — For an approved ISSUE whose lifecycle.approval.deferral is set, one 'bugfix-deferred' outcome and no advance; otherwise unchanged.

**Postconditions:**
- A deferred ISSUE's head and meta are not touched by the follow-on.

### 2.5 `resumeDeferred`

```typescript
// MCP tool insrc_workflow_resume -> unaryRpc('workflow.resumeDeferred') -> handleWorkflowResumeDeferred (src/daemon/workflow-end.ts)
type ResumeDeferredRequest = ConfirmationBinding & { repo: string };
interface ResumeDeferredResult { artifactId: string; revision: number; nextCall?: BugfixNextCall | undefined; followOn: FollowOnOutcome }
type ResumeDeferredRefusal = ConfirmationRefusal | { error: 'not-deferred'; detail: string; currentStatus: string } | { error: 'invalid-request'; detail: string };
function handleWorkflowResumeDeferred(params: unknown, deps: WorkflowResumeDeps): Promise<ResumeDeferredResult | ResumeDeferredRefusal>;
```

**Parameters:**
- `repo: string` — Absolute registered repo.
- `artifactPath: string` — The deferred ISSUE.
- `expectedHeadHash: string` — headDigests entry insrc_present returned for the deferred ISSUE.

**Returns:** `ResumeDeferredResult | ResumeDeferredRefusal` — After the deferral is cleared, the same advance advanceApprovedBugfixes would have run at approval: its FollowOnOutcome and, when admitted, the nextCall.

**Errors:**
- `not-deferred` when The record is not an approved ISSUE whose approval carries a deferral.
- `confirmation-required / head-changed` when As ConfirmationBinding.
- `invalid-request` when repo or artifactPath missing.

**Preconditions:**
- Dispatcher audit row: modifying, repoParam repo, pathParams artifactPath.

**Postconditions:**
- lifecycle.approval.deferral is removed by the new 'resume' operation (approved -> same) and the change log records { result: 'resumed' } with actor.
- The bugfix advance runs once; an advance failure is reported in followOn and does not restore the deferral.

### 2.6 `handleInsrcPresent`

```typescript
function handleInsrcPresent(args: InsrcPresentArgs, deps?: InsrcPresentDeps): Promise<{ content: { type: 'text'; text: string }[]; isError?: boolean }>;
// answer text: { presented: string[]; notPending: string[]; headDigests?: Record<string, string>; correctionDigests?: Record<string, string>; correctionContent?: Record<string, {...}> }
```

**Parameters:**
- `args.documents: string[]` — Unchanged: artifact ids or repo-relative paths.
- `args.repo: string` _(optional)_ — Unchanged.

**Returns:** `presented / notPending answer with an additive headDigests map` — headDigests maps each name presented through the pending list (pending-approval or deferred ISSUE entries) to the headHash of that record's head file, as read by the daemon in the same pending-list call. Absent when no presented entry carries a digest.

**Errors:**
- `error result` when Unchanged.

**Postconditions:**
- Changes nothing on disk.
- A name presented through the correction fallback keeps its correctionDigests entry, which is also accepted as expectedHeadHash.

### 2.7 `LifecycleService.apply`

```typescript
apply(id: string, op: Operation, by: Actor, detail?: TransitionDetail, ctx?: EvidenceContext): Promise<ApplyResult>;
// Operation gains 'resume'; TransitionDetail gains defer?: { reason: string }
```

**Parameters:**
- `detail.expectedHeadHash: string | undefined` _(optional)_ — Now forwarded to the store for 'withdraw', 'supersede' and 'resume' as well as 'correct'.
- `detail.defer: { reason: string } | undefined` _(optional)_ — On 'approve' of an ISSUE: stored as approval.deferral and recorded as outcome { result: 'deferred', summary: reason }.

**Returns:** `ApplyResult` — Unchanged.

**Errors:**
- `LifecycleConflictError('head-changed-after-stage')` when expectedHeadHash given and the head bytes read under the lock hash differently.
- `IllegalTransitionError` when Unchanged, plus 'resume' on a record whose approval has no deferral.

**Postconditions:**
- Callers that do not pass the new details behave exactly as before.

### 2.8 `insrc_workflow_step description`

```typescript
// src/mcp/server.ts tool description text (no signature change)
```

**Returns:** `string` — Names only insrc_present + insrc_workflow_approve for approval (with defer), insrc_workflow_end for ending a record, insrc_workflow_resume for a deferred ISSUE, and insrc_guide for the chain and amendment procedure.

**Postconditions:**
- No text names `insrc workflow approve`, `insrc workflow amend` or `insrc workflow chain`; tool-surface.golden.json is regenerated to match.

## 3. Data model changes

### 3.1 `Pending artifact entry (workflow.pending answer)` — field-add

Optional headHash: string (journal headHashOf of the head JSON the daemon read) and optional deferred: true. Deferred approved ISSUEs are listed with deferred:true so insrc_present can open and bind them and the chain view can show them. Additive; VS Code and JetBrains clients that ignore the fields are unaffected (k6), and a client that renders the list sees a deferred ISSUE with its approval already given.

**Call sites:**
- `src/mcp/server.ts:1350-1426`
- `src/daemon/handler-runtime.ts:632`

### 3.2 `Approval (lifecycle.approval)` — field-add

Optional deferral: { reason: string } beside the existing override. Set only by 'approve' with detail.defer on an ISSUE; removed only by 'resume'. Readers of approval.override (approval-view, completion-evidence, delivery gate, gates.ts BUILD override) do not read it and are unaffected.

**Call sites:**
- `src/workflow/artifact-core/lifecycle.ts:248-256`
- `src/workflow/gates.ts:779`
- `src/workflow/bugfix/mount.ts:102`

### 3.3 `Artifact head lifecycle on end` — invariant-change

No schema change. A withdrawn or superseded head keeps description, payload and citations; superseded adds one 'supersedes' Reference; the withdraw reason lives in the change-log entry's outcome. Relationship: ended record (many) -> replacing record (one), direction ended -> replacement, owned by the ended record's references; existing readers of references are unaffected.

**Call sites:**
- `src/workflow/artifact-core/lifecycle-service.ts:184-212`
- `src/workflow/artifact-core/lifecycle.ts:261-266`

## 4. Diagrams

- [Sequence diagram](./sequence-diagram.html)

## 5. Interaction with shared contracts

| Contract | Role | How |
| :--- | :--- | :--- |
| `sc1` | implements | Defines the binding as { artifactPath, expectedHeadHash } with the digest coming from insrc_present's headDigests (new, covering pending and deferred entries) or correctionDigests (existing), enforced by the store under the record's lock via LifecycleService.apply. Used by insrc_workflow_end and insrc_workflow_resume; s2 and s3 consume it unchanged. |
| `sc2` | implements | insrc_workflow_end / workflow.end / handleWorkflowEnd implement EndRecordRequest, EndRecordResult and EndRecordRefusal, adding invalid-request. insrc_workflow_resume / workflow.resumeDeferred and the defer option on insrc_workflow_approve implement the resumeDeferred method added to sc2 by the approved AMD-e1bfe4a4e63b6e95-1. |

## 6. Error paths

**Error cases**

- **The agent calls insrc_workflow_end without having called insrc_present for the record.** (recoverable)
  - Detection: handleWorkflowEnd finds expectedHeadHash absent or empty before reading the store.
  - Response: Refuse with { error: 'confirmation-required', detail: 'call insrc_present first, get the user\'s yes, and pass the headHash it returned' }; no read or write of the record.
  - User impact: Nothing changes; the agent is told to present and ask.
- **The record changed between insrc_present and the end or resume call (another session edited it, or a stale digest from an earlier turn).** (recoverable)
  - Detection: The store's write compares headHashOf(prior head bytes) with expectedHeadHash under the record's lock and throws LifecycleConflictError('head-changed-after-stage').
  - Response: The handler maps it to { error: 'head-changed', detail, currentHeadHash } with the hash read at refusal time; the write is not made.
  - User impact: The user must be shown the record again first.
- **The record is approved, in signoff, signed off, changes-requested, completed, withdrawn or superseded.** (terminal)
  - Detection: handleWorkflowEnd reads the head's lifecycle.status through LifecycleService and finds it outside { draft, pending-review, rejected }.
  - Response: Refuse with { error: 'not-endable', currentStatus, detail } before calling apply.
  - User impact: Nothing changes; an approved record keeps its approval and follow-on work.
- **supersede names a replacement that does not exist, is malformed, or is the record itself.** (recoverable)
  - Detection: ArtifactIds.parse(supersededBy) returns undefined, equals the target id, or the store has no head for it.
  - Response: Refuse with { error: 'replacement-not-found', detail } before any write.
  - User impact: Nothing changes; the agent must name a real replacement.
- **The record named by artifactPath does not exist in the repo.** (recoverable)
  - Detection: Resolving the id or reading the head throws ArtifactNotFoundError.
  - Response: Return { error: 'workflow.end: ArtifactNotFoundError: <message>' } (or workflow.resumeDeferred), as workflow.correct does.
  - User impact: Nothing changes.
- **The head fails its integrity check (head and log disagree).** (recoverable)
  - Detection: LifecycleService.apply runs checkIntegrity for withdraw/supersede/resume and throws LifecycleConflictError with the integrity reason.
  - Response: Return { error: '<method>: <reason>' } without writing; the record must first be repaired with insrc_workflow_correct.
  - User impact: Nothing changes; the refusal names the conflict.
- **withdraw is called without a reason, or with only whitespace.** (recoverable)
  - Detection: handleWorkflowEnd checks reason is a string with non-blank text before resolving the record.
  - Response: Refuse with { error: 'invalid-request', detail: 'withdraw needs a reason' }.
  - User impact: Nothing changes.
- **insrc_workflow_approve is given defer together with epicHash, or the named artifact is not an ISSUE.** (recoverable)
  - Detection: The MCP dispatch rejects defer with epicHash before any daemon call; the daemon handler checks ArtifactIds.parse(id).kind === 'ISSUE' before calling approveWorkflowTarget.
  - Response: Return { error: 'workflow.approve: defer applies only to a single ISSUE' }; nothing is approved.
  - User impact: Nothing changes; the agent must approve without defer or name the ISSUE.
- **defer is blank or whitespace.** (recoverable)
  - Detection: The MCP dispatch and the daemon handler both trim and test the string.
  - Response: Return { error: 'workflow.approve: defer reason is blank' } without approving.
  - User impact: Nothing changes.
- **insrc_workflow_resume names a record that is not a deferred approved ISSUE (still draft, approved without deferral, already resumed, or another kind).** (terminal)
  - Detection: handleWorkflowResumeDeferred reads the head and checks kind ISSUE, status approved and lifecycle.approval.deferral present before calling apply.
  - Response: Refuse with { error: 'not-deferred', currentStatus, detail } and no write.
  - User impact: Nothing changes; a second resume cannot start the chain twice.
- **The bugfix advance fails after the deferral was cleared (locate, stamp or admission error).** (recoverable)
  - Detection: advanceBugfixAfterIssue throws or returns admission.admitted false; the resume handler wraps it as the approval follow-on does.
  - Response: Return the result with followOn { kind: 'bugfix-advance', ok: false, note } and no nextCall; the 'resume' entry stays in the change log and the deferral is not restored.
  - User impact: The ISSUE is now an ordinary approved ISSUE whose advance failed, the same state an approval without defer would leave after the same failure; the note says why.

**Edge cases**

| Input | Expected |
| :--- | :--- |
| artifactPath given as the rendered .md path rather than the artifact id. | Resolved to the same artifact id the pending list maps that path to; the digest from insrc_present for that name still applies. |
| A record presented through the correction fallback and its correctionDigests headHash passed to insrc_workflow_end. | The binding is accepted, but apply refuses with the integrity conflict, telling the agent to correct it first. |
| A rejected record ended as withdrawn. | Allowed: rejected is in the endable set; the change log records the withdraw reason after the rejection entry. |
| supersede with an optional reason. | The supersedes reference is added and the reason is recorded as the change-log entry's outcome summary. |
| Two end calls for the same record with the same digest (agent retries). | The first succeeds; the second is refused as not-endable without a second log entry. |
| Ending one ISSUE that is the upstream of a draft design or LLD. | Only the named record changes; dependents are not cascaded (drift flagging is s3's scope). |
| An ISSUE approved with both overrideReview and defer. | Both are recorded on the one approval (override and deferral); the follow-on is skipped. |
| A deferred ISSUE is presented with insrc_present. | It resolves through the pending list's deferred entry, is opened in the review pane, and headDigests carries its head hash; it is not offered for approval because it is already approved. |
| A deferred ISSUE is ended with insrc_workflow_end. | Refused not-endable (status approved); a deferred defect that should be dropped stays a recorded, approved deferral rather than being silently closed. |
| The deferred ISSUE's later resume after the repo moved on (new commits). | advanceBugfixAfterIssue locates and stamps against the current repo, as an approval would today. |

**Invariants to preserve**

- insrc_workflow_correct keeps its name, inputs, refusals and under-lock expectedHeadHash check unchanged. [[c1]]
- A call that changes a record on an agent's request carries an expectedHeadHash and is refused without one, exactly as workflow.correct already requires. [[c1]]
- insrc_present changes nothing on disk, and its existing presented / notPending / correctionDigests / correctionContent fields keep their meaning; headDigests is additive. [[c1]]
- LifecycleService.apply behaves as before for every caller that passes no expectedHeadHash or defer, and withdraw/supersede remain allowed only from non-terminal statuses. [[c1]]
- An approval without defer runs exactly the follow-on it runs today: bugfix advance, then the approve pipeline (check-in, tracker, attach). [[c2]]
- Readers of lifecycle.approval.override (approval-view, completion-evidence, delivery gate, gates.ts BUILD override) see the same values; deferral is a separate field. [[c2]]
- The insrc_workflow_step input schema and multi-turn behaviour are unchanged; only its description text changes. [[c1]]

## 7. Test strategy

**Test framework:** `node:test with node:assert/strict, run through the repository test coordinator (npm test -- <globs>)`

**Test levels**

- **unit** — End and resume handler refusals and successful transitions against a real LifecycleService over a temp repo store.
  - Subjects: `src/daemon/__tests__/workflow-end.test.ts (new): handleWorkflowEnd, handleWorkflowResumeDeferred`, `src/workflow/artifact-core/__tests__/lifecycle-correct.test.ts: expectedHeadHash forwarded for withdraw, supersede and resume`, `src/workflow/artifact-core/__tests__/lifecycle-transition.test.ts: 'approve' with detail.defer sets approval.deferral; 'resume' clears it and is refused without one`
  - Fixtures: `Temp repo with draft, approved, rejected, completed and deferred-approved ISSUE heads written through the store, following workflow-correct.test.ts and src/workflow/__tests__/helpers/approved-issue.ts`
- **unit** — Approve with defer skips the bugfix follow-on and still runs the approve pipeline.
  - Subjects: `src/workflow/bugfix/__tests__/bugfix-mount.test.ts: deferred ISSUE yields one 'bugfix-deferred' outcome and no advance spy call; undeferred ISSUE unchanged`, `src/daemon/__tests__/workflow-approve-pipeline.test.ts: defer rejected with epicHash, on a non-ISSUE and when blank; accepted defer records outcome { result: 'deferred' }`
- **unit** — MCP dispatch: argument validation, repo fallback, forwarding and error text for insrc_workflow_end, insrc_workflow_resume and insrc_workflow_approve's defer; insrc_present headDigests including deferred entries.
  - Subjects: `src/mcp/__tests__/workflow-end-dispatch.test.ts (new)`, `src/mcp/__tests__/present-dispatch.test.ts: headDigests present for pending and deferred entries, absent when the daemon sends no headHash`
- **contract** — Daemon method wiring and tool surface stay aligned.
  - Subjects: `workflow.end and workflow.resumeDeferred registered, audited as modifying with pathParams artifactPath, routed as session methods (workflow-rpc-correction.test.ts pattern)`, `tool-surface.golden.json regenerated: insrc_workflow_end and insrc_workflow_resume added, insrc_workflow_approve gains defer, insrc_workflow_step description free of `insrc workflow` commands`
- **smoke** — Close the four named records with the built tool, each after insrc_present and the user's in-chat yes; exercise defer and resume on a throwaway ISSUE in a temp repo.
  - Subjects: `ISSUE-eec7696bfe221265 superseded by ISSUE-516707441b5dc636`, `ISSUE-9bf89afcc1bf58b1, ISSUE-7fa297efd4bd1c59, ISSUE-467db7a3ef5e87a1 withdrawn with their fixes named`, `Temp-repo ISSUE approved with defer (no nextCall, listed as deferred), then resumed (nextCall returned)`

**Acceptance mapping**

| Criterion | Proving tests |
| :--- | :--- |
| `ac1` | `workflow-end.test.ts: withdraw of a draft ISSUE sets status withdrawn, keeps description/payload/citations, appends one change-log entry with outcome 'withdrawn' and the reason, and runs no approve follow-on` |
| `ac2` | `workflow-end.test.ts: supersede of a draft ISSUE sets status superseded and adds the { entityId, type, relation: 'supersedes' } reference` |
| `ac3` | `workflow-end.test.ts: missing expectedHeadHash refuses confirmation-required and leaves head and log byte-identical (end and resume)`, `workflow-end.test.ts: head edited after the digest was taken refuses head-changed (end and resume)`, `workflow-end-dispatch.test.ts: tools refuse before any daemon call when expectedHeadHash is omitted` |
| `ac4` | `workflow-end.test.ts: approved (including deferred), completed, withdrawn and superseded heads refuse not-endable with no write`, `workflow-end.test.ts: unknown, malformed and self-referencing supersededBy refuse replacement-not-found`, `workflow-end.test.ts: retry after a successful end refuses not-endable without a second log entry` |
| `ac5` | `tool-surface golden / present-steering.test.ts: no registered tool description contains `insrc workflow approve`, `insrc workflow amend` or `insrc workflow chain`` |
| `ac6` | `Smoke: after each confirmation, the four ISSUE heads read back withdrawn/superseded with the expected reason or reference, recorded as reported evidence in the BUILD` |

## 8. Migration

**State before:** Withdraw and supersede exist in LifecycleService but are reachable only from internal code, and only insrc_workflow_correct binds a write to an insrc_present preview, via correctionDigests for hash-mismatched records (bundle 1). insrc_present returns no digest for an ordinary pending record (bundle 1). Approving an ISSUE always runs advanceApprovedBugfixes, which stamps its parent and returns the bugfix nextCall; there is no way to approve an ISSUE and hold its chain, so a deferral had to be written by hand (ISSUE-7b2ae9c9532c9c36's DEFERRAL.md), and an approved ISSUE is neither in workflow.pending nor presentable (bundle 2). The insrc_workflow_step description names `insrc workflow approve`, `insrc workflow amend` and `insrc workflow chain`, none of which exist (bundle 1).

**State after:** workflow.pending entries carry an optional headHash and deferred approved ISSUEs are listed with deferred:true; insrc_present returns headDigests for them. insrc_workflow_end (daemon workflow.end) ends a draft, pending-review or rejected record as withdrawn or superseded, bound to that digest under the record's lock. insrc_workflow_approve accepts an optional defer reason for a single ISSUE: the approval records lifecycle.approval.deferral and the bugfix follow-on is skipped. insrc_workflow_resume (daemon workflow.resumeDeferred) clears the deferral with a new 'resume' lifecycle operation, bound the same way, and returns the bugfix nextCall. The insrc_workflow_step description names only supported tools. Four stale ISSUE records are ended through the new tool.

**Zero downtime:** yes — **Data rewrite:** no

**Steps**

1. In the lifecycle core, add the optional approval.deferral field, accept detail.defer on 'approve', add the 'resume' operation (approved -> same, requires a deferral), and forward expectedHeadHash to the store for withdraw, supersede and resume. — ↩ rollbackable
2. Add the optional headHash and deferred fields to workflow.pending entries and list deferred approved ISSUEs; add headDigests to insrc_present's answer. — ↩ rollbackable
3. Accept the optional defer reason in insrc_workflow_approve and the daemon workflow.approve handler (single ISSUE only), and make advanceApprovedBugfixes return a 'bugfix-deferred' outcome instead of advancing a deferred ISSUE. — ↩ rollbackable
4. Add src/daemon/workflow-end.ts with the workflow.end and workflow.resumeDeferred handlers, their handler-table entries, audit rows (modifying, pathParams artifactPath) and thread-routing rows. — ↩ rollbackable
5. Register the insrc_workflow_end and insrc_workflow_resume MCP tools and their daemon-stream forwarders; rewrite the insrc_workflow_step description; regenerate tool-surface.golden.json. — ↩ rollbackable
6. Rebuild and restart the daemon and MCP server, then end the four named ISSUE records one at a time, each after insrc_present and the user's explicit in-chat yes. — ✕ non-rollbackable

**Backward compat:** All changes are additive. insrc_present keeps presented / notPending / correctionDigests / correctionContent and adds an optional headDigests map. workflow.pending entries gain optional headHash and deferred fields; existing entries keep their shape, and the VS Code and JetBrains clients that do not read the new fields still list a deferred ISSUE as an entry. insrc_workflow_approve without defer behaves exactly as before, including the bugfix follow-on. insrc_workflow_correct and LifecycleService callers that pass no expectedHeadHash or defer are unchanged. Existing approved heads have no deferral field and read as not deferred. insrc_workflow_step keeps its input schema; only its description text changes. Ending a record is terminal, so step 6 is not rolled back by reverting code.

## 9. Alternatives considered

### 9.1 a1: End tool plus a deferral carried on the approval — **CHOSEN**

insrc_workflow_end withdraws or supersedes; insrc_workflow_approve takes an optional defer reason recorded on lifecycle.approval like an override; a new insrc_workflow_resume clears it and returns the bugfix nextCall.

Keep the first run's design for ending records: one MCP tool insrc_workflow_end forwarding to daemon workflow.end (new src/daemon/workflow-end.ts), bound by sc1 to the headHash insrc_present returns in a new headDigests map, ending only draft, pending-review or rejected records via the existing withdraw/supersede lifecycle operations with expectedHeadHash forwarded. For deferral, insrc_workflow_approve gains an optional `defer` reason accepted only for a single ISSUE artifactPath; approveWorkflowTarget passes it to the existing 'approve' operation as detail.defer, stored as lifecycle.approval.deferral {reason} beside the existing override, and recorded in the change-log outcome. advanceApprovedBugfixes skips an ISSUE whose approval carries a deferral and returns a 'bugfix-deferred' follow-on entry instead of a nextCall. A new lifecycle operation 'resume' (approved -> same) removes the deferral; a new MCP tool insrc_workflow_resume -> daemon workflow.resumeDeferred applies it bound by sc1 and then runs advanceBugfixAfterIssue, returning its nextCall. workflow.pending lists deferred approved ISSUEs with deferred:true and their headHash so insrc_present can open and bind them and they are never forgotten.

### 9.2 a2: A new 'deferred' lifecycle status

Approving with a defer reason moves the ISSUE to a new non-terminal status 'deferred'; resume moves it to 'approved' and runs the follow-on.

Add 'deferred' to NON_TERMINAL in src/workflow/artifact-core/lifecycle.ts with transitions approve-deferred (draft -> deferred) and resume (deferred -> approved). insrc_workflow_approve's defer reason selects the deferred transition; the follow-on seam does nothing for a deferred record because it is not approved. Resume goes through insrc_workflow_end with an op 'resume', bound by sc1. Ending tool as in a1.

**Rejected because:** Works but contradicts the HLD's no-new-status decision and departs from the amended sc2 shape (ac4 and sc2 partial).

### 9.3 a3: Meta-only deferral flag

The approve handler writes meta.deferral beside the approval without touching the lifecycle; resume clears it.

Approval is unchanged; when a defer reason is given, the daemon handler writes meta.deferral {reason, by, at} with a meta-only write (as gates.ts does for rangeBase) and the follow-on seam reads it to skip. Resume clears the field and runs the advance. Ending tool as in a1.

**Rejected because:** Smallest, but the deferral and resumption are not in history (against k4/k5's audit intent), sc1 binding is weakened and it departs from the amended sc2 (sc1, sc2 partial).

## 10. References

- **[[c1]]** `analyze-bundle` `src/daemon/workflow-correct.ts` — "insrc_workflow_correct is the template: MCP registration and dispatch in src/mcp/server.ts, unaryRpc('workflow.correct') in src/mcp/daemon-stream.ts, handler src/daemon/workflow-correct.ts ... audit r"
- **[[c2]]** `analyze-bundle` `src/workflow/bugfix/mount.ts:102` — "approveFollowOn ... runs advanceApprovedBugfixes (src/workflow/bugfix/mount.ts:102) before the approve pipeline; for an approved ISSUE it calls advanceBugfixAfterIssue ... returns nextAfterIssue(stamp"
- **[[c3]]** `analyze-bundle` `src/mcp/server.ts:1350-1426` — "handleInsrcPresent (src/mcp/server.ts:1350-1426) reads workflow.pending and returns digests only through the correction fallback (workflow.correctionPresentable)"
- **[[c4]]** `analyze-bundle` `src/workflow/artifact-core/lifecycle-service.ts` — "LifecycleService.apply ... records the withdraw reason in the change-log outcome and forwards expectedHeadHash to the store only for 'correct'"
- **[[c5]]** `analyze-bundle` `src/workflow/gates.ts:779` — "approveWorkflowTarget applies lifecycle 'approve' with detail {override:{reason}} when overrideReview is given (src/workflow/gates.ts:779); lifecycle.ts:248-249 stores it as lifecycle.approval.overrid"
- **[[c6]]** `doc` `docs/standalone/restore-readable-er-attribute-text-dark-E202612227b2ae9c9/DEFERRAL.md`
- **[[c7]]** `doc` `.insrc/artifacts/AMD-e1bfe4a4e63b6e95-1.json` — "sharedContract.methodAdd on sc2: resumeDeferred"
