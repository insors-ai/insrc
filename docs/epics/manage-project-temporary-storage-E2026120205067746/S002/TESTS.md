<!-- insrc:artifact TESTS-05067746c91deddd-s2 -->

# Tests: 05067746c91deddd s2

What the build validation gate ran for each Task of this Story, and what each test case did. The gate runs the tests itself; a result here is never a builder's statement unless it says so. `not found` means no test of that title ran in that file.

**Totals:** 37 pass, 0 fail, 0 skipped, 0 not found; 0 reported by the builder and not run by the gate.

## t1

Run at 2026-12-02T18:33:45.511Z on commit `4a97ccc1a`. Tests check: **passed**. 3 pass, 0 fail, 0 skipped, 0 not found; 0 reported by the builder and not run by the gate.

**unit: Threshold and class policy**

| Result | Test | File |
| :--- | :--- | :--- |
| pass | sweep defaults are configurable and exactly 85 percent is normal | `src/daemon/__tests__/managed-temp-policy.test.ts` |

**integration: Confirmed orphan anchor, interval boundary, and registered normal-only policy.**

| Result | Test | File |
| :--- | :--- | :--- |
| pass | a valid starting sample precedes inactivity refresh and normal mode only selects eligible registered entries | `src/daemon/__tests__/managed-temp-policy.test.ts` |

**integration: Registered retention survives reboot and requires a full proven current-boot interval.**

| Result | Test | File |
| :--- | :--- | :--- |
| pass | released retention across a reboot starts a fresh proven interval while preserving completion evidence | `src/daemon/__tests__/managed-temp-policy.test.ts` |

**Files run**

| File | Exit code | Titles | Time | Note |
| :--- | :--- | :--- | :--- | :--- |
| `src/daemon/__tests__/managed-temp-policy.test.ts` | 0 | 3 | 0.4 s |  |

## t2

Run at 2026-12-02T19:31:15.926Z on commit `fd21848cc`. Tests check: **passed**. 9 pass, 0 fail, 0 skipped, 0 not found; 0 reported by the builder and not run by the gate.

**unit: Unregistered stability**

| Result | Test | File |
| :--- | :--- | :--- |
| pass | stability requires equivalent complete endpoints and a full comparable day | `src/daemon/__tests__/managed-temp-stability.test.ts` |
| pass | a full checkpoint preserves waiting endpoints until they mature under repeated overflow | `src/daemon/__tests__/managed-temp-stability.test.ts` |
| pass | a repeatedly changing endpoint yields its slot and stays protected across reopen | `src/daemon/__tests__/managed-temp-stability.test.ts` |

**integration: Checkpoint rotation, large subtree progress and descendant change during resumed scans.**

| Result | Test | File |
| :--- | :--- | :--- |
| pass | a restarted checkpoint rotates scopes and a bounded tree exposes independently observed child progress | `src/daemon/__tests__/managed-temp-stability.test.ts` |
| pass | a saturated resumed page is replayed after restart and advances once a child checkpoint fits | `src/daemon/__tests__/managed-temp-stability.test.ts` |
| pass | unqualifiable traversal records report eviction and cannot starve later directories | `src/daemon/__tests__/managed-temp-stability.test.ts` |
| pass | a full active traversal backlog keeps existing progress until a slot completes | `src/daemon/__tests__/managed-temp-stability.test.ts` |
| pass | repeatedly unacknowledged traversal becomes a persisted diagnostic | `src/daemon/__tests__/managed-temp-stability.test.ts` |
| pass | a descendant change invalidates a complete checkpoint even when the subtree root identity is stable | `src/daemon/__tests__/managed-temp-stability.test.ts` |

**Files run**

| File | Exit code | Titles | Time | Note |
| :--- | :--- | :--- | :--- | :--- |
| `src/daemon/__tests__/managed-temp-stability.test.ts` | 0 | 9 | 0.5 s |  |

## t3

Run at 2026-12-02T19:46:03.975Z on commit `41d450999`. Tests check: **passed**. 19 pass, 0 fail, 0 skipped, 0 not found; 0 reported by the builder and not run by the gate.

**integration: Lease/pin races**

| Result | Test | File |
| :--- | :--- | :--- |
| pass | a new evidence pin prevents native removal of the older observation | `src/daemon/__tests__/managed-temp-removal.test.ts` |
| pass | recovery rejects a retired journaled claim before native execution after a new pin | `src/daemon/__tests__/managed-temp-removal.test.ts` |
| pass | registration and renewal compete with claims on the same managed target | `src/shared/__tests__/managed-temp-ownership.test.ts` |

**integration: Mount and traversal exclusion**

