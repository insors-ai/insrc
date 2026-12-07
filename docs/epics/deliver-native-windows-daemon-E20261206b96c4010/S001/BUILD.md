<!-- insrc:artifact BUILD-b96c401021db48d8-s1 -->

# Build (plan-driven) — Story s1

**Standalone:** no  ·  **Created:** 2026-12-06T15:40:30.407Z  ·  **Updated:** 2026-12-07T12:07:30.512Z

**Commit:** 6ab1b087d

## Summary

T5 implements complete read-only WSL Linux identity/ext4/capability preflight with an independently verified native Windows context challenge. The approved policy defect ISSUE-1d8d3c283e67856d is implemented in commit 5e9d60982 and its registered correction validation passed: the existing signed root now owns compiled fixed orchestration, forwards the root proposal and maps the authenticated helper path without PowerShell hosting or policy overrides. Full signed default/Restricted/warm native observations passed (6227/648/703ms), bounded authentication stall refused (10783ms), and tampered assets/signatures, wrong role/lane/context refused with current Windows/Linux fixture cleanup and unchanged policies. All 32 focused cases passed; strict Node decoding and independent OpenSSL signature verification passed. Evidence: docs/standalone/run-authenticated-wsl-bootstrap-under-default-E202612071d8d3c28/evidence/native-default-policy-proof.json. Release packaging, enrollment and final owned-runtime/fault qualification remain later tasks; cumulative S1 BUILD approval remains deferred.

## Tasks validated

- ✓ `t1`
- ✓ `t2`
- ✓ `t3`
- ✓ `t4`
- ✓ `t5`

**Tests:** [TESTS.md](TESTS.md) — what the gate ran for each Task, and what each test case did.

## Changes

