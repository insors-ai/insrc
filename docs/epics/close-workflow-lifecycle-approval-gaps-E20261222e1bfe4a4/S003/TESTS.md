<!-- insrc:artifact TESTS-e1bfe4a4e63b6e95-s3 -->

# Tests: e1bfe4a4e63b6e95 s3

What the build validation gate ran for each Task of this Story, and what each test case did. The gate runs the tests itself; a result here is never a builder's statement unless it says so. `not found` means no test of that title ran in that file.

**Totals:** 28 pass, 0 fail, 0 skipped, 0 not found; 1 reported by the builder and not run by the gate.

## t1

Run at 2026-12-28T13:50:09.514Z on commit `bc65c3727`. Tests check: **passed**. 2 pass, 0 fail, 0 skipped, 0 not found; 0 reported by the builder and not run by the gate.

**unit: src/workflow/artifact-core/__tests__/lifecycle.test.ts: mark-stale / ack-stale from completed keep status; withdrawn and superseded refuse**

| Result | Test | File |
| :--- | :--- | :--- |
| pass | mark-stale / ack-stale from completed keep status; withdrawn and superseded refuse | `src/workflow/artifact-core/__tests__/lifecycle.test.ts` |

**unit: src/workflow/artifact-core/__tests__/lifecycle-service.test.ts: updateContent clears the flag with resolution 'updated'; identical content leaves it**

| Result | Test | File |
| :--- | :--- | :--- |
| pass | updateContent clears the flag with resolution 'updated'; identical content leaves it | `src/workflow/artifact-core/__tests__/lifecycle-service.test.ts` |

**Files run**

| File | Exit code | Titles | Time | Note |
| :--- | :--- | :--- | :--- | :--- |
| `src/workflow/artifact-core/__tests__/lifecycle-service.test.ts` | 0 | 6 | 0.6 s |  |
| `src/workflow/artifact-core/__tests__/lifecycle.test.ts` | 0 | 2 | 0.5 s |  |

## t2

Run at 2026-12-28T05:58:55.487Z on commit `e6d71f181`. Tests check: **passed**. 5 pass, 0 fail, 0 skipped, 0 not found; 0 reported by the builder and not run by the gate.

**unit: src/workflow/amendments/__tests__/drift-targets.test.ts: altered LLDs per amendment type; proposing LLD excluded**

| Result | Test | File |
| :--- | :--- | :--- |
| pass | altered LLDs per amendment type; proposing LLD excluded | `src/workflow/amendments/__tests__/drift-targets.test.ts` |

**integration: src/daemon/__tests__/drift-on-approve.test.ts: AMD approval flags owning and consuming LLDs only; failure reported in driftFlagFailures; check-in includes flagged files**

| Result | Test | File |
| :--- | :--- | :--- |
| pass | AMD approval flags owning and consuming LLDs only; failure reported in driftFlagFailures; check-in includes flagged files | `src/daemon/__tests__/drift-on-approve.test.ts` |
| pass | an earlier approved amendment that no longer replays is reported and does not hide the new targets | `src/daemon/__tests__/drift-on-approve.test.ts` |
| pass | the amendment approval of the store flags the same LLDs by default | `src/daemon/__tests__/drift-on-approve.test.ts` |
| pass | the terminal approves an amendment through workflow.approvePipeline and writes nothing itself | `src/cli/__tests__/approve-amendment-pipeline.test.ts` |

**Files run**

| File | Exit code | Titles | Time | Note |
| :--- | :--- | :--- | :--- | :--- |
| `src/cli/__tests__/approve-amendment-pipeline.test.ts` | 0 | 1 | 0.7 s |  |
| `src/daemon/__tests__/drift-on-approve.test.ts` | 0 | 4 | 0.6 s |  |
| `src/workflow/amendments/__tests__/drift-targets.test.ts` | 0 | 2 | 0.6 s |  |

## t3

Run at 2026-12-28T06:05:39.027Z on commit `be2718258`. Tests check: **passed**. 3 pass, 0 fail, 0 skipped, 0 not found; 0 reported by the builder and not run by the gate.

**unit: src/workflow/__tests__/gates-stale.test.ts: flagged LLD refused; drift-marked amendments ignored in the hash check; legacy amendments unchanged**

