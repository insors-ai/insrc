<!-- insrc:artifact TESTS-70a5cdf485d5d5d1-s1 -->

# Tests: 70a5cdf485d5d5d1 s1

What the build validation gate ran for each Task of this Story, and what each test case did. The gate runs the tests itself; a result here is never a builder's statement unless it says so. `not found` means no test of that title ran in that file.

**Totals:** 29 pass, 0 fail, 0 skipped, 0 not found; 0 reported by the builder and not run by the gate.

## t1

Run at 2026-12-02T15:08:18.887Z on commit `8cf57b432`. Tests check: **passed**. 2 pass, 0 fail, 0 skipped, 0 not found; 0 reported by the builder and not run by the gate.

**unit: Omitted claim and launch metadata blocks mutation and deletion claims**

| Result | Test | File |
| :--- | :--- | :--- |
| pass | omitted claim or launch metadata keeps both legacy and current scopes uncertain | `src/shared/__tests__/managed-temp-ownership.test.ts` |

**unit: Only complete legacy records migrate under the scope guard**

| Result | Test | File |
| :--- | :--- | :--- |
| pass | a complete legacy scope migrates once with its claim and unresolved launch intact | `src/shared/__tests__/managed-temp-ownership.test.ts` |

**Files run**

| File | Exit code | Titles | Time | Note |
| :--- | :--- | :--- | :--- | :--- |
| `src/shared/__tests__/managed-temp-ownership.test.ts` | 0 | 14 | 0.9 s |  |

## t2

Run at 2026-12-02T15:11:54.512Z on commit `5b99f177f`. Tests check: **passed**. 2 pass, 0 fail, 0 skipped, 0 not found; 0 reported by the builder and not run by the gate.

**integration: Restart discovers a durable claim with no returned ID**

| Result | Test | File |
| :--- | :--- | :--- |
| pass | a restarted worker discovers a claim after the original worker exits without reporting it | `src/shared/__tests__/managed-temp-ownership.test.ts` |

**integration: Original absence after interrupted quarantine preserves the claim**

| Result | Test | File |
| :--- | :--- | :--- |
| pass | an interrupted quarantine retains the fence until exact verified removal | `src/shared/__tests__/managed-temp-ownership.test.ts` |

**Files run**

| File | Exit code | Titles | Time | Note |
| :--- | :--- | :--- | :--- | :--- |
| `src/shared/__tests__/managed-temp-ownership.test.ts` | 0 | 15 | 0.9 s |  |

## t3

Run at 2026-12-02T15:21:08.308Z on commit `9a13c28d8`. Tests check: **passed**. 4 pass, 0 fail, 0 skipped, 0 not found; 0 reported by the builder and not run by the gate.

**integration: Premature, repeated and wrong-scope arm cannot start another command**

| Result | Test | File |
| :--- | :--- | :--- |
| pass | native exec requires an exact durable arm even after the gate receives GO | `src/shared/__tests__/managed-temp-launch.test.ts` |
| pass | arming rejects a bound monitor from another scope and refuses a second grant | `src/shared/__tests__/managed-temp-launch.test.ts` |

**integration: Native exec requires the exact durable arm**

| Result | Test | File |
| :--- | :--- | :--- |
| pass | native exec requires an exact durable arm even after the gate receives GO | `src/shared/__tests__/managed-temp-launch.test.ts` |
| pass | a prepared launch runs once and refuses a reservation from a different scope | `src/shared/__tests__/managed-temp-launch.test.ts` |

**Files run**

| File | Exit code | Titles | Time | Note |
| :--- | :--- | :--- | :--- | :--- |
| `src/shared/__tests__/managed-temp-launch.test.ts` | 0 | 7 | 2.7 s |  |

## t4

Run at 2026-12-02T15:23:08.915Z on commit `8813a0d5b`. Tests check: **passed**. 5 pass, 0 fail, 0 skipped, 0 not found; 0 reported by the builder and not run by the gate.

**integration: Restart discovers and settles verified never-started or drained launches**

| Result | Test | File |
| :--- | :--- | :--- |
| pass | restart discovers and settles a never-started reservation with no returned identifier | `src/shared/__tests__/managed-temp-launch.test.ts` |
| pass | EOF after native readiness and before borrower binding prevents the real command from executing | `src/shared/__tests__/managed-temp-launch.test.ts` |
| pass | restart discovers a crashed launch and reconciles its native descendant drain receipt | `src/shared/__tests__/managed-temp-launch.test.ts` |
| pass | legacy launch state without a verified borrower stays protected on restart | `src/shared/__tests__/managed-temp-launch.test.ts` |

**integration: Missing or mismatched receipt keeps an armed launch protected**

| Result | Test | File |
| :--- | :--- | :--- |
| pass | restart preserves an armed launch with missing or mismatched drain proof | `src/shared/__tests__/managed-temp-launch.test.ts` |

**Files run**

| File | Exit code | Titles | Time | Note |
| :--- | :--- | :--- | :--- | :--- |
| `src/shared/__tests__/managed-temp-launch.test.ts` | 0 | 9 | 3.5 s |  |

## t5

Run at 2026-12-02T15:29:12.956Z on commit `8e1bbe1fa`. Tests check: **passed**. 3 pass, 0 fail, 0 skipped, 0 not found; 0 reported by the builder and not run by the gate.

**integration: MCP allocate, prepare, launch, drain and release uses one authenticated actor**

| Result | Test | File |
| :--- | :--- | :--- |
| pass | managed temp MCP and Unix IPC verify repository and kernel-owned lease scope | `src/mcp/__tests__/managed-temp-ipc.test.ts` |
| pass | MCP tool surface matches the recorded names, descriptions and input schemas | `src/mcp/__tests__/forward-step.test.ts` |

