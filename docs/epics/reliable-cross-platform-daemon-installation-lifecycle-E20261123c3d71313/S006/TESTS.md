<!-- insrc:artifact TESTS-c3d71313f34bce71-s6 -->

# Tests: c3d71313f34bce71 s6

What the build validation gate ran for each Task of this Story, and what each test case did. The gate runs the tests itself; a result here is never a builder's statement unless it says so. `not found` means no test of that title ran in that file.

**Totals:** 28 pass, 0 fail, 0 skipped, 0 not found; 1 reported by the builder and not run by the gate.

## t3

Run at 2026-12-02T06:13:30.886Z on commit `9e89cd7ff`. Tests check: **passed**. 2 pass, 0 fail, 0 skipped, 0 not found; 0 reported by the builder and not run by the gate.

**integration: qualified-target-vsix-and-host-mismatch**

| Result | Test | File |
| :--- | :--- | :--- |
| pass | qualified-target-vsix-and-host-mismatch | `vscode-plugin/src/__tests__/installer-assets.test.ts` |

**integration: vsix-rejects-missing-fixture-corrupt-and-wrong-target-assets**

| Result | Test | File |
| :--- | :--- | :--- |
| pass | vsix-rejects-missing-fixture-corrupt-and-wrong-target-assets | `vscode-plugin/src/__tests__/installer-assets.test.ts` |

**Files run**

| File | Exit code | Titles | Time | Note |
| :--- | :--- | :--- | :--- | :--- |
| `vscode-plugin/src/__tests__/installer-assets.test.ts` | 0 | 2 | 0.5 s |  |

## t1

Run at 2026-12-02T15:06:50.604Z on commit `019629d0d`. Tests check: **passed**. 2 pass, 0 fail, 0 skipped, 0 not found; 0 reported by the builder and not run by the gate.

**unit: selected-control-discovery-matrix-and-read-only-missing-home**

| Result | Test | File |
| :--- | :--- | :--- |
| pass | selected-control-discovery-matrix-and-read-only-missing-home | `vscode-plugin/src/__tests__/installer-control.test.ts` |

**integration: installed-manager-uses-verified-runtime-selected-home-and-bounded-identity-matched-frames**

| Result | Test | File |
| :--- | :--- | :--- |
| pass | installed-manager-uses-verified-runtime-selected-home-and-bounded-identity-matched-frames | `vscode-plugin/src/__tests__/installer-control.test.ts` |

**Files run**

| File | Exit code | Titles | Time | Note |
| :--- | :--- | :--- | :--- | :--- |
| `vscode-plugin/src/__tests__/installer-control.test.ts` | 0 | 2 | 1.7 s |  |

## t4

Run at 2026-12-02T15:27:06.624Z on commit `c272e257e`. Tests check: **passed**. 8 pass, 0 fail, 0 skipped, 0 not found; 0 reported by the builder and not run by the gate.

**integration: native-shell-canonical-asset-and-literal-arguments**

| Result | Test | File |
| :--- | :--- | :--- |
| pass | native-shell-canonical-asset-and-literal-arguments | `vscode-plugin/src/__tests__/installer-terminal.test.ts` |

**integration: same-window-focus-and-cross-window-manager-admission**

| Result | Test | File |
| :--- | :--- | :--- |
| pass | same-window-focus-and-cross-window-manager-admission | `vscode-plugin/src/__tests__/installer-terminal.test.ts` |
| pass | two terminal launches keep the original manager admission and one mutation | `src/installer/__tests__/expected-upgrade-offer.test.ts` |

**integration: terminal-revalidates-accepted-offer-before-dependencies-or-shutdown**

| Result | Test | File |
| :--- | :--- | :--- |
| pass | terminal-revalidates-accepted-offer-before-dependencies-or-shutdown | `vscode-plugin/src/__tests__/installer-terminal.test.ts` |
| pass | palette upgrade hands off only the accepted offer and reports command failure | `vscode-plugin/src/__tests__/installer-terminal.test.ts` |
| pass | expected offer mismatch and ineligible installations stop before dependency prompts or shutdown | `src/installer/__tests__/expected-upgrade-offer.test.ts` |
| pass | offer changed or disappeared after terminal consent is rejected under the owner lock | `src/installer/__tests__/expected-upgrade-offer.test.ts` |
| pass | canonical POSIX asset rejects invalid flag mixes and hands one exact offer through the native terminal | `src/installer/__tests__/expected-upgrade-offer.test.ts` |

**Files run**

| File | Exit code | Titles | Time | Note |
| :--- | :--- | :--- | :--- | :--- |
| `src/installer/__tests__/expected-upgrade-offer.test.ts` | 0 | 5 | 60.8 s |  |
| `vscode-plugin/src/__tests__/installer-terminal.test.ts` | 0 | 4 | 0.8 s |  |

## t2

Run at 2026-12-02T15:55:25.683Z on commit `1010db989`. Tests check: **passed**. 7 pass, 0 fail, 0 skipped, 0 not found; 0 reported by the builder and not run by the gate.

**unit: startup-classifies-managed-legacy-missing-busy-and-corrupt**

