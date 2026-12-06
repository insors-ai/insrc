<!-- insrc:artifact BUILD-b96c401021db48d8-s1 -->

# Build (plan-driven) — Story s1

**Standalone:** no  ·  **Created:** 2026-12-06T15:40:30.407Z  ·  **Updated:** 2026-12-06T19:12:35.893Z

**Commit:** b95d9bd09

## Summary

S1 t1/t2 contracts and fingerprints and t3 role-separated WSL Ed25519 verification with independent durable authority floors are implemented at b95d9bd09. The verifier checks independently pinned lane/root/current role authority, exact subjects/context/anchor and actual owner artifact callbacks; it persists revocations and sequence floors before admission and fences interrupted publication. All 12 new tests passed; focused regressions passed 27 with one existing Darwin-only case skipped on Linux. No live Windows/WSL qualification or installed-entry wiring is claimed; t4-t17 remain. BUILD remains open until the entire Story is built and validated, per the user's explicit instruction.

## Tasks validated

- ✓ `t1`
- ✓ `t2`
- ✓ `t3`

**Tests:** [TESTS.md](TESTS.md) — what the gate ran for each Task, and what each test case did.

## Changes

- `src/assets/wsl/README.md` — **insrc-build** (2026-12-06T19:12:35.893Z)
- `src/assets/wsl/wsl-v1.schema.json` — **insrc-build** (2026-12-06T19:12:35.893Z)
- `src/assets/wsl/wsl-v1.vectors.json` — **insrc-build** (2026-12-06T19:12:35.893Z)
- `src/shared/__tests__/wsl-codec.test.ts` — **insrc-build** (2026-12-06T19:12:35.893Z)
- `src/shared/wsl-codec.ts` — **insrc-build** (2026-12-06T19:12:35.893Z)
- `src/shared/wsl-enrollment.ts` — **insrc-build** (2026-12-06T19:12:35.893Z)
- `src/shared/wsl-environment.ts` — **insrc-build** (2026-12-06T19:12:35.893Z)
- `src/shared/wsl-evidence.ts` — **insrc-build** (2026-12-06T19:12:35.893Z)
- `src/shared/wsl-runtime-admission.ts` — **insrc-build** (2026-12-06T19:12:35.893Z)
- `src/assets/wsl/wsl-fingerprint-v1.schema.json` — **insrc-build** (2026-12-06T19:12:35.893Z)
- `src/assets/wsl/wsl-fingerprint-v1.vectors.json` — **insrc-build** (2026-12-06T19:12:35.893Z)
- `src/shared/__tests__/wsl-evidence.test.ts` — **insrc-build** (2026-12-06T19:12:35.893Z)
- `docs/epics/deliver-native-windows-daemon-E20261206b96c4010/DESIGN-CORRECTIONS.md` — **insrc-build** (2026-12-06T19:12:35.893Z)
- `docs/epics/deliver-native-windows-daemon-E20261206b96c4010/DESIGN-STATUS.md` — **insrc-build** (2026-12-06T19:12:35.893Z)
- `docs/epics/deliver-native-windows-daemon-E20261206b96c4010/S001/T1-REVIEW-FIXES.md` — **insrc-build** (2026-12-06T19:12:35.893Z)
- `docs/epics/deliver-native-windows-daemon-E20261206b96c4010/S001/T3-IMPLEMENTATION.md` — **insrc-build** (2026-12-06T19:12:35.893Z)
- `docs/epics/deliver-native-windows-daemon-E20261206b96c4010/evidence/s1-build-approval-cadence-2026-12-07.json` — **insrc-build** (2026-12-06T19:12:35.893Z)
- `docs/epics/deliver-native-windows-daemon-E20261206b96c4010/evidence/s1-t3-self-check-2026-12-07.json` — **insrc-build** (2026-12-06T19:12:35.893Z)
- `src/assets/wsl/wsl-authority-v1.vectors.json` — **insrc-build** (2026-12-06T19:12:35.893Z)
- `src/shared/__tests__/wsl-runtime-admission.test.ts` — **insrc-build** (2026-12-06T19:12:35.893Z)
- `src/shared/wsl-floor-store.ts` — **insrc-build** (2026-12-06T19:12:35.893Z)
