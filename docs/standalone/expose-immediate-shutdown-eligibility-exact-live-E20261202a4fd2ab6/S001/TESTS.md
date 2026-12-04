<!-- insrc:artifact TESTS-a4fd2ab613f53dc7-s1 -->

# Tests: a4fd2ab613f53dc7 s1

What the build validation gate ran for each Task of this Story, and what each test case did. The gate runs the tests itself; a result here is never a builder's statement unless it says so. `not found` means no test of that title ran in that file.

**Totals:** 8 pass, 0 fail, 0 skipped, 0 not found; 0 reported by the builder and not run by the gate.

## t1

Run at 2026-12-02T17:58:28.338Z on commit `76204c2c6`. Tests check: **passed**. 2 pass, 0 fail, 0 skipped, 0 not found; 0 reported by the builder and not run by the gate.

**unit: ordinary-lifecycle-status-keeps-identity-reply**

| Result | Test | File |
| :--- | :--- | :--- |
| pass | ordinary-lifecycle-status-keeps-identity-reply | `src/daemon/__tests__/installation-lifecycle.test.ts` |

**unit: opt-in-status-proves-only-exact-supported-graceful-drain**

| Result | Test | File |
| :--- | :--- | :--- |
| pass | opt-in-status-proves-only-exact-supported-graceful-drain | `src/daemon/__tests__/installation-lifecycle.test.ts` |

**Files run**

| File | Exit code | Titles | Time | Note |
| :--- | :--- | :--- | :--- | :--- |
| `src/daemon/__tests__/installation-lifecycle.test.ts` | 0 | 8 | 2.4 s |  |

## t2

Run at 2026-12-02T18:03:21.128Z on commit `d9477483e`. Tests check: **passed**. 3 pass, 0 fail, 0 skipped, 0 not found; 0 reported by the builder and not run by the gate.

**integration: eligibility-probe-never-dispatches-a-shutdown**

| Result | Test | File |
| :--- | :--- | :--- |
| pass | eligibility-probe-never-dispatches-a-shutdown | `src/installer/__tests__/operation-control.test.ts` |

**integration: live-manager-eligibility-requires-graceful-ack-and-daemon-proof**

| Result | Test | File |
| :--- | :--- | :--- |
| pass | live-manager-eligibility-requires-graceful-ack-and-daemon-proof | `src/installer/__tests__/operation-control.test.ts` |

**integration: inspection-cancellation-closes-only-the-proof-query**

| Result | Test | File |
| :--- | :--- | :--- |
| pass | inspection-cancellation-closes-only-the-proof-query | `src/installer/__tests__/operation-control.test.ts` |

**Files run**

| File | Exit code | Titles | Time | Note |
| :--- | :--- | :--- | :--- | :--- |
| `src/installer/__tests__/operation-control.test.ts` | 0 | 5 | 5.2 s |  |

## t3

Run at 2026-12-02T18:14:45.331Z on commit `f32bd8786`. Tests check: **passed**. 3 pass, 0 fail, 0 skipped, 0 not found; 0 reported by the builder and not run by the gate.

**integration: canonical-discovery-publishes-exact-live-drain-only**

| Result | Test | File |
| :--- | :--- | :--- |
| pass | canonical-discovery-publishes-exact-live-drain-only | `src/installer/__tests__/canonical-installer-discovery.test.ts` |

**integration: older-and-unsupported-peers-preserve-graceful-progress**

| Result | Test | File |
| :--- | :--- | :--- |
| pass | older-and-unsupported-peers-preserve-graceful-progress | `src/installer/__tests__/canonical-installer-discovery.test.ts` |

**integration: stale-owner-or-instance-withholds-eligibility**

| Result | Test | File |
| :--- | :--- | :--- |
| pass | stale-owner-or-instance-withholds-eligibility | `src/installer/__tests__/canonical-installer-discovery.test.ts` |

**Files run**

| File | Exit code | Titles | Time | Note |
| :--- | :--- | :--- | :--- | :--- |
| `src/installer/__tests__/canonical-installer-discovery.test.ts` | 0 | 7 | 200.4 s |  |
