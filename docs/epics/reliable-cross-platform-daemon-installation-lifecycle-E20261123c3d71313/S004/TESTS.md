<!-- insrc:artifact TESTS-c3d71313f34bce71-s4 -->

# Tests: c3d71313f34bce71 s4

What the build validation gate ran for each Task of this Story, and what each test case did. The gate runs the tests itself; a result here is never a builder's statement unless it says so. `not found` means no test of that title ran in that file.

**Totals:** 15 pass, 0 fail, 0 skipped, 0 not found; 0 reported by the builder and not run by the gate.

## t3

Run at 2026-12-01T10:17:28.497Z on commit `6e63b8851`. Tests check: **passed**. 15 pass, 0 fail, 0 skipped, 0 not found; 0 reported by the builder and not run by the gate.

**unit: missing-runtime-store-resolver-fails-before-launch**

| Result | Test | File |
| :--- | :--- | :--- |
| pass | installed daemon preflights its exact home and runtime, then obtains a live store grant before importing the application | `src/daemon/__tests__/managed-boot.test.ts` |

**integration: startup guard and exclusive data lease**

| Result | Test | File |
| :--- | :--- | :--- |
| pass | installed daemon preflights its exact home and runtime, then obtains a live store grant before importing the application | `src/daemon/__tests__/managed-boot.test.ts` |
| pass | daemon data lease excludes separate processes survives GC and releases only on owner exit | `src/installer/__tests__/daemon-data-lease.test.ts` |

**integration: Candidate live after manager death denies competing store ownership; only admitted activating boot proceeds.**

| Result | Test | File |
| :--- | :--- | :--- |
| pass | installed daemon preflights its exact home and runtime, then obtains a live store grant before importing the application | `src/daemon/__tests__/managed-boot.test.ts` |
| pass | final admitted child survives manager loss without inheriting its controller lock | `src/installer/__tests__/live-admission.test.ts` |

**integration: thin-entry-guard-runs-before-path-capture-db-imports-and-live-store-declaration**

| Result | Test | File |
| :--- | :--- | :--- |
| pass | installed daemon preflights its exact home and runtime, then obtains a live store grant before importing the application | `src/daemon/__tests__/managed-boot.test.ts` |

**integration: exclusive-data-lease-held-until-all-store-workers-close-or-actual-exit**

| Result | Test | File |
| :--- | :--- | :--- |
| pass | daemon data lease waits for every store and worker closure and coalesces disposal | `src/installer/__tests__/daemon-data-lease.test.ts` |
| pass | unconfirmed store closure retains original lease and rejects competing startup | `src/installer/__tests__/daemon-data-lease.test.ts` |

**integration: delayed-child-revalidates-live-admission-before-spawn-lease-and-store-open**

| Result | Test | File |
| :--- | :--- | :--- |
| pass | installed daemon preflights its exact home and runtime, then obtains a live store grant before importing the application | `src/daemon/__tests__/managed-boot.test.ts` |
| pass | delayed spawn and pre-lease actors cannot launch from durable admission after manager exit | `src/installer/__tests__/live-admission.test.ts` |

**integration: owner-loss-before-final-grant-denies-start-owner-loss-after-grant-retains-single-owner**

| Result | Test | File |
| :--- | :--- | :--- |
| pass | manager loss after lease but before final grant denies stores and releases only at child exit | `src/installer/__tests__/live-admission.test.ts` |
| pass | final admitted child survives manager loss without inheriting its controller lock | `src/installer/__tests__/live-admission.test.ts` |

**integration: receipt-selected-private-runtime-and-bound-ready-evidence-no-path-tools-node-or-sync-build**

| Result | Test | File |
| :--- | :--- | :--- |
| pass | installed daemon preflights its exact home and runtime, then obtains a live store grant before importing the application | `src/daemon/__tests__/managed-boot.test.ts` |

**integration: Surrounding regression selector: src/daemon/__tests__/lifecycle-wiring.test.ts**

| Result | Test | File |
| :--- | :--- | :--- |
| pass | the daemon approve handler and review-decision step use the repository's durable LifecycleService, refuse a head ahead of its log, use the request's person actor or insrc:approval, and a repository whose registry entry cannot be created is refused | `src/daemon/__tests__/lifecycle-wiring.test.ts` |

**integration: Surrounding regression selector: src/daemon/__tests__/lifecycle-adopt-wiring.test.ts**

| Result | Test | File |
| :--- | :--- | :--- |
| pass | an approved artifact redrafted by a raw content write is approved again through the daemon approve handler | `src/daemon/__tests__/lifecycle-adopt-wiring.test.ts` |

**Files run**

| File | Exit code | Titles | Time | Note |
| :--- | :--- | :--- | :--- | :--- |
| `src/daemon/__tests__/lifecycle-adopt-wiring.test.ts` | 0 | 3 | 0.8 s |  |
| `src/daemon/__tests__/lifecycle-wiring.test.ts` | 0 | 2 | 0.5 s |  |
| `src/daemon/__tests__/managed-boot.test.ts` | 0 | 1 | 55.8 s |  |
| `src/installer/__tests__/daemon-data-lease.test.ts` | 0 | 4 | 2 s |  |
| `src/installer/__tests__/live-admission.test.ts` | 0 | 7 | 5.5 s |  |
