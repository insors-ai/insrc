<!-- insrc:artifact TESTS-e1bfe4a4e63b6e95-s5 -->

# Tests: e1bfe4a4e63b6e95 s5

What the build validation gate ran for each Task of this Story, and what each test case did. The gate runs the tests itself; a result here is never a builder's statement unless it says so. `not found` means no test of that title ran in that file.

**Totals:** 4 pass, 0 fail, 0 skipped, 0 not found; 0 reported by the builder and not run by the gate.

## t1

Run at 2026-12-29T08:41:42.866Z on commit `9f6f1abe3`. Tests check: **passed**. 4 pass, 0 fail, 0 skipped, 0 not found; 0 reported by the builder and not run by the gate.

**unit: src/daemon/threads/__tests__/step-state-misses.test.ts: finished, expired, evicted and pruned lookups**

| Result | Test | File |
| :--- | :--- | :--- |
| pass | finished, expired, evicted and pruned lookups | `src/daemon/threads/__tests__/step-state-misses.test.ts` |

**unit: src/daemon/threads/__tests__/step-state-misses.test.ts: hub round trip returns the same miss**

| Result | Test | File |
| :--- | :--- | :--- |
| pass | hub round trip returns the same miss | `src/daemon/threads/__tests__/step-state-misses.test.ts` |

**unit: src/daemon/threads/__tests__/step-state.test.ts (existing, unchanged)**

| Result | Test | File |
| :--- | :--- | :--- |
| pass | each step kind's token rule, 100-entry eviction, TTL with read refresh and release match today's stores | `src/daemon/threads/__tests__/step-state.test.ts` |
| pass | take: single-use retrieval -- the first take returns the entry and consumes it; a second take with the SAME token (sequential or concurrent) never gets the entry twice (it is reported as finished); expiry is enforced on access, unlike read | `src/daemon/threads/__tests__/step-state.test.ts` |

**Files run**

| File | Exit code | Titles | Time | Note |
| :--- | :--- | :--- | :--- | :--- |
| `src/daemon/threads/__tests__/step-state-misses.test.ts` | 0 | 2 | 0.5 s |  |
| `src/daemon/threads/__tests__/step-state.test.ts` | 0 | 2 | 0.5 s |  |
