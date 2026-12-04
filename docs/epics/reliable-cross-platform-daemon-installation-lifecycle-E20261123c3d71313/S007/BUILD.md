<!-- insrc:artifact BUILD-c3d71313f34bce71-s7 -->

# Build (plan-driven) — Story s7

**Standalone:** no  ·  **Created:** 2026-12-04T07:48:41.607Z  ·  **Updated:** 2026-12-04T13:05:49.176Z

**Commit:** 75230aa68

## Summary

Epic impact: S1 supplies verified runtime and release assets, S2 exact dev offers, S3 terminal dependency consent and first-install cleanup, S4 owner-driven lifecycle and readiness, S5 same-operation migration recovery, and S6 the selected-endpoint and terminal handoff contracts. S7's patched JetBrains bundle and dev scenarios passed on macOS and Linux ARM64 with disposal confirmed. The full validation remains failing because the JetBrains suite repeated three known failures and the backend coordinator recorded failures and file timeouts.

## Tasks validated

- ✓ `t1`
- ✓ `t2`
- ✓ `t3`
- ✓ `t4`
- ✓ `t5`
- ✓ `t6`
- ✓ `t7`
- ✗ `t8`

**Tests:** [TESTS.md](TESTS.md) — what the gate ran for each Task, and what each test case did.

## Changes

