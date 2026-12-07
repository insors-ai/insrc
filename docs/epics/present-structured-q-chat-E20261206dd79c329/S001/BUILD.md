<!-- insrc:artifact BUILD-dd79c32976299859-s1 -->

# Build (plan-driven) — Story s1

**Standalone:** no  ·  **Created:** 2026-12-06T18:36:49.284Z  ·  **Updated:** 2026-12-07T04:14:54.625Z

**Commit:** eba975894

## Summary

Implemented S001 sc1/sc2/sc5: closed schema-derived Q&A contracts/validation, a revisioned memory store, bounded opt-in assistant decoding across Claude/Codex/Vibe and cursor-paired live/resume/observer transport. Production authoring remains disabled; no widget, durable QA head, queue cutover or provider continuation is enabled.

Critical self-review fixes: resolution ids cannot be reused across a session's historical records, while original-record retries stay idempotent. Exact-256-KiB request envelopes now support the mandatory LF/CRLF framing using at most two bytes of carry; raw JSON and canonical payload limits remain unchanged. Regressions verify collisions leave records unchanged and test exact-size framing, terminal EOF, chunk/checkpoint restoration and oversized-input recovery.

Qualified source f118ff40741971779ed37ba50aafd418e44788de passed backend build, extension host/webview typechecks, extension bundle, pure browser import-boundary probe and 779/779 tests across 20 files (zero skips/cancellations/failures). Full 20-case semantic matrix and all request variants/mixed groups across three provider fixtures remain covered. Every literal top-level case is verified in retained TAP logs. Earlier incomplete all-forced counts are superseded; 19 files finish normally, only chat-panel uses forced exit, with no claim of natural handle disposal within that legacy fixture. Approved HLD r3/LLD r2/PLAN r1 bindings, source/log hashes and confirmed child cleanup are retained in [qualification evidence](./evidence/qualification.json) and [self-review](./evidence/SELF-REVIEW.md). Provider support is fixture-proven only; S004 native qualification remains outstanding.

## Tasks validated

- ✓ `t1`
- ✓ `t2`
- ✓ `t3`
- ✓ `t4`
- ✓ `t5`
- ✓ `t6`
- ✓ `t7`

**Tests:** [TESTS.md](TESTS.md) — what the gate ran for each Task, and what each test case did.

## Changes

- `src/shared/__tests__/chat-qa-schema.test.ts` — **insrc-build** (2026-12-07T04:14:54.625Z)
- `src/shared/chat-qa-schema.ts` — **insrc-build** (2026-12-07T04:14:54.625Z)
- `src/shared/chat-qa.ts` — **insrc-build** (2026-12-07T04:14:54.625Z)
- `src/shared/__tests__/chat-qa-validation.test.ts` — **insrc-build** (2026-12-07T04:14:54.625Z)
- `src/shared/chat-qa-validation.ts` — **insrc-build** (2026-12-07T04:14:54.625Z)
- `src/shared/__tests__/chat-qa-state.test.ts` — **insrc-build** (2026-12-07T04:14:54.625Z)
- `src/shared/chat-qa-state.ts` — **insrc-build** (2026-12-07T04:14:54.625Z)
- `vscode-plugin/src/chat/__tests__/qa-envelope-decoder.test.ts` — **insrc-build** (2026-12-07T04:14:54.625Z)
- `vscode-plugin/src/chat/qa-envelope-decoder.ts` — **insrc-build** (2026-12-07T04:14:54.625Z)
- `vscode-plugin/src/chat/__tests__/qa-adapter.test.ts` — **insrc-build** (2026-12-07T04:14:54.625Z)
- `vscode-plugin/src/chat/cli-adapter.ts` — **insrc-build** (2026-12-07T04:14:54.625Z)
- `vscode-plugin/src/chat/markers.ts` — **insrc-build** (2026-12-07T04:14:54.625Z)
- `vscode-plugin/src/chat/protocol-contract.ts` — **insrc-build** (2026-12-07T04:14:54.625Z)
- `vscode-plugin/src/chat/stream-events.ts` — **insrc-build** (2026-12-07T04:14:54.625Z)
- `vscode-plugin/src/chat/__tests__/chat-panel.test.ts` — **insrc-build** (2026-12-07T04:14:54.625Z)
- `vscode-plugin/src/chat/chat-panel.ts` — **insrc-build** (2026-12-07T04:14:54.625Z)
- `vscode-plugin/src/chat/session-store.ts` — **insrc-build** (2026-12-07T04:14:54.625Z)
- `vscode-plugin/src/chat/turn-lifecycle.ts` — **insrc-build** (2026-12-07T04:14:54.625Z)
- `docs/epics/present-structured-q-chat-E20261206dd79c329/S001/evidence/qualify-s001.mjs` — **insrc-build** (2026-12-07T04:14:54.625Z)
- `.insrc/artifacts/TASK-dd79c32976299859-s1-t1.json` — **insrc-build** (2026-12-07T04:14:54.625Z)
- `.insrc/artifacts/TASK-dd79c32976299859-s1-t2.json` — **insrc-build** (2026-12-07T04:14:54.625Z)
- `.insrc/artifacts/TASK-dd79c32976299859-s1-t3.json` — **insrc-build** (2026-12-07T04:14:54.625Z)
- `.insrc/artifacts/TASK-dd79c32976299859-s1-t4.json` — **insrc-build** (2026-12-07T04:14:54.625Z)
- `.insrc/artifacts/TASK-dd79c32976299859-s1-t5.json` — **insrc-build** (2026-12-07T04:14:54.625Z)
- `.insrc/artifacts/TASK-dd79c32976299859-s1-t6.json` — **insrc-build** (2026-12-07T04:14:54.625Z)
- `.insrc/artifacts/TASK-dd79c32976299859-s1-t7.json` — **insrc-build** (2026-12-07T04:14:54.625Z)
- `.insrc/artifacts/TASKS-dd79c32976299859-s1.json` — **insrc-build** (2026-12-07T04:14:54.625Z)
- `.insrc/artifacts/TASKS-dd79c32976299859-s1.log.jsonl` — **insrc-build** (2026-12-07T04:14:54.625Z)
- `docs/epics/present-structured-q-chat-E20261206dd79c329/S001/evidence/SELF-REVIEW.md` — **insrc-build** (2026-12-07T04:14:54.625Z)
- `docs/epics/present-structured-q-chat-E20261206dd79c329/S001/evidence/qualification.json` — **insrc-build** (2026-12-07T04:14:54.625Z)
