<!-- insrc:artifact BUILD-e1bfe4a4e63b6e95-s3 -->

# Build (plan-driven) — Story s3

**Standalone:** no  ·  **Created:** 2026-12-28T05:29:56.615Z  ·  **Updated:** 2026-12-28T13:50:09.514Z

**Commit:** bc65c3727

## Summary

Epic impact: s3 consumes s1's confirmation binding (sc1): insrc_workflow_ack_drift follows s1's workflow.end handler pattern and refuses confirmation-required / head-changed, re-checked under the record's lock (s1's known store limit ISSUE-60749d5c012580e7 applies). It builds on s2's workflow.revise, which is the 'updated' path that now clears a drift flag, and on s2's workflow.revisionPresentable, which insrc_present extends with a drift map and an acknowledge-only listing for completed records; s2's approval check-in now also commits the records an approval flags.

Story s3 replaces whole-epic hash staleness with targeted drift flags. Approving an amendment flags only the LLDs of Stories that own or use the changed contract; approving a BUILD flags the design records its designDeviations name; approving a bugfix's BUILD flags the records its ISSUE's designImpact names. Flags are reported in the pending list, the review content and insrc_present, and clear either by updating the record (resolution 'updated') or through the new insrc_workflow_ack_drift tool with the user's reason. mark-stale and ack-stale now also work on completed records; amendments approved before this ships keep the old hash comparison. The live check on a throwaway repo confirmed each amendment flagged only its own LLD, and that acknowledging and revising each cleared a flag with the right record.

## Tasks validated

- ✗ `t1`
- ✓ `t2`
- ✓ `t3`
- ✓ `t4`
- ✓ `t5`
- ✗ `t6`
- ✗ `t7`
- ✓ `t8`

**Tests:** [TESTS.md](TESTS.md) — what the gate ran for each Task, and what each test case did.

## Changes

