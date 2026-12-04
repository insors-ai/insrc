<!-- insrc:artifact TESTS-c3d71313f34bce71-s7 -->

# Tests: c3d71313f34bce71 s7

What the build validation gate ran for each Task of this Story, and what each test case did. The gate runs the tests itself; a result here is never a builder's statement unless it says so. `not found` means no test of that title ran in that file.

**Totals:** 53 pass, 0 fail, 0 skipped, 0 not found; 2 reported by the builder and not run by the gate.

## t1

Run at 2026-12-04T07:54:02.529Z on commit `426d12b87`. Tests check: **passed**. 3 pass, 0 fail, 0 skipped, 0 not found; 0 reported by the builder and not run by the gate.

**integration: mac-linux-qualified-zip-asset-parity-and-terminal-disabled-gateway**

| Result | Test | File |
| :--- | :--- | :--- |
| pass | JetBrains archive verifies both targets and rejects incomplete and mismatched installer sets | `jetbrains-plugin/__tests__/installer-package.test.ts` |
| pass | the ordinary JetBrains gateway works with the Terminal plugin disabled | `jetbrains-plugin/__tests__/installer-package.test.ts` |

**integration: gradle-rebuild-replaces-verified-installer-resources-in-final-zip**

| Result | Test | File |
| :--- | :--- | :--- |
| pass | Gradle replaces changed JetBrains installer assets and removes them from the development ZIP | `jetbrains-plugin/__tests__/installer-package.test.ts` |

**Files run**

| File | Exit code | Titles | Time | Note |
| :--- | :--- | :--- | :--- | :--- |
| `jetbrains-plugin/__tests__/installer-package.test.ts` | 0 | 3 | 22.8 s |  |

## t2

Run at 2026-12-04T12:16:48.287Z on commit `8440aab67`. Tests check: **passed**. 5 pass, 0 fail, 0 skipped, 0 not found; 0 reported by the builder and not run by the gate.

**unit: busy-corrupt-unmanaged-and-cross-window-mutation-admission**

| Result | Test | File |
| :--- | :--- | :--- |
| pass | fresh selected state gates requests and rejects invalid owner snapshots | `jetbrains-plugin/__tests__/installer-control.test.ts` |
| pass | packaged script is extracted only after verification of the target and embedded digests | `jetbrains-plugin/__tests__/installer-control.test.ts` |

**unit: operation-retry-launch-correlation-and-drain-proof-shape**

| Result | Test | File |
| :--- | :--- | :--- |
| pass | exact retry launch and immediate proof must link to the observed owner | `jetbrains-plugin/__tests__/installer-control.test.ts` |

**integration: installed-manager-remains-independent-of-disposed-or-timed-out-observer**

| Result | Test | File |
| :--- | :--- | :--- |
| pass | private manager finishes after its observer times out or is interrupted | `jetbrains-plugin/__tests__/installer-control.test.ts` |
| pass | manager diagnostics stay bounded without an observer and reopen reaps only retired spools | `jetbrains-plugin/__tests__/installer-control.test.ts` |

**Files run**

| File | Exit code | Titles | Time | Note |
| :--- | :--- | :--- | :--- | :--- |
| `jetbrains-plugin/__tests__/installer-control.test.ts` | 0 | 5 | 18.4 s |  |

## t3

Run at 2026-12-04T08:19:56.352Z on commit `3e3deb588`. Tests check: **passed**. 5 pass, 0 fail, 0 skipped, 0 not found; 0 reported by the builder and not run by the gate.

**unit: startup-selects-autostarts-and-reconnects-one-verified-instance**

| Result | Test | File |
| :--- | :--- | :--- |
| pass | project startup starts a verified stopped daemon once and follows later ready instances | `jetbrains-plugin/__tests__/installer-startup.test.ts` |
| pass | a late RPC reply cannot replace a new verified daemon binding | `jetbrains-plugin/__tests__/installer-startup.test.ts` |

**unit: busy-corrupt-unmanaged-and-cross-window-mutation-admission**

| Result | Test | File |
| :--- | :--- | :--- |
| pass | only explicitly legacy states permit ordinary fallback and active work receives no new start | `jetbrains-plugin/__tests__/installer-startup.test.ts` |
| pass | managed reads and writes use only the selected socket when the legacy fixture is also reachable | `jetbrains-plugin/__tests__/installer-startup.test.ts` |
| pass | competing project activations cannot start an installation before corrupt inspection recovers | `jetbrains-plugin/__tests__/installer-startup.test.ts` |

