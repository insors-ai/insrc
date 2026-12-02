<!-- insrc:artifact HLD-05067746c91deddd -->

# HLD: manage-project-temporary-storage

## Summary

**Tracker:** [insors-ai/insrc#453](https://github.com/insors-ai/insrc/issues/453)

Agents, the daemon and test launchers share one project temp and ownership contract. A supervised daemon worker reclaims eligible entries independently of database maintenance. Steering explains how agents acquire and release protected workspace temp, and the rollout moves controlled producers onto that contract.

## Contents

1. [Problem context](#1-problem-context)
2. [Framework summary](#2-framework-summary)
3. [Architecture shape](#3-architecture-shape)
4. [Diagrams](#4-diagrams)
5. [Shared contracts](#5-shared-contracts)
6. [Story boundaries](#6-story-boundaries)
7. [Non-functional targets](#7-non-functional-targets)
8. [Rollout](#8-rollout)
9. [Alternatives considered](#9-alternatives-considered)
10. [References](#10-references)

## 1. Problem context

> See **DEF-05067746c91deddd** § 1. Problem

## 2. Framework summary

Use the same local ownership protocol for MCP-backed agents and local producers, with durable registrations, renewable leases and evidence pins. The daemon's supervised temp sweep is the only scheduled cleanup authority. It applies configured retention and filesystem pressure policy independently of producer work. [[c1]] [[c2]]

## 3. Architecture shape

Resolve the OS temp base before configuring any child temp environment. Derive the project key from the full canonical checkout path and expose the same resolver through MCP. Project-specific runtime and test work uses the resolved identity. Daemon-wide work with no checkout uses an explicitly identified daemon base rather than attributing it to the last project. Controlled children inherit an allocated run path as their scoped OS temp setting. Producers create or register work before writing and keep its protection until inherited work has stopped or transferred ownership.

Each project owns zero or more managed entries. An entry has a class, an explicit lifecycle, at most one current writer lease and an optional evidence pin. A run may use separately classified entries, so eligible caches can be reclaimed while evidence remains pinned or retained. The same ownership authority serializes allocation, registration, renewal, pinning and deletion claims. Missing or corrupted metadata and unavailable process inspection must remain distinguishable from positively unregistered or inactive entries. The daemon takes a single-writer cleanup claim and rechecks root, ownership, retention and subtree protections at deletion time. Registered ancestor or descendant protections fence any overlapping removal.

The cleanup thread checks backing-volume usage and applies the two eligibility modes. Pressure adds unregistered entries that can be shown unchanged for one day, including relevant descendant changes. An unregistered cleanup candidate cannot overlap protected work or metadata. Claims are recoverable across restart. After cleaning, the daemon reports persistent pressure while the configured schedule and admission policy remain in effect. Shared steering sits in the always-injected skeleton and changes are distributed through repo refresh and packaged host setup. [[c1]] [[c2]] [[c3]] [[c4]]

## 4. Diagrams

- [Sequence diagram](./sequence-diagram.html)

## 5. Shared contracts

### 5.1 sc1: Project temp path resolution

**Owner Story:** `s1`
**Consumed by:** `s2`, `s3`, `s4`

**Purpose:** Give local producers, the MCP surface and the sweeper one project key and root mapping.

**Interface sketch (type-level):**

```
interface ProjectTempLocation { canonicalPath: string; projectKey: string; root: string }
interface ProjectTempResolver { resolve(fullProjectPath: string): Promise<ProjectTempLocation> }
```

### 5.2 sc2: Temp entry ownership and protection

**Owner Story:** `s1`
**Consumed by:** `s2`, `s3`, `s4`

**Purpose:** Share classified allocation, process identity, lease and pin lifecycle with cleanup and producers.

**Interface sketch (type-level):**

```
type TempClass = 'scratch' | 'cache' | 'evidence';
interface TempEntry { id: string; projectKey: string; path: string; retentionClass: TempClass; pinned: boolean }
interface TempOwner { pid: number; identity: string }
interface TempLease { entry: TempEntry; leaseId: string; expiresAt: number }
interface TempOwnership { allocate(project: ProjectTempLocation, retentionClass: TempClass, owner: TempOwner): Promise<TempLease>; renew(leaseId: string, owner: TempOwner): Promise<TempLease>; release(leaseId: string, owner: TempOwner): Promise<void>; pin(entryId: string): Promise<void> }
```

### 5.3 sc3: Temp cleanup observation

**Owner Story:** `s2`
**Consumed by:** `s4`

**Purpose:** Give producer qualification a reliable view of cleanup mode, reclamation and persistent pressure.

**Interface sketch (type-level):**

```
type TempCleanupMode = 'normal' | 'pressure';
interface TempSweepReport { mode: TempCleanupMode; beforePct: number; afterPct: number; reclaimedBytes: number; skippedEntries: number; pressurePersists: boolean }
```

### 5.4 sc4: Published managed-temp guidance

**Owner Story:** `s3`
**Consumed by:** `s4`

**Purpose:** Expose the shared operator contract for controlled producer adoption.

**Interface sketch (type-level):**

```
interface ManagedTempGuidance { canonicalSource: string; managedRegion: string; requiredActions: readonly string[] }
```

## 6. Story boundaries

### 6.1 Story STORY-05067746c91deddd-s1

**Owns:** `sc1`, `sc2`

Own the shared identity, managed root, authority, durable records, overlap serialization, lease and pin semantics, and MCP access. Local tests can use the same library without a broker.

### 6.2 Story STORY-05067746c91deddd-s2

**Owns:** `sc3`
**Depends on:** `sc1`, `sc2`

Own supervised cleanup, hour-default scheduling, class retention, the strict 85% mode threshold, unregistered stability, eligibility checks, bounded reclamation and persistent-pressure alerts.

### 6.3 Story STORY-05067746c91deddd-s3

**Owns:** `sc4`
**Depends on:** `sc1`, `sc2`

Own the canonical agent guidance and verify propagation across refresh and packaged host paths. Consume the allocation and ownership contracts as published.

### 6.4 Story STORY-05067746c91deddd-s4

**Depends on:** `sc1`, `sc2`, `sc3`, `sc4`

Own the producer inventory, runtime and child-process routing, temp classifications for native test profiles and evidence, and end-to-end verification. Preserve dedicated producer cleanup, process-group ownership and evidence exports where they apply.

## 7. Non-functional targets

- **Performance:** One supervised sweep per backing managed root at a time. Scan and deletion work are bounded, interruptible and isolated from daemon request handling. Persistent pressure does not accelerate scheduling or defer jobs.
- **Security:** Fence root and entries to the owning user and project scope. Never traverse symlinks or mounts for deletion. Reject path traversal, cross-project entry IDs and ambiguous observations. Prevent stale cleanup candidates from winning over lease, registration or pin changes.
- **Observability:** Report before and after filesystem occupancy, mode, reclamation and protected or failed entries. Notify the user if post-sweep occupancy still exceeds 85%.
- **Durability:** Preserve lease, pin and claim state across interruption and restart. Confirm process identity against PID reuse, and preserve work on uncertain owner state or incomplete scan. Treat a sweep with incomplete filesystem observations as inconclusive.

## 8. Rollout

**Phase A — project identity and ownership**

**Stories:** `s1`

Publish and verify the allocation and lifetime contract before any consumer relies on it.

**Backward compat:** Existing callers continue with their current behavior until adopting managed allocation. Existing unmanaged paths stay outside scheduled cleanup.

**Phase B — cleanup and steering**

**Stories:** `s2`, `s3`

Verify worker and instructions against the owned contract before broad producer cutover.

**Backward compat:** Enable the steering requirement only when the corresponding capability is available. Scope every sweep to the managed root.

**Phase C — producer cutover**

**Stories:** `s4`

Migrate all controlled producers and verify the expected space reclaim and evidence retention end to end.

**Backward compat:** Keep published artifact links and existing producer-specific finalization. Do not import historical unmanaged temp paths into automatic cleanup.

**Ordering rationale:** The identity and lease owner ships first. Cleanup and steering can then be independently verified. Producer cutover consumes both and completes the Epic.

**Risky bits**

| Area | Why | Mitigation |
| :--- | :--- | :--- |
| Path substitution or ownership race | A registry change or filesystem mutation can invalidate an earlier cleanup candidate. | Serialize claims with lease and pin updates, recheck the target and overlapping protected entries, and prevent traversal outside the managed tree. |
| Producer cutover and daemon absence | Test harnesses and startup work may allocate before daemon IPC is available. | Use the shared local contract and test the daemonless path, subprocess inheritance, crash recovery and packaged propagation before broad migration. |
| Pressure deletion of unregistered data | Age and unchanged observations can be incomplete and unregistered evidence has no class label. | Require one day of observed stability inside the managed root, skip ambiguous entries or protected descendants, and verify pinned evidence and unaffected outside-root paths in pressure tests. |

## 9. Alternatives considered

### 9.1 a1: Shared filesystem ownership with daemon cleanup — **CHOSEN**

Share project identity and ownership between MCP, local producers and a daemon-owned cleaner.

A shared project-temp contract resolves and allocates managed work for in-process and standalone producers. MCP exposes the same contract to agents. Ownership and evidence protection survive daemon restarts alongside managed data.

A supervised daemon worker evaluates volume pressure and applies the two eligibility rules. The cleaner and every allocator share a serialization boundary so a cleanup claim excludes new ownership or renewal of the same entry.

**Pros:**
- Tests and daemon bootstrap can allocate managed temp while daemon IPC is unavailable.
- Claim and lifetime state remain available across daemon restarts.

**Cons:**
- Filesystem ownership rules require explicit crash and race handling.

**Cost estimate:** L

### 9.2 a2: Daemon-brokered project temp allocation

Require a running daemon for all managed allocations and lifetime changes.

A single daemon broker allocates paths and controls every lease and pin through one management interface. Agents, test launchers and process wrappers send all lifecycle operations to the broker.

A supervised cleanup worker receives claimed entries from the broker. The broker persists ownership across restart and reports scheduling and volume pressure.

**Pros:**
- Serializes lifecycle changes at one service boundary.

**Cons:**
- A mandatory daemon dependency complicates daemon startup and tests that run without a service.
- Disconnected producers need reliable handling of leases during daemon restarts.

**Cost estimate:** L

**Rejected because:** Unified ownership on paper, but broker availability is coupled to all producers.

## 10. References

- **[[c1]]** `prior-artifact` `docs/epics/manage-project-temporary-storage-E2026120205067746/DEF.md`
- **[[c2]]** `analyze-bundle` `s1: process identity, daemon maintenance, steering and producers`
- **[[c3]]** `code` `src/daemon/steering-inject.ts`
- **[[c4]]** `code` `vscode-plugin/src/panels/__tests__/fixtures/scratch-native-runner.ts`

## Citations

- **[[c1]]** `prior-artifact` `docs/epics/manage-project-temporary-storage-E2026120205067746/DEF.md`
- **[[c2]]** `analyze-bundle` `s1: process identity, daemon maintenance, steering and producers`
- **[[c3]]** `code` `src/daemon/steering-inject.ts`
- **[[c4]]** `code` `vscode-plugin/src/panels/__tests__/fixtures/scratch-native-runner.ts`