- `src/workflow/artifact-core/__tests__/lifecycle-service.test.ts` — **insrc-build** (2026-12-28T13:50:09.514Z)
- `src/workflow/artifact-core/__tests__/lifecycle-table.test.ts` — **insrc-build** (2026-12-28T13:50:09.514Z)
- `src/workflow/artifact-core/__tests__/lifecycle.test.ts` — **insrc-build** (2026-12-28T13:50:09.514Z)
- `src/workflow/artifact-core/lifecycle-service.ts` — **insrc-build** (2026-12-28T13:50:09.514Z)
- `src/workflow/artifact-core/lifecycle.ts` — **insrc-build** (2026-12-28T13:50:09.514Z)
- `src/cli/services/workflow.ts` — **insrc-build** (2026-12-28T13:50:09.514Z)
- `src/daemon/__tests__/drift-on-approve.test.ts` — **insrc-build** (2026-12-28T13:50:09.514Z)
- `src/daemon/approve-pipeline.ts` — **insrc-build** (2026-12-28T13:50:09.514Z)
- `src/workflow/amendments/__tests__/drift-targets.test.ts` — **insrc-build** (2026-12-28T13:50:09.514Z)
- `src/workflow/amendments/drift-targets.ts` — **insrc-build** (2026-12-28T13:50:09.514Z)
- `src/workflow/amendments/store.ts` — **insrc-build** (2026-12-28T13:50:09.514Z)
- `src/workflow/amendments/types.ts` — **insrc-build** (2026-12-28T13:50:09.514Z)
- `src/workflow/artifact-core/decode.ts` — **insrc-build** (2026-12-28T13:50:09.514Z)
- `src/workflow/artifact-core/types.ts` — **insrc-build** (2026-12-28T13:50:09.514Z)
- `src/workflow/gates.ts` — **insrc-build** (2026-12-28T13:50:09.514Z)
- `src/cli/__tests__/approve-amendment-pipeline.test.ts` — **insrc-build** (2026-12-28T13:50:09.514Z)
- `src/cli/panes/WorkflowsPane.tsx` — **insrc-build** (2026-12-28T13:50:09.514Z)
- `.insrc/artifacts/TASKS-e1bfe4a4e63b6e95-s3.log.jsonl` — **insrc-build** (2026-12-28T13:50:09.514Z)
- `src/daemon/steps/workflow-step/__tests__/amendments-e2e.test.ts` — **insrc-build** (2026-12-28T13:50:09.514Z)
- `src/workflow/__tests__/gates-stale.test.ts` — **insrc-build** (2026-12-28T13:50:09.514Z)
- `src/workflow/__tests__/helpers/stale-epic.ts` — **insrc-build** (2026-12-28T13:50:09.514Z)
- `src/workflow/amendments/__tests__/effective-and-staleness.test.ts` — **insrc-build** (2026-12-28T13:50:09.514Z)
- `src/workflow/amendments/__tests__/staleness.test.ts` — **insrc-build** (2026-12-28T13:50:09.514Z)
- `src/workflow/amendments/staleness.ts` — **insrc-build** (2026-12-28T13:50:09.514Z)
- `src/workflow/chain.ts` — **insrc-build** (2026-12-28T13:50:09.514Z)
- `src/daemon/steps/build-step/__tests__/design-deviations.test.ts` — **insrc-build** (2026-12-28T13:50:09.514Z)
- `src/daemon/steps/build-step/phases/validate.ts` — **insrc-build** (2026-12-28T13:50:09.514Z)
- `src/daemon/steps/build-step/types.ts` — **insrc-build** (2026-12-28T13:50:09.514Z)
- `src/mcp/__tests__/fixtures/tool-surface.golden.json` — **insrc-build** (2026-12-28T13:50:09.514Z)
- `src/mcp/server.ts` — **insrc-build** (2026-12-28T13:50:09.514Z)
- `src/workflow/runners/build/standalone-record.ts` — **insrc-build** (2026-12-28T13:50:09.514Z)
- `src/mcp/__tests__/build-step-deviations-schema.test.ts` — **insrc-build** (2026-12-28T13:50:09.514Z)
- `src/workflow/artifacts/issue.ts` — **insrc-build** (2026-12-28T13:50:09.514Z)
- `src/workflow/orchestrator.ts` — **insrc-build** (2026-12-28T13:50:09.514Z)
- `src/workflow/runners/issue/index.ts` — **insrc-build** (2026-12-28T13:50:09.514Z)
- `src/workflow/runners/issue/schemas.ts` — **insrc-build** (2026-12-28T13:50:09.514Z)
- `src/workflow/__tests__/issue-artifact.test.ts` — **insrc-build** (2026-12-28T13:50:09.514Z)
- `docs/daemon.md` — **insrc-build** (2026-12-28T13:50:09.514Z)
- `src/daemon/__tests__/handler-runtime.test.ts` — **insrc-build** (2026-12-28T13:50:09.514Z)
- `src/daemon/__tests__/repo-gate-dispatch.test.ts` — **insrc-build** (2026-12-28T13:50:09.514Z)
- `src/daemon/__tests__/workflow-ack-drift.test.ts` — **insrc-build** (2026-12-28T13:50:09.514Z)
- `src/daemon/handler-runtime.ts` — **insrc-build** (2026-12-28T13:50:09.514Z)
- `src/daemon/repo-call-audit.ts` — **insrc-build** (2026-12-28T13:50:09.514Z)
- `src/daemon/threads/method-class.ts` — **insrc-build** (2026-12-28T13:50:09.514Z)
- `src/daemon/workflow-ack-drift.ts` — **insrc-build** (2026-12-28T13:50:09.514Z)
- `AGENTS.md` — **insrc-build** (2026-12-28T13:50:09.514Z)
- `CLAUDE.md` — **insrc-build** (2026-12-28T13:50:09.514Z)
- `src/daemon/workflow-revise.ts` — **insrc-build** (2026-12-28T13:50:09.514Z)
- `src/mcp/__tests__/forward-step.test.ts` — **insrc-build** (2026-12-28T13:50:09.514Z)
- `src/mcp/__tests__/present-dispatch.test.ts` — **insrc-build** (2026-12-28T13:50:09.514Z)
- `src/mcp/__tests__/schema-registry.test.ts` — **insrc-build** (2026-12-28T13:50:09.514Z)
- `src/mcp/daemon-stream.ts` — **insrc-build** (2026-12-28T13:50:09.514Z)
- `src/prompts/steering-block.md` — **insrc-build** (2026-12-28T13:50:09.514Z)
- `src/workflow/__tests__/artifact-content.test.ts` — **insrc-build** (2026-12-28T13:50:09.514Z)
- `src/workflow/__tests__/pending.test.ts` — **insrc-build** (2026-12-28T13:50:09.514Z)
- `src/workflow/artifact-content.ts` — **insrc-build** (2026-12-28T13:50:09.514Z)
- `src/workflow/pending.ts` — **insrc-build** (2026-12-28T13:50:09.514Z)
- `src/daemon/__tests__/workflow-correct-fixtures.test.ts` — **insrc-build** (2026-12-28T13:50:09.514Z)
- `src/daemon/workflow-correct.ts` — **insrc-build** (2026-12-28T13:50:09.514Z)
- `src/mcp/__tests__/present-steering.test.ts` — **insrc-build** (2026-12-28T13:50:09.514Z)
- `docs/epics/close-workflow-lifecycle-approval-gaps-E20261222e1bfe4a4/S003/evidence/t8-smoke.md` — **insrc-build** (2026-12-28T13:50:09.514Z)
