<!-- insrc:artifact TESTS-e1bfe4a4e63b6e95-s1 -->

# Tests: e1bfe4a4e63b6e95 s1

What the build validation gate ran for each Task of this Story, and what each test case did. The gate runs the tests itself; a result here is never a builder's statement unless it says so. `not found` means no test of that title ran in that file.

**Totals:** 21 pass, 0 fail, 0 skipped, 0 not found; 2 reported by the builder and not run by the gate.

## t1

Run at 2026-12-22T18:59:28.347Z on commit `a7b419017`. Tests check: **passed**. 6 pass, 0 fail, 0 skipped, 0 not found; 0 reported by the builder and not run by the gate.

**unit: lifecycle-transition.test.ts: approve with detail.defer sets approval.deferral; resume clears it; resume without a deferral is refused**

| Result | Test | File |
| :--- | :--- | :--- |
| pass | approve with detail.defer sets approval.deferral; resume clears it; resume without a deferral is refused | `src/workflow/artifact-core/__tests__/lifecycle-transition.test.ts` |
| pass | refuses a blank defer reason and a deferral on anything but an ISSUE | `src/workflow/artifact-core/__tests__/lifecycle-transition.test.ts` |

**unit: lifecycle-correct.test.ts: expectedHeadHash forwarded and enforced for withdraw, supersede and resume**

| Result | Test | File |
| :--- | :--- | :--- |
| pass | expectedHeadHash forwarded and enforced for withdraw, supersede and resume | `src/workflow/artifact-core/__tests__/lifecycle-correct.test.ts` |
| pass | resume with a stale hash writes nothing; with the current hash it clears the deferral and logs resumed | `src/workflow/artifact-core/__tests__/lifecycle-correct.test.ts` |
| pass | a second call bound to the head it was shown is refused as head-changed after the record moved on, not as an illegal transition | `src/workflow/artifact-core/__tests__/lifecycle-correct.test.ts` |
| pass | with a crashed earlier write pending, a stale bound call finishes only that recovery and adds no entry or head change of its own | `src/workflow/artifact-core/__tests__/lifecycle-correct.test.ts` |

**Files run**

| File | Exit code | Titles | Time | Note |
| :--- | :--- | :--- | :--- | :--- |
| `src/workflow/artifact-core/__tests__/lifecycle-correct.test.ts` | 0 | 17 | 0.8 s |  |
| `src/workflow/artifact-core/__tests__/lifecycle-transition.test.ts` | 0 | 6 | 0.6 s |  |

## t2

Run at 2026-12-23T04:12:07.889Z on commit `3379aa51a`. Tests check: **passed**. 3 pass, 0 fail, 0 skipped, 0 not found; 0 reported by the builder and not run by the gate.

**unit: pending list: entries carry headHash; deferred approved ISSUE listed with deferred:true; undeferred approved ISSUE absent**

| Result | Test | File |
| :--- | :--- | :--- |
| pass | pending list: entries carry headHash; deferred approved ISSUE listed with deferred:true; undeferred approved ISSUE absent | `src/workflow/__tests__/pending.test.ts` |

**unit: present-dispatch.test.ts: headDigests present for pending and deferred entries, absent when the daemon sends no headHash**

| Result | Test | File |
| :--- | :--- | :--- |
| pass | insrc_present: headDigests present for pending and deferred entries, absent when the daemon sends no headHash | `src/mcp/__tests__/present-dispatch.test.ts` |
| pass | writer-created AMD heads are presented only while their lifecycle is pending | `src/mcp/__tests__/present-dispatch.test.ts` |

**Files run**

| File | Exit code | Titles | Time | Note |
| :--- | :--- | :--- | :--- | :--- |
| `src/mcp/__tests__/present-dispatch.test.ts` | 0 | 11 | 0.8 s |  |
| `src/workflow/__tests__/pending.test.ts` | 0 | 19 | 0.7 s |  |

## t3

