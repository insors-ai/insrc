<!-- insrc:artifact BUILD-e1bfe4a4e63b6e95-s5 -->

# Build (plan-driven) — Story s5

**Standalone:** no  ·  **Created:** 2026-12-29T08:40:26.074Z  ·  **Updated:** 2026-12-29T09:42:48.777Z

**Commit:** 234bb4d2d

## Summary

Epic impact: covers s1, s2, s3 and s4; t6 is a live check of s5 only and touches none of their surfaces. On the installed daemon (e686a67ba), a stub workflow (after plan) and an analysis (after plan) on a throwaway repo were interrupted by daemon-ctl.sh restart and finished with their pre-restart tokens; replaying the finished workflow token reports it finished, before and after a second restart; a never-issued analyze token reports 'not known to this daemon'; no message mentions a restart and no step-state warning was logged. Seen, out of scope: the workflow lookup error code is 'internal' (pre-existing). Throwaway unregistered and deleted.

## Tasks validated

- ✗ `t1`
- ✗ `t2`
- ✗ `t3`
- ✓ `t4`
- ✗ `t5`
- ✓ `t6`

**Tests:** [TESTS.md](TESTS.md) — what the gate ran for each Task, and what each test case did.

## Changes

- `src/daemon/steps/__tests__/peer-state-store-leakfree.test.ts` — **insrc-build** (2026-12-29T09:42:48.777Z)
- `src/daemon/steps/analyze-step/state-store.ts` — **insrc-build** (2026-12-29T09:42:48.777Z)
- `src/daemon/steps/workflow-step/state-store.ts` — **insrc-build** (2026-12-29T09:42:48.777Z)
- `src/daemon/threads/__tests__/review-retirement-runtime.test.ts` — **insrc-build** (2026-12-29T09:42:48.777Z)
- `src/daemon/threads/__tests__/step-state-misses.test.ts` — **insrc-build** (2026-12-29T09:42:48.777Z)
- `src/daemon/threads/__tests__/step-state.test.ts` — **insrc-build** (2026-12-29T09:42:48.777Z)
- `src/daemon/threads/session-worker.ts` — **insrc-build** (2026-12-29T09:42:48.777Z)
- `src/daemon/threads/step-state.ts` — **insrc-build** (2026-12-29T09:42:48.777Z)
- `src/workflow/security-review/handle-security-review-step.ts` — **insrc-build** (2026-12-29T09:42:48.777Z)
- `.insrc/artifacts/TASKS-e1bfe4a4e63b6e95-s5.log.jsonl` — **insrc-build** (2026-12-29T09:42:48.777Z)
- `src/daemon/threads/__tests__/step-state-durable.test.ts` — **insrc-build** (2026-12-29T09:42:48.777Z)
- `src/shared/paths.ts` — **insrc-build** (2026-12-29T09:42:48.777Z)
- `src/daemon/steps/__tests__/analyze-step-state.test.ts` — **insrc-build** (2026-12-29T09:42:48.777Z)
- `src/daemon/steps/__tests__/step-lookup-messages.test.ts` — **insrc-build** (2026-12-29T09:42:48.777Z)
- `src/daemon/steps/analyze-step/phases/bundle.ts` — **insrc-build** (2026-12-29T09:42:48.777Z)
- `src/daemon/steps/analyze-step/phases/narrow.ts` — **insrc-build** (2026-12-29T09:42:48.777Z)
- `src/daemon/steps/analyze-step/phases/plan.ts` — **insrc-build** (2026-12-29T09:42:48.777Z)
- `src/daemon/steps/analyze-step/state.ts` — **insrc-build** (2026-12-29T09:42:48.777Z)
- `src/daemon/steps/step-lookup-messages.ts` — **insrc-build** (2026-12-29T09:42:48.777Z)
- `src/daemon/steps/workflow-step/__tests__/state-store.test.ts` — **insrc-build** (2026-12-29T09:42:48.777Z)
- `src/daemon/steps/workflow-step/state.ts` — **insrc-build** (2026-12-29T09:42:48.777Z)
- `src/mcp/__tests__/mcp-process-e2e.test.ts` — **insrc-build** (2026-12-29T09:42:48.777Z)
- `src/daemon/main.ts` — **insrc-build** (2026-12-29T09:42:48.777Z)
- `src/daemon/steps/__tests__/analyze-step-restart.test.ts` — **insrc-build** (2026-12-29T09:42:48.777Z)
- `src/daemon/steps/__tests__/workflow-step-restart.test.ts` — **insrc-build** (2026-12-29T09:42:48.777Z)
- `docs/epics/close-workflow-lifecycle-approval-gaps-E20261222e1bfe4a4/S005/evidence/t6-smoke.md` — **insrc-build** (2026-12-29T09:42:48.777Z)
