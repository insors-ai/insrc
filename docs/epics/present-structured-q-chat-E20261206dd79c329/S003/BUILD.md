<!-- insrc:artifact BUILD-dd79c32976299859-s3 -->

# Build (plan-driven) — Story s3

**Standalone:** no  ·  **Created:** 2026-12-07T13:51:07.672Z  ·  **Updated:** 2026-12-08T05:21:01.170Z

**Commit:** e2838a814

## Summary

Epic impact: s1 sc1/sc2/sc5 semantics remain unchanged and s2 sc3/renderer/client remain the single widget implementation. T1-T6 passed. T7 adds independently validated transcript-reference mapping keyed by full identity/hash, canonical terminal overlays and explicitly unconfirmed nonactionable snapshot fallback. The normal production host now inspects native session history under canonical repository scope, preserves row indices, fences async history by fresh session/view and shows current unresolved records outside the latest transcript window. Registry holds one widget per full identity and pager preserves pending DOM across trimming; QA never becomes assistant pin, permission or selection. Native history stays read-only at this task; editable restoration follows T8. No authoring admission, provider delivery, queue cutover or public IPC change. Canonical c5b0603a-7a71-497d-a80c-6aa4639fb56f passed new cases; affected registry/pager/protocol/renderer/admission suites passed in preceding runs and extension noEmit was clean.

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

- `vscode-plugin/src/chat/__tests__/qa-session-state.test.ts` — **insrc-build** (2026-12-08T05:21:01.170Z)
- `vscode-plugin/src/chat/qa-session-state.ts` — **insrc-build** (2026-12-08T05:21:01.170Z)
- `.insrc/artifacts/TASK-dd79c32976299859-s3-t1.json` — **insrc-build** (2026-12-08T05:21:01.170Z)
- `.insrc/artifacts/TASK-dd79c32976299859-s3-t10.json` — **insrc-build** (2026-12-08T05:21:01.170Z)
- `.insrc/artifacts/TASK-dd79c32976299859-s3-t11.json` — **insrc-build** (2026-12-08T05:21:01.170Z)
- `.insrc/artifacts/TASK-dd79c32976299859-s3-t12.json` — **insrc-build** (2026-12-08T05:21:01.170Z)
- `.insrc/artifacts/TASK-dd79c32976299859-s3-t2.json` — **insrc-build** (2026-12-08T05:21:01.170Z)
- `.insrc/artifacts/TASK-dd79c32976299859-s3-t3.json` — **insrc-build** (2026-12-08T05:21:01.170Z)
- `.insrc/artifacts/TASK-dd79c32976299859-s3-t4.json` — **insrc-build** (2026-12-08T05:21:01.170Z)
- `.insrc/artifacts/TASK-dd79c32976299859-s3-t5.json` — **insrc-build** (2026-12-08T05:21:01.170Z)
- `.insrc/artifacts/TASK-dd79c32976299859-s3-t6.json` — **insrc-build** (2026-12-08T05:21:01.170Z)
- `.insrc/artifacts/TASK-dd79c32976299859-s3-t7.json` — **insrc-build** (2026-12-08T05:21:01.170Z)
- `.insrc/artifacts/TASK-dd79c32976299859-s3-t8.json` — **insrc-build** (2026-12-08T05:21:01.170Z)
- `.insrc/artifacts/TASK-dd79c32976299859-s3-t9.json` — **insrc-build** (2026-12-08T05:21:01.170Z)
- `.insrc/artifacts/TASKS-dd79c32976299859-s3.json` — **insrc-build** (2026-12-08T05:21:01.170Z)
- `.insrc/artifacts/TASKS-dd79c32976299859-s3.log.jsonl` — **insrc-build** (2026-12-08T05:21:01.170Z)
- `vscode-plugin/src/chat/__tests__/qa-session-files.integration.test.ts` — **insrc-build** (2026-12-08T05:21:01.170Z)
- `vscode-plugin/src/chat/__tests__/qa-session-files.test.ts` — **insrc-build** (2026-12-08T05:21:01.170Z)
- `vscode-plugin/src/chat/qa-session-files.ts` — **insrc-build** (2026-12-08T05:21:01.170Z)
- `vscode-plugin/src/chat/session-file-lock.ts` — **insrc-build** (2026-12-08T05:21:01.170Z)
- `vscode-plugin/src/chat/session-file-store.ts` — **insrc-build** (2026-12-08T05:21:01.170Z)
- `vscode-plugin/src/chat/__tests__/qa-session-fixture.ts` — **insrc-build** (2026-12-08T05:21:01.170Z)
- `vscode-plugin/src/chat/__tests__/qa-session-guards.test.ts` — **insrc-build** (2026-12-08T05:21:01.170Z)
- `vscode-plugin/src/chat/qa-session-guards.ts` — **insrc-build** (2026-12-08T05:21:01.170Z)
- `vscode-plugin/src/chat/session-store.ts` — **insrc-build** (2026-12-08T05:21:01.170Z)
- `vscode-plugin/src/chat/__tests__/merged-session-store.test.ts` — **insrc-build** (2026-12-08T05:21:01.170Z)
- `vscode-plugin/src/chat/__tests__/qa-session-store.test.ts` — **insrc-build** (2026-12-08T05:21:01.170Z)
- `vscode-plugin/src/chat/qa-session-store.ts` — **insrc-build** (2026-12-08T05:21:01.170Z)
- `vscode-plugin/src/chat/__tests__/qa-session-host.test.ts` — **insrc-build** (2026-12-08T05:21:01.170Z)
- `vscode-plugin/src/chat/render-registry.ts` — **insrc-build** (2026-12-08T05:21:01.170Z)
- `vscode-plugin/src/chat/__tests__/qa-session-routing.test.ts` — **insrc-build** (2026-12-08T05:21:01.170Z)
- `vscode-plugin/src/chat/qa-session-routing.ts` — **insrc-build** (2026-12-08T05:21:01.170Z)
- `vscode-plugin/src/extension.ts` — **insrc-build** (2026-12-08T05:21:01.170Z)
- `vscode-plugin/src/chat/__tests__/qa-session-history.test.ts` — **insrc-build** (2026-12-08T05:21:01.170Z)
- `vscode-plugin/src/chat/__tests__/qa-session-panel-fixture.ts` — **insrc-build** (2026-12-08T05:21:01.170Z)
- `vscode-plugin/src/chat/chat-panel.ts` — **insrc-build** (2026-12-08T05:21:01.170Z)
- `vscode-plugin/src/chat/protocol.ts` — **insrc-build** (2026-12-08T05:21:01.170Z)
- `vscode-plugin/src/chat/qa-history-key.ts` — **insrc-build** (2026-12-08T05:21:01.170Z)
- `vscode-plugin/src/chat/qa-session-history.ts` — **insrc-build** (2026-12-08T05:21:01.170Z)
- `vscode-plugin/src/chat/qa-widget-renderer.ts` — **insrc-build** (2026-12-08T05:21:01.170Z)
- `vscode-plugin/src/chat/transcript-pager.ts` — **insrc-build** (2026-12-08T05:21:01.170Z)