- `jetbrains-plugin/__tests__/installer-package.test.ts` — **insrc-build** (2026-12-04T13:05:49.176Z)
- `jetbrains-plugin/build.gradle.kts` — **insrc-build** (2026-12-04T13:05:49.176Z)
- `jetbrains-plugin/scripts/installer-package.ts` — **insrc-build** (2026-12-04T13:05:49.176Z)
- `scripts/sync-client-runtime-assets.mjs` — **insrc-build** (2026-12-04T13:05:49.176Z)
- `vscode-plugin/scripts/installer-package.ts` — **insrc-build** (2026-12-04T13:05:49.176Z)
- `jetbrains-plugin/src/test/kotlin/ai/insors/insrc/jetbrains/daemon/TerminalDisabledGatewayTest.kt` — **insrc-build** (2026-12-04T13:05:49.176Z)
- `jetbrains-plugin/__tests__/installer-control.test.ts` — **insrc-build** (2026-12-04T13:05:49.176Z)
- `jetbrains-plugin/src/main/kotlin/ai/insors/insrc/jetbrains/installer/InstallerControl.kt` — **insrc-build** (2026-12-04T13:05:49.176Z)
- `jetbrains-plugin/src/main/kotlin/ai/insors/insrc/jetbrains/installer/InstallerProtocol.kt` — **insrc-build** (2026-12-04T13:05:49.176Z)
- `jetbrains-plugin/src/main/kotlin/ai/insors/insrc/jetbrains/installer/PackagedInstaller.kt` — **insrc-build** (2026-12-04T13:05:49.176Z)
- `jetbrains-plugin/src/test/kotlin/ai/insors/insrc/jetbrains/installer/InstallerControlTest.kt` — **insrc-build** (2026-12-04T13:05:49.176Z)
- `jetbrains-plugin/__tests__/installer-startup.test.ts` — **insrc-build** (2026-12-04T13:05:49.176Z)
- `jetbrains-plugin/src/main/kotlin/ai/insors/insrc/jetbrains/daemon/DaemonGatewayService.kt` — **insrc-build** (2026-12-04T13:05:49.176Z)
- `jetbrains-plugin/src/main/kotlin/ai/insors/insrc/jetbrains/installer/ManagedDaemonService.kt` — **insrc-build** (2026-12-04T13:05:49.176Z)
- `jetbrains-plugin/src/main/kotlin/ai/insors/insrc/jetbrains/platform/InsrcPluginStateListener.kt` — **insrc-build** (2026-12-04T13:05:49.176Z)
- `jetbrains-plugin/src/test/kotlin/ai/insors/insrc/jetbrains/installer/InstallerStartupTest.kt` — **insrc-build** (2026-12-04T13:05:49.176Z)
- `jetbrains-plugin/__tests__/installer-client-rebinding.test.ts` — **insrc-build** (2026-12-04T13:05:49.176Z)
- `jetbrains-plugin/src/main/kotlin/ai/insors/insrc/jetbrains/connections/ConnectionsSessionService.kt` — **insrc-build** (2026-12-04T13:05:49.176Z)
- `jetbrains-plugin/src/main/kotlin/ai/insors/insrc/jetbrains/debug/DebugStatusCardReader.kt` — **insrc-build** (2026-12-04T13:05:49.176Z)
- `jetbrains-plugin/src/main/kotlin/ai/insors/insrc/jetbrains/host/InsrcMcpRegistration.kt` — **insrc-build** (2026-12-04T13:05:49.176Z)
- `jetbrains-plugin/src/main/kotlin/ai/insors/insrc/jetbrains/host/McpWiringLifecycle.kt` — **insrc-build** (2026-12-04T13:05:49.176Z)
- `jetbrains-plugin/src/main/kotlin/ai/insors/insrc/jetbrains/onboarding/OnboardingLifecycle.kt` — **insrc-build** (2026-12-04T13:05:49.176Z)
- `jetbrains-plugin/src/main/kotlin/ai/insors/insrc/jetbrains/ops/DebugConfigurable.kt` — **insrc-build** (2026-12-04T13:05:49.176Z)
- `jetbrains-plugin/src/test/kotlin/ai/insors/insrc/jetbrains/installer/InstallerClientRebindingTest.kt` — **insrc-build** (2026-12-04T13:05:49.176Z)
- `jetbrains-plugin/src/main/kotlin/ai/insors/insrc/jetbrains/debug/DebugStatusRefresh.kt` — **insrc-build** (2026-12-04T13:05:49.176Z)
- `jetbrains-plugin/__tests__/installer-terminal.test.ts` — **insrc-build** (2026-12-04T13:05:49.176Z)
- `jetbrains-plugin/src/main/kotlin/ai/insors/insrc/jetbrains/installer/InstallerTerminal.kt` — **insrc-build** (2026-12-04T13:05:49.176Z)
- `jetbrains-plugin/src/main/kotlin/ai/insors/insrc/jetbrains/installer/InstallerTerminalService.kt` — **insrc-build** (2026-12-04T13:05:49.176Z)
- `jetbrains-plugin/src/main/kotlin/ai/insors/insrc/jetbrains/installer/JetBrainsInstallerTerminal.kt` — **insrc-build** (2026-12-04T13:05:49.176Z)
- `jetbrains-plugin/src/main/resources/META-INF/insrc-terminal.xml` — **insrc-build** (2026-12-04T13:05:49.176Z)
- `jetbrains-plugin/src/main/resources/META-INF/plugin.xml` — **insrc-build** (2026-12-04T13:05:49.176Z)
- `jetbrains-plugin/src/test/kotlin/ai/insors/insrc/jetbrains/installer/InstallerTerminalTest.kt` — **insrc-build** (2026-12-04T13:05:49.176Z)
- `jetbrains-plugin/__tests__/installer-upgrade.test.ts` — **insrc-build** (2026-12-04T13:05:49.176Z)
- `jetbrains-plugin/src/main/kotlin/ai/insors/insrc/jetbrains/installer/InstallerUpgrade.kt` — **insrc-build** (2026-12-04T13:05:49.176Z)
- `jetbrains-plugin/src/main/kotlin/ai/insors/insrc/jetbrains/installer/InstallerUpgradeService.kt` — **insrc-build** (2026-12-04T13:05:49.176Z)
- `jetbrains-plugin/src/test/kotlin/ai/insors/insrc/jetbrains/installer/InstallerUpgradeTest.kt` — **insrc-build** (2026-12-04T13:05:49.176Z)
- `jetbrains-plugin/__tests__/installer-lifecycle.test.ts` — **insrc-build** (2026-12-04T13:05:49.176Z)
- `jetbrains-plugin/src/main/kotlin/ai/insors/insrc/jetbrains/installer/InstallerLifecycle.kt` — **insrc-build** (2026-12-04T13:05:49.176Z)
- `jetbrains-plugin/src/main/kotlin/ai/insors/insrc/jetbrains/installer/InstallerLifecycleActions.kt` — **insrc-build** (2026-12-04T13:05:49.176Z)
- `jetbrains-plugin/src/main/kotlin/ai/insors/insrc/jetbrains/installer/InstallerLifecycleService.kt` — **insrc-build** (2026-12-04T13:05:49.176Z)
- `jetbrains-plugin/src/main/kotlin/ai/insors/insrc/jetbrains/ops/DaemonConfigurable.kt` — **insrc-build** (2026-12-04T13:05:49.176Z)
- `jetbrains-plugin/src/test/kotlin/ai/insors/insrc/jetbrains/installer/InstallerLifecycleTest.kt` — **insrc-build** (2026-12-04T13:05:49.176Z)
- `docs/epics/reliable-cross-platform-daemon-installation-lifecycle-E20261123c3d71313/S007/evidence/t8-jetbrains-hosts.md` — **insrc-build** (2026-12-04T13:05:49.176Z)
- `jetbrains-plugin/src/test/installer-host/plugin.xml` — **insrc-build** (2026-12-04T13:05:49.176Z)
- `jetbrains-plugin/src/test/kotlin/ai/insors/insrc/jetbrains/installer/InstallerHostDriver.kt` — **insrc-build** (2026-12-04T13:05:49.176Z)
- `src/installer/__tests__/_desktop-installer-fixture.ts` — **insrc-build** (2026-12-04T13:05:49.176Z)
- `src/installer/__tests__/jetbrains-host-installer.test.ts` — **insrc-build** (2026-12-04T13:05:49.176Z)
- `src/installer/__tests__/vscode-host-installer.test.ts` — **insrc-build** (2026-12-04T13:05:49.176Z)
- `src/installer/__tests__/_dev-runtime-fixture.ts` — **insrc-build** (2026-12-04T13:05:49.176Z)
- `src/installer/__tests__/_ollama-fixture.ts` — **insrc-build** (2026-12-04T13:05:49.176Z)
- `jetbrains-plugin/src/main/kotlin/ai/insors/insrc/jetbrains/installer/InstallerDiagnostics.kt` — **insrc-build** (2026-12-04T13:05:49.176Z)
- `jetbrains-plugin/src/main/resources/insrc/installer-diagnostics.mjs` — **insrc-build** (2026-12-04T13:05:49.176Z)
- `jetbrains-plugin/src/main/kotlin/ai/insors/insrc/jetbrains/connections/ConnectionsManagerGateway.kt` — **insrc-build** (2026-12-04T13:05:49.176Z)
- `jetbrains-plugin/src/test/kotlin/ai/insors/insrc/jetbrains/connections/ConnectionsManagerPanelTest.kt` — **insrc-build** (2026-12-04T13:05:49.176Z)
- `src/shared/__tests__/connection-manager-kotlin-render.test.ts` — **insrc-build** (2026-12-04T13:05:49.176Z)
- `docs/epics/reliable-cross-platform-daemon-installation-lifecycle-E20261123c3d71313/S007/component-dependency.html` — **insrc-build** (2026-12-04T13:05:49.176Z)
- `docs/epics/reliable-cross-platform-daemon-installation-lifecycle-E20261123c3d71313/S007/sequence-diagram.html` — **insrc-build** (2026-12-04T13:05:49.176Z)
