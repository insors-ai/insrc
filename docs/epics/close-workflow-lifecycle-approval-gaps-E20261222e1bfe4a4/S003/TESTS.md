<!-- insrc:artifact TESTS-e1bfe4a4e63b6e95-s3 -->

# Tests: e1bfe4a4e63b6e95 s3

What the build validation gate ran for each Task of this Story, and what each test case did. The gate runs the tests itself; a result here is never a builder's statement unless it says so. `not found` means no test of that title ran in that file.

**Totals:** 7 pass, 0 fail, 0 skipped, 0 not found; 0 reported by the builder and not run by the gate.

## t1

Run at 2026-12-28T05:34:12.914Z on commit `b429d9192`. Tests check: **passed**. 2 pass, 0 fail, 0 skipped, 0 not found; 0 reported by the builder and not run by the gate.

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
| `src/workflow/artifact-core/__tests__/lifecycle-service.test.ts` | 0 | 5 | 0.6 s |  |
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
