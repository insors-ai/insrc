<!-- insrc:artifact BUILD-2199f0a64ccf33ad-s1 -->

# Build (standalone trivial) — Story s1

**Size class:** trivial  ·  **Standalone:** yes  ·  **Created:** 2026-11-29T18:04:34.196Z  ·  **Updated:** 2026-11-29T18:08:09.674Z

**Commit:** 468254a30

## Scope

Make pure Vibe imports safe in production-shaped extension/native bundles while preserving configuration warnings and CLI behavior. Reuse upstream0d543ecfd production logger alias in the separate native fixture build; verify bundled import and actual native authoring without probe-worker suppression. Avoid duplicating the upstream repair.

## Triage rationale

Approved small bugfix ISSUE; upstream has implemented the production alias, so remaining repair reuses that build policy for actual native qualification, with regression coverage.

## Summary

Reused the production fix already committed by another session as0d543ecfd rather than duplicate backend changes: export its existing logger policy and apply the identical plugin to the separate native fixture bundle. Configuration warnings and Vibe CLI/read-only behavior are untouched; ordinary environment settings remain, with no probe-worker logging suppression. The actual supported-floor saved-daemon authoring suite passes all required native scenarios in runc66d0f4f-1a2d-4b7b-9e60-7db67b434c35, retained/home/subho/.insrc/q/s2/insrc-scratch-host-CfCfpc. Production self-contained CJS import regression also passes in runb8f422cb-df91-4a86-9622-6bd926fa895e using the real extension bundler and a child process without node_modules. Change committed as468254a30; only two files/four added lines. This fixes bootstrap; S002 reopen diagnosis, remaining native/current timing and packaging task accounting continue independently.

## Tasks validated

- ✓ `s1`

**Tests:** [TESTS.md](TESTS.md) — what the gate ran for each Task, and what each test case did.

## Changes

- `vscode-plugin/esbuild.mjs` — **insrc-build** (2026-11-29T18:08:09.674Z)
- `vscode-plugin/src/panels/__tests__/fixtures/scratch-native-runner.ts` — **insrc-build** (2026-11-29T18:08:09.674Z)
