<!-- insrc:artifact BUILD-b96c401021db48d8-s1 -->

# Build (plan-driven) — Story s1

**Standalone:** no  ·  **Created:** 2026-12-06T15:40:30.407Z  ·  **Updated:** 2026-12-07T15:20:05.309Z

**Commit:** 8ca188421

## Summary

S1 t1–t8 implemented: authenticated observation, private host/Linux metadata and recoverable two-owner enrollment publication. Corrected tests interrupt every one of 246 Linux events in both fault/cancellation modes (492 runs) and all 87 actual native Windows events (174 injected runs; 217 native cases total), with separate legacy, denied, malformed and missing-state cases. A separate process changes its synthetic kernel boot-ID view and verifies reconciliation without retained enrollment/home descriptors. All 63 focused source cases and signed default/Restricted Windows journeys passed. Actual OS reboot/process termination and full packaged qualification remain t16/t17. T9–t17 and whole-Story BUILD approval remain outstanding.

## Tasks validated

- ✓ `t1`
- ✓ `t2`
- ✓ `t3`
- ✓ `t4`
- ✓ `t5`
- ✓ `t6`
- ✓ `t7`
- ✗ `t8`

**Tests:** [TESTS.md](TESTS.md) — what the gate ran for each Task, and what each test case did.

## Changes