| Result | Test | File |
| :--- | :--- | :--- |
| pass | native removal rejects a same-device bind mount with its own mount identity | `src/daemon/__tests__/managed-temp-removal.test.ts` |
| pass | the native handoff rejects descendant mutation and scope replacement | `src/daemon/__tests__/managed-temp-removal.test.ts` |
| pass | an unqualified runtime is disabled before a claim or recovery starts | `src/daemon/__tests__/managed-temp-removal.test.ts` |
| pass | symlinks, recorded mount boundaries and replaced roots cannot grant deletion claims | `src/shared/__tests__/managed-temp-ownership.test.ts` |

**integration: No destructive call after conflict; verified handling of root/path changes, same-device mount boundaries and partial deletion.**

| Result | Test | File |
| :--- | :--- | :--- |
| pass | a new evidence pin prevents native removal of the older observation | `src/daemon/__tests__/managed-temp-removal.test.ts` |
| pass | the native handoff rejects descendant mutation and scope replacement | `src/daemon/__tests__/managed-temp-removal.test.ts` |
| pass | native removal rejects a same-device bind mount with its own mount identity | `src/daemon/__tests__/managed-temp-removal.test.ts` |
| pass | restart recovers a staged claim with an exact durable receipt and preserves partial quarantine | `src/daemon/__tests__/managed-temp-removal.test.ts` |
| pass | an unqualified runtime is disabled before a claim or recovery starts | `src/daemon/__tests__/managed-temp-removal.test.ts` |
| pass | recovery rejects a retired journaled claim before native execution after a new pin | `src/daemon/__tests__/managed-temp-removal.test.ts` |

**integration: A stable root with a changed descendant is rejected at native handoff.**

| Result | Test | File |
| :--- | :--- | :--- |
| pass | the native handoff rejects descendant mutation and scope replacement | `src/daemon/__tests__/managed-temp-removal.test.ts` |

**integration: Restart recovers a lost claim result and verifies the exact quarantine and removal receipt.**

| Result | Test | File |
| :--- | :--- | :--- |
| pass | restart recovers a staged claim with an exact durable receipt and preserves partial quarantine | `src/daemon/__tests__/managed-temp-removal.test.ts` |
| pass | a receipt with a changed high bit cannot retire a native removal fence | `src/daemon/__tests__/managed-temp-removal.test.ts` |
| pass | recovery rejects a retired journaled claim before native execution after a new pin | `src/daemon/__tests__/managed-temp-removal.test.ts` |
| pass | a restarted worker discovers a claim after the original worker exits without reporting it | `src/shared/__tests__/managed-temp-ownership.test.ts` |
| pass | an interrupted quarantine retains the fence until exact verified removal | `src/shared/__tests__/managed-temp-ownership.test.ts` |

**Files run**

| File | Exit code | Titles | Time | Note |
| :--- | :--- | :--- | :--- | :--- |
| `src/daemon/__tests__/managed-temp-removal.test.ts` | 0 | 7 | 1.7 s |  |
| `src/shared/__tests__/managed-temp-ownership.test.ts` | 0 | 17 | 1 s |  |

## t4

Run at 2026-12-03T04:40:08.774Z on commit `83f422940`. Tests check: **passed**. 6 pass, 0 fail, 0 skipped, 0 not found; 0 reported by the builder and not run by the gate.

**integration: Interruption and restart**

| Result | Test | File |
| :--- | :--- | :--- |
| pass | a same-process replacement waits for the prior actor and recovers the lost claim result | `src/daemon/__tests__/managed-temp-sweep.test.ts` |
| pass | restart recovers a staged claim with an exact durable receipt and preserves partial quarantine | `src/daemon/__tests__/managed-temp-removal.test.ts` |
| pass | a scoped discovery fault preserves healthy normal cleanup and global binding failure blocks it | `src/daemon/__tests__/managed-temp-sweep.test.ts` |
| pass | unwritable control storage records a blocked attempt before fresh claims | `src/daemon/__tests__/managed-temp-sweep.test.ts` |
| pass | ordinary startup and committed update promotion both start background services after serving | `src/daemon/__tests__/managed-temp-sweep.test.ts` |

**integration: Worker replacement within one PID waits for prior native actor quiescence.**

| Result | Test | File |
| :--- | :--- | :--- |
| pass | a same-process replacement waits for the prior actor and recovers the lost claim result | `src/daemon/__tests__/managed-temp-sweep.test.ts` |

**Files run**

| File | Exit code | Titles | Time | Note |
| :--- | :--- | :--- | :--- | :--- |
| `src/daemon/__tests__/managed-temp-removal.test.ts` | 0 | 7 | 1.9 s |  |
| `src/daemon/__tests__/managed-temp-sweep.test.ts` | 0 | 4 | 1.7 s |  |
