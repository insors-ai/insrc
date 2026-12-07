<!-- insrc:artifact BUILD-b96c401021db48d8-s1 -->

# Build (plan-driven) — Story s1

**Standalone:** no  ·  **Created:** 2026-12-06T15:40:30.407Z  ·  **Updated:** 2026-12-07T06:03:21.310Z

**Commit:** 4c1f22b9a

## Summary

S1 t1-t3 remain validated. T4 at 4c1f22b9a corrects both first-gate findings: the independently trusted Windows bootstrap now verifies the exact pinned signed asset inventory and supplies a concrete sealed owner; an outer kill-on-close Windows job watchdog covers synchronous authentication, file reads, assembly/loading and the complete probe, emits bounded unavailable/timeout JSON, and waits for closure before positive output. Source build and 29 focused tests passed. Windows genuine-signature fixtures passed positive execution, invalid signature/purpose/lane/asset rejection, normal Restricted-policy enforcement and a blocking-authentication timeout in 11856 ms; Node/OpenSSL independently verified the actual signature. Test issuer authority is ephemeral, not release qualification. T9 provisions/packages real trust and final bytes; t16/t17 retain full platform/native qualification. T5-t17 remain; cumulative BUILD stays open until the entire Story is built and validated.

## Tasks validated

- ✓ `t1`
- ✓ `t2`
- ✓ `t3`
- ✓ `t4`

**Tests:** [TESTS.md](TESTS.md) — what the gate ran for each Task, and what each test case did.

## Changes

- `src/assets/wsl/README.md` — **insrc-build** (2026-12-07T06:03:21.310Z)
- `src/assets/wsl/wsl-v1.schema.json` — **insrc-build** (2026-12-07T06:03:21.310Z)
- `src/assets/wsl/wsl-v1.vectors.json` — **insrc-build** (2026-12-07T06:03:21.310Z)
- `src/shared/__tests__/wsl-codec.test.ts` — **insrc-build** (2026-12-07T06:03:21.310Z)
- `src/shared/wsl-codec.ts` — **insrc-build** (2026-12-07T06:03:21.310Z)
- `src/shared/wsl-enrollment.ts` — **insrc-build** (2026-12-07T06:03:21.310Z)
- `src/shared/wsl-environment.ts` — **insrc-build** (2026-12-07T06:03:21.310Z)
- `src/shared/wsl-evidence.ts` — **insrc-build** (2026-12-07T06:03:21.310Z)
- `src/shared/wsl-runtime-admission.ts` — **insrc-build** (2026-12-07T06:03:21.310Z)
- `src/assets/wsl/wsl-fingerprint-v1.schema.json` — **insrc-build** (2026-12-07T06:03:21.310Z)
- `src/assets/wsl/wsl-fingerprint-v1.vectors.json` — **insrc-build** (2026-12-07T06:03:21.310Z)
- `src/shared/__tests__/wsl-evidence.test.ts` — **insrc-build** (2026-12-07T06:03:21.310Z)
- `docs/epics/deliver-native-windows-daemon-E20261206b96c4010/DESIGN-CORRECTIONS.md` — **insrc-build** (2026-12-07T06:03:21.310Z)
- `docs/epics/deliver-native-windows-daemon-E20261206b96c4010/DESIGN-STATUS.md` — **insrc-build** (2026-12-07T06:03:21.310Z)
- `docs/epics/deliver-native-windows-daemon-E20261206b96c4010/S001/T1-REVIEW-FIXES.md` — **insrc-build** (2026-12-07T06:03:21.310Z)
- `docs/epics/deliver-native-windows-daemon-E20261206b96c4010/S001/T3-IMPLEMENTATION.md` — **insrc-build** (2026-12-07T06:03:21.310Z)
- `docs/epics/deliver-native-windows-daemon-E20261206b96c4010/evidence/s1-build-approval-cadence-2026-12-07.json` — **insrc-build** (2026-12-07T06:03:21.310Z)
- `docs/epics/deliver-native-windows-daemon-E20261206b96c4010/evidence/s1-t3-self-check-2026-12-07.json` — **insrc-build** (2026-12-07T06:03:21.310Z)
- `src/assets/wsl/wsl-authority-v1.vectors.json` — **insrc-build** (2026-12-07T06:03:21.310Z)
- `src/shared/__tests__/wsl-runtime-admission.test.ts` — **insrc-build** (2026-12-07T06:03:21.310Z)
- `src/shared/wsl-floor-store.ts` — **insrc-build** (2026-12-07T06:03:21.310Z)
- `docs/epics/deliver-native-windows-daemon-E20261206b96c4010/S001/T4-IMPLEMENTATION.md` — **insrc-build** (2026-12-07T06:03:21.310Z)
- `docs/epics/deliver-native-windows-daemon-E20261206b96c4010/evidence/s1-t4-native-development-2026-12-07.json` — **insrc-build** (2026-12-07T06:03:21.310Z)
- `docs/epics/deliver-native-windows-daemon-E20261206b96c4010/evidence/s1-t4-self-check-2026-12-07.json` — **insrc-build** (2026-12-07T06:03:21.310Z)
- `docs/epics/deliver-native-windows-daemon-E20261206b96c4010/evidence/s1-t4-windows-preflight-2026-12-07.json` — **insrc-build** (2026-12-07T06:03:21.310Z)
- `scripts/__tests__/fixtures/wsl-host-native-fixture.ps1` — **insrc-build** (2026-12-07T06:03:21.310Z)
- `scripts/wsl-environment.ps1` — **insrc-build** (2026-12-07T06:03:21.310Z)
- `src/native/wsl-environment/README.md` — **insrc-build** (2026-12-07T06:03:21.310Z)
- `src/native/wsl-environment/observer.cs` — **insrc-build** (2026-12-07T06:03:21.310Z)
- `src/shared/__tests__/wsl-host-observation.test.ts` — **insrc-build** (2026-12-07T06:03:21.310Z)
- `src/shared/wsl-host-observation.ts` — **insrc-build** (2026-12-07T06:03:21.310Z)
- `docs/epics/deliver-native-windows-daemon-E20261206b96c4010/evidence/s1-t4-first-registered-gate-2026-12-07.json` — **insrc-build** (2026-12-07T06:03:21.310Z)
- `docs/epics/deliver-native-windows-daemon-E20261206b96c4010/evidence/s1-t4-signed-native-development-2026-12-07.json` — **insrc-build** (2026-12-07T06:03:21.310Z)
- `scripts/__tests__/fixtures/wsl-host-signed-fixture.ps1` — **insrc-build** (2026-12-07T06:03:21.310Z)
- `scripts/wsl-environment-entry.ps1` — **insrc-build** (2026-12-07T06:03:21.310Z)
- `src/native/wsl-environment/bootstrap.cs` — **insrc-build** (2026-12-07T06:03:21.310Z)
