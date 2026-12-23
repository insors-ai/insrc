<!-- insrc:artifact BUILD-e1bfe4a4e63b6e95-s1 -->

# Build (plan-driven) — Story s1

**Standalone:** no  ·  **Created:** 2026-12-22T18:53:07.095Z  ·  **Updated:** 2026-12-23T05:45:53.311Z

**Commit:** 36842f614

## Summary

Daemon rebuilt at 6d974b97d (v2 merged with origin/v2 and pushed) and restarted; the insrc MCP server reconnected. Earlier starts died from inotify exhaustion plus a watcher-addon segfault, now tracked as ISSUE-8839c82c6acf437e; the user raised fs.inotify.max_user_watches. Smoke on a throwaway registered repo: approve with defer, listed deferred, resume returned the nextCall, second resume refused not-deferred. Three records ended, one at a time, after insrc_present and the user's explicit yes naming each (B, C, D); the fourth, ISSUE-467db7a3ef5e87a1, was presented but the user chose to keep it open because another session still relies on it as a live defect, so that acceptance check holds for the three the user confirmed and the fourth is a recorded user decision, not a failure to end it. The live run found a real defect, fixed in this Task: a bare artifact id was refused by the daemon's repo gate (it treats artifactPath as a path in the repo); the MCP tools now send a bare id as <repo>/.insrc/artifacts/<id>.json; workflow-end-dispatch.test.ts updated and passing; tool descriptions unchanged, golden still matches.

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

- `src/workflow/artifact-core/__tests__/lifecycle-correct.test.ts` — **insrc-build** (2026-12-23T05:45:53.311Z)
- `src/workflow/artifact-core/__tests__/lifecycle-resignoff.test.ts` — **insrc-build** (2026-12-23T05:45:53.311Z)
- `src/workflow/artifact-core/__tests__/lifecycle-table.test.ts` — **insrc-build** (2026-12-23T05:45:53.311Z)
- `src/workflow/artifact-core/__tests__/lifecycle-transition.test.ts` — **insrc-build** (2026-12-23T05:45:53.311Z)
- `src/workflow/artifact-core/decode.ts` — **insrc-build** (2026-12-23T05:45:53.311Z)
- `src/workflow/artifact-core/history.ts` — **insrc-build** (2026-12-23T05:45:53.311Z)
- `src/workflow/artifact-core/lifecycle-service.ts` — **insrc-build** (2026-12-23T05:45:53.311Z)
- `src/workflow/artifact-core/lifecycle.ts` — **insrc-build** (2026-12-23T05:45:53.311Z)
- `src/workflow/artifact-core/types.ts` — **insrc-build** (2026-12-23T05:45:53.311Z)
- `src/workflow/artifact-core/store.ts` — **insrc-build** (2026-12-23T05:45:53.311Z)
- `src/mcp/__tests__/present-dispatch.test.ts` — **insrc-build** (2026-12-23T05:45:53.311Z)
- `src/mcp/server.ts` — **insrc-build** (2026-12-23T05:45:53.311Z)
- `src/workflow/__tests__/pending.test.ts` — **insrc-build** (2026-12-23T05:45:53.311Z)
- `src/workflow/artifact-core/approval-view.ts` — **insrc-build** (2026-12-23T05:45:53.311Z)
- `src/workflow/pending.ts` — **insrc-build** (2026-12-23T05:45:53.311Z)
- `src/daemon/__tests__/workflow-approve-pipeline.test.ts` — **insrc-build** (2026-12-23T05:45:53.311Z)
- `src/daemon/workflow-approve.ts` — **insrc-build** (2026-12-23T05:45:53.311Z)
- `src/workflow/bugfix/__tests__/bugfix-mount.test.ts` — **insrc-build** (2026-12-23T05:45:53.311Z)
- `src/workflow/bugfix/mount.ts` — **insrc-build** (2026-12-23T05:45:53.311Z)
- `src/workflow/gates.ts` — **insrc-build** (2026-12-23T05:45:53.311Z)
- `docs/daemon.md` — **insrc-build** (2026-12-23T05:45:53.311Z)
- `src/daemon/__tests__/handler-runtime.test.ts` — **insrc-build** (2026-12-23T05:45:53.311Z)
- `src/daemon/__tests__/repo-gate-dispatch.test.ts` — **insrc-build** (2026-12-23T05:45:53.311Z)
- `src/daemon/__tests__/workflow-end.test.ts` — **insrc-build** (2026-12-23T05:45:53.311Z)
- `src/daemon/handler-runtime.ts` — **insrc-build** (2026-12-23T05:45:53.311Z)
- `src/daemon/repo-call-audit.ts` — **insrc-build** (2026-12-23T05:45:53.311Z)
- `src/daemon/threads/method-class.ts` — **insrc-build** (2026-12-23T05:45:53.311Z)
- `src/daemon/workflow-end.ts` — **insrc-build** (2026-12-23T05:45:53.311Z)
- `src/mcp/__tests__/fixtures/tool-surface.golden.json` — **insrc-build** (2026-12-23T05:45:53.311Z)
- `src/mcp/__tests__/forward-step.test.ts` — **insrc-build** (2026-12-23T05:45:53.311Z)
- `src/mcp/__tests__/present-steering.test.ts` — **insrc-build** (2026-12-23T05:45:53.311Z)
- `src/mcp/__tests__/schema-registry.test.ts` — **insrc-build** (2026-12-23T05:45:53.311Z)
- `src/mcp/__tests__/workflow-end-dispatch.test.ts` — **insrc-build** (2026-12-23T05:45:53.311Z)
- `src/mcp/daemon-stream.ts` — **insrc-build** (2026-12-23T05:45:53.311Z)
- `src/prompts/steering-block.md` — **insrc-build** (2026-12-23T05:45:53.311Z)
- `.insrc/artifacts/TASKS-e1bfe4a4e63b6e95-s1.log.jsonl` — **insrc-build** (2026-12-23T05:45:53.311Z)
- `.insrc/artifacts/ISSUE-7fa297efd4bd1c59.json` — **insrc-build** (2026-12-23T05:45:53.311Z)
- `.insrc/artifacts/ISSUE-7fa297efd4bd1c59.log.jsonl` — **insrc-build** (2026-12-23T05:45:53.311Z)
- `.insrc/artifacts/ISSUE-9bf89afcc1bf58b1.json` — **insrc-build** (2026-12-23T05:45:53.311Z)
- `.insrc/artifacts/ISSUE-9bf89afcc1bf58b1.log.jsonl` — **insrc-build** (2026-12-23T05:45:53.311Z)
- `.insrc/artifacts/ISSUE-eec7696bfe221265.json` — **insrc-build** (2026-12-23T05:45:53.311Z)
- `.insrc/artifacts/ISSUE-eec7696bfe221265.log.jsonl` — **insrc-build** (2026-12-23T05:45:53.311Z)
- `docs/epics/close-workflow-lifecycle-approval-gaps-E20261222e1bfe4a4/S001/evidence/t7-smoke.md` — **insrc-build** (2026-12-23T05:45:53.311Z)