- `src/assets/wsl/README.md` — **insrc-build** (2026-12-07T12:07:30.512Z)
- `src/assets/wsl/wsl-v1.schema.json` — **insrc-build** (2026-12-07T12:07:30.512Z)
- `src/assets/wsl/wsl-v1.vectors.json` — **insrc-build** (2026-12-07T12:07:30.512Z)
- `src/shared/__tests__/wsl-codec.test.ts` — **insrc-build** (2026-12-07T12:07:30.512Z)
- `src/shared/wsl-codec.ts` — **insrc-build** (2026-12-07T12:07:30.512Z)
- `src/shared/wsl-enrollment.ts` — **insrc-build** (2026-12-07T12:07:30.512Z)
- `src/shared/wsl-environment.ts` — **insrc-build** (2026-12-07T12:07:30.512Z)
- `src/shared/wsl-evidence.ts` — **insrc-build** (2026-12-07T12:07:30.512Z)
- `src/shared/wsl-runtime-admission.ts` — **insrc-build** (2026-12-07T12:07:30.512Z)
- `src/assets/wsl/wsl-fingerprint-v1.schema.json` — **insrc-build** (2026-12-07T12:07:30.512Z)
- `src/assets/wsl/wsl-fingerprint-v1.vectors.json` — **insrc-build** (2026-12-07T12:07:30.512Z)
- `src/shared/__tests__/wsl-evidence.test.ts` — **insrc-build** (2026-12-07T12:07:30.512Z)
- `docs/epics/deliver-native-windows-daemon-E20261206b96c4010/DESIGN-CORRECTIONS.md` — **insrc-build** (2026-12-07T12:07:30.512Z)
- `docs/epics/deliver-native-windows-daemon-E20261206b96c4010/DESIGN-STATUS.md` — **insrc-build** (2026-12-07T12:07:30.512Z)
- `docs/epics/deliver-native-windows-daemon-E20261206b96c4010/S001/T1-REVIEW-FIXES.md` — **insrc-build** (2026-12-07T12:07:30.512Z)
- `docs/epics/deliver-native-windows-daemon-E20261206b96c4010/S001/T3-IMPLEMENTATION.md` — **insrc-build** (2026-12-07T12:07:30.512Z)
- `docs/epics/deliver-native-windows-daemon-E20261206b96c4010/evidence/s1-build-approval-cadence-2026-12-07.json` — **insrc-build** (2026-12-07T12:07:30.512Z)
- `docs/epics/deliver-native-windows-daemon-E20261206b96c4010/evidence/s1-t3-self-check-2026-12-07.json` — **insrc-build** (2026-12-07T12:07:30.512Z)
- `src/assets/wsl/wsl-authority-v1.vectors.json` — **insrc-build** (2026-12-07T12:07:30.512Z)
- `src/shared/__tests__/wsl-runtime-admission.test.ts` — **insrc-build** (2026-12-07T12:07:30.512Z)
- `src/shared/wsl-floor-store.ts` — **insrc-build** (2026-12-07T12:07:30.512Z)
- `docs/epics/deliver-native-windows-daemon-E20261206b96c4010/S001/T4-IMPLEMENTATION.md` — **insrc-build** (2026-12-07T12:07:30.512Z)
- `docs/epics/deliver-native-windows-daemon-E20261206b96c4010/evidence/s1-t4-native-development-2026-12-07.json` — **insrc-build** (2026-12-07T12:07:30.512Z)
- `docs/epics/deliver-native-windows-daemon-E20261206b96c4010/evidence/s1-t4-self-check-2026-12-07.json` — **insrc-build** (2026-12-07T12:07:30.512Z)
- `docs/epics/deliver-native-windows-daemon-E20261206b96c4010/evidence/s1-t4-windows-preflight-2026-12-07.json` — **insrc-build** (2026-12-07T12:07:30.512Z)
- `scripts/__tests__/fixtures/wsl-host-native-fixture.ps1` — **insrc-build** (2026-12-07T12:07:30.512Z)
- `scripts/wsl-environment.ps1` — **insrc-build** (2026-12-07T12:07:30.512Z)
- `src/native/wsl-environment/README.md` — **insrc-build** (2026-12-07T12:07:30.512Z)
- `src/native/wsl-environment/observer.cs` — **insrc-build** (2026-12-07T12:07:30.512Z)
- `src/shared/__tests__/wsl-host-observation.test.ts` — **insrc-build** (2026-12-07T12:07:30.512Z)
- `src/shared/wsl-host-observation.ts` — **insrc-build** (2026-12-07T12:07:30.512Z)
- `docs/epics/deliver-native-windows-daemon-E20261206b96c4010/evidence/s1-t4-first-registered-gate-2026-12-07.json` — **insrc-build** (2026-12-07T12:07:30.512Z)
- `docs/epics/deliver-native-windows-daemon-E20261206b96c4010/evidence/s1-t4-signed-native-development-2026-12-07.json` — **insrc-build** (2026-12-07T12:07:30.512Z)
- `scripts/__tests__/fixtures/wsl-host-signed-fixture.ps1` — **insrc-build** (2026-12-07T12:07:30.512Z)
- `scripts/wsl-environment-entry.ps1` — **insrc-build** (2026-12-07T12:07:30.512Z)
- `src/native/wsl-environment/bootstrap.cs` — **insrc-build** (2026-12-07T12:07:30.512Z)
- `.insrc/artifacts/TASKS-b96c401021db48d8-s1.log.jsonl` — **insrc-build** (2026-12-07T12:07:30.512Z)
- `docs/epics/deliver-native-windows-daemon-E20261206b96c4010/evidence/s1-t4-registered-gate-2026-12-07.json` — **insrc-build** (2026-12-07T12:07:30.512Z)
- `docs/epics/deliver-native-windows-daemon-E20261206b96c4010/S001/T5-IMPLEMENTATION.md` — **insrc-build** (2026-12-07T12:07:30.512Z)
- `docs/epics/deliver-native-windows-daemon-E20261206b96c4010/evidence/s1-t5-native-development-2026-12-07.json` — **insrc-build** (2026-12-07T12:07:30.512Z)
- `docs/epics/deliver-native-windows-daemon-E20261206b96c4010/evidence/s1-t5-self-check-2026-12-07.json` — **insrc-build** (2026-12-07T12:07:30.512Z)
- `docs/epics/deliver-native-windows-daemon-E20261206b96c4010/evidence/s1-t5-t4-signed-regression-2026-12-07.json` — **insrc-build** (2026-12-07T12:07:30.512Z)
- `scripts/__tests__/fixtures/wsl-linux-native-driver.py` — **insrc-build** (2026-12-07T12:07:30.512Z)
- `scripts/wsl-environment-probe.sh` — **insrc-build** (2026-12-07T12:07:30.512Z)
- `src/native/wsl-environment/context-probe.cs` — **insrc-build** (2026-12-07T12:07:30.512Z)
- `src/shared/__tests__/fixtures/wsl-linux-observation.ts` — **insrc-build** (2026-12-07T12:07:30.512Z)
- `src/shared/__tests__/wsl-environment.test.ts` — **insrc-build** (2026-12-07T12:07:30.512Z)
- `docs/epics/deliver-native-windows-daemon-E20261206b96c4010/evidence/s1-t5-first-registered-gate-2026-12-07.json` — **insrc-build** (2026-12-07T12:07:30.512Z)
- `docs/epics/deliver-native-windows-daemon-E20261206b96c4010/evidence/s1-t5-signed-default-policy-2026-12-07.json` — **insrc-build** (2026-12-07T12:07:30.512Z)
- `docs/epics/deliver-native-windows-daemon-E20261206b96c4010/evidence/s1-t5-t4-six-asset-regression-2026-12-07.json` — **insrc-build** (2026-12-07T12:07:30.512Z)
- `docs/epics/deliver-native-windows-daemon-E20261206b96c4010/evidence/s1-t5-wiring-fixes-2026-12-07.json` — **insrc-build** (2026-12-07T12:07:30.512Z)
- `scripts/__tests__/fixtures/wsl-preflight-signed-linux.py` — **insrc-build** (2026-12-07T12:07:30.512Z)
- `scripts/__tests__/fixtures/wsl-preflight-signed.py` — **insrc-build** (2026-12-07T12:07:30.512Z)
