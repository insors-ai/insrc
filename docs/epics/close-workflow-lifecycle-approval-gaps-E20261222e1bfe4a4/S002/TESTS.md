<!-- insrc:artifact TESTS-e1bfe4a4e63b6e95-s2 -->

# Tests: e1bfe4a4e63b6e95 s2

What the build validation gate ran for each Task of this Story, and what each test case did. The gate runs the tests itself; a result here is never a builder's statement unless it says so. `not found` means no test of that title ran in that file.

**Totals:** 22 pass, 0 fail, 0 skipped, 0 not found; 2 reported by the builder and not run by the gate.

## t1

Run at 2026-12-23T08:31:02.749Z on commit `620f9a74a`. Tests check: **passed**. 3 pass, 0 fail, 0 skipped, 0 not found; 0 reported by the builder and not run by the gate.

**unit: review-decision: approve with overrideReason records approval.override.reason equal to insrc_workflow_approve with overrideReview**

| Result | Test | File |
| :--- | :--- | :--- |
| pass | review-decision: approve with overrideReason records approval.override.reason equal to insrc_workflow_approve with overrideReview | `src/workflow/__tests__/review-decision.test.ts` |

**unit: review-decision: overrideReason with reject/feedback or blank is refused and writes nothing**

| Result | Test | File |
| :--- | :--- | :--- |
| pass | review-decision: overrideReason with reject/feedback or blank is refused and writes nothing | `src/workflow/__tests__/review-decision.test.ts` |

**unit: review-decision: withheld outcome carries overridable**

| Result | Test | File |
| :--- | :--- | :--- |
| pass | review-decision: withheld outcome carries overridable | `src/workflow/__tests__/review-decision.test.ts` |

**Files run**

| File | Exit code | Titles | Time | Note |
| :--- | :--- | :--- | :--- | :--- |
| `src/workflow/__tests__/review-decision.test.ts` | 0 | 14 | 2.5 s |  |

## t2

Run at 2026-12-23T08:34:11.660Z on commit `84c4ecbca`. Tests check: **passed**. 2 pass, 0 fail, 0 skipped, 0 not found; 0 reported by the builder and not run by the gate.

**unit: artifact-content: a pending later-Story BUILD without Epic impact reads approvable false, overridable true, blockReason set**

| Result | Test | File |
| :--- | :--- | :--- |
| pass | artifact-content: a pending later-Story BUILD without Epic impact reads approvable false, overridable true, blockReason set | `src/workflow/__tests__/artifact-content.test.ts` |

**unit: artifact-content: first-Story BUILD, BUILD with Epic impact and non-BUILD documents read approvable true**

| Result | Test | File |
| :--- | :--- | :--- |
| pass | artifact-content: first-Story BUILD, BUILD with Epic impact and non-BUILD documents read approvable true | `src/workflow/__tests__/artifact-content.test.ts` |

**Files run**

| File | Exit code | Titles | Time | Note |
| :--- | :--- | :--- | :--- | :--- |
| `src/workflow/__tests__/artifact-content.test.ts` | 0 | 27 | 0.8 s |  |

## t3

Run at 2026-12-23T08:55:33.912Z on commit `1db0616ca`. Tests check: **passed**. 5 pass, 0 fail, 0 skipped, 0 not found; 0 reported by the builder and not run by the gate.

**unit: approve-pipeline: design.story approval commits LLD json/md, head files, unit head, Define json/md/log and every existing companion**

| Result | Test | File |
| :--- | :--- | :--- |
| pass | approve-pipeline: design.story approval commits LLD json/md, head files, unit head, Define json/md/log and every existing companion | `src/daemon/__tests__/approve-pipeline.test.ts` |

**unit: approve-pipeline: define, extend, issue and build approvals produce an artifact-commit entry without publish or attach**

| Result | Test | File |
| :--- | :--- | :--- |
| pass | approve-pipeline: define, extend, issue and build approvals produce an artifact-commit entry without publish or attach | `src/daemon/__tests__/approve-pipeline.test.ts` |
| pass | approve-pipeline: a stored ISSUE (issueHash, no epicHash) is checked in, a BUILD approval checks in the Epic head, and a thrown check-in error on a design approval is an ok-false entry | `src/daemon/__tests__/approve-pipeline.test.ts` |

