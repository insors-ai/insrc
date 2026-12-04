<!-- insrc:artifact BUILD-c3d71313f34bce71-s6 -->

# Build (plan-driven) — Story s6

**Standalone:** no  ·  **Created:** 2026-12-02T06:13:30.886Z  ·  **Updated:** 2026-12-02T19:07:59.865Z

**Commit:** 643184e98

## Summary

Epic impact: S6 uses S1’s verified installed runtime and bundle controls, S2’s exact dev delivery and receipts, S3’s terminal consent and first-install cleanup, S4’s selected-daemon readiness and lease-backed lifecycle, and S5’s retained migration proof and same-operation retry.

The VS Code adapter checks startup offers, launches the verified terminal, reconciles owner outcomes, and gates immediate shutdown on the exact live drain. The composed host and surrounding regression run passed 93 cases across 16 files on macOS ARM64 with confirmed cleanup. Published release, VM and Windows qualification remain outside this host evidence.

## Tasks validated

- ✓ `t3`
- ✓ `t1`
- ✓ `t4`
- ✓ `t2`
- ✓ `t5`
- ✓ `t6`

**Tests:** [TESTS.md](TESTS.md) — what the gate ran for each Task, and what each test case did.

## Changes

- `.insrc/artifacts/DEF-c3d71313f34bce71.json` — **insrc-build** (2026-12-02T19:07:59.865Z)
- `.insrc/artifacts/STORY-c3d71313f34bce71-s5.json` — **insrc-build** (2026-12-02T19:07:59.865Z)
- `docs/epics/reliable-cross-platform-daemon-installation-lifecycle-E20261123c3d71313/S005/LLD.md` — **insrc-build** (2026-12-02T19:07:59.865Z)
- `vscode-plugin/src/__tests__/_installer-assets-fixture.ts` — **insrc-build** (2026-12-02T19:07:59.865Z)
- `vscode-plugin/src/__tests__/installer-assets.test.ts` — **insrc-build** (2026-12-02T19:07:59.865Z)
- `vscode-plugin/src/__tests__/installer-control.test.ts` — **insrc-build** (2026-12-02T19:07:59.865Z)
- `vscode-plugin/src/installer-control.ts` — **insrc-build** (2026-12-02T19:07:59.865Z)
- `vscode-plugin/src/__tests__/installer-terminal.test.ts` — **insrc-build** (2026-12-02T19:07:59.865Z)
- `vscode-plugin/src/installer-assets.ts` — **insrc-build** (2026-12-02T19:07:59.865Z)
- `vscode-plugin/src/installer-terminal.ts` — **insrc-build** (2026-12-02T19:07:59.865Z)
- `src/installer/__tests__/expected-upgrade-offer.test.ts` — **insrc-build** (2026-12-02T19:07:59.865Z)
- `vscode-plugin/package.json` — **insrc-build** (2026-12-02T19:07:59.865Z)
- `vscode-plugin/src/__tests__/packaging.test.ts` — **insrc-build** (2026-12-02T19:07:59.865Z)
- `vscode-plugin/src/extension.ts` — **insrc-build** (2026-12-02T19:07:59.865Z)
- `vscode-plugin/src/surfaces/command-registry.ts` — **insrc-build** (2026-12-02T19:07:59.865Z)
- `vscode-plugin/src/vscode.d.ts` — **insrc-build** (2026-12-02T19:07:59.865Z)
- `src/shared/ipc-client.ts` — **insrc-build** (2026-12-02T19:07:59.865Z)
- `vscode-plugin/src/__tests__/activation.test.ts` — **insrc-build** (2026-12-02T19:07:59.865Z)
- `vscode-plugin/src/activation.ts` — **insrc-build** (2026-12-02T19:07:59.865Z)
- `vscode-plugin/src/chat/__tests__/approval-subscribe.test.ts` — **insrc-build** (2026-12-02T19:07:59.865Z)
- `vscode-plugin/src/config/sync-engine.ts` — **insrc-build** (2026-12-02T19:07:59.865Z)
- `vscode-plugin/src/config/types.ts` — **insrc-build** (2026-12-02T19:07:59.865Z)
- `vscode-plugin/src/hosts/__tests__/adapter.test.ts` — **insrc-build** (2026-12-02T19:07:59.865Z)
- `vscode-plugin/src/hosts/adapter.ts` — **insrc-build** (2026-12-02T19:07:59.865Z)
- `vscode-plugin/src/hosts/commands.ts` — **insrc-build** (2026-12-02T19:07:59.865Z)
- `vscode-plugin/src/hosts/mcp-writer.ts` — **insrc-build** (2026-12-02T19:07:59.865Z)
- `vscode-plugin/src/hosts/toml-mcp-writer.ts` — **insrc-build** (2026-12-02T19:07:59.865Z)
- `vscode-plugin/src/hosts/types.ts` — **insrc-build** (2026-12-02T19:07:59.865Z)
- `vscode-plugin/src/onboarding/onboarding.ts` — **insrc-build** (2026-12-02T19:07:59.865Z)
- `vscode-plugin/src/workspace/commands.ts` — **insrc-build** (2026-12-02T19:07:59.865Z)
- `vscode-plugin/src/hosts/__tests__/activation.test.ts` — **insrc-build** (2026-12-02T19:07:59.865Z)
- `vscode-plugin/src/onboarding/__tests__/activation.test.ts` — **insrc-build** (2026-12-02T19:07:59.865Z)
- `vscode-plugin/src/workspace/__tests__/activation.test.ts` — **insrc-build** (2026-12-02T19:07:59.865Z)
- `docs/epics/reliable-cross-platform-daemon-installation-lifecycle-E20261123c3d71313/S006/evidence/t6-vscode-host.md` — **insrc-build** (2026-12-02T19:07:59.865Z)
- `src/installer/__tests__/_installed-migration-fixture.ts` — **insrc-build** (2026-12-02T19:07:59.865Z)
- `src/installer/__tests__/_vscode-host-peers.ts` — **insrc-build** (2026-12-02T19:07:59.865Z)
- `src/installer/__tests__/installed-migration.test.ts` — **insrc-build** (2026-12-02T19:07:59.865Z)
- `src/installer/__tests__/vscode-host-installer.test.ts` — **insrc-build** (2026-12-02T19:07:59.865Z)
- `vscode-plugin/src/__tests__/fixtures/installer-host-test.ts` — **insrc-build** (2026-12-02T19:07:59.865Z)
