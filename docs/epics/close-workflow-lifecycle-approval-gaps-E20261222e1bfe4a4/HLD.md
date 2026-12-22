<!-- insrc:artifact HLD-e1bfe4a4e63b6e95 -->

# HLD: close-workflow-lifecycle-approval-gaps

## Summary

Each fix lands in the module that already owns its concern. Ending a record is a new human-gated tool built like the existing correction tool, bound to a record the user was just shown, and it applies the existing withdraw and supersede lifecycle operations. The review pane's blocked Approve, the approval check-in, drift flagging, conversion on registration and durable step state each extend their own existing call or store, without a new approval path or a new lifecycle state.

## Contents

1. [Problem context](#1-problem-context)
2. [Framework summary](#2-framework-summary)
3. [Architecture shape](#3-architecture-shape)
4. [Shared contracts](#4-shared-contracts)
5. [Story boundaries](#5-story-boundaries)
6. [Non-functional targets](#6-non-functional-targets)
7. [Rollout](#7-rollout)
8. [Alternatives considered](#8-alternatives-considered)
9. [References](#9-references)

## 1. Problem context

> See **DEF-e1bfe4a4e63b6e95** § 1. Problem

## 2. Framework summary

Extend the existing lifecycle surfaces per story (alternative a1). Story s1 adds a human-gated record-ending tool and daemon call modelled on insrc_workflow_correct, and owns the confirmation-binding rule that later human-gated actions in s2 and s3 reuse. Story s2 extends the existing review-decision call with an optional override reason, widens the approval check-in to every file the approval changed, and adds a supported revision path. Story s3 drives the existing mark-stale and ack-stale operations from the points where amendments, build deviations and bugfix approvals complete. Story s4 makes repository registration detect the older format and run or offer the existing converter, extended for flat legacy amendments. Story s5 places a daemon-owned durable store behind the existing shared step-state interface, keeping tokens and the LRU and idle TTL rules.

## 3. Architecture shape

Layers stay as they are: MCP tool (src/mcp/server.ts) -> unary IPC forwarder (src/mcp/daemon-stream.ts) -> daemon handler table (src/daemon/handler-runtime.ts) -> handler module -> LifecycleService (src/workflow/artifact-core/lifecycle-service.ts). New and changed relationships: (1) s1 adds a new MCP tool -> new IPC method -> new handler module -> LifecycleService withdraw/supersede, one-to-one with the correction path, plus its audit row (src/daemon/repo-call-audit.ts) and thread-routing row (src/daemon/threads/method-class.ts); (2) s2 adds an optional override field to the existing workflow.reviewDecision payload (VS Code and JetBrains clients -> daemon, backward compatible) and changes only the file set the approve follow-on commits (src/daemon/approve-pipeline.ts); (3) s3 adds calls from the amendment, build-deviation and bugfix approval completion points to the existing mark-stale operation, directed from the changed record to each earlier record it contradicts (one change -> many flagged records); (4) s4 adds a call from the repo.add handler to the existing converter in src/daemon/repo-convert.ts; (5) s5 adds a durable store beneath LocalStepStateStore/HubStepStateStore (src/daemon/threads/step-state.ts) and the analyze-step private store, written only by the daemon. No relationship is removed and no existing call changes name.

## 4. Shared contracts

### 4.1 sc1: Human confirmation binding

**Owner Story:** `s1`
**Consumed by:** `s2`, `s3`

**Purpose:** Every human-gated action that changes a record's lifecycle on an agent's request acts only on the exact record revision the user was shown through insrc_present in the same turn, and refuses otherwise with a reason that says confirmation is needed.

**Interface sketch (type-level):**

```
interface ConfirmationBinding {
  /** Repo-relative path or artifact id of the record the user was shown. */
  artifactPath: string;
  /** headHash returned by insrc_present for that record; must match the current head. */
  expectedHeadHash: string;
}
type ConfirmationRefusal =
  | { error: 'confirmation-required'; detail: string }
  | { error: 'head-changed'; detail: string; currentHeadHash: string };
```

**Assumptions cited:** [[c1]]

### 4.2 sc2: End-record request and result

**Owner Story:** `s1`

**Purpose:** The daemon call behind the record-ending tool: withdraw with a reason or supersede with the replacing record, returning the record's new lifecycle state or a structured refusal.

**Interface sketch (type-level):**

```
type EndRecordRequest = ConfirmationBinding & {
  repo: string;
} & (
  | { op: 'withdraw'; reason: string }
  | { op: 'supersede'; supersededBy: string; reason?: string | undefined }
);
interface EndRecordResult {
  artifactId: string;
  status: 'withdrawn' | 'superseded';
  supersededBy?: string | undefined;
  revision: number;
}
type EndRecordRefusal = ConfirmationRefusal
  | { error: 'not-endable'; detail: string; currentStatus: string }
  | { error: 'replacement-not-found'; detail: string };
```

**Assumptions cited:** [[c1]]

### 4.3 sc3: Review decision override

**Owner Story:** `s2`

**Purpose:** An optional reason on the existing review-decision approval so a reviewer can approve a review-blocked document from the pane, recorded exactly like an approval with an override reason made from chat, plus the blocked reason the pane shows.

**Interface sketch (type-level):**

```
interface ReviewDecisionApproveParams {
  repo: string;
  artifactPath: string;
  decision: 'approve';
  /** New, optional: required only when the document is review-blocked. */
  overrideReason?: string | undefined;
}
interface ReviewDecisionStatus {
  approvable: boolean;
  /** New, optional: why approval is blocked, for display. */
  blockedReason?: string | undefined;
}
```

**Assumptions cited:** [[c7]]

### 4.4 sc4: Drift flag

**Owner Story:** `s3`

**Purpose:** The record carried by a design record flagged as out of date: which later change caused it, and how the flag was cleared.

**Interface sketch (type-level):**

```
interface DriftFlag {
  flaggedArtifactId: string;
  causedBy: { artifactId: string; kind: 'amendment' | 'build-deviation' | 'bugfix'; revision: number };
  flaggedAt: string;
}
interface DriftResolution {
  flaggedArtifactId: string;
  resolution: 'updated' | 'acknowledged';
  reason?: string | undefined;
  resolvedAt: string;
}
```

**Assumptions cited:** [[c11]]

### 4.5 sc5: Registration conversion status

**Owner Story:** `s4`

**Purpose:** What repository registration reports about the workflow record format, so clients can offer conversion or show what failed.

**Interface sketch (type-level):**

```
interface RepoAddConversion {
  schema: 'current' | 'older' | 'none';
  conversion: 'not-needed' | 'converted' | 'offered' | 'failed';
  /** Present when conversion failed: records left untouched and why. */
  failures?: Array<{ path: string; reason: string }> | undefined;
}
```

### 4.6 sc6: Durable step-state entry

**Owner Story:** `s5`

**Purpose:** The persisted form of one in-progress step run, keyed by its existing opaque token, so a restarted daemon can continue it or report it finished or expired.

**Interface sketch (type-level):**

```
interface DurableStepEntry {
  kind: 'analyze' | 'workflow' | 'security-review';
  token: string;
  touchedAt: string;
  status: 'active' | 'finished';
  payload: unknown;
}
type StepLookupMiss =
  | { error: 'step-finished'; token: string }
  | { error: 'step-expired'; token: string; touchedAt: string };
```

**Assumptions cited:** [[c10]]

## 5. Story boundaries

### 5.1 Story STORY-e1bfe4a4e63b6e95-s1

**Owns:** `sc1`, `sc2`

The MCP tool's argument validation and description text, the new handler module, its audit and thread-routing rows, and the rewrite of the insrc_workflow_step tool description so it names only insrc_workflow_approve and supported tools. Closing the four named ISSUE records with the new tool, each on the user's confirmation, is the story's last step.

### 5.2 Story STORY-e1bfe4a4e63b6e95-s2

**Owns:** `sc3`
**Depends on:** `sc1`

The review-pane rendering of the blocked state and the override control in the VS Code and JetBrains clients, the widened file set the approve follow-on commits, and how the supported revision path reuses the correction tool's draft-return behaviour.

### 5.3 Story STORY-e1bfe4a4e63b6e95-s3

**Owns:** `sc4`
**Depends on:** `sc1`

How a later approved change determines which earlier records it contradicts, where the flag is shown, and the acknowledgement flow, which applies the existing ack-stale operation only on the user's confirmation.

### 5.4 Story STORY-e1bfe4a4e63b6e95-s4

**Owns:** `sc5`

Older-format detection during repo.add, the converter extension for flat legacy amendments, and leaving original records intact when conversion fails part-way.

### 5.5 Story STORY-e1bfe4a4e63b6e95-s5

**Owns:** `sc6`

The on-disk layout and write path of the durable store under the daemon's own directory, reload on start, and pruning by the existing 100-entry LRU and 1-hour idle TTL.

## 6. Non-functional targets

- **Performance:** Ending a record, overriding a review block and flagging drift are single lifecycle writes per record. Durable step state adds one small daemon-local write per step turn, bounded by the existing 100-entry cap per kind.
- **Security:** Every agent-initiated lifecycle change binds to a record the user was shown in the same turn (sc1). No new approval path: approval remains only insrc_workflow_approve and the existing review-decision call. Only the daemon reads and writes the durable step store.
- **Observability:** Each refusal returns a structured error naming the reason. Ending, overriding and drift flagging each leave a lifecycle history entry with actor and reason.
- **Durability:** Ended records are never deleted. A failed conversion leaves original records untouched. In-progress step runs survive a daemon restart until their existing TTL.

## 7. Rollout

**Phase A — ending records and the confirmation binding**

**Stories:** `s1`

s1 owns sc1, which s2 and s3 consume, and closes the four stale records the Epic names.

**Backward compat:** insrc_workflow_correct and insrc_workflow_approve keep their names and inputs; only the insrc_workflow_step description text changes.

**Phase B — approval surfaces and drift flagging**

**Stories:** `s2`, `s3`

Both depend on s1 and consume sc1; they touch different modules and can proceed in either order.

**Backward compat:** The new workflow.reviewDecision override field is optional, so VS Code and JetBrains clients that do not send it keep working; existing stale-marking from gates.ts keeps its current behaviour.

**Phase C — older-format repositories and durable step state**

**Stories:** `s4`, `s5`

Independent of s1-s3 and of each other; placed last so the ledger fixes land first, but either can start earlier if capacity allows.

**Backward compat:** repo.add keeps its current result fields and adds the conversion status; step tokens keep their format, and a daemon with an empty durable store behaves as today.

**Ordering rationale:** s1 is first because it owns sc1, the confirmation binding s2 and s3 consume, and because closing the four named records is the most immediate need. s2 and s3 follow because their Epic dependsOn edges point at s1. s4 and s5 have no dependencies and own only contracts no other story consumes, so they close the rollout.

**Risky bits**

| Area | Why | Mitigation |
| :--- | :--- | :--- |
| Confirmation binding on the record-ending tool (s1) | If the binding can be satisfied without the user having seen the record, an agent could end records on its own, breaking k1. | Reuse the correction tool's expectedHeadHash binding to an insrc_present preview, and test a call with no preview, with a stale head and with a mismatched record. |
| Drift detection precision (s3) | Flagging records that a change did not actually contradict would bury real drift in noise, and missing real drift defeats the story. | Flag only through explicit relations a change already records (amendment targets, build deviations, bugfix links), and test the no-flag case (ac3) as well as the flag case. |
| Durable step-state reload (s5) | Reloading a partially written or outdated entry after a crash could resume a run from wrong state, misstating the ledger (k4). | Write entries atomically, drop any entry that fails to parse or validate on reload and report it as expired, and keep the existing TTL so old entries do not resurface. |

## 8. Alternatives considered

### 8.1 a1: Extend the existing lifecycle surfaces per story — **CHOSEN**

Each story adds to the layer that already owns its concern, reusing the existing lifecycle operations and the human-gated tool pattern of the correction tool.

Ending a record becomes a new human-gated MCP tool built exactly like the existing correction tool: an MCP registration, a unary daemon call, a handler module that applies the existing withdraw and supersede lifecycle operations, plus its audit and thread-routing rows, bound to a prior presentation of that record. The approval-pane override reuses the review-decision call's existing approval path and adds an override reason to it; the approve check-in fix stays inside the approval follow-on; drift flagging reuses the existing mark-stale and ack-stale operations, triggered from the points where amendments, build deviations and bugfix approvals already complete.

Repository conversion on registration is added as a step of repository registration that detects the older format and calls the existing converter, which is extended to accept flat legacy amendments. Durable step state is added behind the existing shared step-state store interface as a write-through to a daemon-owned file store, so callers keep their opaque tokens and the store's LRU and idle TTL rules continue to apply after a restart.

**Pros:**
- Every story lands in a module that already owns the concern, so each can be designed, built and approved independently in the order the Define gives.
- The close tool copies a pattern that already has per-layer tests (dispatch, handler, fixtures, RPC), so its gating behaviour is proven rather than new.
- No new lifecycle states: withdraw, supersede, mark-stale and ack-stale already exist and are already tested.

**Cons:**
- Five stories touch five different modules, so reviewers need context on each area rather than one design.
- Durable step state adds disk writes on every step turn; with a 100-entry cap per kind that is bounded but not free.

**Cost estimate:** L

### 8.2 a2: One general lifecycle-operation gateway

Expose a single generic human-gated MCP tool and daemon call that applies any named lifecycle operation, and route withdraw, supersede, override, correction and drift acknowledgement through it.

A single tool takes an operation name, a target record and the operation's detail, checks a preview binding, and applies the operation through the lifecycle service. The existing correction tool and the new close, override and drift-acknowledgement actions become operations of this one gateway, and the review pane calls the same daemon method.

Repository conversion and durable step state are unchanged from a1 because they are not lifecycle operations; they are handled in their own modules.

**Pros:**
- One gating implementation for every human-gated lifecycle change, so the confirmation rule is enforced in one place.
- New lifecycle operations later need no new tool registration.

**Cons:**
- Reworks the shipped correction tool and its tests, which this Epic does not need to touch.
- A generic operation parameter lets an agent request operations that must never be agent-initiated (for example approve or complete), so the gateway needs its own allow-list and becomes a second approval path, which conflicts with k2.
- Couples s1, s2 and s3 to one shared design, so they can no longer be approved separately.

**Cost estimate:** L

**Rejected because:** Centralises gating but turns a generic operation parameter into a second route to approval-like operations and couples three stories into one design (partial on k2 and k6).

### 8.3 a3: Repair through the existing correction tool only

Avoid new tools: close records by correcting them, and handle the other fixes with minimal changes in place.

Records that should end are edited and corrected through the existing correction tool so they carry a closing note, rather than reaching a withdrawn or superseded state. Approval surfaces, check-in and conversion are patched minimally in place, drift is reported only in documentation, and step state stays in memory with a clearer error after restart.

This keeps the change set small at the expense of the end states the Define asks for.

**Pros:**
- Smallest change set; no new MCP tool or daemon method.
- No new storage for step state.

**Cons:**
- A corrected record returns to draft and stays open, so it does not reach an honest end state and fails s1 ac1, ac2 and k5.
- Leaves restarts losing in-progress runs, failing s5 ac1 and ac2.
- Documented-only drift does not flag records, failing s3 ac1.

**Cost estimate:** S

**Rejected because:** Cheapest, but fails the Epic's core outcomes: records never reach an end state and restarts still lose runs (violates k4 and k5).

## 9. References

- **[[c1]]** `analyze-bundle` `src/workflow/artifact-core/lifecycle-service.ts` — "Withdraw and supersede exist in LifecycleService and are reached only from internal code (supersession.ts, task-set.ts)"
- **[[c2]]** `analyze-bundle` `src/mcp/server.ts:993` — "The MCP tool insrc_workflow_correct is registered at src/mcp/server.ts:993"
- **[[c3]]** `analyze-bundle` `src/mcp/daemon-stream.ts:334` — "forwards through unaryRpc('workflow.correct') at src/mcp/daemon-stream.ts:334"
- **[[c4]]** `analyze-bundle` `src/daemon/handler-runtime.ts:571-580` — "the daemon handler registered at src/daemon/handler-runtime.ts:571, which lazily imports handleWorkflowCorrect from src/daemon/workflow-correct.ts"
- **[[c5]]** `analyze-bundle` `src/daemon/repo-call-audit.ts:310` — "an audit row (src/daemon/repo-call-audit.ts:310, kind 'modifying', repoParam 'repo', pathParams ['artifactPath'])"
- **[[c6]]** `analyze-bundle` `src/daemon/threads/method-class.ts:275` — "a thread-routing row (src/daemon/threads/method-class.ts:275)"
- **[[c7]]** `analyze-bundle` `src/daemon/approve-pipeline.ts` — "The approve check-in is commitApprovedArtifacts/attachApprovedDocuments in src/daemon/approve-pipeline.ts, both driven by approvePipelineFollowOn."
- **[[c8]]** `analyze-bundle` `src/daemon/handler-runtime.ts:694` — "workflow.reviewDecision (src/daemon/handler-runtime.ts:694) delegates to handleReviewDecision in src/workflow/review-decision.ts"
- **[[c9]]** `analyze-bundle` `src/daemon/repo-convert.ts` — "repo.convert (src/daemon/handler-runtime.ts:608) separately calls handleRepoConvert in src/daemon/repo-convert.ts and is exempt from the schema gate"
- **[[c10]]** `analyze-bundle` `src/daemon/threads/step-state.ts:82-84` — "LocalStepStateStore/HubStepStateStore with a 100-entry LRU and a 1-hour idle TTL"
- **[[c11]]** `analyze-bundle` `src/workflow/gates.ts` — "mark-stale/ack-stale are already applied in src/workflow/gates.ts"
- **[[c12]]** `analyze-bundle` `src/daemon/handler-runtime.ts:360` — "repo.add (src/daemon/handler-runtime.ts:360) validates and registers a path"
