<!-- insrc:artifact BUILD-ef5bf06eac921582-s1 -->

# Build (standalone) — Story s1

**Standalone:** yes  ·  **Created:** 2026-12-11T15:48:53.263Z  ·  **Updated:** 2026-12-12T05:28:20.291Z

**Commit:** ce0196080

## Summary

Binds a chat turn's and chat lock's owner to a pid-bound process identity (<pid>@<boot-qualified start>) so a crashed window's turn is recovered even when its pid is reused, with a bounded legacy fallback for identity-less records.

## Tasks validated

- ✓ `t1`
- ✓ `t2`
- ✓ `t3`
- ✓ `t4`
- ✓ `t5`
- ✓ `t6`

**Tests:** [TESTS.md](TESTS.md) — what the gate ran for each Task, and what each test case did.

## Changes

- `vscode-plugin/src/chat/__tests__/chat-queue-setup.test.ts` — **insrc-build** (2026-12-12T05:28:20.291Z)
- `vscode-plugin/src/chat/chat-queue-setup.ts` — **insrc-build** (2026-12-12T05:28:20.291Z)
- `vscode-plugin/src/chat/__tests__/session-lock.test.ts` — **insrc-build** (2026-12-12T05:28:20.291Z)
- `vscode-plugin/src/chat/session-lock.ts` — **insrc-build** (2026-12-12T05:28:20.291Z)
- `vscode-plugin/src/chat/session-store.ts` — **insrc-build** (2026-12-12T05:28:20.291Z)
- `vscode-plugin/src/chat/__tests__/turn-lifecycle.test.ts` — **insrc-build** (2026-12-12T05:28:20.291Z)
- `vscode-plugin/src/chat/turn-lifecycle.ts` — **insrc-build** (2026-12-12T05:28:20.291Z)
- `vscode-plugin/src/chat/__tests__/chat-panel.test.ts` — **insrc-build** (2026-12-12T05:28:20.291Z)
- `vscode-plugin/src/chat/chat-panel.ts` — **insrc-build** (2026-12-12T05:28:20.291Z)
- `vscode-plugin/src/extension.ts` — **insrc-build** (2026-12-12T05:28:20.291Z)
- `vscode-plugin/src/chat/__tests__/extension-chat-wiring.test.ts` — **insrc-build** (2026-12-12T05:28:20.291Z)
- `.insrc/artifacts/ISSUE-056392991699e275.json` — **insrc-build** (2026-12-12T05:28:20.291Z)
- `.insrc/artifacts/ISSUE-056392991699e275.log.jsonl` — **insrc-build** (2026-12-12T05:28:20.291Z)
- `.insrc/artifacts/LLD-ef5bf06eac921582-s1.json` — **insrc-build** (2026-12-12T05:28:20.291Z)
- `.insrc/artifacts/LLD-ef5bf06eac921582-s1.log.jsonl` — **insrc-build** (2026-12-12T05:28:20.291Z)
- `.insrc/artifacts/PLAN-ef5bf06eac921582-s1.json` — **insrc-build** (2026-12-12T05:28:20.291Z)
- `.insrc/artifacts/PLAN-ef5bf06eac921582-s1.log.jsonl` — **insrc-build** (2026-12-12T05:28:20.291Z)
- `.insrc/artifacts/TASK-ef5bf06eac921582-s1-t1.json` — **insrc-build** (2026-12-12T05:28:20.291Z)
- `.insrc/artifacts/TASK-ef5bf06eac921582-s1-t2.json` — **insrc-build** (2026-12-12T05:28:20.291Z)
- `.insrc/artifacts/TASK-ef5bf06eac921582-s1-t3.json` — **insrc-build** (2026-12-12T05:28:20.291Z)
- `.insrc/artifacts/TASK-ef5bf06eac921582-s1-t4.json` — **insrc-build** (2026-12-12T05:28:20.291Z)
- `.insrc/artifacts/TASK-ef5bf06eac921582-s1-t5.json` — **insrc-build** (2026-12-12T05:28:20.291Z)
- `.insrc/artifacts/TASK-ef5bf06eac921582-s1-t6.json` — **insrc-build** (2026-12-12T05:28:20.291Z)
- `.insrc/artifacts/TASKS-ef5bf06eac921582-s1.json` — **insrc-build** (2026-12-12T05:28:20.291Z)
- `.insrc/artifacts/TASKS-ef5bf06eac921582-s1.log.jsonl` — **insrc-build** (2026-12-12T05:28:20.291Z)
- `docs/standalone/lld-approved-bugfix-issue-056392991699e275-recover-E20261211ef5bf06e/S001/PLAN.md` — **insrc-build** (2026-12-12T05:28:20.291Z)
- `docs/standalone/recover-chat-turns-whose-owning-window-E2026121105639299/ISSUE.md` — **insrc-build** (2026-12-12T05:28:20.291Z)
