<!-- insrc:artifact TESTS-9c95950064e4b916-s1 -->

# Tests: 9c95950064e4b916 s1

What the build validation gate ran for each Task of this Story, and what each test case did. The gate runs the tests itself; a result here is never a builder's statement unless it says so. `not found` means no test of that title ran in that file.

**Totals:** 10 pass, 0 fail, 0 skipped, 0 not found; 1 reported by the builder and not run by the gate.

## t1

Run at 2026-11-27T16:22:06.601Z on commit `41dcb7ff5`. Tests check: **failed**. 5 pass, 0 fail, 0 skipped, 0 not found; 0 reported by the builder and not run by the gate.

**unit: noteKnownPath seeds noDocIds for an empty mdPath, so content(id) takes the evidence-read branch without a prior pending() call**

| Result | Test | File |
| :--- | :--- | :--- |
| pass | noteKnownPath('', ...) seeds noDocIds for an empty mdPath, so content(id) takes the evidence-read branch without a prior pending() call | `vscode-plugin/src/chat/__tests__/docs-review-client.test.ts` |

**unit: noteKnownPath seeds mdPathById for a real mdPath, so content(id) takes the markdown-read branch with that exact path without a prior pending() call**

| Result | Test | File |
| :--- | :--- | :--- |
| pass | noteKnownPath seeds mdPathById for a real mdPath, so content(id) takes the markdown-read branch with that exact path without a prior pending() call | `vscode-plugin/src/chat/__tests__/docs-review-client.test.ts` |

**integration: openArtifactFrom's 'not found in pending()' branch calls noteKnownPath then opens with no path option, and the resulting pane body loads for a document-less target (reproducing the reviewer's CR-less-BUILD-with-no-BUILD.md and approved-AMD cases)**

| Result | Test | File |
| :--- | :--- | :--- |
| pass | ISSUE-9c95950064e4b916: openArtifactFrom opens a document-less, not-pending target by calling noteKnownPath(id, '') then opening by id with no path option, for both an approved AMD and a CR-less BUILD with no BUILD.md | `vscode-plugin/src/chat/__tests__/docs-review-panel.test.ts` |

**integration: openArtifactFrom's 'not found in pending()' branch opens correctly for a document-backed, not-pending target (reproducing the reviewer's CR-less-BUILD-with-valid-BUILD.md case)**

| Result | Test | File |
| :--- | :--- | :--- |
| pass | ISSUE-9c95950064e4b916: openArtifactFrom opens a document-backed, not-pending target (e.g. a CR-less tracked BUILD with a real BUILD.md) by calling noteKnownPath(id, realPath) then opening by id, resolving to the same real path | `vscode-plugin/src/chat/__tests__/docs-review-panel.test.ts` |

**integration: openArtifactFrom's 'found in pending()' branch is unchanged: it still opens via { kind: summary.kind, reveal: true } with no call to noteKnownPath (reproducing the reviewer's pending-AMD control case)**

| Result | Test | File |
| :--- | :--- | :--- |
| pass | ISSUE-9c95950064e4b916: openArtifactFrom's found-in-pending() branch is unchanged -- it opens via the summary kind and never calls noteKnownPath | `vscode-plugin/src/chat/__tests__/docs-review-panel.test.ts` |

**Files run**

| File | Exit code | Titles | Time | Note |
| :--- | :--- | :--- | :--- | :--- |
| `vscode-plugin/src/chat/__tests__/docs-review-client.test.ts` | 0 | 21 | 0.5 s |  |
| `vscode-plugin/src/chat/__tests__/docs-review-panel.test.ts` | 1 | 240 | 2.2 s |  |

**Failures outside the named cases**

- `vscode-plugin/src/chat/__tests__/docs-review-panel.test.ts`: t3: the 'absent' state carries NO member other than state — enforced by the TYPE, not just at runtime
- `vscode-plugin/src/chat/__tests__/docs-review-panel.test.ts`: t3: an unhandled companion kind is a COMPILE error, not an unlabelled slot

## t2

Run at 2026-11-27T15:25:45.360Z on commit `2cfda587e`. Tests check: **passed**. 3 pass, 0 fail, 0 skipped, 0 not found; 0 reported by the builder and not run by the gate.

**unit: DocsReviewClient.openableDocuments calls the daemon's 'workflow.openable' method, not 'workflow.pending'**

