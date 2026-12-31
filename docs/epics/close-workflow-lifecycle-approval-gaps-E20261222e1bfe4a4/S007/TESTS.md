<!-- insrc:artifact TESTS-e1bfe4a4e63b6e95-s7 -->

# Tests: e1bfe4a4e63b6e95 s7

What the build validation gate ran for each Task of this Story, and what each test case did. The gate runs the tests itself; a result here is never a builder's statement unless it says so. `not found` means no test of that title ran in that file.

**Totals:** 12 pass, 0 fail, 0 skipped, 0 not found; 1 reported by the builder and not run by the gate.

## t1

Run at 2026-12-30T15:46:23.750Z on commit `828bee836`. Tests check: **passed**. 10 pass, 0 fail, 0 skipped, 0 not found; 0 reported by the builder and not run by the gate.

**integration: src/daemon/steps/build-step/__tests__/validate-deferred-checks.test.ts: an approval-worded deferral passes the Task and is listed in deferredChecks and the task round**

| Result | Test | File |
| :--- | :--- | :--- |
| pass | an approval-worded deferral passes the Task and is listed in deferredChecks and the task round | `src/daemon/steps/build-step/__tests__/validate-deferred-checks.test.ts` |

**integration: src/daemon/steps/build-step/__tests__/validate-deferred-checks.test.ts: a deferral of a technical check is refused and fails the Task**

| Result | Test | File |
| :--- | :--- | :--- |
| pass | a deferral of a technical check is refused and fails the Task | `src/daemon/steps/build-step/__tests__/validate-deferred-checks.test.ts` |
| pass | a deferral of a check that is not one of the Task's acceptance checks is refused, so an invented approval check cannot pass a Task the judge failed | `src/daemon/steps/build-step/__tests__/validate-deferred-checks.test.ts` |

**integration: src/daemon/steps/build-step/__tests__/validate-deferred-checks.test.ts: failing tests or typecheck fail the Task whatever the deferrals**

| Result | Test | File |
| :--- | :--- | :--- |
| pass | failing tests or typecheck fail the Task whatever the deferrals | `src/daemon/steps/build-step/__tests__/validate-deferred-checks.test.ts` |

**integration: src/daemon/steps/build-step/__tests__/validate-deferred-checks.test.ts: judge passed:true with an unsatisfied check or scope not respected fails**

| Result | Test | File |
| :--- | :--- | :--- |
| pass | judge passed:true with an unsatisfied check or scope not respected fails | `src/daemon/steps/build-step/__tests__/validate-deferred-checks.test.ts` |

**integration: src/daemon/steps/build-step/__tests__/validate-deferred-checks.test.ts: an unknown deferredTo is unparseable-verdict**

| Result | Test | File |
| :--- | :--- | :--- |
| pass | an unknown deferredTo is unparseable-verdict | `src/daemon/steps/build-step/__tests__/validate-deferred-checks.test.ts` |

**integration: src/daemon/steps/build-step/__tests__/validate-deferred-checks.test.ts: a passing verdict leaves the BUILD record pending (not approved)**

| Result | Test | File |
| :--- | :--- | :--- |
| pass | a passing verdict leaves the BUILD record pending (not approved) | `src/daemon/steps/build-step/__tests__/validate-deferred-checks.test.ts` |

**integration: src/daemon/steps/build-step/__tests__/build-step.test.ts: existing validate and designDeviations tests pass unchanged**

| Result | Test | File |
| :--- | :--- | :--- |
| pass | validate: a failing judge verdict gives passed:false | `src/daemon/steps/build-step/__tests__/build-step.test.ts` |
| pass | invalid-design-deviation refused; valid list recorded | `src/daemon/steps/build-step/__tests__/design-deviations.test.ts` |
| pass | a validate turn records its round in the Task's own log, and a Task with no head writes the BUILD record only and has no round | `src/daemon/steps/build-step/__tests__/validate-task-round.test.ts` |

**Files run**

| File | Exit code | Titles | Time | Note |
| :--- | :--- | :--- | :--- | :--- |
| `src/daemon/steps/build-step/__tests__/build-step.test.ts` | 0 | 65 | 8.1 s |  |
| `src/daemon/steps/build-step/__tests__/design-deviations.test.ts` | 0 | 2 | 0.9 s |  |
| `src/daemon/steps/build-step/__tests__/validate-deferred-checks.test.ts` | 0 | 7 | 1.3 s |  |
| `src/daemon/steps/build-step/__tests__/validate-task-round.test.ts` | 0 | 5 | 1.2 s |  |

## t2

Run at 2026-12-30T15:22:32.771Z on commit `e1b001af4`. Tests check: **passed**. 2 pass, 0 fail, 0 skipped, 0 not found; 0 reported by the builder and not run by the gate.

**unit: src/daemon/steps/build-step/__tests__/render.test.ts: both validate prompts include the Task boundary section and deferredTo**

| Result | Test | File |
| :--- | :--- | :--- |
| pass | both validate prompts include the Task boundary section and deferredTo | `src/daemon/steps/build-step/__tests__/render.test.ts` |
| pass | both validate prompts place the given evidence text in an evidence section and ask for the judge verdict shape | `src/daemon/steps/build-step/__tests__/render.test.ts` |

**Files run**

| File | Exit code | Titles | Time | Note |
| :--- | :--- | :--- | :--- | :--- |
| `src/daemon/steps/build-step/__tests__/render.test.ts` | 0 | 15 | 0.7 s |  |

## t3

Run at 2026-12-30T15:36:56.242Z on commit `781746983`. Tests check: **passed**. 0 pass, 0 fail, 0 skipped, 0 not found; 1 reported by the builder and not run by the gate.

the gate ran no test: every named test of this Task was reported by the builder

**smoke: Validate s7/t3 on the installed daemon and record its verdict and deferredChecks**

Reported by the builder, not run by the gate: **pass**. Evidence: docs/epics/close-workflow-lifecycle-approval-gaps-E20261222e1bfe4a4/S007/evidence/t3-smoke.md (commit 781746983): run 1 on the installed daemon 7c3844315 deferred both approval checks into deferredChecks
