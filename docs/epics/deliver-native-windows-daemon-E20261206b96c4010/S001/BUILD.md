<!-- insrc:artifact BUILD-b96c401021db48d8-s1 -->

# Build (plan-driven) — Story s1

**Standalone:** no  ·  **Created:** 2026-12-06T15:40:30.407Z  ·  **Updated:** 2026-12-07T13:05:43.070Z

**Commit:** 1664ec484

## Summary

S1 t1–t6 are implemented; t6 adds a native current-user-only NTFS profile journal behind the authenticated fixed bootstrap, with retained no-follow/ACL/identity checks, kernel locking, bounded pending records and per-profile compare-generation commits. Actual Windows development checks passed 37 native cases; the signed stdin journey passed initialize/prepare/commit at 193/198/185ms and refused deletion/oversize requests and operation/distribution confusion. Full default/Restricted/warm preflight passed; a stalled authentication refused within 12071ms. Independent RSA/strict codec verification and 37 focused source tests passed, with current fixture/coordinator cleanup confirmed. Evidence and scope are in S001/T6-IMPLEMENTATION.md and evidence/s1-t6-*.json. Host metadata alone is not Linux enrollment; t7–t17 and final qualification remain, and cumulative S1 BUILD approval is deferred until whole-Story completion.

## Tasks validated

- ✓ `t1`
- ✓ `t2`
- ✓ `t3`
- ✓ `t4`
- ✓ `t5`
- ✓ `t6`

**Tests:** [TESTS.md](TESTS.md) — what the gate ran for each Task, and what each test case did.

## Changes