| Result | Test | File |
| :--- | :--- | :--- |
| pass | startup-classifies-managed-legacy-missing-busy-and-corrupt | `vscode-plugin/src/__tests__/activation.test.ts` |
| pass | startup timeout aborts the owner probe without admitting an autostart | `vscode-plugin/src/__tests__/activation.test.ts` |

**integration: autostart-uses-verified-control-on-selected-endpoint**

| Result | Test | File |
| :--- | :--- | :--- |
| pass | autostart-uses-verified-control-on-selected-endpoint | `vscode-plugin/src/__tests__/activation.test.ts` |
| pass | installed-manager-uses-verified-runtime-selected-home-and-bounded-identity-matched-frames | `vscode-plugin/src/__tests__/installer-control.test.ts` |

**integration: initial-settlement-and-one-reconnect-per-verified-ready-identity**

| Result | Test | File |
| :--- | :--- | :--- |
| pass | initial-settlement-and-one-reconnect-per-verified-ready-identity | `vscode-plugin/src/__tests__/activation.test.ts` |
| pass | activation observes a busy installation becoming ready and later instance changes | `vscode-plugin/src/__tests__/activation.test.ts` |
| pass | selected MCP rebinding updates existing insrc wiring without adding a new registration | `vscode-plugin/src/hosts/__tests__/adapter.test.ts` |

**Files run**

| File | Exit code | Titles | Time | Note |
| :--- | :--- | :--- | :--- | :--- |
| `vscode-plugin/src/__tests__/activation.test.ts` | 0 | 14 | 0.6 s |  |
| `vscode-plugin/src/__tests__/installer-control.test.ts` | 0 | 2 | 1.5 s |  |
| `vscode-plugin/src/hosts/__tests__/adapter.test.ts` | 0 | 9 | 0.4 s |  |

## t5

Run at 2026-12-02T18:36:09.090Z on commit `ac3449c2e`. Tests check: **passed**. 6 pass, 0 fail, 0 skipped, 0 not found; 0 reported by the builder and not run by the gate.

**unit: startup-and-extension-update-prompt-exact-offer**

| Result | Test | File |
| :--- | :--- | :--- |
| pass | startup-and-extension-update-prompt-exact-offer | `vscode-plugin/src/__tests__/installer-terminal.test.ts` |

**unit: dismiss-does-not-launch**

| Result | Test | File |
| :--- | :--- | :--- |
| pass | dismiss-does-not-launch | `vscode-plugin/src/__tests__/installer-terminal.test.ts` |

**integration: terminal-tui-close-reload-and-fresh-operation-correlation**

| Result | Test | File |
| :--- | :--- | :--- |
| pass | terminal-tui-close-reload-and-fresh-operation-correlation | `vscode-plugin/src/__tests__/installer-terminal.test.ts` |

**integration: migration-diagnostics-and-exact-owner-eligible-retry**

| Result | Test | File |
| :--- | :--- | :--- |
| pass | migration-diagnostics-and-exact-owner-eligible-retry | `vscode-plugin/src/__tests__/installer-terminal.test.ts` |

**integration: graceful-stop-and-capability-gated-same-operation-immediate**

| Result | Test | File |
| :--- | :--- | :--- |
| pass | graceful-stop-and-capability-gated-same-operation-immediate | `vscode-plugin/src/__tests__/installer-terminal.test.ts` |
| pass | confirmed immediate control rechecks the complete drain before spawning the manager | `vscode-plugin/src/__tests__/installer-control.test.ts` |

**Files run**

| File | Exit code | Titles | Time | Note |
| :--- | :--- | :--- | :--- | :--- |
| `vscode-plugin/src/__tests__/installer-control.test.ts` | 0 | 3 | 2 s |  |
| `vscode-plugin/src/__tests__/installer-terminal.test.ts` | 0 | 9 | 0.6 s |  |

## t6

Run at 2026-12-02T19:07:59.865Z on commit `643184e98`. Tests check: **passed**. 3 pass, 0 fail, 0 skipped, 0 not found; 1 reported by the builder and not run by the gate.

**integration: composed-host-vsix-install-to-ready-to-original-terminal-tui**

| Result | Test | File |
| :--- | :--- | :--- |
| pass | composed-host-vsix-install-to-ready-to-original-terminal-tui | `src/installer/__tests__/vscode-host-installer.test.ts` |

**integration: composed-host-bundle-dev-startup-and-exact-upgrade-handoff**

| Result | Test | File |
| :--- | :--- | :--- |
| pass | composed-host-bundle-dev-startup-and-exact-upgrade-handoff | `src/installer/__tests__/vscode-host-installer.test.ts` |

**integration: composed-host-migration-retry-and-platform-appropriate-stop**

| Result | Test | File |
| :--- | :--- | :--- |
| pass | composed-host-migration-retry-and-platform-appropriate-stop | `src/installer/__tests__/vscode-host-installer.test.ts` |

**smoke: combined-scoped-vscode-and-surrounding-installer-host-regression-with-cleanup**

Reported by the builder, not run by the gate: **pass**. Evidence: docs/epics/reliable-cross-platform-daemon-installation-lifecycle-E20261123c3d71313/S006/evidence/t6-vscode-host.md

**Files run**

| File | Exit code | Titles | Time | Note |
| :--- | :--- | :--- | :--- | :--- |
| `src/installer/__tests__/vscode-host-installer.test.ts` | 0 | 4 | 349.8 s |  |
