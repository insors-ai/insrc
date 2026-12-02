<!-- insrc:artifact LLD-70a5cdf485d5d5d1-s1 -->

# LLD: STORY-70a5cdf485d5d5d1-s1 — Restore managed temp protection, launch handoff, and crash recovery

## Summary

**Epic:** `restore-managed-temp-protection-launch-handoff`
**HLD base run:** `wf-1796223015020-g31ylg`
**HLD effective hash:** `b621665d6e1c...`

The managed temp authority protects incomplete records and gives owning hosts and cleanup workers a supported restart recovery path. Launch readiness covers executable support, while directory upgrades and retention recovery preserve existing work and evidence.

## Contents

1. [Epic impact analysis](#1-epic-impact-analysis)
2. [HLD context](#2-hld-context)
3. [Contract details](#3-contract-details)
4. [Data model changes](#4-data-model-changes)
5. [Diagrams](#5-diagrams)
6. [Error paths](#6-error-paths)
7. [Test strategy](#7-test-strategy)
8. [Migration](#8-migration)
9. [Alternatives considered](#9-alternatives-considered)
10. [References](#10-references)

## 1. Epic impact analysis

**Does not apply**: Standalone issue anchored to the completed draft Story 1 build.

## 2. HLD context

**Framework:** Standalone feature — no parent HLD. Design directly against the repo, grounded on the s1 analyze passes. There are no HLD shared contracts to honour.
**Rollout phase:** standalone

## 3. Contract details

**Surface level:** public

### 3.1 `runManagedTempProcess`

```typescript
runManagedTempProcess(ownership: ManagedTempLaunchAuthority, launch: ManagedTempLaunchInput, command: ApprovedHostCommand, options: ManagedTempLaunchOptions): Promise<ProcessGroupResult>
```

**Parameters:**
- `ownership: ManagedTempLaunchAuthority` — Use the local authority or authenticated IPC under the owning host.
- `launch: ManagedTempLaunchInput` — Consume a prepared reservation once or preserve the local reserve-and-run behavior.
- `command: ApprovedHostCommand` — Use the installed host execution boundary and its normal command authorization.
- `options: ManagedTempLaunchOptions` — Bound timeout, signal and streams.

**Returns:** `Promise<ProcessGroupResult>` — Execution result and authority-confirmed drain on the qualified path.

**Errors:**
- `TempOwnershipError` when The relevant scope, actor, current durable state or requested proof cannot be verified.

**Preconditions:**
- Reservation belongs to the admitted repo, lease and owning process.
- The host authorizes the command through its normal execution policy before arming.

**Postconditions:**
- Each reservation consumes at most one arm grant.
- The native gate starts the child only after the authority commits an exact monitor bind and arm.
- Failures with uncertain child state retain protection.

### 3.2 `checkManagedTempStorage`

```typescript
checkManagedTempStorage(operation?: ManagedTempOperation): Promise<ManagedTempReadiness>
```

**Parameters:**
- `operation: ManagedTempOperation` _(optional)_ — Select direct allocation or supervised launch. Omitted retains the existing storage-oriented check.

**Returns:** `Promise<ManagedTempReadiness>` — Whether the intended installed path is available.

**Errors:**
- `TempOwnershipError` when The relevant scope, actor, current durable state or requested proof cannot be verified.

**Preconditions:**
- Check admitted repository and verified live IPC first.

**Postconditions:**
- Launch ready requires the installed executable and protocol, peer/handle support and an authorized host path.
- The probe writes no authority or payload files.

### 3.3 `listManagedTempScopes`

```typescript
listManagedTempScopes(authority: ManagedTempAuthority): Promise<ManagedTempScopeDiscovery>
```

**Parameters:**
- `authority: ManagedTempAuthority` — The revalidated installation binding.

**Returns:** `Promise<ManagedTempScopeDiscovery>` — Healthy scopes and scoped uncertainty for entries that cannot be read.

**Errors:**
- `TempOwnershipError` when The relevant scope, actor, current durable state or requested proof cannot be verified.

**Preconditions:**
- Global installation binding and catalog container must be verified.

**Postconditions:**
- Scope faults never produce positive absence. Healthy scopes remain available.

### 3.4 `managedTempInactiveElapsed`

```typescript
managedTempInactiveElapsed(first: TempInactivityAnchor, now: TempInactivityAnchor): number | undefined
```

**Parameters:**
- `first: TempInactivityAnchor` — Use a durable same-boot observation of already inactive state.
- `now: TempInactivityAnchor` — Current qualified time sample.

**Returns:** `number | undefined` — Proven lower bound or uncertainty.

**Errors:**
- `TempOwnershipError` when The relevant scope, actor, current durable state or requested proof cannot be verified.

**Preconditions:**
- Preserve the original completion record and any active, pinned or uncertain protection.

**Postconditions:**
- An old-boot entry receives a separately persisted conservative anchor only after revalidation.

## 4. Data model changes

### 4.1 `Scope registry` — invariant-change

One installation owns many scopes. Each scope owns one registry with many entries and claims. Require safety-critical fields in current version and admit legacy only where the complete old schema actually proves protection. Perform durable migration under the same guard. Report malformed scope as uncertain.

**Call sites:**
- `src/shared/managed-temp-ownership.ts`

### 4.2 `Launch reservation` — invariant-change

Each lease owns zero or more reservations, each with at most one exact monitor and one arm grant. Persist reserved, bound, and armed milestones and distinct validated never-started/drained outcomes. The native supervisor validates authority-issued arm evidence on its private controller path. The admitted owning MCP process starts the monitor and calls the existing bind path, with bound one-shot grant and verified receipt settlement through the authority. Recovery discovers unresolved records by scope. A never-armed state counts as never-started only when the enforced protocol rule applies to that record version. Armed-without-proof remains protected.

**Call sites:**
- `src/shared/managed-temp-ownership.ts`
- `src/shared/managed-temp-launch.ts`
- `src/daemon/managed-temp-rpc.ts`
- `src/mcp/server.ts`

### 4.3 `Cleanup claim` — invariant-change

A claim belongs to exactly one scope and original target identity. In one durable grant, record the claim ID, claimant birth and deterministic same-volume quarantine identity reference before returning. The authority enumerates outstanding claims and recovery requires affirmative owner inactivity or existing exact ownership. Only accept a typed outcome from the trusted contained removal boundary tied to the same claim, original, and quarantine. Original absence alone preserves the fence. Story 2 implements native traversal and produces the bound evidence.

**Call sites:**
- `src/shared/managed-temp-ownership.ts`
- `src/shared/__tests__/managed-temp-qualification.test.ts`

### 4.4 `Inactivity clocks and scope discovery` — field-add

An inactive entry keeps one original completion anchor and at most one conservative current-boot observation. A catalog result carries zero or more healthy scopes and scoped failure records. For existing temp parents, give the operator a bounded provisioning action that verifies parent owner and inode and removes only disallowed write bits, preserving existing files and read/search permissions.

**Call sites:**
- `src/shared/managed-temp-ownership.ts`
- `src/daemon/managed-temp-resolve.ts`
- `src/shared/__tests__/managed-temp-qualification.test.ts`

## 5. Diagrams

- [Sequence diagram](./sequence-diagram.html)

## 6. Error paths

**Error cases**

- **Incomplete or unrecognized registry** (recoverable)
  - Detection: Strict versioned validation or invariant check fails
  - Response: Block mutation and destructive decisions for the scope. Surface scoped uncertainty.
  - User impact: Existing content and fences remain preserved.
- **Unknown launch outcome** (recoverable)
  - Detection: No verifiable exact monitor bind, arm milestone or receipt matches
  - Response: Preserve the reservation. Recover only when the recorded gate protocol proves never-armed or the monitor proves drained.
  - User impact: The lease may stay protected until evidence is available.
- **Worker exits after claim commit** (recoverable)
  - Detection: An enumerated fence has an affirmatively inactive claimant
  - Response: Revalidate origin, target and quarantine generation. Keep unresolved where trusted completion proof is missing.
  - User impact: A replacement worker can discover the fence without an earlier RPC result.
- **Existing parent has shared-write permission** (recoverable)
  - Detection: Readiness checks owner, mode, mount and path identity
  - Response: Report failed and provide the verified provisioning procedure. Keep the probe read-only.
  - User impact: Existing files stay accessible according to their current permissions.
- **An authority write cannot commit** (recoverable)
  - Detection: Guarded journal write or fsync returns a failure
  - Response: Deny new authorization and avoid interpreting journal uncertainty as absence.
  - User impact: Allocation or cleanup pauses for the affected scope.

**Edge cases**

| Input | Expected |
| :--- | :--- |
| Released entry after reboot with retained payload | Persist a new-boot lower-bound observation without changing the original completion anchor. |
| Healthy scopes next to a corrupt scope | Return healthy scopes and a scoped error. A global binding error still stops the sweep. |
| Same valid reservation retried after consumption | Report the terminal or in-progress state without launching twice. |

## 7. Test strategy

**Test framework:** `Node 22 node:test with TypeScript fixtures and the repository test coordinator.`

**Test levels**

- **unit** — Verify registry, timestamp and discovery rules using isolated state.
  - Subjects: `Omitted claim and launch metadata blocks mutation and deletion claims`, `Only complete legacy records migrate under the scope guard`, `Released and orphaned entries wait a provable full interval across boot changes`, `A corrupt scope is reported while healthy scopes remain discoverable`
- **integration** — Prove process identity and restart boundaries through real installed entry points on Linux.
  - Subjects: `MCP allocate, prepare, launch, drain and release uses one authenticated actor`, `Premature, repeated and wrong-scope arm cannot start another command`, `Restart discovers and settles verified never-started or drained launches`, `Restart discovers a durable claim with no returned ID`, `Original absence after interrupted quarantine preserves the claim`, `Existing 0775 parent upgrades through explicit provisioning with files intact`, `Launch readiness distinguishes a missing supervisor, unsupported protocol and an operational launch path`
  - Fixtures: `Isolated payload and authority volumes, installed launch supervisor, daemon/MCP fixture and independent process crash boundaries.`

**Acceptance mapping**

| Criterion | Proving tests |
| :--- | :--- |
| `ac1` | `Omitted claim and launch metadata blocks mutation and deletion claims`, `Only complete legacy records migrate under the scope guard` |
| `ac2` | `MCP allocate, prepare, launch, drain and release uses one authenticated actor`, `Premature, repeated and wrong-scope arm cannot start another command`, `Restart discovers and settles verified never-started or drained launches` |
| `ac3` | `Restart discovers a durable claim with no returned ID`, `Original absence after interrupted quarantine preserves the claim` |
| `ac4` | `Existing 0775 parent upgrades through explicit provisioning with files intact`, `Launch readiness distinguishes a missing supervisor, unsupported protocol and an operational launch path` |
| `ac5` | `Released and orphaned entries wait a provable full interval across boot changes`, `A corrupt scope is reported while healthy scopes remain discoverable` |

## 8. Migration

**State before:** The analyzed ManagedTempOwnership, runManagedTempProcess and readiness surfaces use version-1 scope state, storage readiness and independent reservation paths.

**State after:** Every admitted scope has complete versioned safety state. The owning host can consume and reconcile reservations. Existing artifacts retain their storage and protection.

**Zero downtime:** no — **Data rewrite:** yes

**Steps**

1. Keep new launch readiness disabled until old mutation-capable processes have stopped or have been fenced from the upgraded format. — ↩ rollbackable
2. Validate and convert only complete legacy scope records under the authority guard. Preserve unresolved old reservations and claims when the old protocol cannot prove an outcome. Report incomplete or unknown formats as scoped faults. — ✕ non-rollbackable
3. For a verified owner-controlled but group-writable parent, provide an explicit operator provisioning action that removes only disallowed write bits while leaving the existing content and any read/search permissions in place. — ↩ rollbackable
4. Qualify local and MCP launch paths, restart discovery, and read-only readiness against the new record format before dependent steering is enabled. — ↩ rollbackable

**Backward compat:** Existing callers that omit the readiness operation retain the storage probe. Existing local reserve-and-launch remains supported. Older writers are blocked by the new journal format. No automatic rollback after new-format writes without a compatible, independently qualified recovery path.

## 9. Alternatives considered

### 9.1 a1: Keep one authority and consume in the owning host — **CHOSEN**

Use the existing owner and daemon authority with a scoped host launch path and durable recovery records.

The MCP-side owning broker uses its existing verified IPC identity and starts the existing native supervisor through the permitted host execution boundary. The authority governs the one-shot bind, recovery discovery and evidence, durable anchors, and per-scope status.

### 9.2 a2: Transfer launch ownership to a dedicated process broker

Introduce an explicit delegation and takeover protocol for prepared launches.

The authority delegates a reservation from the MCP owner to a separately authenticated launcher. Its process identities and proof states are tracked and independently recoverable while an owner retains the writer lease.

**Rejected because:** Delegated ownership can cover these constraints with additional identities and failure cases.

## 10. References

- **[[c1]]** `prior-artifact` `ISSUE-70a5cdf485d5d1`
- **[[c2]]** `doc` `docs/epics/manage-project-temporary-storage-E2026120205067746/S001/LLD.md:12-18`
- **[[c3]]** `doc` `docs/epics/manage-project-temporary-storage-E2026120205067746/S002/PLAN.md:50-56`
- **[[c4]]** `doc` `docs/epics/manage-project-temporary-storage-E2026120205067746/S003/LLD.md:12-14`
- **[[c5]]** `code` `src/shared/managed-temp-ownership.ts`
- **[[c6]]** `code` `src/shared/managed-temp-launch.ts`
- **[[c7]]** `code` `src/daemon/managed-temp-rpc.ts`
- **[[c8]]** `code` `src/daemon/managed-temp-resolve.ts`
- **[[c9]]** `code` `src/mcp/server.ts`
- **[[c10]]** `code` `src/mcp/__tests__/managed-temp-ipc.test.ts`