**Files run**

| File | Exit code | Titles | Time | Note |
| :--- | :--- | :--- | :--- | :--- |
| `jetbrains-plugin/__tests__/installer-startup.test.ts` | 0 | 5 | 4.6 s |  |

## t4

Run at 2026-12-04T12:19:04.117Z on commit `75230aa68`. Tests check: **passed**. 2 pass, 0 fail, 0 skipped, 0 not found; 0 reported by the builder and not run by the gate.

**integration: alternate-home-rebinds-all-jetbrains-clients-and-retires-old-connections**

| Result | Test | File |
| :--- | :--- | :--- |
| pass | alternate home rebinding reaches Connections Debug onboarding and managed MCP | `jetbrains-plugin/__tests__/installer-client-rebinding.test.ts` |
| pass | CM-S5-RENDER-KT: native Swing manager event wiring, EDT/disposal guards, labels/password controls and immediate-action separation | `src/shared/__tests__/connection-manager-kotlin-render.test.ts` |

**Files run**

| File | Exit code | Titles | Time | Note |
| :--- | :--- | :--- | :--- | :--- |
| `jetbrains-plugin/__tests__/installer-client-rebinding.test.ts` | 0 | 1 | 6.9 s |  |
| `src/shared/__tests__/connection-manager-kotlin-render.test.ts` | 0 | 1 | 46.3 s |  |

## t5

Run at 2026-12-04T08:47:38.906Z on commit `d4c078b3b`. Tests check: **passed**. 9 pass, 0 fail, 0 skipped, 0 not found; 0 reported by the builder and not run by the gate.

**unit: same-widget-duplicate-focus-and-idle-shell-allows-new-action**

| Result | Test | File |
| :--- | :--- | :--- |
| pass | JetBrains terminal keeps one active widget with exact owner completion and explicit fresh retry | `jetbrains-plugin/__tests__/installer-terminal.test.ts` |
| pass | JetBrains Terminal host is registered only through an optional dependency | `jetbrains-plugin/__tests__/installer-terminal.test.ts` |

**unit: operation-retry-launch-correlation-and-drain-proof-shape**

| Result | Test | File |
| :--- | :--- | :--- |
| pass | JetBrains terminal keeps one active widget with exact owner completion and explicit fresh retry | `jetbrains-plugin/__tests__/installer-terminal.test.ts` |
| pass | exact retry launch and immediate proof must link to the observed owner | `jetbrains-plugin/__tests__/installer-control.test.ts` |

**integration: owner-correlated-install-cleanup-and-exact-migration-retry**

| Result | Test | File |
| :--- | :--- | :--- |
| pass | explicit-install-retry-completes-cleanup-before-fresh-install | `src/installer/__tests__/install-retry.test.ts` |
| pass | JetBrains terminal keeps one active widget with exact owner completion and explicit fresh retry | `jetbrains-plugin/__tests__/installer-terminal.test.ts` |
| pass | Retry distinguishes exact pre-spawn failure from uncertain launch and never repeats a validated prefix | `src/installer/__tests__/migration-recovery.test.ts` |

**integration: retry-install-rechecks-cleanup-id-and-launches-with-fresh-id**

| Result | Test | File |
| :--- | :--- | :--- |
| pass | JetBrains terminal keeps one active widget with exact owner completion and explicit fresh retry | `jetbrains-plugin/__tests__/installer-terminal.test.ts` |
| pass | cleanup-cancellation-or-partial-failure-prevents-every-new-install-side-effect | `src/installer/__tests__/install-retry.test.ts` |

**Files run**

| File | Exit code | Titles | Time | Note |
| :--- | :--- | :--- | :--- | :--- |
| `jetbrains-plugin/__tests__/installer-control.test.ts` | 0 | 4 | 10 s |  |
| `jetbrains-plugin/__tests__/installer-terminal.test.ts` | 0 | 2 | 5.3 s |  |
| `src/installer/__tests__/install-retry.test.ts` | 0 | 9 | 64.5 s |  |
| `src/installer/__tests__/migration-recovery.test.ts` | 0 | 5 | 5.1 s |  |

## t6

Run at 2026-12-04T12:21:36.715Z on commit `75230aa68`. Tests check: **passed**. 7 pass, 0 fail, 0 skipped, 0 not found; 0 reported by the builder and not run by the gate.

**unit: startup-offer-transient-failure-retries-and-dismissal-opens-no-terminal**

