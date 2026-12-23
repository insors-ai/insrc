<!-- insrc:artifact TESTS-40446ed6c53a56e3-s1 -->

# Tests: 40446ed6c53a56e3 s1

What the build validation gate ran for each Task of this Story, and what each test case did. The gate runs the tests itself; a result here is never a builder's statement unless it says so. `not found` means no test of that title ran in that file.

**Totals:** 16 pass, 0 fail, 0 skipped, 0 not found; 2 reported by the builder and not run by the gate.

## s1

Run at 2026-12-22T17:15:30.220Z on commit `fe8809880`. Tests check: **passed**. 0 pass, 0 fail, 0 skipped, 0 not found; 0 reported by the builder and not run by the gate.

**scripts/__tests__/installer-exact-manual-qualification.test.ts**

Run by file: the build commit touched this test file.

| Result | File | Titles |
| :--- | :--- | :--- |
| pass | `scripts/__tests__/installer-exact-manual-qualification.test.ts` | 7 |

**scripts/__tests__/installer-qualification-cycle.test.ts**

Run by file: the build commit touched this test file.

| Result | File | Titles |
| :--- | :--- | :--- |
| pass | `scripts/__tests__/installer-qualification-cycle.test.ts` | 53 |

**src/installer/__tests__/lifetime-receipts.test.ts**

Run by file: the build commit touched this test file.

| Result | File | Titles |
| :--- | :--- | :--- |
| pass | `src/installer/__tests__/lifetime-receipts.test.ts` | 3 |

**src/installer/__tests__/ollama-production-worker.test.ts**

Run by file: the build commit touched this test file.

| Result | File | Titles |
| :--- | :--- | :--- |
| pass | `src/installer/__tests__/ollama-production-worker.test.ts` | 3 |

**Files run**

| File | Exit code | Titles | Time | Note |
| :--- | :--- | :--- | :--- | :--- |
| `scripts/__tests__/installer-exact-manual-qualification.test.ts` | 0 | 7 | 4.3 s |  |
| `scripts/__tests__/installer-qualification-cycle.test.ts` | 0 | 53 | 8.4 s |  |
| `src/installer/__tests__/lifetime-receipts.test.ts` | 0 | 3 | 0.5 s |  |
| `src/installer/__tests__/ollama-production-worker.test.ts` | 0 | 3 | 149.8 s |  |

## t1

Run at 2026-12-22T17:56:42.036Z on commit `e48821c11`. Tests check: **passed**. 15 pass, 0 fail, 0 skipped, 0 not found; 0 reported by the builder and not run by the gate.

**unit: scripts/__tests__/installer-qualification-cycle.test.ts: interrupted retirement resumes in place and preserves modified remaining files and unresolved legacy staging**

| Result | Test | File |
| :--- | :--- | :--- |
| pass | retained native outcomes resume interrupted retirement without running the phase again | `scripts/__tests__/installer-qualification-cycle.test.ts` |
| pass | interrupted retirement preserves a modified single-link file with its original size and mtime | `scripts/__tests__/installer-qualification-cycle.test.ts` |
| pass | retirement preserves unresolved legacy staging when its directory timestamp advances | `scripts/__tests__/installer-qualification-cycle.test.ts` |
| pass | interrupted retirement preserves a changed hard link after its sibling was removed | `scripts/__tests__/installer-qualification-cycle.test.ts` |
| pass | direct retirement rechecks a nested entry at its original path before unlink | `scripts/__tests__/installer-qualification-cycle.test.ts` |

**integration: scripts/__tests__/installer-qualification-cycle.test.ts: completed native phases retire read-only generated files before the next phase and preserve evidence**

| Result | Test | File |
| :--- | :--- | :--- |
| pass | completed native phases retire read-only generated files before the next phase and preserve evidence | `scripts/__tests__/installer-qualification-cycle.test.ts` |

**integration: scripts/__tests__/installer-qualification-cycle.test.ts: retirement reclaims rotated Ollama logs only when they match the closed worker receipt**

| Result | Test | File |
| :--- | :--- | :--- |
| pass | retirement reclaims rotated Ollama logs only when they match the closed worker receipt | `scripts/__tests__/installer-qualification-cycle.test.ts` |
| pass | retirement preserves a new Ollama log whose identity is not bound to the worker after rotation | `scripts/__tests__/installer-qualification-cycle.test.ts` |

**integration: scripts/__tests__/installer-qualification-cycle.test.ts: native retirement preserves a workspace with unconfirmed owners, changed evidence or a replaced directory**

| Result | Test | File |
| :--- | :--- | :--- |
| pass | native retirement preserves a workspace with unconfirmed owners, changed evidence or a replaced directory | `scripts/__tests__/installer-qualification-cycle.test.ts` |
| pass | directory-handle disposal keeps both a moved workspace and its replacement intact | `scripts/__tests__/installer-qualification-cycle.test.ts` |
| pass | cleanup stops before using staging or a nested directory moved after opening | `scripts/__tests__/installer-qualification-cycle.test.ts` |
| pass | retirement preserves an exact candidate artifact in the workspace even when its candidate root is outside | `scripts/__tests__/installer-qualification-cycle.test.ts` |
| pass | workspace disposal leaves a foreign-owned leaf intact | `scripts/__tests__/installer-qualification-cycle.test.ts` |
| pass | in-place retirement rejects a late same-device mount with the original directory inode | `scripts/__tests__/installer-qualification-cycle.test.ts` |

**integration: src/installer/__tests__/ollama-production-worker.test.ts: production-worker-dispatch-argv-path-and-sanitized-environment-with-seeded-sentinels**

| Result | Test | File |
| :--- | :--- | :--- |
| pass | production-worker-dispatch-argv-path-and-sanitized-environment-with-seeded-sentinels | `src/installer/__tests__/ollama-production-worker.test.ts` |

**Files run**

| File | Exit code | Titles | Time | Note |
| :--- | :--- | :--- | :--- | :--- |
| `scripts/__tests__/installer-qualification-cycle.test.ts` | 0 | 55 | 8.2 s |  |
| `src/installer/__tests__/ollama-production-worker.test.ts` | 0 | 3 | 135 s |  |

## t2

Run at 2026-12-22T20:02:20.077Z on commit `2db68e5fc`. Tests check: **passed**. 1 pass, 0 fail, 0 skipped, 0 not found; 2 reported by the builder and not run by the gate.

**live: macOS UTM sealed-candidate native phase and post-close workspace retirement**

Reported by the builder, not run by the gate: **pass**. Evidence: docs/standalone/reclaim-disposable-installer-qualification-files-after-E2026122240446ed6/S001/evidence/fresh-native-retirement.md#macos-utm

**live: Linux OrbStack sealed-candidate native phase and post-close workspace retirement**

Reported by the builder, not run by the gate: **pass**. Evidence: docs/standalone/reclaim-disposable-installer-qualification-files-after-E2026122240446ed6/S001/evidence/fresh-native-retirement.md#linux-orbstack

**integration: scripts/__tests__/installer-qualification-cycle.test.ts: an older exact guest phase cannot advance with unverified files in its workspace**

| Result | Test | File |
| :--- | :--- | :--- |
| pass | an older exact guest phase cannot advance with unverified files in its workspace | `scripts/__tests__/installer-qualification-cycle.test.ts` |

**Files run**

| File | Exit code | Titles | Time | Note |
| :--- | :--- | :--- | :--- | :--- |
| `scripts/__tests__/installer-qualification-cycle.test.ts` | 0 | 55 | 9.4 s |  |
