<!-- insrc:artifact TESTS-7b5dedc8bfc78991-s1 -->

# Tests: 7b5dedc8bfc78991 s1

What the build validation gate ran for each Task of this Story, and what each test case did. The gate runs the tests itself; a result here is never a builder's statement unless it says so. `not found` means no test of that title ran in that file.

**Totals:** 4 pass, 0 fail, 0 skipped, 0 not found; 2 reported by the builder and not run by the gate.

## t1

Run at 2026-12-20T08:00:53.666Z on commit `3ec454d75`. Tests check: **passed**. 0 pass, 0 fail, 0 skipped, 0 not found; 1 reported by the builder and not run by the gate.

the gate ran no test: every named test of this Task was reported by the builder

**live: Qualification phase timings and bottleneck evidence**

Reported by the builder, not run by the gate: **pass**. Evidence: docs/standalone/complete-wsl-native-qualification-within-signed-E202612207b5dedc8/S001/evidence/dec20-qualification-attributed-timings.json and adjacent raw relay output. 153861 ms protected scope, 35986 ms initial verification, 10 distinct cases totaling 71600 ms, failed final verification timed separately at 18 ms, settlement explicitly unreached. Source 579857553; real signed Windows/WSL diagnostic run.

## t2

Run at 2026-12-20T08:21:59.514Z on commit `33a3fa5aa`. Tests check: **passed**. 4 pass, 0 fail, 0 skipped, 0 not found; 0 reported by the builder and not run by the gate.

**integration: Protected qualification checks and performance comparison**

| Result | Test | File |
| :--- | :--- | :--- |
| pass | Qualification projection uses fresh verified backing files and refuses changed source | `scripts/__tests__/wsl-qualification-projection.test.ts` |
| pass | Owned trace observes an executable before a short-lived child exits | `scripts/__tests__/wsl-qualification-images.test.ts` |
| pass | Qualification channel binds kernel peer identity and enforces the settlement order | `scripts/__tests__/wsl-qualification-disposal.test.ts` |
| pass | WSL authority refuses stale unavailable malformed or equivocal signed metadata without fallback | `src/shared/__tests__/wsl-runtime-admission.test.ts` |

**Files run**

| File | Exit code | Titles | Time | Note |
| :--- | :--- | :--- | :--- | :--- |
| `scripts/__tests__/wsl-qualification-disposal.test.ts` | 0 | 2 | 0.5 s |  |
| `scripts/__tests__/wsl-qualification-images.test.ts` | 0 | 2 | 0.4 s |  |
| `scripts/__tests__/wsl-qualification-projection.test.ts` | 0 | 1 | 0.3 s |  |
| `src/shared/__tests__/wsl-runtime-admission.test.ts` | 0 | 12 | 0.6 s |  |

## t3

Run at 2026-12-21T09:31:01.982Z on commit `7ae50ffd3`. Tests check: **passed**. 0 pass, 0 fail, 0 skipped, 0 not found; 1 reported by the builder and not run by the gate.

the gate ran no test: every named test of this Task was reported by the builder

**live: Complete timed Windows and WSL native matrix**

Reported by the builder, not run by the gate: **pass**. Evidence: docs/standalone/complete-wsl-native-qualification-within-signed-E202612207b5dedc8/S001/evidence/dec21-complete-timed-matrix.md links the exact raw signed run, Windows timing, complete 70-case export and Linux disposition.
