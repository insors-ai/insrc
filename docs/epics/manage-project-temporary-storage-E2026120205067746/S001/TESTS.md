<!-- insrc:artifact TESTS-05067746c91deddd-s1 -->

# Tests: 05067746c91deddd s1

What the build validation gate ran for each Task of this Story, and what each test case did. The gate runs the tests itself; a result here is never a builder's statement unless it says so. `not found` means no test of that title ran in that file.

**Totals:** 41 pass, 0 fail, 0 skipped, 0 not found; 0 reported by the builder and not run by the gate.

## t1

Run at 2026-12-02T09:34:01.830Z on commit `1bc769cef`. Tests check: **passed**. 11 pass, 0 fail, 0 skipped, 0 not found; 0 reported by the builder and not run by the gate.

**unit: Canonical checkout aliases, nested inputs, worktree separation and full-path hash vectors.**

| Result | Test | File |
| :--- | :--- | :--- |
| pass | resolves full canonical checkout paths and worktrees without creating payload | `src/shared/__tests__/managed-temp-authority.test.ts` |
| pass | daemon, MCP and local clients agree across real worktrees and daemon restart | `src/shared/__tests__/managed-temp-authority.test.ts` |

**integration: Independent local and daemon clients resolve matching roots.**

| Result | Test | File |
| :--- | :--- | :--- |
| pass | independent scoped clients resolve the same canonical project root | `src/shared/__tests__/managed-temp-authority.test.ts` |
| pass | concurrent initializers cannot replace the chosen installation binding | `src/shared/__tests__/managed-temp-authority.test.ts` |
| pass | daemon, MCP and local clients agree across real worktrees and daemon restart | `src/shared/__tests__/managed-temp-authority.test.ts` |

**integration: Daemon, MCP and local authority agree across conflicting startup temp settings and nested child overrides.**

| Result | Test | File |
| :--- | :--- | :--- |
| pass | child temp overrides cannot initialize or change the installed managed base | `src/shared/__tests__/managed-temp-authority.test.ts` |
| pass | daemon, MCP and local clients agree across real worktrees and daemon restart | `src/shared/__tests__/managed-temp-authority.test.ts` |

**integration: Stable daemon scope is internal, separate from checkout keys, and discoverable after restart.**

| Result | Test | File |
| :--- | :--- | :--- |
| pass | daemon scope is stable after reopening and disjoint from checkout hashes | `src/shared/__tests__/managed-temp-authority.test.ts` |
| pass | refuses replaced payload, moved state, non-private and malformed bindings | `src/shared/__tests__/managed-temp-authority.test.ts` |
| pass | refuses to create authority state inside the disposable payload tree | `src/shared/__tests__/managed-temp-authority.test.ts` |
| pass | daemon, MCP and local clients agree across real worktrees and daemon restart | `src/shared/__tests__/managed-temp-authority.test.ts` |

**Files run**

| File | Exit code | Titles | Time | Note |
| :--- | :--- | :--- | :--- | :--- |
| `src/shared/__tests__/managed-temp-authority.test.ts` | 0 | 8 | 10 s |  |

## t2

Run at 2026-12-02T09:42:00.299Z on commit `c3de30407`. Tests check: **passed**. 5 pass, 0 fail, 0 skipped, 0 not found; 0 reported by the builder and not run by the gate.

**unit: Confirmed process exit, PID reuse, unknown liveness and expired live leases.**

| Result | Test | File |
| :--- | :--- | :--- |
| pass | expired and uncertain owners remain protected and PID reuse cannot renew a stale lease | `src/shared/__tests__/managed-temp-ownership.test.ts` |
| pass | duplicate release keeps the first completion and retention class across reopens and clock rollback | `src/shared/__tests__/managed-temp-ownership.test.ts` |

**integration: Interrupted allocation and restart recovery preserve incomplete records.**

| Result | Test | File |
| :--- | :--- | :--- |
| pass | allocation failure after reservation returns no path and leaves a protected record | `src/shared/__tests__/managed-temp-ownership.test.ts` |
| pass | a process exit after creating the payload keeps the pending reservation through restart | `src/shared/__tests__/managed-temp-ownership.test.ts` |
| pass | a missing scope registry does not adopt an existing payload directory | `src/shared/__tests__/managed-temp-ownership.test.ts` |

