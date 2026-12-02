<!-- insrc:artifact BUILD-c3d71313f34bce71-s5 -->

# Build (plan-driven) — Story s5

**Standalone:** no  ·  **Created:** 2026-12-01T17:54:46.827Z  ·  **Updated:** 2026-12-02T05:08:18.449Z

**Commit:** 31309c007

## Summary

Epic impact: S5 retains S1's immutable release and private Node runtime, S2's dev source receipt, S3's first-install cleanup, and S4's IPC shutdown, exclusive data lease, exit receipt and readiness checks. The review fixes use the committed hook list in both delivery modes, recover from interrupted launch admission without repeating completed migrations, check retained proof before restart shutdown, and print the same-operation installed-manager retry with hook, version and stage diagnostics. All 49 focused macOS host tests passed with confirmed cleanup in run 95f3f85f-fb38-4e7a-8692-20eb25a7ee86, including running the printed retry command in both installed fixtures. The prior S4 macOS VM failure remains open for combined epic validation.

## Tasks validated

- ✓ `t1`
- ✓ `t2`
- ✓ `t3`
- ✓ `t4`
- ✓ `t5`
- ✓ `t6`
- ✓ `t7`

**Tests:** [TESTS.md](TESTS.md) — what the gate ran for each Task, and what each test case did.

## Changes

- `src/installer/__tests__/migration-journal-fixture.mjs` — **insrc-build** (2026-12-02T05:08:18.449Z)
- `src/installer/__tests__/migration-journal.test.ts` — **insrc-build** (2026-12-02T05:08:18.449Z)
- `src/installer/controller-store.ts` — **insrc-build** (2026-12-02T05:08:18.449Z)
- `src/installer/daemon-data-lease.ts` — **insrc-build** (2026-12-02T05:08:18.449Z)
- `src/installer/migration-completion.ts` — **insrc-build** (2026-12-02T05:08:18.449Z)
- `src/installer/migration-journal.ts` — **insrc-build** (2026-12-02T05:08:18.449Z)
- `src/daemon/managed-boot.ts` — **insrc-build** (2026-12-02T05:08:18.449Z)
- `src/daemon/upgrade-hooks.ts` — **insrc-build** (2026-12-02T05:08:18.449Z)
- `src/installer/__tests__/upgrade-hooks.test.ts` — **insrc-build** (2026-12-02T05:08:18.449Z)
- `src/installer/managed-launch.ts` — **insrc-build** (2026-12-02T05:08:18.449Z)
- `scripts/package-installer.mjs` — **insrc-build** (2026-12-02T05:08:18.449Z)
- `src/installer/__tests__/migration-preflight.test.ts` — **insrc-build** (2026-12-02T05:08:18.449Z)
- `src/installer/dev-payload.ts` — **insrc-build** (2026-12-02T05:08:18.449Z)
- `src/installer/installed-control.ts` — **insrc-build** (2026-12-02T05:08:18.449Z)
- `src/installer/manager.ts` — **insrc-build** (2026-12-02T05:08:18.449Z)
- `src/installer/migration-control.json` — **insrc-build** (2026-12-02T05:08:18.449Z)
- `src/installer/migration-control.ts` — **insrc-build** (2026-12-02T05:08:18.449Z)
- `src/installer/migration-preflight.ts` — **insrc-build** (2026-12-02T05:08:18.449Z)
- `src/installer/peer-contracts.ts` — **insrc-build** (2026-12-02T05:08:18.449Z)
- `src/installer/production-peers.ts` — **insrc-build** (2026-12-02T05:08:18.449Z)
- `src/installer/__tests__/_manager-fixture.ts` — **insrc-build** (2026-12-02T05:08:18.449Z)
- `src/installer/__tests__/dev-source-fixture.mjs` — **insrc-build** (2026-12-02T05:08:18.449Z)
- `src/installer/__tests__/migration-port.test.ts` — **insrc-build** (2026-12-02T05:08:18.449Z)
- `src/installer/migration-port.ts` — **insrc-build** (2026-12-02T05:08:18.449Z)
- `src/installer/__tests__/manager-death-fixture.mjs` — **insrc-build** (2026-12-02T05:08:18.449Z)
- `src/installer/__tests__/manager.test.ts` — **insrc-build** (2026-12-02T05:08:18.449Z)
- `src/installer/__tests__/migration-cutover.test.ts` — **insrc-build** (2026-12-02T05:08:18.449Z)
- `src/installer/__tests__/terminal-install.test.ts` — **insrc-build** (2026-12-02T05:08:18.449Z)
- `src/installer/lifecycle-peer.ts` — **insrc-build** (2026-12-02T05:08:18.449Z)
- `src/installer/__tests__/migration-recovery.test.ts` — **insrc-build** (2026-12-02T05:08:18.449Z)
- `src/installer/__tests__/installed-dev-fixture.mjs` — **insrc-build** (2026-12-02T05:08:18.449Z)
- `src/installer/__tests__/installed-migration.test.ts` — **insrc-build** (2026-12-02T05:08:18.449Z)
- `src/installer/__tests__/migration-application-fixture.mjs` — **insrc-build** (2026-12-02T05:08:18.449Z)
- `src/installer/__tests__/migration-hook-fixture.mjs` — **insrc-build** (2026-12-02T05:08:18.449Z)
- `src/installer/__tests__/migration-tui-fixture.mjs` — **insrc-build** (2026-12-02T05:08:18.449Z)
- `src/installer/__tests__/production-peers.test.ts` — **insrc-build** (2026-12-02T05:08:18.449Z)
- `docs/epics/reliable-cross-platform-daemon-installation-lifecycle-E20261123c3d71313/S005/evidence/t7-host-validation.md` — **insrc-build** (2026-12-02T05:08:18.449Z)
- `src/installer/__tests__/dev-manager-fixture.mjs` — **insrc-build** (2026-12-02T05:08:18.449Z)
- `src/installer/__tests__/lifecycle-activation.test.ts` — **insrc-build** (2026-12-02T05:08:18.449Z)
- `src/installer/__tests__/dev-metadata.test.ts` — **insrc-build** (2026-12-02T05:08:18.449Z)
- `src/installer/__tests__/publisher-bundle-fixture.mjs` — **insrc-build** (2026-12-02T05:08:18.449Z)
- `src/installer/dev-delivery.ts` — **insrc-build** (2026-12-02T05:08:18.449Z)
- `src/installer/dev-git.ts` — **insrc-build** (2026-12-02T05:08:18.449Z)
- `src/installer/dev.ts` — **insrc-build** (2026-12-02T05:08:18.449Z)
- `src/installer/installed-launcher.ts` — **insrc-build** (2026-12-02T05:08:18.449Z)
- `src/installer/terminal-install.ts` — **insrc-build** (2026-12-02T05:08:18.449Z)
