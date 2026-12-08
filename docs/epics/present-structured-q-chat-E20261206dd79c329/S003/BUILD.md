<!-- insrc:artifact BUILD-dd79c32976299859-s3 -->

# Build (plan-driven) — Story s3

**Standalone:** no  ·  **Created:** 2026-12-07T13:51:07.672Z  ·  **Updated:** 2026-12-08T05:01:36.096Z

**Commit:** e0037626a

## Summary

Epic impact: s1 sc1/sc2/sc5 and s2 sc3/controller/UX unchanged; T1-T5 passed. T6 supplies optional native capabilities/Memento refusal, flattened physical-owner forwarding, same-repo scope, Git guards and per-session routing/physical lock ordering. Native stores own one physical source; wrappers reference0..N sources, and sources register0..N known peers for all write/repair/retention checks. Earlier retention gap is fixed across all three extension stores; conflicting/unknown copies cannot be evicted into mutation authority. The latest root-identity gap is now fixed: changed configured-root canonical identity reports unknown and exists conservatively, never absent; native and ordinary I/O/locks use captured canonical directory paths, while guards still validate the configured binding. Generic Q&A replacement rechecks binding/peer/Git ownership before rename. This prevents legacy fallback promotion/re-admission and keeps cleanup scoped to the actually owned physical temp if a root symlink retargets during publication. New native test covers retarget before an operation, during dedicated publication and during ordinary metadata publication, with an unowned replacement-root PID temp, intact original acknowledged head and stale fallback; restoring the original binding resumes revision1 then commits revision2. Fresh canonical run1072aaa9-218c-4c51-b708-3b69ba9c0d54 passed eight suites, including root-retarget/all-root retention regressions and90/90 legacy merged-store cases; noEmit clean. No persisted owner ledger, IPC change, production authoring/provider dispatch or UI restoration is claimed; remaining tasks continue after this gate.

## Tasks validated

- ✓ `t1`
- ✓ `t2`
- ✓ `t3`
- ✓ `t4`
- ✓ `t5`
- ✓ `t6`

**Tests:** [TESTS.md](TESTS.md) — what the gate ran for each Task, and what each test case did.

## Changes

- `vscode-plugin/src/chat/__tests__/qa-session-state.test.ts` — **insrc-build** (2026-12-08T05:01:36.096Z)
- `vscode-plugin/src/chat/qa-session-state.ts` — **insrc-build** (2026-12-08T05:01:36.096Z)
- `.insrc/artifacts/TASK-dd79c32976299859-s3-t1.json` — **insrc-build** (2026-12-08T05:01:36.096Z)
- `.insrc/artifacts/TASK-dd79c32976299859-s3-t10.json` — **insrc-build** (2026-12-08T05:01:36.096Z)
- `.insrc/artifacts/TASK-dd79c32976299859-s3-t11.json` — **insrc-build** (2026-12-08T05:01:36.096Z)
- `.insrc/artifacts/TASK-dd79c32976299859-s3-t12.json` — **insrc-build** (2026-12-08T05:01:36.096Z)
- `.insrc/artifacts/TASK-dd79c32976299859-s3-t2.json` — **insrc-build** (2026-12-08T05:01:36.096Z)
- `.insrc/artifacts/TASK-dd79c32976299859-s3-t3.json` — **insrc-build** (2026-12-08T05:01:36.096Z)
- `.insrc/artifacts/TASK-dd79c32976299859-s3-t4.json` — **insrc-build** (2026-12-08T05:01:36.096Z)
- `.insrc/artifacts/TASK-dd79c32976299859-s3-t5.json` — **insrc-build** (2026-12-08T05:01:36.096Z)
- `.insrc/artifacts/TASK-dd79c32976299859-s3-t6.json` — **insrc-build** (2026-12-08T05:01:36.096Z)
- `.insrc/artifacts/TASK-dd79c32976299859-s3-t7.json` — **insrc-build** (2026-12-08T05:01:36.096Z)
- `.insrc/artifacts/TASK-dd79c32976299859-s3-t8.json` — **insrc-build** (2026-12-08T05:01:36.096Z)
- `.insrc/artifacts/TASK-dd79c32976299859-s3-t9.json` — **insrc-build** (2026-12-08T05:01:36.096Z)
- `.insrc/artifacts/TASKS-dd79c32976299859-s3.json` — **insrc-build** (2026-12-08T05:01:36.096Z)
- `.insrc/artifacts/TASKS-dd79c32976299859-s3.log.jsonl` — **insrc-build** (2026-12-08T05:01:36.096Z)
- `vscode-plugin/src/chat/__tests__/qa-session-files.integration.test.ts` — **insrc-build** (2026-12-08T05:01:36.096Z)
- `vscode-plugin/src/chat/__tests__/qa-session-files.test.ts` — **insrc-build** (2026-12-08T05:01:36.096Z)
- `vscode-plugin/src/chat/qa-session-files.ts` — **insrc-build** (2026-12-08T05:01:36.096Z)
- `vscode-plugin/src/chat/session-file-lock.ts` — **insrc-build** (2026-12-08T05:01:36.096Z)
- `vscode-plugin/src/chat/session-file-store.ts` — **insrc-build** (2026-12-08T05:01:36.096Z)
- `vscode-plugin/src/chat/__tests__/qa-session-fixture.ts` — **insrc-build** (2026-12-08T05:01:36.096Z)
- `vscode-plugin/src/chat/__tests__/qa-session-guards.test.ts` — **insrc-build** (2026-12-08T05:01:36.096Z)
- `vscode-plugin/src/chat/qa-session-guards.ts` — **insrc-build** (2026-12-08T05:01:36.096Z)
- `vscode-plugin/src/chat/session-store.ts` — **insrc-build** (2026-12-08T05:01:36.096Z)
- `vscode-plugin/src/chat/__tests__/merged-session-store.test.ts` — **insrc-build** (2026-12-08T05:01:36.096Z)
- `vscode-plugin/src/chat/__tests__/qa-session-store.test.ts` — **insrc-build** (2026-12-08T05:01:36.096Z)
- `vscode-plugin/src/chat/qa-session-store.ts` — **insrc-build** (2026-12-08T05:01:36.096Z)
- `vscode-plugin/src/chat/__tests__/qa-session-host.test.ts` — **insrc-build** (2026-12-08T05:01:36.096Z)
- `vscode-plugin/src/chat/render-registry.ts` — **insrc-build** (2026-12-08T05:01:36.096Z)
- `vscode-plugin/src/chat/__tests__/qa-session-routing.test.ts` — **insrc-build** (2026-12-08T05:01:36.096Z)
- `vscode-plugin/src/chat/qa-session-routing.ts` — **insrc-build** (2026-12-08T05:01:36.096Z)
- `vscode-plugin/src/extension.ts` — **insrc-build** (2026-12-08T05:01:36.096Z)
