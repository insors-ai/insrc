<!-- insrc:artifact HLD-05067746c91deddd -->

# HLD: manage-project-temporary-storage

## Summary

**Tracker:** [insors-ai/insrc#453](https://github.com/insors-ai/insrc/issues/453)

One authority binds agents, daemon operations and test launchers to the same managed temp storage. It protects work across launcher crashes and lets a supervised daemon worker reclaim eligible data within verified filesystem boundaries. Agent instructions and producer qualification use the same contracts, including a verified handoff for retained evidence.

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

Use a local durable authority for scope, leases, launch reservations, pins and cleanup claims. Locate coordination state independently of disposable payloads so the daemon can still authorize cleanup when the payload volume is full and the authority store can write. The daemon worker is the only scheduled cleanup authority. [[c1]] [[c2]]

## 3. Architecture shape

The installation's user-private authority records the effective host temp base and validated filesystem identity. Daemon and MCP use that binding. A standalone producer uses the same authority configuration or a deliberately isolated test or bootstrap authority. A child receives explicit base and scope provenance alongside its scoped temp environment. Capture the OS default before overrides during authority initialization. A local ambient base mismatch never creates a second implicit namespace. Canonical checkout paths still hash to one key per authority. Define a stable daemon-owned namespace derived from installation identity with a disjoint key space and authority-issued admission. Both project and daemon-wide roots are discoverable after restart and apply the same cleanup rules.

Reserve ownership durably before a child can write. Bind launch and borrower evidence to the writer lease, with an explicit unresolved reservation state that survives launcher death. One entry has at most one current writer lease and may have multiple borrowers covered by that lease. Release requires verified completion of all associated work, or an atomic supported handoff. When a process dies between spawn and binding, recover through a platform-qualified supervisor or retain the reservation as uncertain until quiescence is proven. A lease deadline alone is insufficient. Completion time is durable after explicit release; abandoned work starts retention at the first durable observation of confirmed quiescence, including all borrowers. Committed evidence pins outlive leases. Ordinary evidence gets its class retention, while ongoing holds are explicit and can be retired by an authorized operation after the evidence obligation ends. Record verifiable state, using wall-clock times with conservative handling of discontinuity and elapsed retention when time is uncertain.

The worker reads a trusted scope snapshot with typed outcomes for registration, proven absence and uncertainty. Each deletion claim binds claimed identity and overlapping protection to the observed scope and target. Only a valid claim enables the platform-qualified removal primitive, which keeps root and target identities valid through removal and refuses uncertain mounts or path substitution. Platforms that cannot establish containment report unsupported destructive cleanup locally. Retain an interrupted claim through verification and classify the result as removed, unchanged or unresolved before retiring it. Maintain authority and claim state on private durable storage with a configurable or separately provisionable filesystem independent of the payload when possible. If authority writes cannot proceed, stop destructive work and surface the blocked sweep without relying on a fresh write on the exhausted filesystem.

Reports identify the sweep, backing filesystem, timing, scope coverage and latest attempt. Keep volume metrics separate from fixture-level proof of what was reclaimed. A measured post-sweep result above 85% produces a local status-backed alert visible in supported operator status surfaces, including on reconnect. Persistent pressure never changes timing, retention or admission. Pressure eligibility requires a full 24 hours of complete equivalent observations, including relevant descendants. Bounded work must make progress across passes or diagnose an unqualifiable scope.

The canonical managed steering identifies scope, class, launch protection, release and evidence rules. Gate the requirement on end-to-end MCP operation and admitted scope, checking capability independently from version claims in static host text. Before producer cutover, mixed deployments preserve existing compatibility and identify unavailable managed capability. After a producer opts into this contract, it reports failure before falling back to an unmanaged path. Story 4 publishes a producer inventory with scope, class, actual child writes and disposal. For native VS Code runs, drain the process group, verify separately protected evidence and atomically publish stable evidence references before releasing scratch or cache that contains source evidence. Retry or preserve protected source state on interruption. Existing published references must remain valid. [[c1]] [[c2]] [[c3]] [[c4]]

## 4. Diagrams

- [Sequence diagram](./sequence-diagram.html)

## 5. Shared contracts

### 5.1 sc1: Managed temp scope and base

**Owner Story:** `s1`
**Consumed by:** `s2`, `s3`, `s4`

**Purpose:** Unify project identity, stable daemon scope and effective temp base across callers.

**Interface sketch (type-level):**

```
type ManagedTempScope = ProjectTempLocation | DaemonTempLocation
interface ProjectTempLocation { kind: 'project'; canonicalPath: string; projectKey: string; root: string }
interface DaemonTempLocation { kind: 'daemon'; installationId: string; scopeKey: string; root: string }
interface ProjectTempResolver { resolve(fullProjectPath: string): Promise<ProjectTempLocation> }
interface ManagedTempAuthority { daemonScope(): Promise<DaemonTempLocation>; listScopes(): Promise<readonly ManagedTempScope[]> }
// Authority binding defines base, filesystem identity and local/daemon provenance. Only project resolution is exposed through the repository-scoped MCP path.
```

### 5.2 sc2: Temp ownership and deletion authority

**Owner Story:** `s1`
**Consumed by:** `s2`, `s3`, `s4`

**Purpose:** Share class, writer and borrower protection, evidence holds, typed observations and durable cleanup.

**Interface sketch (type-level):**

```
type TempClass = 'scratch' | 'cache' | 'evidence'
type EligibilityObservation = RegisteredObservation | ProvenAbsentObservation | UncertainObservation
type RemovalOutcome = 'removed' | 'unchanged' | 'unresolved'
interface TempOwnership {
  allocate(scope: ManagedTempScope, retentionClass: TempClass, owner: TempOwner): Promise<TempLease>
  renew(leaseId: string, owner: TempOwner): Promise<TempLease>
  reserveLaunch(leaseId: string, owner: TempOwner): Promise<LaunchReservation>
  bindBorrower(reservationId: string, proof: BorrowerProof): Promise<void>
  confirmQuiescence(reservationId: string, proof: QuiescenceProof): Promise<void>
  release(leaseId: string, owner: TempOwner): Promise<void>
  pin(entryId: string): Promise<void>
  retirePin(entryId: string): Promise<void>
  observe(scope: ManagedTempScope, target: RelativeTarget): Promise<EligibilityObservation>
  compareAndClaim(observation: RegisteredObservation | ProvenAbsentObservation): Promise<ClaimResult>
  settleClaim(claimId: string, result: RemovalOutcome): Promise<void>
}
// Observations bind scope, target and authority version. Registered observations supply class, retention anchor and overlapping protection. Uncertainty never authorizes deletion. An unresolved launch or claim stays protected.
```

### 5.3 sc3: Temp cleanup observation

**Owner Story:** `s2`
**Consumed by:** `s4`

**Purpose:** Provide correlated volume reports and attempt coverage for operators and producer qualification.

**Interface sketch (type-level):**

```
interface TempSweepReport { mode: 'normal' | 'pressure'; beforePct: number; afterPct: number; reclaimedBytes: number; skippedEntries: number; pressurePersists: boolean }
interface TempSweepAttempt { sweepId: string; filesystemId: string; observedAt: number; coverage: 'complete' | 'partial' | 'inconclusive'; coveredScopeKeys: readonly string[]; report?: TempSweepReport; blockedReason?: string }
// S4 uses a fresh attempt plus filesystem assertions for entry attribution. Last successful metrics and latest attempt must be distinguishable.
```

### 5.4 sc4: Published managed-temp guidance

**Owner Story:** `s3`
**Consumed by:** `s4`

**Purpose:** Provide normative actions and compatibility checks for hosts and producer qualification.

**Interface sketch (type-level):**

```
interface ManagedTempGuidance { canonicalSource: string; managedRegion: string; requiredActions: readonly string[] }
type ManagedTempReadiness = 'ready' | 'unsupported' | 'scope-denied' | 'unreachable' | 'failed'
// The canonical section defines an ordered action list and probes live MCP admission before applying the requirement.
```

## 6. Story boundaries

### 6.1 Story STORY-05067746c91deddd-s1

**Owns:** `sc1`, `sc2`

Own authoritative base provenance, project and daemon scope, per-user metadata placement, launch reservation and borrower state, process observation, pin lifecycle, claim fencing and recovery, and the MCP/local contracts. Define the supported proof boundary and fail closed when it cannot be established.

### 6.2 Story STORY-05067746c91deddd-s2

**Owns:** `sc3`
**Depends on:** `sc1`, `sc2`

Own supervised cadence, configured class retention, strict 85% mode selection, aged-unregistered progress, contained platform removal, volume telemetry and local pressure delivery. Reclaim only from a recognized scope using a valid claim and tested platform primitives.

### 6.3 Story STORY-05067746c91deddd-s3

**Owns:** `sc4`
**Depends on:** `sc1`, `sc2`

Own the canonical agent instructions and prove propagation across daemon refresh and packaged hosts. Gate managed requirements against live admitted operations and document compatibility outcomes.

### 6.4 Story STORY-05067746c91deddd-s4

**Depends on:** `sc1`, `sc2`, `sc3`, `sc4`

Own the producer matrix, scoped child routing, caller-owned shutdown and evidence classification and publication. Qualify actual paths, native cache detachment and durable references, including readiness and sweep outcomes.

## 7. Non-functional targets

- **Performance:** One sweep per backing managed filesystem. Bound worker resources and provide resumable or fair pressure scanning, with visible reasons for unqualifiable scopes. Default to one hour; pressure never accelerates scheduling or changes admission.
- **Security:** Enforce user, scope, target identity, overlap fencing and mount and symlink containment throughout deletion. Never authorize destructive behavior from ambiguous observations. If a platform cannot verify confinement, preserve the candidate and record why.
- **Observability:** Emit fresh correlated sweep attempts and volume metrics, distinguish incomplete and blocked work, and surface persistent pressure through local daemon status, including connected operator views and later reattachment. Separate measured reclamation from candidate estimates.
- **Durability:** Durably commit reservations, borrowers, pins, claims and retention anchors across process failure and restart. Keep control state outside the disposable payload tree. Fail closed with a local diagnostic when control state cannot write. Publish retained evidence references before relinquishing protection over their source.

## 8. Rollout

**Phase A — shared authority**

**Stories:** `s1`

Qualify scope binding, owner and launch fences, pin lifecycle and full-volume claim durability before consumer adoption.

**Backward compat:** Keep existing callers on their current paths during contract rollout. External MCP access remains repository scoped.

**Phase B — cleanup and steering**

**Stories:** `s2`, `s3`

Verify worker safety and local status independently of live-capability steering. Ship destructive cleanup only for qualified platform and authority combinations.

**Backward compat:** Legacy outputs remain outside managed roots. Guidance probes compatibility before applying requirements.

**Phase C — producer cutover**

**Stories:** `s4`

Adopt per producer after qualification of actual locations, child-group lifecycle, cache cleanup and evidence availability.

**Backward compat:** Preserve existing published references, producer-specific disposal, and fixed paths required for atomic or durable operations. Historical unmanaged output stays outside sweeps.

**Ordering rationale:** S1 publishes and verifies the authoritative contracts. S2 and S3 qualify independently against them. S4 uses both to prove the rollout.

**Risky bits**

| Area | Why | Mitigation |
| :--- | :--- | :--- |
| Crash before borrower bind or evidence publication | A launcher can die while descendants still write, and a profile can otherwise become eligible before reports are usable. | Keep unresolved reservations and source protection durable. Require verified process drain and evidence publication before release. |
| Containment and exhausted storage | A valid claim does not stop independent namespace changes. Payload exhaustion can prevent new durable control writes if they share a volume. | Qualify contained removal per platform, separate durable authority state from disposable payload, and fail closed with local blocked status when authority state cannot write. |
| Mixed capabilities and scoped coverage | Static text and aggregate volume numbers do not establish that specific operations and producer outcomes work. | Probe admitted live operations and correlate each qualifying sweep with filesystem assertions. Test reconnect and unsupported client combinations. |

## 9. Alternatives considered

### 9.1 a1: Local durable authority with supervised daemon cleanup — **CHOSEN**

Share fenced ownership across daemon, MCP and daemonless producers.

Use one selectable, verified managed temp base and an explicit stable daemon-wide namespace. Persist ownership and claim metadata on a separately provisionable state filesystem. Treat unbound launch reservations as live until recovery proves quiescence.

A supervised worker uses typed authority observations and a platform-qualified contained removal primitive. Agent guidance depends on end-to-end capability, and producer qualification proves target-level outcomes and crash-safe evidence publication.

**Pros:**
- Daemonless tests retain the same coordination and scope semantics as daemon operations.
- Cleanup can still acquire claims when payload space is exhausted and the authority volume is healthy.

**Cons:**
- Requires cross-process authority tests and per-platform deletion qualification.
- Requires an explicit operator diagnostic when the authority volume is also exhausted.

**Cost estimate:** L

### 9.2 a2: Mandatory daemon broker

Perform all ownership operations through a running daemon.

Centralize location selection and all state in a persistent daemon service. Producers request allocation via IPC and the service supervises launch and cleanup.

Every client and test launcher must start or attach to a compatible daemon before using managed temp. The daemon publishes steering readiness and cleanup progress.

**Pros:**
- One running authority can centralize health and namespace discovery.

**Cons:**
- Standalone test and bootstrap producers need a daemon even when normal product IPC is unavailable.
- Service interruption becomes an immediate availability dependency for every producer.

**Cost estimate:** L

**Rejected because:** Requires a broker for standalone tests and bootstrap producers, leaving k1 only partially covered.

### 9.3 a3: Filesystem-only age inference

Infer eligibility from paths and file times.

Compute a deterministic project key and direct controlled subprocesses to a project temp path. The daemon scans the paths and applies age rules to file metadata.

Publish temp-path instructions without durable writer leases or evidence records. Diagnostic status reports the volume and removals.

**Pros:**
- Uses a small shared implementation surface.

**Cons:**
- Cannot establish liveness, preserve durable evidence pins or arbitrate a conflicting write.

**Cost estimate:** M

**Rejected because:** Cannot prove k2 protection or k4 absence and cannot deliver k6 lifecycle instructions.

## 10. References

- **[[c1]]** `prior-artifact` `docs/standalone/manage-project-temp-storage-E20261202bae722a7/SPEC.md`
- **[[c2]]** `analyze-bundle` `s1`
- **[[c3]]** `code` `vscode-plugin/src/panels/__tests__/fixtures/scratch-native-runner.ts`
- **[[c4]]** `doc` `/tmp/.insrc/cross-story-design-review-05067746c91deddd.md`
- **[[c5]]** `code` `src/shared/process-group.ts`
- **[[c6]]** `code` `src/daemon/steering-inject.ts`
- **[[c7]]** `code` `src/daemon/threads/maintenance.ts`

## Citations

- **[[c1]]** `prior-artifact` `docs/standalone/manage-project-temp-storage-E20261202bae722a7/SPEC.md`
- **[[c2]]** `analyze-bundle` `s1`
- **[[c3]]** `code` `vscode-plugin/src/panels/__tests__/fixtures/scratch-native-runner.ts`
- **[[c4]]** `doc` `/tmp/.insrc/cross-story-design-review-05067746c91deddd.md`
- **[[c5]]** `code` `src/shared/process-group.ts`
- **[[c6]]** `code` `src/daemon/steering-inject.ts`
- **[[c7]]** `code` `src/daemon/threads/maintenance.ts`