- `src/assets/wsl/README.md` — **insrc-build** (2026-12-07T13:05:43.070Z)
- `src/assets/wsl/wsl-v1.schema.json` — **insrc-build** (2026-12-07T13:05:43.070Z)
- `src/assets/wsl/wsl-v1.vectors.json` — **insrc-build** (2026-12-07T13:05:43.070Z)
- `src/shared/__tests__/wsl-codec.test.ts` — **insrc-build** (2026-12-07T13:05:43.070Z)
- `src/shared/wsl-codec.ts` — **insrc-build** (2026-12-07T13:05:43.070Z)
- `src/shared/wsl-enrollment.ts` — **insrc-build** (2026-12-07T13:05:43.070Z)
- `src/shared/wsl-environment.ts` — **insrc-build** (2026-12-07T13:05:43.070Z)
- `src/shared/wsl-evidence.ts` — **insrc-build** (2026-12-07T13:05:43.070Z)
- `src/shared/wsl-runtime-admission.ts` — **insrc-build** (2026-12-07T13:05:43.070Z)
- `src/assets/wsl/wsl-fingerprint-v1.schema.json` — **insrc-build** (2026-12-07T13:05:43.070Z)
- `src/assets/wsl/wsl-fingerprint-v1.vectors.json` — **insrc-build** (2026-12-07T13:05:43.070Z)
- `src/shared/__tests__/wsl-evidence.test.ts` — **insrc-build** (2026-12-07T13:05:43.070Z)
- `docs/epics/deliver-native-windows-daemon-E20261206b96c4010/DESIGN-CORRECTIONS.md` — **insrc-build** (2026-12-07T13:05:43.070Z)
- `docs/epics/deliver-native-windows-daemon-E20261206b96c4010/DESIGN-STATUS.md` — **insrc-build** (2026-12-07T13:05:43.070Z)
- `docs/epics/deliver-native-windows-daemon-E20261206b96c4010/S001/T1-REVIEW-FIXES.md` — **insrc-build** (2026-12-07T13:05:43.070Z)
- `docs/epics/deliver-native-windows-daemon-E20261206b96c4010/S001/T3-IMPLEMENTATION.md` — **insrc-build** (2026-12-07T13:05:43.070Z)
- `docs/epics/deliver-native-windows-daemon-E20261206b96c4010/evidence/s1-build-approval-cadence-2026-12-07.json` — **insrc-build** (2026-12-07T13:05:43.070Z)
- `docs/epics/deliver-native-windows-daemon-E20261206b96c4010/evidence/s1-t3-self-check-2026-12-07.json` — **insrc-build** (2026-12-07T13:05:43.070Z)
- `src/assets/wsl/wsl-authority-v1.vectors.json` — **insrc-build** (2026-12-07T13:05:43.070Z)
- `src/shared/__tests__/wsl-runtime-admission.test.ts` — **insrc-build** (2026-12-07T13:05:43.070Z)
- `src/shared/wsl-floor-store.ts` — **insrc-build** (2026-12-07T13:05:43.070Z)
- `docs/epics/deliver-native-windows-daemon-E20261206b96c4010/S001/T4-IMPLEMENTATION.md` — **insrc-build** (2026-12-07T13:05:43.070Z)
- `docs/epics/deliver-native-windows-daemon-E20261206b96c4010/evidence/s1-t4-native-development-2026-12-07.json` — **insrc-build** (2026-12-07T13:05:43.070Z)
- `docs/epics/deliver-native-windows-daemon-E20261206b96c4010/evidence/s1-t4-self-check-2026-12-07.json` — **insrc-build** (2026-12-07T13:05:43.070Z)
- `docs/epics/deliver-native-windows-daemon-E20261206b96c4010/evidence/s1-t4-windows-preflight-2026-12-07.json` — **insrc-build** (2026-12-07T13:05:43.070Z)
- `scripts/__tests__/fixtures/wsl-host-native-fixture.ps1` — **insrc-build** (2026-12-07T13:05:43.070Z)
- `scripts/wsl-environment.ps1` — **insrc-build** (2026-12-07T13:05:43.070Z)
- `src/native/wsl-environment/README.md` — **insrc-build** (2026-12-07T13:05:43.070Z)
- `src/native/wsl-environment/observer.cs` — **insrc-build** (2026-12-07T13:05:43.070Z)
- `src/shared/__tests__/wsl-host-observation.test.ts` — **insrc-build** (2026-12-07T13:05:43.070Z)
- `src/shared/wsl-host-observation.ts` — **insrc-build** (2026-12-07T13:05:43.070Z)
- `docs/epics/deliver-native-windows-daemon-E20261206b96c4010/evidence/s1-t4-first-registered-gate-2026-12-07.json` — **insrc-build** (2026-12-07T13:05:43.070Z)
- `docs/epics/deliver-native-windows-daemon-E20261206b96c4010/evidence/s1-t4-signed-native-development-2026-12-07.json` — **insrc-build** (2026-12-07T13:05:43.070Z)
- `scripts/__tests__/fixtures/wsl-host-signed-fixture.ps1` — **insrc-build** (2026-12-07T13:05:43.070Z)
- `scripts/wsl-environment-entry.ps1` — **insrc-build** (2026-12-07T13:05:43.070Z)
- `src/native/wsl-environment/bootstrap.cs` — **insrc-build** (2026-12-07T13:05:43.070Z)
- `.insrc/artifacts/TASKS-b96c401021db48d8-s1.log.jsonl` — **insrc-build** (2026-12-07T13:05:43.070Z)
- `docs/epics/deliver-native-windows-daemon-E20261206b96c4010/evidence/s1-t4-registered-gate-2026-12-07.json` — **insrc-build** (2026-12-07T13:05:43.070Z)
- `docs/epics/deliver-native-windows-daemon-E20261206b96c4010/S001/T5-IMPLEMENTATION.md` — **insrc-build** (2026-12-07T13:05:43.070Z)
- `docs/epics/deliver-native-windows-daemon-E20261206b96c4010/evidence/s1-t5-native-development-2026-12-07.json` — **insrc-build** (2026-12-07T13:05:43.070Z)
- `docs/epics/deliver-native-windows-daemon-E20261206b96c4010/evidence/s1-t5-self-check-2026-12-07.json` — **insrc-build** (2026-12-07T13:05:43.070Z)
- `docs/epics/deliver-native-windows-daemon-E20261206b96c4010/evidence/s1-t5-t4-signed-regression-2026-12-07.json` — **insrc-build** (2026-12-07T13:05:43.070Z)
- `scripts/__tests__/fixtures/wsl-linux-native-driver.py` — **insrc-build** (2026-12-07T13:05:43.070Z)
- `scripts/wsl-environment-probe.sh` — **insrc-build** (2026-12-07T13:05:43.070Z)
- `src/native/wsl-environment/context-probe.cs` — **insrc-build** (2026-12-07T13:05:43.070Z)
- `src/shared/__tests__/fixtures/wsl-linux-observation.ts` — **insrc-build** (2026-12-07T13:05:43.070Z)
- `src/shared/__tests__/wsl-environment.test.ts` — **insrc-build** (2026-12-07T13:05:43.070Z)
- `docs/epics/deliver-native-windows-daemon-E20261206b96c4010/evidence/s1-t5-first-registered-gate-2026-12-07.json` — **insrc-build** (2026-12-07T13:05:43.070Z)
- `docs/epics/deliver-native-windows-daemon-E20261206b96c4010/evidence/s1-t5-signed-default-policy-2026-12-07.json` — **insrc-build** (2026-12-07T13:05:43.070Z)
- `docs/epics/deliver-native-windows-daemon-E20261206b96c4010/evidence/s1-t5-t4-six-asset-regression-2026-12-07.json` — **insrc-build** (2026-12-07T13:05:43.070Z)
- `docs/epics/deliver-native-windows-daemon-E20261206b96c4010/evidence/s1-t5-wiring-fixes-2026-12-07.json` — **insrc-build** (2026-12-07T13:05:43.070Z)
- `scripts/__tests__/fixtures/wsl-preflight-signed-linux.py` — **insrc-build** (2026-12-07T13:05:43.070Z)
- `scripts/__tests__/fixtures/wsl-preflight-signed.py` — **insrc-build** (2026-12-07T13:05:43.070Z)
- `docs/epics/deliver-native-windows-daemon-E20261206b96c4010/evidence/s1-t5-corrected-registered-gate-2026-12-07.json` — **insrc-build** (2026-12-07T13:05:43.070Z)
- `docs/epics/deliver-native-windows-daemon-E20261206b96c4010/S001/T6-IMPLEMENTATION.md` — **insrc-build** (2026-12-07T13:05:43.070Z)
- `docs/epics/deliver-native-windows-daemon-E20261206b96c4010/evidence/s1-t6-independent-checks-2026-12-07.json` — **insrc-build** (2026-12-07T13:05:43.070Z)
- `docs/epics/deliver-native-windows-daemon-E20261206b96c4010/evidence/s1-t6-native-profile-development-2026-12-07.json` — **insrc-build** (2026-12-07T13:05:43.070Z)
- `docs/epics/deliver-native-windows-daemon-E20261206b96c4010/evidence/s1-t6-signed-development-2026-12-07.json` — **insrc-build** (2026-12-07T13:05:43.070Z)
- `docs/epics/deliver-native-windows-daemon-E20261206b96c4010/evidence/s1-t6-source-validation-2026-12-07.json` — **insrc-build** (2026-12-07T13:05:43.070Z)
- `scripts/__tests__/fixtures/wsl-profile-native-driver.cs` — **insrc-build** (2026-12-07T13:05:43.070Z)
- `scripts/__tests__/fixtures/wsl-profile-native.py` — **insrc-build** (2026-12-07T13:05:43.070Z)
- `src/native/wsl-environment/profile-store.cs` — **insrc-build** (2026-12-07T13:05:43.070Z)
- `src/shared/__tests__/wsl-host-profiles.test.ts` — **insrc-build** (2026-12-07T13:05:43.070Z)
- `src/shared/wsl-host-profiles.ts` — **insrc-build** (2026-12-07T13:05:43.070Z)
