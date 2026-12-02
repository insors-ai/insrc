<!-- insrc:artifact BUILD-2829554c5b2cfbc5-s1 -->

# Build (standalone) — Story s1

**Standalone:** yes  ·  **Created:** 2026-12-02T08:22:48.954Z  ·  **Updated:** 2026-12-02T12:42:28.543Z

**Commit:** ec0b24b57

## Summary

Interrupted bundle upgrades recover the exact saved offer under the original operation ID, including after candidate publication. The uncached launcher forwards cancellation and drains its owned terminal child before staging cleanup. Discovery suppresses recovery when daemon identity conflicts with the selected installation, while retaining recovery for an exactly admitted successor. The macOS host runs passed 47 scoped cases and 13 follow-up cases, with cleanup confirmed.

## Tasks validated

- ✓ `t1`
- ✓ `t2`
- ✓ `t3`
- ✓ `t4`
- ✓ `t5`

**Tests:** [TESTS.md](TESTS.md) — what the gate ran for each Task, and what each test case did.

## Changes

- `src/installer/__tests__/lifecycle-peer.test.ts` — **insrc-build** (2026-12-02T12:42:28.543Z)
- `src/installer/__tests__/manager-observation.test.ts` — **insrc-build** (2026-12-02T12:42:28.543Z)
- `src/installer/daemon-data-lease.ts` — **insrc-build** (2026-12-02T12:42:28.543Z)
- `src/installer/daemon-identity-record.ts` — **insrc-build** (2026-12-02T12:42:28.543Z)
- `src/installer/lifecycle-peer.ts` — **insrc-build** (2026-12-02T12:42:28.543Z)
- `src/installer/manager-entry.ts` — **insrc-build** (2026-12-02T12:42:28.543Z)
- `src/installer/manager-observation.ts` — **insrc-build** (2026-12-02T12:42:28.543Z)
- `src/installer/migration-journal.ts` — **insrc-build** (2026-12-02T12:42:28.543Z)
- `src/installer/native.ts` — **insrc-build** (2026-12-02T12:42:28.543Z)
- `src/installer/native/control.c` — **insrc-build** (2026-12-02T12:42:28.543Z)
- `scripts/install.sh` — **insrc-build** (2026-12-02T12:42:28.543Z)
- `scripts/package-installer.mjs` — **insrc-build** (2026-12-02T12:42:28.543Z)
- `scripts/render-installer-bootstrap.mjs` — **insrc-build** (2026-12-02T12:42:28.543Z)
- `src/installer/__tests__/canonical-installer-discovery.test.ts` — **insrc-build** (2026-12-02T12:42:28.543Z)
- `src/installer/discovery-entry.ts` — **insrc-build** (2026-12-02T12:42:28.543Z)
- `src/installer/lifetime-receipts.ts` — **insrc-build** (2026-12-02T12:42:28.543Z)
- `src/installer/schemas.ts` — **insrc-build** (2026-12-02T12:42:28.543Z)
- `src/installer/__tests__/install-retry.test.ts` — **insrc-build** (2026-12-02T12:42:28.543Z)
- `src/installer/controller-store.ts` — **insrc-build** (2026-12-02T12:42:28.543Z)
- `src/installer/manager.ts` — **insrc-build** (2026-12-02T12:42:28.543Z)
- `src/installer/terminal-install.ts` — **insrc-build** (2026-12-02T12:42:28.543Z)
- `src/installer/__tests__/expected-upgrade-offer.test.ts` — **insrc-build** (2026-12-02T12:42:28.543Z)
- `src/installer/terminal-main.ts` — **insrc-build** (2026-12-02T12:42:28.543Z)
- `docs/standalone/expose-shared-installer-discovery-exact-upgrade-E202612022829554c/S001/evidence/t5-host-validation.md` — **insrc-build** (2026-12-02T12:42:28.543Z)
- `src/installer/__tests__/manager-death-fixture.mjs` — **insrc-build** (2026-12-02T12:42:28.543Z)
- `src/installer/__tests__/manager.test.ts` — **insrc-build** (2026-12-02T12:42:28.543Z)
- `src/installer/__tests__/migration-recovery.test.ts` — **insrc-build** (2026-12-02T12:42:28.543Z)
- `src/installer/__tests__/terminal-install.test.ts` — **insrc-build** (2026-12-02T12:42:28.543Z)
- `src/installer/bundle-delivery.ts` — **insrc-build** (2026-12-02T12:42:28.543Z)
- `src/installer/dev-delivery.ts` — **insrc-build** (2026-12-02T12:42:28.543Z)
- `src/installer/operation-control.ts` — **insrc-build** (2026-12-02T12:42:28.543Z)
- `src/installer/peer-contracts.ts` — **insrc-build** (2026-12-02T12:42:28.543Z)
- `src/installer/__tests__/bundle-recovery.test.ts` — **insrc-build** (2026-12-02T12:42:28.543Z)
