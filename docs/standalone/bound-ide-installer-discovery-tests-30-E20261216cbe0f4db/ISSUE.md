<!-- insrc:artifact ISSUE-cbe0f4dbbb55e83b -->

# Bound IDE installer discovery tests to 30 seconds

## Reproduction

In the macOS UTM packaged VS Code dev scenario, the initial install passed and the upgrade command was invoked. No new installer terminal appeared, and the fixture kept polling until the four-hour scenario deadline. The JetBrains host fixture also uses the long installer readiness budget to discover the upgrade offer and new terminal. [c1] [c2] [c3]

## Root cause

The host drivers use the same multi-hour readiness allowance for short preflight observations and for installer work. The VS Code fixture waits for a terminal before observing the upgrade command's completion, so an early error or a completed command with no terminal can leave that wait open. The original macOS notification was unavailable, so the extension's exact preflight error is unconfirmed. [c1] [c2] [c4]

## Fix intent

Bound each installer discovery step to at most 30 seconds. Use one deadline across invoking the relevant command, finding the upgrade offer if required, and observing the new terminal, including time spent in asynchronous polls or UI dispatch. Surface rejection and completed-without-terminal outcomes promptly when the command exposes them, and name the failed stage with available diagnostics. Keep the long budgets for installer prompts, download, build, installation, upgrade, post-terminal daemon readiness, and shutdown. Keep execution through the actual packaged IDE command. Validate stalled discovery and early command failure with focused tests. [c1] [c2] [c4]

## Citations

- **[[c1]]** `code` `vscode-plugin/src/__tests__/fixtures/exact-installer-host-test.ts:23-86`
- **[[c2]]** `code` `jetbrains-plugin/src/test/kotlin/ai/insors/insrc/jetbrains/installer/InstallerHostDriver.kt:70-103`
- **[[c3]]** `doc` `/private/tmp/.insrc/ide-native.G5HKl2/mac-vscode-dev-timeout.tar`
- **[[c4]]** `code` `scripts/installer-exact-desktop.mjs:170`
