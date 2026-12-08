<!-- insrc:artifact BUILD-dd79c32976299859-s3 -->

# Build (plan-driven) — Story s3

**Standalone:** no  ·  **Created:** 2026-12-07T13:51:07.672Z  ·  **Updated:** 2026-12-08T06:31:08.090Z

**Commit:** 236fd6c8c

## Summary

Epic impact: s1 sc1/sc2/sc5 pure sources match S001 qualification byte-for-byte; s2 sc3/controller/client/renderer and all affected predecessor tests remain authoritative. S003 T1-T11 passed registered gates. T12 completes the critical cross-task source review and fixes the history-key UTF16 versus Unicode code-point mismatch with persisted-reader/sc3/host+browser dedup regression at1024/1025 code points; no shared limit changed. Frozen source a368ddc7e2637a1d807d54c356e0170fec0e4875 passed canonical qualification1d4e9716-bae2-4d91-8b02-0069b6da68c7:1054/1054 across45 required/affected files, zero failure/skip/cancel/missing, all32 mappedT1-T11 cases found,87 source hashes unchanged. Canonical backend/workspace/native builds, extension host/webview typechecks+bundle and browser/CSP/import probes passed. Exact approved HLD/LLD/PLAN revision/content/document hashes, companion/log hashes and confirmed child cleanup bind qualification.json. SELF-REVIEW.md covers every task/ac1-ac4 and relationships. Real ext4 evidence has17SIGKILL+15native exception cases, complete-record cold digests, terminal+ready preservation through metadata saves, independent CAS/ownership/recovery and honest uncertainty. Native Chrome covers all outcomes, drafts/tabs/history, corrections, stale/future/readonly states and2300ms retry/fence/focus cases. Native p95 input29.6ms/tab35ms/full-host-to-browser-durable-ack182.83ms meets100/150/500 at1134707->1134818-byte head,100historical groups,32questions/32options, exact256KiB components and real Git guards. All raw samples retained; historical S002 evidence unchanged and current predecessor reruns isolated. Only legacy chat-panel uses force-exit; other45selected files close naturally except that disclosed fixture. No repository-wide sweep, installedVSCodeGUI, physical-power-loss or native-provider delivery claim. S004 production authoring, serial queue/protected compatibility cutover, old-host quiescence/downgrade fencing and provider continuation remain disabled. Initial final-gate MCP call timed out without recording a verdict; this retries the registered gate on identical qualified sources, without bypassing it. Human BUILD approval is required next.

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
- ✓ `t10`
- ✓ `t11`
- ✓ `t12`

**Tests:** [TESTS.md](TESTS.md) — what the gate ran for each Task, and what each test case did.

## Changes

