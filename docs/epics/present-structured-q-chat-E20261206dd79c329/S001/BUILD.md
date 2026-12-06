<!-- insrc:artifact BUILD-dd79c32976299859-s1 -->

# Build (plan-driven) — Story s1

**Standalone:** no  ·  **Created:** 2026-12-06T18:36:49.284Z  ·  **Updated:** 2026-12-06T20:02:25.793Z

**Commit:** e4f0f8ed9

## Summary

Completed cursor-paired Q&A transport including observer-to-foreground handoff while the provider remains alive. Foreground adopts accounted observer checkpoints and monotonically merges refusal/emitted ledgers; it verifies native terminal evidence and departure without duplicating transcript rows. Regressions cover live-provider candidate/refusal handoffs, post-terminal reattach, corrupt cursor recovery and budget rewinds. All 477 affected tests and both typechecks pass. Existing lifecycle/decoder caller edits are necessary LLD 4.4 transport integration only.

## Tasks validated

- ✓ `t1`
- ✓ `t2`
- ✓ `t3`
- ✓ `t4`
- ✓ `t5`
- ✓ `t6`

**Tests:** [TESTS.md](TESTS.md) — what the gate ran for each Task, and what each test case did.

## Changes

- `src/shared/__tests__/chat-qa-schema.test.ts` — **insrc-build** (2026-12-06T20:02:25.793Z)
- `src/shared/chat-qa-schema.ts` — **insrc-build** (2026-12-06T20:02:25.793Z)
- `src/shared/chat-qa.ts` — **insrc-build** (2026-12-06T20:02:25.793Z)
- `src/shared/__tests__/chat-qa-validation.test.ts` — **insrc-build** (2026-12-06T20:02:25.793Z)
- `src/shared/chat-qa-validation.ts` — **insrc-build** (2026-12-06T20:02:25.793Z)
- `src/shared/__tests__/chat-qa-state.test.ts` — **insrc-build** (2026-12-06T20:02:25.793Z)
- `src/shared/chat-qa-state.ts` — **insrc-build** (2026-12-06T20:02:25.793Z)
- `vscode-plugin/src/chat/__tests__/qa-envelope-decoder.test.ts` — **insrc-build** (2026-12-06T20:02:25.793Z)
- `vscode-plugin/src/chat/qa-envelope-decoder.ts` — **insrc-build** (2026-12-06T20:02:25.793Z)
- `vscode-plugin/src/chat/__tests__/qa-adapter.test.ts` — **insrc-build** (2026-12-06T20:02:25.793Z)
- `vscode-plugin/src/chat/cli-adapter.ts` — **insrc-build** (2026-12-06T20:02:25.793Z)
- `vscode-plugin/src/chat/markers.ts` — **insrc-build** (2026-12-06T20:02:25.793Z)
- `vscode-plugin/src/chat/protocol-contract.ts` — **insrc-build** (2026-12-06T20:02:25.793Z)
- `vscode-plugin/src/chat/stream-events.ts` — **insrc-build** (2026-12-06T20:02:25.793Z)
- `vscode-plugin/src/chat/__tests__/chat-panel.test.ts` — **insrc-build** (2026-12-06T20:02:25.793Z)
- `vscode-plugin/src/chat/chat-panel.ts` — **insrc-build** (2026-12-06T20:02:25.793Z)
- `vscode-plugin/src/chat/session-store.ts` — **insrc-build** (2026-12-06T20:02:25.793Z)
- `vscode-plugin/src/chat/turn-lifecycle.ts` — **insrc-build** (2026-12-06T20:02:25.793Z)