| Result | Test | File |
| :--- | :--- | :--- |
| pass | upgrade check waits for startup retries transient errors and dismisses once without a launch | `jetbrains-plugin/__tests__/installer-upgrade.test.ts` |

**integration: exact-bundle-dev-offers-stale-consent-refuses-before-terminal-changes**

| Result | Test | File |
| :--- | :--- | :--- |
| pass | accepted bundle and dev offers pass only the original exact id after fresh selection | `jetbrains-plugin/__tests__/installer-upgrade.test.ts` |
| pass | expected offer mismatch and ineligible installations stop before dependency prompts or shutdown | `src/installer/__tests__/expected-upgrade-offer.test.ts` |
| pass | offer changed or disappeared after terminal consent is rejected under the owner lock | `src/installer/__tests__/expected-upgrade-offer.test.ts` |
| pass | canonical POSIX asset rejects invalid flag mixes and hands one exact offer through the native terminal | `src/installer/__tests__/expected-upgrade-offer.test.ts` |

**integration: upgrade-owner-result-matches-exact-launch-and-accepted-candidate**

| Result | Test | File |
| :--- | :--- | :--- |
| pass | upgrade completion joins the exact owner launch to the accepted ready candidate | `jetbrains-plugin/__tests__/installer-upgrade.test.ts` |
| pass | manual and matching expected upgrades keep terminal consent and the same TUI handoff | `src/installer/__tests__/expected-upgrade-offer.test.ts` |

**Files run**

| File | Exit code | Titles | Time | Note |
| :--- | :--- | :--- | :--- | :--- |
| `jetbrains-plugin/__tests__/installer-upgrade.test.ts` | 0 | 3 | 12.6 s |  |
| `src/installer/__tests__/expected-upgrade-offer.test.ts` | 0 | 5 | 57.9 s |  |

## t7

Run at 2026-12-04T09:08:22.757Z on commit `d194782de`. Tests check: **passed**. 9 pass, 0 fail, 0 skipped, 0 not found; 0 reported by the builder and not run by the gate.

**unit: operation-retry-launch-correlation-and-drain-proof-shape**

| Result | Test | File |
| :--- | :--- | :--- |
| pass | lifecycle success joins the exact owner operation and a restart requires a new incarnation | `jetbrains-plugin/__tests__/installer-lifecycle.test.ts` |
| pass | exact retry launch and immediate proof must link to the observed owner | `jetbrains-plugin/__tests__/installer-control.test.ts` |

**integration: owner-correlated-install-cleanup-and-exact-migration-retry**

| Result | Test | File |
| :--- | :--- | :--- |
| pass | retry migration sends the eligible operation and verifies the owner selected candidate | `jetbrains-plugin/__tests__/installer-lifecycle.test.ts` |
| pass | Retry distinguishes exact pre-spawn failure from uncertain launch and never repeats a validated prefix | `src/installer/__tests__/migration-recovery.test.ts` |
| pass | explicit-install-retry-completes-cleanup-before-fresh-install | `src/installer/__tests__/install-retry.test.ts` |

**integration: graceful-default-and-confirmed-exact-immediate-with-shipped-timings**

| Result | Test | File |
| :--- | :--- | :--- |
| pass | graceful default remains active until verified exit and only exact confirmed drain reaches immediate dispatch | `jetbrains-plugin/__tests__/installer-lifecycle.test.ts` |
| pass | private manager finishes after its observer times out or is interrupted | `jetbrains-plugin/__tests__/installer-control.test.ts` |
| pass | cross window immediate forwards while owner lock remains held | `src/installer/__tests__/operation-control.test.ts` |
| pass | live-manager-eligibility-requires-graceful-ack-and-daemon-proof | `src/installer/__tests__/operation-control.test.ts` |

**Files run**

| File | Exit code | Titles | Time | Note |
| :--- | :--- | :--- | :--- | :--- |
| `jetbrains-plugin/__tests__/installer-control.test.ts` | 0 | 4 | 11.3 s |  |
| `jetbrains-plugin/__tests__/installer-lifecycle.test.ts` | 0 | 3 | 9.8 s |  |
| `src/installer/__tests__/install-retry.test.ts` | 0 | 9 | 52.2 s |  |
| `src/installer/__tests__/migration-recovery.test.ts` | 0 | 5 | 4.9 s |  |
| `src/installer/__tests__/operation-control.test.ts` | 0 | 5 | 4.5 s |  |

## t8

Run at 2026-12-04T13:05:49.176Z on commit `75230aa68`. Tests check: **failed**. 13 pass, 0 fail, 0 skipped, 0 not found; 2 reported by the builder and not run by the gate.