- `vscode-plugin/src/chat/__tests__/qa-session-state.test.ts` — **insrc-build** (2026-12-08T06:31:08.090Z)
- `vscode-plugin/src/chat/qa-session-state.ts` — **insrc-build** (2026-12-08T06:31:08.090Z)
- `.insrc/artifacts/TASK-dd79c32976299859-s3-t1.json` — **insrc-build** (2026-12-08T06:31:08.090Z)
- `.insrc/artifacts/TASK-dd79c32976299859-s3-t10.json` — **insrc-build** (2026-12-08T06:31:08.090Z)
- `.insrc/artifacts/TASK-dd79c32976299859-s3-t11.json` — **insrc-build** (2026-12-08T06:31:08.090Z)
- `.insrc/artifacts/TASK-dd79c32976299859-s3-t12.json` — **insrc-build** (2026-12-08T06:31:08.090Z)
- `.insrc/artifacts/TASK-dd79c32976299859-s3-t2.json` — **insrc-build** (2026-12-08T06:31:08.090Z)
- `.insrc/artifacts/TASK-dd79c32976299859-s3-t3.json` — **insrc-build** (2026-12-08T06:31:08.090Z)
- `.insrc/artifacts/TASK-dd79c32976299859-s3-t4.json` — **insrc-build** (2026-12-08T06:31:08.090Z)
- `.insrc/artifacts/TASK-dd79c32976299859-s3-t5.json` — **insrc-build** (2026-12-08T06:31:08.090Z)
- `.insrc/artifacts/TASK-dd79c32976299859-s3-t6.json` — **insrc-build** (2026-12-08T06:31:08.090Z)
- `.insrc/artifacts/TASK-dd79c32976299859-s3-t7.json` — **insrc-build** (2026-12-08T06:31:08.090Z)
- `.insrc/artifacts/TASK-dd79c32976299859-s3-t8.json` — **insrc-build** (2026-12-08T06:31:08.090Z)
- `.insrc/artifacts/TASK-dd79c32976299859-s3-t9.json` — **insrc-build** (2026-12-08T06:31:08.090Z)
- `.insrc/artifacts/TASKS-dd79c32976299859-s3.json` — **insrc-build** (2026-12-08T06:31:08.090Z)
- `.insrc/artifacts/TASKS-dd79c32976299859-s3.log.jsonl` — **insrc-build** (2026-12-08T06:31:08.090Z)
- `vscode-plugin/src/chat/__tests__/qa-session-files.integration.test.ts` — **insrc-build** (2026-12-08T06:31:08.090Z)
- `vscode-plugin/src/chat/__tests__/qa-session-files.test.ts` — **insrc-build** (2026-12-08T06:31:08.090Z)
- `vscode-plugin/src/chat/qa-session-files.ts` — **insrc-build** (2026-12-08T06:31:08.090Z)
- `vscode-plugin/src/chat/session-file-lock.ts` — **insrc-build** (2026-12-08T06:31:08.090Z)
- `vscode-plugin/src/chat/session-file-store.ts` — **insrc-build** (2026-12-08T06:31:08.090Z)
- `vscode-plugin/src/chat/__tests__/qa-session-fixture.ts` — **insrc-build** (2026-12-08T06:31:08.090Z)
- `vscode-plugin/src/chat/__tests__/qa-session-guards.test.ts` — **insrc-build** (2026-12-08T06:31:08.090Z)
- `vscode-plugin/src/chat/qa-session-guards.ts` — **insrc-build** (2026-12-08T06:31:08.090Z)
- `vscode-plugin/src/chat/session-store.ts` — **insrc-build** (2026-12-08T06:31:08.090Z)
- `vscode-plugin/src/chat/__tests__/merged-session-store.test.ts` — **insrc-build** (2026-12-08T06:31:08.090Z)
- `vscode-plugin/src/chat/__tests__/qa-session-store.test.ts` — **insrc-build** (2026-12-08T06:31:08.090Z)
- `vscode-plugin/src/chat/qa-session-store.ts` — **insrc-build** (2026-12-08T06:31:08.090Z)
- `vscode-plugin/src/chat/__tests__/qa-session-host.test.ts` — **insrc-build** (2026-12-08T06:31:08.090Z)
- `vscode-plugin/src/chat/render-registry.ts` — **insrc-build** (2026-12-08T06:31:08.090Z)
- `vscode-plugin/src/chat/__tests__/qa-session-routing.test.ts` — **insrc-build** (2026-12-08T06:31:08.090Z)
- `vscode-plugin/src/chat/qa-session-routing.ts` — **insrc-build** (2026-12-08T06:31:08.090Z)
- `vscode-plugin/src/extension.ts` — **insrc-build** (2026-12-08T06:31:08.090Z)
- `vscode-plugin/src/chat/__tests__/qa-session-history.test.ts` — **insrc-build** (2026-12-08T06:31:08.090Z)
- `vscode-plugin/src/chat/__tests__/qa-session-panel-fixture.ts` — **insrc-build** (2026-12-08T06:31:08.090Z)
- `vscode-plugin/src/chat/chat-panel.ts` — **insrc-build** (2026-12-08T06:31:08.090Z)
- `vscode-plugin/src/chat/protocol.ts` — **insrc-build** (2026-12-08T06:31:08.090Z)
- `vscode-plugin/src/chat/qa-history-key.ts` — **insrc-build** (2026-12-08T06:31:08.090Z)
- `vscode-plugin/src/chat/qa-session-history.ts` — **insrc-build** (2026-12-08T06:31:08.090Z)
- `vscode-plugin/src/chat/qa-widget-renderer.ts` — **insrc-build** (2026-12-08T06:31:08.090Z)
- `vscode-plugin/src/chat/transcript-pager.ts` — **insrc-build** (2026-12-08T06:31:08.090Z)
- `vscode-plugin/src/chat/__tests__/chat-panel.test.ts` — **insrc-build** (2026-12-08T06:31:08.090Z)
- `vscode-plugin/src/chat/__tests__/chat-shell.test.ts` — **insrc-build** (2026-12-08T06:31:08.090Z)
- `vscode-plugin/src/chat/__tests__/qa-session-restoration.test.ts` — **insrc-build** (2026-12-08T06:31:08.090Z)
- `docs/epics/present-structured-q-chat-E20261206dd79c329/S003/evidence/native-crash-boundaries.json` — **insrc-build** (2026-12-08T06:31:08.090Z)
- `vscode-plugin/src/chat/__tests__/qa-session-crash-child.ts` — **insrc-build** (2026-12-08T06:31:08.090Z)
- `vscode-plugin/src/chat/__tests__/qa-session-recovery.test.ts` — **insrc-build** (2026-12-08T06:31:08.090Z)
- `vscode-plugin/src/chat/session-row-backup.ts` — **insrc-build** (2026-12-08T06:31:08.090Z)
- `vscode-plugin/src/chat/__tests__/qa-native-temp.ts` — **insrc-build** (2026-12-08T06:31:08.090Z)
- `docs/epics/present-structured-q-chat-E20261206dd79c329/S003/evidence/native-browser-restoration.json` — **insrc-build** (2026-12-08T06:31:08.090Z)
- `docs/epics/present-structured-q-chat-E20261206dd79c329/S003/evidence/native-browser-retries.json` — **insrc-build** (2026-12-08T06:31:08.090Z)
- `vscode-plugin/src/chat/__tests__/qa-session-browser.test.ts` — **insrc-build** (2026-12-08T06:31:08.090Z)
- `vscode-plugin/src/chat/__tests__/qa-widget-browser-fixture.ts` — **insrc-build** (2026-12-08T06:31:08.090Z)
- `vscode-plugin/src/chat/__tests__/qa-widget-evidence.ts` — **insrc-build** (2026-12-08T06:31:08.090Z)
- `docs/epics/present-structured-q-chat-E20261206dd79c329/S003/evidence/native-performance.json` — **insrc-build** (2026-12-08T06:31:08.090Z)
- `vscode-plugin/src/chat/__tests__/qa-session-performance.test.ts` — **insrc-build** (2026-12-08T06:31:08.090Z)
- `vscode-plugin/src/chat/__tests__/qa-widget-performance.test.ts` — **insrc-build** (2026-12-08T06:31:08.090Z)
- `vscode-plugin/src/chat/__tests__/qa-widget-timing.ts` — **insrc-build** (2026-12-08T06:31:08.090Z)
- `docs/epics/present-structured-q-chat-E20261206dd79c329/S003/evidence/SELF-REVIEW.md` — **insrc-build** (2026-12-08T06:31:08.090Z)
- `docs/epics/present-structured-q-chat-E20261206dd79c329/S003/evidence/qualify-s003.mjs` — **insrc-build** (2026-12-08T06:31:08.090Z)
- `docs/epics/present-structured-q-chat-E20261206dd79c329/S003/evidence/predecessor/browser-interactions.json` — **insrc-build** (2026-12-08T06:31:08.090Z)
- `docs/epics/present-structured-q-chat-E20261206dd79c329/S003/evidence/predecessor/browser-layouts.json` — **insrc-build** (2026-12-08T06:31:08.090Z)
- `docs/epics/present-structured-q-chat-E20261206dd79c329/S003/evidence/predecessor/native-dark-1100-top.png` — **insrc-build** (2026-12-08T06:31:08.090Z)
- `docs/epics/present-structured-q-chat-E20261206dd79c329/S003/evidence/predecessor/native-dark-1100.png` — **insrc-build** (2026-12-08T06:31:08.090Z)
- `docs/epics/present-structured-q-chat-E20261206dd79c329/S003/evidence/predecessor/native-dark-360-top.png` — **insrc-build** (2026-12-08T06:31:08.090Z)
- `docs/epics/present-structured-q-chat-E20261206dd79c329/S003/evidence/predecessor/native-dark-360.png` — **insrc-build** (2026-12-08T06:31:08.090Z)
- `docs/epics/present-structured-q-chat-E20261206dd79c329/S003/evidence/predecessor/native-high-contrast-1100-top.png` — **insrc-build** (2026-12-08T06:31:08.090Z)
- `docs/epics/present-structured-q-chat-E20261206dd79c329/S003/evidence/predecessor/native-high-contrast-1100.png` — **insrc-build** (2026-12-08T06:31:08.090Z)
- `docs/epics/present-structured-q-chat-E20261206dd79c329/S003/evidence/predecessor/native-high-contrast-360-top.png` — **insrc-build** (2026-12-08T06:31:08.090Z)
- `docs/epics/present-structured-q-chat-E20261206dd79c329/S003/evidence/predecessor/native-high-contrast-360.png` — **insrc-build** (2026-12-08T06:31:08.090Z)
- `docs/epics/present-structured-q-chat-E20261206dd79c329/S003/evidence/predecessor/native-light-1100-top.png` — **insrc-build** (2026-12-08T06:31:08.090Z)
- `docs/epics/present-structured-q-chat-E20261206dd79c329/S003/evidence/predecessor/native-light-1100.png` — **insrc-build** (2026-12-08T06:31:08.090Z)
- `docs/epics/present-structured-q-chat-E20261206dd79c329/S003/evidence/predecessor/native-light-360-top.png` — **insrc-build** (2026-12-08T06:31:08.090Z)
- `docs/epics/present-structured-q-chat-E20261206dd79c329/S003/evidence/predecessor/native-light-360.png` — **insrc-build** (2026-12-08T06:31:08.090Z)
- `docs/epics/present-structured-q-chat-E20261206dd79c329/S003/evidence/predecessor/performance-delayed.json` — **insrc-build** (2026-12-08T06:31:08.090Z)
- `docs/epics/present-structured-q-chat-E20261206dd79c329/S003/evidence/predecessor/performance.json` — **insrc-build** (2026-12-08T06:31:08.090Z)
- `docs/epics/present-structured-q-chat-E20261206dd79c329/S003/evidence/qualification.json` — **insrc-build** (2026-12-08T06:31:08.090Z)
- `docs/epics/present-structured-q-chat-E20261206dd79c329/S003/evidence/t3-compatibility/README.md` — **insrc-build** (2026-12-08T06:31:08.090Z)
- `docs/epics/present-structured-q-chat-E20261206dd79c329/S003/evidence/t3-compatibility/browser-interactions.json` — **insrc-build** (2026-12-08T06:31:08.090Z)
- `docs/epics/present-structured-q-chat-E20261206dd79c329/S003/evidence/t3-compatibility/browser-layouts.json` — **insrc-build** (2026-12-08T06:31:08.090Z)
- `docs/epics/present-structured-q-chat-E20261206dd79c329/S003/evidence/t3-compatibility/native-dark-1100-top.png` — **insrc-build** (2026-12-08T06:31:08.090Z)
- `docs/epics/present-structured-q-chat-E20261206dd79c329/S003/evidence/t3-compatibility/native-dark-1100.png` — **insrc-build** (2026-12-08T06:31:08.090Z)
- `docs/epics/present-structured-q-chat-E20261206dd79c329/S003/evidence/t3-compatibility/native-high-contrast-1100-top.png` — **insrc-build** (2026-12-08T06:31:08.090Z)
- `docs/epics/present-structured-q-chat-E20261206dd79c329/S003/evidence/t3-compatibility/native-high-contrast-1100.png` — **insrc-build** (2026-12-08T06:31:08.090Z)
- `docs/epics/present-structured-q-chat-E20261206dd79c329/S003/evidence/t3-compatibility/native-high-contrast-360-top.png` — **insrc-build** (2026-12-08T06:31:08.090Z)
- `docs/epics/present-structured-q-chat-E20261206dd79c329/S003/evidence/t3-compatibility/native-high-contrast-360.png` — **insrc-build** (2026-12-08T06:31:08.090Z)
- `docs/epics/present-structured-q-chat-E20261206dd79c329/S003/evidence/t3-compatibility/native-light-1100.png` — **insrc-build** (2026-12-08T06:31:08.090Z)
- `docs/epics/present-structured-q-chat-E20261206dd79c329/S003/evidence/t3-compatibility/native-light-360-top.png` — **insrc-build** (2026-12-08T06:31:08.090Z)
- `docs/epics/present-structured-q-chat-E20261206dd79c329/S003/evidence/t3-compatibility/native-light-360.png` — **insrc-build** (2026-12-08T06:31:08.090Z)
