<!-- insrc:artifact BUILD-dd79c32976299859-s3 -->

# Build (plan-driven) — Story s3

**Standalone:** no  ·  **Created:** 2026-12-07T13:51:07.672Z  ·  **Updated:** 2026-12-08T05:45:19.372Z

**Commit:** 7d54b6f1c

## Summary

Epic impact: s1 sc1/sc2/sc5 and s2 sc3/controller semantics remain unchanged; T1-T8 passed. T9 addresses the previous gate's evidence gaps in full: fresh independent process readers now hash the entire canonical restored record (all identity/request/draft/tab/terminal/delivery fields), and every crash result is compared to independently constructed exact old/new expectations. Metadata crash cases begin with an acknowledged draft followed by resolved+ready intent, then prove the complete terminal aggregate survives the generic rewrite. Native storage now lives under checkout .insrc/tmp/qa-native on verified ext4 (statfs0xef53, findmnt ext4), not memory-backed /tmp. The retained matrix covers17 actual SIGKILL boundaries plus15 native exception cases: head read, backup stat, real row append and sync, existing head/file and directory sync, exclusive-before/partial-write, temp sync, rename before/after, postpublication head read/file-sync/directory-sync and failed owned-temp cleanup. Each exception is asserted reached and cold recovery checks complete-record hashes; prepublication failures preserve exact canonical bytes, uncertain publication never returns storage-refused, and idempotent terminal retries cannot republish. Independent writers, live-lock refusal and reclaim after awaited exit, stale CAS/current state, historical resolution uniqueness, equal-size/equal-mtime exact reads, real controller ambiguity/no-ack, and exact-digest/obsolete/malformed backup cases all pass. Final canonical run00e60f88-0daf-4791-8cf6-fe32da9249cb passed all required native cases; affected storage/guards/routing/restoration suites passed preceding runs. Evidence native-crash-boundaries.json contains status/digests, not answers, and explicit Node/kernel/filesystem/process-exit scope. This qualifies local ext4 process loss and native I/O behavior, not physical power loss, provider delivery or installed VSCode GUI. No authoring/queue cutover enabled.

## Tasks validated

- ✓ `t1`
- ✓ `t2`
- ✓ `t3`
- ✓ `t4`
- ✓ `t5`
- ✓ `t6`
- ✓ `t7`
- ✓ `t8`
- ✓ `t9`

**Tests:** [TESTS.md](TESTS.md) — what the gate ran for each Task, and what each test case did.

## Changes

