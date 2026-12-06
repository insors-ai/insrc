<!-- insrc:artifact BUILD-b96c401021db48d8-s1 -->

# Build (plan-driven) — Story s1

**Standalone:** no  ·  **Created:** 2026-12-06T15:40:30.407Z  ·  **Updated:** 2026-12-06T17:04:57.110Z

**Commit:** 142b25aa2

## Summary

S1/t1 codecs and S1/t2 immutable WSL execution subjects, stable physical environment fingerprints, exact byte/link inventories and separate external envelope hash domains are implemented at 142b25aa2. T2 reuses the strict canonical serializer and t1 raw lexical checks; independent Python hashes and schema fixtures verify the encoding. Only t1/t2 are implemented; t3-t17, signature/admission verification and native Windows/WSL qualification remain pending.

## Tasks validated

- ✓ `t1`
- ✓ `t2`

**Tests:** [TESTS.md](TESTS.md) — what the gate ran for each Task, and what each test case did.

## Changes

- `src/assets/wsl/README.md` — **insrc-build** (2026-12-06T17:04:57.110Z)
- `src/assets/wsl/wsl-v1.schema.json` — **insrc-build** (2026-12-06T17:04:57.110Z)
- `src/assets/wsl/wsl-v1.vectors.json` — **insrc-build** (2026-12-06T17:04:57.110Z)
- `src/shared/__tests__/wsl-codec.test.ts` — **insrc-build** (2026-12-06T17:04:57.110Z)
- `src/shared/wsl-codec.ts` — **insrc-build** (2026-12-06T17:04:57.110Z)
- `src/shared/wsl-enrollment.ts` — **insrc-build** (2026-12-06T17:04:57.110Z)
- `src/shared/wsl-environment.ts` — **insrc-build** (2026-12-06T17:04:57.110Z)
- `src/shared/wsl-evidence.ts` — **insrc-build** (2026-12-06T17:04:57.110Z)
- `src/shared/wsl-runtime-admission.ts` — **insrc-build** (2026-12-06T17:04:57.110Z)
- `src/assets/wsl/wsl-fingerprint-v1.schema.json` — **insrc-build** (2026-12-06T17:04:57.110Z)
- `src/assets/wsl/wsl-fingerprint-v1.vectors.json` — **insrc-build** (2026-12-06T17:04:57.110Z)
- `src/shared/__tests__/wsl-evidence.test.ts` — **insrc-build** (2026-12-06T17:04:57.110Z)
