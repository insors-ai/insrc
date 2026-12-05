<!-- insrc:artifact TESTS-ed2fcb00f4ba0ee8-s1 -->

# Tests: ed2fcb00f4ba0ee8 s1

What the build validation gate ran for each Task of this Story, and what each test case did. The gate runs the tests itself; a result here is never a builder's statement unless it says so. `not found` means no test of that title ran in that file.

**Totals:** 27 pass, 0 fail, 0 skipped, 0 not found; 0 reported by the builder and not run by the gate.

## t1

Run at 2026-12-04T15:49:18.055Z on commit `e7bb909f9`. Tests check: **passed**. 6 pass, 0 fail, 0 skipped, 0 not found; 0 reported by the builder and not run by the gate.

**integration: Held-handle namespace move and substitution are blocked by a qualified mutation domain**

| Result | Test | File |
| :--- | :--- | :--- |
| pass | the ext4 broker protects held handles and recovers guarded removal after broker death | `src/daemon/__tests__/managed-temp-broker-guest.test.ts` |
| pass | the release actor preserves a durable claim and refuses mutation before and after a namespace move | `src/daemon/__tests__/managed-temp-removal.test.ts` |
| pass | an isolated filesystem rejects held-handle moves and writes through a read-only client mount | `src/daemon/__tests__/managed-temp-removal.test.ts` |
| pass | the broker refuses a dedicated mount without a distinct verified writer view | `src/daemon/__tests__/managed-temp-removal.test.ts` |
| pass | native removal rejects a same-device bind mount with its own mount identity | `src/daemon/__tests__/managed-temp-removal.test.ts` |
| pass | restart recovers a staged claim with an exact durable receipt and preserves partial quarantine | `src/daemon/__tests__/managed-temp-removal.test.ts` |

**Files run**

| File | Exit code | Titles | Time | Note |
| :--- | :--- | :--- | :--- | :--- |
| `src/daemon/__tests__/managed-temp-broker-guest.test.ts` | 0 | 1 | 3.9 s |  |
| `src/daemon/__tests__/managed-temp-removal.test.ts` | 0 | 10 | 2.2 s |  |

## t2

Run at 2026-12-04T16:38:15.593Z on commit `61c600d42`. Tests check: **passed**. 3 pass, 0 fail, 0 skipped, 0 not found; 0 reported by the builder and not run by the gate.

**integration: Dedicated ext4 binding survives restart and rejects a substituted volume**

| Result | Test | File |
| :--- | :--- | :--- |
| pass | the authority reopens the bound ext4 volume and refuses substituted volumes and aliases | `src/daemon/__tests__/managed-temp-broker-guest.test.ts` |

**live: Native runtime qualification for exact filesystem and mandatory mutation boundary**

| Result | Test | File |
| :--- | :--- | :--- |
| pass | the authority reopens the bound ext4 volume and refuses substituted volumes and aliases | `src/daemon/__tests__/managed-temp-broker-guest.test.ts` |
| pass | the ext4 broker protects held handles and recovers guarded removal after broker death | `src/daemon/__tests__/managed-temp-broker-guest.test.ts` |

**Files run**

| File | Exit code | Titles | Time | Note |
| :--- | :--- | :--- | :--- | :--- |
| `src/daemon/__tests__/managed-temp-broker-guest.test.ts` | 0 | 2 | 22.4 s |  |

## t3

Run at 2026-12-04T17:25:23.797Z on commit `a68d47aa1`. Tests check: **passed**. 9 pass, 0 fail, 0 skipped, 0 not found; 0 reported by the builder and not run by the gate.

**integration: Large registered tree resumes bounded cleanup under one authority claim**

| Result | Test | File |
| :--- | :--- | :--- |
| pass | the ext4 sweep resumes large registered cleanup under one claim across broker restart | `src/daemon/__tests__/managed-temp-broker-guest.test.ts` |

**integration: Legacy claims, lease and pin races, unchanged age and pressure boundaries**