- `vscode-plugin/src/chat/__tests__/qa-session-state.test.ts` — **insrc-build** (2026-12-08T05:45:19.372Z)
- `vscode-plugin/src/chat/qa-session-state.ts` — **insrc-build** (2026-12-08T05:45:19.372Z)
- `.insrc/artifacts/TASK-dd79c32976299859-s3-t1.json` — **insrc-build** (2026-12-08T05:45:19.372Z)
- `.insrc/artifacts/TASK-dd79c32976299859-s3-t10.json` — **insrc-build** (2026-12-08T05:45:19.372Z)
- `.insrc/artifacts/TASK-dd79c32976299859-s3-t11.json` — **insrc-build** (2026-12-08T05:45:19.372Z)
- `.insrc/artifacts/TASK-dd79c32976299859-s3-t12.json` — **insrc-build** (2026-12-08T05:45:19.372Z)
- `.insrc/artifacts/TASK-dd79c32976299859-s3-t2.json` — **insrc-build** (2026-12-08T05:45:19.372Z)
- `.insrc/artifacts/TASK-dd79c32976299859-s3-t3.json` — **insrc-build** (2026-12-08T05:45:19.372Z)
- `.insrc/artifacts/TASK-dd79c32976299859-s3-t4.json` — **insrc-build** (2026-12-08T05:45:19.372Z)
- `.insrc/artifacts/TASK-dd79c32976299859-s3-t5.json` — **insrc-build** (2026-12-08T05:45:19.372Z)
- `.insrc/artifacts/TASK-dd79c32976299859-s3-t6.json` — **insrc-build** (2026-12-08T05:45:19.372Z)
- `.insrc/artifacts/TASK-dd79c32976299859-s3-t7.json` — **insrc-build** (2026-12-08T05:45:19.372Z)
- `.insrc/artifacts/TASK-dd79c32976299859-s3-t8.json` — **insrc-build** (2026-12-08T05:45:19.372Z)
- `.insrc/artifacts/TASK-dd79c32976299859-s3-t9.json` — **insrc-build** (2026-12-08T05:45:19.372Z)
- `.insrc/artifacts/TASKS-dd79c32976299859-s3.json` — **insrc-build** (2026-12-08T05:45:19.372Z)
- `.insrc/artifacts/TASKS-dd79c32976299859-s3.log.jsonl` — **insrc-build** (2026-12-08T05:45:19.372Z)
- `vscode-plugin/src/chat/__tests__/qa-session-files.integration.test.ts` — **insrc-build** (2026-12-08T05:45:19.372Z)
- `vscode-plugin/src/chat/__tests__/qa-session-files.test.ts` — **insrc-build** (2026-12-08T05:45:19.372Z)
- `vscode-plugin/src/chat/qa-session-files.ts` — **insrc-build** (2026-12-08T05:45:19.372Z)
- `vscode-plugin/src/chat/session-file-lock.ts` — **insrc-build** (2026-12-08T05:45:19.372Z)
- `vscode-plugin/src/chat/session-file-store.ts` — **insrc-build** (2026-12-08T05:45:19.372Z)
- `vscode-plugin/src/chat/__tests__/qa-session-fixture.ts` — **insrc-build** (2026-12-08T05:45:19.372Z)
- `vscode-plugin/src/chat/__tests__/qa-session-guards.test.ts` — **insrc-build** (2026-12-08T05:45:19.372Z)
- `vscode-plugin/src/chat/qa-session-guards.ts` — **insrc-build** (2026-12-08T05:45:19.372Z)
- `vscode-plugin/src/chat/session-store.ts` — **insrc-build** (2026-12-08T05:45:19.372Z)
- `vscode-plugin/src/chat/__tests__/merged-session-store.test.ts` — **insrc-build** (2026-12-08T05:45:19.372Z)
- `vscode-plugin/src/chat/__tests__/qa-session-store.test.ts` — **insrc-build** (2026-12-08T05:45:19.372Z)
- `vscode-plugin/src/chat/qa-session-store.ts` — **insrc-build** (2026-12-08T05:45:19.372Z)
- `vscode-plugin/src/chat/__tests__/qa-session-host.test.ts` — **insrc-build** (2026-12-08T05:45:19.372Z)
- `vscode-plugin/src/chat/render-registry.ts` — **insrc-build** (2026-12-08T05:45:19.372Z)
- `vscode-plugin/src/chat/__tests__/qa-session-routing.test.ts` — **insrc-build** (2026-12-08T05:45:19.372Z)
- `vscode-plugin/src/chat/qa-session-routing.ts` — **insrc-build** (2026-12-08T05:45:19.372Z)
- `vscode-plugin/src/extension.ts` — **insrc-build** (2026-12-08T05:45:19.372Z)
- `vscode-plugin/src/chat/__tests__/qa-session-history.test.ts` — **insrc-build** (2026-12-08T05:45:19.372Z)
- `vscode-plugin/src/chat/__tests__/qa-session-panel-fixture.ts` — **insrc-build** (2026-12-08T05:45:19.372Z)
- `vscode-plugin/src/chat/chat-panel.ts` — **insrc-build** (2026-12-08T05:45:19.372Z)
- `vscode-plugin/src/chat/protocol.ts` — **insrc-build** (2026-12-08T05:45:19.372Z)
- `vscode-plugin/src/chat/qa-history-key.ts` — **insrc-build** (2026-12-08T05:45:19.372Z)
- `vscode-plugin/src/chat/qa-session-history.ts` — **insrc-build** (2026-12-08T05:45:19.372Z)
- `vscode-plugin/src/chat/qa-widget-renderer.ts` — **insrc-build** (2026-12-08T05:45:19.372Z)
- `vscode-plugin/src/chat/transcript-pager.ts` — **insrc-build** (2026-12-08T05:45:19.372Z)
- `vscode-plugin/src/chat/__tests__/chat-panel.test.ts` — **insrc-build** (2026-12-08T05:45:19.372Z)
- `vscode-plugin/src/chat/__tests__/chat-shell.test.ts` — **insrc-build** (2026-12-08T05:45:19.372Z)
- `vscode-plugin/src/chat/__tests__/qa-session-restoration.test.ts` — **insrc-build** (2026-12-08T05:45:19.372Z)
- `docs/epics/present-structured-q-chat-E20261206dd79c329/S003/evidence/native-crash-boundaries.json` — **insrc-build** (2026-12-08T05:45:19.372Z)
- `vscode-plugin/src/chat/__tests__/qa-session-crash-child.ts` — **insrc-build** (2026-12-08T05:45:19.372Z)
- `vscode-plugin/src/chat/__tests__/qa-session-recovery.test.ts` — **insrc-build** (2026-12-08T05:45:19.372Z)
- `vscode-plugin/src/chat/session-row-backup.ts` — **insrc-build** (2026-12-08T05:45:19.372Z)
- `vscode-plugin/src/chat/__tests__/qa-native-temp.ts` — **insrc-build** (2026-12-08T05:45:19.372Z)
