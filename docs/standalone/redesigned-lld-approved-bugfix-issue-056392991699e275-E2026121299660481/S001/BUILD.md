<!-- insrc:artifact BUILD-99660481453d1482-s1 -->

# Build (standalone) — Story s1

**Standalone:** yes  ·  **Created:** 2026-12-12T05:54:03.026Z  ·  **Updated:** 2026-12-12T06:06:11.086Z

**Commit:** 77a7daf0b

## Summary

Replaces the chat's owner-identity reader with a chat-side one (Linux: /proc stat start ticks + boot id only, no cmdline; macOS: ps under TZ=UTC as 'darwin-utc:'), and accepts only those marker kinds, so a crashed window's pid reused by a kernel thread, thread or any process reads departed; the turn/lock identity fields, gates and legacy fallback built earlier are retained and re-validated.

## Tasks validated

- ✓ `t1`
- ✓ `t2`
- ✓ `t3`

**Tests:** [TESTS.md](TESTS.md) — what the gate ran for each Task, and what each test case did.

## Changes

- `vscode-plugin/src/chat/__tests__/chat-queue-setup.test.ts` — **insrc-build** (2026-12-12T06:06:11.086Z)
- `vscode-plugin/src/chat/chat-queue-setup.ts` — **insrc-build** (2026-12-12T06:06:11.086Z)
- `docs/standalone/redesigned-lld-approved-bugfix-issue-056392991699e275-E2026121299660481/S001/live-smoke-evidence.md` — **insrc-build** (2026-12-12T06:06:11.086Z)