reported as failed by the builder: full-jetbrains-and-repository-suites-after-all-tasks-are-built

**integration: mac-linux-qualified-zip-asset-parity-and-terminal-disabled-gateway**

| Result | Test | File |
| :--- | :--- | :--- |
| pass | JetBrains archive verifies both targets and rejects incomplete and mismatched installer sets | `jetbrains-plugin/__tests__/installer-package.test.ts` |
| pass | the ordinary JetBrains gateway works with the Terminal plugin disabled | `jetbrains-plugin/__tests__/installer-package.test.ts` |

**integration: native-terminal-shared-script-original-tui-then-idle-shell-retry-or-upgrade**

| Result | Test | File |
| :--- | :--- | :--- |
| pass | packaged JetBrains bundle host uses the native terminal and reconciles the installed owner | `src/installer/__tests__/jetbrains-host-installer.test.ts` |
| pass | packaged JetBrains dev host uses the native terminal and reconciles the installed owner | `src/installer/__tests__/jetbrains-host-installer.test.ts` |

**integration: project-close-and-ide-reload-during-start-stop-restart-reconciles-without-replay**

| Result | Test | File |
| :--- | :--- | :--- |
| pass | packaged JetBrains bundle host uses the native terminal and reconciles the installed owner | `src/installer/__tests__/jetbrains-host-installer.test.ts` |
| pass | packaged JetBrains dev host uses the native terminal and reconciles the installed owner | `src/installer/__tests__/jetbrains-host-installer.test.ts` |

**integration: owner-correlated-install-cleanup-and-exact-migration-retry**

| Result | Test | File |
| :--- | :--- | :--- |
| pass | packaged JetBrains bundle host uses the native terminal and reconciles the installed owner | `src/installer/__tests__/jetbrains-host-installer.test.ts` |
| pass | packaged JetBrains dev host uses the native terminal and reconciles the installed owner | `src/installer/__tests__/jetbrains-host-installer.test.ts` |

**integration: graceful-default-and-confirmed-exact-immediate-with-shipped-timings**

| Result | Test | File |
| :--- | :--- | :--- |
| pass | packaged JetBrains bundle host uses the native terminal and reconciles the installed owner | `src/installer/__tests__/jetbrains-host-installer.test.ts` |
| pass | packaged JetBrains dev host uses the native terminal and reconciles the installed owner | `src/installer/__tests__/jetbrains-host-installer.test.ts` |

**integration: alternate-home-rebinds-all-jetbrains-clients-and-retires-old-connections**

| Result | Test | File |
| :--- | :--- | :--- |
| pass | alternate home rebinding reaches Connections Debug onboarding and managed MCP | `jetbrains-plugin/__tests__/installer-client-rebinding.test.ts` |
| pass | packaged JetBrains bundle host uses the native terminal and reconciles the installed owner | `src/installer/__tests__/jetbrains-host-installer.test.ts` |
| pass | packaged JetBrains dev host uses the native terminal and reconciles the installed owner | `src/installer/__tests__/jetbrains-host-installer.test.ts` |

**smoke: scoped-jetbrains-and-installed-owner-host-regressions-with-cleanup**

Reported by the builder, not run by the gate: **pass**. Evidence: docs/epics/reliable-cross-platform-daemon-installation-lifecycle-E20261123c3d71313/S007/evidence/t8-jetbrains-hosts.md (post-review macOS and Linux ARM64 bundle and dev results with confirmed cleanup, plus focused checks)

**smoke: full-jetbrains-and-repository-suites-after-all-tasks-are-built**

Reported by the builder, not run by the gate: **fail**. Evidence: docs/epics/reliable-cross-platform-daemon-installation-lifecycle-E20261123c3d71313/S007/evidence/t8-jetbrains-hosts.md (JetBrains 450 passed, three repeated failures, one skip; backend full coordinator run 0cfc3ec2-feed-4665-bd98-295f5d63667a failed after pipeline-outcome timeout and was continued)

**Files run**

| File | Exit code | Titles | Time | Note |
| :--- | :--- | :--- | :--- | :--- |
| `jetbrains-plugin/__tests__/installer-client-rebinding.test.ts` | 0 | 1 | 10 s |  |
| `jetbrains-plugin/__tests__/installer-package.test.ts` | 0 | 3 | 31 s |  |
| `src/installer/__tests__/jetbrains-host-installer.test.ts` | 0 | 2 | 484.3 s |  |