| Result | Test | File |
| :--- | :--- | :--- |
| pass | the ext4 sweep resumes large registered cleanup under one claim across broker restart | `src/daemon/__tests__/managed-temp-broker-guest.test.ts` |
| pass | a complete legacy scope migrates once with its claim and unresolved launch intact | `src/shared/__tests__/managed-temp-ownership.test.ts` |
| pass | registration and renewal compete with claims on the same managed target | `src/shared/__tests__/managed-temp-ownership.test.ts` |
| pass | a new evidence pin prevents native removal of the older observation | `src/daemon/__tests__/managed-temp-removal.test.ts` |
| pass | sweep defaults are configurable and exactly 85 percent is normal | `src/daemon/__tests__/managed-temp-policy.test.ts` |
| pass | a valid starting sample precedes inactivity refresh and normal mode only selects eligible registered entries | `src/daemon/__tests__/managed-temp-policy.test.ts` |
| pass | stability requires equivalent complete endpoints and a full comparable day | `src/daemon/__tests__/managed-temp-stability.test.ts` |
| pass | an interrupted quarantine retains the fence until exact verified removal | `src/shared/__tests__/managed-temp-ownership.test.ts` |

**Files run**

| File | Exit code | Titles | Time | Note |
| :--- | :--- | :--- | :--- | :--- |
| `src/daemon/__tests__/managed-temp-broker-guest.test.ts` | 0 | 3 | 39.7 s |  |
| `src/daemon/__tests__/managed-temp-policy.test.ts` | 0 | 3 | 0.3 s |  |
| `src/daemon/__tests__/managed-temp-removal.test.ts` | 0 | 10 | 4.3 s |  |
| `src/daemon/__tests__/managed-temp-stability.test.ts` | 0 | 9 | 0.5 s |  |
| `src/shared/__tests__/managed-temp-ownership.test.ts` | 0 | 17 | 0.9 s |  |

## t4

Run at 2026-12-04T17:54:28.050Z on commit `2d32c6586`. Tests check: **passed**. 4 pass, 0 fail, 0 skipped, 0 not found; 0 reported by the builder and not run by the gate.

**integration: Full passes alternate first scope and wide roots resume after restart**

| Result | Test | File |
| :--- | :--- | :--- |
| pass | completed scope passes alternate first priority across authority restart | `src/daemon/__tests__/managed-temp-sweep.test.ts` |
| pass | wide scope pages replay after invalid or unacknowledged cursors and find registered entries after restart | `src/daemon/__tests__/managed-temp-sweep.test.ts` |
| pass | a full pressure checkpoint does not stop registered discovery later in the same page | `src/daemon/__tests__/managed-temp-sweep.test.ts` |
| pass | the authority reopens the bound ext4 volume and refuses substituted volumes and aliases | `src/daemon/__tests__/managed-temp-broker-guest.test.ts` |

**Files run**

| File | Exit code | Titles | Time | Note |
| :--- | :--- | :--- | :--- | :--- |
| `src/daemon/__tests__/managed-temp-broker-guest.test.ts` | 0 | 3 | 43.8 s |  |
| `src/daemon/__tests__/managed-temp-sweep.test.ts` | 0 | 7 | 4.3 s |  |

## t5

Run at 2026-12-04T18:23:38.354Z on commit `c22f5f12c`. Tests check: **passed**. 5 pass, 0 fail, 0 skipped, 0 not found; 0 reported by the builder and not run by the gate.

**integration: Durable settlement retires only its own records and restart retries interrupted retirement**

| Result | Test | File |
| :--- | :--- | :--- |
| pass | settlement and interrupted retirement preserve evidence until a restart can retire exactly that claim | `src/daemon/__tests__/managed-temp-removal.test.ts` |
| pass | bounded retirement pages survive restart and preserve foreign legacy records | `src/daemon/__tests__/managed-temp-removal.test.ts` |
| pass | a replaced recovery file prevents retirement of the entire settled set | `src/daemon/__tests__/managed-temp-removal.test.ts` |
| pass | unchanged settlement retires either verified half of an interrupted native handoff | `src/daemon/__tests__/managed-temp-removal.test.ts` |
| pass | the ext4 sweep resumes large registered cleanup under one claim across broker restart | `src/daemon/__tests__/managed-temp-broker-guest.test.ts` |

**Files run**

| File | Exit code | Titles | Time | Note |
| :--- | :--- | :--- | :--- | :--- |
| `src/daemon/__tests__/managed-temp-broker-guest.test.ts` | 0 | 3 | 47.7 s |  |
| `src/daemon/__tests__/managed-temp-removal.test.ts` | 0 | 14 | 7.1 s |  |
