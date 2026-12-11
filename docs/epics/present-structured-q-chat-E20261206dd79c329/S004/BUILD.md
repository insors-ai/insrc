<!-- insrc:artifact BUILD-dd79c32976299859-s4 -->

# Build (plan-driven) — Story s4

**Standalone:** no  ·  **Created:** 2026-12-11T11:32:48.929Z  ·  **Updated:** 2026-12-11T11:51:32.053Z

**Commit:** 46340bf3e

## Summary

Epic impact: s1 request/answer and normal-transition semantics and independent component budgets remain unchanged; s2 retains its ordinary protocol while receiving closed recovery-control parsers and current-only skipped projections; s3 keeps reader1 strict and gains explicit reader2/event correlation without enabling durable recovery writes yet. Pure recovery and legacy/schema suites passed in the eight-file owned run 1fd62cc1-7000-4b96-a020-1a3a25e6927b; added independent compile parity and adversarial v1/v2/control tests. No production authoring, queue or native recovery integration is enabled.

## Tasks validated

- ✓ `t1`
- ✓ `t2`

**Tests:** [TESTS.md](TESTS.md) — what the gate ran for each Task, and what each test case did.

## Changes

- `src/shared/__tests__/chat-qa-recovery.test.ts` — **insrc-build** (2026-12-11T11:51:32.053Z)
- `src/shared/chat-qa-recovery.ts` — **insrc-build** (2026-12-11T11:51:32.053Z)
- `src/shared/chat-qa-state.ts` — **insrc-build** (2026-12-11T11:51:32.053Z)
- `src/shared/chat-qa.ts` — **insrc-build** (2026-12-11T11:51:32.053Z)
- `vscode-plugin/src/chat/qa-recovery-protocol.ts` — **insrc-build** (2026-12-11T11:51:32.053Z)
- `vscode-plugin/src/chat/qa-session-state.ts` — **insrc-build** (2026-12-11T11:51:32.053Z)
- `vscode-plugin/src/chat/qa-session-store.ts` — **insrc-build** (2026-12-11T11:51:32.053Z)
- `src/shared/chat-qa-validation.ts` — **insrc-build** (2026-12-11T11:51:32.053Z)
- `vscode-plugin/src/chat/__tests__/qa-recovery-protocol.test.ts` — **insrc-build** (2026-12-11T11:51:32.053Z)
- `vscode-plugin/src/chat/__tests__/qa-recovery-readers.test.ts` — **insrc-build** (2026-12-11T11:51:32.053Z)
- `vscode-plugin/src/chat/qa-widget-protocol.ts` — **insrc-build** (2026-12-11T11:51:32.053Z)
