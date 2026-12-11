<!-- insrc:artifact BUILD-dd79c32976299859-s3 -->

# Build (plan-driven) — Story s3

**Standalone:** no  ·  **Created:** 2026-12-07T13:51:07.672Z  ·  **Updated:** 2026-12-08T13:49:23.778Z

**Commit:** ed8fdde6a

## Summary

Epic impact: S001 shared request/answer/outcome contracts and S002 widget/controller/retry/transport contracts remain unchanged; their affected tests pass again. This T12 correction within the open S003 build fixes the critical self-review finding: complete orphan tail rows could mask corrupt committed transcript rows. A shared physical-prefix validator now gates Q&A inspection/read/mutation and ordinary Q&A-bearing get/save before repair, preserving damaged evidence and refusing acknowledgements. Native regression uses real admission/activation, message and anchor corruption, orphan and torn tails, stale generic saves, duplicate rows and intact-prefix recovery. No relationship or UX change requires design regeneration. Frozen source 67a3590ae910e691d56597b96c3ce0df60302418 passed full qualification adc04f0a-eac1-41b4-aa57-bc470c89f5e0:1055/1055 across45 required/affected files with zero fail/skip/cancel/todo/missing,88 source hashes unchanged, all32 mapped T1-T11 cases found and owned child cleanup confirmed. Canonical backend/workspace/native builds, extension host/webview typechecks/bundle and CSP/import probes passed. Native ext417SIGKILL+15exception cases and real Chrome restore/retry cases passed; reference p95 input29.6ms/tab35ms/full-host-to-browser-durable-ack181.95ms meets100/150/500ms at1134707->1134818-byte head with100historical groups,32questions/32options and exact256KiB components. Evidence and updated self-review are under S003/evidence/qualification.json and SELF-REVIEW.md. Historical S002 evidence is unchanged; reruns isolated in S003. Limits: only legacy chat-panel uses force-exit; no repository-wide test sweep, installed VSCodeGUI, physical-power-loss or native-provider delivery qualification. S004 production authoring, protected queue cutover, old-host quiescence/downgrade fencing and provider continuation remain disabled. No duplicate issue was created. Human BUILD approval remains required.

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

