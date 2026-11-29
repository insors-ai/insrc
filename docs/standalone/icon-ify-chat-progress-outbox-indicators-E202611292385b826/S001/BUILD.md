<!-- insrc:artifact BUILD-2385b826b93bfd27-s1 -->

# Build (standalone small) — Story s1

**Size class:** small  ·  **Standalone:** yes  ·  **Created:** 2026-11-29T10:02:16.849Z  ·  **Updated:** 2026-11-29T10:43:15.081Z

**Commit:** ec71072ac

## Summary

Code-review round (commit ec71072ac) addressing review-feedback-2385b826b93bfd27-s1.md: (1) disclosure expansion is now session-scoped — a real session-restored switch closes + clears the outbox (open=false, hidden, rows/summary/note cleared), renderOutbox tracks obSession, expansion preserved only within a session; (2) rows carry the FULL message text in aria-label + title plus a visually-hidden .outbox__full node referenced by every action button via aria-describedby (visible preview stays the capped snippet); (3) chat-theme.test.ts disposes both fixture hosts (the docs-review host was the actual retained handle) — a bare run without --test-force-exit now exits in 0.35s. Browser smoke re-run in headless chrome over CDP: 29/29 incl. the new session-boundary and full-text accessible-name checks. chat-shell 54/54, chat-theme 12/12, chat-panel 299/300 (1 pre-existing), tsc clean, pin moved.

## Tasks validated

- ✓ `s1`

**Tests:** [TESTS.md](TESTS.md) — what the gate ran for each Task, and what each test case did.

## Changes

- `vscode-plugin/src/chat/__tests__/chat-panel.test.ts` — **insrc-build** (2026-11-29T10:43:15.081Z)
- `vscode-plugin/src/chat/__tests__/chat-shell.test.ts` — **insrc-build** (2026-11-29T10:43:15.081Z)
- `vscode-plugin/src/chat/chat-panel.ts` — **insrc-build** (2026-11-29T10:43:15.081Z)
- `vscode-plugin/src/chat/__tests__/chat-theme-before.json` — **insrc-build** (2026-11-29T10:43:15.081Z)
- `vscode-plugin/src/chat/__tests__/chat-theme.test.ts` — **insrc-build** (2026-11-29T10:43:15.081Z)
