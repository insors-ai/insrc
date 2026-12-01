<!-- insrc:artifact BUILD-c3d71313f34bce71-s4 -->

# Build (plan-driven) — Story s4

**Standalone:** no  ·  **Created:** 2026-12-01T10:04:31.504Z  ·  **Updated:** 2026-12-01T10:45:35.530Z

**Commit:** 9eb03bc4a

## Summary

Epic impact: S1 owns selected release, external runtime, controller and operation authority. S2 yields app-only candidates using that runtime. S3 dependency consent remains outside daemon ownership. Host tests prove the real installed launcher creates the detached wrapper as its manager's own child, original parent exit leaves the wrapper and daemon alive, missing readiness is bounded uncertainty, and only actual exit completes shutdown. Armed shutdown can retain exact evidence; unarmed exit leaves none. Migration recovery rejects inode replacement, file fsync failure and actual wrapper loss before admitting a replacement. Production reconciliation is later S4 work. No VM ran. The host run also verifies an unwritable log sink during bounded wrapper supervision, and real manager recovery with interrupted, replacement, unprotected, foreign, file-sync and directory-sync receipt failures.

## Tasks validated

- ✓ `t3`
- ✓ `t4`
- ✓ `t5`

**Tests:** [TESTS.md](TESTS.md) — what the gate ran for each Task, and what each test case did.

## Changes

- `docs/epics/reliable-cross-platform-daemon-installation-lifecycle-E20261123c3d71313/S004/evidence/t3.md` — **insrc-build** (2026-12-01T10:45:35.530Z)
- `src/daemon/__tests__/boot-steering-refresh.test.ts` — **insrc-build** (2026-12-01T10:45:35.530Z)
- `src/daemon/__tests__/config-boot-reconcile.test.ts` — **insrc-build** (2026-12-01T10:45:35.530Z)
- `src/daemon/__tests__/fixtures/managed-boot-dependencies.mjs` — **insrc-build** (2026-12-01T10:45:35.530Z)
- `src/daemon/__tests__/managed-boot.test.ts` — **insrc-build** (2026-12-01T10:45:35.530Z)
- `src/daemon/__tests__/schema-migrations.test.ts` — **insrc-build** (2026-12-01T10:45:35.530Z)
- `src/daemon/__tests__/shutdown-store-failure.test.ts` — **insrc-build** (2026-12-01T10:45:35.530Z)
- `src/daemon/application.ts` — **insrc-build** (2026-12-01T10:45:35.530Z)
- `src/daemon/index.ts` — **insrc-build** (2026-12-01T10:45:35.530Z)
- `src/daemon/managed-boot.ts` — **insrc-build** (2026-12-01T10:45:35.530Z)
- `src/daemon/threads/__tests__/review-retirement-runtime.test.ts` — **insrc-build** (2026-12-01T10:45:35.530Z)
- `src/indexer/__tests__/subsystem-scheduling.test.ts` — **insrc-build** (2026-12-01T10:45:35.530Z)
- `src/workflow/config/__tests__/repo-config.test.ts` — **insrc-build** (2026-12-01T10:45:35.530Z)
- `src/workflow/team/__tests__/signoff-registration.test.ts` — **insrc-build** (2026-12-01T10:45:35.530Z)
- `docs/epics/reliable-cross-platform-daemon-installation-lifecycle-E20261123c3d71313/S004/evidence/t4.md` — **insrc-build** (2026-12-01T10:45:35.530Z)
- `src/installer/__tests__/lifetime-wrapper-fixture.mjs` — **insrc-build** (2026-12-01T10:45:35.530Z)
- `src/installer/__tests__/lifetime-wrapper.test.ts` — **insrc-build** (2026-12-01T10:45:35.530Z)
- `src/installer/installed-control.ts` — **insrc-build** (2026-12-01T10:45:35.530Z)
- `src/installer/lifetime-entry.ts` — **insrc-build** (2026-12-01T10:45:35.530Z)
- `src/installer/lifetime-launch.ts` — **insrc-build** (2026-12-01T10:45:35.530Z)
- `src/installer/lifetime-wrapper.ts` — **insrc-build** (2026-12-01T10:45:35.530Z)
- `src/installer/managed-launch.ts` — **insrc-build** (2026-12-01T10:45:35.530Z)
- `docs/epics/reliable-cross-platform-daemon-installation-lifecycle-E20261123c3d71313/S004/evidence/t5.md` — **insrc-build** (2026-12-01T10:45:35.530Z)
- `src/installer/__tests__/lifetime-receipts.test.ts` — **insrc-build** (2026-12-01T10:45:35.530Z)
- `src/installer/__tests__/live-admission-fixture.mjs` — **insrc-build** (2026-12-01T10:45:35.530Z)
- `src/installer/lifetime-receipts.ts` — **insrc-build** (2026-12-01T10:45:35.530Z)
