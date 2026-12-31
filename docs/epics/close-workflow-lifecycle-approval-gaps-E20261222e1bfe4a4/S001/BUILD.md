<!-- insrc:artifact BUILD-e1bfe4a4e63b6e95-s1 -->

# Build (plan-driven) — Story s1

**Standalone:** no  ·  **Created:** 2026-12-22T18:53:07.095Z  ·  **Updated:** 2026-12-23T06:48:41.408Z

**Commit:** d4b560824

## Summary

Story s1 adds insrc_workflow_end (withdraw with a reason, or supersede naming the replacement), approve with defer for a single ISSUE, and insrc_workflow_resume, each bound to the head fingerprint insrc_present returns; the insrc_workflow_step description no longer names removed CLI commands. Live smoke on a throwaway repo: defer, listed deferred, resume returned the nextCall, a second resume refused. Three records ended after insrc_present and one combined in-chat yes naming B, C and D (not one confirmation per record); ISSUE-467db7a3ef5e87a1 stays open by the user's decision. Known limits accepted by the user: the store can still journal a late head-changed write (ISSUE-60749d5c012580e7, t1 and t4); t4 also edited lifecycle-service.ts and docs/daemon.md; t7 fixed a bare-id defect in src/mcp/server.ts.

## Tasks validated

- ✗ `t1`
- ✓ `t2`
- ✓ `t3`
- ✗ `t4`
- ✓ `t5`
- ✓ `t6`
- ✗ `t7`

**Tests:** [TESTS.md](TESTS.md) — what the gate ran for each Task, and what each test case did.

## Changes

- `src/workflow/artifact-core/__tests__/lifecycle-correct.test.ts` — **insrc-build** (2026-12-23T06:48:41.408Z)
- `src/workflow/artifact-core/__tests__/lifecycle-resignoff.test.ts` — **insrc-build** (2026-12-23T06:48:41.408Z)
- `src/workflow/artifact-core/__tests__/lifecycle-table.test.ts` — **insrc-build** (2026-12-23T06:48:41.408Z)
- `src/workflow/artifact-core/__tests__/lifecycle-transition.test.ts` — **insrc-build** (2026-12-23T06:48:41.408Z)
- `src/workflow/artifact-core/decode.ts` — **insrc-build** (2026-12-23T06:48:41.408Z)
- `src/workflow/artifact-core/history.ts` — **insrc-build** (2026-12-23T06:48:41.408Z)
- `src/workflow/artifact-core/lifecycle-service.ts` — **insrc-build** (2026-12-23T06:48:41.408Z)
- `src/workflow/artifact-core/lifecycle.ts` — **insrc-build** (2026-12-23T06:48:41.408Z)
- `src/workflow/artifact-core/types.ts` — **insrc-build** (2026-12-23T06:48:41.408Z)
- `src/workflow/artifact-core/store.ts` — **insrc-build** (2026-12-23T06:48:41.408Z)
- `src/mcp/__tests__/present-dispatch.test.ts` — **insrc-build** (2026-12-23T06:48:41.408Z)
- `src/mcp/server.ts` — **insrc-build** (2026-12-23T06:48:41.408Z)
- `src/workflow/__tests__/pending.test.ts` — **insrc-build** (2026-12-23T06:48:41.408Z)
- `src/workflow/artifact-core/approval-view.ts` — **insrc-build** (2026-12-23T06:48:41.408Z)
- `src/workflow/pending.ts` — **insrc-build** (2026-12-23T06:48:41.408Z)
- `src/daemon/__tests__/workflow-approve-pipeline.test.ts` — **insrc-build** (2026-12-23T06:48:41.408Z)
- `src/daemon/workflow-approve.ts` — **insrc-build** (2026-12-23T06:48:41.408Z)
- `src/workflow/bugfix/__tests__/bugfix-mount.test.ts` — **insrc-build** (2026-12-23T06:48:41.408Z)
- `src/workflow/bugfix/mount.ts` — **insrc-build** (2026-12-23T06:48:41.408Z)
- `src/workflow/gates.ts` — **insrc-build** (2026-12-23T06:48:41.408Z)
- `docs/daemon.md` — **insrc-build** (2026-12-23T06:48:41.408Z)
- `src/daemon/__tests__/handler-runtime.test.ts` — **insrc-build** (2026-12-23T06:48:41.408Z)
- `src/daemon/__tests__/repo-gate-dispatch.test.ts` — **insrc-build** (2026-12-23T06:48:41.408Z)
- `src/daemon/__tests__/workflow-end.test.ts` — **insrc-build** (2026-12-23T06:48:41.408Z)
- `src/daemon/handler-runtime.ts` — **insrc-build** (2026-12-23T06:48:41.408Z)
- `src/daemon/repo-call-audit.ts` — **insrc-build** (2026-12-23T06:48:41.408Z)
- `src/daemon/threads/method-class.ts` — **insrc-build** (2026-12-23T06:48:41.408Z)
- `src/daemon/workflow-end.ts` — **insrc-build** (2026-12-23T06:48:41.408Z)
- `src/mcp/__tests__/fixtures/tool-surface.golden.json` — **insrc-build** (2026-12-23T06:48:41.408Z)
- `src/mcp/__tests__/forward-step.test.ts` — **insrc-build** (2026-12-23T06:48:41.408Z)
- `src/mcp/__tests__/present-steering.test.ts` — **insrc-build** (2026-12-23T06:48:41.408Z)
- `src/mcp/__tests__/schema-registry.test.ts` — **insrc-build** (2026-12-23T06:48:41.408Z)
- `src/mcp/__tests__/workflow-end-dispatch.test.ts` — **insrc-build** (2026-12-23T06:48:41.408Z)
- `src/mcp/daemon-stream.ts` — **insrc-build** (2026-12-23T06:48:41.408Z)
- `src/prompts/steering-block.md` — **insrc-build** (2026-12-23T06:48:41.408Z)
- `.insrc/artifacts/TASKS-e1bfe4a4e63b6e95-s1.log.jsonl` — **insrc-build** (2026-12-23T06:48:41.408Z)
- `.insrc/artifacts/ISSUE-7fa297efd4bd1c59.json` — **insrc-build** (2026-12-23T06:48:41.408Z)
- `.insrc/artifacts/ISSUE-7fa297efd4bd1c59.log.jsonl` — **insrc-build** (2026-12-23T06:48:41.408Z)
- `.insrc/artifacts/ISSUE-9bf89afcc1bf58b1.json` — **insrc-build** (2026-12-23T06:48:41.408Z)
- `.insrc/artifacts/ISSUE-9bf89afcc1bf58b1.log.jsonl` — **insrc-build** (2026-12-23T06:48:41.408Z)
- `.insrc/artifacts/ISSUE-eec7696bfe221265.json` — **insrc-build** (2026-12-23T06:48:41.408Z)
- `.insrc/artifacts/ISSUE-eec7696bfe221265.log.jsonl` — **insrc-build** (2026-12-23T06:48:41.408Z)
- `docs/epics/close-workflow-lifecycle-approval-gaps-E20261222e1bfe4a4/S001/evidence/t7-smoke.md` — **insrc-build** (2026-12-23T06:48:41.408Z)
- `AGENTS.md` — **insrc-build** (2026-12-23T06:48:41.408Z)
- `CLAUDE.md` — **insrc-build** (2026-12-23T06:48:41.408Z)
