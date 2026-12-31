<!-- insrc:artifact PLAN-e1bfe4a4e63b6e95-s1 -->

# Plan: STORY-e1bfe4a4e63b6e95-s1

## Summary

**Epic:** `close-workflow-lifecycle-approval-gaps`
**LLD run:** `wf-1797961325281-fvohin`
**LLD effective hash:** `e4f124c0afa0...`

Building s1 starts in the lifecycle core (a deferral on ISSUE approvals, a 'resume' operation, and head-bound end and resume writes), then exposes those through the daemon: digests and deferred entries on the pending list, defer on approval, and two new daemon calls modelled on workflow.correct. The MCP layer then gains insrc_workflow_end and insrc_workflow_resume, a defer option on approval and a corrected insrc_workflow_step description. The story ends with a live smoke run that defers and resumes a throwaway ISSUE and closes the four stale ISSUE records, each only on the user's in-chat yes.

## Contents

1. [Tasks](#1-tasks)
2. [Test-strategy coverage](#2-test-strategy-coverage)
3. [References](#3-references)

## 1. Tasks

| # | Task | Size | Status | Depends on | Tests | Derived from |
| :--- | :--- | :--- | :--- | :--- | :--- | :--- |
| 1 | **`t1`** Lifecycle core: deferral on approval, 'resume' operation, bound end/resume writes | M | — | — | unit: lifecycle-transition.test.ts: approve with detail.defer sets approval.deferral; resume clears it; resume without a deferral is refused; unit: lifecycle-correct.test.ts: expectedHeadHash forwarded and enforced for withdraw, supersede and resume | [[c1]] [[c2]] |
| 2 | **`t2`** Pending list digests and deferred entries; insrc_present headDigests | M | — | `t1` | unit: pending list: entries carry headHash; deferred approved ISSUE listed with deferred:true; undeferred approved ISSUE absent; unit: present-dispatch.test.ts: headDigests present for pending and deferred entries, absent when the daemon sends no headHash | [[c1]] [[c2]] |
| 3 | **`t3`** Approve with defer and the bugfix-deferred follow-on | M | — | `t1` | unit: bugfix-mount.test.ts: deferred ISSUE yields one 'bugfix-deferred' outcome and no advance spy call; undeferred ISSUE unchanged; unit: workflow-approve-pipeline.test.ts: defer rejected with epicHash, on a non-ISSUE and when blank; accepted defer records outcome { result: 'deferred' } | [[c1]] [[c3]] |
| 4 | **`t4`** workflow.end daemon handler and wiring | M | — | `t1` | unit: workflow-end.test.ts: handleWorkflowEnd withdraw/supersede success and every refusal, head and log byte-identical on refusal; integration: workflow.end registered, audited as modifying with pathParams artifactPath and routed as a session method | [[c1]] [[c3]] [[c5]] |
| 5 | **`t5`** workflow.resumeDeferred daemon handler and wiring | M | — | `t1`, `t3`, `t4` | unit: workflow-end.test.ts: handleWorkflowResumeDeferred resume success with nextCall, not-deferred, confirmation-required, head-changed and advance-failure paths; integration: workflow.resumeDeferred registered, audited as modifying with pathParams artifactPath and routed as a session method | [[c1]] [[c3]] [[c5]] |
| 6 | **`t6`** MCP tools insrc_workflow_end and insrc_workflow_resume; defer on approve; description rewrite | M | — | `t2`, `t3`, `t4`, `t5` | unit: workflow-end-dispatch.test.ts: argument validation, repo fallback, forwarding and error text for insrc_workflow_end, insrc_workflow_resume and approve's defer; integration: tool-surface golden / present-steering.test.ts: new tools and defer present; no description names `insrc workflow approve`, `amend` or `chain` | [[c1]] [[c4]] |
| 7 | **`t7`** Smoke: defer and resume on a temp repo; close the four records | S | — | `t6` | smoke: Temp-repo ISSUE approved with defer then resumed through the live MCP tools; smoke: Four ISSUE records ended after the user's confirmations and read back | [[c4]] [[c5]] |

### 1.1 TASK-e1bfe4a4e63b6e95-s1-t1 — Lifecycle core: deferral on approval, 'resume' operation, bound end/resume writes

In src/workflow/artifact-core/lifecycle.ts add the optional Approval.deferral { reason }, accept TransitionDetail.defer on 'approve' (recorded as outcome { result: 'deferred', summary }), and add the 'resume' operation (approved -> same, refused without a deferral, clears it, outcome { result: 'resumed' }). In lifecycle-service.ts forward expectedHeadHash to the store for 'withdraw', 'supersede' and 'resume' as it already does for 'correct'.

**Acceptance checks:**
- 'approve' with detail.defer on an ISSUE stores approval.deferral and logs outcome 'deferred'; 'approve' without it is byte-for-byte unchanged
- 'resume' clears the deferral on a deferred approved head and is refused (IllegalTransitionError) without one
- withdraw/supersede/resume with a stale expectedHeadHash throw LifecycleConflictError('head-changed-after-stage') and write nothing
- Readers of approval.override see unchanged values

### 1.2 TASK-e1bfe4a4e63b6e95-s1-t2 — Pending list digests and deferred entries; insrc_present headDigests

workflow.pending entries gain optional headHash (journal headHashOf of the head JSON read) and list approved ISSUEs whose approval carries a deferral with deferred: true. handleInsrcPresent returns a headDigests map for names presented through the pending list, alongside the existing correctionDigests.

**Acceptance checks:**
- Each pending entry carries the headHash of its head file
- A deferred approved ISSUE appears with deferred: true; an approved ISSUE without deferral does not
- insrc_present returns headDigests for pending and deferred names and omits the map when no entry carries a digest; presented/notPending/correctionDigests unchanged

### 1.3 TASK-e1bfe4a4e63b6e95-s1-t3 — Approve with defer and the bugfix-deferred follow-on

insrc_workflow_approve's daemon handler accepts an optional defer reason for a single ISSUE artifactPath and passes it through approveWorkflowTarget to the 'approve' operation; it refuses defer with epicHash, on a non-ISSUE, or when blank. advanceApprovedBugfixes returns { kind: 'bugfix-deferred', ok: true, note } for a deferred ISSUE and does not locate, stamp or advance it; the approve pipeline still runs.

**Acceptance checks:**
- Approving an ISSUE with defer approves it, records the deferral and returns one 'bugfix-deferred' follow-on with no nextCall
- defer with epicHash, on a non-ISSUE, or blank returns the named error and approves nothing
- Approval without defer runs the same follow-on as before

### 1.4 TASK-e1bfe4a4e63b6e95-s1-t4 — workflow.end daemon handler and wiring

New src/daemon/workflow-end.ts with handleWorkflowEnd: validation (invalid-request), confirmation-required, endable-status check (draft, pending-review, rejected), replacement check, withdraw/supersede apply with expectedHeadHash, and head-changed mapping with currentHeadHash; ArtifactNotFoundError and integrity conflicts folded into error strings as workflow.correct does. Register workflow.end in handler-runtime.ts, add a modifying audit row (repoParam repo, pathParams artifactPath) in repo-call-audit.ts and a session routing row in threads/method-class.ts.

**Acceptance checks:**
- invalid-request, confirmation-required, not-endable, replacement-not-found, head-changed, ArtifactNotFoundError and integrity refusals each return their structured error and leave head and log unchanged
- Withdraw sets status withdrawn with the reason in the change log; supersede adds the supersedes reference; neither runs any approve follow-on
- A retry after a successful end is refused not-endable without a second log entry
- workflow.end is registered, audited as modifying and routed as a session method

### 1.5 TASK-e1bfe4a4e63b6e95-s1-t5 — workflow.resumeDeferred daemon handler and wiring

In src/daemon/workflow-end.ts add handleWorkflowResumeDeferred: not-deferred check (kind ISSUE, status approved, deferral present), the 'resume' apply bound to expectedHeadHash, then advanceBugfixAfterIssue with its outcome and nextCall returned and failures reported in followOn without restoring the deferral. Register workflow.resumeDeferred with its audit and routing rows.

**Acceptance checks:**
- Resume clears the deferral once and returns the nextCall approval would have produced
- A second resume, or a resume of a non-deferred record, is refused not-deferred with no write
- confirmation-required and head-changed refusals behave as for workflow.end
- An advance failure after the deferral is cleared is reported in followOn and the deferral stays cleared
- workflow.resumeDeferred is registered, audited as modifying and routed as a session method

### 1.6 TASK-e1bfe4a4e63b6e95-s1-t6 — MCP tools insrc_workflow_end and insrc_workflow_resume; defer on approve; description rewrite

Register insrc_workflow_end and insrc_workflow_resume in src/mcp/server.ts with daemon-stream forwarders (unaryRpc 'workflow.end' / 'workflow.resumeDeferred'), repo fallback and refusal before any daemon call when expectedHeadHash is missing. Add the optional defer argument to insrc_workflow_approve. Rewrite the insrc_workflow_step description so it names only insrc_present, insrc_workflow_approve, insrc_workflow_end, insrc_workflow_resume and insrc_guide. Regenerate tool-surface.golden.json.

**Acceptance checks:**
- Both tools forward to the daemon and relay results and refusals unchanged
- Calls without expectedHeadHash are refused before any daemon call
- insrc_workflow_approve forwards defer; defer with epicHash is refused in dispatch
- No registered tool description contains `insrc workflow approve`, `insrc workflow amend` or `insrc workflow chain`; the golden surface matches

### 1.7 TASK-e1bfe4a4e63b6e95-s1-t7 — Smoke: defer and resume on a temp repo; close the four records

Rebuild and restart the daemon and MCP server. On a temporary registered repo, approve a throwaway ISSUE with defer (no nextCall, listed as deferred) and resume it (nextCall returned). Then, one at a time and each after insrc_present and the user's explicit in-chat yes, supersede ISSUE-eec7696bfe221265 by ISSUE-516707441b5dc636 and withdraw ISSUE-9bf89afcc1bf58b1, ISSUE-7fa297efd4bd1c59 and ISSUE-467db7a3ef5e87a1 naming the fix that resolved each. Record the read-back as reported evidence, not an automated test.

**Acceptance checks:**
- The temp-repo ISSUE is listed as deferred after approval and returns a nextCall on resume
- Each of the four records reads back withdrawn or superseded with the expected reason or reference
- Each record was ended only after insrc_present reported it presented and the user gave an explicit in-chat yes naming it

## 2. Test-strategy coverage

| LLD strategy item | Covered by |
| :--- | :--- |
| src/daemon/__tests__/workflow-end.test.ts (new): handleWorkflowEnd, handleWorkflowResumeDeferred | `t4`, `t5` |
| src/workflow/artifact-core/__tests__/lifecycle-correct.test.ts: expectedHeadHash forwarded for withdraw, supersede and resume | `t1` |
| src/workflow/artifact-core/__tests__/lifecycle-transition.test.ts: 'approve' with detail.defer sets approval.deferral; 'resume' clears it and is refused without one | `t1` |
| src/workflow/bugfix/__tests__/bugfix-mount.test.ts: deferred ISSUE yields one 'bugfix-deferred' outcome and no advance spy call; undeferred ISSUE unchanged | `t3` |
| src/daemon/__tests__/workflow-approve-pipeline.test.ts: defer rejected with epicHash, on a non-ISSUE and when blank; accepted defer records outcome { result: 'deferred' } | `t3` |
| src/mcp/__tests__/workflow-end-dispatch.test.ts (new) | `t6` |
| src/mcp/__tests__/present-dispatch.test.ts: headDigests present for pending and deferred entries, absent when the daemon sends no headHash | `t2` |
| workflow.end and workflow.resumeDeferred registered, audited as modifying with pathParams artifactPath, routed as session methods (workflow-rpc-correction.test.ts pattern) | `t4`, `t5` |
| tool-surface.golden.json regenerated: insrc_workflow_end and insrc_workflow_resume added, insrc_workflow_approve gains defer, insrc_workflow_step description free of `insrc workflow` commands | `t6` |
| ISSUE-eec7696bfe221265 superseded by ISSUE-516707441b5dc636 | `t7` |
| ISSUE-9bf89afcc1bf58b1, ISSUE-7fa297efd4bd1c59, ISSUE-467db7a3ef5e87a1 withdrawn with their fixes named | `t7` |
| Temp-repo ISSUE approved with defer (no nextCall, listed as deferred), then resumed (nextCall returned) | `t7` |

## 3. References

- **[[c1]]** `prior-artifact` `LLD s1 contractDetails`
- **[[c2]]** `prior-artifact` `LLD s1 dataModelChanges`
- **[[c3]]** `prior-artifact` `LLD s1 errorPaths`
- **[[c4]]** `prior-artifact` `LLD s1 testStrategy`
- **[[c5]]** `prior-artifact` `LLD s1 migration`