- `src/assets/wsl/README.md` — **insrc-build** (2026-12-07T15:20:05.309Z)
- `src/assets/wsl/wsl-v1.schema.json` — **insrc-build** (2026-12-07T15:20:05.309Z)
- `src/assets/wsl/wsl-v1.vectors.json` — **insrc-build** (2026-12-07T15:20:05.309Z)
- `src/shared/__tests__/wsl-codec.test.ts` — **insrc-build** (2026-12-07T15:20:05.309Z)
- `src/shared/wsl-codec.ts` — **insrc-build** (2026-12-07T15:20:05.309Z)
- `src/shared/wsl-enrollment.ts` — **insrc-build** (2026-12-07T15:20:05.309Z)
- `src/shared/wsl-environment.ts` — **insrc-build** (2026-12-07T15:20:05.309Z)
- `src/shared/wsl-evidence.ts` — **insrc-build** (2026-12-07T15:20:05.309Z)
- `src/shared/wsl-runtime-admission.ts` — **insrc-build** (2026-12-07T15:20:05.309Z)
- `src/assets/wsl/wsl-fingerprint-v1.schema.json` — **insrc-build** (2026-12-07T15:20:05.309Z)
- `src/assets/wsl/wsl-fingerprint-v1.vectors.json` — **insrc-build** (2026-12-07T15:20:05.309Z)
- `src/shared/__tests__/wsl-evidence.test.ts` — **insrc-build** (2026-12-07T15:20:05.309Z)
- `docs/epics/deliver-native-windows-daemon-E20261206b96c4010/DESIGN-CORRECTIONS.md` — **insrc-build** (2026-12-07T15:20:05.309Z)
- `docs/epics/deliver-native-windows-daemon-E20261206b96c4010/DESIGN-STATUS.md` — **insrc-build** (2026-12-07T15:20:05.309Z)
- `docs/epics/deliver-native-windows-daemon-E20261206b96c4010/S001/T1-REVIEW-FIXES.md` — **insrc-build** (2026-12-07T15:20:05.309Z)
- `docs/epics/deliver-native-windows-daemon-E20261206b96c4010/S001/T3-IMPLEMENTATION.md` — **insrc-build** (2026-12-07T15:20:05.309Z)
- `docs/epics/deliver-native-windows-daemon-E20261206b96c4010/evidence/s1-build-approval-cadence-2026-12-07.json` — **insrc-build** (2026-12-07T15:20:05.309Z)
- `docs/epics/deliver-native-windows-daemon-E20261206b96c4010/evidence/s1-t3-self-check-2026-12-07.json` — **insrc-build** (2026-12-07T15:20:05.309Z)
- `src/assets/wsl/wsl-authority-v1.vectors.json` — **insrc-build** (2026-12-07T15:20:05.309Z)
- `src/shared/__tests__/wsl-runtime-admission.test.ts` — **insrc-build** (2026-12-07T15:20:05.309Z)
- `src/shared/wsl-floor-store.ts` — **insrc-build** (2026-12-07T15:20:05.309Z)
- `docs/epics/deliver-native-windows-daemon-E20261206b96c4010/S001/T4-IMPLEMENTATION.md` — **insrc-build** (2026-12-07T15:20:05.309Z)
- `docs/epics/deliver-native-windows-daemon-E20261206b96c4010/evidence/s1-t4-native-development-2026-12-07.json` — **insrc-build** (2026-12-07T15:20:05.309Z)
- `docs/epics/deliver-native-windows-daemon-E20261206b96c4010/evidence/s1-t4-self-check-2026-12-07.json` — **insrc-build** (2026-12-07T15:20:05.309Z)
- `docs/epics/deliver-native-windows-daemon-E20261206b96c4010/evidence/s1-t4-windows-preflight-2026-12-07.json` — **insrc-build** (2026-12-07T15:20:05.309Z)
- `scripts/__tests__/fixtures/wsl-host-native-fixture.ps1` — **insrc-build** (2026-12-07T15:20:05.309Z)
- `scripts/wsl-environment.ps1` — **insrc-build** (2026-12-07T15:20:05.309Z)
- `src/native/wsl-environment/README.md` — **insrc-build** (2026-12-07T15:20:05.309Z)
- `src/native/wsl-environment/observer.cs` — **insrc-build** (2026-12-07T15:20:05.309Z)
- `src/shared/__tests__/wsl-host-observation.test.ts` — **insrc-build** (2026-12-07T15:20:05.309Z)
- `src/shared/wsl-host-observation.ts` — **insrc-build** (2026-12-07T15:20:05.309Z)
- `docs/epics/deliver-native-windows-daemon-E20261206b96c4010/evidence/s1-t4-first-registered-gate-2026-12-07.json` — **insrc-build** (2026-12-07T15:20:05.309Z)
- `docs/epics/deliver-native-windows-daemon-E20261206b96c4010/evidence/s1-t4-signed-native-development-2026-12-07.json` — **insrc-build** (2026-12-07T15:20:05.309Z)
- `scripts/__tests__/fixtures/wsl-host-signed-fixture.ps1` — **insrc-build** (2026-12-07T15:20:05.309Z)
- `scripts/wsl-environment-entry.ps1` — **insrc-build** (2026-12-07T15:20:05.309Z)
- `src/native/wsl-environment/bootstrap.cs` — **insrc-build** (2026-12-07T15:20:05.309Z)
- `.insrc/artifacts/TASKS-b96c401021db48d8-s1.log.jsonl` — **insrc-build** (2026-12-07T15:20:05.309Z)
- `docs/epics/deliver-native-windows-daemon-E20261206b96c4010/evidence/s1-t4-registered-gate-2026-12-07.json` — **insrc-build** (2026-12-07T15:20:05.309Z)
- `docs/epics/deliver-native-windows-daemon-E20261206b96c4010/S001/T5-IMPLEMENTATION.md` — **insrc-build** (2026-12-07T15:20:05.309Z)
- `docs/epics/deliver-native-windows-daemon-E20261206b96c4010/evidence/s1-t5-native-development-2026-12-07.json` — **insrc-build** (2026-12-07T15:20:05.309Z)
- `docs/epics/deliver-native-windows-daemon-E20261206b96c4010/evidence/s1-t5-self-check-2026-12-07.json` — **insrc-build** (2026-12-07T15:20:05.309Z)
- `docs/epics/deliver-native-windows-daemon-E20261206b96c4010/evidence/s1-t5-t4-signed-regression-2026-12-07.json` — **insrc-build** (2026-12-07T15:20:05.309Z)
- `scripts/__tests__/fixtures/wsl-linux-native-driver.py` — **insrc-build** (2026-12-07T15:20:05.309Z)
- `scripts/wsl-environment-probe.sh` — **insrc-build** (2026-12-07T15:20:05.309Z)
- `src/native/wsl-environment/context-probe.cs` — **insrc-build** (2026-12-07T15:20:05.309Z)
- `src/shared/__tests__/fixtures/wsl-linux-observation.ts` — **insrc-build** (2026-12-07T15:20:05.309Z)
- `src/shared/__tests__/wsl-environment.test.ts` — **insrc-build** (2026-12-07T15:20:05.309Z)
- `docs/epics/deliver-native-windows-daemon-E20261206b96c4010/evidence/s1-t5-first-registered-gate-2026-12-07.json` — **insrc-build** (2026-12-07T15:20:05.309Z)
- `docs/epics/deliver-native-windows-daemon-E20261206b96c4010/evidence/s1-t5-signed-default-policy-2026-12-07.json` — **insrc-build** (2026-12-07T15:20:05.309Z)
- `docs/epics/deliver-native-windows-daemon-E20261206b96c4010/evidence/s1-t5-t4-six-asset-regression-2026-12-07.json` — **insrc-build** (2026-12-07T15:20:05.309Z)
- `docs/epics/deliver-native-windows-daemon-E20261206b96c4010/evidence/s1-t5-wiring-fixes-2026-12-07.json` — **insrc-build** (2026-12-07T15:20:05.309Z)
- `scripts/__tests__/fixtures/wsl-preflight-signed-linux.py` — **insrc-build** (2026-12-07T15:20:05.309Z)
- `scripts/__tests__/fixtures/wsl-preflight-signed.py` — **insrc-build** (2026-12-07T15:20:05.309Z)
- `docs/epics/deliver-native-windows-daemon-E20261206b96c4010/evidence/s1-t5-corrected-registered-gate-2026-12-07.json` — **insrc-build** (2026-12-07T15:20:05.309Z)
- `docs/epics/deliver-native-windows-daemon-E20261206b96c4010/S001/T6-IMPLEMENTATION.md` — **insrc-build** (2026-12-07T15:20:05.309Z)
- `docs/epics/deliver-native-windows-daemon-E20261206b96c4010/evidence/s1-t6-independent-checks-2026-12-07.json` — **insrc-build** (2026-12-07T15:20:05.309Z)
- `docs/epics/deliver-native-windows-daemon-E20261206b96c4010/evidence/s1-t6-native-profile-development-2026-12-07.json` — **insrc-build** (2026-12-07T15:20:05.309Z)
- `docs/epics/deliver-native-windows-daemon-E20261206b96c4010/evidence/s1-t6-signed-development-2026-12-07.json` — **insrc-build** (2026-12-07T15:20:05.309Z)
- `docs/epics/deliver-native-windows-daemon-E20261206b96c4010/evidence/s1-t6-source-validation-2026-12-07.json` — **insrc-build** (2026-12-07T15:20:05.309Z)
- `scripts/__tests__/fixtures/wsl-profile-native-driver.cs` — **insrc-build** (2026-12-07T15:20:05.309Z)
- `scripts/__tests__/fixtures/wsl-profile-native.py` — **insrc-build** (2026-12-07T15:20:05.309Z)
- `src/native/wsl-environment/profile-store.cs` — **insrc-build** (2026-12-07T15:20:05.309Z)
- `src/shared/__tests__/wsl-host-profiles.test.ts` — **insrc-build** (2026-12-07T15:20:05.309Z)
- `src/shared/wsl-host-profiles.ts` — **insrc-build** (2026-12-07T15:20:05.309Z)
- `docs/epics/deliver-native-windows-daemon-E20261206b96c4010/evidence/s1-t6-registered-gate-2026-12-07.json` — **insrc-build** (2026-12-07T15:20:05.309Z)
- `docs/epics/deliver-native-windows-daemon-E20261206b96c4010/S001/T7-IMPLEMENTATION.md` — **insrc-build** (2026-12-07T15:20:05.309Z)
- `docs/epics/deliver-native-windows-daemon-E20261206b96c4010/evidence/s1-t7-source-validation-2026-12-07.json` — **insrc-build** (2026-12-07T15:20:05.309Z)
- `src/shared/__tests__/wsl-enrollment.test.ts` — **insrc-build** (2026-12-07T15:20:05.309Z)
- `src/shared/wsl-enrollment-files.ts` — **insrc-build** (2026-12-07T15:20:05.309Z)
- `docs/epics/deliver-native-windows-daemon-E20261206b96c4010/evidence/s1-t7-registered-gate-2026-12-07.json` — **insrc-build** (2026-12-07T15:20:05.309Z)
- `docs/epics/deliver-native-windows-daemon-E20261206b96c4010/S001/T8-IMPLEMENTATION.md` — **insrc-build** (2026-12-07T15:20:05.309Z)
- `docs/epics/deliver-native-windows-daemon-E20261206b96c4010/evidence/s1-t8-independent-checks-2026-12-07.json` — **insrc-build** (2026-12-07T15:20:05.309Z)
- `docs/epics/deliver-native-windows-daemon-E20261206b96c4010/evidence/s1-t8-native-profile-development-2026-12-07.json` — **insrc-build** (2026-12-07T15:20:05.309Z)
- `docs/epics/deliver-native-windows-daemon-E20261206b96c4010/evidence/s1-t8-signed-development-2026-12-07.json` — **insrc-build** (2026-12-07T15:20:05.309Z)
- `docs/epics/deliver-native-windows-daemon-E20261206b96c4010/evidence/s1-t8-source-validation-2026-12-07.json` — **insrc-build** (2026-12-07T15:20:05.309Z)
- `src/shared/__tests__/fixtures/wsl-enrollment.ts` — **insrc-build** (2026-12-07T15:20:05.309Z)
- `src/shared/__tests__/fixtures/wsl-host-profile-model.ts` — **insrc-build** (2026-12-07T15:20:05.309Z)
- `src/shared/__tests__/wsl-enrollment-coordinator.test.ts` — **insrc-build** (2026-12-07T15:20:05.309Z)
- `src/shared/wsl-enrollment-coordinator.ts` — **insrc-build** (2026-12-07T15:20:05.309Z)
- `docs/epics/deliver-native-windows-daemon-E20261206b96c4010/evidence/s1-t8-initial-registered-gate-2026-12-07.json` — **insrc-build** (2026-12-07T15:20:05.309Z)
- `docs/epics/deliver-native-windows-daemon-E20261206b96c4010/evidence/s1-t8-tool-timeout-2026-12-07.json` — **insrc-build** (2026-12-07T15:20:05.309Z)
- `docs/handover/wsl-s1-t8-validation-reconnect.md` — **insrc-build** (2026-12-07T15:20:05.309Z)
