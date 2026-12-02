<!-- insrc:artifact TESTS-bbdd10cf99c45b17-s1 -->

# Tests: bbdd10cf99c45b17 s1

What the build validation gate ran for each Task of this Story, and what each test case did. The gate runs the tests itself; a result here is never a builder's statement unless it says so. `not found` means no test of that title ran in that file.

**Totals:** 19 pass, 0 fail, 0 skipped, 0 not found; 0 reported by the builder and not run by the gate.

## t1

Run at 2026-11-30T10:35:56.623Z on commit `036a06a11`. Tests check: **passed**. 1 pass, 0 fail, 0 skipped, 0 not found; 0 reported by the builder and not run by the gate.

**unit: Operation union includes 'correct' as a valid literal (type-level, verified via a value assignable to Operation)**

| Result | Test | File |
| :--- | :--- | :--- |
| pass | includes 'correct' as a valid literal | `src/workflow/artifact-core/__tests__/lifecycle-table.test.ts` |

**Files run**

| File | Exit code | Titles | Time | Note |
| :--- | :--- | :--- | :--- | :--- |
| `src/workflow/artifact-core/__tests__/lifecycle-table.test.ts` | 0 | 4 | 0.5 s |  |

## t2

Run at 2026-11-30T10:43:34.556Z on commit `c062f891d`. Tests check: **passed**. 2 pass, 0 fail, 0 skipped, 0 not found; 0 reported by the builder and not run by the gate.

**unit: nextLifecycle(op='correct') recomputes revision.contentHash via contentHash() and checkHeadIntegrity reports {ok:true} afterward**

| Result | Test | File |
| :--- | :--- | :--- |
| pass | nextLifecycle(op='correct') recomputes revision.contentHash from a's OWN description/payload (never a caller-supplied value), and checkHeadIntegrity reports {ok:true} afterward | `src/workflow/artifact-core/__tests__/lifecycle-table.test.ts` |

**unit: LIFECYCLE_TABLE['correct'].from equals NON_TERMINAL and .to equals 'same'**

| Result | Test | File |
| :--- | :--- | :--- |
| pass | LIFECYCLE_TABLE['correct'].from equals NON_TERMINAL and .to equals 'same' | `src/workflow/artifact-core/__tests__/lifecycle-table.test.ts` |

**Files run**

| File | Exit code | Titles | Time | Note |
| :--- | :--- | :--- | :--- | :--- |
| `src/workflow/artifact-core/__tests__/lifecycle-table.test.ts` | 0 | 8 | 0.5 s |  |

## t3

Run at 2026-11-30T15:07:59.659Z on commit `6dba84f14`. Tests check: **passed**. 6 pass, 0 fail, 0 skipped, 0 not found; 0 reported by the builder and not run by the gate.

**unit: INTEGRITY_CHECKED still reads exactly ['approve','review','complete'] after adding 'correct'**

| Result | Test | File |
| :--- | :--- | :--- |
| pass | INTEGRITY_CHECKED still reads exactly ['approve', 'review', 'complete'] after adding 'correct' -- an explicit non-change, verified against the real source | `src/workflow/artifact-core/__tests__/lifecycle-correct.test.ts` |

**unit: a hand-mutated (hash-mismatched) fixture is resolved by apply(id,'correct',by) and checkHeadIntegrity reports ok:true afterward**

| Result | Test | File |
| :--- | :--- | :--- |
| pass | a hand-mutated (hash-mismatched) fixture is resolved by apply(id,'correct',by), and checkHeadIntegrity reports ok:true afterward -- reproducing lifecycle-adopt.test.ts's own documented gap | `src/workflow/artifact-core/__tests__/lifecycle-correct.test.ts` |

**unit: the ChangeLogEntry for a 'correct' call carries actor and timestamp as first-class fields**

| Result | Test | File |
| :--- | :--- | :--- |
| pass | the ChangeLogEntry for a 'correct' call carries actor and timestamp as first-class fields, identical in shape to an 'approve' entry's own | `src/workflow/artifact-core/__tests__/lifecycle-correct.test.ts` |

**unit: readWithHistory(id).changeLog's last entry has operation:'correct', retrievable through the same History/sidecar read path**

| Result | Test | File |
| :--- | :--- | :--- |
| pass | readWithHistory(id).changeLog's last entry has operation:'correct', retrievable through the same History/sidecar read path approve/review entries already use | `src/workflow/artifact-core/__tests__/lifecycle-correct.test.ts` |

**unit: reproduces lifecycle-adopt.test.ts's own 'hash-mismatch' repro case and shows 'correct' is now the resolution path that suite documents as missing**

| Result | Test | File |
| :--- | :--- | :--- |
| pass | 'correct' works for any artifact kind hitting a hash-mismatch, not just TASK/PLAN records -- exercised here against a STORY head | `src/workflow/artifact-core/__tests__/lifecycle-correct.test.ts` |