**unit: approve-pipeline: a missing companion is left out; a commit failure leaves the approval standing**

| Result | Test | File |
| :--- | :--- | :--- |
| pass | approve-pipeline: a missing companion is left out; a commit failure leaves the approval standing | `src/daemon/__tests__/approve-pipeline.test.ts` |
| pass | approve-pipeline: a stored ISSUE (issueHash, no epicHash) is checked in, a BUILD approval checks in the Epic head, and a thrown check-in error on a design approval is an ok-false entry | `src/daemon/__tests__/approve-pipeline.test.ts` |

**Files run**

| File | Exit code | Titles | Time | Note |
| :--- | :--- | :--- | :--- | :--- |
| `src/daemon/__tests__/approve-pipeline.test.ts` | 0 | 4 | 1.7 s |  |

## t4

Run at 2026-12-23T09:11:47.798Z on commit `b037502bc`. Tests check: **passed**. 4 pass, 0 fail, 0 skipped, 0 not found; 0 reported by the builder and not run by the gate.

**unit: workflow-revise: approved record revised returns draft with revision+1, change log update entry with reason, page re-rendered, no approval recorded**

| Result | Test | File |
| :--- | :--- | :--- |
| pass | workflow-revise: approved record revised returns draft with revision+1, change log update entry with reason, page re-rendered, no approval recorded | `src/daemon/__tests__/workflow-revise.test.ts` |
| pass | workflow-revise: a page re-render failure returns an error naming the page while the head keeps the new draft revision | `src/daemon/__tests__/workflow-revise.test.ts` |

**unit: workflow-revise: missing/stale expectedHeadHash, not-revisable kinds and statuses, invalid body, integrity mismatch and no-change are refused and write nothing**

| Result | Test | File |
| :--- | :--- | :--- |
| pass | workflow-revise: missing/stale expectedHeadHash, not-revisable kinds and statuses, invalid body, integrity mismatch and no-change are refused and write nothing | `src/daemon/__tests__/workflow-revise.test.ts` |

**unit: workflow-revise: handler, audit and routing rows registered for workflow.revise**

| Result | Test | File |
| :--- | :--- | :--- |
| pass | workflow-revise: handler, audit and routing rows registered for workflow.revise | `src/daemon/__tests__/repo-gate-dispatch.test.ts` |

**Files run**

| File | Exit code | Titles | Time | Note |
| :--- | :--- | :--- | :--- | :--- |
| `src/daemon/__tests__/repo-gate-dispatch.test.ts` | 0 | 5 | 1 s |  |
| `src/daemon/__tests__/workflow-revise.test.ts` | 0 | 3 | 0.7 s |  |

## t5

Run at 2026-12-23T09:15:22.149Z on commit `d089ed83d`. Tests check: **passed**. 3 pass, 0 fail, 0 skipped, 0 not found; 0 reported by the builder and not run by the gate.

**unit: workflow-revise-dispatch: MCP tool forwards with resolved path and requires expectedHeadHash**

| Result | Test | File |
| :--- | :--- | :--- |
| pass | workflow-revise-dispatch: MCP tool forwards with resolved path and requires expectedHeadHash | `src/mcp/__tests__/workflow-end-dispatch.test.ts` |

**unit: tool-surface golden snapshot lists insrc_workflow_revise**

| Result | Test | File |
| :--- | :--- | :--- |
| pass | tool-surface golden snapshot lists insrc_workflow_revise | `src/mcp/__tests__/present-steering.test.ts` |
| pass | MCP tool surface matches the recorded names, descriptions and input schemas | `src/mcp/__tests__/forward-step.test.ts` |

**Files run**

| File | Exit code | Titles | Time | Note |
| :--- | :--- | :--- | :--- | :--- |
| `src/mcp/__tests__/forward-step.test.ts` | 0 | 6 | 3.3 s |  |
| `src/mcp/__tests__/present-steering.test.ts` | 0 | 3 | 0.6 s |  |
| `src/mcp/__tests__/workflow-end-dispatch.test.ts` | 0 | 2 | 0.7 s |  |

