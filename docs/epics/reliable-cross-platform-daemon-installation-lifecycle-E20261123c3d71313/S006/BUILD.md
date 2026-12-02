<!-- insrc:artifact BUILD-c3d71313f34bce71-s6 -->

# Build (plan-driven) — Story s6

**Standalone:** no  ·  **Created:** 2026-12-02T06:13:30.886Z  ·  **Updated:** 2026-12-02T15:55:25.683Z

**Commit:** 1010db989

## Summary

Epic impact: S6 uses S1’s qualified installer and private runtime, S2’s selected bundle and dev delivery, S3’s terminal consent and recovery, S4’s verified selected-daemon readiness and operation-bound lifecycle, and S5’s durable migration recovery. T2 routes ordinary, timed and streaming IPC to the selected endpoint, starts only a verified stopped managed daemon once at initial activation, and rebinds settings, workflow approvals, onboarding and MCP when an exact ready instance is observed. The production activation controller keeps a bounded, nonoverlapping readiness observer so initially busy installations and later daemon instance changes get the same reconciliation.

## Tasks validated

- ✓ `t3`
- ✓ `t1`
- ✓ `t4`
- ✓ `t2`

**Tests:** [TESTS.md](TESTS.md) — what the gate ran for each Task, and what each test case did.

## Changes

- `.insrc/artifacts/DEF-c3d71313f34bce71.json` — **insrc-build** (2026-12-02T15:55:25.683Z)
- `.insrc/artifacts/STORY-c3d71313f34bce71-s5.json` — **insrc-build** (2026-12-02T15:55:25.683Z)
- `docs/epics/reliable-cross-platform-daemon-installation-lifecycle-E20261123c3d71313/S005/LLD.md` — **insrc-build** (2026-12-02T15:55:25.683Z)
- `vscode-plugin/src/__tests__/_installer-assets-fixture.ts` — **insrc-build** (2026-12-02T15:55:25.683Z)
- `vscode-plugin/src/__tests__/installer-assets.test.ts` — **insrc-build** (2026-12-02T15:55:25.683Z)
- `vscode-plugin/src/__tests__/installer-control.test.ts` — **insrc-build** (2026-12-02T15:55:25.683Z)
- `vscode-plugin/src/installer-control.ts` — **insrc-build** (2026-12-02T15:55:25.683Z)
- `vscode-plugin/src/__tests__/installer-terminal.test.ts` — **insrc-build** (2026-12-02T15:55:25.683Z)
- `vscode-plugin/src/installer-assets.ts` — **insrc-build** (2026-12-02T15:55:25.683Z)
- `vscode-plugin/src/installer-terminal.ts` — **insrc-build** (2026-12-02T15:55:25.683Z)
- `src/installer/__tests__/expected-upgrade-offer.test.ts` — **insrc-build** (2026-12-02T15:55:25.683Z)
- `vscode-plugin/package.json` — **insrc-build** (2026-12-02T15:55:25.683Z)
- `vscode-plugin/src/__tests__/packaging.test.ts` — **insrc-build** (2026-12-02T15:55:25.683Z)
- `vscode-plugin/src/extension.ts` — **insrc-build** (2026-12-02T15:55:25.683Z)
- `vscode-plugin/src/surfaces/command-registry.ts` — **insrc-build** (2026-12-02T15:55:25.683Z)
- `vscode-plugin/src/vscode.d.ts` — **insrc-build** (2026-12-02T15:55:25.683Z)
- `src/shared/ipc-client.ts` — **insrc-build** (2026-12-02T15:55:25.683Z)
- `vscode-plugin/src/__tests__/activation.test.ts` — **insrc-build** (2026-12-02T15:55:25.683Z)
- `vscode-plugin/src/activation.ts` — **insrc-build** (2026-12-02T15:55:25.683Z)
- `vscode-plugin/src/chat/__tests__/approval-subscribe.test.ts` — **insrc-build** (2026-12-02T15:55:25.683Z)
- `vscode-plugin/src/config/sync-engine.ts` — **insrc-build** (2026-12-02T15:55:25.683Z)
- `vscode-plugin/src/config/types.ts` — **insrc-build** (2026-12-02T15:55:25.683Z)
- `vscode-plugin/src/hosts/__tests__/adapter.test.ts` — **insrc-build** (2026-12-02T15:55:25.683Z)
- `vscode-plugin/src/hosts/adapter.ts` — **insrc-build** (2026-12-02T15:55:25.683Z)
- `vscode-plugin/src/hosts/commands.ts` — **insrc-build** (2026-12-02T15:55:25.683Z)
- `vscode-plugin/src/hosts/mcp-writer.ts` — **insrc-build** (2026-12-02T15:55:25.683Z)
- `vscode-plugin/src/hosts/toml-mcp-writer.ts` — **insrc-build** (2026-12-02T15:55:25.683Z)
- `vscode-plugin/src/hosts/types.ts` — **insrc-build** (2026-12-02T15:55:25.683Z)
- `vscode-plugin/src/onboarding/onboarding.ts` — **insrc-build** (2026-12-02T15:55:25.683Z)
- `vscode-plugin/src/workspace/commands.ts` — **insrc-build** (2026-12-02T15:55:25.683Z)