**unit: 'correct' on a TERMINAL-status fixture throws IllegalTransitionError with nothing written or logged**

| Result | Test | File |
| :--- | :--- | :--- |
| pass | 'correct' on a TERMINAL-status fixture throws IllegalTransitionError, with nothing written or logged, mirroring lifecycle-adopt.test.ts's own refusal-assertion style | `src/workflow/artifact-core/__tests__/lifecycle-correct.test.ts` |

**Files run**

| File | Exit code | Titles | Time | Note |
| :--- | :--- | :--- | :--- | :--- |
| `src/workflow/artifact-core/__tests__/lifecycle-correct.test.ts` | 0 | 12 | 0.7 s |  |

## t4

Run at 2026-12-01T05:08:17.146Z on commit `024c30468`. Tests check: **passed**. 5 pass, 0 fail, 0 skipped, 0 not found; 0 reported by the builder and not run by the gate.

**integration: insrc_workflow_correct against a head-ahead-of-log fixture refuses, distinguishing it from true hash-mismatch**

| Result | Test | File |
| :--- | :--- | :--- |
| pass | correctWorkflowTarget against a head-ahead-of-log fixture refuses, distinguishing it from true hash-mismatch | `src/workflow/__tests__/gates-correct.test.ts` |
| pass | handleWorkflowCorrect against a head-ahead-of-log fixture refuses through the real handler, leaving the head untouched | `src/daemon/__tests__/workflow-correct.test.ts` |

**integration: insrc_workflow_correct against a nonexistent artifactPath throws ArtifactNotFoundError**

| Result | Test | File |
| :--- | :--- | :--- |
| pass | correctWorkflowTarget against a nonexistent artifactPath throws ArtifactNotFoundError | `src/workflow/__tests__/gates-correct.test.ts` |
| pass | correctWorkflowTarget against a nonexistent .md artifactPath ALSO throws ArtifactNotFoundError, not jsonPathForMd's own generic marker-resolution error | `src/workflow/__tests__/gates-correct.test.ts` |
| pass | handleWorkflowCorrect against a nonexistent artifactPath names ArtifactNotFoundError in its reported error | `src/daemon/__tests__/workflow-correct.test.ts` |

**Files run**

| File | Exit code | Titles | Time | Note |
| :--- | :--- | :--- | :--- | :--- |
| `src/daemon/__tests__/workflow-correct.test.ts` | 0 | 4 | 0.8 s |  |
| `src/workflow/__tests__/gates-correct.test.ts` | 0 | 10 | 0.8 s |  |

## t5

Run at 2026-11-30T15:09:59.658Z on commit `6dba84f14`. Tests check: **passed**. 5 pass, 0 fail, 0 skipped, 0 not found; 0 reported by the builder and not run by the gate.

**integration: insrc_workflow_correct against the hand-edited TASK fixture resolves {corrected:{...}} with newHash matching a fresh contentHash() computation**

| Result | Test | File |
| :--- | :--- | :--- |
| pass | insrc_workflow_correct against the hand-edited TASK fixture resolves {corrected:{...}} with newHash matching a fresh contentHash() computation | `src/daemon/__tests__/workflow-correct-fixtures.test.ts` |
| pass | handleWorkflowCorrect: the daemon {corrected:{...}} result is relayed verbatim across the real socket round trip | `src/mcp/__tests__/workflow-correct-dispatch.test.ts` |

**integration: 'correct' resolves a hash-mismatch on a TASK-kind AND a PLAN-kind fixture, proving type-agnostic behavior**

| Result | Test | File |
| :--- | :--- | :--- |
| pass | 'correct' resolves a hash-mismatch on a TASK-kind AND a PLAN-kind fixture, proving type-agnostic behavior | `src/daemon/__tests__/workflow-correct-fixtures.test.ts` |

**integration: insrc_workflow_correct against a no-mismatch artifact returns a refusal and leaves the file byte-identical**

| Result | Test | File |
| :--- | :--- | :--- |
| pass | insrc_workflow_correct against a no-mismatch artifact returns a refusal and leaves the file byte-identical | `src/daemon/__tests__/workflow-correct-fixtures.test.ts` |

**integration: the caller-supplied actor appears verbatim as the logged entry's actor.id**

| Result | Test | File |
| :--- | :--- | :--- |
| pass | the caller-supplied actor appears verbatim as the logged entry's actor.id | `src/daemon/__tests__/workflow-correct-fixtures.test.ts` |

**Files run**

| File | Exit code | Titles | Time | Note |
| :--- | :--- | :--- | :--- | :--- |
| `src/daemon/__tests__/workflow-correct-fixtures.test.ts` | 0 | 7 | 0.8 s |  |
| `src/mcp/__tests__/workflow-correct-dispatch.test.ts` | 0 | 3 | 0.8 s |  |
