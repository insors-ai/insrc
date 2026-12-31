<!-- insrc:artifact BUILD-e1bfe4a4e63b6e95-s5 -->

# Build (plan-driven) — Story s5

**Standalone:** no  ·  **Created:** 2026-12-29T08:40:26.074Z  ·  **Updated:** 2026-12-29T09:54:03.297Z

**Commit:** 38571adb0

## Summary

Epic impact: covers s1, s2, s3 and s4; none of them touched the step-state store. t2 self-review fixes: (262861c6c) finished and expired rewrites (release, take, TTL sweep, reload of an entry aged while down) keep naming the superseded token; (38571adb0) when deleting a replaced turn's file fails, the replacement's file lists it under `leftovers`, each later turn retries the delete and carries the ones that still fail, and reload drops every file a loaded file names as superseded or left over, so a chain A->B->C with A's delete failing no longer leaves A loadable as live. Tests 'a replaced turn whose delete failed stays dropped after its run finishes or expires' and 'an earlier turn whose delete keeps failing is carried on each later turn and dropped at reload' each fail without their fix and pass with it. Remaining known limit, unchanged from before s5: a payload structuredClone cannot copy (a function or symbol) is refused by the existing structuredClone before the JSON-safety walker; the walker's memory-only fallback covers the values structuredClone copies but JSON cannot carry (Map, Set, Date, class instances, bigint inside clones, non-finite numbers, -0, array holes).

## Tasks validated

- ✗ `t1`
- ✗ `t2`
- ✗ `t3`
- ✓ `t4`
- ✗ `t5`
- ✓ `t6`

**Tests:** [TESTS.md](TESTS.md) — what the gate ran for each Task, and what each test case did.

## Changes

- `src/daemon/steps/__tests__/peer-state-store-leakfree.test.ts` — **insrc-build** (2026-12-29T09:54:03.297Z)
- `src/daemon/steps/analyze-step/state-store.ts` — **insrc-build** (2026-12-29T09:54:03.297Z)
- `src/daemon/steps/workflow-step/state-store.ts` — **insrc-build** (2026-12-29T09:54:03.297Z)
- `src/daemon/threads/__tests__/review-retirement-runtime.test.ts` — **insrc-build** (2026-12-29T09:54:03.297Z)
- `src/daemon/threads/__tests__/step-state-misses.test.ts` — **insrc-build** (2026-12-29T09:54:03.297Z)
- `src/daemon/threads/__tests__/step-state.test.ts` — **insrc-build** (2026-12-29T09:54:03.297Z)
- `src/daemon/threads/session-worker.ts` — **insrc-build** (2026-12-29T09:54:03.297Z)
- `src/daemon/threads/step-state.ts` — **insrc-build** (2026-12-29T09:54:03.297Z)
- `src/workflow/security-review/handle-security-review-step.ts` — **insrc-build** (2026-12-29T09:54:03.297Z)
- `.insrc/artifacts/TASKS-e1bfe4a4e63b6e95-s5.log.jsonl` — **insrc-build** (2026-12-29T09:54:03.297Z)
- `src/daemon/threads/__tests__/step-state-durable.test.ts` — **insrc-build** (2026-12-29T09:54:03.297Z)
- `src/shared/paths.ts` — **insrc-build** (2026-12-29T09:54:03.297Z)
- `src/daemon/steps/__tests__/analyze-step-state.test.ts` — **insrc-build** (2026-12-29T09:54:03.297Z)
- `src/daemon/steps/__tests__/step-lookup-messages.test.ts` — **insrc-build** (2026-12-29T09:54:03.297Z)
- `src/daemon/steps/analyze-step/phases/bundle.ts` — **insrc-build** (2026-12-29T09:54:03.297Z)
- `src/daemon/steps/analyze-step/phases/narrow.ts` — **insrc-build** (2026-12-29T09:54:03.297Z)
- `src/daemon/steps/analyze-step/phases/plan.ts` — **insrc-build** (2026-12-29T09:54:03.297Z)
- `src/daemon/steps/analyze-step/state.ts` — **insrc-build** (2026-12-29T09:54:03.297Z)
- `src/daemon/steps/step-lookup-messages.ts` — **insrc-build** (2026-12-29T09:54:03.297Z)
- `src/daemon/steps/workflow-step/__tests__/state-store.test.ts` — **insrc-build** (2026-12-29T09:54:03.297Z)
- `src/daemon/steps/workflow-step/state.ts` — **insrc-build** (2026-12-29T09:54:03.297Z)
- `src/mcp/__tests__/mcp-process-e2e.test.ts` — **insrc-build** (2026-12-29T09:54:03.297Z)
- `src/daemon/main.ts` — **insrc-build** (2026-12-29T09:54:03.297Z)
- `src/daemon/steps/__tests__/analyze-step-restart.test.ts` — **insrc-build** (2026-12-29T09:54:03.297Z)
- `src/daemon/steps/__tests__/workflow-step-restart.test.ts` — **insrc-build** (2026-12-29T09:54:03.297Z)
- `docs/epics/close-workflow-lifecycle-approval-gaps-E20261222e1bfe4a4/S005/evidence/t6-smoke.md` — **insrc-build** (2026-12-29T09:54:03.297Z)