| Result | Test | File |
| :--- | :--- | :--- |
| pass | flagged LLD refused; drift-marked amendments ignored in the hash check; legacy amendments unchanged | `src/workflow/__tests__/gates-stale.test.ts` |
| pass | a flagged standalone LLD is refused by the plan gate and shown STALE with its cause | `src/workflow/__tests__/gates-stale.test.ts` |

**unit: src/workflow/amendments/__tests__/staleness.test.ts: stored flags reported with cause; chain status shows it**

| Result | Test | File |
| :--- | :--- | :--- |
| pass | stored flags reported with cause; chain status shows it | `src/workflow/amendments/__tests__/staleness.test.ts` |

**Files run**

| File | Exit code | Titles | Time | Note |
| :--- | :--- | :--- | :--- | :--- |
| `src/workflow/__tests__/gates-stale.test.ts` | 0 | 3 | 0.7 s |  |
| `src/workflow/amendments/__tests__/staleness.test.ts` | 0 | 2 | 0.7 s |  |

## t4

Run at 2026-12-28T06:23:23.209Z on commit `996ed9528`. Tests check: **passed**. 3 pass, 0 fail, 0 skipped, 0 not found; 0 reported by the builder and not run by the gate.

**integration: src/daemon/steps/build-step/__tests__/design-deviations.test.ts: invalid-design-deviation refused; valid list recorded**

| Result | Test | File |
| :--- | :--- | :--- |
| pass | invalid-design-deviation refused; valid list recorded | `src/daemon/steps/build-step/__tests__/design-deviations.test.ts` |
| pass | designDeviations entries are not length-checked by the MCP schema, so the daemon refuses them | `src/mcp/__tests__/build-step-deviations-schema.test.ts` |

**integration: src/daemon/__tests__/drift-on-approve.test.ts: BUILD approval flags designDeviations targets; ended target skipped; none flags nothing**

| Result | Test | File |
| :--- | :--- | :--- |
| pass | BUILD approval flags designDeviations targets; ended target skipped; none flags nothing | `src/daemon/__tests__/drift-on-approve.test.ts` |

**Files run**

| File | Exit code | Titles | Time | Note |
| :--- | :--- | :--- | :--- | :--- |
| `src/daemon/__tests__/drift-on-approve.test.ts` | 0 | 5 | 0.7 s |  |
| `src/daemon/steps/build-step/__tests__/design-deviations.test.ts` | 0 | 2 | 0.9 s |  |
| `src/mcp/__tests__/build-step-deviations-schema.test.ts` | 0 | 1 | 0.3 s |  |

## t5

Run at 2026-12-28T06:34:50.651Z on commit `40c8019a9`. Tests check: **passed**. 2 pass, 0 fail, 0 skipped, 0 not found; 0 reported by the builder and not run by the gate.

**integration: src/daemon/__tests__/drift-on-approve.test.ts: bugfix BUILD approval flags the ISSUE's designImpact targets; ISSUE approval or defer flags nothing**

| Result | Test | File |
| :--- | :--- | :--- |
| pass | bugfix BUILD approval flags the ISSUE's designImpact targets; ISSUE approval or defer flags nothing | `src/daemon/__tests__/drift-on-approve.test.ts` |
| pass | finalizeIssue: designImpact comes from the s1 capture even when the synthesizer drops or rewrites it | `src/workflow/__tests__/issue-artifact.test.ts` |

**Files run**

| File | Exit code | Titles | Time | Note |
| :--- | :--- | :--- | :--- | :--- |
| `src/daemon/__tests__/drift-on-approve.test.ts` | 0 | 6 | 0.7 s |  |
| `src/workflow/__tests__/issue-artifact.test.ts` | 0 | 16 | 0.8 s |  |

## t6

Run at 2026-12-28T06:41:22.812Z on commit `3db51fdc7`. Tests check: **passed**. 4 pass, 0 fail, 0 skipped, 0 not found; 0 reported by the builder and not run by the gate.

**integration: src/daemon/__tests__/workflow-ack-drift.test.ts: each refusal; success with reason and actor; pending and approved records**

| Result | Test | File |
| :--- | :--- | :--- |
| pass | each refusal is returned with its shape and nothing is written | `src/daemon/__tests__/workflow-ack-drift.test.ts` |
| pass | a valid acknowledgement clears the flag, keeps the status and records the reason and actor, for pending, approved and completed records | `src/daemon/__tests__/workflow-ack-drift.test.ts` |
| pass | the record may be named by its .json path | `src/daemon/__tests__/workflow-ack-drift.test.ts` |
| pass | workflow-ack-drift: handler, audit and routing rows registered for workflow.ackDrift | `src/daemon/__tests__/repo-gate-dispatch.test.ts` |