**integration: Unavailable launch host and mismatched peer or checkout deny execution**

| Result | Test | File |
| :--- | :--- | :--- |
| pass | managed temp MCP and Unix IPC verify repository and kernel-owned lease scope | `src/mcp/__tests__/managed-temp-ipc.test.ts` |

**Files run**

| File | Exit code | Titles | Time | Note |
| :--- | :--- | :--- | :--- | :--- |
| `src/mcp/__tests__/forward-step.test.ts` | 0 | 6 | 2.1 s |  |
| `src/mcp/__tests__/managed-temp-ipc.test.ts` | 0 | 1 | 10.7 s |  |

## t6

Run at 2026-12-02T15:44:50.741Z on commit `8d68fb840`. Tests check: **passed**. 3 pass, 0 fail, 0 skipped, 0 not found; 0 reported by the builder and not run by the gate.

**integration: Existing 0775 parent upgrades through explicit provisioning with files intact**

| Result | Test | File |
| :--- | :--- | :--- |
| pass | explicit provisioning upgrades a shared-write parent and preserves existing files | `src/shared/__tests__/managed-temp-authority.test.ts` |

**integration: Launch readiness distinguishes a missing supervisor, unsupported protocol and an operational launch path**

| Result | Test | File |
| :--- | :--- | :--- |
| pass | managed temp MCP and Unix IPC verify repository and kernel-owned lease scope | `src/mcp/__tests__/managed-temp-ipc.test.ts` |
| pass | MCP tool surface matches the recorded names, descriptions and input schemas | `src/mcp/__tests__/forward-step.test.ts` |

**Files run**

| File | Exit code | Titles | Time | Note |
| :--- | :--- | :--- | :--- | :--- |
| `src/mcp/__tests__/forward-step.test.ts` | 0 | 6 | 2.4 s |  |
| `src/mcp/__tests__/managed-temp-ipc.test.ts` | 0 | 1 | 15 s |  |
| `src/shared/__tests__/managed-temp-authority.test.ts` | 0 | 9 | 10.6 s |  |

## t7

Run at 2026-12-02T15:48:20.097Z on commit `98dbb0cbf`. Tests check: **passed**. 3 pass, 0 fail, 0 skipped, 0 not found; 0 reported by the builder and not run by the gate.

**unit: Released and orphaned entries wait a provable full interval across boot changes**

| Result | Test | File |
| :--- | :--- | :--- |
| pass | released and orphaned entries wait a complete proven interval after a boot change | `src/shared/__tests__/managed-temp-ownership.test.ts` |

**unit: A corrupt scope is reported while healthy scopes remain discoverable**

| Result | Test | File |
| :--- | :--- | :--- |
| pass | a corrupt scope is reported without hiding a healthy scope or weakening its own protection | `src/shared/__tests__/managed-temp-ownership.test.ts` |
| pass | cleanup distinguishes registered and unregistered paths and rejects stale registration or renewal revisions | `src/shared/__tests__/managed-temp-ownership.test.ts` |

**Files run**

| File | Exit code | Titles | Time | Note |
| :--- | :--- | :--- | :--- | :--- |
| `src/shared/__tests__/managed-temp-ownership.test.ts` | 0 | 17 | 1 s |  |

## t8

Run at 2026-12-02T15:52:22.976Z on commit `1176b5224`. Tests check: **passed**. 7 pass, 0 fail, 0 skipped, 0 not found; 0 reported by the builder and not run by the gate.

**integration: MCP allocate, prepare, launch, drain and release uses one authenticated actor**

| Result | Test | File |
| :--- | :--- | :--- |
| pass | managed temp MCP and Unix IPC verify repository and kernel-owned lease scope | `src/mcp/__tests__/managed-temp-ipc.test.ts` |

**integration: Restart discovers a durable claim with no returned ID**

| Result | Test | File |
| :--- | :--- | :--- |
| pass | separate producer and sweeper processes preserve hold and claim order across restart | `src/shared/__tests__/managed-temp-qualification.test.ts` |
| pass | a restarted worker discovers a claim after the original worker exits without reporting it | `src/shared/__tests__/managed-temp-ownership.test.ts` |

**integration: Independent worker and producer fixtures preserve evidence across drain and separate storage failures**

| Result | Test | File |
| :--- | :--- | :--- |
| pass | separate producer and sweeper processes preserve hold and claim order across restart | `src/shared/__tests__/managed-temp-qualification.test.ts` |
| pass | separate payload and authority exhaustion preserve the existing target and durable fences | `src/shared/__tests__/managed-temp-qualification.test.ts` |
| pass | restart discovers a crashed launch and reconciles its native descendant drain receipt | `src/shared/__tests__/managed-temp-launch.test.ts` |
| pass | an interrupted quarantine retains the fence until exact verified removal | `src/shared/__tests__/managed-temp-ownership.test.ts` |

**Files run**

| File | Exit code | Titles | Time | Note |
| :--- | :--- | :--- | :--- | :--- |
| `src/mcp/__tests__/managed-temp-ipc.test.ts` | 0 | 1 | 14.9 s |  |
| `src/shared/__tests__/managed-temp-launch.test.ts` | 0 | 9 | 3.6 s |  |
| `src/shared/__tests__/managed-temp-ownership.test.ts` | 0 | 17 | 1 s |  |
| `src/shared/__tests__/managed-temp-qualification.test.ts` | 0 | 3 | 1 s |  |
