<!-- insrc:artifact TESTS-2829554c5b2cfbc5-s1 -->

# Tests: 2829554c5b2cfbc5 s1

What the build validation gate ran for each Task of this Story, and what each test case did. The gate runs the tests itself; a result here is never a builder's statement unless it says so. `not found` means no test of that title ran in that file.

**Totals:** 34 pass, 0 fail, 0 skipped, 0 not found; 1 reported by the builder and not run by the gate.

## t1

Run at 2026-12-02T12:32:03.124Z on commit `0ad509fdc`. Tests check: **passed**. 5 pass, 0 fail, 0 skipped, 0 not found; 0 reported by the builder and not run by the gate.

**integration: managed-bundle-dev-exact-ready-stopped-and-uncertain-matrix**

| Result | Test | File |
| :--- | :--- | :--- |
| pass | managed bundle and dev selection use verified control and reject changed state | `src/installer/__tests__/manager-observation.test.ts` |
| pass | the real manager waits past a graceful acknowledgement for wrapper exit, and reconciliation needs the exact retained receipt | `src/installer/__tests__/lifecycle-peer.test.ts` |

**unit: versioned-inspection-and-legacy-manager-wire-compatibility**

| Result | Test | File |
| :--- | :--- | :--- |
| pass | installed manager emits typed inspection separately from the legacy NDJSON wire | `src/installer/__tests__/manager-observation.test.ts` |

**integration: blocked-upgrade-exact-retry-and-redacted-diagnostics**

| Result | Test | File |
| :--- | :--- | :--- |
| pass | blocked upgrade reports exact retry and projects only verified hook diagnostics | `src/installer/__tests__/manager-observation.test.ts` |
| pass | interrupted-bundle-preparation-retries-the-bound-offer-without-a-dependency-attempt | `src/installer/__tests__/bundle-recovery.test.ts` |

**Files run**

| File | Exit code | Titles | Time | Note |
| :--- | :--- | :--- | :--- | :--- |
| `src/installer/__tests__/bundle-recovery.test.ts` | 0 | 4 | 144.3 s |  |
| `src/installer/__tests__/lifecycle-peer.test.ts` | 0 | 3 | 4.6 s |  |
| `src/installer/__tests__/manager-observation.test.ts` | 0 | 3 | 153.9 s |  |

## t2

Run at 2026-12-02T12:23:02.811Z on commit `b869b47a3`. Tests check: **passed**. 5 pass, 0 fail, 0 skipped, 0 not found; 0 reported by the builder and not run by the gate.

**integration: fresh-home-read-only-discovery-without-node-or-daemon**

| Result | Test | File |
| :--- | :--- | :--- |
| pass | fresh discovery is read-only without Node, network, daemon or publication tools | `src/installer/__tests__/canonical-installer-discovery.test.ts` |

**integration: managed-bundle-dev-exact-ready-stopped-and-uncertain-matrix**

| Result | Test | File |
| :--- | :--- | :--- |
| pass | canonical managed discovery binds bundle and dev selection to exact daemon evidence | `src/installer/__tests__/canonical-installer-discovery.test.ts` |

**integration: verified-canonical-asset-shared-inspect-and-interactive-argument-boundaries**

| Result | Test | File |
| :--- | :--- | :--- |
| pass | the canonical asset preserves verification and refuses malformed or cancelled inspector I/O | `src/installer/__tests__/canonical-installer-discovery.test.ts` |
| pass | qualified-target-vsix-and-host-mismatch | `vscode-plugin/src/__tests__/installer-assets.test.ts` |
| pass | vsix-rejects-missing-fixture-corrupt-and-wrong-target-assets | `vscode-plugin/src/__tests__/installer-assets.test.ts` |

**Files run**

| File | Exit code | Titles | Time | Note |
| :--- | :--- | :--- | :--- | :--- |
| `src/installer/__tests__/canonical-installer-discovery.test.ts` | 0 | 3 | 112.5 s |  |
| `vscode-plugin/src/__tests__/installer-assets.test.ts` | 0 | 2 | 0.6 s |  |

