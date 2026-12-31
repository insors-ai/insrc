<!-- insrc:artifact BUILD-e1bfe4a4e63b6e95-s7 -->

# Build (plan-driven) — Story s7

**Standalone:** no  ·  **Created:** 2026-12-30T15:18:21.941Z  ·  **Updated:** 2026-12-30T15:46:23.750Z

**Commit:** 828bee836

## Summary

Epic impact: covers s1, s2, s3, s4, s5 and s6. s7 changes only the build validate judge: s1's end and defer paths, s2's approval surfaces and check-in, s3's drift flagging (s7 records one design deviation on its own LLD through it), s4's converter, s5's step-state store and s6's definition notes are untouched and keep working; the implement prompt s6 changed is unchanged.

s7 lets the validate judge set aside an acceptance check that names the Story's BUILD presentation or a person's approval (deferredTo 'story-approval'); the daemon computes passed itself, accepts a deferral only for one of the Task's own approval-worded checks, refuses any other, and lists accepted deferrals as deferredChecks on the verdict and task round. Both judge prompts gained a Task boundary section. Live on the installed daemon, the real judge deferred t3's two approval checks and the daemon accepted them (evidence t3-smoke.md).

## Tasks validated

- ✗ `t1`
- ✗ `t2`
- ✗ `t3`

**Tests:** [TESTS.md](TESTS.md) — what the gate ran for each Task, and what each test case did.

## Changes

- `src/daemon/steps/build-step/__tests__/validate-deferred-checks.test.ts` — **insrc-build** (2026-12-30T15:46:23.750Z)
- `src/daemon/steps/build-step/phases/validate.ts` — **insrc-build** (2026-12-30T15:46:23.750Z)
- `src/daemon/steps/build-step/__tests__/render.test.ts` — **insrc-build** (2026-12-30T15:46:23.750Z)
- `src/daemon/steps/build-step/render.ts` — **insrc-build** (2026-12-30T15:46:23.750Z)
- `src/prompts/build/validate-task.md` — **insrc-build** (2026-12-30T15:46:23.750Z)
- `.insrc/artifacts/TASKS-e1bfe4a4e63b6e95-s7.log.jsonl` — **insrc-build** (2026-12-30T15:46:23.750Z)
- `docs/epics/close-workflow-lifecycle-approval-gaps-E20261222e1bfe4a4/S007/evidence/t3-smoke.md` — **insrc-build** (2026-12-30T15:46:23.750Z)
