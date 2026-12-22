<!-- insrc:artifact BUILD-c4c7855c8e94acc5-s1 -->

# Build (standalone) — Story s1

**Standalone:** yes  ·  **Created:** 2026-12-21T06:40:51.077Z  ·  **Updated:** 2026-12-21T07:54:32.560Z

**Commit:** 6e68a47e2

## Summary

Exact candidate 2f6b693a5 passed all 70 Windows and WSL cases. The checkout retains actual matching plan and outcomes in evidence/raw/pre-disposal.json.gz, all four Windows export bytes, the cold build, enrollment, floor and supervisor results, and both signed public records. A local readback verified both signatures with the existing verifier signing-byte implementation, all four digests, full case IDs and closures, the signed window ending 9.6 seconds after controller closure, and Linux fixture removal.

## Tasks validated

- ✓ `t1`
- ✓ `t2`
- ✓ `t3`

**Tests:** [TESTS.md](TESTS.md) — what the gate ran for each Task, and what each test case did.

## Changes

- `scripts/__tests__/fixtures/wsl-native-suite-entry.mjs` — **insrc-build** (2026-12-21T07:54:32.560Z)
- `scripts/__tests__/fixtures/wsl-qualification-control-launch.py` — **insrc-build** (2026-12-21T07:54:32.560Z)
- `scripts/__tests__/wsl-qualification-receipt.test.ts` — **insrc-build** (2026-12-21T07:54:32.560Z)
- `scripts/wsl-native-suite.mjs` — **insrc-build** (2026-12-21T07:54:32.560Z)
- `scripts/__tests__/fixtures/wsl-qualification-export-controller.ps1` — **insrc-build** (2026-12-21T07:54:32.560Z)
- `scripts/__tests__/fixtures/wsl-qualification-receipt-check.ps1` — **insrc-build** (2026-12-21T07:54:32.560Z)
- `docs/standalone/complete-bounded-wsl-qualification-receipt-E20261220c4c7855c/S001/evidence/windows-wsl-qualification.json` — **insrc-build** (2026-12-21T07:54:32.560Z)
- `docs/standalone/complete-bounded-wsl-qualification-receipt-E20261220c4c7855c/S001/evidence/README.md` — **insrc-build** (2026-12-21T07:54:32.560Z)
- `docs/standalone/complete-bounded-wsl-qualification-receipt-E20261220c4c7855c/S001/evidence/raw/bootstrap-policy.json` — **insrc-build** (2026-12-21T07:54:32.560Z)
- `docs/standalone/complete-bounded-wsl-qualification-receipt-E20261220c4c7855c/S001/evidence/raw/controller-result.json` — **insrc-build** (2026-12-21T07:54:32.560Z)
- `docs/standalone/complete-bounded-wsl-qualification-receipt-E20261220c4c7855c/S001/evidence/raw/observed-candidate.json` — **insrc-build** (2026-12-21T07:54:32.560Z)
- `docs/standalone/complete-bounded-wsl-qualification-receipt-E20261220c4c7855c/S001/evidence/raw/pre-disposal.json.gz` — **insrc-build** (2026-12-21T07:54:32.560Z)
- `docs/standalone/complete-bounded-wsl-qualification-receipt-E20261220c4c7855c/S001/evidence/raw/readiness.json` — **insrc-build** (2026-12-21T07:54:32.560Z)
- `docs/standalone/complete-bounded-wsl-qualification-receipt-E20261220c4c7855c/S001/evidence/raw/signed-qualification-request.json` — **insrc-build** (2026-12-21T07:54:32.560Z)
- `docs/standalone/complete-bounded-wsl-qualification-receipt-E20261220c4c7855c/S001/evidence/raw/signed-trust.json` — **insrc-build** (2026-12-21T07:54:32.560Z)
- `docs/standalone/complete-bounded-wsl-qualification-receipt-E20261220c4c7855c/S001/evidence/raw/terminal.json` — **insrc-build** (2026-12-21T07:54:32.560Z)
- `docs/standalone/complete-bounded-wsl-qualification-receipt-E20261220c4c7855c/S001/evidence/raw/windows-cold-build.json` — **insrc-build** (2026-12-21T07:54:32.560Z)
- `docs/standalone/complete-bounded-wsl-qualification-receipt-E20261220c4c7855c/S001/evidence/raw/windows-enrollment.json` — **insrc-build** (2026-12-21T07:54:32.560Z)
- `docs/standalone/complete-bounded-wsl-qualification-receipt-E20261220c4c7855c/S001/evidence/raw/windows-matrix-result.json` — **insrc-build** (2026-12-21T07:54:32.560Z)
- `docs/standalone/complete-bounded-wsl-qualification-receipt-E20261220c4c7855c/S001/evidence/raw/wsl-disposition.json` — **insrc-build** (2026-12-21T07:54:32.560Z)
- `docs/standalone/complete-bounded-wsl-qualification-receipt-E20261220c4c7855c/S001/evidence/raw/wsl-prequalification-floor.json` — **insrc-build** (2026-12-21T07:54:32.560Z)