## t3

Run at 2026-12-02T11:13:42.726Z on commit `31e7287ee`. Tests check: **passed**. 6 pass, 0 fail, 0 skipped, 0 not found; 0 reported by the builder and not run by the gate.

**integration: explicit-install-cleanup-preserves-unused-launch-id-and-rejects-duplicates**

| Result | Test | File |
| :--- | :--- | :--- |
| pass | explicit-install-retry-completes-cleanup-before-fresh-install | `src/installer/__tests__/install-retry.test.ts` |
| pass | fresh install rejects the interrupted ID and previously occupied IDs | `src/installer/__tests__/install-retry.test.ts` |
| pass | repeated-retry-after-death-is-idempotent-and-finishes-cleanup-first | `src/installer/__tests__/install-retry.test.ts` |
| pass | upgrade-retry-never-enters-install-cleanup-or-changes-selected-release | `src/installer/__tests__/install-retry.test.ts` |
| pass | actual-cleanup-process-death-retries-missing-items-with-fresh-manager-and-delivery | `src/installer/__tests__/install-retry.test.ts` |
| pass | canonical managed discovery binds bundle and dev selection to exact daemon evidence | `src/installer/__tests__/canonical-installer-discovery.test.ts` |

**Files run**

| File | Exit code | Titles | Time | Note |
| :--- | :--- | :--- | :--- | :--- |
| `src/installer/__tests__/canonical-installer-discovery.test.ts` | 0 | 3 | 110.2 s |  |
| `src/installer/__tests__/install-retry.test.ts` | 0 | 9 | 48 s |  |

## t4

Run at 2026-12-02T12:34:43.067Z on commit `0ad509fdc`. Tests check: **passed**. 4 pass, 0 fail, 0 skipped, 0 not found; 0 reported by the builder and not run by the gate.

**integration: verified-canonical-asset-shared-inspect-and-interactive-argument-boundaries**

| Result | Test | File |
| :--- | :--- | :--- |
| pass | canonical POSIX asset rejects invalid flag mixes and hands one exact offer through the native terminal | `src/installer/__tests__/expected-upgrade-offer.test.ts` |

**integration: expected-offer-mismatch-no-dependency-prompt-or-shutdown**

| Result | Test | File |
| :--- | :--- | :--- |
| pass | expected offer mismatch and ineligible installations stop before dependency prompts or shutdown | `src/installer/__tests__/expected-upgrade-offer.test.ts` |

**integration: offer-changes-after-terminal-confirmation-fail-at-owner-admission**

| Result | Test | File |
| :--- | :--- | :--- |
| pass | offer changed or disappeared after terminal consent is rejected under the owner lock | `src/installer/__tests__/expected-upgrade-offer.test.ts` |

**integration: manual-terminal-and-exact-offer-success-retain-same-terminal-tui**

| Result | Test | File |
| :--- | :--- | :--- |
| pass | manual and matching expected upgrades keep terminal consent and the same TUI handoff | `src/installer/__tests__/expected-upgrade-offer.test.ts` |

**Files run**

| File | Exit code | Titles | Time | Note |
| :--- | :--- | :--- | :--- | :--- |
| `src/installer/__tests__/expected-upgrade-offer.test.ts` | 0 | 4 | 54.6 s |  |

## t5

Run at 2026-12-02T12:42:28.543Z on commit `ec0b24b57`. Tests check: **passed**. 14 pass, 0 fail, 0 skipped, 0 not found; 1 reported by the builder and not run by the gate.

**integration: fresh-home-read-only-discovery-without-node-or-daemon**

| Result | Test | File |
| :--- | :--- | :--- |
| pass | fresh discovery is read-only without Node, network, daemon or publication tools | `src/installer/__tests__/canonical-installer-discovery.test.ts` |

**integration: managed-bundle-dev-exact-ready-stopped-and-uncertain-matrix**