- `vscode-plugin/src/chat/__tests__/qa-session-state.test.ts` — **insrc-build** (2026-12-08T13:49:23.778Z)
- `vscode-plugin/src/chat/qa-session-state.ts` — **insrc-build** (2026-12-08T13:49:23.778Z)
- `.insrc/artifacts/TASK-dd79c32976299859-s3-t1.json` — **insrc-build** (2026-12-08T13:49:23.778Z)
- `.insrc/artifacts/TASK-dd79c32976299859-s3-t10.json` — **insrc-build** (2026-12-08T13:49:23.778Z)
- `.insrc/artifacts/TASK-dd79c32976299859-s3-t11.json` — **insrc-build** (2026-12-08T13:49:23.778Z)
- `.insrc/artifacts/TASK-dd79c32976299859-s3-t12.json` — **insrc-build** (2026-12-08T13:49:23.778Z)
- `.insrc/artifacts/TASK-dd79c32976299859-s3-t2.json` — **insrc-build** (2026-12-08T13:49:23.778Z)
- `.insrc/artifacts/TASK-dd79c32976299859-s3-t3.json` — **insrc-build** (2026-12-08T13:49:23.778Z)
- `.insrc/artifacts/TASK-dd79c32976299859-s3-t4.json` — **insrc-build** (2026-12-08T13:49:23.778Z)
- `.insrc/artifacts/TASK-dd79c32976299859-s3-t5.json` — **insrc-build** (2026-12-08T13:49:23.778Z)
- `.insrc/artifacts/TASK-dd79c32976299859-s3-t6.json` — **insrc-build** (2026-12-08T13:49:23.778Z)
- `.insrc/artifacts/TASK-dd79c32976299859-s3-t7.json` — **insrc-build** (2026-12-08T13:49:23.778Z)
- `.insrc/artifacts/TASK-dd79c32976299859-s3-t8.json` — **insrc-build** (2026-12-08T13:49:23.778Z)
- `.insrc/artifacts/TASK-dd79c32976299859-s3-t9.json` — **insrc-build** (2026-12-08T13:49:23.778Z)
- `.insrc/artifacts/TASKS-dd79c32976299859-s3.json` — **insrc-build** (2026-12-08T13:49:23.778Z)
- `.insrc/artifacts/TASKS-dd79c32976299859-s3.log.jsonl` — **insrc-build** (2026-12-08T13:49:23.778Z)
- `vscode-plugin/src/chat/__tests__/qa-session-files.integration.test.ts` — **insrc-build** (2026-12-08T13:49:23.778Z)
- `vscode-plugin/src/chat/__tests__/qa-session-files.test.ts` — **insrc-build** (2026-12-08T13:49:23.778Z)
- `vscode-plugin/src/chat/qa-session-files.ts` — **insrc-build** (2026-12-08T13:49:23.778Z)
- `vscode-plugin/src/chat/session-file-lock.ts` — **insrc-build** (2026-12-08T13:49:23.778Z)
- `vscode-plugin/src/chat/session-file-store.ts` — **insrc-build** (2026-12-08T13:49:23.778Z)
- `vscode-plugin/src/chat/__tests__/qa-session-fixture.ts` — **insrc-build** (2026-12-08T13:49:23.778Z)
- `vscode-plugin/src/chat/__tests__/qa-session-guards.test.ts` — **insrc-build** (2026-12-08T13:49:23.778Z)
- `vscode-plugin/src/chat/qa-session-guards.ts` — **insrc-build** (2026-12-08T13:49:23.778Z)
- `vscode-plugin/src/chat/session-store.ts` — **insrc-build** (2026-12-08T13:49:23.778Z)
- `vscode-plugin/src/chat/__tests__/merged-session-store.test.ts` — **insrc-build** (2026-12-08T13:49:23.778Z)
- `vscode-plugin/src/chat/__tests__/qa-session-store.test.ts` — **insrc-build** (2026-12-08T13:49:23.778Z)
- `vscode-plugin/src/chat/qa-session-store.ts` — **insrc-build** (2026-12-08T13:49:23.778Z)
- `vscode-plugin/src/chat/__tests__/qa-session-host.test.ts` — **insrc-build** (2026-12-08T13:49:23.778Z)
- `vscode-plugin/src/chat/render-registry.ts` — **insrc-build** (2026-12-08T13:49:23.778Z)
- `vscode-plugin/src/chat/__tests__/qa-session-routing.test.ts` — **insrc-build** (2026-12-08T13:49:23.778Z)
- `vscode-plugin/src/chat/qa-session-routing.ts` — **insrc-build** (2026-12-08T13:49:23.778Z)
- `vscode-plugin/src/extension.ts` — **insrc-build** (2026-12-08T13:49:23.778Z)
- `vscode-plugin/src/chat/__tests__/qa-session-history.test.ts` — **insrc-build** (2026-12-08T13:49:23.778Z)
- `vscode-plugin/src/chat/__tests__/qa-session-panel-fixture.ts` — **insrc-build** (2026-12-08T13:49:23.778Z)
- `vscode-plugin/src/chat/chat-panel.ts` — **insrc-build** (2026-12-08T13:49:23.778Z)
- `vscode-plugin/src/chat/protocol.ts` — **insrc-build** (2026-12-08T13:49:23.778Z)
- `vscode-plugin/src/chat/qa-history-key.ts` — **insrc-build** (2026-12-08T13:49:23.778Z)
- `vscode-plugin/src/chat/qa-session-history.ts` — **insrc-build** (2026-12-08T13:49:23.778Z)
- `vscode-plugin/src/chat/qa-widget-renderer.ts` — **insrc-build** (2026-12-08T13:49:23.778Z)
- `vscode-plugin/src/chat/transcript-pager.ts` — **insrc-build** (2026-12-08T13:49:23.778Z)
- `vscode-plugin/src/chat/__tests__/chat-panel.test.ts` — **insrc-build** (2026-12-08T13:49:23.778Z)
- `vscode-plugin/src/chat/__tests__/chat-shell.test.ts` — **insrc-build** (2026-12-08T13:49:23.778Z)
- `vscode-plugin/src/chat/__tests__/qa-session-restoration.test.ts` — **insrc-build** (2026-12-08T13:49:23.778Z)
- `docs/epics/present-structured-q-chat-E20261206dd79c329/S003/evidence/native-crash-boundaries.json` — **insrc-build** (2026-12-08T13:49:23.778Z)
- `vscode-plugin/src/chat/__tests__/qa-session-crash-child.ts` — **insrc-build** (2026-12-08T13:49:23.778Z)
- `vscode-plugin/src/chat/__tests__/qa-session-recovery.test.ts` — **insrc-build** (2026-12-08T13:49:23.778Z)
- `vscode-plugin/src/chat/session-row-backup.ts` — **insrc-build** (2026-12-08T13:49:23.778Z)
- `vscode-plugin/src/chat/__tests__/qa-native-temp.ts` — **insrc-build** (2026-12-08T13:49:23.778Z)
- `docs/epics/present-structured-q-chat-E20261206dd79c329/S003/evidence/native-browser-restoration.json` — **insrc-build** (2026-12-08T13:49:23.778Z)
- `docs/epics/present-structured-q-chat-E20261206dd79c329/S003/evidence/native-browser-retries.json` — **insrc-build** (2026-12-08T13:49:23.778Z)
- `vscode-plugin/src/chat/__tests__/qa-session-browser.test.ts` — **insrc-build** (2026-12-08T13:49:23.778Z)
- `vscode-plugin/src/chat/__tests__/qa-widget-browser-fixture.ts` — **insrc-build** (2026-12-08T13:49:23.778Z)
- `vscode-plugin/src/chat/__tests__/qa-widget-evidence.ts` — **insrc-build** (2026-12-08T13:49:23.778Z)
- `docs/epics/present-structured-q-chat-E20261206dd79c329/S003/evidence/native-performance.json` — **insrc-build** (2026-12-08T13:49:23.778Z)
- `vscode-plugin/src/chat/__tests__/qa-session-performance.test.ts` — **insrc-build** (2026-12-08T13:49:23.778Z)
- `vscode-plugin/src/chat/__tests__/qa-widget-performance.test.ts` — **insrc-build** (2026-12-08T13:49:23.778Z)
- `vscode-plugin/src/chat/__tests__/qa-widget-timing.ts` — **insrc-build** (2026-12-08T13:49:23.778Z)
- `docs/epics/present-structured-q-chat-E20261206dd79c329/S003/evidence/SELF-REVIEW.md` — **insrc-build** (2026-12-08T13:49:23.778Z)
- `docs/epics/present-structured-q-chat-E20261206dd79c329/S003/evidence/qualify-s003.mjs` — **insrc-build** (2026-12-08T13:49:23.778Z)
- `docs/epics/present-structured-q-chat-E20261206dd79c329/S003/evidence/predecessor/browser-interactions.json` — **insrc-build** (2026-12-08T13:49:23.778Z)
- `docs/epics/present-structured-q-chat-E20261206dd79c329/S003/evidence/predecessor/browser-layouts.json` — **insrc-build** (2026-12-08T13:49:23.778Z)
- `docs/epics/present-structured-q-chat-E20261206dd79c329/S003/evidence/predecessor/native-dark-1100-top.png` — **insrc-build** (2026-12-08T13:49:23.778Z)
- `docs/epics/present-structured-q-chat-E20261206dd79c329/S003/evidence/predecessor/native-dark-1100.png` — **insrc-build** (2026-12-08T13:49:23.778Z)
- `docs/epics/present-structured-q-chat-E20261206dd79c329/S003/evidence/predecessor/native-dark-360-top.png` — **insrc-build** (2026-12-08T13:49:23.778Z)
- `docs/epics/present-structured-q-chat-E20261206dd79c329/S003/evidence/predecessor/native-dark-360.png` — **insrc-build** (2026-12-08T13:49:23.778Z)
- `docs/epics/present-structured-q-chat-E20261206dd79c329/S003/evidence/predecessor/native-high-contrast-1100-top.png` — **insrc-build** (2026-12-08T13:49:23.778Z)
- `docs/epics/present-structured-q-chat-E20261206dd79c329/S003/evidence/predecessor/native-high-contrast-1100.png` — **insrc-build** (2026-12-08T13:49:23.778Z)
- `docs/epics/present-structured-q-chat-E20261206dd79c329/S003/evidence/predecessor/native-high-contrast-360-top.png` — **insrc-build** (2026-12-08T13:49:23.778Z)
- `docs/epics/present-structured-q-chat-E20261206dd79c329/S003/evidence/predecessor/native-high-contrast-360.png` — **insrc-build** (2026-12-08T13:49:23.778Z)
- `docs/epics/present-structured-q-chat-E20261206dd79c329/S003/evidence/predecessor/native-light-1100-top.png` — **insrc-build** (2026-12-08T13:49:23.778Z)
- `docs/epics/present-structured-q-chat-E20261206dd79c329/S003/evidence/predecessor/native-light-1100.png` — **insrc-build** (2026-12-08T13:49:23.778Z)
- `docs/epics/present-structured-q-chat-E20261206dd79c329/S003/evidence/predecessor/native-light-360-top.png` — **insrc-build** (2026-12-08T13:49:23.778Z)
- `docs/epics/present-structured-q-chat-E20261206dd79c329/S003/evidence/predecessor/native-light-360.png` — **insrc-build** (2026-12-08T13:49:23.778Z)
- `docs/epics/present-structured-q-chat-E20261206dd79c329/S003/evidence/predecessor/performance-delayed.json` — **insrc-build** (2026-12-08T13:49:23.778Z)
- `docs/epics/present-structured-q-chat-E20261206dd79c329/S003/evidence/predecessor/performance.json` — **insrc-build** (2026-12-08T13:49:23.778Z)
- `docs/epics/present-structured-q-chat-E20261206dd79c329/S003/evidence/qualification.json` — **insrc-build** (2026-12-08T13:49:23.778Z)
- `docs/epics/present-structured-q-chat-E20261206dd79c329/S003/evidence/t3-compatibility/README.md` — **insrc-build** (2026-12-08T13:49:23.778Z)
- `docs/epics/present-structured-q-chat-E20261206dd79c329/S003/evidence/t3-compatibility/browser-interactions.json` — **insrc-build** (2026-12-08T13:49:23.778Z)
- `docs/epics/present-structured-q-chat-E20261206dd79c329/S003/evidence/t3-compatibility/browser-layouts.json` — **insrc-build** (2026-12-08T13:49:23.778Z)
- `docs/epics/present-structured-q-chat-E20261206dd79c329/S003/evidence/t3-compatibility/native-dark-1100-top.png` — **insrc-build** (2026-12-08T13:49:23.778Z)
- `docs/epics/present-structured-q-chat-E20261206dd79c329/S003/evidence/t3-compatibility/native-dark-1100.png` — **insrc-build** (2026-12-08T13:49:23.778Z)
- `docs/epics/present-structured-q-chat-E20261206dd79c329/S003/evidence/t3-compatibility/native-high-contrast-1100-top.png` — **insrc-build** (2026-12-08T13:49:23.778Z)
- `docs/epics/present-structured-q-chat-E20261206dd79c329/S003/evidence/t3-compatibility/native-high-contrast-1100.png` — **insrc-build** (2026-12-08T13:49:23.778Z)
- `docs/epics/present-structured-q-chat-E20261206dd79c329/S003/evidence/t3-compatibility/native-high-contrast-360-top.png` — **insrc-build** (2026-12-08T13:49:23.778Z)
- `docs/epics/present-structured-q-chat-E20261206dd79c329/S003/evidence/t3-compatibility/native-high-contrast-360.png` — **insrc-build** (2026-12-08T13:49:23.778Z)
- `docs/epics/present-structured-q-chat-E20261206dd79c329/S003/evidence/t3-compatibility/native-light-1100.png` — **insrc-build** (2026-12-08T13:49:23.778Z)
- `docs/epics/present-structured-q-chat-E20261206dd79c329/S003/evidence/t3-compatibility/native-light-360-top.png` — **insrc-build** (2026-12-08T13:49:23.778Z)
- `docs/epics/present-structured-q-chat-E20261206dd79c329/S003/evidence/t3-compatibility/native-light-360.png` — **insrc-build** (2026-12-08T13:49:23.778Z)
- `vscode-plugin/src/chat/qa-session-rows.ts` — **insrc-build** (2026-12-08T13:49:23.778Z)
