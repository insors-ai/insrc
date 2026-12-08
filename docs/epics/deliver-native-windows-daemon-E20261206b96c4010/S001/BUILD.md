<!-- insrc:artifact BUILD-b96c401021db48d8-s1 -->

# Build (plan-driven) — Story s1

**Standalone:** no  ·  **Created:** 2026-12-06T15:40:30.407Z  ·  **Updated:** 2026-12-08T10:14:07.150Z

**Commit:** b30e542d4

## Summary

S1 T1–T9 implement exact shared codecs and immutable subjects, distinct role-aware trust and replay floors, authenticated Windows/WSL observation, durable private host/Linux enrollment and the fixed signed bootstrap with release-owned Node 22.22.1/npm. T9 packages only observe/enroll/verify/bootstrap-check operations; current-source Windows/WSL evidence records four closed operations, eighteen refusals, cached-runtime corruption refusal/restoration, twenty-six native codec cases and 217 native profile cases; the owned focused coordinator passed 90 tests without skips or failures. T10–T17, full native/application qualification, installed entry gates and production activation remain outstanding; the whole-Story BUILD is not ready for approval.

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

- `src/assets/wsl/README.md` — **insrc-build** (2026-12-08T10:14:07.150Z)
- `src/assets/wsl/wsl-v1.schema.json` — **insrc-build** (2026-12-08T10:14:07.150Z)
- `src/assets/wsl/wsl-v1.vectors.json` — **insrc-build** (2026-12-08T10:14:07.150Z)
- `src/shared/__tests__/wsl-codec.test.ts` — **insrc-build** (2026-12-08T10:14:07.150Z)
- `src/shared/wsl-codec.ts` — **insrc-build** (2026-12-08T10:14:07.150Z)
- `src/shared/wsl-enrollment.ts` — **insrc-build** (2026-12-08T10:14:07.150Z)
- `src/shared/wsl-environment.ts` — **insrc-build** (2026-12-08T10:14:07.150Z)
- `src/shared/wsl-evidence.ts` — **insrc-build** (2026-12-08T10:14:07.150Z)
- `src/shared/wsl-runtime-admission.ts` — **insrc-build** (2026-12-08T10:14:07.150Z)
- `src/assets/wsl/wsl-fingerprint-v1.schema.json` — **insrc-build** (2026-12-08T10:14:07.150Z)
- `src/assets/wsl/wsl-fingerprint-v1.vectors.json` — **insrc-build** (2026-12-08T10:14:07.150Z)
- `src/shared/__tests__/wsl-evidence.test.ts` — **insrc-build** (2026-12-08T10:14:07.150Z)
- `docs/epics/deliver-native-windows-daemon-E20261206b96c4010/DESIGN-CORRECTIONS.md` — **insrc-build** (2026-12-08T10:14:07.150Z)
- `docs/epics/deliver-native-windows-daemon-E20261206b96c4010/DESIGN-STATUS.md` — **insrc-build** (2026-12-08T10:14:07.150Z)
- `docs/epics/deliver-native-windows-daemon-E20261206b96c4010/S001/T1-REVIEW-FIXES.md` — **insrc-build** (2026-12-08T10:14:07.150Z)
- `docs/epics/deliver-native-windows-daemon-E20261206b96c4010/S001/T3-IMPLEMENTATION.md` — **insrc-build** (2026-12-08T10:14:07.150Z)
- `docs/epics/deliver-native-windows-daemon-E20261206b96c4010/evidence/s1-build-approval-cadence-2026-12-07.json` — **insrc-build** (2026-12-08T10:14:07.150Z)
- `docs/epics/deliver-native-windows-daemon-E20261206b96c4010/evidence/s1-t3-self-check-2026-12-07.json` — **insrc-build** (2026-12-08T10:14:07.150Z)
- `src/assets/wsl/wsl-authority-v1.vectors.json` — **insrc-build** (2026-12-08T10:14:07.150Z)
- `src/shared/__tests__/wsl-runtime-admission.test.ts` — **insrc-build** (2026-12-08T10:14:07.150Z)
- `src/shared/wsl-floor-store.ts` — **insrc-build** (2026-12-08T10:14:07.150Z)
- `docs/epics/deliver-native-windows-daemon-E20261206b96c4010/S001/T4-IMPLEMENTATION.md` — **insrc-build** (2026-12-08T10:14:07.150Z)
- `docs/epics/deliver-native-windows-daemon-E20261206b96c4010/evidence/s1-t4-native-development-2026-12-07.json` — **insrc-build** (2026-12-08T10:14:07.150Z)
- `docs/epics/deliver-native-windows-daemon-E20261206b96c4010/evidence/s1-t4-self-check-2026-12-07.json` — **insrc-build** (2026-12-08T10:14:07.150Z)
- `docs/epics/deliver-native-windows-daemon-E20261206b96c4010/evidence/s1-t4-windows-preflight-2026-12-07.json` — **insrc-build** (2026-12-08T10:14:07.150Z)
- `scripts/__tests__/fixtures/wsl-host-native-fixture.ps1` — **insrc-build** (2026-12-08T10:14:07.150Z)
- `scripts/wsl-environment.ps1` — **insrc-build** (2026-12-08T10:14:07.150Z)
- `src/native/wsl-environment/README.md` — **insrc-build** (2026-12-08T10:14:07.150Z)
- `src/native/wsl-environment/observer.cs` — **insrc-build** (2026-12-08T10:14:07.150Z)
- `src/shared/__tests__/wsl-host-observation.test.ts` — **insrc-build** (2026-12-08T10:14:07.150Z)
- `src/shared/wsl-host-observation.ts` — **insrc-build** (2026-12-08T10:14:07.150Z)
- `docs/epics/deliver-native-windows-daemon-E20261206b96c4010/evidence/s1-t4-first-registered-gate-2026-12-07.json` — **insrc-build** (2026-12-08T10:14:07.150Z)
- `docs/epics/deliver-native-windows-daemon-E20261206b96c4010/evidence/s1-t4-signed-native-development-2026-12-07.json` — **insrc-build** (2026-12-08T10:14:07.150Z)
- `scripts/__tests__/fixtures/wsl-host-signed-fixture.ps1` — **insrc-build** (2026-12-08T10:14:07.150Z)
- `scripts/wsl-environment-entry.ps1` — **insrc-build** (2026-12-08T10:14:07.150Z)
- `src/native/wsl-environment/bootstrap.cs` — **insrc-build** (2026-12-08T10:14:07.150Z)
- `.insrc/artifacts/TASKS-b96c401021db48d8-s1.log.jsonl` — **insrc-build** (2026-12-08T10:14:07.150Z)
- `docs/epics/deliver-native-windows-daemon-E20261206b96c4010/evidence/s1-t4-registered-gate-2026-12-07.json` — **insrc-build** (2026-12-08T10:14:07.150Z)
- `docs/epics/deliver-native-windows-daemon-E20261206b96c4010/S001/T5-IMPLEMENTATION.md` — **insrc-build** (2026-12-08T10:14:07.150Z)
- `docs/epics/deliver-native-windows-daemon-E20261206b96c4010/evidence/s1-t5-native-development-2026-12-07.json` — **insrc-build** (2026-12-08T10:14:07.150Z)
- `docs/epics/deliver-native-windows-daemon-E20261206b96c4010/evidence/s1-t5-self-check-2026-12-07.json` — **insrc-build** (2026-12-08T10:14:07.150Z)
- `docs/epics/deliver-native-windows-daemon-E20261206b96c4010/evidence/s1-t5-t4-signed-regression-2026-12-07.json` — **insrc-build** (2026-12-08T10:14:07.150Z)
- `scripts/__tests__/fixtures/wsl-linux-native-driver.py` — **insrc-build** (2026-12-08T10:14:07.150Z)
- `scripts/wsl-environment-probe.sh` — **insrc-build** (2026-12-08T10:14:07.150Z)
- `src/native/wsl-environment/context-probe.cs` — **insrc-build** (2026-12-08T10:14:07.150Z)
- `src/shared/__tests__/fixtures/wsl-linux-observation.ts` — **insrc-build** (2026-12-08T10:14:07.150Z)
- `src/shared/__tests__/wsl-environment.test.ts` — **insrc-build** (2026-12-08T10:14:07.150Z)
- `docs/epics/deliver-native-windows-daemon-E20261206b96c4010/evidence/s1-t5-first-registered-gate-2026-12-07.json` — **insrc-build** (2026-12-08T10:14:07.150Z)
- `docs/epics/deliver-native-windows-daemon-E20261206b96c4010/evidence/s1-t5-signed-default-policy-2026-12-07.json` — **insrc-build** (2026-12-08T10:14:07.150Z)
- `docs/epics/deliver-native-windows-daemon-E20261206b96c4010/evidence/s1-t5-t4-six-asset-regression-2026-12-07.json` — **insrc-build** (2026-12-08T10:14:07.150Z)
- `docs/epics/deliver-native-windows-daemon-E20261206b96c4010/evidence/s1-t5-wiring-fixes-2026-12-07.json` — **insrc-build** (2026-12-08T10:14:07.150Z)
- `scripts/__tests__/fixtures/wsl-preflight-signed-linux.py` — **insrc-build** (2026-12-08T10:14:07.150Z)
- `scripts/__tests__/fixtures/wsl-preflight-signed.py` — **insrc-build** (2026-12-08T10:14:07.150Z)
- `docs/epics/deliver-native-windows-daemon-E20261206b96c4010/evidence/s1-t5-corrected-registered-gate-2026-12-07.json` — **insrc-build** (2026-12-08T10:14:07.150Z)
- `docs/epics/deliver-native-windows-daemon-E20261206b96c4010/S001/T6-IMPLEMENTATION.md` — **insrc-build** (2026-12-08T10:14:07.150Z)
- `docs/epics/deliver-native-windows-daemon-E20261206b96c4010/evidence/s1-t6-independent-checks-2026-12-07.json` — **insrc-build** (2026-12-08T10:14:07.150Z)
- `docs/epics/deliver-native-windows-daemon-E20261206b96c4010/evidence/s1-t6-native-profile-development-2026-12-07.json` — **insrc-build** (2026-12-08T10:14:07.150Z)
- `docs/epics/deliver-native-windows-daemon-E20261206b96c4010/evidence/s1-t6-signed-development-2026-12-07.json` — **insrc-build** (2026-12-08T10:14:07.150Z)
- `docs/epics/deliver-native-windows-daemon-E20261206b96c4010/evidence/s1-t6-source-validation-2026-12-07.json` — **insrc-build** (2026-12-08T10:14:07.150Z)
- `scripts/__tests__/fixtures/wsl-profile-native-driver.cs` — **insrc-build** (2026-12-08T10:14:07.150Z)
- `scripts/__tests__/fixtures/wsl-profile-native.py` — **insrc-build** (2026-12-08T10:14:07.150Z)
- `src/native/wsl-environment/profile-store.cs` — **insrc-build** (2026-12-08T10:14:07.150Z)
- `src/shared/__tests__/wsl-host-profiles.test.ts` — **insrc-build** (2026-12-08T10:14:07.150Z)
- `src/shared/wsl-host-profiles.ts` — **insrc-build** (2026-12-08T10:14:07.150Z)
- `docs/epics/deliver-native-windows-daemon-E20261206b96c4010/evidence/s1-t6-registered-gate-2026-12-07.json` — **insrc-build** (2026-12-08T10:14:07.150Z)
- `docs/epics/deliver-native-windows-daemon-E20261206b96c4010/S001/T7-IMPLEMENTATION.md` — **insrc-build** (2026-12-08T10:14:07.150Z)
- `docs/epics/deliver-native-windows-daemon-E20261206b96c4010/evidence/s1-t7-source-validation-2026-12-07.json` — **insrc-build** (2026-12-08T10:14:07.150Z)
- `src/shared/__tests__/wsl-enrollment.test.ts` — **insrc-build** (2026-12-08T10:14:07.150Z)
- `src/shared/wsl-enrollment-files.ts` — **insrc-build** (2026-12-08T10:14:07.150Z)
- `docs/epics/deliver-native-windows-daemon-E20261206b96c4010/evidence/s1-t7-registered-gate-2026-12-07.json` — **insrc-build** (2026-12-08T10:14:07.150Z)
- `docs/epics/deliver-native-windows-daemon-E20261206b96c4010/S001/T8-IMPLEMENTATION.md` — **insrc-build** (2026-12-08T10:14:07.150Z)
- `docs/epics/deliver-native-windows-daemon-E20261206b96c4010/evidence/s1-t8-independent-checks-2026-12-07.json` — **insrc-build** (2026-12-08T10:14:07.150Z)
- `docs/epics/deliver-native-windows-daemon-E20261206b96c4010/evidence/s1-t8-native-profile-development-2026-12-07.json` — **insrc-build** (2026-12-08T10:14:07.150Z)
- `docs/epics/deliver-native-windows-daemon-E20261206b96c4010/evidence/s1-t8-signed-development-2026-12-07.json` — **insrc-build** (2026-12-08T10:14:07.150Z)
- `docs/epics/deliver-native-windows-daemon-E20261206b96c4010/evidence/s1-t8-source-validation-2026-12-07.json` — **insrc-build** (2026-12-08T10:14:07.150Z)
- `src/shared/__tests__/fixtures/wsl-enrollment.ts` — **insrc-build** (2026-12-08T10:14:07.150Z)
- `src/shared/__tests__/fixtures/wsl-host-profile-model.ts` — **insrc-build** (2026-12-08T10:14:07.150Z)
- `src/shared/__tests__/wsl-enrollment-coordinator.test.ts` — **insrc-build** (2026-12-08T10:14:07.150Z)
- `src/shared/wsl-enrollment-coordinator.ts` — **insrc-build** (2026-12-08T10:14:07.150Z)
- `docs/epics/deliver-native-windows-daemon-E20261206b96c4010/evidence/s1-t8-initial-registered-gate-2026-12-07.json` — **insrc-build** (2026-12-08T10:14:07.150Z)
- `docs/epics/deliver-native-windows-daemon-E20261206b96c4010/evidence/s1-t8-tool-timeout-2026-12-07.json` — **insrc-build** (2026-12-08T10:14:07.150Z)
- `docs/handover/wsl-s1-t8-validation-reconnect.md` — **insrc-build** (2026-12-08T10:14:07.150Z)
- `docs/epics/deliver-native-windows-daemon-E20261206b96c4010/evidence/s1-t8-resumed-registered-gate-2026-12-07.json` — **insrc-build** (2026-12-08T10:14:07.150Z)
- `docs/epics/deliver-native-windows-daemon-E20261206b96c4010/evidence/s1-t8-registered-gate-2026-12-07.json` — **insrc-build** (2026-12-08T10:14:07.150Z)
- `docs/epics/deliver-native-windows-daemon-E20261206b96c4010/S001/T9-IMPLEMENTATION.md` — **insrc-build** (2026-12-08T10:14:07.150Z)
- `docs/epics/deliver-native-windows-daemon-E20261206b96c4010/evidence/s1-t9-native-profile-development-2026-12-08.json` — **insrc-build** (2026-12-08T10:14:07.150Z)
- `docs/epics/deliver-native-windows-daemon-E20261206b96c4010/evidence/s1-t9-packaged-native-development-2026-12-08.json` — **insrc-build** (2026-12-08T10:14:07.150Z)
- `docs/handover/wsl-s1-t9-crash-recovery.md` — **insrc-build** (2026-12-08T10:14:07.150Z)
- `scripts/__tests__/fixtures/wsl-bootstrap-codec-native.cs` — **insrc-build** (2026-12-08T10:14:07.150Z)
- `scripts/__tests__/fixtures/wsl-bootstrap-packaged-native.py` — **insrc-build** (2026-12-08T10:14:07.150Z)
- `scripts/__tests__/fixtures/wsl-bootstrap-runtime-negative.py` — **insrc-build** (2026-12-08T10:14:07.150Z)
- `scripts/__tests__/wsl-bootstrap-packaging.test.ts` — **insrc-build** (2026-12-08T10:14:07.150Z)
- `scripts/package-wsl-environment.mjs` — **insrc-build** (2026-12-08T10:14:07.150Z)
- `scripts/wsl-linux-bootstrap.py` — **insrc-build** (2026-12-08T10:14:07.150Z)
- `src/bin/insrc-wsl-environment.ts` — **insrc-build** (2026-12-08T10:14:07.150Z)
- `src/shared/__tests__/wsl-bootstrap.test.ts` — **insrc-build** (2026-12-08T10:14:07.150Z)
- `src/shared/daemon-run-files.ts` — **insrc-build** (2026-12-08T10:14:07.150Z)
- `src/shared/wsl-bootstrap-assets.ts` — **insrc-build** (2026-12-08T10:14:07.150Z)
- `src/shared/wsl-bootstrap-floors.ts` — **insrc-build** (2026-12-08T10:14:07.150Z)
- `src/shared/wsl-bootstrap-policy.ts` — **insrc-build** (2026-12-08T10:14:07.150Z)
- `src/shared/wsl-bootstrap-protocol.ts` — **insrc-build** (2026-12-08T10:14:07.150Z)