## t6

Run at 2026-12-23T09:24:07.547Z on commit `076218a08`. Tests check: **failed**. 4 pass, 0 fail, 0 skipped, 0 not found; 0 reported by the builder and not run by the gate.

**unit: docs-review-client: overridable withhold maps to the reason control; non-overridable to the chat hand-off; load failure stays blocked with no reason control**

| Result | Test | File |
| :--- | :--- | :--- |
| pass | docs-review-client: overridable withhold maps to the reason control; non-overridable to the chat hand-off; load failure stays blocked with no reason control | `vscode-plugin/src/chat/__tests__/docs-review-client.test.ts` |
| pass | docs review shell (Story e1bfe4a4 s2): an overridable withhold shows the reason field and Approve with reason; a non-overridable answer, a re-read and a failed re-read each show the right control | `vscode-plugin/src/chat/__tests__/docs-review-panel.test.ts` |

**unit: docs-review-client: approve with reason sends overrideReason**

| Result | Test | File |
| :--- | :--- | :--- |
| pass | docs-review-client: approve with reason sends overrideReason | `vscode-plugin/src/chat/__tests__/docs-review-client.test.ts` |
| pass | docs review host: Approve with reason sends the reason to decide, the content posts the withhold reason, and Ask in chat hands the chat the document and its reason | `vscode-plugin/src/chat/__tests__/docs-review-decision.test.ts` |

**Files run**

| File | Exit code | Titles | Time | Note |
| :--- | :--- | :--- | :--- | :--- |
| `vscode-plugin/src/chat/__tests__/docs-review-client.test.ts` | 0 | 24 | 0.4 s |  |
| `vscode-plugin/src/chat/__tests__/docs-review-decision.test.ts` | 0 | 15 | 1.2 s |  |
| `vscode-plugin/src/chat/__tests__/docs-review-panel.test.ts` | 1 | 239 | 1.6 s |  |

**Failures outside the named cases**

- `vscode-plugin/src/chat/__tests__/docs-review-panel.test.ts`: t3: the 'absent' state carries NO member other than state — enforced by the TYPE, not just at runtime
- `vscode-plugin/src/chat/__tests__/docs-review-panel.test.ts`: t3: an unhandled companion kind is a COMPILE error, not an unlabelled slot

## t7

Run at 2026-12-23T10:59:49.977Z on commit `2c357d4d9`. Tests check: **passed**. 1 pass, 0 fail, 0 skipped, 0 not found; 0 reported by the builder and not run by the gate.

**unit: jetbrains DaemonGateway maps overridable and blockReason and sends overrideReason**

| Result | Test | File |
| :--- | :--- | :--- |
| pass | JetBrains pane offers Approve anyway only for an overridable withhold (Gradle ApproveTest) | `jetbrains-plugin/__tests__/approve-override-gradle.test.ts` |

**Files run**

| File | Exit code | Titles | Time | Note |
| :--- | :--- | :--- | :--- | :--- |
| `jetbrains-plugin/__tests__/approve-override-gradle.test.ts` | 0 | 1 | 4.2 s |  |

## t8

Run at 2026-12-28T05:05:57.615Z on commit `ae7dd9f05`. Tests check: **passed**. 0 pass, 0 fail, 0 skipped, 0 not found; 2 reported by the builder and not run by the gate.

the gate ran no test: every named test of this Task was reported by the builder

**smoke: smoke: pane shows the withhold reason and approves with a recorded reason**

Reported by the builder, not run by the gate: **pass**. Evidence: docs/epics/close-workflow-lifecycle-approval-gaps-E20261222e1bfe4a4/S002/evidence/t8-smoke.md (commit 88f094b0a), section 'smoke: pane shows the withhold reason and approves with a recorded reason'; user observation in chat 2026-12-28

**smoke: smoke: insrc_workflow_revise returns an approved throwaway record to draft**

Reported by the builder, not run by the gate: **pass**. Evidence: docs/epics/close-workflow-lifecycle-approval-gaps-E20261222e1bfe4a4/S002/evidence/t8-smoke.md (commit 88f094b0a), section 'smoke: insrc_workflow_revise returns an approved throwaway record to draft'
