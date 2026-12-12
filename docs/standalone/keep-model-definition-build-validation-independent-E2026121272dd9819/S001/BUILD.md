<!-- insrc:artifact BUILD-72dd981922705b78-s1 -->

# Build (standalone trivial) — Story s1

**Size class:** trivial  ·  **Standalone:** yes  ·  **Created:** 2026-12-12T08:35:28.243Z  ·  **Updated:** 2026-12-12T09:49:06.458Z

**Commit:** a2ffa94b9

## Scope

Make the structural build check independent of runtime application paths, configuration and logging. Preserve shipped-catalog pinning, invalid-entry failure and WSL application admission. Add regression coverage for valid/invalid catalog checks with unusable application paths and inherited logging modes; verify no application state is created. Validate with the repository coordinator, typecheck and a new fresh WSL owned-runtime source build. T17 remains incomplete until the entire native matrix and closure checks pass. No production activation or S8 receipt.

## Triage rationale

Small bugfix approved ISSUE-72dd981922705b78; localized build entry and existing regression coverage, reuse existing path-free logging mode.

## Summary

The model-definition build check selects the existing path-free logging context before loading the same structural validator, preserving invalid-entry failure, shipped-catalog pinning and the WSL application-path admission guard. Linux and actual macOS coordinator builds each passed both regression tests (zero failures/skips, confirmed cleanup); full no-emit typecheck passed. A new clean WSL ext4 candidate at a2ffa94b9e1d56783408ee6681d2906f3aac93e6 completed fresh authenticated owned Node22.22.1/npm installation and the full build including model validation, exit0 in289347ms,682 packages/185 native artifacts, no unavailable components and confirmed adopted-child/build-actor closure. Exact evidence and self-check are in standalone S001/IMPLEMENTATION.md and parent S001/evidence/s1-t17-model-check-fix-2026-12-12 plus s1-t17-native-2026-12-12/build-summary.json. No runtime admission/logger contract, schema, IPC or component relationship changed; no diagram update needed. T17 complete native suite is separate and remains pending; this bugfix BUILD is not full S1 approval.

## Tasks validated

- ✓ `s1`

**Tests:** [TESTS.md](TESTS.md) — what the gate ran for each Task, and what each test case did.

## Changes

