<!-- insrc:artifact BUILD-ccaff8742f67c4ff-s1 -->

# Build (standalone small) — Story s1

**Size class:** small  ·  **Standalone:** yes  ·  **Created:** 2026-11-29T16:17:15.532Z  ·  **Updated:** 2026-11-29T16:39:47.996Z

**Commit:** 12090f97d

## Summary

LLD-ccaff8742f67c4ff-s1 implemented in commit 12090f97d: chat-outbox.ts projectors expose additive running?: {text, attachments} (this session's processing message) on both LegacyOutboxView and SessionOutboxView; chat-panel.ts shell gains the .pprompt slot (#insrc-pprompt) inside #insrc-progress between the status node and the elapsed timer (CSS flex:0 1 auto ellipsis, :empty hidden), renderOutbox sets/clears it from view.running (snippet + full-text title) and the panel summary shows "next: ..." only when waiting.length>0 (panel still shows for any rows, failed-only keeps count without next); setIdle clears the slot on done/error/session-restored. Tests: new projector test + new runShell test in chat-shell.test.ts, updated failed-only assertion, chat-theme fixture ids (+insrc-pprompt) + added selectors (.pprompt rules), CHAT_SHELL_PIN moved. Local runs: chat-outbox 5/5, chat-shell 61/61, chat-theme 12/12, chat-panel 313/313, chat-queue-outbox-host 12/12, extension-chat-wiring 94/94 pass; plugin tsc clean.

## Tasks validated

- ✓ `s1`

**Tests:** [TESTS.md](TESTS.md) — what the gate ran for each Task, and what each test case did.

## Changes

- `docs/standalone/show-current-prompt-progress-bar-outbox-E20261129ccaff874/S001/ux-mock.html` — **insrc-build** (2026-11-29T16:39:47.996Z)
- `vscode-plugin/src/chat/__tests__/chat-outbox.test.ts` — **insrc-build** (2026-11-29T16:39:47.996Z)
- `vscode-plugin/src/chat/__tests__/chat-shell.test.ts` — **insrc-build** (2026-11-29T16:39:47.996Z)
- `vscode-plugin/src/chat/__tests__/chat-theme-before.json` — **insrc-build** (2026-11-29T16:39:47.996Z)
- `vscode-plugin/src/chat/__tests__/chat-theme.test.ts` — **insrc-build** (2026-11-29T16:39:47.996Z)
- `vscode-plugin/src/chat/chat-outbox.ts` — **insrc-build** (2026-11-29T16:39:47.996Z)
- `vscode-plugin/src/chat/chat-panel.ts` — **insrc-build** (2026-11-29T16:39:47.996Z)
