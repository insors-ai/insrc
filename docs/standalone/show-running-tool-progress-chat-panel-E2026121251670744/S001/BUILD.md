<!-- insrc:artifact BUILD-516707441b5dc636-s1 -->

# Build (standalone) — Story s1

**Standalone:** yes  ·  **Created:** 2026-12-12T10:37:31.276Z  ·  **Updated:** 2026-12-12T13:20:07.436Z

**Commit:** 955f45ad7

## Summary

Long tool calls now show live progress in the chat panel. A new live-only tool-progress turn event (never persisted) carries Claude's tool_progress and background-task start/update/notification lines, and Codex tool rows are drawn at item.started instead of at completion. The decoder checkpoint carries the new started-call and task maps so an observing window resumes correctly, and the host's progress bar shows the running tool's description. In the webview, every live tool row shows '● running · m:ss' ticking on one shared 1-second timer, then '✓ took m:ss' when its result pairs. A row still running at turn end, at a new user message, on a session restore or past the 32-row bound ends as '○ no result'. Older-page renders and informational notices leave live rows running. Progress events correct a row's elapsed time and show the description, and a background task gets its own chip that ticks until it completes, fails or is stopped. Smoke-checked in the installed 0.5.24 extension: Claude and Codex rows tick. Limitation: Vibe streams nothing while a tool runs, so Vibe keeps only the turn bar and its timer; the user chose to leave Vibe aside. Deviation from the LLD (user decision during t4): a Codex MCP call whose start was drawn closes its row with a tool-result carrying the result text or error (isError), not with a closing tool-progress event.

## Tasks validated

- ✓ `t1`
- ✓ `t2`
- ✓ `t3`
- ✓ `t4`
- ✓ `t5`
- ✓ `t6`
- ✓ `t7`
- ✓ `t8`

**Tests:** [TESTS.md](TESTS.md) — what the gate ran for each Task, and what each test case did.

## Changes

- `vscode-plugin/src/chat/__tests__/chat-panel.test.ts` — **insrc-build** (2026-12-12T13:20:07.436Z)
- `vscode-plugin/src/chat/__tests__/chat-shell.test.ts` — **insrc-build** (2026-12-12T13:20:07.436Z)
- `vscode-plugin/src/chat/__tests__/markers.test.ts` — **insrc-build** (2026-12-12T13:20:07.436Z)
- `vscode-plugin/src/chat/__tests__/stream-events.test.ts` — **insrc-build** (2026-12-12T13:20:07.436Z)
- `vscode-plugin/src/chat/markers.ts` — **insrc-build** (2026-12-12T13:20:07.436Z)
- `vscode-plugin/src/chat/protocol-contract.ts` — **insrc-build** (2026-12-12T13:20:07.436Z)
- `vscode-plugin/src/chat/stream-events.ts` — **insrc-build** (2026-12-12T13:20:07.436Z)
- `vscode-plugin/src/chat/__tests__/cli-adapter-progress.test.ts` — **insrc-build** (2026-12-12T13:20:07.436Z)
- `vscode-plugin/src/chat/chat-panel.ts` — **insrc-build** (2026-12-12T13:20:07.436Z)
- `vscode-plugin/src/chat/cli-adapter.ts` — **insrc-build** (2026-12-12T13:20:07.436Z)
- `vscode-plugin/src/chat/session-store.ts` — **insrc-build** (2026-12-12T13:20:07.436Z)
- `vscode-plugin/src/chat/turn-lifecycle.ts` — **insrc-build** (2026-12-12T13:20:07.436Z)
- `vscode-plugin/src/chat/__tests__/cli-adapter.test.ts` — **insrc-build** (2026-12-12T13:20:07.436Z)
- `vscode-plugin/src/chat/render-registry.ts` — **insrc-build** (2026-12-12T13:20:07.436Z)
- `vscode-plugin/src/chat/__tests__/render-registry.test.ts` — **insrc-build** (2026-12-12T13:20:07.436Z)
- `docs/standalone/show-running-tool-progress-chat-panel-E2026121251670744/evidence/installed-extension-smoke.md` — **insrc-build** (2026-12-12T13:20:07.436Z)
