<!-- insrc:artifact BUILD-c3d71313f34bce71-s4 -->

# Build (plan-driven) — Story s4

**Standalone:** no  ·  **Created:** 2026-12-01T10:04:31.504Z  ·  **Updated:** 2026-12-01T10:17:28.497Z

**Commit:** 6e63b8851

## Summary

Epic impact: S1 defines shared external Node, release identity and control ownership. S2 uses the same app-only receipt and runtime contract for development payloads. S3 owns dependency consent and Ollama, outside daemon boot. T3 gates the actual compiled application, PATHS evaluation, native storage imports and store-owner declaration on the installed receipt, pinned process and live grant after native lease acquisition. The macOS host fixture reaches the real declaration, checks every readiness field and verifies unused PATH and release-local fallback traps; normal application publication follows listener readiness. No VM ran.

## Tasks validated

- ✓ `t3`

**Tests:** [TESTS.md](TESTS.md) — what the gate ran for each Task, and what each test case did.

## Changes

- `docs/epics/reliable-cross-platform-daemon-installation-lifecycle-E20261123c3d71313/S004/evidence/t3.md` — **insrc-build** (2026-12-01T10:17:28.497Z)
- `src/daemon/__tests__/boot-steering-refresh.test.ts` — **insrc-build** (2026-12-01T10:17:28.497Z)
- `src/daemon/__tests__/config-boot-reconcile.test.ts` — **insrc-build** (2026-12-01T10:17:28.497Z)
- `src/daemon/__tests__/fixtures/managed-boot-dependencies.mjs` — **insrc-build** (2026-12-01T10:17:28.497Z)
- `src/daemon/__tests__/managed-boot.test.ts` — **insrc-build** (2026-12-01T10:17:28.497Z)
- `src/daemon/__tests__/schema-migrations.test.ts` — **insrc-build** (2026-12-01T10:17:28.497Z)
- `src/daemon/__tests__/shutdown-store-failure.test.ts` — **insrc-build** (2026-12-01T10:17:28.497Z)
- `src/daemon/application.ts` — **insrc-build** (2026-12-01T10:17:28.497Z)
- `src/daemon/index.ts` — **insrc-build** (2026-12-01T10:17:28.497Z)
- `src/daemon/managed-boot.ts` — **insrc-build** (2026-12-01T10:17:28.497Z)
- `src/daemon/threads/__tests__/review-retirement-runtime.test.ts` — **insrc-build** (2026-12-01T10:17:28.497Z)
- `src/indexer/__tests__/subsystem-scheduling.test.ts` — **insrc-build** (2026-12-01T10:17:28.497Z)
- `src/workflow/config/__tests__/repo-config.test.ts` — **insrc-build** (2026-12-01T10:17:28.497Z)
- `src/workflow/team/__tests__/signoff-registration.test.ts` — **insrc-build** (2026-12-01T10:17:28.497Z)
