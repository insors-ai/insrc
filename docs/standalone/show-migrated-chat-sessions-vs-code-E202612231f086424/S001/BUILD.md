<!-- insrc:artifact BUILD-1f08642487739f72-s1 -->

# Build (standalone) — Story s1

**Standalone:** yes  ·  **Created:** 2026-12-23T11:02:19.685Z  ·  **Updated:** 2026-12-31T13:23:24.199Z

**Commit:** 54891d4c4

## Summary

Retained chats: one read-only file store per verified root behind one store, rows checked as they are handed out, and the panel permanently read-only for them. All eight tasks were validated on plan revision 5; the last code change is 54891d4c4, expanding a tool result whose command is null no longer throws (row-expand.ts, shared with every chat). The scripted real-data run was on f3b6e4458, before that change (17 chats, 249,516 rows, 0 placeholders; S001/SMOKE.md). The installed extension predates the merge and the fixes that followed and has not been rebuilt; the panel-host run, handover run, timing and window checks were not repeated.

## Tasks validated

- ✓ `s1`
- ✓ `t1`
- ✓ `t2`
- ✓ `t3`
- ✓ `t4`
- ✓ `t5`
- ✓ `t6`
- ✓ `t7`
- ✓ `t8`

**Tests:** [TESTS.md](TESTS.md) — what the gate ran for each Task, and what each test case did.

## Changes

- `vscode-plugin/src/chat/__tests__/chat-panel-retained.test.ts` — **insrc-build** (2026-12-31T13:23:24.199Z)
- `vscode-plugin/src/chat/__tests__/qa-retained-fixture.ts` — **insrc-build** (2026-12-31T13:23:24.199Z)
- `vscode-plugin/src/chat/__tests__/qa-retained-history.test.ts` — **insrc-build** (2026-12-31T13:23:24.199Z)
- `vscode-plugin/src/chat/chat-panel.ts` — **insrc-build** (2026-12-31T13:23:24.199Z)
- `vscode-plugin/src/chat/qa-custody-ledger.ts` — **insrc-build** (2026-12-31T13:23:24.199Z)
- `vscode-plugin/src/chat/qa-generation-stage.ts` — **insrc-build** (2026-12-31T13:23:24.199Z)
- `vscode-plugin/src/chat/qa-retained-history.ts` — **insrc-build** (2026-12-31T13:23:24.199Z)
- `vscode-plugin/src/extension.ts` — **insrc-build** (2026-12-31T13:23:24.199Z)
- `docs/standalone/show-migrated-chat-sessions-vs-code-E202612231f086424/S001/SMOKE.md` — **insrc-build** (2026-12-31T13:23:24.199Z)
- `vscode-plugin/src/chat/session-index.ts` — **insrc-build** (2026-12-31T13:23:24.199Z)
- `vscode-plugin/src/chat/__tests__/session-index.test.ts` — **insrc-build** (2026-12-31T13:23:24.199Z)
- `.insrc/artifacts/EPIC-1f08642487739f72.json` — **insrc-build** (2026-12-31T13:23:24.199Z)
- `.insrc/artifacts/EPIC-1f08642487739f72.log.jsonl` — **insrc-build** (2026-12-31T13:23:24.199Z)
- `.insrc/artifacts/ISSUE-1f08642487739f72.json` — **insrc-build** (2026-12-31T13:23:24.199Z)
- `.insrc/artifacts/ISSUE-1f08642487739f72.log.jsonl` — **insrc-build** (2026-12-31T13:23:24.199Z)
- `.insrc/artifacts/TASK-1f08642487739f72-s1-t1.json` — **insrc-build** (2026-12-31T13:23:24.199Z)
- `.insrc/artifacts/TASK-1f08642487739f72-s1-t2.json` — **insrc-build** (2026-12-31T13:23:24.199Z)
- `.insrc/artifacts/TASK-1f08642487739f72-s1-t3.json` — **insrc-build** (2026-12-31T13:23:24.199Z)
- `.insrc/artifacts/TASK-1f08642487739f72-s1-t4.json` — **insrc-build** (2026-12-31T13:23:24.199Z)
- `.insrc/artifacts/TASK-1f08642487739f72-s1-t5.json` — **insrc-build** (2026-12-31T13:23:24.199Z)
- `.insrc/artifacts/TASK-1f08642487739f72-s1-t6.json` — **insrc-build** (2026-12-31T13:23:24.199Z)
- `.insrc/artifacts/TASK-1f08642487739f72-s1-t7.json` — **insrc-build** (2026-12-31T13:23:24.199Z)
- `.insrc/artifacts/TASK-1f08642487739f72-s1-t8.json` — **insrc-build** (2026-12-31T13:23:24.199Z)
- `.insrc/artifacts/TASKS-1f08642487739f72-s1.json` — **insrc-build** (2026-12-31T13:23:24.199Z)
- `.insrc/artifacts/TASKS-1f08642487739f72-s1.log.jsonl` — **insrc-build** (2026-12-31T13:23:24.199Z)
- `docs/standalone/show-migrated-chat-sessions-vs-code-E202612231f086424/ISSUE.md` — **insrc-build** (2026-12-31T13:23:24.199Z)
- `AGENTS.md` — **insrc-build** (2026-12-31T13:23:24.199Z)
- `CLAUDE.md` — **insrc-build** (2026-12-31T13:23:24.199Z)
- `src/mcp/__tests__/fixtures/tool-surface.golden.json` — **insrc-build** (2026-12-31T13:23:24.199Z)
- `src/mcp/__tests__/present-dispatch.test.ts` — **insrc-build** (2026-12-31T13:23:24.199Z)
- `src/mcp/__tests__/present-steering.test.ts` — **insrc-build** (2026-12-31T13:23:24.199Z)
- `src/mcp/server.ts` — **insrc-build** (2026-12-31T13:23:24.199Z)
- `src/prompts/steering-block.md` — **insrc-build** (2026-12-31T13:23:24.199Z)
- `src/workflow/__tests__/pending.test.ts` — **insrc-build** (2026-12-31T13:23:24.199Z)
- `src/workflow/pending.ts` — **insrc-build** (2026-12-31T13:23:24.199Z)
- `vscode-plugin/src/chat/__tests__/chat-lock-panel.test.ts` — **insrc-build** (2026-12-31T13:23:24.199Z)
- `vscode-plugin/src/chat/__tests__/row-expand.test.ts` — **insrc-build** (2026-12-31T13:23:24.199Z)
- `vscode-plugin/src/chat/row-expand.ts` — **insrc-build** (2026-12-31T13:23:24.199Z)