| Result | Test | File |
| :--- | :--- | :--- |
| pass | canonical managed discovery binds bundle and dev selection to exact daemon evidence | `src/installer/__tests__/canonical-installer-discovery.test.ts` |
| pass | installed manager emits typed inspection separately from the legacy NDJSON wire | `src/installer/__tests__/manager-observation.test.ts` |

**integration: blocked-upgrade-exact-retry-and-redacted-diagnostics**

| Result | Test | File |
| :--- | :--- | :--- |
| pass | blocked upgrade reports exact retry and projects only verified hook diagnostics | `src/installer/__tests__/manager-observation.test.ts` |

**integration: explicit-install-cleanup-preserves-unused-launch-id-and-rejects-duplicates**

| Result | Test | File |
| :--- | :--- | :--- |
| pass | explicit-install-retry-completes-cleanup-before-fresh-install | `src/installer/__tests__/install-retry.test.ts` |
| pass | fresh install rejects the interrupted ID and previously occupied IDs | `src/installer/__tests__/install-retry.test.ts` |
| pass | actual-cleanup-process-death-retries-missing-items-with-fresh-manager-and-delivery | `src/installer/__tests__/install-retry.test.ts` |

**integration: verified-canonical-asset-shared-inspect-and-interactive-argument-boundaries**

| Result | Test | File |
| :--- | :--- | :--- |
| pass | the canonical asset preserves verification and refuses malformed or cancelled inspector I/O | `src/installer/__tests__/canonical-installer-discovery.test.ts` |
| pass | canonical POSIX asset rejects invalid flag mixes and hands one exact offer through the native terminal | `src/installer/__tests__/expected-upgrade-offer.test.ts` |
| pass | qualified-target-vsix-and-host-mismatch | `vscode-plugin/src/__tests__/installer-assets.test.ts` |
| pass | vsix-rejects-missing-fixture-corrupt-and-wrong-target-assets | `vscode-plugin/src/__tests__/installer-assets.test.ts` |

**integration: expected-offer-mismatch-no-dependency-prompt-or-shutdown**

| Result | Test | File |
| :--- | :--- | :--- |
| pass | expected offer mismatch and ineligible installations stop before dependency prompts or shutdown | `src/installer/__tests__/expected-upgrade-offer.test.ts` |

**integration: offer-changes-after-terminal-confirmation-fail-at-owner-admission**

| Result | Test | File |
| :--- | :--- | :--- |
| pass | offer changed or disappeared after terminal consent is rejected under the owner lock | `src/installer/__tests__/expected-upgrade-offer.test.ts` |

**integration: manual-terminal-and-exact-offer-success-retain-same-terminal-tui**

| Result | Test | File |
| :--- | :--- | :--- |
| pass | manual and matching expected upgrades keep terminal consent and the same TUI handoff | `src/installer/__tests__/expected-upgrade-offer.test.ts` |

**smoke: host-installer-regressions-and-s6-vsix-asset-verification**

Reported by the builder, not run by the gate: **pass**. Evidence: docs/standalone/expose-shared-installer-discovery-exact-upgrade-E202612022829554c/S001/evidence/t5-host-validation.md records 47 scoped macOS passes (af1cc9b0-619b-4fc4-bad8-259c9d6e68b7) and 13 follow-up passes (4b68260f-7917-4f5c-be74-74b50ae4b13f), with child-process cleanup confirmed for both.

**Files run**

| File | Exit code | Titles | Time | Note |
| :--- | :--- | :--- | :--- | :--- |
| `src/installer/__tests__/canonical-installer-discovery.test.ts` | 0 | 3 | 116.4 s |  |
| `src/installer/__tests__/expected-upgrade-offer.test.ts` | 0 | 4 | 54.9 s |  |
| `src/installer/__tests__/install-retry.test.ts` | 0 | 9 | 49 s |  |
| `src/installer/__tests__/manager-observation.test.ts` | 0 | 3 | 155.3 s |  |
| `vscode-plugin/src/__tests__/installer-assets.test.ts` | 0 | 2 | 0.7 s |  |