**Files run**

| File | Exit code | Titles | Time | Note |
| :--- | :--- | :--- | :--- | :--- |
| `src/shared/__tests__/managed-temp-ownership.test.ts` | 0 | 5 | 0.5 s |  |

## t3

Run at 2026-12-02T11:11:44.118Z on commit `5adfe78b7`. Tests check: **passed**. 4 pass, 0 fail, 0 skipped, 0 not found; 0 reported by the builder and not run by the gate.

**integration: Crash before spawn, before bind and after bind with first child or grandchild alive; gate and uncertainty preserve work.**

| Result | Test | File |
| :--- | :--- | :--- |
| pass | a launcher crash before spawn leaves an unbound durable launch reservation | `src/shared/__tests__/managed-temp-launch.test.ts` |
| pass | EOF after native readiness and before borrower binding prevents the real command from executing | `src/shared/__tests__/managed-temp-launch.test.ts` |
| pass | a crashed launcher leaves bound descendants protected until native drain proof is reconciled | `src/shared/__tests__/managed-temp-launch.test.ts` |
| pass | a managed launch can release after verified drain while missing supervision keeps the lease protected | `src/shared/__tests__/managed-temp-launch.test.ts` |

**Files run**

| File | Exit code | Titles | Time | Note |
| :--- | :--- | :--- | :--- | :--- |
| `src/shared/__tests__/managed-temp-launch.test.ts` | 0 | 4 | 1.8 s |  |

## t4

Run at 2026-12-02T11:21:52.005Z on commit `d419b861e`. Tests check: **passed**. 3 pass, 0 fail, 0 skipped, 0 not found; 0 reported by the builder and not run by the gate.

**unit: Release preserves retention class and pins.**

| Result | Test | File |
| :--- | :--- | :--- |
| pass | release preserves durable evidence holds and rejects a stale or unverified retirement | `src/shared/__tests__/managed-temp-ownership.test.ts` |

**integration: Ordinary evidence vs durable pin, authorized retirement and pin races with claims.**

| Result | Test | File |
| :--- | :--- | :--- |
| pass | release preserves durable evidence holds and rejects a stale or unverified retirement | `src/shared/__tests__/managed-temp-ownership.test.ts` |
| pass | evidence holds share the guarded scope revision and reject overlapping cleanup fences | `src/shared/__tests__/managed-temp-ownership.test.ts` |

**Files run**

| File | Exit code | Titles | Time | Note |
| :--- | :--- | :--- | :--- | :--- |
| `src/shared/__tests__/managed-temp-ownership.test.ts` | 0 | 7 | 0.6 s |  |

## t5

Run at 2026-12-02T11:31:52.880Z on commit `7eb8fbac6`. Tests check: **passed**. 6 pass, 0 fail, 0 skipped, 0 not found; 0 reported by the builder and not run by the gate.

**integration: Registration, renewal and pin races against cleanup claims on overlapping paths.**

| Result | Test | File |
| :--- | :--- | :--- |
| pass | evidence holds share the guarded scope revision and reject overlapping cleanup fences | `src/shared/__tests__/managed-temp-ownership.test.ts` |
| pass | cleanup distinguishes registered and unregistered paths and rejects stale registration or renewal revisions | `src/shared/__tests__/managed-temp-ownership.test.ts` |
| pass | registration and renewal compete with claims on the same managed target | `src/shared/__tests__/managed-temp-ownership.test.ts` |

**integration: Symlink, mount and root replacement fail closed.**

| Result | Test | File |
| :--- | :--- | :--- |
| pass | symlinks, recorded mount boundaries and replaced roots cannot grant deletion claims | `src/shared/__tests__/managed-temp-ownership.test.ts` |

**integration: Payload and authority exhaustion, claim conflict and interrupted claim settlement.**