- `.insrc/artifacts/ISSUE-72dd981922705b78.json` — **insrc-build** (2026-12-12T09:49:06.458Z)
- `scripts/check-model-definitions.mjs` — **insrc-build** (2026-12-12T09:49:06.458Z)
- `src/config/__tests__/check-model-definitions.test.ts` — **insrc-build** (2026-12-12T09:49:06.458Z)
- `.insrc/artifacts/ISSUE-72dd981922705b78.log.jsonl` — **insrc-build** (2026-12-12T09:49:06.458Z)
- `docs/epics/deliver-native-windows-daemon-E20261206b96c4010/S001/evidence/s1-t17-model-check-fix-2026-12-12/linux/0-src_config___tests___check-model-definitions.test.ts.log` — **insrc-build** (2026-12-12T09:49:06.458Z)
- `docs/epics/deliver-native-windows-daemon-E20261206b96c4010/S001/evidence/s1-t17-model-check-fix-2026-12-12/linux/child-29d55c6a-4ee4-464f-9ee0-b210b591000e.log` — **insrc-build** (2026-12-12T09:49:06.458Z)
- `docs/epics/deliver-native-windows-daemon-E20261206b96c4010/S001/evidence/s1-t17-model-check-fix-2026-12-12/linux/child-2f6738b6-afba-48f4-935e-9ff2047b2ecb.log` — **insrc-build** (2026-12-12T09:49:06.458Z)
- `docs/epics/deliver-native-windows-daemon-E20261206b96c4010/S001/evidence/s1-t17-model-check-fix-2026-12-12/linux/child-4d357535-7ecf-476f-984c-9aff324938c5.log` — **insrc-build** (2026-12-12T09:49:06.458Z)
- `docs/epics/deliver-native-windows-daemon-E20261206b96c4010/S001/evidence/s1-t17-model-check-fix-2026-12-12/linux/child-ab4ac4ef-85d9-4616-bb1a-428fbeb97a09.log` — **insrc-build** (2026-12-12T09:49:06.458Z)
- `docs/epics/deliver-native-windows-daemon-E20261206b96c4010/S001/evidence/s1-t17-model-check-fix-2026-12-12/linux/child-b7ef9c81-050e-466a-a425-127f47bbeb03.log` — **insrc-build** (2026-12-12T09:49:06.458Z)
- `docs/epics/deliver-native-windows-daemon-E20261206b96c4010/S001/evidence/s1-t17-model-check-fix-2026-12-12/linux/child-bfdb76bd-aee7-449d-bd36-f2adbaea56bd.log` — **insrc-build** (2026-12-12T09:49:06.458Z)
- `docs/epics/deliver-native-windows-daemon-E20261206b96c4010/S001/evidence/s1-t17-model-check-fix-2026-12-12/linux/child-daadeaf9-86bd-4dd9-81cd-103847aeb800.log` — **insrc-build** (2026-12-12T09:49:06.458Z)
- `docs/epics/deliver-native-windows-daemon-E20261206b96c4010/S001/evidence/s1-t17-model-check-fix-2026-12-12/linux/child-db76f269-0ae6-4877-89a1-7fc6810d39f0.log` — **insrc-build** (2026-12-12T09:49:06.458Z)
- `docs/epics/deliver-native-windows-daemon-E20261206b96c4010/S001/evidence/s1-t17-model-check-fix-2026-12-12/linux/child-f63f85e5-484e-4fce-b18f-90856042c48c.log` — **insrc-build** (2026-12-12T09:49:06.458Z)
- `docs/epics/deliver-native-windows-daemon-E20261206b96c4010/S001/evidence/s1-t17-model-check-fix-2026-12-12/linux/child-results.jsonl` — **insrc-build** (2026-12-12T09:49:06.458Z)
- `docs/epics/deliver-native-windows-daemon-E20261206b96c4010/S001/evidence/s1-t17-model-check-fix-2026-12-12/linux/cleanup.json` — **insrc-build** (2026-12-12T09:49:06.458Z)
- `docs/epics/deliver-native-windows-daemon-E20261206b96c4010/S001/evidence/s1-t17-model-check-fix-2026-12-12/linux/prepared.json` — **insrc-build** (2026-12-12T09:49:06.458Z)
- `docs/epics/deliver-native-windows-daemon-E20261206b96c4010/S001/evidence/s1-t17-model-check-fix-2026-12-12/linux/results.json` — **insrc-build** (2026-12-12T09:49:06.458Z)
- `docs/epics/deliver-native-windows-daemon-E20261206b96c4010/S001/evidence/s1-t17-model-check-fix-2026-12-12/linux/retention.json` — **insrc-build** (2026-12-12T09:49:06.458Z)
- `docs/epics/deliver-native-windows-daemon-E20261206b96c4010/S001/evidence/s1-t17-model-check-fix-2026-12-12/macos/0-src_config___tests___check-model-definitions.test.ts.log` — **insrc-build** (2026-12-12T09:49:06.458Z)
- `docs/epics/deliver-native-windows-daemon-E20261206b96c4010/S001/evidence/s1-t17-model-check-fix-2026-12-12/macos/child-07f90265-83d7-43f7-9a34-f89b6eb24f76.log` — **insrc-build** (2026-12-12T09:49:06.458Z)
- `docs/epics/deliver-native-windows-daemon-E20261206b96c4010/S001/evidence/s1-t17-model-check-fix-2026-12-12/macos/child-1073ae3f-4532-4b14-806a-725387d14e67.log` — **insrc-build** (2026-12-12T09:49:06.458Z)
- `docs/epics/deliver-native-windows-daemon-E20261206b96c4010/S001/evidence/s1-t17-model-check-fix-2026-12-12/macos/child-18000dfe-f865-4f8c-a3db-974e50cc9398.log` — **insrc-build** (2026-12-12T09:49:06.458Z)
- `docs/epics/deliver-native-windows-daemon-E20261206b96c4010/S001/evidence/s1-t17-model-check-fix-2026-12-12/macos/child-278151b5-f73d-4bee-a508-52bb4019fda7.log` — **insrc-build** (2026-12-12T09:49:06.458Z)
- `docs/epics/deliver-native-windows-daemon-E20261206b96c4010/S001/evidence/s1-t17-model-check-fix-2026-12-12/macos/child-a7803653-0775-4597-a825-f669dc31fce5.log` — **insrc-build** (2026-12-12T09:49:06.458Z)
- `docs/epics/deliver-native-windows-daemon-E20261206b96c4010/S001/evidence/s1-t17-model-check-fix-2026-12-12/macos/child-f0beadcb-2f39-49f0-ab05-028b0ed40c1a.log` — **insrc-build** (2026-12-12T09:49:06.458Z)
- `docs/epics/deliver-native-windows-daemon-E20261206b96c4010/S001/evidence/s1-t17-model-check-fix-2026-12-12/macos/child-f4b53616-cc09-4b21-847c-d497f568ba34.log` — **insrc-build** (2026-12-12T09:49:06.458Z)
- `docs/epics/deliver-native-windows-daemon-E20261206b96c4010/S001/evidence/s1-t17-model-check-fix-2026-12-12/macos/child-f68456ff-e02b-4707-853f-763f6c102e59.log` — **insrc-build** (2026-12-12T09:49:06.458Z)
- `docs/epics/deliver-native-windows-daemon-E20261206b96c4010/S001/evidence/s1-t17-model-check-fix-2026-12-12/macos/child-f8befc27-8168-40ea-b495-248eefeeb0ec.log` — **insrc-build** (2026-12-12T09:49:06.458Z)
- `docs/epics/deliver-native-windows-daemon-E20261206b96c4010/S001/evidence/s1-t17-model-check-fix-2026-12-12/macos/child-results.jsonl` — **insrc-build** (2026-12-12T09:49:06.458Z)
- `docs/epics/deliver-native-windows-daemon-E20261206b96c4010/S001/evidence/s1-t17-model-check-fix-2026-12-12/macos/cleanup.json` — **insrc-build** (2026-12-12T09:49:06.458Z)
- `docs/epics/deliver-native-windows-daemon-E20261206b96c4010/S001/evidence/s1-t17-model-check-fix-2026-12-12/macos/guest-exit.json` — **insrc-build** (2026-12-12T09:49:06.458Z)
- `docs/epics/deliver-native-windows-daemon-E20261206b96c4010/S001/evidence/s1-t17-model-check-fix-2026-12-12/macos/prepared.json` — **insrc-build** (2026-12-12T09:49:06.458Z)
- `docs/epics/deliver-native-windows-daemon-E20261206b96c4010/S001/evidence/s1-t17-model-check-fix-2026-12-12/macos/results.json` — **insrc-build** (2026-12-12T09:49:06.458Z)
- `docs/epics/deliver-native-windows-daemon-E20261206b96c4010/S001/evidence/s1-t17-model-check-fix-2026-12-12/macos/retention.json` — **insrc-build** (2026-12-12T09:49:06.458Z)
- `docs/epics/deliver-native-windows-daemon-E20261206b96c4010/S001/evidence/s1-t17-model-check-fix-2026-12-12/summary.json` — **insrc-build** (2026-12-12T09:49:06.458Z)
- `docs/epics/deliver-native-windows-daemon-E20261206b96c4010/S001/evidence/s1-t17-model-check-fix-2026-12-12/windows-dispatch-status.json` — **insrc-build** (2026-12-12T09:49:06.458Z)
- `docs/handover/wsl-s1-t10-validation.md` — **insrc-build** (2026-12-12T09:49:06.458Z)
- `docs/standalone/keep-model-definition-build-validation-independent-E2026121272dd9819/S001/IMPLEMENTATION.md` — **insrc-build** (2026-12-12T09:49:06.458Z)
