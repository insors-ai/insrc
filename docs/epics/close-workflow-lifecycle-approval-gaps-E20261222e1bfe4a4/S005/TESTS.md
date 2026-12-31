<!-- insrc:artifact TESTS-e1bfe4a4e63b6e95-s5 -->

# Tests: e1bfe4a4e63b6e95 s5

What the build validation gate ran for each Task of this Story, and what each test case did. The gate runs the tests itself; a result here is never a builder's statement unless it says so. `not found` means no test of that title ran in that file.

**Totals:** 15 pass, 0 fail, 0 skipped, 0 not found; 1 reported by the builder and not run by the gate.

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

## t2

Run at 2026-12-29T09:54:03.297Z on commit `38571adb0`. Tests check: **passed**. 3 pass, 0 fail, 0 skipped, 0 not found; 0 reported by the builder and not run by the gate.

**unit: src/daemon/threads/__tests__/step-state-durable.test.ts: write path (files, supersedes, miss rewrites, eviction, touchedAt throttle)**

| Result | Test | File |
| :--- | :--- | :--- |
| pass | write path (files, supersedes, miss rewrites, eviction, touchedAt throttle) | `src/daemon/threads/__tests__/step-state-durable.test.ts` |

**unit: src/daemon/threads/__tests__/step-state-durable.test.ts: unsafe payload and failed write stay in memory**

| Result | Test | File |
| :--- | :--- | :--- |
| pass | unsafe payload and failed write stay in memory | `src/daemon/threads/__tests__/step-state-durable.test.ts` |

**unit: src/daemon/threads/__tests__/step-state-durable.test.ts: no durableDir writes nothing**

| Result | Test | File |
| :--- | :--- | :--- |
| pass | no durableDir writes nothing | `src/daemon/threads/__tests__/step-state-durable.test.ts` |

**Files run**

| File | Exit code | Titles | Time | Note |
| :--- | :--- | :--- | :--- | :--- |
| `src/daemon/threads/__tests__/step-state-durable.test.ts` | 0 | 6 | 0.4 s |  |

## t3

Run at 2026-12-29T09:02:00.941Z on commit `1f2b575e4`. Tests check: **passed**. 1 pass, 0 fail, 0 skipped, 0 not found; 0 reported by the builder and not run by the gate.

**unit: src/daemon/threads/__tests__/step-state-durable.test.ts: reload (same token in a new store, leftovers, supersedes, ageing, bad files, pruning, missing directory)**

| Result | Test | File |
| :--- | :--- | :--- |
| pass | reload (same token in a new store, leftovers, supersedes, ageing, bad files, pruning, missing directory) | `src/daemon/threads/__tests__/step-state-durable.test.ts` |

**Files run**

| File | Exit code | Titles | Time | Note |
| :--- | :--- | :--- | :--- | :--- |
| `src/daemon/threads/__tests__/step-state-durable.test.ts` | 0 | 4 | 0.5 s |  |

## t4

Run at 2026-12-29T09:11:06.046Z on commit `bf0b7d660`. Tests check: **passed**. 3 pass, 0 fail, 0 skipped, 0 not found; 0 reported by the builder and not run by the gate.

**unit: src/daemon/steps/__tests__/step-lookup-messages.test.ts: workflow, analyze and security-review miss messages**

| Result | Test | File |
| :--- | :--- | :--- |
| pass | workflow, analyze and security-review miss messages | `src/daemon/steps/__tests__/step-lookup-messages.test.ts` |

**unit: src/daemon/steps/__tests__/step-lookup-messages.test.ts: version check on load and analyze 'not-found'**

| Result | Test | File |
| :--- | :--- | :--- |
| pass | version check on load and analyze 'not-found' | `src/daemon/steps/__tests__/step-lookup-messages.test.ts` |

**integration: src/mcp/__tests__/mcp-process-e2e.test.ts (updated wording)**

| Result | Test | File |
| :--- | :--- | :--- |
| pass | ac2 restart: an analyze step and a workflow step continue through a new MCP process with the same state token | `src/mcp/__tests__/mcp-process-e2e.test.ts` |

**Files run**

| File | Exit code | Titles | Time | Note |
| :--- | :--- | :--- | :--- | :--- |
| `src/daemon/steps/__tests__/step-lookup-messages.test.ts` | 0 | 2 | 0.8 s |  |
| `src/mcp/__tests__/mcp-process-e2e.test.ts` | 0 | 4 | 11.3 s |  |

## t5

Run at 2026-12-29T09:25:03.440Z on commit `0873a92be`. Tests check: **passed**. 4 pass, 0 fail, 0 skipped, 0 not found; 0 reported by the builder and not run by the gate.

**integration: src/daemon/steps/__tests__/workflow-step-restart.test.ts**

| Result | Test | File |
| :--- | :--- | :--- |
| pass | a stub workflow run continues with the same token after the step-state store is rebuilt | `src/daemon/steps/__tests__/workflow-step-restart.test.ts` |

**integration: src/daemon/steps/__tests__/analyze-step-restart.test.ts**

| Result | Test | File |
| :--- | :--- | :--- |
| pass | an analysis part-way through (after plan) continues after the step-state store is rebuilt | `src/daemon/steps/__tests__/analyze-step-restart.test.ts` |
| pass | a session-memory analysis writes no file | `src/daemon/steps/__tests__/analyze-step-restart.test.ts` |
| pass | a security review confirm_wait payload is written to disk | `src/daemon/steps/__tests__/analyze-step-restart.test.ts` |

**Files run**

| File | Exit code | Titles | Time | Note |
| :--- | :--- | :--- | :--- | :--- |
| `src/daemon/steps/__tests__/analyze-step-restart.test.ts` | 0 | 3 | 0.8 s |  |
| `src/daemon/steps/__tests__/workflow-step-restart.test.ts` | 0 | 1 | 0.7 s |  |

## t6

Run at 2026-12-29T09:42:48.777Z on commit `234bb4d2d`. Tests check: **passed**. 0 pass, 0 fail, 0 skipped, 0 not found; 1 reported by the builder and not run by the gate.

the gate ran no test: every named test of this Task was reported by the builder

**smoke: live restart check on the installed daemon (evidence t6-smoke.md)**

Reported by the builder, not run by the gate: **pass**. Evidence: docs/epics/close-workflow-lifecycle-approval-gaps-E20261222e1bfe4a4/S005/evidence/t6-smoke.md (commit 234bb4d2d)
