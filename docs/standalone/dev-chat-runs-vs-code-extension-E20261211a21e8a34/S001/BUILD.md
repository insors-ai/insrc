<!-- insrc:artifact BUILD-a21e8a34a23a2fbc-s1 -->

# Build (standalone) — Story s1

**Standalone:** yes  ·  **Created:** 2026-12-11T15:39:18.101Z  ·  **Updated:** 2026-12-21T14:01:17.260Z

**Commit:** d935349bd

## Summary

The view can ask for one saved diff or command row (expand-row / row-expanded). The host reads it without holding its segment, cuts command output at 16 MB with a note, never sends an answer over 128 MB, and the view keeps one expansion. No control asks for it yet; that comes with the previews in t9.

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

- `vscode-plugin/src/chat/__tests__/session-index.test.ts` — **insrc-build** (2026-12-21T14:01:17.260Z)
- `vscode-plugin/src/chat/session-index.ts` — **insrc-build** (2026-12-21T14:01:17.260Z)
- `vscode-plugin/src/chat/transcript-window.ts` — **insrc-build** (2026-12-21T14:01:17.260Z)
- `vscode-plugin/src/chat/__tests__/chat-panel.test.ts` — **insrc-build** (2026-12-21T14:01:17.260Z)
- `vscode-plugin/src/chat/__tests__/transcript-fixtures.ts` — **insrc-build** (2026-12-21T14:01:17.260Z)
- `vscode-plugin/src/chat/chat-panel.ts` — **insrc-build** (2026-12-21T14:01:17.260Z)
- `vscode-plugin/src/chat/qa-session-routing.ts` — **insrc-build** (2026-12-21T14:01:17.260Z)
- `vscode-plugin/src/chat/session-store.ts` — **insrc-build** (2026-12-21T14:01:17.260Z)
- `vscode-plugin/src/chat/turn-lifecycle.ts` — **insrc-build** (2026-12-21T14:01:17.260Z)
- `vscode-plugin/src/chat/__tests__/fake-session-fs.ts` — **insrc-build** (2026-12-21T14:01:17.260Z)
- `vscode-plugin/src/chat/__tests__/session-file-store.test.ts` — **insrc-build** (2026-12-21T14:01:17.260Z)
- `vscode-plugin/src/chat/__tests__/session-row-reader.test.ts` — **insrc-build** (2026-12-21T14:01:17.260Z)
- `vscode-plugin/src/chat/session-file-store.ts` — **insrc-build** (2026-12-21T14:01:17.260Z)
- `vscode-plugin/src/chat/session-row-reader.ts` — **insrc-build** (2026-12-21T14:01:17.260Z)
- `vscode-plugin/src/chat/qa-session-rows.ts` — **insrc-build** (2026-12-21T14:01:17.260Z)
- `vscode-plugin/src/chat/qa-session-store.ts` — **insrc-build** (2026-12-21T14:01:17.260Z)
- `vscode-plugin/src/chat/session-row-backup.ts` — **insrc-build** (2026-12-21T14:01:17.260Z)
- `vscode-plugin/src/chat/__tests__/session-checkpoint.test.ts` — **insrc-build** (2026-12-21T14:01:17.260Z)
- `vscode-plugin/src/chat/session-checkpoint.ts` — **insrc-build** (2026-12-21T14:01:17.260Z)
- `vscode-plugin/src/chat/__tests__/qa-session-chunked.test.ts` — **insrc-build** (2026-12-21T14:01:17.260Z)
- `vscode-plugin/src/chat/__tests__/session-merge.test.ts` — **insrc-build** (2026-12-21T14:01:17.260Z)
- `vscode-plugin/src/chat/session-merge.ts` — **insrc-build** (2026-12-21T14:01:17.260Z)
- `vscode-plugin/src/chat/__tests__/session-segmented-store.test.ts` — **insrc-build** (2026-12-21T14:01:17.260Z)
- `vscode-plugin/src/chat/__tests__/transcript-segments.test.ts` — **insrc-build** (2026-12-21T14:01:17.260Z)
- `vscode-plugin/src/chat/segmented-log.ts` — **insrc-build** (2026-12-21T14:01:17.260Z)
- `vscode-plugin/src/chat/transcript-segments.ts` — **insrc-build** (2026-12-21T14:01:17.260Z)
- `vscode-plugin/src/chat/webview-channel.ts` — **insrc-build** (2026-12-21T14:01:17.260Z)
- `vscode-plugin/src/extension.ts` — **insrc-build** (2026-12-21T14:01:17.260Z)
- `vscode-plugin/src/chat/__tests__/session-lock.test.ts` — **insrc-build** (2026-12-21T14:01:17.260Z)
- `vscode-plugin/src/chat/render-registry.ts` — **insrc-build** (2026-12-21T14:01:17.260Z)
- `vscode-plugin/src/chat/__tests__/chat-shell.test.ts` — **insrc-build** (2026-12-21T14:01:17.260Z)
- `vscode-plugin/src/chat/__tests__/save-blocked-panel.test.ts` — **insrc-build** (2026-12-21T14:01:17.260Z)
- `vscode-plugin/src/chat/protocol.ts` — **insrc-build** (2026-12-21T14:01:17.260Z)
- `vscode-plugin/src/chat/save-gate.ts` — **insrc-build** (2026-12-21T14:01:17.260Z)
- `vscode-plugin/src/chat/__tests__/row-expand.test.ts` — **insrc-build** (2026-12-21T14:01:17.260Z)
- `vscode-plugin/src/chat/row-expand.ts` — **insrc-build** (2026-12-21T14:01:17.260Z)
- `vscode-plugin/src/chat/__tests__/chat-lock-panel.test.ts` — **insrc-build** (2026-12-21T14:01:17.260Z)
