<!-- insrc:artifact BUILD-b96c401021db48d8-s1 -->

# Build (plan-driven) — Story s1

**Standalone:** no  ·  **Created:** 2026-12-06T15:40:30.407Z  ·  **Updated:** 2026-12-07T07:04:32.911Z

**Commit:** fb84b3a61

## Summary

Implemented T5 read-only WSL Linux preflight and independent native Windows context challenge, strict context/profile/ext4/capability decoding, retained identity checks and actual SO_PEERPIDFD/source-actor preflight. Thirty-two focused cases passed, affected cases were rechecked, eleven native development cases and the T4 signed-bootstrap regression passed with current fixture cleanup. Packaging and full qualification remain later tasks; cumulative Story BUILD approval is deferred.

## Tasks validated

- ✓ `t1`
- ✓ `t2`
- ✓ `t3`
- ✓ `t4`
- ✗ `t5`

**Tests:** [TESTS.md](TESTS.md) — what the gate ran for each Task, and what each test case did.

## Changes

- `src/assets/wsl/README.md` — **insrc-build** (2026-12-07T07:04:32.911Z)
- `src/assets/wsl/wsl-v1.schema.json` — **insrc-build** (2026-12-07T07:04:32.911Z)
- `src/assets/wsl/wsl-v1.vectors.json` — **insrc-build** (2026-12-07T07:04:32.911Z)
- `src/shared/__tests__/wsl-codec.test.ts` — **insrc-build** (2026-12-07T07:04:32.911Z)
- `src/shared/wsl-codec.ts` — **insrc-build** (2026-12-07T07:04:32.911Z)
- `src/shared/wsl-enrollment.ts` — **insrc-build** (2026-12-07T07:04:32.911Z)
- `src/shared/wsl-environment.ts` — **insrc-build** (2026-12-07T07:04:32.911Z)
- `src/shared/wsl-evidence.ts` — **insrc-build** (2026-12-07T07:04:32.911Z)
- `src/shared/wsl-runtime-admission.ts` — **insrc-build** (2026-12-07T07:04:32.911Z)
- `src/assets/wsl/wsl-fingerprint-v1.schema.json` — **insrc-build** (2026-12-07T07:04:32.911Z)
- `src/assets/wsl/wsl-fingerprint-v1.vectors.json` — **insrc-build** (2026-12-07T07:04:32.911Z)
- `src/shared/__tests__/wsl-evidence.test.ts` — **insrc-build** (2026-12-07T07:04:32.911Z)
- `docs/epics/deliver-native-windows-daemon-E20261206b96c4010/DESIGN-CORRECTIONS.md` — **insrc-build** (2026-12-07T07:04:32.911Z)
- `docs/epics/deliver-native-windows-daemon-E20261206b96c4010/DESIGN-STATUS.md` — **insrc-build** (2026-12-07T07:04:32.911Z)
- `docs/epics/deliver-native-windows-daemon-E20261206b96c4010/S001/T1-REVIEW-FIXES.md` — **insrc-build** (2026-12-07T07:04:32.911Z)
- `docs/epics/deliver-native-windows-daemon-E20261206b96c4010/S001/T3-IMPLEMENTATION.md` — **insrc-build** (2026-12-07T07:04:32.911Z)
- `docs/epics/deliver-native-windows-daemon-E20261206b96c4010/evidence/s1-build-approval-cadence-2026-12-07.json` — **insrc-build** (2026-12-07T07:04:32.911Z)
- `docs/epics/deliver-native-windows-daemon-E20261206b96c4010/evidence/s1-t3-self-check-2026-12-07.json` — **insrc-build** (2026-12-07T07:04:32.911Z)
- `src/assets/wsl/wsl-authority-v1.vectors.json` — **insrc-build** (2026-12-07T07:04:32.911Z)
- `src/shared/__tests__/wsl-runtime-admission.test.ts` — **insrc-build** (2026-12-07T07:04:32.911Z)
- `src/shared/wsl-floor-store.ts` — **insrc-build** (2026-12-07T07:04:32.911Z)
- `docs/epics/deliver-native-windows-daemon-E20261206b96c4010/S001/T4-IMPLEMENTATION.md` — **insrc-build** (2026-12-07T07:04:32.911Z)
- `docs/epics/deliver-native-windows-daemon-E20261206b96c4010/evidence/s1-t4-native-development-2026-12-07.json` — **insrc-build** (2026-12-07T07:04:32.911Z)
- `docs/epics/deliver-native-windows-daemon-E20261206b96c4010/evidence/s1-t4-self-check-2026-12-07.json` — **insrc-build** (2026-12-07T07:04:32.911Z)
- `docs/epics/deliver-native-windows-daemon-E20261206b96c4010/evidence/s1-t4-windows-preflight-2026-12-07.json` — **insrc-build** (2026-12-07T07:04:32.911Z)
- `scripts/__tests__/fixtures/wsl-host-native-fixture.ps1` — **insrc-build** (2026-12-07T07:04:32.911Z)
- `scripts/wsl-environment.ps1` — **insrc-build** (2026-12-07T07:04:32.911Z)
- `src/native/wsl-environment/README.md` — **insrc-build** (2026-12-07T07:04:32.911Z)
- `src/native/wsl-environment/observer.cs` — **insrc-build** (2026-12-07T07:04:32.911Z)
- `src/shared/__tests__/wsl-host-observation.test.ts` — **insrc-build** (2026-12-07T07:04:32.911Z)
- `src/shared/wsl-host-observation.ts` — **insrc-build** (2026-12-07T07:04:32.911Z)
- `docs/epics/deliver-native-windows-daemon-E20261206b96c4010/evidence/s1-t4-first-registered-gate-2026-12-07.json` — **insrc-build** (2026-12-07T07:04:32.911Z)
- `docs/epics/deliver-native-windows-daemon-E20261206b96c4010/evidence/s1-t4-signed-native-development-2026-12-07.json` — **insrc-build** (2026-12-07T07:04:32.911Z)
- `scripts/__tests__/fixtures/wsl-host-signed-fixture.ps1` — **insrc-build** (2026-12-07T07:04:32.911Z)
- `scripts/wsl-environment-entry.ps1` — **insrc-build** (2026-12-07T07:04:32.911Z)
- `src/native/wsl-environment/bootstrap.cs` — **insrc-build** (2026-12-07T07:04:32.911Z)
- `.insrc/artifacts/TASKS-b96c401021db48d8-s1.log.jsonl` — **insrc-build** (2026-12-07T07:04:32.911Z)
- `docs/epics/deliver-native-windows-daemon-E20261206b96c4010/evidence/s1-t4-registered-gate-2026-12-07.json` — **insrc-build** (2026-12-07T07:04:32.911Z)
- `docs/epics/deliver-native-windows-daemon-E20261206b96c4010/S001/T5-IMPLEMENTATION.md` — **insrc-build** (2026-12-07T07:04:32.911Z)
- `docs/epics/deliver-native-windows-daemon-E20261206b96c4010/evidence/s1-t5-native-development-2026-12-07.json` — **insrc-build** (2026-12-07T07:04:32.911Z)
- `docs/epics/deliver-native-windows-daemon-E20261206b96c4010/evidence/s1-t5-self-check-2026-12-07.json` — **insrc-build** (2026-12-07T07:04:32.911Z)
- `docs/epics/deliver-native-windows-daemon-E20261206b96c4010/evidence/s1-t5-t4-signed-regression-2026-12-07.json` — **insrc-build** (2026-12-07T07:04:32.911Z)
- `scripts/__tests__/fixtures/wsl-linux-native-driver.py` — **insrc-build** (2026-12-07T07:04:32.911Z)
- `scripts/wsl-environment-probe.sh` — **insrc-build** (2026-12-07T07:04:32.911Z)
- `src/native/wsl-environment/context-probe.cs` — **insrc-build** (2026-12-07T07:04:32.911Z)
- `src/shared/__tests__/fixtures/wsl-linux-observation.ts` — **insrc-build** (2026-12-07T07:04:32.911Z)
- `src/shared/__tests__/wsl-environment.test.ts` — **insrc-build** (2026-12-07T07:04:32.911Z)