Run at 2026-12-23T04:21:38.154Z on commit `3a64b0a6c`. Tests check: **passed**. 4 pass, 0 fail, 0 skipped, 0 not found; 0 reported by the builder and not run by the gate.

**unit: bugfix-mount.test.ts: deferred ISSUE yields one 'bugfix-deferred' outcome and no advance spy call; undeferred ISSUE unchanged**

| Result | Test | File |
| :--- | :--- | :--- |
| pass | deferred ISSUE yields one 'bugfix-deferred' outcome and no advance spy call; undeferred ISSUE unchanged | `src/workflow/bugfix/__tests__/bugfix-mount.test.ts` |
| pass | the deferral is read from the canonical ISSUE head, not from a stale copy the caller named | `src/workflow/bugfix/__tests__/bugfix-mount.test.ts` |
| pass | an approved issue artifact fires advanceBugfixAfterIssue with {repoPath, issueHash, repo} | `src/workflow/bugfix/__tests__/bugfix-mount.test.ts` |

**unit: workflow-approve-pipeline.test.ts: defer rejected with epicHash, on a non-ISSUE and when blank; accepted defer records outcome { result: 'deferred' }**

| Result | Test | File |
| :--- | :--- | :--- |
| pass | defer rejected with epicHash, on a non-ISSUE and when blank; accepted defer records outcome { result: 'deferred' } | `src/daemon/__tests__/workflow-approve-pipeline.test.ts` |

**Files run**

| File | Exit code | Titles | Time | Note |
| :--- | :--- | :--- | :--- | :--- |
| `src/daemon/__tests__/workflow-approve-pipeline.test.ts` | 0 | 6 | 1 s |  |
| `src/workflow/bugfix/__tests__/bugfix-mount.test.ts` | 0 | 12 | 0.7 s |  |

## t4

Run at 2026-12-23T04:32:55.804Z on commit `14328d3ee`. Tests check: **passed**. 2 pass, 0 fail, 0 skipped, 0 not found; 0 reported by the builder and not run by the gate.

**unit: workflow-end.test.ts: handleWorkflowEnd withdraw/supersede success and every refusal, head and log byte-identical on refusal**

| Result | Test | File |
| :--- | :--- | :--- |
| pass | handleWorkflowEnd withdraw/supersede success and every refusal, head and log byte-identical on refusal | `src/daemon/__tests__/workflow-end.test.ts` |

**integration: workflow.end registered, audited as modifying with pathParams artifactPath and routed as a session method**

| Result | Test | File |
| :--- | :--- | :--- |
| pass | workflow.end registered, audited as modifying with pathParams artifactPath and routed as a session method | `src/daemon/__tests__/repo-gate-dispatch.test.ts` |

**Files run**

| File | Exit code | Titles | Time | Note |
| :--- | :--- | :--- | :--- | :--- |
| `src/daemon/__tests__/repo-gate-dispatch.test.ts` | 0 | 3 | 1.1 s |  |
| `src/daemon/__tests__/workflow-end.test.ts` | 0 | 1 | 0.9 s |  |

## t5

Run at 2026-12-23T04:38:29.259Z on commit `5a4a1b6b7`. Tests check: **passed**. 3 pass, 0 fail, 0 skipped, 0 not found; 0 reported by the builder and not run by the gate.

**unit: workflow-end.test.ts: handleWorkflowResumeDeferred resume success with nextCall, not-deferred, confirmation-required, head-changed and advance-failure paths**

| Result | Test | File |
| :--- | :--- | :--- |
| pass | handleWorkflowResumeDeferred resume success with nextCall, not-deferred, confirmation-required, head-changed and advance-failure paths | `src/daemon/__tests__/workflow-end.test.ts` |
| pass | advanceResumedIssue reports an advance that stops short as a failure with its reason, and returns the nextCall when admitted | `src/workflow/bugfix/__tests__/bugfix-mount.test.ts` |

**integration: workflow.resumeDeferred registered, audited as modifying with pathParams artifactPath and routed as a session method**

