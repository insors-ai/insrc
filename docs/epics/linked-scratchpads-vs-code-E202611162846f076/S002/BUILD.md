<!-- insrc:artifact BUILD-2846f076fd5f785f-s2 -->

# Build (plan-driven) — Story s2

**Standalone:** no  ·  **Created:** 2026-11-29T09:09:17.212Z  ·  **Updated:** 2026-11-29T14:49:24.774Z

**Commit:** 33be1cdd2

## Summary

Epic impact: S001 native Milkdown ownership, validation, saved-source isolation and safety contracts are retained. S002 full-corpus query qualification is implemented, but t14 is halted: supported-floor query p95 363.02ms and paint p95 552.70ms pass, while concurrent typing latest sustained acknowledgement 1581.10ms exceeds the unchanged 1500ms limit. Ordinary acknowledgement p95 1150.4ms and median render 66.85ms pass. Baseline without load passes. Original raw outcomes, failed prior attempts and hashes are committed in qualification/PERFORMANCE-BLOCKED.json; no current-version final qualification or t15 completion is claimed. Bounded exhaustive query yields and UI-cadenced load did not resolve the failure. Further native-validation redesign requires amended approved scope.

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
- ✓ `t13`
- ✗ `t14`

**Tests:** [TESTS.md](TESTS.md) — what the gate ran for each Task, and what each test case did.

## Changes

