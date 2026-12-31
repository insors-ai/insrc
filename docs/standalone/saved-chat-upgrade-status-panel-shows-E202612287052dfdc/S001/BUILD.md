<!-- insrc:artifact BUILD-7052dfdcd4fbe0c8-s1 -->

# Build (standalone trivial) — Story s1

**Size class:** trivial  ·  **Standalone:** yes  ·  **Created:** 2026-12-28T15:21:26.799Z  ·  **Updated:** 2026-12-28T15:29:32.353Z

**Commit:** 07001d1aa

## Scope

Show the verified saved-chat upgrade status panel only while the shown chat is read-only, hiding it when the view moves to a writable chat; the could-not-be-verified warning keeps showing in every chat (ISSUE-7052dfdcd4fbe0c8).

## Summary

The verified upgrade status is now sent as hidden to a chat that can be typed in, and the panel hides on it; a locked chat shows it as before, and the warning that the upgrade could not be verified still shows in every chat. No button was removed. Evidence: typecheck clean; 81 tests in the five related files pass, including two new ones that failed before the change; packaged and installed as 0.5.24. Not done: the window check on this build has not been made. Known consequences: locked chats refuse Resume, Skip and resend, so a workspace with messages held by the upgrade has no chat that can act on them (this workspace holds none); qa-migration-browser.test.ts and qa-installed-host-fixture.ts drive those controls in a writable chat, were left unchanged, and are expected to fail where they can run (the browser test cannot run in this sandbox: unshare uid_map).

## Tasks validated

- ✓ `s1`

**Tests:** [TESTS.md](TESTS.md) — what the gate ran for each Task, and what each test case did.

## Changes

- `vscode-plugin/src/chat/__tests__/chat-panel-retained.test.ts` — **insrc-build** (2026-12-28T15:29:32.353Z)
- `vscode-plugin/src/chat/__tests__/qa-migration-ui.test.ts` — **insrc-build** (2026-12-28T15:29:32.353Z)
- `vscode-plugin/src/chat/chat-panel.ts` — **insrc-build** (2026-12-28T15:29:32.353Z)
- `vscode-plugin/src/chat/protocol.ts` — **insrc-build** (2026-12-28T15:29:32.353Z)
- `vscode-plugin/src/chat/qa-migration-ui.ts` — **insrc-build** (2026-12-28T15:29:32.353Z)
