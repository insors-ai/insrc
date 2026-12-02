<!-- insrc:artifact TESTS-c3d71313f34bce71-s5 -->

# Tests: c3d71313f34bce71 s5

What the build validation gate ran for each Task of this Story, and what each test case did. The gate runs the tests itself; a result here is never a builder's statement unless it says so. `not found` means no test of that title ran in that file.

**Totals:** 25 pass, 0 fail, 0 skipped, 0 not found; 0 reported by the builder and not run by the gate.

## t1

Run at 2026-12-01T17:57:08.336Z on commit `9c240873d`. Tests check: **passed**. 2 pass, 0 fail, 0 skipped, 0 not found; 0 reported by the builder and not run by the gate.

**unit: Migration journal rejects malformed or mismatched operation, module and session evidence**

| Result | Test | File |
| :--- | :--- | :--- |
| pass | Migration journal rejects malformed or mismatched operation, module and session evidence | `src/installer/__tests__/migration-journal.test.ts` |

**unit: Atomic journal replacement preserves the validated prefix and run-started marker**

| Result | Test | File |
| :--- | :--- | :--- |
| pass | Atomic journal replacement preserves the validated prefix and run-started marker | `src/installer/__tests__/migration-journal.test.ts` |

**Files run**

| File | Exit code | Titles | Time | Note |
| :--- | :--- | :--- | :--- | :--- |
| `src/installer/__tests__/migration-journal.test.ts` | 0 | 2 | 1.1 s |  |

## t2

Run at 2026-12-01T18:09:24.670Z on commit `c8e0f9ffd`. Tests check: **passed**. 3 pass, 0 fail, 0 skipped, 0 not found; 0 reported by the builder and not run by the gate.

**unit: Ordered hooks skip clean checks, record before mutation and stop at the first failed stage**

| Result | Test | File |
| :--- | :--- | :--- |
| pass | Ordered hooks skip clean checks, record before mutation and stop at the first failed stage | `src/installer/__tests__/upgrade-hooks.test.ts` |

**unit: An interrupted run still requires a passing test when retry says not needed**

| Result | Test | File |
| :--- | :--- | :--- |
| pass | An interrupted run still requires a passing test when retry says not needed | `src/installer/__tests__/upgrade-hooks.test.ts` |

**integration: Managed migration dispatch requires exact admission and lease and closes only hook resources**

| Result | Test | File |
| :--- | :--- | :--- |
| pass | Managed migration dispatch requires exact admission and lease and closes only hook resources | `src/installer/__tests__/upgrade-hooks.test.ts` |

**Files run**

| File | Exit code | Titles | Time | Note |
| :--- | :--- | :--- | :--- | :--- |
| `src/installer/__tests__/upgrade-hooks.test.ts` | 0 | 3 | 154.8 s |  |

## t3

Run at 2026-12-02T04:58:51.782Z on commit `31309c007`. Tests check: **passed**. 4 pass, 0 fail, 0 skipped, 0 not found; 0 reported by the builder and not run by the gate.

**integration: Bundle and dev inventory the same migration runner and use the private Node runtime**

| Result | Test | File |
| :--- | :--- | :--- |
| pass | Bundle and dev inventory the same migration runner and use the private Node runtime | `src/installer/__tests__/migration-preflight.test.ts` |
| pass | publisher rejects uncommitted compiler inputs despite unchanged source revision | `src/installer/__tests__/publisher.test.ts` |
| pass | commit migration metadata preserves order and rejects malformed or duplicate hooks | `src/installer/__tests__/dev-metadata.test.ts` |

**integration: Preflight rejects an unsupported predecessor or missing runner before shutdown**

| Result | Test | File |
| :--- | :--- | :--- |
| pass | Preflight rejects an unsupported predecessor or missing runner before shutdown | `src/installer/__tests__/migration-preflight.test.ts` |

**Files run**

| File | Exit code | Titles | Time | Note |
| :--- | :--- | :--- | :--- | :--- |
| `src/installer/__tests__/dev-metadata.test.ts` | 0 | 6 | 1 s |  |
| `src/installer/__tests__/migration-preflight.test.ts` | 0 | 3 | 95.9 s |  |
| `src/installer/__tests__/publisher.test.ts` | 0 | 11 | 48.2 s |  |

## t4

Run at 2026-12-01T18:29:14.598Z on commit `bf5c2e72a`. Tests check: **passed**. 2 pass, 0 fail, 0 skipped, 0 not found; 0 reported by the builder and not run by the gate.

**unit: Migration peer bounds evidence reads and preserves the recorded failing hook and stage**

| Result | Test | File |
| :--- | :--- | :--- |
| pass | Migration peer bounds evidence reads and preserves the recorded failing hook and stage | `src/installer/__tests__/migration-port.test.ts` |

**integration: Migration peer rejects stale journal, missing actual exit and held ownership**

| Result | Test | File |
| :--- | :--- | :--- |
| pass | Migration peer rejects stale journal, missing actual exit and held ownership | `src/installer/__tests__/migration-port.test.ts` |

