<!-- insrc:artifact BUILD-b16c94b48deb035a-s1 -->

# Build (standalone trivial) — Story s1

**Size class:** trivial  ·  **Standalone:** yes  ·  **Created:** 2026-11-30T11:00:14.398Z  ·  **Updated:** 2026-12-01T18:58:57.805Z

**Commit:** 925b58370

## Scope

Scope the VS Code chat history to the current project without invalidating existing sessions: new chat sessions are written only to <workspace>/.insrc/chat-sessions (excluded via the project .git/info/exclude), while history reads merge the legacy global ~/.insrc/chat-sessions with the project-local dir (dedupe by session id, project-local wins). No schema change/migration; writes to existing global sessions stay in the global store. Files: vscode-plugin/src/chat/session-store.ts (createMergedChatSessionStore), vscode-plugin/src/chat/project-local-store.ts (projectChatSessionsRoot + ensureGitInfoExclude), vscode-plugin/src/extension.ts (wire merged store), + tests.

## Summary

Fix the five scoped chat-history review findings. Remove activation-time age sweeps of shared assets, recover interrupted replay writes using a sidecar and per-session writer lock, preserve later turns across read/save/seed/eviction, align history and active authority with direct opens, and batch promotion reads. VS Code typecheck and 631 focused regressions passed under Node 22.22.1.

## Tasks validated

- ✗ `s1`

**Tests:** [TESTS.md](TESTS.md) — what the gate ran for each Task, and what each test case did.

## Changes

- `vscode-plugin/src/chat/__tests__/extension-chat-wiring.test.ts` — **insrc-build** (2026-12-01T18:58:57.805Z)
- `vscode-plugin/src/chat/__tests__/merged-session-store.test.ts` — **insrc-build** (2026-12-01T18:58:57.805Z)
- `vscode-plugin/src/chat/__tests__/project-local-store.test.ts` — **insrc-build** (2026-12-01T18:58:57.805Z)
- `vscode-plugin/src/chat/project-local-store.ts` — **insrc-build** (2026-12-01T18:58:57.805Z)
- `vscode-plugin/src/chat/session-store.ts` — **insrc-build** (2026-12-01T18:58:57.805Z)
- `vscode-plugin/src/extension.ts` — **insrc-build** (2026-12-01T18:58:57.805Z)
- `vscode-plugin/src/chat/__tests__/attachment-store.test.ts` — **insrc-build** (2026-12-01T18:58:57.805Z)
- `vscode-plugin/src/chat/__tests__/session-file-store.test.ts` — **insrc-build** (2026-12-01T18:58:57.805Z)
- `vscode-plugin/src/chat/__tests__/session-output.test.ts` — **insrc-build** (2026-12-01T18:58:57.805Z)
- `vscode-plugin/src/chat/attachment-store.ts` — **insrc-build** (2026-12-01T18:58:57.805Z)
- `vscode-plugin/src/chat/session-file-store.ts` — **insrc-build** (2026-12-01T18:58:57.805Z)
- `vscode-plugin/src/chat/session-output.ts` — **insrc-build** (2026-12-01T18:58:57.805Z)
- `vscode-plugin/src/chat/chat-panel.ts` — **insrc-build** (2026-12-01T18:58:57.805Z)
- `vscode-plugin/src/chat/__tests__/session-file-store.integration.test.ts` — **insrc-build** (2026-12-01T18:58:57.805Z)
