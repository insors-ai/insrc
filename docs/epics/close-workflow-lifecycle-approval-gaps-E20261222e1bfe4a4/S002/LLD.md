<!-- insrc:artifact LLD-e1bfe4a4e63b6e95-s2 -->

# LLD: STORY-e1bfe4a4e63b6e95-s2 — Approval surfaces that do what they say

## Summary

**Epic:** `close-workflow-lifecycle-approval-gaps`
**HLD base run:** `wf-1797921684890-qs7qhd`
**HLD effective hash:** `a43a397fc83e...`

Approval surfaces stop failing silently. When the daemon will withhold an approval that a recorded reason can pass (today: a later Story's BUILD without its Epic impact paragraph), the review pane says why and lets the reviewer approve with a reason, recorded exactly as a chat approval with an override reason; a withhold no reason can pass is explained and handed to chat. An approval's check-in commits every file the approval touched, including the Define's change log and every companion the tracker link step will attach, and define, extend, issue and build approvals are checked in too. A new human-gated revision call lets a session replace an approved record's content: it returns to draft with a new revision and must be presented and approved again.

## Contents

1. [Epic impact analysis](#1-epic-impact-analysis)
2. [HLD context](#2-hld-context)
3. [Contract details](#3-contract-details)
4. [Data model changes](#4-data-model-changes)
5. [Interaction with shared contracts](#5-interaction-with-shared-contracts)
6. [Error paths](#6-error-paths)
7. [Test strategy](#7-test-strategy)
8. [Migration](#8-migration)
9. [Alternatives considered](#9-alternatives-considered)
10. [UX](#10-ux)
11. [References](#11-references)

## 1. Epic impact analysis

**Stories covered:** `s1`

s1 built the confirmation binding (sc1) this Story consumes: insrc_present returns headDigests, and workflow.end / workflow.resumeDeferred refuse confirmation-required and head-changed (src/daemon/workflow-end.ts). The revision path reuses that binding and its refusal shapes. s1 also added defer to approval (src/workflow/gates.ts approveWorkflowTarget, src/daemon/workflow-approve.ts) and changed the pending list (headHash, deferred) that the panes read; overrideReason must flow through the same approveWorkflowTarget options without disturbing defer. s1's known limit ISSUE-60749d5c012580e7 (a late head-changed can still journal) applies to any new bound write here. ISSUE-b977a6ac8c921cd5 (outside the Epic) made tracked BUILDs listed without a CR record, so the pane now shows BUILDs whose Epic-impact withhold is the main remaining reason an approval is withheld. s1's t7 fixed bare-id handling in src/mcp/server.ts; new MCP tools must reuse that endTarget logic.

**Sources:**
- .insrc/artifacts/BUILD-e1bfe4a4e63b6e95-s1.json
- docs/epics/close-workflow-lifecycle-approval-gaps-E20261222e1bfe4a4/S001/TESTS.md
- .insrc/artifacts/LLD-e1bfe4a4e63b6e95-s1.json
- src/daemon/workflow-end.ts
- src/mcp/server.ts

## 2. HLD context

> See **HLD-e1bfe4a4e63b6e95** § 2. Framework summary

**Rollout phase:** Phase B — approval surfaces and drift flagging
**Owns:** `sc3` (Review decision override)
**Consumes:** `sc1` (Human confirmation binding)

**Adjacent scope (owned by other stories — do NOT implement here):**
- `s1`: The MCP tool's argument validation and description text, the new handler module, its audit and thread-routing rows, and the rewrite of the insrc_workflow_step tool description so it names only insrc_workflow_approve and supported tools. Closing the four named ISSUE records with the new tool, each on the user's confirmation, is the story's last step. — owns `sc1`, `sc2`
- `s3`: How a later approved change determines which earlier records it contradicts, where the flag is shown, and the acknowledgement flow, which applies the existing ack-stale operation only on the user's confirmation. — owns `sc4`
- `s4`: Older-format detection during repo.add, the converter extension for flat legacy amendments, and leaving original records intact when conversion fails part-way. — owns `sc5`
- `s5`: The on-disk layout and write path of the durable store under the daemon's own directory, reload on start, and pruning by the existing 100-entry LRU and 1-hour idle TTL. — owns `sc6`
- `s6`: Private implementation of s6: Note a changed or retired definition constraint or criterion
- `s7`: Private implementation of s7: Judge a Task on its own work, not the Story's later approval

## 3. Contract details

**Surface level:** public

### 3.1 `handleReviewDecision`

```typescript
(params: ReviewDecisionRequest & { overrideReason?: string | undefined } | undefined, repoEnv: string | undefined, deps?: ReviewDecisionDeps) => Promise<ReviewDecisionResult | ReviewDecisionError>
```

**Parameters:**
- `overrideReason: string | undefined` _(optional)_ — sc3: a reason recorded on the approval; passed to approveWorkflowTarget as overrideReview. Only meaningful with decision 'approve'.

**Returns:** `ReviewDecisionResult & { overridable?: boolean }` — As today; a 'withheld' outcome also says whether an approval with a reason would pass the withhold (overridable).

**Errors:**
- `{ error }` when overrideReason given with a decision other than approve, or blank after trimming

**Preconditions:**
- the document is pending (approvalStateOf === 'pending')

**Postconditions:**
- an approval with overrideReason carries approval.override.reason exactly as insrc_workflow_approve with overrideReview does
- without overrideReason behaviour is unchanged

### 3.2 `readArtifactContent`

```typescript
(...) => Promise<ArtifactContent & { approvable: boolean; blockReason?: string | null; overridable?: boolean }>
```

**Returns:** `ArtifactContent` — sc3 ReviewDecisionStatus: approvable is false and blockReason states why when approval would be withheld for a pending document; overridable says whether a reason passes it.

**Postconditions:**
- a pending later Story's BUILD without its Epic impact paragraph reads approvable false, overridable true, blockReason naming the missing paragraph
- every other document reads approvable true as today

### 3.3 `commitApprovedArtifacts`

```typescript
(approval: ApprovalResult) => Promise<CommitArtifactsResult | undefined>
```

**Returns:** `CommitArtifactsResult | undefined` — The check-in commit, now over the approved artifact's own files (json, md), its head files, the unit head files, the Define json, md and change log where the workflow adds the Define, and every companion the attach step links.

**Preconditions:**
- a github tracker with commitArtifacts, as today

**Postconditions:**
- no file the attach step links is left uncommitted by the approval

### 3.4 `approvePipelineFollowOn`

```typescript
(approved: WorkflowApproveResult['approved'], opts: { readonly withTracker: boolean }) => Promise<FollowOnOutcome[]>
```

**Returns:** `FollowOnOutcome[]` — As today for design.epic, design.story and plan; define, extend, issue and build approvals now get an 'artifact-commit' entry (check-in only: no publication, no attach).

**Postconditions:**
- an approval's follow-on never fails the approval

### 3.5 `companionsOf`

```typescript
(repoPath: string, artifactId: string) => string[]
```

**Returns:** `string[]` — Exported from src/workflow/tracker/attach-unit.ts so the check-in and the attach use one list.

### 3.6 `workflow.revise`

```typescript
(params: { repo: string; artifactPath: string; expectedHeadHash: string; body: Record<string, unknown>; citations?: Citation[] | undefined; reason: string; actor?: unknown }) => Promise<{ artifactId: string; status: 'draft'; revision: number; headHash: string } | { error: string; detail?: string; currentHeadHash?: string; currentStatus?: string }>
```

**Parameters:**
- `expectedHeadHash: string` — sc1 binding: the headDigests entry insrc_present returned
- `body: Record<string, unknown>` — the record's complete new body, validated against its kind's schema
- `citations: Citation[]` _(optional)_ — new citations; kept as they are when omitted
- `reason: string` — why the content changes, written to the change log

**Returns:** `{ artifactId, status: 'draft', revision, headHash }` — The HLD boundary's supported revision path: the record now holds the new content as a draft revision and its page is re-rendered; it is approved only by a later insrc_workflow_approve.

**Errors:**
- `confirmation-required` when expectedHeadHash missing
- `head-changed` when the head differs from expectedHeadHash
- `not-revisable` when kind is BUILD, TESTS, TASKS, STORY, EPIC, CR or AMD (generated or ledger records), or status is terminal, in-signoff or signed-off
- `invalid-body` when body fails the kind's schema
- `integrity` when the head's content hash does not match its content; insrc_workflow_correct repairs that
- `no-change` when the new content hashes the same as the current

**Preconditions:**
- the user was shown the record through insrc_present and said yes in chat to this revision

**Postconditions:**
- status is draft with a new revision number; the change log has an 'update' entry with the reason and actor
- the page (.md) is re-rendered from the new body
- nothing else is written; approval is never recorded by this call

## 4. Data model changes

### 4.1 `WorkflowReviewDecision params` — field-add

optional overrideReason (sc3)

**Call sites:**
- `src/workflow/review-decision.ts`
- `vscode-plugin/src/chat/docs-review-client.ts`

### 4.2 `ArtifactContent` — field-add

overridable?: boolean beside the existing approvable and blockReason (sc3's blockedReason is the existing blockReason field)

**Call sites:**
- `src/workflow/artifact-content.ts`
- `vscode-plugin/src/chat/docs-review-client.ts`
- `jetbrains-plugin/src/main/kotlin/ai/insors/insrc/jetbrains/daemon/DaemonGateway.kt`

## 5. Interaction with shared contracts

| Contract | Role | How |
| :--- | :--- | :--- |
| `sc3` | implements | overrideReason on workflow.reviewDecision; the status side uses the existing approvable and blockReason fields of the content call (the HLD's blockedReason) plus overridable. Names stay as the clients already read them (k6). |
| `sc1` | consumes | workflow.revise and insrc_workflow_revise require expectedHeadHash from insrc_present and refuse confirmation-required / head-changed with s1's shapes; the MCP tool reuses s1's endTarget path handling. |

## 6. Error paths

**Error cases**

- **Approve with a reason on a document whose withhold no reason passes (team refusal, lifecycle conflict, illegal transition)** (recoverable)
  - Detection: approveWorkflowTarget still returns it in skipped[] with a non-overridable kind
  - Response: outcome 'withheld' with the reason and overridable false; the pane shows the reason and offers 'Ask in chat' instead of the reason field
  - User impact: The reviewer sees why and where to continue; nothing is recorded
- **Pane approve without a reason on an overridable withhold** (recoverable)
  - Detection: refuseEpicImpact skips it because overrideReview is undefined
  - Response: outcome 'withheld', overridable true; the pane opens the reason field
  - User impact: No silent no-op
- **Check-in commit fails (git error, denied tool, nothing to commit)** (recoverable)
  - Detection: commitAndPush returns committed false with a reason, or throws ToolDenied
  - Response: artifact-commit follow-on entry with ok false and the reason; the attach step reports 'not committed' as today
  - User impact: The approval stands; the user is told what was not checked in
- **Revise with a stale or missing head fingerprint** (recoverable)
  - Detection: expectedHeadHash missing, or the head hash read under the write lock differs
  - Response: confirmation-required or head-changed with currentHeadHash; nothing written
  - User impact: The agent must present the record again
- **Revise a body that fails its kind's schema** (recoverable)
  - Detection: the kind's artifact schema validation (the same schema its synthesize step uses) reports errors
  - Response: invalid-body with the first errors; nothing written
  - User impact: The agent fixes the body
- **Revise a head whose stored hash does not match its content** (recoverable)
  - Detection: lifecycle.inspect integrity.ok is false
  - Response: integrity refusal pointing at insrc_workflow_correct
  - User impact: Repair first, then revise
- **Page re-render fails after the content write** (recoverable)
  - Detection: the renderer throws or the md write fails
  - Response: the call returns an error naming the page; the head keeps the new draft revision, and the next revise or synthesize re-renders
  - User impact: The page may show old text until re-rendered; the head is authoritative and still needs approval

**Edge cases**

| Input | Expected |
| :--- | :--- |
| overrideReason on a document that would not be withheld | approved, with the reason recorded on the approval, as insrc_workflow_approve with overrideReview does |
| overrideReason with decision reject or feedback | refused before anything is written |
| A content-load failure in the pane | stays non-approvable with no reason field: the reviewer did not see the body |
| A companion listed in body.companions that does not exist on disk | left out of the check-in, as the attach step leaves it out |
| An issue approval with defer | checked in like any issue approval; the deferral is unchanged |
| Revise an approved HLD | the HLD returns to draft; dependent LLDs' staleness follows the existing HLD-hash rule (s3 owns flagging) |
| Revise a draft or rejected record | allowed: it stays or returns to draft with a new revision |

**Invariants to preserve**

- Approval is recorded only by approveWorkflowTarget (insrc_workflow_approve or workflow.reviewDecision); the revise call never approves. [[c1]]
- The pane never offers approve on a body the reviewer has not seen (content-load failure) or on a correction target. [[c2]]
- The check-in stays gated on a github tracker with commitArtifacts, and a follow-on failure never fails the approval. [[c3]]
- A content change on a non-terminal head returns it to draft with a new revision; terminal heads refuse content changes. [[c4]]

## 7. Test strategy

**Test framework:** `node:test via tsx (npx tsx --test), Node 22.22.1; VS Code webview logic tests under vscode-plugin/src/**/__tests__ with the same runner; JetBrains Kotlin tests via Gradle test`

**Test levels**

- **unit** — Override reason flow, withhold status, check-in file set, revise refusals and draft return
  - Subjects: `src/workflow/__tests__/review-decision.test.ts`, `src/workflow/__tests__/artifact-content.test.ts`, `src/daemon/__tests__/approve-pipeline.test.ts`, `src/daemon/__tests__/workflow-revise.test.ts`, `src/mcp/__tests__/workflow-revise-dispatch.test.ts`, `vscode-plugin/src/chat/__tests__/docs-review-client.test.ts`
  - Fixtures: `temp repo with a tracked Epic whose later Story BUILD lacks the Epic impact paragraph`, `approved HLD with a companion file changed on disk`, `fake commitAndPush recording the file set`
- **contract** — Daemon call names and payload shapes stay aligned with the clients (k6)
  - Subjects: `src/mcp/__tests__/tool-surface.golden.json`, `daemon handler registry and audit/routing rows for workflow.revise`, `jetbrains-plugin DaemonGateway content and approve mapping`
- **smoke** — Live: pane shows a withheld reason and approves with a reason; revise an approved throwaway record back to draft
  - Subjects: `installed VS Code extension against the running daemon`, `insrc_workflow_revise on a throwaway repo`

**Acceptance mapping**

| Criterion | Proving tests |
| :--- | :--- |
| `ac1` | `artifact-content: a pending later-Story BUILD without Epic impact reads approvable false, overridable true, blockReason set; other documents approvable true`, `docs-review-client: overridable withhold maps to the reason control; non-overridable to the chat hand-off; load failure stays blocked with no reason control`, `smoke: pane shows the reason and both controls` |
| `ac2` | `review-decision: approve with overrideReason records approval.override.reason equal to insrc_workflow_approve with overrideReview on an identical fixture`, `review-decision: overrideReason with reject/feedback or blank is refused and writes nothing`, `review-decision: withheld outcome carries overridable` |
| `ac3` | `approve-pipeline: design.story approval commits LLD json/md, head files, unit head, Define json/md/log and every existing companion from companionsOf`, `approve-pipeline: define, extend, issue and build approvals produce an artifact-commit entry without publish or attach`, `approve-pipeline: a missing companion is left out; a commit failure leaves the approval standing` |
| `ac4` | `workflow-revise: approved record revised returns draft with revision+1, change log 'update' entry with reason, page re-rendered, no approval recorded`, `workflow-revise: missing/stale expectedHeadHash, terminal/signed-off/generated kinds, invalid body, integrity mismatch and no-change are refused and write nothing`, `workflow-revise-dispatch: MCP tool forwards with resolved path and requires expectedHeadHash` |

## 8. Migration

**State before:** Per the s1 bundles: the pane's approve sends no reason and a withheld approval shows no cause; content always reads approvable true; the check-in runs only for design.epic, design.story and plan and leaves out the Define change log and companions; no call revises approved content.

**State after:** workflow.reviewDecision accepts overrideReason; content reports approvable, blockReason and overridable for overridable withholds; the VS Code pane shows the reason with approve-with-reason or a chat hand-off; JetBrains shows the same reason; the check-in covers every file the approval touched for all approval workflows; workflow.revise and insrc_workflow_revise revise a record back to draft under the sc1 binding.

**Zero downtime:** yes — **Data rewrite:** no

**Steps**

1. Add optional overrideReason to workflow.reviewDecision and pass it to approveWorkflowTarget as overrideReview; add overridable to the withheld result — ↩ rollbackable
2. Compute approvable/blockReason/overridable in the content call for a pending later-Story BUILD without its Epic impact paragraph — ↩ rollbackable
3. Widen the check-in file set and run the check-in for define, extend, issue and build approvals — ↩ rollbackable
4. Add workflow.revise with its audit and routing rows, and the insrc_workflow_revise MCP tool; regenerate the tool-surface snapshot and steering catalog — ↩ rollbackable
5. Update the VS Code pane (reason text, reason field, chat hand-off) and the JetBrains reason display; ship a new vsix — ↩ rollbackable

**Backward compat:** All new fields are optional: older clients that send no overrideReason and ignore overridable behave as today; older daemons ignore overrideReason (the approval is then withheld as before, never wrongly recorded). workflow.revise is a new call; nothing existing changes name or shape. The wider check-in only adds files to an existing, tracker-gated commit.

## 9. Alternatives considered

### 9.1 a1: Extend the existing calls, plus one bound revise call — **CHOSEN**

overrideReason on workflow.reviewDecision and a withhold reason on content; check-in set derived from the approved artifact; a new workflow.revise call and insrc_workflow_revise tool bound by sc1.

(1) workflow.reviewDecision gains optional overrideReason, passed to approveWorkflowTarget as overrideReview; a withheld result also says whether a reason would pass it. readArtifactContent pre-checks the withholds that a reason passes (a later Story's BUILD without Epic impact) and returns approvable false with blockedReason; the VS Code pane shows the reason, a reason field and 'Approve with reason', or a hand-off to chat for a withhold no reason passes. JetBrains already offers 'Approve anyway', it only needs the reason text. (2) commitApprovedArtifacts derives its set from the approved artifact: its json and md, head files, the unit head, the Define and its change log where the workflow adds it, and every companion the attach step will link (attach-unit's companion list, exported); the follow-on runs the check-in (no publication, no attach) for define, extend, issue and build approvals. (3) workflow.revise {repo, artifactPath, expectedHeadHash, body, citations?, reason} validates the body against the kind's schema, writes it through LifecycleService.updateContent (approved -> draft, new revision, change log entry with the reason) and re-renders the page; insrc_workflow_revise requires insrc_present and the user's yes, and never approves.

### 9.2 a2: Revision as a field patch on workflow.correct

Same pane and check-in changes; revision added to workflow.correct as a mode that patches named body fields.

Pane and check-in as in a1. workflow.correct gains mode 'revise' with a JSON patch of body fields, applied through the same correction write that returns the head to draft; insrc_workflow_correct carries the new mode.

**Rejected because:** Same pane and check-in; ac4 is partial because revision and repair share one gate and description.

### 9.3 a3: Smallest: pane and check-in only, revision by re-running the stage

Pane override and widened check-in; an approved document is revised by re-running its workflow stage, which writes a new draft revision.

Pane and check-in as in a1. No new revision call: to change an approved DEF/HLD/LLD/PLAN a session re-runs define/design.epic/design.story/plan, whose synthesize writes the record again (a new draft revision), and the user approves it again.

**Rejected because:** Smallest, but violates ac4: no supported path for ISSUE/SPEC and other kinds, and a stage re-run is not bound to a presented head.

## 10. UX

- [UX mock](./ux-mock.html)

## 11. References

- **[[c1]]** `code` `src/workflow/review-decision.ts`
- **[[c2]]** `code` `vscode-plugin/src/chat/docs-review-panel.ts`
- **[[c3]]** `code` `src/daemon/approve-pipeline.ts`
- **[[c4]]** `code` `src/workflow/artifact-core/lifecycle.ts`
- **[[c5]]** `code` `src/workflow/gates.ts`
- **[[c6]]** `code` `src/workflow/artifact-content.ts`
- **[[c7]]** `code` `src/workflow/tracker/attach-unit.ts`
- **[[c8]]** `code` `src/workflow/artifact-core/lifecycle-service.ts`
- **[[c9]]** `prior-artifact` `.insrc/artifacts/BUILD-e1bfe4a4e63b6e95-s1.json`
- **[[c10]]** `code` `jetbrains-plugin/src/main/kotlin/ai/insors/insrc/jetbrains/review/ArtifactContentPane.kt`
