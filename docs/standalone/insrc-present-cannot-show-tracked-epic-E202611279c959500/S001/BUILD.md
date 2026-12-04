<!-- insrc:artifact BUILD-9c95950064e4b916-s1 -->

# Build (standalone) — Story s1

**Standalone:** yes  ·  **Created:** 2026-11-27T11:41:35.133Z  ·  **Updated:** 2026-11-27T16:22:06.601Z

**Commit:** a2f353e3d

## Summary

Added DocsReviewClient.noteKnownPath to seed the client's id->mdPath caches for one artifact without a prior pending()/openableDocuments() round trip, and rewrote openArtifactFrom's not-found-in-pending() branch to call noteKnownPath(artifactId, mdPath) and open uniformly by id (no path option) for both the document-backed and document-less sub-cases. The three integration tests directly spy on noteKnownPath's call sequence (not just outcomes), the document-less test covers both an approved AMD and a document-less BUILD, and the pending-control test asserts noteKnownPath is never called.

## Tasks validated

- ✗ `t1`
- ✓ `t2`
- ✓ `t3`
- ✗ `t4`

**Tests:** [TESTS.md](TESTS.md) — what the gate ran for each Task, and what each test case did.

## Changes

- `src/workflow/__tests__/pending.test.ts` — **insrc-build** (2026-11-27T16:22:06.601Z)
- `src/workflow/pending.ts` — **insrc-build** (2026-11-27T16:22:06.601Z)
- `src/daemon/__tests__/handler-runtime.test.ts` — **insrc-build** (2026-11-27T16:22:06.601Z)
- `src/daemon/handler-runtime.ts` — **insrc-build** (2026-11-27T16:22:06.601Z)
- `src/daemon/repo-call-audit.ts` — **insrc-build** (2026-11-27T16:22:06.601Z)
- `src/daemon/threads/method-class.ts` — **insrc-build** (2026-11-27T16:22:06.601Z)
- `src/mcp/__tests__/present-dispatch.test.ts` — **insrc-build** (2026-11-27T16:22:06.601Z)
- `src/mcp/daemon-stream.ts` — **insrc-build** (2026-11-27T16:22:06.601Z)
- `src/mcp/server.ts` — **insrc-build** (2026-11-27T16:22:06.601Z)
- `vscode-plugin/src/chat/__tests__/docs-review-client.test.ts` — **insrc-build** (2026-11-27T16:22:06.601Z)
- `vscode-plugin/src/chat/__tests__/review-presenter.test.ts` — **insrc-build** (2026-11-27T16:22:06.601Z)
- `vscode-plugin/src/chat/__tests__/review-wiring.test.ts` — **insrc-build** (2026-11-27T16:22:06.601Z)
- `vscode-plugin/src/chat/docs-review-client.ts` — **insrc-build** (2026-11-27T16:22:06.601Z)
- `vscode-plugin/src/extension.ts` — **insrc-build** (2026-11-27T16:22:06.601Z)
- `src/mcp/__tests__/schema-registry.test.ts` — **insrc-build** (2026-11-27T16:22:06.601Z)
- `vscode-plugin/src/chat/__tests__/docs-review-panel.test.ts` — **insrc-build** (2026-11-27T16:22:06.601Z)
- `vscode-plugin/src/chat/docs-review-panel.ts` — **insrc-build** (2026-11-27T16:22:06.601Z)
- `vscode-plugin/src/chat/__tests__/docs-review-decision.test.ts` — **insrc-build** (2026-11-27T16:22:06.601Z)