| Result | Test | File |
| :--- | :--- | :--- |
| pass | workflow.resumeDeferred registered, audited as modifying with pathParams artifactPath and routed as a session method | `src/daemon/__tests__/repo-gate-dispatch.test.ts` |

**Files run**

| File | Exit code | Titles | Time | Note |
| :--- | :--- | :--- | :--- | :--- |
| `src/daemon/__tests__/repo-gate-dispatch.test.ts` | 0 | 4 | 1.1 s |  |
| `src/daemon/__tests__/workflow-end.test.ts` | 0 | 2 | 0.8 s |  |
| `src/workflow/bugfix/__tests__/bugfix-mount.test.ts` | 0 | 13 | 0.8 s |  |

## t6

Run at 2026-12-23T04:43:51.457Z on commit `a37b0677a`. Tests check: **passed**. 3 pass, 0 fail, 0 skipped, 0 not found; 0 reported by the builder and not run by the gate.

**unit: workflow-end-dispatch.test.ts: argument validation, repo fallback, forwarding and error text for insrc_workflow_end, insrc_workflow_resume and approve's defer**

| Result | Test | File |
| :--- | :--- | :--- |
| pass | argument validation, repo fallback, forwarding and error text for insrc_workflow_end, insrc_workflow_resume and approve's defer | `src/mcp/__tests__/workflow-end-dispatch.test.ts` |

**integration: tool-surface golden / present-steering.test.ts: new tools and defer present; no description names `insrc workflow approve`, `amend` or `chain`**

| Result | Test | File |
| :--- | :--- | :--- |
| pass | tool-surface golden: insrc_workflow_end, insrc_workflow_resume and approve's defer are present, and no tool description names `insrc workflow approve`, `amend` or `chain` | `src/mcp/__tests__/present-steering.test.ts` |
| pass | MCP tool surface matches the recorded names, descriptions and input schemas | `src/mcp/__tests__/forward-step.test.ts` |

**Files run**

| File | Exit code | Titles | Time | Note |
| :--- | :--- | :--- | :--- | :--- |
| `src/mcp/__tests__/forward-step.test.ts` | 0 | 6 | 3.8 s |  |
| `src/mcp/__tests__/present-steering.test.ts` | 0 | 2 | 0.7 s |  |
| `src/mcp/__tests__/workflow-end-dispatch.test.ts` | 0 | 1 | 0.8 s |  |

## t7

Run at 2026-12-23T05:45:53.311Z on commit `36842f614`. Tests check: **passed**. 0 pass, 0 fail, 0 skipped, 0 not found; 2 reported by the builder and not run by the gate.

the gate ran no test: every named test of this Task was reported by the builder

**smoke: Temp-repo ISSUE approved with defer then resumed through the live MCP tools**

Reported by the builder, not run by the gate: **pass**. Evidence: docs/epics/close-workflow-lifecycle-approval-gaps-E20261222e1bfe4a4/S001/evidence/t7-smoke.md (commit 36842f614): ISSUE-c892d05112f419bc on /tmp/insrc-t7-smoke-EBKKlY approved with defer -> followOn bugfix-deferred, no nextCall; workflow.pending lists it deferred:true; insrc_workflow_resume returned nextCall insrc_build_step implement; a second resume refused not-deferred.

**smoke: Four ISSUE records ended after the user's confirmations and read back**

Reported by the builder, not run by the gate: **pass**. Evidence: docs/epics/close-workflow-lifecycle-approval-gaps-E20261222e1bfe4a4/S001/evidence/t7-smoke.md (commit 36842f614): after insrc_present reported all four presented, the user said in chat 'yes, approve the throwaway with defer, end B, C, D'; ISSUE-eec7696bfe221265 reads back superseded with a supersedes reference to ISSUE-516707441b5dc636, ISSUE-9bf89afcc1bf58b1 and ISSUE-7fa297efd4bd1c59 read back withdrawn with their fix named in the change log. ISSUE-467db7a3ef5e87a1 was deliberately left open by the user's decision (another session's records still treat it as a live defect), so three of the four were ended.
