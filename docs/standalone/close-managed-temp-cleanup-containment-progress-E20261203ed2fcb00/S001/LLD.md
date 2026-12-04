<!-- insrc:artifact LLD-ed2fcb00f4ba0ee8-s1 -->

# LLD: STORY-ed2fcb00f4ba0ee8-s1 — Design the correction for the four approved managed temp cleanup defects in ISSUE-ed2fcb00f4ba0ee8, originating in managed temporary storage Story s2.

## Summary

**Epic:** `close-managed-temp-cleanup-containment-progress`
**HLD base run:** `wf-1796366012023-kutja2`
**HLD effective hash:** `ca74594f5a06...`

Correct four defects in the managed temp sweeper. Prove containment throughout native mutation, process large expired registered trees in bounded batches under one authority claim, retain scan progress between passes, and retire recovery records after durable settlement. Installations without a qualified mutation boundary continue to report observations and preserve payloads.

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
11. [Open questions](#11-open-questions)

## 1. Epic impact analysis

**Does not apply**: Standalone sized defect. The originating epic is documented as a dependency.

## 2. HLD context

**Framework:** Standalone feature — no parent HLD. Design directly against the repo, grounded on the s1 analyze passes. There are no HLD shared contracts to honour.
**Rollout phase:** standalone

## 3. Contract details

**Surface level:** internal-shared

### 3.1 `runManagedTempSweep`

```typescript
runManagedTempSweep(deps: SweepDeps): Promise<TempSweepAttempt>
```

**Parameters:**
- `deps: SweepDeps` — Authority, backend, policy, cancellation and live admission

**Returns:** `TempSweepAttempt` — Reports coverage, progress or the cause of a blocked attempt.

**Errors:**
- `Blocked` when Invalid binding or capacity sample

**Preconditions:**
- Use current registered scope admission and the initial volume sample.

**Postconditions:**
- Rotate the first scope even after a full pass. Interleave bounded scope pages so a pressure backlog cannot monopolize the complete-endpoint budget.
- Persist one acknowledged enumeration cursor per admitted scope with root identity and directory generation. Use a qualified seekable cursor within an unchanged generation. Reset on replacement or invalid cursor, report churn, and never convert discovery progress into eligibility. Prefer ready endpoints and let registered work proceed when the unregistered checkpoint pool is saturated.

### 3.2 `ManagedTempRemoval`

```typescript
ManagedTempRemoval.remove(observation: Candidate, proof: TempSubtreeProof): Promise<TempRemovalResult>
```

**Parameters:**
- `observation: Candidate` — Exact S1 observation
- `proof: TempSubtreeProof` — Fresh complete evidence or an authority-authorized native page derived from a registered claim

**Returns:** `Promise<TempRemovalResult>` — Reports removed, pending progress, protected, stale, or blocked.

**Errors:**
- `Blocked` when No verified mutation boundary
- `Unresolved` when Evidence or post-mutation durability is ambiguous

**Preconditions:**
- A qualified backend must enforce containment for the entire mutation, including a retained descriptor after a namespace move. Use a dedicated managed filesystem rooted at the authority scope with no shared writable aliases and a kernel-enforced writer exclusion boundary during mutation. A mount ID, filesystem type, private mode under the same user, or an open-time path check alone provides insufficient evidence.
- Verify live admission and claim, current mount and filesystem boundary, exact entries, and protected descendants. Recover only after prior worker and native actor drain.

**Postconditions:**
- Use the original registered claim across all pages. Preserve exact unregistered observation and 24-hour proof requirements.
- Only the authority may settle the claim after exact final path and receipt verification. After durable settlement, retire matching records with bounded reconciliation on restart.

## 4. Data model changes

### 4.1 `Stability checkpoint` — field-add

One filesystem checkpoint owned by the sweep holds one rotating first-scope key and at most one bounded top-level continuation per admitted scope. Each continuation carries root identity, listing generation, and last durably acknowledged page position. On read of an existing checkpoint without these fields, keep comparable candidate observations, initialize enumeration safely, and resume fair service.

**Call sites:**
- `src/daemon/managed-temp-stability.ts`
- `src/daemon/managed-temp-sweep.ts`

### 4.2 `Registered cleanup claim` — invariant-change

One authority claim owns zero or one active quarantine and one bounded durable progress record across all batches of its original registered entry. A page is never a separate claim or proof of unregistered age. Record exact batch intent before mutation and accept durable progress only from the qualified actor once verified. If a crash leaves an ambiguous batch, preserve its fence. Bound work per pass, reject changed identities, and retain pin and lease exclusions throughout.

**Call sites:**
- `src/shared/managed-temp-ownership.ts`
- `src/daemon/managed-temp-removal.ts`

### 4.3 `Claim recovery records` — invariant-change

A claim owns at most one active journal, manifest and receipt set plus a bounded progress record where needed. The authority commits settlement first. The remover then retires positively settled records using verified control-directory handles. A bounded reconciler handles crash leftovers only after positive claim absence under the scope guard. Preserve records for unknown, live or unresolved claims. Apply the same conservative rule to legacy records.

**Call sites:**
- `src/daemon/managed-temp-removal.ts`
- `src/shared/managed-temp-ownership.ts`

## 5. Diagrams

- [Sequence diagram](./sequence-diagram.html)

## 6. Error paths

**Error cases**

- **Namespace proof cannot be held through mutation** (recoverable)
  - Detection: The runtime cannot establish or retain the scope's qualified mount and mandatory writer boundary.
  - Response: Return a disabled or protected result before rename or unlink. Retain any existing fence. Never substitute ordinary recursive removal.
  - User impact: Unqualified installations continue observing usage but cannot reclaim affected payloads.
- **A batch or claim is ambiguous after interruption** (recoverable)
  - Detection: Recovery compares the durable intent, native evidence and current scope and quarantine identities after the prior actor drains.
  - Response: Resume an exactly verified batch once. Keep uncertain data and its claim fenced.
  - User impact: Later sweeps can reclaim confirmed work and report unresolved data.
- **Scope generation or listing cursor changed** (recoverable)
  - Detection: Fingerprints or cursor validation differ when the next page reopens.
  - Response: Discard only the affected discovery cursor, invalidate uncertain proofs and continue independently with other scopes.
  - User impact: A changing directory may delay its own cleanup.
- **Control record retirement fails** (recoverable)
  - Detection: An unlink or control-directory sync after authority settlement fails.
  - Response: Log a scoped fault and queue bounded retry using positive claim absence. Never consume a receipt for a different or pending claim.
  - User impact: Residual records are retained until safe retry.

**Edge cases**

| Input | Expected |
| :--- | :--- |
| Registered inactive cache with more than 256 children | On a qualified backend, eventually settle using bounded pages under the same claim, with no 24-hour delay added to registered retention. |
| Large stable root, full checkpoint pool, and a busy first project | Later admitted scopes and the suffix beyond the first 4,096 names receive service across sweeps, including after restart. |
| Exactly 85% usage | Normal policy still admits only eligible registered work. |
| Old native v1 claim with partial quarantine | Preserve the existing fence unless exact recovery through a qualified backend is proven. |

**Invariants to preserve**

- Only S1 guards can grant, recover or settle exact claims. Pins, leases and launch ownership remain authoritative. [[c2]]
- Unregistered selection requires pressure and two complete comparable endpoints a full day apart. [[c3]]
- Recovery preserves ambiguous state and mount boundaries. Metrics and eligibility remain independent of notification delivery. [[c3]]

## 7. Test strategy

**Test framework:** `Repository test coordinator with Node test runner, isolated authority fixtures, and the native mount qualification suite`

**Test levels**

- **integration** — Verify issue outcomes and inherited guards across actor and worker restart
  - Subjects: `Held-handle namespace move and substitution are blocked by a qualified mutation domain`, `Large registered tree resumes bounded cleanup under one authority claim`, `Full passes alternate first scope and wide roots resume after restart`, `Durable settlement retires only its own records and restart retries interrupted retirement`, `Legacy claims, lease and pin races, unchanged age and pressure boundaries`
  - Fixtures: `Isolated filesystem instrumented to attempt namespace changes during mutation`, `Expired registered tree with more than 256 children and multiple sweep scopes`, `Oversized root, full checkpoint and control-store failure fixtures`, `Controlled actor interruption before and after authority settlement`
- **live** — Qualify the deployment boundary before enabling mutation
  - Subjects: `Native runtime qualification for exact filesystem and mandatory mutation boundary`
  - Fixtures: `Dedicated scope filesystem and a kernel-enforced writer boundary matching the target deployment`

**Acceptance mapping**

| Criterion | Proving tests |
| :--- | :--- |
| `ac1` | `Held-handle namespace move and substitution are blocked by a qualified mutation domain`, `Native runtime qualification for exact filesystem and mandatory mutation boundary` |
| `ac2` | `Large registered tree resumes bounded cleanup under one authority claim`, `Legacy claims, lease and pin races, unchanged age and pressure boundaries` |
| `ac3` | `Full passes alternate first scope and wide roots resume after restart` |
| `ac4` | `Durable settlement retires only its own records and restart retries interrupted retirement`, `Legacy claims, lease and pin races, unchanged age and pressure boundaries` |

## 8. Migration

**State before:** The context bundle locates ManagedTempRemoval and the sweep service. The originating S2 build qualifies v1 by platform and mount, uses v2 stability checkpoints, and leaves recovery files after settlement. Existing live or ambiguous v1 claims may remain.

**State after:** A qualified actor verifies the runtime mutation boundary. Per-scope discovery cursors and bounded per-claim progress survive restart. Durable claim settlement is followed by verifiable recovery-record retirement.

**Zero downtime:** no — **Data rewrite:** no

**Steps**

1. Read the existing registry and checkpoint versions before attempting work. Initialize new cursor fields lazily and keep comparable completed observations. — ↩ rollbackable
2. Read existing claim recovery files conservatively. Retain pending or ambiguous state. Require recorded qualification for the exact mutation path before any destructive operation on a legacy or new claim. — ↩ rollbackable
3. Commit new progress durably under the original claim and retire records only after settlement. An older daemon may resume serving but must keep cleanup disabled if its actor cannot understand pending progress or the required isolation. — ✕ non-rollbackable

**Backward compat:** External lease, release, pin and temp-resolution APIs retain their request and response shapes. Upgrading requires no payload rewrite. Older cleanup actors must stay disabled until newer unresolved progress is settled or an explicitly supported recovery path is available.

## 9. Alternatives considered

### 9.1 a1: Qualified mutation domain and resumable fenced claims — **CHOSEN**

Reuse authority fencing and require a kernel-enforced mutation boundary before destructive work.

Keep the existing owner and claim contracts. Admit mutation only where a qualified host binding proves a managed scope cannot be escaped and excludes conflicting writers during the actor's operation. Persist bounded traversal and retirement progress with the existing authority and checkpoint owners. An ordinary shared mount remains observable and reports why destructive capability is disabled.

### 9.2 a2: Isolated storage provisioned for each allocation

Use a separately owned storage object for every payload allocation and retire it as a unit.

Have an authority-controlled provisioner allocate and isolate every payload in its own managed storage object. Use the provider's lifecycle to destroy the object after the normal claim. Existing shared directories would require explicit migration and producer adaptation.

**Rejected because:** Requires a broader storage and producer migration to handle existing payloads.

## 10. References

- **[[c1]]** `prior-artifact` `docs/standalone/close-managed-temp-cleanup-containment-progress-E20261203ed2fcb00/ISSUE.md`
- **[[c2]]** `code` `src/shared/managed-temp-ownership.ts`
- **[[c3]]** `prior-artifact` `docs/epics/manage-project-temporary-storage-E2026120205067746/S002/LLD.md`
- **[[c4]]** `code` `src/daemon/managed-temp-sweep.ts`
- **[[c5]]** `code` `src/daemon/managed-temp-stability.ts`
- **[[c6]]** `code` `src/daemon/managed-temp-removal.ts`
- **[[c7]]** `doc` `https://man7.org/linux/man-pages/man2/rename.2.html`

## 11. Open questions

- Which deployment can provide the required runtime mutation proof? The current S1 authority enforces a shared backing-device binding for scope roots. A dedicated-scope filesystem needs an explicit S1 compatibility decision and real qualification before it is admitted. The corrective build must keep the old destructive path disabled unless it proves an approved compatible boundary.

## Resolved questions

- `q8dbe1915` — Which deployment can provide the required runtime mutation proof? The current S1 authority enforces a shared backing-device binding for scope roots. A dedicated-scope filesystem needs an explicit S1 compatibility decision and real qualification before it is admitted. The corrective build must keep the old destructive path disabled unless it proves an approved compatible boundary.
  - **resolved**: Qualify a dedicated-scope filesystem — The user selected dedicated filesystems. Target an explicitly provisioned, independently mounted ext4 filesystem per scope first, with authority and recovery state stored separately. Use tmpfs for isolated test fixtures only in this plan. Require fresh runtime-specific containment and mandatory writer-exclusion evidence before enabling deletion. Preserve the legacy shared mode for observation. _(2026-12-04T07:15:06.719Z)_

## Citations

- **[[c1]]** `prior-artifact` `docs/standalone/close-managed-temp-cleanup-containment-progress-E20261203ed2fcb00/ISSUE.md`
- **[[c2]]** `code` `src/shared/managed-temp-ownership.ts`
- **[[c3]]** `prior-artifact` `docs/epics/manage-project-temporary-storage-E2026120205067746/S002/LLD.md`
- **[[c4]]** `code` `src/daemon/managed-temp-sweep.ts`
- **[[c5]]** `code` `src/daemon/managed-temp-stability.ts`
- **[[c6]]** `code` `src/daemon/managed-temp-removal.ts`
- **[[c7]]** `doc` `https://man7.org/linux/man-pages/man2/rename.2.html`