**Files run**

| File | Exit code | Titles | Time | Note |
| :--- | :--- | :--- | :--- | :--- |
| `src/daemon/__tests__/repo-gate-dispatch.test.ts` | 0 | 6 | 0.9 s |  |
| `src/daemon/__tests__/workflow-ack-drift.test.ts` | 0 | 3 | 0.7 s |  |

## t7

Run at 2026-12-28T06:52:53.618Z on commit `ca2b4a8b0`. Tests check: **passed**. 9 pass, 0 fail, 0 skipped, 0 not found; 0 reported by the builder and not run by the gate.

**integration: src/workflow/__tests__/pending.test.ts and artifact-content tests: drift present on a flagged record, absent otherwise**

| Result | Test | File |
| :--- | :--- | :--- |
| pass | pending list (Story e1bfe4a4 s3): a flagged record carries drift (cause, kind, revision, since, quote); an unflagged one carries none | `src/workflow/__tests__/pending.test.ts` |
| pass | handleArtifactContent (Story e1bfe4a4 s3): a flagged record carries drift; an unflagged one carries none | `src/workflow/__tests__/artifact-content.test.ts` |
| pass | workflow.revisionPresentable reports a drift flag, and lists a flagged completed record as acknowledge-only (never revisable) | `src/daemon/__tests__/workflow-ack-drift.test.ts` |
| pass | workflow.correctionPresentable (Story e1bfe4a4 s3): a hash-mismatched record that carries a drift flag reports it; an unflagged one does not | `src/daemon/__tests__/workflow-correct-fixtures.test.ts` |

**integration: src/mcp/__tests__/present-dispatch.test.ts: drift map for presented and revisable names; ack tool argument checks; tool-surface golden**

| Result | Test | File |
| :--- | :--- | :--- |
| pass | insrc_present (Story e1bfe4a4 s3): drift map for presented and revisable names; a flagged completed record is acknowledgeable with driftDigests, never revisable | `src/mcp/__tests__/present-dispatch.test.ts` |
| pass | insrc_present (Story e1bfe4a4 s3): a flagged record presented through the correction path keeps its drift entry | `src/mcp/__tests__/present-dispatch.test.ts` |
| pass | insrc_workflow_ack_drift: a missing digest or blank reason is refused without calling the daemon; otherwise the answer is relayed | `src/mcp/__tests__/present-dispatch.test.ts` |
| pass | MCP tool surface matches the recorded names, descriptions and input schemas | `src/mcp/__tests__/forward-step.test.ts` |
| pass | steering catalog lists every registered insrc_* tool | `src/mcp/__tests__/present-steering.test.ts` |

**Files run**

| File | Exit code | Titles | Time | Note |
| :--- | :--- | :--- | :--- | :--- |
| `src/daemon/__tests__/workflow-ack-drift.test.ts` | 0 | 4 | 0.7 s |  |
| `src/daemon/__tests__/workflow-correct-fixtures.test.ts` | 0 | 9 | 0.7 s |  |
| `src/mcp/__tests__/forward-step.test.ts` | 0 | 6 | 3.6 s |  |
| `src/mcp/__tests__/present-dispatch.test.ts` | 0 | 15 | 0.8 s |  |
| `src/mcp/__tests__/present-steering.test.ts` | 0 | 4 | 0.6 s |  |
| `src/workflow/__tests__/artifact-content.test.ts` | 0 | 28 | 0.8 s |  |
| `src/workflow/__tests__/pending.test.ts` | 0 | 20 | 0.7 s |  |

## t8

Run at 2026-12-28T13:38:44.111Z on commit `a6fcbe669`. Tests check: **passed**. 0 pass, 0 fail, 0 skipped, 0 not found; 1 reported by the builder and not run by the gate.

the gate ran no test: every named test of this Task was reported by the builder

**smoke: S003/evidence/t8-smoke.md: amendment flags only the altered LLD; acknowledge and revise clear flags**

Reported by the builder, not run by the gate: **pass**. Evidence: docs/epics/close-workflow-lifecycle-approval-gaps-E20261222e1bfe4a4/S003/evidence/t8-smoke.md (Appendix: raw records captured during the run)
