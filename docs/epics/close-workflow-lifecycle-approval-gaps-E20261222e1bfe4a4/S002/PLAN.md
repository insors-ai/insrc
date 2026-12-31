<!-- insrc:artifact PLAN-e1bfe4a4e63b6e95-s2 -->

# Plan: STORY-e1bfe4a4e63b6e95-s2

## Summary

**Epic:** `close-workflow-lifecycle-approval-gaps`
**LLD run:** `wf-1798010237590-g8qcym`
**LLD effective hash:** `a43a397fc83e...`

Building s2 means extending three existing approval surfaces and adding one new bound call. The daemon learns to say when and why an approval would be withheld and to accept a recorded reason from the review pane; the approval check-in grows to cover every file an approval touched, for every approval workflow; and a new workflow.revise call with its insrc_workflow_revise tool lets a session put new content on a record, returning it to draft. The VS Code and JetBrains panes then show the reason and the matching control, and a live check on a throwaway repo closes the Story.

## Contents

1. [Epic impact analysis](#1-epic-impact-analysis)
2. [Tasks](#2-tasks)
3. [Test-strategy coverage](#3-test-strategy-coverage)
4. [References](#4-references)

## 1. Epic impact analysis

**Stories covered:** `s1`

s1 built sc1 (headDigests from insrc_present, confirmation-required/head-changed refusals in src/daemon/workflow-end.ts) which workflow.revise reuses; s1 added defer to approveWorkflowTarget, so overrideReason must pass through the same options without disturbing defer; s1's known limit ISSUE-60749d5c012580e7 applies to the new bound write; s1's t7 bare-id path handling in src/mcp/server.ts must be reused by insrc_workflow_revise; s1 registered workflow.end in the audit, routing and handler-runtime tables, which the revise call extends the same way.

**Sources:**
- .insrc/artifacts/BUILD-e1bfe4a4e63b6e95-s1.json
- docs/epics/close-workflow-lifecycle-approval-gaps-E20261222e1bfe4a4/S001/TESTS.md
- src/daemon/workflow-end.ts
- src/mcp/server.ts

## 2. Tasks

| # | Task | Size | Status | Depends on | Tests | Derived from |
| :--- | :--- | :--- | :--- | :--- | :--- | :--- |
| 1 | **`t1`** Accept an override reason on the pane's approve decision | M | — | — | unit: review-decision: approve with overrideReason records approval.override.reason equal to insrc_workflow_approve with overrideReview; unit: review-decision: overrideReason with reject/feedback or blank is refused and writes nothing; unit: review-decision: withheld outcome carries overridable | [[c1]] [[c6]] [[c7]] |
| 2 | **`t2`** Report a withheld approval in the content call | M | — | — | unit: artifact-content: a pending later-Story BUILD without Epic impact reads approvable false, overridable true, blockReason set; unit: artifact-content: first-Story BUILD, BUILD with Epic impact and non-BUILD documents read approvable true | [[c2]] [[c6]] |
| 3 | **`t3`** Check in every file an approval touched, for every approval workflow | M | — | — | unit: approve-pipeline: design.story approval commits LLD json/md, head files, unit head, Define json/md/log and every existing companion; unit: approve-pipeline: define, extend, issue and build approvals produce an artifact-commit entry without publish or attach; unit: approve-pipeline: a missing companion is left out; a commit failure leaves the approval standing | [[c3]] [[c4]] [[c7]] |
| 4 | **`t4`** Add the workflow.revise daemon call | M | — | — | unit: workflow-revise: approved record revised returns draft with revision+1, change log update entry with reason, page re-rendered, no approval recorded; unit: workflow-revise: missing/stale expectedHeadHash, not-revisable kinds and statuses, invalid body, integrity mismatch and no-change are refused and write nothing; unit: workflow-revise: handler, audit and routing rows registered for workflow.revise | [[c5]] [[c7]] |
| 5 | **`t5`** Add the insrc_workflow_revise MCP tool | M | — | `t4` | unit: workflow-revise-dispatch: MCP tool forwards with resolved path and requires expectedHeadHash; unit: tool-surface golden snapshot lists insrc_workflow_revise | [[c5]] |
| 6 | **`t6`** Show the withhold reason and approve-with-reason in the VS Code pane | M | — | `t1`, `t2` | unit: docs-review-client: overridable withhold maps to the reason control; non-overridable to the chat hand-off; load failure stays blocked with no reason control; unit: docs-review-client: approve with reason sends overrideReason | [[c8]] [[c6]] |
| 7 | **`t7`** Show the withhold reason in the JetBrains pane | S | — | `t1`, `t2` | unit: jetbrains DaemonGateway maps overridable and blockReason and sends overrideReason | [[c6]] |
| 8 | **`t8`** Live check and release | S | — | `t3`, `t5`, `t6`, `t7` | smoke: smoke: pane shows the withhold reason and approves with a recorded reason; smoke: smoke: insrc_workflow_revise returns an approved throwaway record to draft | [[c9]] [[c10]] |

### 2.1 TASK-e1bfe4a4e63b6e95-s2-t1 — Accept an override reason on the pane's approve decision

workflow.reviewDecision (src/workflow/review-decision.ts) accepts optional overrideReason, refuses it with reject/feedback or when blank, and passes it to approveWorkflowTarget as overrideReview without disturbing s1's defer. A withheld outcome carries overridable, derived from the skip kind approveWorkflowTarget already reports (true for the Epic-impact withhold, false for team, lifecycle-conflict and transition withholds), so the classification has one source.

**Acceptance checks:**
- An approve with overrideReason records approval.override.reason identical to insrc_workflow_approve with overrideReview on the same fixture
- overrideReason with reject or feedback, or blank after trimming, is refused and writes nothing
- A withheld outcome carries overridable true for a later Story BUILD missing Epic impact and false for a non-overridable withhold, taken from approveWorkflowTarget's skip kind
- Without overrideReason the decision behaves exactly as before

### 2.2 TASK-e1bfe4a4e63b6e95-s2-t2 — Report a withheld approval in the content call

readArtifactContent (src/workflow/artifact-content.ts) returns approvable false, a blockReason naming the missing paragraph and overridable true for a pending later-Story BUILD without its 'Epic impact:' paragraph; every other document reads approvable true as today. The check reuses the same predicate the approval gate uses.

**Acceptance checks:**
- A pending later-Story BUILD without Epic impact reads approvable false, overridable true and a blockReason naming the paragraph
- A first-Story BUILD, a BUILD with the paragraph, and non-BUILD documents read approvable true with no blockReason
- The content check and the approval gate use one shared predicate

### 2.3 TASK-e1bfe4a4e63b6e95-s2-t3 — Check in every file an approval touched, for every approval workflow

Export companionsOf from src/workflow/tracker/attach-unit.ts; commitApprovedArtifacts (src/daemon/approve-pipeline.ts) commits the approved json and md, head files, the unit head, the Define json, md and change log where the workflow touches it, and every existing companion. approvePipelineFollowOn adds an artifact-commit entry (no publish, no attach) for define, extend, issue and build approvals. Still gated on a github tracker with commitArtifacts; a failure never fails the approval.

**Acceptance checks:**
- A design.story approval's commit includes the LLD json/md, head files, unit head, Define json/md/log and every existing companion from companionsOf
- define, extend, issue and build approvals produce an artifact-commit entry without publish or attach
- An issue approved with defer gets the artifact-commit entry and its deferral is unchanged
- A companion missing on disk is left out; a commit failure is reported with ok false and the approval stands
- With no github tracker or commitArtifacts off, nothing is committed, as today

### 2.4 TASK-e1bfe4a4e63b6e95-s2-t4 — Add the workflow.revise daemon call

New src/daemon/workflow-revise.ts modelled on workflow-end.ts: resolves the path, binds to expectedHeadHash under the write lock (sc1 shapes), refuses not-revisable kinds and statuses, validates the body against the kind's schema, refuses an integrity mismatch and no-change, writes through LifecycleService.updateContent (draft, new revision, change-log update entry with reason and actor) and re-renders the md. Registered in handler-runtime, repo-call-audit, thread routing and docs/daemon.md. Never approves.

**Acceptance checks:**
- Revising an approved record returns draft with revision+1, a change-log update entry with the reason, a re-rendered page and no approval
- Missing expectedHeadHash is refused confirmation-required; a stale one head-changed with currentHeadHash; nothing written
- BUILD/TESTS/TASKS/STORY/EPIC/CR/AMD kinds and terminal, in-signoff or signed-off records are refused not-revisable
- An invalid body, an integrity mismatch and an unchanged body are refused invalid-body, integrity and no-change; nothing written
- A page re-render failure returns an error naming the page while the head keeps the new draft revision
- workflow.revise is registered in the handler, audit and routing tables and documented

### 2.5 TASK-e1bfe4a4e63b6e95-s2-t5 — Add the insrc_workflow_revise MCP tool

Register insrc_workflow_revise in src/mcp/server.ts and src/mcp/daemon-stream.ts, reusing s1's path handling (bare ids resolved to .insrc/artifacts/<id>.json), requiring expectedHeadHash, body and reason. Description states it needs insrc_present and the user's yes and never approves. Regenerate the tool-surface golden snapshot and the steering catalog.

**Acceptance checks:**
- The tool forwards to workflow.revise with the resolved absolute path and the repo
- A call without expectedHeadHash, body or reason is refused at the tool layer
- The golden tool surface and the steering catalog list insrc_workflow_revise

### 2.6 TASK-e1bfe4a4e63b6e95-s2-t6 — Show the withhold reason and approve-with-reason in the VS Code pane

docs-review-client.ts maps approvable, blockReason and overridable; decide() sends overrideReason. docs-review-panel.ts replaces 'blocked: it cannot be approved' with the reason, shows a reason field and 'Approve with reason' (disabled while blank) when overridable, or 'Ask in chat' when not. A content-load failure stays non-approvable with no reason field. A withheld result from the daemon reopens the reason field.

**Acceptance checks:**
- An overridable withhold shows the reason, a reason field and Approve with reason, disabled while the reason is blank
- A non-overridable withhold shows the reason and Ask in chat, with no reason field
- A content-load failure stays blocked with no reason field
- Approve with reason sends workflow.reviewDecision approve with overrideReason

### 2.7 TASK-e1bfe4a4e63b6e95-s2-t7 — Show the withhold reason in the JetBrains pane

DaemonGateway.kt reads overridable; ArtifactContentPane shows blockReason and offers its existing 'Approve anyway…' only when overridable, sending the reason as overrideReason.

**Acceptance checks:**
- The gateway maps overridable and blockReason from the content call
- Approve anyway is offered only when overridable and sends overrideReason
- The plugin's Gradle tests pass

### 2.8 TASK-e1bfe4a4e63b6e95-s2-t8 — Live check and release

Rebuild and restart the daemon, package and install the VS Code extension, then on a throwaway repo: show a withheld later-Story BUILD in the pane and approve it with a reason; revise an approved throwaway record back to draft with insrc_workflow_revise after insrc_present and the user's yes; confirm an approval's check-in includes the Define log and companions.

**Acceptance checks:**
- The pane shows the withhold reason and approves with a recorded reason
- insrc_workflow_revise returns an approved throwaway record to draft with a new revision
- Evidence is recorded under S002/evidence

## 3. Test-strategy coverage

| LLD strategy item | Covered by |
| :--- | :--- |
| src/workflow/__tests__/review-decision.test.ts | `t1` |
| src/workflow/__tests__/artifact-content.test.ts | `t2` |
| src/daemon/__tests__/approve-pipeline.test.ts | `t3` |
| src/daemon/__tests__/workflow-revise.test.ts | `t4` |
| src/mcp/__tests__/workflow-revise-dispatch.test.ts | `t5` |
| vscode-plugin/src/chat/__tests__/docs-review-client.test.ts | `t6` |
| src/mcp/__tests__/tool-surface.golden.json | `t5` |
| daemon handler registry and audit/routing rows for workflow.revise | `t4` |
| jetbrains-plugin DaemonGateway content and approve mapping | `t7` |
| installed VS Code extension against the running daemon | `t8` |
| insrc_workflow_revise on a throwaway repo | `t8` |

## 4. References

- **[[c1]]** `prior-artifact` `LLD s2 contractDetails.api handleReviewDecision`
- **[[c2]]** `prior-artifact` `LLD s2 contractDetails.api readArtifactContent`
- **[[c3]]** `prior-artifact` `LLD s2 contractDetails.api commitApprovedArtifacts and companionsOf`
- **[[c4]]** `prior-artifact` `LLD s2 contractDetails.api approvePipelineFollowOn`
- **[[c5]]** `prior-artifact` `LLD s2 contractDetails.api workflow.revise`
- **[[c6]]** `prior-artifact` `LLD s2 dataModelChanges (WorkflowReviewDecision params, ArtifactContent)`
- **[[c7]]** `prior-artifact` `LLD s2 errorPaths`
- **[[c8]]** `prior-artifact` `LLD s2 uxDefinition`
- **[[c9]]** `prior-artifact` `LLD s2 testStrategy smoke level`
- **[[c10]]** `prior-artifact` `LLD s2 migration`
