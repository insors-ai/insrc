<!-- insrc:artifact BUILD-c3d71313f34bce71-s6 -->

# Build (plan-driven) — Story s6

**Standalone:** no  ·  **Created:** 2026-12-02T06:13:30.886Z  ·  **Updated:** 2026-12-02T15:27:06.624Z

**Commit:** c272e257e

## Summary

Epic impact: S6 consumes S1’s private runtime and qualified script, S2’s selected bundle/dev receipts, S3’s terminal consent and install recovery, S4’s verified readiness and operation-bound lifecycle, and S5’s durable upgrade retry and hook diagnostics. T1 binds VS Code to read-only discovery and the verified installed manager. T4 registers Install and Upgrade commands with the VS Code window, verifies the target-qualified VSIX asset, opens a bound native terminal with the accepted offer ID, and reports launch failures visibly. Shared owner tests confirm that competing terminals yield only one admitted mutation and stale offers do not reach dependency handling or shutdown.

## Tasks validated

- ✓ `t3`
- ✓ `t1`
- ✓ `t4`

**Tests:** [TESTS.md](TESTS.md) — what the gate ran for each Task, and what each test case did.

## Changes

- `.insrc/artifacts/DEF-c3d71313f34bce71.json` — **insrc-build** (2026-12-02T15:27:06.624Z)
- `.insrc/artifacts/STORY-c3d71313f34bce71-s5.json` — **insrc-build** (2026-12-02T15:27:06.624Z)
- `docs/epics/reliable-cross-platform-daemon-installation-lifecycle-E20261123c3d71313/S005/LLD.md` — **insrc-build** (2026-12-02T15:27:06.624Z)
- `vscode-plugin/src/__tests__/_installer-assets-fixture.ts` — **insrc-build** (2026-12-02T15:27:06.624Z)
- `vscode-plugin/src/__tests__/installer-assets.test.ts` — **insrc-build** (2026-12-02T15:27:06.624Z)
- `vscode-plugin/src/__tests__/installer-control.test.ts` — **insrc-build** (2026-12-02T15:27:06.624Z)
- `vscode-plugin/src/installer-control.ts` — **insrc-build** (2026-12-02T15:27:06.624Z)
- `vscode-plugin/src/__tests__/installer-terminal.test.ts` — **insrc-build** (2026-12-02T15:27:06.624Z)
- `vscode-plugin/src/installer-assets.ts` — **insrc-build** (2026-12-02T15:27:06.624Z)
- `vscode-plugin/src/installer-terminal.ts` — **insrc-build** (2026-12-02T15:27:06.624Z)
- `src/installer/__tests__/expected-upgrade-offer.test.ts` — **insrc-build** (2026-12-02T15:27:06.624Z)
- `vscode-plugin/package.json` — **insrc-build** (2026-12-02T15:27:06.624Z)
- `vscode-plugin/src/__tests__/packaging.test.ts` — **insrc-build** (2026-12-02T15:27:06.624Z)
- `vscode-plugin/src/extension.ts` — **insrc-build** (2026-12-02T15:27:06.624Z)
- `vscode-plugin/src/surfaces/command-registry.ts` — **insrc-build** (2026-12-02T15:27:06.624Z)
- `vscode-plugin/src/vscode.d.ts` — **insrc-build** (2026-12-02T15:27:06.624Z)