**Files run**

| File | Exit code | Titles | Time | Note |
| :--- | :--- | :--- | :--- | :--- |
| `src/installer/__tests__/migration-port.test.ts` | 0 | 2 | 0.8 s |  |

## t5

Run at 2026-12-01T23:29:14.917Z on commit `0c5e452fd`. Tests check: **passed**. 2 pass, 0 fail, 0 skipped, 0 not found; 0 reported by the builder and not run by the gate.

**integration: First install runs no upgrade hooks and no-applicable upgrades record a validated no-op**

| Result | Test | File |
| :--- | :--- | :--- |
| pass | First install runs no upgrade hooks and no-applicable upgrades record a validated no-op | `src/installer/__tests__/migration-cutover.test.ts` |

**integration: Validated original migration evidence is committed before exact activation**

| Result | Test | File |
| :--- | :--- | :--- |
| pass | Validated original migration evidence is committed before exact activation | `src/installer/__tests__/migration-cutover.test.ts` |

**Files run**

| File | Exit code | Titles | Time | Note |
| :--- | :--- | :--- | :--- | :--- |
| `src/installer/__tests__/migration-cutover.test.ts` | 0 | 2 | 1.5 s |  |

## t6

Run at 2026-12-02T05:03:00.429Z on commit `31309c007`. Tests check: **passed**. 7 pass, 0 fail, 0 skipped, 0 not found; 0 reported by the builder and not run by the gate.

**integration: Manager death and activation admission replacement retain original validated journal and receipt**

| Result | Test | File |
| :--- | :--- | :--- |
| pass | Manager death and activation admission replacement retain original validated journal and receipt | `src/installer/__tests__/migration-recovery.test.ts` |
| pass | owned manager self exit leaves candidate running and recovery needs actual wrapper exit receipt | `src/installer/__tests__/manager.test.ts` |
| pass | A replacement manager resumes admissions interrupted before launch dispatch | `src/installer/__tests__/migration-recovery.test.ts` |

**integration: Retry distinguishes exact pre-spawn failure from uncertain launch and never repeats a validated prefix**

| Result | Test | File |
| :--- | :--- | :--- |
| pass | Retry distinguishes exact pre-spawn failure from uncertain launch and never repeats a validated prefix | `src/installer/__tests__/migration-recovery.test.ts` |
| pass | An interrupted run still requires a passing test when retry says not needed | `src/installer/__tests__/upgrade-hooks.test.ts` |

**integration: A new cold start verifies the retained upgrade proof without invoking hooks**

| Result | Test | File |
| :--- | :--- | :--- |
| pass | A new cold start verifies the retained upgrade proof without invoking hooks | `src/installer/__tests__/migration-recovery.test.ts` |
| pass | Restart with missing migration proof leaves the healthy incumbent running | `src/installer/__tests__/migration-recovery.test.ts` |

**Files run**

| File | Exit code | Titles | Time | Note |
| :--- | :--- | :--- | :--- | :--- |
| `src/installer/__tests__/manager.test.ts` | 0 | 14 | 4.1 s |  |
| `src/installer/__tests__/migration-recovery.test.ts` | 0 | 5 | 4 s |  |
| `src/installer/__tests__/upgrade-hooks.test.ts` | 0 | 3 | 156.1 s |  |

## t7

Run at 2026-12-02T05:08:18.449Z on commit `31309c007`. Tests check: **passed**. 5 pass, 0 fail, 0 skipped, 0 not found; 0 reported by the builder and not run by the gate.

**integration: Installed bundle predecessor upgrades and explicitly retries with representative state**

| Result | Test | File |
| :--- | :--- | :--- |
| pass | Installed bundle predecessor upgrades and explicitly retries with representative state | `src/installer/__tests__/installed-migration.test.ts` |
| pass | required peer admission and exact offer state transitions fail closed | `src/installer/__tests__/manager.test.ts` |

**integration: Installed dev predecessor upgrades and explicitly retries with representative state**

| Result | Test | File |
| :--- | :--- | :--- |
| pass | Installed dev predecessor upgrades and explicitly retries with representative state | `src/installer/__tests__/installed-migration.test.ts` |

**smoke: Fresh installed terminal completes readiness and launches the TUI after lock release**

| Result | Test | File |
| :--- | :--- | :--- |
| pass | Fresh installed terminal completes readiness and launches the TUI after lock release | `src/installer/__tests__/installed-migration.test.ts` |
| pass | ordinary manager executable rejects forged install and terminal entry rejects redirected streams | `src/installer/__tests__/manager.test.ts` |

**Files run**

| File | Exit code | Titles | Time | Note |
| :--- | :--- | :--- | :--- | :--- |
| `src/installer/__tests__/installed-migration.test.ts` | 0 | 3 | 222.6 s |  |
| `src/installer/__tests__/manager.test.ts` | 0 | 14 | 4.4 s |  |
