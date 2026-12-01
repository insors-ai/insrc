<!-- insrc:artifact BUILD-c3d71313f34bce71-s4 -->

# Build (plan-driven) — Story s4

**Standalone:** no  ·  **Created:** 2026-12-01T10:04:31.504Z  ·  **Updated:** 2026-12-01T15:17:44.637Z

**Commit:** 4084fdb1d

## Summary

S4 review corrections at 6a16d8010 and fixture qualification at 4084fdb1d. Exact no-spawn evidence permits an explicit retry with a fresh activation grant after migration revalidation. Runtime verification is reused within a single manager operation and both detached children retain the admitted slow profile. The existing cross-platform T12 subjects remain open.

## Tasks validated

- ✓ `t3`
- ✓ `t4`
- ✓ `t5`
- ✓ `t6`
- ✓ `t7`
- ✓ `t8`
- ✓ `t1`
- ✓ `t9`
- ✓ `t2`
- ✓ `t10`
- ✓ `t11`
- ✗ `t12`

**Tests:** [TESTS.md](TESTS.md) — what the gate ran for each Task, and what each test case did.

## Changes

- `docs/epics/reliable-cross-platform-daemon-installation-lifecycle-E20261123c3d71313/S004/evidence/t3.md` — **insrc-build** (2026-12-01T15:17:44.637Z)
- `src/daemon/__tests__/boot-steering-refresh.test.ts` — **insrc-build** (2026-12-01T15:17:44.637Z)
- `src/daemon/__tests__/config-boot-reconcile.test.ts` — **insrc-build** (2026-12-01T15:17:44.637Z)
- `src/daemon/__tests__/fixtures/managed-boot-dependencies.mjs` — **insrc-build** (2026-12-01T15:17:44.637Z)
- `src/daemon/__tests__/managed-boot.test.ts` — **insrc-build** (2026-12-01T15:17:44.637Z)
- `src/daemon/__tests__/schema-migrations.test.ts` — **insrc-build** (2026-12-01T15:17:44.637Z)
- `src/daemon/__tests__/shutdown-store-failure.test.ts` — **insrc-build** (2026-12-01T15:17:44.637Z)
- `src/daemon/application.ts` — **insrc-build** (2026-12-01T15:17:44.637Z)
- `src/daemon/index.ts` — **insrc-build** (2026-12-01T15:17:44.637Z)
- `src/daemon/managed-boot.ts` — **insrc-build** (2026-12-01T15:17:44.637Z)
- `src/daemon/threads/__tests__/review-retirement-runtime.test.ts` — **insrc-build** (2026-12-01T15:17:44.637Z)
- `src/indexer/__tests__/subsystem-scheduling.test.ts` — **insrc-build** (2026-12-01T15:17:44.637Z)
- `src/workflow/config/__tests__/repo-config.test.ts` — **insrc-build** (2026-12-01T15:17:44.637Z)
- `src/workflow/team/__tests__/signoff-registration.test.ts` — **insrc-build** (2026-12-01T15:17:44.637Z)
- `docs/epics/reliable-cross-platform-daemon-installation-lifecycle-E20261123c3d71313/S004/evidence/t4.md` — **insrc-build** (2026-12-01T15:17:44.637Z)
- `src/installer/__tests__/lifetime-wrapper-fixture.mjs` — **insrc-build** (2026-12-01T15:17:44.637Z)
- `src/installer/__tests__/lifetime-wrapper.test.ts` — **insrc-build** (2026-12-01T15:17:44.637Z)
- `src/installer/installed-control.ts` — **insrc-build** (2026-12-01T15:17:44.637Z)
- `src/installer/lifetime-entry.ts` — **insrc-build** (2026-12-01T15:17:44.637Z)
- `src/installer/lifetime-launch.ts` — **insrc-build** (2026-12-01T15:17:44.637Z)
- `src/installer/lifetime-wrapper.ts` — **insrc-build** (2026-12-01T15:17:44.637Z)
- `src/installer/managed-launch.ts` — **insrc-build** (2026-12-01T15:17:44.637Z)
- `docs/epics/reliable-cross-platform-daemon-installation-lifecycle-E20261123c3d71313/S004/evidence/t5.md` — **insrc-build** (2026-12-01T15:17:44.637Z)
- `src/installer/__tests__/lifetime-receipts.test.ts` — **insrc-build** (2026-12-01T15:17:44.637Z)
- `src/installer/__tests__/live-admission-fixture.mjs` — **insrc-build** (2026-12-01T15:17:44.637Z)
- `src/installer/lifetime-receipts.ts` — **insrc-build** (2026-12-01T15:17:44.637Z)
- `docs/epics/reliable-cross-platform-daemon-installation-lifecycle-E20261123c3d71313/S004/evidence/t6.md` — **insrc-build** (2026-12-01T15:17:44.637Z)
- `src/daemon/__tests__/installation-lifecycle.test.ts` — **insrc-build** (2026-12-01T15:17:44.637Z)
- `src/daemon/installation-lifecycle.ts` — **insrc-build** (2026-12-01T15:17:44.637Z)
- `src/daemon/server.ts` — **insrc-build** (2026-12-01T15:17:44.637Z)
- `src/daemon/threads/__tests__/method-class.test.ts` — **insrc-build** (2026-12-01T15:17:44.637Z)
- `src/daemon/threads/method-class.ts` — **insrc-build** (2026-12-01T15:17:44.637Z)
- `docs/epics/reliable-cross-platform-daemon-installation-lifecycle-E20261123c3d71313/S004/evidence/t7.md` — **insrc-build** (2026-12-01T15:17:44.637Z)
- `src/daemon/application-shutdown.ts` — **insrc-build** (2026-12-01T15:17:44.637Z)
- `docs/epics/reliable-cross-platform-daemon-installation-lifecycle-E20261123c3d71313/S004/evidence/t8.md` — **insrc-build** (2026-12-01T15:17:44.637Z)
- `src/installer/__tests__/native-atexit-fixture.c` — **insrc-build** (2026-12-01T15:17:44.637Z)
- `src/installer/__tests__/native-immediate-fixture.mjs` — **insrc-build** (2026-12-01T15:17:44.637Z)
- `src/installer/__tests__/native-immediate.test.ts` — **insrc-build** (2026-12-01T15:17:44.637Z)
- `src/installer/native.ts` — **insrc-build** (2026-12-01T15:17:44.637Z)
- `src/installer/native/control.c` — **insrc-build** (2026-12-01T15:17:44.637Z)
- `src/daemon/__tests__/installation-lifecycle-maintenance.test.ts` — **insrc-build** (2026-12-01T15:17:44.637Z)
- `src/daemon/queue.ts` — **insrc-build** (2026-12-01T15:17:44.637Z)
- `src/daemon/threads/indexing-port.ts` — **insrc-build** (2026-12-01T15:17:44.637Z)
- `src/daemon/threads/indexing-worker.ts` — **insrc-build** (2026-12-01T15:17:44.637Z)
- `src/daemon/threads/indexing-workers.ts` — **insrc-build** (2026-12-01T15:17:44.637Z)
- `docs/epics/reliable-cross-platform-daemon-installation-lifecycle-E20261123c3d71313/S004/evidence/t9.md` — **insrc-build** (2026-12-01T15:17:44.637Z)
- `src/installer/__tests__/lifecycle-peer-fixture.mjs` — **insrc-build** (2026-12-01T15:17:44.637Z)
- `src/installer/__tests__/lifecycle-peer.test.ts` — **insrc-build** (2026-12-01T15:17:44.637Z)
- `src/installer/daemon-data-lease.ts` — **insrc-build** (2026-12-01T15:17:44.637Z)
- `src/installer/daemon-identity-record.ts` — **insrc-build** (2026-12-01T15:17:44.637Z)
- `src/installer/lifecycle-peer.ts` — **insrc-build** (2026-12-01T15:17:44.637Z)
- `docs/epics/reliable-cross-platform-daemon-installation-lifecycle-E20261123c3d71313/S004/evidence/t11.md` — **insrc-build** (2026-12-01T15:17:44.637Z)
- `src/installer/__tests__/production-peers.test.ts` — **insrc-build** (2026-12-01T15:17:44.637Z)
- `src/installer/production-peers.ts` — **insrc-build** (2026-12-01T15:17:44.637Z)
- `docs/epics/reliable-cross-platform-daemon-installation-lifecycle-E20261123c3d71313/S004/evidence/t10.md` — **insrc-build** (2026-12-01T15:17:44.637Z)
- `src/installer/__tests__/lifecycle-activation.test.ts` — **insrc-build** (2026-12-01T15:17:44.637Z)
- `src/daemon/threads/__tests__/helpers/store-worker-bootstrap.mjs` — **insrc-build** (2026-12-01T15:17:44.637Z)
- `src/daemon/threads/__tests__/maintenance-lock.test.ts` — **insrc-build** (2026-12-01T15:17:44.637Z)
- `src/installer/__tests__/installed-dev-fixture.mjs` — **insrc-build** (2026-12-01T15:17:44.637Z)
- `src/installer/__tests__/lifecycle-ollama-fixture.mjs` — **insrc-build** (2026-12-01T15:17:44.637Z)
- `src/installer/__tests__/lifecycle-command-guard-fixture.mjs` — **insrc-build** (2026-12-01T15:17:44.637Z)
- `docs/epics/reliable-cross-platform-daemon-installation-lifecycle-E20261123c3d71313/S004/evidence/t12.md` — **insrc-build** (2026-12-01T15:17:44.637Z)
- `docs/epics/reliable-cross-platform-daemon-installation-lifecycle-E20261123c3d71313/S004/evidence/t12-fingerprint-verification.json` — **insrc-build** (2026-12-01T15:17:44.637Z)
- `scripts/test-harness/context.mjs` — **insrc-build** (2026-12-01T15:17:44.637Z)
- `src/installer/__tests__/manager.test.ts` — **insrc-build** (2026-12-01T15:17:44.637Z)
- `src/installer/__tests__/production-deadlines.test.ts` — **insrc-build** (2026-12-01T15:17:44.637Z)
- `src/installer/contracts.ts` — **insrc-build** (2026-12-01T15:17:44.637Z)
- `src/installer/manager.ts` — **insrc-build** (2026-12-01T15:17:44.637Z)
- `src/installer/operation-control.ts` — **insrc-build** (2026-12-01T15:17:44.637Z)
- `src/installer/operation-time-budgets.d.mts` — **insrc-build** (2026-12-01T15:17:44.637Z)
- `src/installer/operation-time-budgets.mjs` — **insrc-build** (2026-12-01T15:17:44.637Z)
- `src/installer/peer-contracts.ts` — **insrc-build** (2026-12-01T15:17:44.637Z)
- `src/installer/qualification-time-budgets.d.mts` — **insrc-build** (2026-12-01T15:17:44.637Z)
