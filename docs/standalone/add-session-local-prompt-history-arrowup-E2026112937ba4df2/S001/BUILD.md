<!-- insrc:artifact BUILD-37ba4df2d254b5ee-s1 -->

# Build (standalone small) — Story s1

**Size class:** small  ·  **Standalone:** yes  ·  **Created:** 2026-11-29T08:19:17.824Z  ·  **Updated:** 2026-11-29T08:31:09.055Z

**Commit:** d7aea2b24

## Triage rationale

One module, one file, one obvious approach: the chat webview shell in vscode-plugin/src/chat/chat-panel.ts owns prompt input; prompt history is a webview-local array captured in doSubmit plus arrow-key recall in the box keydown handler. No host protocol change, no storage. small: standalone design.story (LLD) → build.

## Summary

Retry 4, commit d7aea2b24: the shell script text and CHAT_SHELL_PIN now move in the SAME commit (the script carries an in-script note naming the pin; pin recomputed to chars 223780 / bytes 223871 / sha256 ece03568… in that commit). All 8 LLD test-strategy subjects map to executed gate cases. chat-shell.test.ts 49/49, chat-theme 12/12, root+plugin tsc clean.

## Tasks validated

- ✓ `s1`

**Tests:** [TESTS.md](TESTS.md) — what the gate ran for each Task, and what each test case did.

## Changes

- `vscode-plugin/src/chat/__tests__/chat-shell.test.ts` — **insrc-build** (2026-11-29T08:31:09.055Z)
- `vscode-plugin/src/chat/chat-panel.ts` — **insrc-build** (2026-11-29T08:31:09.055Z)
