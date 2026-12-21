<!-- insrc:artifact BUILD-f90ce6f9ae6ea9c2-s1 -->

# Build (standalone) — Story s1

**Standalone:** yes  ·  **Created:** 2026-12-21T08:39:14.506Z  ·  **Updated:** 2026-12-21T09:42:57.565Z

**Commit:** dee201b5d

## Summary

A chat lock one window holds while it has the chat: every chat store refuses to write a chat another window holds; the panel shows such a chat read-only and refuses changing messages; queued, running and observed work keep the lock; a read-only window follows the holder and takes over once the chat is free. Two-window check reported by the user: the second window was read-only, and became writable after the first switched away when no turn was active there.

## Tasks validated

- ✓ `t1`
- ✓ `t2`
- ✓ `t3`
- ✓ `t4`
- ✓ `t5`
- ✓ `t6`

**Tests:** [TESTS.md](TESTS.md) — what the gate ran for each Task, and what each test case did.

## Changes

- `vscode-plugin/src/chat/__tests__/chat-lock.test.ts` — **insrc-build** (2026-12-21T09:42:57.565Z)
- `vscode-plugin/src/chat/chat-lock.ts` — **insrc-build** (2026-12-21T09:42:57.565Z)
- `vscode-plugin/src/chat/session-lock.ts` — **insrc-build** (2026-12-21T09:42:57.565Z)
- `vscode-plugin/src/chat/__tests__/chat-lock-store.test.ts` — **insrc-build** (2026-12-21T09:42:57.565Z)
- `vscode-plugin/src/chat/__tests__/chat-queue-setup.test.ts` — **insrc-build** (2026-12-21T09:42:57.565Z)
- `vscode-plugin/src/chat/__tests__/extension-chat-wiring.test.ts` — **insrc-build** (2026-12-21T09:42:57.565Z)
- `vscode-plugin/src/chat/session-file-store.ts` — **insrc-build** (2026-12-21T09:42:57.565Z)
- `vscode-plugin/src/extension.ts` — **insrc-build** (2026-12-21T09:42:57.565Z)
- `vscode-plugin/src/chat/__tests__/chat-lock-panel.test.ts` — **insrc-build** (2026-12-21T09:42:57.565Z)
- `vscode-plugin/src/chat/chat-panel.ts` — **insrc-build** (2026-12-21T09:42:57.565Z)
- `vscode-plugin/src/chat/protocol.ts` — **insrc-build** (2026-12-21T09:42:57.565Z)
- `vscode-plugin/src/chat/chat-queue-worker.ts` — **insrc-build** (2026-12-21T09:42:57.565Z)
- `vscode-plugin/src/chat/__tests__/chat-lock-view.test.ts` — **insrc-build** (2026-12-21T09:42:57.565Z)
- `vscode-plugin/src/chat/__tests__/chat-shell.test.ts` — **insrc-build** (2026-12-21T09:42:57.565Z)
- `vscode-plugin/src/chat/__tests__/chat-theme.test.ts` — **insrc-build** (2026-12-21T09:42:57.565Z)