| Result | Test | File |
| :--- | :--- | :--- |
| pass | authority exhaustion blocks a claim while exhausted payload writes leave metadata fencing available | `src/shared/__tests__/managed-temp-ownership.test.ts` |
| pass | a cleanup worker crash preserves its claim until a later worker verifies settlement | `src/shared/__tests__/managed-temp-ownership.test.ts` |

**Files run**

| File | Exit code | Titles | Time | Note |
| :--- | :--- | :--- | :--- | :--- |
| `src/shared/__tests__/managed-temp-ownership.test.ts` | 0 | 12 | 0.8 s |  |

## t6

Run at 2026-12-02T11:41:08.866Z on commit `5ac6f7e19`. Tests check: **passed**. 3 pass, 0 fail, 0 skipped, 0 not found; 0 reported by the builder and not run by the gate.

**integration: Registered tool schema, repository admission, canonical key parity and scoped lease ownership.**

| Result | Test | File |
| :--- | :--- | :--- |
| pass | managed temp MCP and Unix IPC verify repository and kernel-owned lease scope | `src/mcp/__tests__/managed-temp-ipc.test.ts` |
| pass | registry key set matches the registered tool set | `src/mcp/__tests__/schema-registry.test.ts` |
| pass | daemon, MCP and local clients agree across real worktrees and daemon restart | `src/shared/__tests__/managed-temp-authority.test.ts` |

**Files run**

| File | Exit code | Titles | Time | Note |
| :--- | :--- | :--- | :--- | :--- |
| `src/mcp/__tests__/managed-temp-ipc.test.ts` | 0 | 1 | 9.7 s |  |
| `src/mcp/__tests__/schema-registry.test.ts` | 0 | 10 | 0.5 s |  |
| `src/shared/__tests__/managed-temp-authority.test.ts` | 0 | 8 | 10.2 s |  |

## t7

Run at 2026-12-02T11:46:45.578Z on commit `7a02562b6`. Tests check: **passed**. 9 pass, 0 fail, 0 skipped, 0 not found; 0 reported by the builder and not run by the gate.

**integration: Authority contract qualification across guarded processes and filesystems.**

| Result | Test | File |
| :--- | :--- | :--- |
| pass | separate producer and sweeper processes preserve hold and claim order across restart | `src/shared/__tests__/managed-temp-qualification.test.ts` |
| pass | separately opened consumers classify interrupted, corrupted and replaced scope state as uncertain | `src/shared/__tests__/managed-temp-qualification.test.ts` |
| pass | a crashed launcher leaves bound descendants protected until native drain proof is reconciled | `src/shared/__tests__/managed-temp-launch.test.ts` |
| pass | EOF after native readiness and before borrower binding prevents the real command from executing | `src/shared/__tests__/managed-temp-launch.test.ts` |
| pass | evidence holds share the guarded scope revision and reject overlapping cleanup fences | `src/shared/__tests__/managed-temp-ownership.test.ts` |
| pass | authority exhaustion blocks a claim while exhausted payload writes leave metadata fencing available | `src/shared/__tests__/managed-temp-ownership.test.ts` |
| pass | symlinks, recorded mount boundaries and replaced roots cannot grant deletion claims | `src/shared/__tests__/managed-temp-ownership.test.ts` |
| pass | managed temp MCP and Unix IPC verify repository and kernel-owned lease scope | `src/mcp/__tests__/managed-temp-ipc.test.ts` |
| pass | daemon, MCP and local clients agree across real worktrees and daemon restart | `src/shared/__tests__/managed-temp-authority.test.ts` |

**Files run**

| File | Exit code | Titles | Time | Note |
| :--- | :--- | :--- | :--- | :--- |
| `src/mcp/__tests__/managed-temp-ipc.test.ts` | 0 | 1 | 9.4 s |  |
| `src/shared/__tests__/managed-temp-authority.test.ts` | 0 | 8 | 10.3 s |  |
| `src/shared/__tests__/managed-temp-launch.test.ts` | 0 | 4 | 1.8 s |  |
| `src/shared/__tests__/managed-temp-ownership.test.ts` | 0 | 12 | 0.8 s |  |
| `src/shared/__tests__/managed-temp-qualification.test.ts` | 0 | 2 | 0.9 s |  |
