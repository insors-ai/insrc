<!-- insrc:artifact LLD-05067746c91deddd-s1 -->

# LLD: STORY-05067746c91deddd-s1 — Resolve project temp paths and protect work

## Summary

**Epic:** `manage-project-temporary-storage`
**HLD base run:** `wf-1796198484268-9se1w3`
**HLD effective hash:** `cc012f3d99a2...`
**Tracker:** [insors-ai/insrc#460](https://github.com/insors-ai/insrc/issues/460)

Bind every daemon, MCP and standalone producer to a user-private installation authority. Initialize authoritative payload base and filesystem identity before child overrides, store it with the installation identity and version, and require clients to use the same binding or opt into a deliberately isolated test/bootstrap authority. Reject mismatches and foreign metadata. The checkout scope key remains lowercase full SHA-256 of canonical realpath. Derive an internal daemon scope from the persistent installation identity with a reserved namespace distinct from project hashes. Only admitted project paths enter the repository-scoped MCP interface.

Keep serialized and versioned authority state outside disposable payloads on separately provisionable storage. On a full payload volume, claim and settle through the authority volume. When the authority itself cannot commit, fail closed, keep existing protection and return a blocked reason to daemon status in memory. Confirmed quiescence starts retention at durable release or the first durable positive orphan observation. If elapsed time is uncertain after a clock change or restart, preserve until the interval can be proven.

Before spawn, durably reserve one launch generation on the writer lease. Start the child through a supervised pre-exec gate. It cannot access the allocation before its borrower identity is durably bound. A closed gate exits before exec. If a process dies while the reservation outcome is uncertain, preserve the allocation until a platform-qualified observer proves never-started or fully drained. Bind proof to the reservation, supervisor, boot and process-tree identity, never a bare PID. Escaped or unobservable descendants remain uncertain. One lease can own multiple reservations. Release requires every reservation to be settled. Implement no ownership transfer until an atomic verified protocol is qualified.

Publish the repo-scoped MCP tools insrc_temp_resolve, insrc_temp_allocate, insrc_temp_renew, insrc_temp_release, insrc_temp_pin, insrc_temp_retire_pin, and insrc_temp_prepare_launch, plus a read-only insrc_temp_readiness probe. prepare_launch issues single-use authorization to the qualified supervised-launch integration and never releases a child directly; reserve, bind and quiescence remain authority operations. The probe checks daemon reachability, scope admission, authority binding and executable tool/protocol support without creating payload. Bind lease and launch tokens to the admitted repo and authority-verified authenticated same-user ownership. Return ready, unsupported, scope-denied, unreachable or failed; distinguish unsupported platform launch from legacy server absence.

## Contents

1. [Epic impact analysis](#1-epic-impact-analysis)
2. [HLD context](#2-hld-context)
3. [Contract details](#3-contract-details)
4. [Data model changes](#4-data-model-changes)
5. [Diagrams](#5-diagrams)
6. [Interaction with shared contracts](#6-interaction-with-shared-contracts)
7. [Error paths](#7-error-paths)
8. [Test strategy](#8-test-strategy)
9. [Alternatives considered](#9-alternatives-considered)
10. [References](#10-references)

## 1. Epic impact analysis

**Does not apply**: No earlier Story has an approved BUILD.

## 2. HLD context

> See **HLD-05067746c91deddd** § 2. Framework summary

**Rollout phase:** Phase A — shared authority
**Owns:** `sc1` (Managed temp scope and base), `sc2` (Temp ownership and deletion authority)

**Adjacent scope (owned by other stories — do NOT implement here):**
- `s2`: Own supervised cadence, configured class retention, strict 85% mode selection, aged-unregistered progress, contained platform removal, volume telemetry and local pressure delivery. Reclaim only from a recognized scope using a valid claim and tested platform primitives. — owns `sc3`
- `s3`: Own the canonical agent instructions and prove propagation across daemon refresh and packaged hosts. Gate managed requirements against live admitted operations and document compatibility outcomes. — owns `sc4`
- `s4`: Own the producer matrix, scoped child routing, caller-owned shutdown and evidence classification and publication. Qualify actual paths, native cache detachment and durable references, including readiness and sweep outcomes.

## 3. Contract details

**Surface level:** public

### 3.1 `ProjectTempResolver.resolve`

```typescript
resolve(fullProjectPath: string): Promise<ProjectTempLocation>
```

**Parameters:**
- `fullProjectPath: string` — Existing absolute checkout directory.

**Returns:** `ProjectTempLocation` — Canonical path, opaque project key and managed root.

**Errors:**
- `TempPathError` when The supplied path is relative, missing, not permitted by the MCP repo boundary, or cannot be canonicalized.

**Preconditions:**
- Use the verified local authority binding and, on MCP, the registered repository boundary.

**Postconditions:**
- Resolve one lowercase full SHA-256 key per existing canonical checkout; do not create payload or adopt child ambient temp.

### 3.2 `TempOwnership.allocate`

```typescript
allocate(scope: ManagedTempScope, retentionClass: TempClass, owner: TempOwner): Promise<TempLease>
```

**Parameters:**
- `scope: ManagedTempScope` — Authority-issued project or internal daemon scope.
- `retentionClass: TempClass` — Scratch, cache or evidence.
- `owner: TempOwner` — Verified process birth identity for the producer.

**Returns:** `TempLease` — Managed entry path, scoped opaque lease ID and expiry.

**Errors:**
- `TempOwnershipError` when Owner identity cannot be verified or root metadata and filesystem checks disagree.
- `TempBusyError` when A conflicting ownership operation is holding the project coordination boundary.

**Preconditions:**
- Require a verified user-owned root with private writable permissions. Verify the owner against trusted same-user process observations. Never publish a path supplied as an arbitrary deletion target.

**Postconditions:**
- Make the entry and initial lease visible as one recoverable allocation. Return a writable path only after protection is durable.

### 3.3 `TempOwnership.renew`

```typescript
renew(leaseId: string, owner: TempOwner): Promise<TempLease>
```

**Parameters:**
- `leaseId: string` — Opaque lease for one entry and generation.
- `owner: TempOwner` — Verified current process birth identity.

**Returns:** `TempLease` — Current lease with refreshed deadline.

**Errors:**
- `TempOwnershipError` when Lease is stale, owned by a different process, or fenced by a reclamation claim.

**Preconditions:**
- Validate project scope and current owner. Serialize with allocation, pins and cleanup claims.

**Postconditions:**
- Renew only the current owner generation. An elapsed lease deadline does not by itself prove abandonment.

### 3.4 `TempOwnership.release`

```typescript
release(leaseId: string, owner: TempOwner): Promise<void>
```

**Parameters:**
- `leaseId: string` — Opaque current lease.
- `owner: TempOwner` — Verified holder releasing its work.

**Returns:** `void` — Release completes durably.

**Errors:**
- `TempOwnershipError` when Lease and owner do not match the current entry.

**Preconditions:**
- Require all launch reservations and borrowers to be proved quiescent.

**Postconditions:**
- Persist durable completion, class and pin; release of the same completed generation is idempotent.

### 3.5 `TempOwnership.pin`

```typescript
pin(entryId: string): Promise<void>
```

**Parameters:**
- `entryId: string` — Project-scoped evidence entry identifier.

**Returns:** `void` — Durably protect the evidence independently of the lease.

**Errors:**
- `TempOwnershipError` when Entry is outside the caller's scope, is not evidence, or has a committed reclaim claim.

**Preconditions:**
- Use the same coordination boundary as claim acquisition.

**Postconditions:**
- A committed pin protects the entire overlapping path. Repeating a successful pin is harmless.

### 3.6 `ManagedTempAuthority.daemonScope`

```typescript
daemonScope(): Promise<DaemonTempLocation>
```

**Returns:** `Promise<DaemonTempLocation>` — Internal stable daemon namespace.

**Errors:**
- `TempOwnershipError` when The authority cannot verify scope, identity, current generation or durable state.

**Preconditions:**
- Validate installation and authority binding.

**Postconditions:**
- Same namespace after daemon restart.

### 3.7 `ManagedTempAuthority.listScopes`

```typescript
listScopes(): Promise<readonly ManagedTempScope[]>
```

**Returns:** `Promise<readonly ManagedTempScope[]>` — Admitted scopes for cleanup.

**Errors:**
- `TempOwnershipError` when The authority cannot verify scope, identity, current generation or durable state.

**Preconditions:**
- Verify authority metadata and binding.

**Postconditions:**
- Damaged metadata and no scopes are distinct outcomes.

### 3.8 `TempOwnership.reserveLaunch`

```typescript
reserveLaunch(leaseId: string, owner: TempOwner): Promise<LaunchReservation>
```

**Parameters:**
- `leaseId: string` — Current lease
- `owner: TempOwner` — Verified holder

**Returns:** `Promise<LaunchReservation>` — One durable launch generation.

**Errors:**
- `TempOwnershipError` when The authority cannot verify scope, identity, current generation or durable state.

**Preconditions:**
- Commit before child launch or access.

**Postconditions:**
- Unbound, bound and uncertain reservations protect the entry.

### 3.9 `TempOwnership.bindBorrower`

```typescript
bindBorrower(reservationId: string, proof: BorrowerProof): Promise<void>
```

**Parameters:**
- `reservationId: string` — Outstanding launch
- `proof: BorrowerProof` — Trusted supervisor and process birth proof

**Returns:** `Promise<void>` — Binds this launch to its supervised borrower.

**Errors:**
- `TempOwnershipError` when The authority cannot verify scope, identity, current generation or durable state.

**Preconditions:**
- The child is behind a closed pre-exec gate.

**Postconditions:**
- Grant child access only after durable bind.

### 3.10 `TempOwnership.confirmQuiescence`

```typescript
confirmQuiescence(reservationId: string, proof: QuiescenceProof): Promise<void>
```

**Parameters:**
- `reservationId: string` — Outstanding launch
- `proof: QuiescenceProof` — Never started or fully drained proof

**Returns:** `Promise<void>` — Closes reservation and borrower protection.

**Errors:**
- `TempOwnershipError` when The authority cannot verify scope, identity, current generation or durable state.

**Preconditions:**
- Verify same reservation and process lineage.

**Postconditions:**
- Missing proof retains protection.

### 3.11 `TempOwnership.retirePin`

```typescript
retirePin(entryId: string): Promise<void>
```

**Parameters:**
- `entryId: string` — Scoped evidence entry

**Returns:** `Promise<void>` — Retires a recorded hold.

**Errors:**
- `TempOwnershipError` when The authority cannot verify scope, identity, current generation or durable state.

**Preconditions:**
- Verify caller authorization and evidence disposition.

**Postconditions:**
- Maintain ordinary evidence retention from the durable inactivity anchor.

### 3.12 `TempOwnership.observe`

```typescript
observe(scope: ManagedTempScope, target: RelativeTarget): Promise<EligibilityObservation>
```

**Parameters:**
- `scope: ManagedTempScope` — Authority-admitted scope and root identity
- `target: RelativeTarget` — Normalized root-relative candidate

**Returns:** `Promise<EligibilityObservation>` — Registered with class, inactivity and overlap state; positively absent; or uncertain.

**Errors:**
- `TempOwnershipError` when The authority cannot verify scope, identity, current generation or durable state.

**Preconditions:**
- Inspect a consistent authority generation and claimed root.

**Postconditions:**
- Return origin, scope, root, target, revision and protection proof. Unreadable or incomplete state is uncertain.

### 3.13 `TempOwnership.compareAndClaim`

```typescript
compareAndClaim(observation: RegisteredObservation | ProvenAbsentObservation): Promise<ClaimResult>
```

**Parameters:**
- `observation: RegisteredObservation | ProvenAbsentObservation` — Determinate origin and identity evidence

**Returns:** `Promise<ClaimResult>` — Granted token, stale, protected or blocked.

**Errors:**
- `TempOwnershipError` when The authority cannot verify scope, identity, current generation or durable state.

**Preconditions:**
- Revalidate observation revision, root and target identities and overlaps under the same transaction.

**Postconditions:**
- Durable grant fences all overlapping writer and pin mutations.

### 3.14 `TempOwnership.settleClaim`

```typescript
settleClaim(claimId: string, result: RemovalOutcome): Promise<void>
```

**Parameters:**
- `claimId: string` — Claim generation
- `result: RemovalOutcome` — Verified removed, unchanged or unresolved

**Returns:** `Promise<void>` — Finalize removal or keep state recoverable.

**Errors:**
- `TempOwnershipError` when The authority cannot verify scope, identity, current generation or durable state.

**Preconditions:**
- Verify claimant or recover after affirmative worker inactivity and result checks.

**Postconditions:**
- Verified removed retires the affected records. Verified unchanged clears claim and retains records. Unresolved keeps the fence.

## 4. Data model changes

### 4.1 `ProjectTempLocation` — new

A canonical checkout resolves to a single key and root under the authority's validated base. Distinct worktrees have separate identities. The stable per-installation daemon namespace is disjoint from checkout keys.

**Call sites:**
- `src/shared/paths.ts`
- `src/mcp/server.ts`

### 4.2 `TempEntry, TempLease and evidence pin` — new

Each managed entry belongs to exactly one authority-admitted scope, which can be a checkout or the daemon-wide scope, and one retention class. It has at most one active writer lease, which binds an opaque generation and deadline to verified host boot and process-start identity where supported. Durable completion and pin protection outlive the producer. A live owner, surviving borrower, unresolved launch reservation, or unknown liveness blocks cleanup. A confirmed absent or superseded owner can enter inactive state only when no remaining protection applies. Persist stable process identity without command-line contents. Version entries and protect partially published or unreadable state from being mistaken for unregistered paths.

**Call sites:**
- `src/shared/daemon-process.ts`
- `src/daemon/db/management-owner-lease.ts`
- `src/workflow/team/create-only.ts`
- `src/mcp/server.ts`

### 4.3 `Cleanup claim` — new

One exclusive live claim can cover an entry or candidate path and its overlapping ancestor and descendant paths. The shared registry coordinates claims with producer updates and rechecks admitted scope, stable target identity and registry revision before issuing a claim. Hold a claim until deletion completes or until recovery proves its owner is inactive and can safely revalidate the target. A concurrent committed lease or pin invalidates a stale candidate. Requests carry root-relative targets and observed identity, never absolute deletion paths. Cleanup policy and traversal belong to s2.

**Call sites:**
- `src/daemon/db/management-owner-lease.ts`
- `src/workflow/team/create-only.ts`

### 4.4 `Authority binding` — new

One user-private authority owns a validated payload binding, scope catalog and durable control store. It binds zero or more project roots and one daemon-wide scope. Recovery keeps catalog corruption distinct from an empty catalog.

**Call sites:**
- `src/shared/paths.ts`
- `src/mcp/server.ts`

### 4.5 `Launch reservation and borrower` — new

One lease owns zero or more launch reservations. A reservation starts reserved and may become bound to verified supervisor and borrower evidence. Both may transition to uncertain on interruption; only verified quiescence retires protection.

**Call sites:**
- `src/shared/process-group.ts`
- `src/shared/daemon-process.ts`
- `src/mcp/server.ts`

## 5. Diagrams

- [ER model](./er-model.html)

## 6. Interaction with shared contracts

| Contract | Role | How |
| :--- | :--- | :--- |
| `sc1` | implements | Publish the bound base, project resolution, internal daemon namespace and scope catalog. Standalone and MCP operations share the verified authority. |
| `sc2` | implements | Publish one generation-checked protocol for reservation and borrower state, authorized pin lifecycle, typed eligibility, overlap claims and settlement. MCP readiness relies on executable admitted operations. S2 owns age policy and containment, S3 consumes tool readiness, S4 consumes actual launch and hold protocols. |

## 7. Error paths

**Error cases**

- **Path is missing, outside scope, or changes identity** (recoverable)
  - Detection: Canonicalization, repository access checks or root and target identity observations disagree.
  - Response: Refuse the operation before mutation. A changed target invalidates the cleanup claim.
  - User impact: Work is preserved and the operation can be retried with a verified path.
- **A process cannot be observed reliably** (recoverable)
  - Detection: Process identity lookup returns a permission, platform or transient observation error.
  - Response: Preserve existing work as uncertain. Refuse a new registration that cannot bind a verified identity.
  - User impact: Uncertain files stay available.
- **Registration is interrupted or temp space is exhausted** (recoverable)
  - Detection: An atomic publication step fails or the registry shows incomplete metadata.
  - Response: Expose no live allocation without durable protection. Preserve incomplete state for recovery, and never downgrade it to unregistered.
  - User impact: The caller gets an allocation failure and may retry after space or metadata recovery.
- **Concurrent ownership change** (recoverable)
  - Detection: A claim, owner token, file identity or expected registry revision no longer matches.
  - Response: Reject the stale operation and require a fresh scoped read.
  - User impact: The current owner or pin keeps its protection.
- **Launch owner dies around spawn** (recoverable)
  - Detection: Gate EOF, missing bind, or incomplete supervisor proof
  - Response: Preserve the reservation until verified never-started or fully drained; block release.
  - User impact: Active or uncertain child work remains protected.
- **Payload filesystem fills** (recoverable)
  - Detection: Payload write fails but bound authority is still writable
  - Response: Continue to record claims and settlement on the authority filesystem; failed allocation creates no writable unprotected path.
  - User impact: A valid cleanup claim can still be obtained.
- **Authority storage cannot commit** (recoverable)
  - Detection: A durable ownership or claim update fails
  - Response: Refuse new work and destructive cleanup, retain existing state and surface a local blocked attempt.
  - User impact: Operator can distinguish full payload from a blocked coordinator.
- **Scope metadata missing or mismatched** (recoverable)
  - Detection: Bound installation, private owner, base ID or catalog revision disagrees
  - Response: Fail closed and never infer positive absence; reconnect to the bound authority or intentionally use isolated scope.
  - User impact: Different startup temp settings do not split active work.
- **Claim settlement interrupted** (recoverable)
  - Detection: Durable claim remains with ambiguous original or quarantine state
  - Response: Revalidate claimant inactivity and scope/target identity; keep unresolved protection until verified.
  - User impact: Recovery retains the fence.

**Edge cases**

| Input | Expected |
| :--- | :--- |
| A symlink alias and its real checkout path | Both resolve to the same key. A second worktree resolves to a different key. |
| A lease deadline passes while the same process is alive | The entry remains protected. |
| The PID is reused after its original owner exits | A new process cannot renew the old owner's lease. Inactivity still requires confirming that remaining borrower and pin protections have cleared. |
| A pinned entry's owner releases the lease | The entry remains pinned and classified. |
| The daemon restarts between authorization and removal | Recover or preserve the outstanding claim until its owner and target can be revalidated. |
| Clock rollback after orphan observation | Retention is measured only from a durable positive anchor with proven elapsed time. |
| Scope denied and old daemon | MCP readiness preserves distinct denial and unsupported outcomes without creating payload. |

**Invariants to preserve**

- Keep repository admission authoritative for MCP-managed work. [[c2]]
- Keep unknown owner identity distinct from confirmed process absence. [[c3]]

## 8. Test strategy

**Test framework:** `Node.js node:test via tsx with the repo test coordinator and real temporary filesystem integration fixtures.`

**Test levels**

- **unit** — Pin identity and liveness semantics with deterministic fixtures.
  - Subjects: `Canonical checkout aliases, nested inputs, worktree separation and full-path hash vectors.`, `Confirmed process exit, PID reuse, unknown liveness and expired live leases.`, `Release preserves retention class and pins.`
- **integration** — Exercise filesystem publication and claims with separate processes.
  - Subjects: `Independent local and daemon clients resolve matching roots.`, `Interrupted allocation and restart recovery preserve incomplete records.`, `Registration, renewal and pin races against cleanup claims on overlapping paths.`, `Symlink, mount and root replacement fail closed.`
  - Fixtures: `Disposable roots, independent producer processes, injected fault points and an OS identity probe.`
- **contract** — Check MCP authorization and local library parity.
  - Subjects: `Registered tool schema, repository admission, canonical key parity and scoped lease ownership.`
- **integration** — Exercise reviewed cross-story failure boundaries
  - Subjects: `Daemon, MCP and local authority agree across conflicting startup temp settings and nested child overrides.`, `Stable daemon scope is internal, separate from checkout keys, and discoverable after restart.`, `Crash before spawn, before bind and after bind with first child or grandchild alive; gate and uncertainty preserve work.`, `Payload and authority exhaustion, claim conflict and interrupted claim settlement.`, `Ordinary evidence vs durable pin, authorized retirement and pin races with claims.`
  - Fixtures: `Isolated authority and payload filesystem probes, with interrupted-process and mixed-version test doubles where applicable.`

**Acceptance mapping**

| Criterion | Proving tests |
| :--- | :--- |
| `ac1` | `Full-path hash vectors and canonical alias/worktree checks.`, `MCP and local resolver parity with registered-repository cases.`, `Daemon, MCP and local authority agree across conflicting startup temp settings and nested child overrides.`, `Stable daemon scope is internal, separate from checkout keys, and discoverable after restart.` |
| `ac2` | `PID reuse, live expired and unknown process identity.`, `Cross-process renewal versus claim and restart publication recovery.`, `Crash before spawn, before bind and after bind with first child or grandchild alive; gate and uncertainty preserve work.`, `Payload and authority exhaustion, claim conflict and interrupted claim settlement.` |
| `ac3` | `Release preserves classification and evidence pin.`, `Concurrent pin fences a stale or overlapping cleanup claim.`, `Ordinary evidence vs durable pin, authorized retirement and pin races with claims.` |

## 9. Alternatives considered

### 9.1 a1: Per-project file registry with shared claims — **CHOSEN**

Keep versioned ownership metadata beside each managed project root.

Use durable per-installation state on a separately provisionable volume. Fence subprocess launch reservations, borrowers and cleanup claims across every authority client.

### 9.2 a2: Per-user SQLite ownership index

Coordinate the same shared contract through a local SQLite index.

Share a durable index for project and entry metadata. Use database transactions to coordinate lease, pin and claim updates, and use the same contained filesystem checks for deletion.

**Rejected because:** The index still needs a separately coordinated filesystem lifecycle.

## 10. References

- **[[c1]]** `prior-artifact` `docs/epics/manage-project-temporary-storage-E2026120205067746/HLD.md`
- **[[c2]]** `code` `src/mcp/server.ts`
- **[[c3]]** `code` `src/shared/daemon-process.ts`
- **[[c4]]** `step-output` `s5`
- **[[c5]]** `step-output` `s6`
- **[[c6]]** `code` `src/shared/paths.ts`
- **[[c7]]** `code` `src/mcp/server.ts`
- **[[c8]]** `code` `src/shared/daemon-process.ts`
- **[[c9]]** `code` `src/daemon/db/management-owner-lease.ts`
- **[[c10]]** `code` `src/workflow/team/create-only.ts`
- **[[c11]]** `code` `src/shared/process-group.ts`
- **[[c12]]** `doc` `/tmp/.insrc/cross-story-design-review-05067746c91deddd.md`

## Citations

- **[[c1]]** `prior-artifact` `docs/epics/manage-project-temporary-storage-E2026120205067746/HLD.md`
- **[[c2]]** `code` `src/mcp/server.ts`
- **[[c3]]** `code` `src/shared/daemon-process.ts`
- **[[c4]]** `step-output` `s5`
- **[[c5]]** `step-output` `s6`
- **[[c6]]** `code` `src/shared/paths.ts`
- **[[c7]]** `code` `src/mcp/server.ts`
- **[[c8]]** `code` `src/shared/daemon-process.ts`
- **[[c9]]** `code` `src/daemon/db/management-owner-lease.ts`
- **[[c10]]** `code` `src/workflow/team/create-only.ts`
- **[[c11]]** `code` `src/shared/process-group.ts`
- **[[c12]]** `doc` `/tmp/.insrc/cross-story-design-review-05067746c91deddd.md`
