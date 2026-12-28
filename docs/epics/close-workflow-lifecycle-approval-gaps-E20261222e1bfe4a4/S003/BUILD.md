<!-- insrc:artifact BUILD-e1bfe4a4e63b6e95-s3 -->

# Build (plan-driven) — Story s3

**Standalone:** no  ·  **Created:** 2026-12-28T05:29:56.615Z  ·  **Updated:** 2026-12-28T06:41:22.812Z

**Commit:** 3db51fdc7

## Tasks validated

- ✓ `t1`
- ✓ `t2`
- ✓ `t3`
- ✓ `t4`
- ✓ `t5`
- ✗ `t6`

**Tests:** [TESTS.md](TESTS.md) — what the gate ran for each Task, and what each test case did.

## Changes

- `src/workflow/artifact-core/__tests__/lifecycle-service.test.ts` — **insrc-build** (2026-12-28T06:41:22.812Z)
- `src/workflow/artifact-core/__tests__/lifecycle-table.test.ts` — **insrc-build** (2026-12-28T06:41:22.812Z)
- `src/workflow/artifact-core/__tests__/lifecycle.test.ts` — **insrc-build** (2026-12-28T06:41:22.812Z)
- `src/workflow/artifact-core/lifecycle-service.ts` — **insrc-build** (2026-12-28T06:41:22.812Z)
- `src/workflow/artifact-core/lifecycle.ts` — **insrc-build** (2026-12-28T06:41:22.812Z)
- `src/cli/services/workflow.ts` — **insrc-build** (2026-12-28T06:41:22.812Z)
- `src/daemon/__tests__/drift-on-approve.test.ts` — **insrc-build** (2026-12-28T06:41:22.812Z)
- `src/daemon/approve-pipeline.ts` — **insrc-build** (2026-12-28T06:41:22.812Z)
- `src/workflow/amendments/__tests__/drift-targets.test.ts` — **insrc-build** (2026-12-28T06:41:22.812Z)
- `src/workflow/amendments/drift-targets.ts` — **insrc-build** (2026-12-28T06:41:22.812Z)
- `src/workflow/amendments/store.ts` — **insrc-build** (2026-12-28T06:41:22.812Z)
- `src/workflow/amendments/types.ts` — **insrc-build** (2026-12-28T06:41:22.812Z)
- `src/workflow/artifact-core/decode.ts` — **insrc-build** (2026-12-28T06:41:22.812Z)
- `src/workflow/artifact-core/types.ts` — **insrc-build** (2026-12-28T06:41:22.812Z)
- `src/workflow/gates.ts` — **insrc-build** (2026-12-28T06:41:22.812Z)
- `src/cli/__tests__/approve-amendment-pipeline.test.ts` — **insrc-build** (2026-12-28T06:41:22.812Z)
- `src/cli/panes/WorkflowsPane.tsx` — **insrc-build** (2026-12-28T06:41:22.812Z)
- `.insrc/artifacts/TASKS-e1bfe4a4e63b6e95-s3.log.jsonl` — **insrc-build** (2026-12-28T06:41:22.812Z)
- `src/daemon/steps/workflow-step/__tests__/amendments-e2e.test.ts` — **insrc-build** (2026-12-28T06:41:22.812Z)
- `src/workflow/__tests__/gates-stale.test.ts` — **insrc-build** (2026-12-28T06:41:22.812Z)
- `src/workflow/__tests__/helpers/stale-epic.ts` — **insrc-build** (2026-12-28T06:41:22.812Z)
- `src/workflow/amendments/__tests__/effective-and-staleness.test.ts` — **insrc-build** (2026-12-28T06:41:22.812Z)
- `src/workflow/amendments/__tests__/staleness.test.ts` — **insrc-build** (2026-12-28T06:41:22.812Z)
- `src/workflow/amendments/staleness.ts` — **insrc-build** (2026-12-28T06:41:22.812Z)
- `src/workflow/chain.ts` — **insrc-build** (2026-12-28T06:41:22.812Z)
- `src/daemon/steps/build-step/__tests__/design-deviations.test.ts` — **insrc-build** (2026-12-28T06:41:22.812Z)
- `src/daemon/steps/build-step/phases/validate.ts` — **insrc-build** (2026-12-28T06:41:22.812Z)
- `src/daemon/steps/build-step/types.ts` — **insrc-build** (2026-12-28T06:41:22.812Z)
- `src/mcp/__tests__/fixtures/tool-surface.golden.json` — **insrc-build** (2026-12-28T06:41:22.812Z)
- `src/mcp/server.ts` — **insrc-build** (2026-12-28T06:41:22.812Z)
- `src/workflow/runners/build/standalone-record.ts` — **insrc-build** (2026-12-28T06:41:22.812Z)
- `src/mcp/__tests__/build-step-deviations-schema.test.ts` — **insrc-build** (2026-12-28T06:41:22.812Z)
- `src/workflow/artifacts/issue.ts` — **insrc-build** (2026-12-28T06:41:22.812Z)
- `src/workflow/orchestrator.ts` — **insrc-build** (2026-12-28T06:41:22.812Z)
- `src/workflow/runners/issue/index.ts` — **insrc-build** (2026-12-28T06:41:22.812Z)
- `src/workflow/runners/issue/schemas.ts` — **insrc-build** (2026-12-28T06:41:22.812Z)
- `src/workflow/__tests__/issue-artifact.test.ts` — **insrc-build** (2026-12-28T06:41:22.812Z)
- `docs/daemon.md` — **insrc-build** (2026-12-28T06:41:22.812Z)
- `src/daemon/__tests__/handler-runtime.test.ts` — **insrc-build** (2026-12-28T06:41:22.812Z)
- `src/daemon/__tests__/repo-gate-dispatch.test.ts` — **insrc-build** (2026-12-28T06:41:22.812Z)
- `src/daemon/__tests__/workflow-ack-drift.test.ts` — **insrc-build** (2026-12-28T06:41:22.812Z)
- `src/daemon/handler-runtime.ts` — **insrc-build** (2026-12-28T06:41:22.812Z)
- `src/daemon/repo-call-audit.ts` — **insrc-build** (2026-12-28T06:41:22.812Z)
- `src/daemon/threads/method-class.ts` — **insrc-build** (2026-12-28T06:41:22.812Z)
- `src/daemon/workflow-ack-drift.ts` — **insrc-build** (2026-12-28T06:41:22.812Z)
