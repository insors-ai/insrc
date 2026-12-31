<!-- insrc:artifact BUILD-2737080fb55fb7d5-s1 -->

# Build (standalone) — Story s1

**Standalone:** yes  ·  **Created:** 2026-12-29T06:17:21.625Z  ·  **Updated:** 2026-12-30T14:30:34.711Z

**Commit:** 3beb98a64

## Summary

Start new chat from a locked chat: the daemon method conversation.handover on the cheap-tier role chat.handover condenses the newest part of the chat, up to a configurable size, and the plugin opens a new chat with the old chat's provider, model, effort and mode and sends the note and context as an ordinary message. The upgrade panel shows its controls in writable chats and only its sentence in locked ones. Last fixes: the size limit is a whole number of bytes (bfa3c4172); a press is refused while the model list a carried model or effort needs has not loaded, decided from the saved chat rather than the one on screen (9f568da47, db71f36a6); a chat with no stored mode hands over to a chat with none (3beb98a64). The handover model call passes noTools and internalRetry false; the new Vibe finished-run check is tested against a scripted vibe, not a live run. The two window checks are reported by the user from builds before these fixes.

## Tasks validated

- ✓ `t1`
- ✓ `t2`
- ✓ `t3`
- ✓ `t4`

**Tests:** [TESTS.md](TESTS.md) — what the gate ran for each Task, and what each test case did.

## Changes

- `src/agent/providers/__tests__/cli-no-tools.test.ts` — **insrc-build** (2026-12-30T14:30:34.711Z)
- `src/agent/providers/cli-provider.ts` — **insrc-build** (2026-12-30T14:30:34.711Z)
- `src/config/role-taxonomy.ts` — **insrc-build** (2026-12-30T14:30:34.711Z)
- `src/daemon/__tests__/conversation-handover.test.ts` — **insrc-build** (2026-12-30T14:30:34.711Z)
- `src/daemon/__tests__/handler-runtime.test.ts` — **insrc-build** (2026-12-30T14:30:34.711Z)
- `src/daemon/conversation-handover.ts` — **insrc-build** (2026-12-30T14:30:34.711Z)
- `src/daemon/handler-runtime.ts` — **insrc-build** (2026-12-30T14:30:34.711Z)
- `src/daemon/repo-call-audit.ts` — **insrc-build** (2026-12-30T14:30:34.711Z)
- `src/daemon/repo-call-gate.ts` — **insrc-build** (2026-12-30T14:30:34.711Z)
- `src/daemon/threads/method-class.ts` — **insrc-build** (2026-12-30T14:30:34.711Z)
- `src/shared/types.ts` — **insrc-build** (2026-12-30T14:30:34.711Z)
- `vscode-plugin/package.json` — **insrc-build** (2026-12-30T14:30:34.711Z)
- `vscode-plugin/src/chat/__tests__/handover-source.test.ts` — **insrc-build** (2026-12-30T14:30:34.711Z)
- `vscode-plugin/src/chat/chat-panel.ts` — **insrc-build** (2026-12-30T14:30:34.711Z)
- `vscode-plugin/src/chat/handover-source.ts` — **insrc-build** (2026-12-30T14:30:34.711Z)
- `vscode-plugin/src/extension.ts` — **insrc-build** (2026-12-30T14:30:34.711Z)
- `vscode-plugin/src/chat/__tests__/chat-panel-retained.test.ts` — **insrc-build** (2026-12-30T14:30:34.711Z)
- `vscode-plugin/src/chat/__tests__/qa-migration-ui.test.ts` — **insrc-build** (2026-12-30T14:30:34.711Z)
- `vscode-plugin/src/chat/protocol.ts` — **insrc-build** (2026-12-30T14:30:34.711Z)
- `vscode-plugin/src/chat/qa-migration-ui.ts` — **insrc-build** (2026-12-30T14:30:34.711Z)
- `vscode-plugin/src/chat/__tests__/chat-lock-panel.test.ts` — **insrc-build** (2026-12-30T14:30:34.711Z)
- `vscode-plugin/src/chat/__tests__/chat-lock-view.test.ts` — **insrc-build** (2026-12-30T14:30:34.711Z)
- `vscode-plugin/src/chat/__tests__/chat-shell.test.ts` — **insrc-build** (2026-12-30T14:30:34.711Z)
- `vscode-plugin/src/chat/__tests__/chat-theme.test.ts` — **insrc-build** (2026-12-30T14:30:34.711Z)
- `src/agent/providers/__tests__/ollama-model-call-failure.test.ts` — **insrc-build** (2026-12-30T14:30:34.711Z)
- `src/agent/providers/ollama.ts` — **insrc-build** (2026-12-30T14:30:34.711Z)
- `docs/standalone/start-new-chat-from-locked-chat-E202612292737080f/S001/SMOKE.md` — **insrc-build** (2026-12-30T14:30:34.711Z)