- `src/shared/__tests__/scratchpad-identity.test.ts` — **insrc-build** (2026-11-29T14:49:24.774Z)
- `src/shared/__tests__/scratchpad-list.test.ts` — **insrc-build** (2026-11-29T14:49:24.774Z)
- `src/shared/scratchpad-identity.ts` — **insrc-build** (2026-11-29T14:49:24.774Z)
- `src/shared/scratchpad-list.ts` — **insrc-build** (2026-11-29T14:49:24.774Z)
- `vscode-plugin/src/chat/scratch-identity.ts` — **insrc-build** (2026-11-29T14:49:24.774Z)
- `src/shared/__tests__/scratchpad-files.test.ts` — **insrc-build** (2026-11-29T14:49:24.774Z)
- `src/shared/scratchpad-files.ts` — **insrc-build** (2026-11-29T14:49:24.774Z)
- `vscode-plugin/src/chat/__tests__/fake-scratch-fs.ts` — **insrc-build** (2026-11-29T14:49:24.774Z)
- `vscode-plugin/src/chat/__tests__/scratch-store.test.ts` — **insrc-build** (2026-11-29T14:49:24.774Z)
- `vscode-plugin/src/chat/scratch-store.ts` — **insrc-build** (2026-11-29T14:49:24.774Z)
- `src/scratchpads/__tests__/projection.test.ts` — **insrc-build** (2026-11-29T14:49:24.774Z)
- `src/scratchpads/projection.ts` — **insrc-build** (2026-11-29T14:49:24.774Z)
- `vscode-plugin/src/panels/__tests__/scratch-card.test.ts` — **insrc-build** (2026-11-29T14:49:24.774Z)
- `vscode-plugin/src/panels/scratch-card.ts` — **insrc-build** (2026-11-29T14:49:24.774Z)
- `src/db/graph/store.ts` — **insrc-build** (2026-11-29T14:49:24.774Z)
- `src/scratchpads/__tests__/fixtures/crash-cache.ts` — **insrc-build** (2026-11-29T14:49:24.774Z)
- `src/scratchpads/__tests__/store.test.ts` — **insrc-build** (2026-11-29T14:49:24.774Z)
- `src/scratchpads/store.ts` — **insrc-build** (2026-11-29T14:49:24.774Z)
- `src/daemon/threads/scratchpad-index-worker.ts` — **insrc-build** (2026-11-29T14:49:24.774Z)
- `src/scratchpads/__tests__/fixtures/ingest-worker.ts` — **insrc-build** (2026-11-29T14:49:24.774Z)
- `src/scratchpads/__tests__/ingest-worker.test.ts` — **insrc-build** (2026-11-29T14:49:24.774Z)
- `src/scratchpads/__tests__/reconcile.test.ts` — **insrc-build** (2026-11-29T14:49:24.774Z)
- `src/scratchpads/reconcile.ts` — **insrc-build** (2026-11-29T14:49:24.774Z)
- `src/daemon/index.ts` — **insrc-build** (2026-11-29T14:49:24.774Z)
- `src/daemon/threads/__tests__/scratchpad-index-worker.test.ts` — **insrc-build** (2026-11-29T14:49:24.774Z)
- `src/daemon/threads/scratchpad-index.ts` — **insrc-build** (2026-11-29T14:49:24.774Z)
- `src/scratchpads/__tests__/query.test.ts` — **insrc-build** (2026-11-29T14:49:24.774Z)
- `src/scratchpads/query.ts` — **insrc-build** (2026-11-29T14:49:24.774Z)
- `src/daemon/threads/__tests__/scratchpad-query-workers.test.ts` — **insrc-build** (2026-11-29T14:49:24.774Z)
- `src/daemon/threads/__tests__/worker-stores.test.ts` — **insrc-build** (2026-11-29T14:49:24.774Z)
- `src/daemon/threads/scratchpad-query-worker.ts` — **insrc-build** (2026-11-29T14:49:24.774Z)
- `src/daemon/threads/scratchpad-query-workers.ts` — **insrc-build** (2026-11-29T14:49:24.774Z)
- `src/daemon/threads/supervisor.ts` — **insrc-build** (2026-11-29T14:49:24.774Z)
- `src/daemon/threads/workers.ts` — **insrc-build** (2026-11-29T14:49:24.774Z)
- `src/scratchpads/__tests__/query-service.test.ts` — **insrc-build** (2026-11-29T14:49:24.774Z)
- `src/scratchpads/query-service.ts` — **insrc-build** (2026-11-29T14:49:24.774Z)
- `src/daemon/__tests__/scratchpad-list-rpc.test.ts` — **insrc-build** (2026-11-29T14:49:24.774Z)
- `src/daemon/handler-runtime.ts` — **insrc-build** (2026-11-29T14:49:24.774Z)
- `src/daemon/repo-call-audit.ts` — **insrc-build** (2026-11-29T14:49:24.774Z)
- `src/daemon/scratchpad-list-rpc.ts` — **insrc-build** (2026-11-29T14:49:24.774Z)
- `src/daemon/server.ts` — **insrc-build** (2026-11-29T14:49:24.774Z)
- `src/daemon/threads/channel.ts` — **insrc-build** (2026-11-29T14:49:24.774Z)
- `src/daemon/threads/method-class.ts` — **insrc-build** (2026-11-29T14:49:24.774Z)
- `src/shared/ipc-error.ts` — **insrc-build** (2026-11-29T14:49:24.774Z)
- `src/shared/types.ts` — **insrc-build** (2026-11-29T14:49:24.774Z)
- `src/shared/__tests__/ipc-lane.test.ts` — **insrc-build** (2026-11-29T14:49:24.774Z)
- `src/shared/ipc-client.ts` — **insrc-build** (2026-11-29T14:49:24.774Z)
- `vscode-plugin/src/chat/__tests__/extension-chat-wiring.test.ts` — **insrc-build** (2026-11-29T14:49:24.774Z)
- `vscode-plugin/src/chat/__tests__/fake-scratch-list.ts` — **insrc-build** (2026-11-29T14:49:24.774Z)
- `vscode-plugin/src/chat/__tests__/scratch-host.test.ts` — **insrc-build** (2026-11-29T14:49:24.774Z)
- `vscode-plugin/src/chat/__tests__/scratch-list-client.test.ts` — **insrc-build** (2026-11-29T14:49:24.774Z)
- `vscode-plugin/src/chat/scratch-host.ts` — **insrc-build** (2026-11-29T14:49:24.774Z)
- `vscode-plugin/src/chat/scratch-list-client.ts` — **insrc-build** (2026-11-29T14:49:24.774Z)
- `vscode-plugin/src/extension.ts` — **insrc-build** (2026-11-29T14:49:24.774Z)
- `vscode-plugin/src/panels/__tests__/fixtures/scratch-editor-authoring-host.ts` — **insrc-build** (2026-11-29T14:49:24.774Z)
- `vscode-plugin/src/panels/__tests__/scratch-panel.test.ts` — **insrc-build** (2026-11-29T14:49:24.774Z)
- `vscode-plugin/src/panels/scratch-panels.ts` — **insrc-build** (2026-11-29T14:49:24.774Z)
- `vscode-plugin/src/panels/__tests__/scratch-editor-native.test.ts` — **insrc-build** (2026-11-29T14:49:24.774Z)
- `vscode-plugin/src/panels/__tests__/scratch-refresh.test.ts` — **insrc-build** (2026-11-29T14:49:24.774Z)
- `vscode-plugin/src/panels/scratch-editor-native.ts` — **insrc-build** (2026-11-29T14:49:24.774Z)
- `vscode-plugin/src/panels/scratch-refresh.ts` — **insrc-build** (2026-11-29T14:49:24.774Z)
- `vscode-plugin/src/chat/__tests__/chat-panel.test.ts` — **insrc-build** (2026-11-29T14:49:24.774Z)
- `vscode-plugin/src/chat/chat-panel.ts` — **insrc-build** (2026-11-29T14:49:24.774Z)
- `vscode-plugin/src/chat/protocol.ts` — **insrc-build** (2026-11-29T14:49:24.774Z)
- `vscode-plugin/src/panels/__tests__/fixtures/scratch-browser-runner.ts` — **insrc-build** (2026-11-29T14:49:24.774Z)
- `vscode-plugin/src/panels/__tests__/fixtures/scratch-native-cdp.ts` — **insrc-build** (2026-11-29T14:49:24.774Z)
- `vscode-plugin/src/panels/__tests__/scratch-list-browser.test.ts` — **insrc-build** (2026-11-29T14:49:24.774Z)
- `vscode-plugin/src/panels/scratch-list-protocol.ts` — **insrc-build** (2026-11-29T14:49:24.774Z)
- `vscode-plugin/src/panels/scratch-list-view.ts` — **insrc-build** (2026-11-29T14:49:24.774Z)
- `vscode-plugin/src/panels/scratch-list-webview.ts` — **insrc-build** (2026-11-29T14:49:24.774Z)
- `src/scratchpads/__tests__/fixtures/saved-list-daemon.mjs` — **insrc-build** (2026-11-29T14:49:24.774Z)
- `vscode-plugin/src/panels/__tests__/fixtures/scratch-editor-lifecycle-host.ts` — **insrc-build** (2026-11-29T14:49:24.774Z)
- `vscode-plugin/src/panels/__tests__/fixtures/scratch-editor-native-host.ts` — **insrc-build** (2026-11-29T14:49:24.774Z)
- `vscode-plugin/src/panels/__tests__/fixtures/scratch-list-native-services.ts` — **insrc-build** (2026-11-29T14:49:24.774Z)
- `vscode-plugin/src/panels/__tests__/fixtures/scratch-native-list-models.ts` — **insrc-build** (2026-11-29T14:49:24.774Z)
- `vscode-plugin/src/panels/__tests__/fixtures/scratch-native-runner.ts` — **insrc-build** (2026-11-29T14:49:24.774Z)
- `vscode-plugin/src/panels/__tests__/fixtures/scratch-owned-process.ts` — **insrc-build** (2026-11-29T14:49:24.774Z)
- `vscode-plugin/src/panels/__tests__/fixtures/scratch-saved-list-checks.ts` — **insrc-build** (2026-11-29T14:49:24.774Z)
- `vscode-plugin/src/panels/__tests__/scratch-list-native-live.test.ts` — **insrc-build** (2026-11-29T14:49:24.774Z)
- `vscode-plugin/src/panels/__tests__/scratch-list-native-services.test.ts` — **insrc-build** (2026-11-29T14:49:24.774Z)
- `docs/epics/linked-scratchpads-vs-code-E202611162846f076/S002/qualification/NATIVE-QUALIFICATION.json` — **insrc-build** (2026-11-29T14:49:24.774Z)
- `docs/epics/linked-scratchpads-vs-code-E202611162846f076/S002/qualification/native-current-authoring.json` — **insrc-build** (2026-11-29T14:49:24.774Z)
- `docs/epics/linked-scratchpads-vs-code-E202611162846f076/S002/qualification/native-current-lifecycle.json` — **insrc-build** (2026-11-29T14:49:24.774Z)
- `docs/epics/linked-scratchpads-vs-code-E202611162846f076/S002/qualification/native-current-native.json` — **insrc-build** (2026-11-29T14:49:24.774Z)
- `docs/epics/linked-scratchpads-vs-code-E202611162846f076/S002/qualification/native-floor-authoring.json` — **insrc-build** (2026-11-29T14:49:24.774Z)
- `docs/epics/linked-scratchpads-vs-code-E202611162846f076/S002/qualification/native-floor-lifecycle.json` — **insrc-build** (2026-11-29T14:49:24.774Z)
- `docs/epics/linked-scratchpads-vs-code-E202611162846f076/S002/qualification/native-floor-native.json` — **insrc-build** (2026-11-29T14:49:24.774Z)
- `vscode-plugin/src/panels/__tests__/fixtures/scratch-editor-performance-host.ts` — **insrc-build** (2026-11-29T14:49:24.774Z)
- `vscode-plugin/src/panels/__tests__/fixtures/scratch-list-performance-data.ts` — **insrc-build** (2026-11-29T14:49:24.774Z)
- `vscode-plugin/src/panels/__tests__/fixtures/scratch-list-performance-host.ts` — **insrc-build** (2026-11-29T14:49:24.774Z)
- `vscode-plugin/src/panels/__tests__/scratch-list-performance-data.test.ts` — **insrc-build** (2026-11-29T14:49:24.774Z)
- `vscode-plugin/src/panels/__tests__/scratch-list-performance-live.test.ts` — **insrc-build** (2026-11-29T14:49:24.774Z)
- `docs/epics/linked-scratchpads-vs-code-E202611162846f076/S002/qualification/PERFORMANCE-BLOCKED.json` — **insrc-build** (2026-11-29T14:49:24.774Z)
- `docs/epics/linked-scratchpads-vs-code-E202611162846f076/S002/qualification/native-floor-reopen-failed.json` — **insrc-build** (2026-11-29T14:49:24.774Z)
- `docs/epics/linked-scratchpads-vs-code-E202611162846f076/S002/qualification/performance-floor-blocked.json` — **insrc-build** (2026-11-29T14:49:24.774Z)
