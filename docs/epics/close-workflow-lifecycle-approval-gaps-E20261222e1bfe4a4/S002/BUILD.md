<!-- insrc:artifact BUILD-e1bfe4a4e63b6e95-s2 -->

# Build (plan-driven) — Story s2

**Standalone:** no  ·  **Created:** 2026-12-23T08:29:19.375Z  ·  **Updated:** 2026-12-28T05:05:57.615Z

**Commit:** ae7dd9f05

## Summary

Epic impact: s1 analysed. The live check used s1's confirmation binding unchanged: revise bound to the fingerprint insrc_present returned. On a throwaway repo holding a copy of a withheld later-Story BUILD, the user saw the withhold reason in the VS Code pane and approved with a reason, which the approval and change log record. The check found insrc_present gave no fingerprint for an approved record; b76289c7c adds workflow.revisionPresentable and insrc_present's revisable answer, and an approved throwaway DEF was then revised back to draft at revision 2. The gate's finding that a name like `constructor` matched an inherited object member is fixed in ae7dd9f05 (prototype-free maps, Object.hasOwn, with a test). The approval check-in was not exercised live: the throwaway has no GitHub tracker with commitArtifacts, and enabling one would push to GitHub; t3's unit tests cover it. Evidence in S002/evidence/t8-smoke.md.

## Tasks validated

- ✓ `t1`
- ✗ `t2`
- ✗ `t3`
- ✗ `t4`
- ✓ `t5`
- ✗ `t6`
- ✗ `t7`
- ✗ `t8`

**Tests:** [TESTS.md](TESTS.md) — what the gate ran for each Task, and what each test case did.

## Changes

- `src/workflow/__tests__/review-decision.test.ts` — **insrc-build** (2026-12-28T05:05:57.615Z)
- `src/workflow/review-decision.ts` — **insrc-build** (2026-12-28T05:05:57.615Z)
- `src/workflow/__tests__/artifact-content.test.ts` — **insrc-build** (2026-12-28T05:05:57.615Z)
- `src/workflow/artifact-content.ts` — **insrc-build** (2026-12-28T05:05:57.615Z)
- `src/daemon/__tests__/approve-pipeline.test.ts` — **insrc-build** (2026-12-28T05:05:57.615Z)
- `src/daemon/approve-pipeline.ts` — **insrc-build** (2026-12-28T05:05:57.615Z)
- `src/workflow/tracker/attach-unit.ts` — **insrc-build** (2026-12-28T05:05:57.615Z)
- `docs/daemon.md` — **insrc-build** (2026-12-28T05:05:57.615Z)
- `src/daemon/__tests__/handler-runtime.test.ts` — **insrc-build** (2026-12-28T05:05:57.615Z)
- `src/daemon/__tests__/repo-gate-dispatch.test.ts` — **insrc-build** (2026-12-28T05:05:57.615Z)
- `src/daemon/__tests__/workflow-revise.test.ts` — **insrc-build** (2026-12-28T05:05:57.615Z)
- `src/daemon/handler-runtime.ts` — **insrc-build** (2026-12-28T05:05:57.615Z)
- `src/daemon/repo-call-audit.ts` — **insrc-build** (2026-12-28T05:05:57.615Z)
- `src/daemon/threads/method-class.ts` — **insrc-build** (2026-12-28T05:05:57.615Z)
- `src/daemon/workflow-revise.ts` — **insrc-build** (2026-12-28T05:05:57.615Z)
- `src/workflow/artifact-core/lifecycle-service.ts` — **insrc-build** (2026-12-28T05:05:57.615Z)
- `AGENTS.md` — **insrc-build** (2026-12-28T05:05:57.615Z)
- `CLAUDE.md` — **insrc-build** (2026-12-28T05:05:57.615Z)
- `src/mcp/__tests__/fixtures/tool-surface.golden.json` — **insrc-build** (2026-12-28T05:05:57.615Z)
- `src/mcp/__tests__/forward-step.test.ts` — **insrc-build** (2026-12-28T05:05:57.615Z)
- `src/mcp/__tests__/present-steering.test.ts` — **insrc-build** (2026-12-28T05:05:57.615Z)
- `src/mcp/__tests__/schema-registry.test.ts` — **insrc-build** (2026-12-28T05:05:57.615Z)
- `src/mcp/__tests__/workflow-end-dispatch.test.ts` — **insrc-build** (2026-12-28T05:05:57.615Z)
- `src/mcp/daemon-stream.ts` — **insrc-build** (2026-12-28T05:05:57.615Z)
- `src/mcp/server.ts` — **insrc-build** (2026-12-28T05:05:57.615Z)
- `src/prompts/steering-block.md` — **insrc-build** (2026-12-28T05:05:57.615Z)
- `vscode-plugin/src/chat/__tests__/docs-review-client.test.ts` — **insrc-build** (2026-12-28T05:05:57.615Z)
- `vscode-plugin/src/chat/__tests__/docs-review-decision.test.ts` — **insrc-build** (2026-12-28T05:05:57.615Z)
- `vscode-plugin/src/chat/__tests__/docs-review-panel-presented.test.ts` — **insrc-build** (2026-12-28T05:05:57.615Z)
- `vscode-plugin/src/chat/__tests__/docs-review-panel.test.ts` — **insrc-build** (2026-12-28T05:05:57.615Z)
- `vscode-plugin/src/chat/docs-review-client.ts` — **insrc-build** (2026-12-28T05:05:57.615Z)
- `vscode-plugin/src/chat/docs-review-panel.ts` — **insrc-build** (2026-12-28T05:05:57.615Z)
- `vscode-plugin/src/chat/protocol.ts` — **insrc-build** (2026-12-28T05:05:57.615Z)
- `jetbrains-plugin/__tests__/approve-override-gradle.test.ts` — **insrc-build** (2026-12-28T05:05:57.615Z)
- `jetbrains-plugin/src/main/kotlin/ai/insors/insrc/jetbrains/daemon/DaemonGateway.kt` — **insrc-build** (2026-12-28T05:05:57.615Z)
- `jetbrains-plugin/src/main/kotlin/ai/insors/insrc/jetbrains/review/ApproveDecision.kt` — **insrc-build** (2026-12-28T05:05:57.615Z)
- `jetbrains-plugin/src/main/kotlin/ai/insors/insrc/jetbrains/review/ArtifactContentPane.kt` — **insrc-build** (2026-12-28T05:05:57.615Z)
- `jetbrains-plugin/src/test/kotlin/ai/insors/insrc/jetbrains/review/ApproveTest.kt` — **insrc-build** (2026-12-28T05:05:57.615Z)
- `docs/epics/close-workflow-lifecycle-approval-gaps-E20261222e1bfe4a4/S002/evidence/t7-jetbrains-gradle.md` — **insrc-build** (2026-12-28T05:05:57.615Z)
- `.insrc/artifacts/TASKS-e1bfe4a4e63b6e95-s2.log.jsonl` — **insrc-build** (2026-12-28T05:05:57.615Z)
- `src/mcp/__tests__/present-dispatch.test.ts` — **insrc-build** (2026-12-28T05:05:57.615Z)
- `docs/epics/close-workflow-lifecycle-approval-gaps-E20261222e1bfe4a4/S002/evidence/t8-smoke.md` — **insrc-build** (2026-12-28T05:05:57.615Z)
