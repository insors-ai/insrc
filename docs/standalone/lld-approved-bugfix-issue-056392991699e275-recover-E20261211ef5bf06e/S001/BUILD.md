<!-- insrc:artifact BUILD-ef5bf06eac921582-s1 -->

# Build (standalone) — Story s1

**Standalone:** yes  ·  **Created:** 2026-12-11T15:48:53.263Z  ·  **Updated:** 2026-12-11T16:13:48.634Z

**Commit:** b31637e18

## Summary

extension.ts captures this window's pid-bound identity once (one warning when unreadable) and passes it with process.pid, plus the identity-aware isAlive, to createChatPanelHost and createFileSessionLocks; the chat queue's liveness check is unchanged. Smoke evidence: `npm run build` (sync-assets, manifest check, tsc -p tsconfig.json, tsc -p tsconfig.webview.json) and `npm run bundle` succeed ("bundled -> out/extension.js and out/uninstall.js (CJS)"); the bundled out/extension.js loads under Node with a stubbed vscode module, exports activate/deactivate, and contains captureOwnerIdentity, chatHostStartedAt, chatOwnerIsAlive and readProcessIdentity with the /proc boot_id read. Not exercised: activate() inside a real VS Code extension host. The build's asset sync regenerated vscode-plugin/assets/insrc-daemon-install.sh from unrelated uncommitted src/ edits; it was restored and is not part of this story. Three extension-chat-wiring tests fail on the committed extension.ts independent of this story (regex predates the repoKey argument).

## Tasks validated

- ✓ `t1`
- ✓ `t2`
- ✓ `t3`
- ✓ `t4`
- ✓ `t5`
- ✗ `t6`

**Tests:** [TESTS.md](TESTS.md) — what the gate ran for each Task, and what each test case did.

## Changes

- `vscode-plugin/src/chat/__tests__/chat-queue-setup.test.ts` — **insrc-build** (2026-12-11T16:13:48.634Z)
- `vscode-plugin/src/chat/chat-queue-setup.ts` — **insrc-build** (2026-12-11T16:13:48.634Z)
- `vscode-plugin/src/chat/__tests__/session-lock.test.ts` — **insrc-build** (2026-12-11T16:13:48.634Z)
- `vscode-plugin/src/chat/session-lock.ts` — **insrc-build** (2026-12-11T16:13:48.634Z)
- `vscode-plugin/src/chat/session-store.ts` — **insrc-build** (2026-12-11T16:13:48.634Z)
- `vscode-plugin/src/chat/__tests__/turn-lifecycle.test.ts` — **insrc-build** (2026-12-11T16:13:48.634Z)
- `vscode-plugin/src/chat/turn-lifecycle.ts` — **insrc-build** (2026-12-11T16:13:48.634Z)
- `vscode-plugin/src/chat/__tests__/chat-panel.test.ts` — **insrc-build** (2026-12-11T16:13:48.634Z)
- `vscode-plugin/src/chat/chat-panel.ts` — **insrc-build** (2026-12-11T16:13:48.634Z)
- `vscode-plugin/src/extension.ts` — **insrc-build** (2026-12-11T16:13:48.634Z)
- `vscode-plugin/src/chat/__tests__/extension-chat-wiring.test.ts` — **insrc-build** (2026-12-11T16:13:48.634Z)