| Result | Test | File |
| :--- | :--- | :--- |
| pass | openableDocuments() calls the daemon's 'workflow.openable' method, not 'workflow.pending', and returns an approved/rejected/CR-less record pendingDocuments() would have excluded | `vscode-plugin/src/chat/__tests__/docs-review-client.test.ts` |

**unit: review-presenter declared() opens a document that is approved/rejected/has no CR sibling when its source list is openable-shaped, where the old pending-only fixture would have refused it**

| Result | Test | File |
| :--- | :--- | :--- |
| pass | a declared document that is approved, rejected or a tracked-epic BUILD with no CR sibling still opens -- these never appear in a workflow.pending-shaped list | `vscode-plugin/src/chat/__tests__/review-presenter.test.ts` |

**unit: docs-review-client.test.ts source-scan completeness test passes with 'workflow.openable' added to its expected method list**

| Result | Test | File |
| :--- | :--- | :--- |
| pass | t2: source-scan — docs-review-client calls exactly its five daemon methods | `vscode-plugin/src/chat/__tests__/docs-review-client.test.ts` |

**Files run**

| File | Exit code | Titles | Time | Note |
| :--- | :--- | :--- | :--- | :--- |
| `vscode-plugin/src/chat/__tests__/docs-review-client.test.ts` | 0 | 19 | 0.4 s |  |
| `vscode-plugin/src/chat/__tests__/review-presenter.test.ts` | 0 | 11 | 0.7 s |  |

## t3

Run at 2026-11-27T15:28:14.211Z on commit `4a11f2a43`. Tests check: **passed**. 1 pass, 0 fail, 0 skipped, 0 not found; 0 reported by the builder and not run by the gate.

**integration: the registered insrc_present description no longer contains the phrase 'pending approval and openable' or lists an approved artifact under notPending's examples, and instead states presentation is independent of lifecycle status**

| Result | Test | File |
| :--- | :--- | :--- |
| pass | ISSUE-9c95950064e4b916: insrc_present's registered description states presentation is independent of lifecycle status, not the old lifecycle-gated wording | `src/mcp/__tests__/schema-registry.test.ts` |

**Files run**

| File | Exit code | Titles | Time | Note |
| :--- | :--- | :--- | :--- | :--- |
| `src/mcp/__tests__/schema-registry.test.ts` | 0 | 11 | 0.8 s |  |

## t4

Run at 2026-11-27T13:27:28.336Z on commit `d2ec76998`. Tests check: **passed**. 1 pass, 0 fail, 0 skipped, 0 not found; 1 reported by the builder and not run by the gate.

**integration: repo-call-table.test.ts: every registered method is a table row or on the reviewed read-only list -- workflow.openable satisfies this via its RPC_AUDIT kind:'read-only' entry with no separate edit**

| Result | Test | File |
| :--- | :--- | :--- |
| pass | repo-call-table.test.ts: every registered RPC method and step phase is a table row or on the reviewed read-only list, and every row names a registered method | `src/daemon/__tests__/repo-call-table.test.ts` |

**smoke: all t1/t2/t3 proving tests exist as real, passing test cases across pending.test.ts, present-dispatch.test.ts and the three completeness-test files**

Reported by the builder, not run by the gate: **pass**. Evidence: Directly ran each file with npx tsx --test: src/workflow/__tests__/pending.test.ts (26/26 pass, including the 8 resolveOpenableArtifacts/handleWorkflowOpenable cases), src/mcp/__tests__/present-dispatch.test.ts (7/7 pass), src/daemon/__tests__/repo-call-audit.test.ts (2/2 pass), src/daemon/threads/__tests__/method-class.test.ts (9/9 pass), src/daemon/__tests__/handler-runtime.test.ts (12/12 pass), src/daemon/__tests__/repo-call-table.test.ts (1/1 pass) -- all green together in one combined run this session. A separate full `npm test` sweep (run id 75a954c6) covering 356 of 1428 files before its 30-minute background budget stopped it found 14 pre-existing failures, none in a file this Story touches (pending.ts, server.ts, daemon-stream.ts, handler-runtime.ts, repo-call-audit.ts, method-class.ts, or their tests).

**Files run**

| File | Exit code | Titles | Time | Note |
| :--- | :--- | :--- | :--- | :--- |
| `src/daemon/__tests__/repo-call-table.test.ts` | 0 | 1 | 1.5 s |  |
