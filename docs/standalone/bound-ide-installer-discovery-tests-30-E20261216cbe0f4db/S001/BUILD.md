<!-- insrc:artifact BUILD-cbe0f4dbbb55e83b-s1 -->

# Build (standalone trivial) — Story s1

**Size class:** trivial  ·  **Standalone:** yes  ·  **Created:** 2026-12-16T07:16:21.658Z  ·  **Updated:** 2026-12-16T09:15:56.350Z

**Commit:** 49326f564

## Scope

Bound IDE installer discovery tests to 30 seconds

In the macOS UTM packaged VS Code dev scenario, the initial install passed and the upgrade command was invoked. No new installer terminal appeared, and the fixture kept polling until the four-hour scenario deadline. The JetBrains host fixture also uses the long installer readiness budget to discover the upgrade offer and new terminal. [c1] [c2] [c3]

The host drivers use the same multi-hour readiness allowance for short preflight observations and for installer work. The VS Code fixture waits for a terminal before observing the upgrade command's completion, so an early error or a completed command with no terminal can leave that wait open. The original macOS notification was unavailable, so the extension's exact preflight error is unconfirmed. [c1] [c2] [c4]

Bound each installer discovery step to at most 30 seconds. Use one deadline across invoking the relevant command, finding the upgrade offer if required, and observing the new terminal, including time spent in asynchronous polls or UI dispatch. Surface rejection and completed-without-terminal outcomes promptly when the command exposes them, and name the failed stage with available diagnostics. Keep the long budgets for installer prompts, download, build, installation, upgrade, post-terminal daemon readiness, and shutdown. Keep execution through the actual packaged IDE command. Validate stalled discovery and early command failure with focused tests. [c1] [c2] [c4]

## Summary

VS Code and JetBrains installer tests now share a 30-second deadline across upgrade offer and new terminal discovery, report the failing stage promptly, and retain the longer time budgets for work after terminal launch. The local renderer smoke and targeted Kotlin and Node test evidence are recorded in S001/evidence/desktop-discovery.md.

## Tasks validated

- ✓ `s1`

**Tests:** [TESTS.md](TESTS.md) — what the gate ran for each Task, and what each test case did.

## Changes

- `.insrc/artifacts/ISSUE-cbe0f4dbbb55e83b.json` — **insrc-build** (2026-12-16T09:15:56.350Z)
- `.insrc/artifacts/ISSUE-cbe0f4dbbb55e83b.log.jsonl` — **insrc-build** (2026-12-16T09:15:56.350Z)
- `docs/standalone/bound-ide-installer-discovery-tests-30-E20261216cbe0f4db/ISSUE.md` — **insrc-build** (2026-12-16T09:15:56.350Z)
- `jetbrains-plugin/src/test/kotlin/ai/insors/insrc/jetbrains/installer/InstallerHostDiscoveryTest.kt` — **insrc-build** (2026-12-16T09:15:56.350Z)
- `jetbrains-plugin/src/test/kotlin/ai/insors/insrc/jetbrains/installer/InstallerHostDriver.kt` — **insrc-build** (2026-12-16T09:15:56.350Z)
- `vscode-plugin/src/__tests__/fixtures/exact-installer-host-test.ts` — **insrc-build** (2026-12-16T09:15:56.350Z)
- `vscode-plugin/src/__tests__/fixtures/installer-terminal-discovery.ts` — **insrc-build** (2026-12-16T09:15:56.350Z)
- `vscode-plugin/src/__tests__/installer-terminal-discovery.test.ts` — **insrc-build** (2026-12-16T09:15:56.350Z)
- `vscode-plugin/src/__tests__/fixtures/installer-host-test.ts` — **insrc-build** (2026-12-16T09:15:56.350Z)
- `docs/standalone/bound-ide-installer-discovery-tests-30-E20261216cbe0f4db/S001/evidence/desktop-discovery.md` — **insrc-build** (2026-12-16T09:15:56.350Z)
- `scripts/__tests__/installer-desktop-notification.test.ts` — **insrc-build** (2026-12-16T09:15:56.350Z)
- `scripts/installer-exact-desktop.mjs` — **insrc-build** (2026-12-16T09:15:56.350Z)
- `src/installer/__tests__/_desktop-installer-fixture.ts` — **insrc-build** (2026-12-16T09:15:56.350Z)
- `vscode-plugin/src/__tests__/exact-gateway-observation.test.ts` — **insrc-build** (2026-12-16T09:15:56.350Z)
- `vscode-plugin/src/__tests__/fixtures/exact-gateway-observation.ts` — **insrc-build** (2026-12-16T09:15:56.350Z)
- `vscode-plugin/src/__tests__/fixtures/installer-workbench-notification.ts` — **insrc-build** (2026-12-16T09:15:56.350Z)
