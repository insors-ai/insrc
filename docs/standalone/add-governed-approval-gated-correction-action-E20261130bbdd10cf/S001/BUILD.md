<!-- insrc:artifact BUILD-bbdd10cf99c45b17-s1 -->

# Build (standalone) — Story s1

**Standalone:** yes  ·  **Created:** 2026-11-30T10:35:56.623Z  ·  **Updated:** 2026-12-01T05:08:17.146Z

**Commit:** 7f47be6bd

## Summary

Round-8 response: expectedHeadHash is now REQUIRED (not merely accepted) at every layer -- gates.ts's WorkflowCorrectRequest, the daemon handler, and the MCP tool's own schema/dispatcher all refuse outright when it is missing, closing the gap where an omitted digest meant nothing forced a caller to bind the write to a real preview. Separately, the VS Code review pane now threads the exact frozen DocsContent object through review-presenter -> docsReviewHost.openArtifact -> openArtifactFrom -> openDoc by VALUE (never a shared-by-id cache lookup), so two overlapping declarations of the same correction target can no longer cross, and the panel persists that content on its own open-document state so a reopen (watch tick, pending-list change, or webview boot ping) re-posts the same frozen preview instead of silently reverting to ordinary Approve/Reject.

## Tasks validated

- ✓ `t1`
- ✓ `t2`
- ✗ `t3`
- ✓ `t4`
- ✗ `t5`

**Tests:** [TESTS.md](TESTS.md) — what the gate ran for each Task, and what each test case did.

## Changes

- `src/workflow/artifact-core/__tests__/lifecycle-table.test.ts` — **insrc-build** (2026-12-01T05:08:17.146Z)
- `src/workflow/artifact-core/types.ts` — **insrc-build** (2026-12-01T05:08:17.146Z)
- `src/workflow/artifact-core/__tests__/lifecycle-resignoff.test.ts` — **insrc-build** (2026-12-01T05:08:17.146Z)
- `src/workflow/artifact-core/lifecycle.ts` — **insrc-build** (2026-12-01T05:08:17.146Z)
- `src/workflow/artifact-core/__tests__/lifecycle-correct.test.ts` — **insrc-build** (2026-12-01T05:08:17.146Z)
- `src/workflow/artifact-core/history.ts` — **insrc-build** (2026-12-01T05:08:17.146Z)
- `src/workflow/artifact-core/lifecycle-service.ts` — **insrc-build** (2026-12-01T05:08:17.146Z)
- `src/daemon/handler-runtime.ts` — **insrc-build** (2026-12-01T05:08:17.146Z)
- `src/daemon/repo-call-audit.ts` — **insrc-build** (2026-12-01T05:08:17.146Z)
- `src/daemon/threads/method-class.ts` — **insrc-build** (2026-12-01T05:08:17.146Z)
- `src/daemon/workflow-correct.ts` — **insrc-build** (2026-12-01T05:08:17.146Z)
- `src/mcp/daemon-stream.ts` — **insrc-build** (2026-12-01T05:08:17.146Z)
- `src/mcp/server.ts` — **insrc-build** (2026-12-01T05:08:17.146Z)
- `src/workflow/__tests__/gates-correct.test.ts` — **insrc-build** (2026-12-01T05:08:17.146Z)
- `src/workflow/gates.ts` — **insrc-build** (2026-12-01T05:08:17.146Z)
- `src/daemon/__tests__/workflow-correct.test.ts` — **insrc-build** (2026-12-01T05:08:17.146Z)
- `src/daemon/__tests__/workflow-correct-fixtures.test.ts` — **insrc-build** (2026-12-01T05:08:17.146Z)
- `src/mcp/__tests__/workflow-correct-dispatch.test.ts` — **insrc-build** (2026-12-01T05:08:17.146Z)
- `src/mcp/__tests__/fixtures/tool-surface.golden.json` — **insrc-build** (2026-12-01T05:08:17.146Z)
- `src/mcp/__tests__/forward-step.test.ts` — **insrc-build** (2026-12-01T05:08:17.146Z)
- `src/mcp/__tests__/present-dispatch.test.ts` — **insrc-build** (2026-12-01T05:08:17.146Z)
- `src/mcp/__tests__/schema-registry.test.ts` — **insrc-build** (2026-12-01T05:08:17.146Z)
- `src/prompts/steering-block.md` — **insrc-build** (2026-12-01T05:08:17.146Z)
- `src/workflow/artifact-core/store.ts` — **insrc-build** (2026-12-01T05:08:17.146Z)
- `src/workflow/storage.ts` — **insrc-build** (2026-12-01T05:08:17.146Z)
- `vscode-plugin/src/chat/__tests__/review-presenter.test.ts` — **insrc-build** (2026-12-01T05:08:17.146Z)
- `vscode-plugin/src/chat/docs-review-client.ts` — **insrc-build** (2026-12-01T05:08:17.146Z)
- `vscode-plugin/src/chat/review-presenter.ts` — **insrc-build** (2026-12-01T05:08:17.146Z)
- `vscode-plugin/src/chat/__tests__/docs-review-client.test.ts` — **insrc-build** (2026-12-01T05:08:17.146Z)
- `vscode-plugin/src/chat/__tests__/docs-review-panel-presented.test.ts` — **insrc-build** (2026-12-01T05:08:17.146Z)
- `vscode-plugin/src/chat/docs-review-panel.ts` — **insrc-build** (2026-12-01T05:08:17.146Z)
