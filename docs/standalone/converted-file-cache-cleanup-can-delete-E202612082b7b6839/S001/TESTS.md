<!-- insrc:artifact TESTS-2b7b6839e62fed75-s1 -->

# Tests: 2b7b6839e62fed75 s1

What the build validation gate ran for each Task of this Story, and what each test case did. The gate runs the tests itself; a result here is never a builder's statement unless it says so. `not found` means no test of that title ran in that file.

**Totals:** 26 pass, 0 fail, 0 skipped, 0 not found; 0 reported by the builder and not run by the gate.

## t1

Run at 2026-12-08T12:11:05.599Z on commit `05f2a60a8`. Tests check: **passed**. 11 pass, 0 fail, 0 skipped, 0 not found; 0 reported by the builder and not run by the gate.

**integration: A copy being read on one worker survives cleanup forced on another, and is removed once the read ends**

| Result | Test | File |
| :--- | :--- | :--- |
| pass | A copy being read on one worker survives cleanup forced on another, and is removed once the read ends | `src/daemon/db/__tests__/converter-cache-threads.test.ts` |

**integration: Terminating a worker that is reading releases its hold and cleanup then removes the copy**

| Result | Test | File |
| :--- | :--- | :--- |
| pass | Terminating a worker that is reading releases its hold and cleanup then removes the copy | `src/daemon/db/__tests__/converter-cache-threads.test.ts` |

**integration: Two workers converting the same source at once get the same valid copy**

| Result | Test | File |
| :--- | :--- | :--- |
| pass | Two workers converting the same source at once get the same valid copy | `src/daemon/db/__tests__/converter-cache-threads.test.ts` |

**unit: clearConnectionCache refuses while a read is running**

| Result | Test | File |
| :--- | :--- | :--- |
| pass | clearConnectionCache refuses while a read is running | `src/daemon/db/__tests__/converter-cache-threads.test.ts` |
| pass | CM-S1-I: all saved cache identity components isolate destinations sidecars inflight work and exact-owned cleanup | `src/daemon/db/__tests__/saved-cache-identity.test.ts` |
| pass | CM-S1-I: unchanged size and mtime cannot reuse stale contents and corrupt derived output is rebuilt without changing source | `src/daemon/db/__tests__/saved-cache-identity.test.ts` |
| pass | CM-S1-I: same-identity conversions join while separate roots proceed and source changes discard all staged output | `src/daemon/db/__tests__/saved-cache-identity.test.ts` |

**unit: Cleanup requested from inside a read does not fail and runs after it ends**

| Result | Test | File |
| :--- | :--- | :--- |
| pass | Cleanup requested from inside a read does not fail and runs after it ends | `src/daemon/db/__tests__/converter-cache-threads.test.ts` |
| pass | CM-S1-I: cache maintenance evicts only unpinned derived generations and leaves source bytes intact | `src/daemon/db/__tests__/saved-cache-identity.test.ts` |
| pass | CM-S1-T: saved file-driver roots contents revisions and converter options return correct complete rows | `src/daemon/db/__tests__/saved-cache-identity.test.ts` |
| pass | CM-S1-T: directory saved reads include only current sources and current XLSX sheets across content generations | `src/daemon/db/__tests__/saved-cache-identity.test.ts` |

**Files run**

| File | Exit code | Titles | Time | Note |
| :--- | :--- | :--- | :--- | :--- |
| `src/daemon/db/__tests__/converter-cache-threads.test.ts` | 0 | 5 | 1.4 s |  |
| `src/daemon/db/__tests__/saved-cache-identity.test.ts` | 0 | 6 | 1.5 s |  |

## t2

Run at 2026-12-08T14:26:27.991Z on commit `3a6085c47`. Tests check: **passed**. 15 pass, 0 fail, 0 skipped, 0 not found; 0 reported by the builder and not run by the gate.

**integration: A converted-file query on a real driver in one worker returns every row while another worker forces cleanup**

| Result | Test | File |
| :--- | :--- | :--- |
| pass | A converted-file query on a real driver in one worker returns every row while another worker forces cleanup | `src/daemon/db/__tests__/converter-cache-threads.test.ts` |

**unit: Every converted-file operation of the driver reads inside a cache read and holds no lease afterwards**

| Result | Test | File |
| :--- | :--- | :--- |
| pass | Every converted-file operation of the driver reads inside a cache read and holds no lease afterwards | `src/daemon/db/__tests__/converter-cache-threads.test.ts` |

**unit: The existing saved-cache and converted-driver tests pass unchanged**

| Result | Test | File |
| :--- | :--- | :--- |
| pass | CM-S1-I: all saved cache identity components isolate destinations sidecars inflight work and exact-owned cleanup | `src/daemon/db/__tests__/saved-cache-identity.test.ts` |
| pass | CM-S1-I: unchanged size and mtime cannot reuse stale contents and corrupt derived output is rebuilt without changing source | `src/daemon/db/__tests__/saved-cache-identity.test.ts` |
| pass | CM-S1-I: same-identity conversions join while separate roots proceed and source changes discard all staged output | `src/daemon/db/__tests__/saved-cache-identity.test.ts` |
| pass | CM-S1-T: saved file-driver roots contents revisions and converter options return correct complete rows | `src/daemon/db/__tests__/saved-cache-identity.test.ts` |
| pass | CM-S1-I: cache maintenance evicts only unpinned derived generations and leaves source bytes intact | `src/daemon/db/__tests__/saved-cache-identity.test.ts` |
| pass | CM-S1-T: directory saved reads include only current sources and current XLSX sheets across content generations | `src/daemon/db/__tests__/saved-cache-identity.test.ts` |
| pass | describe + sample + aggregate | `src/daemon/db/__tests__/duckdb-converted-driver.test.ts` |
| pass | cache hit on re-open (sidecar valid) | `src/daemon/db/__tests__/duckdb-converted-driver.test.ts` |
| pass | describe + aggregate | `src/daemon/db/__tests__/duckdb-converted-driver.test.ts` |
| pass | aggregate over single-sheet workbook | `src/daemon/db/__tests__/duckdb-converted-driver.test.ts` |
| pass | honors target -> per-sheet selection | `src/daemon/db/__tests__/duckdb-converted-driver.test.ts` |
| pass | aggregates across multiple bson files in a directory | `src/daemon/db/__tests__/duckdb-converted-driver.test.ts` |

**unit: The module-state inventory reports nothing for the converter cache or the file driver**

| Result | Test | File |
| :--- | :--- | :--- |
| pass | The module-state inventory reports nothing for the converter cache or the file driver | `src/daemon/db/__tests__/converter-cache-threads.test.ts` |

**Files run**

| File | Exit code | Titles | Time | Note |
| :--- | :--- | :--- | :--- | :--- |
| `src/daemon/db/__tests__/converter-cache-threads.test.ts` | 0 | 8 | 5.4 s |  |
| `src/daemon/db/__tests__/duckdb-converted-driver.test.ts` | 0 | 12 | 1.1 s |  |
| `src/daemon/db/__tests__/saved-cache-identity.test.ts` | 0 | 6 | 1.6 s |  |
