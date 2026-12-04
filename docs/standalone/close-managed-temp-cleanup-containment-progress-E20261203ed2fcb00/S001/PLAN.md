<!-- insrc:artifact PLAN-ed2fcb00f4ba0ee8-s1 -->

# Plan: STORY-ed2fcb00f4ba0ee8-s1

## Summary

**Epic:** `close-managed-temp-cleanup-containment-progress`
**LLD run:** `wf-1796369289471-zyo5ja`
**LLD effective hash:** `86a3cb37a316...`

Deliver the cleanup corrections and qualify dedicated ext4 on Linux first. Extend the same authority model to macOS APFS once a Darwin actor is qualified, then to NTFS after native Windows daemon support exists. Each phase proves its own containment and recovery before enabling removal.

## Contents

1. [Epic impact analysis](#1-epic-impact-analysis)
2. [Tasks](#2-tasks)
3. [Test-strategy coverage](#3-test-strategy-coverage)
4. [References](#4-references)

## 1. Epic impact analysis

**Does not apply**: Standalone correction. The originating S1 and S2 implementation are dependencies, not sibling Stories of this work item.

## 2. Tasks

| # | Task | Size | Status | Depends on | Tests | Derived from |
| :--- | :--- | :--- | :--- | :--- | :--- | :--- |
| 1 | **`t1`** Require a qualified native mutation boundary | L | — | — | integration: Held-handle namespace move and substitution are blocked by a qualified mutation domain | [[c1]] [[c2]] [[c4]] |
| 2 | **`t2`** Admit explicitly provisioned dedicated ext4 scopes | L | — | `t1` | integration: Dedicated ext4 binding survives restart and rejects a substituted volume; live: Native runtime qualification for exact filesystem and mandatory mutation boundary | [[c1]] [[c3]] [[c4]] |
| 3 | **`t3`** Resume large registered cleanup under one claim | L | — | `t1`, `t2` | integration: Large registered tree resumes bounded cleanup under one authority claim; integration: Legacy claims, lease and pin races, unchanged age and pressure boundaries | [[c1]] [[c3]] [[c4]] |
| 4 | **`t4`** Persist fair discovery per scope | M | — | `t2` | integration: Full passes alternate first scope and wide roots resume after restart | [[c1]] [[c3]] [[c4]] |
| 5 | **`t5`** Retire settled recovery records | M | — | `t3` | integration: Durable settlement retires only its own records and restart retries interrupted retirement | [[c1]] [[c3]] [[c4]] |
| 6 | **`t6`** Add and qualify macOS APFS dedicated scopes | L | — | `t3`, `t4`, `t5` | integration: APFS scope verifies volume identity and accounts for quota and container pressure; live: macOS APFS qualification with quota and shared-container pressure | [[c1]] [[c3]] [[c4]] |
| 7 | **`t7`** Add and qualify Windows NTFS dedicated scopes | L | — | `t6` | integration: NTFS scope rejects reparse escapes and preserves claims across worker replacement; live: Windows NTFS qualification after native daemon support | [[c1]] [[c3]] [[c4]] |

### 2.1 TASK-ed2fcb00f4ba0ee8-s1-t1 — Require a qualified native mutation boundary

Disable legacy destructive authorization on shared roots while retaining observations and unresolved fences. Require a live, kernel-enforced namespace and writer boundary for all payload mutations, including recovery. Establish the actor protocol and qualify the boundary in isolated fixtures before admitting any target.

**Acceptance checks:**
- An ordinary shared mount or mount substitution cannot reach rename or unlink.
- Retained handles, an interrupted actor and a conflicting writer cannot cause deletion outside the admitted scope or of a substituted entry.
- An unverified or revoked mutation boundary preserves pending claims and reports why destruction is disabled.

### 2.2 TASK-ed2fcb00f4ba0ee8-s1-t2 — Admit explicitly provisioned dedicated ext4 scopes

Extend S1 binding and S2 discovery with explicit per-scope ext4 admission. Bind the verified mount root, backing filesystem identity and scope key to trusted persistent control state. Keep quarantine inside the dedicated filesystem and sample pressure separately. A local provisioner may supply the mount, but a mount entry alone never grants deletion.

**Acceptance checks:**
- The authority accepts a positively bound, independently mounted ext4 scope and rejects shared, missing, rebound, aliased or unapproved volumes.
- Legacy scope records remain readable. Lease, launch, pin and registry semantics are preserved.
- End-to-end qualification on the exact ext4 deployment verifies writer exclusion, real mount boundaries and retained handles before any positive activation. tmpfs is limited to isolated fixtures.
- On reboot or replacement, reverify the backing volume independently of transient mount IDs. A missing or mismatched volume cannot settle old claims. Rollback must refuse incompatible pending progress.

### 2.3 TASK-ed2fcb00f4ba0ee8-s1-t3 — Resume large registered cleanup under one claim

Add bounded native batches and durable intent/progress for large expired registered entries on qualified scopes. Verify each batch and settle the original claim once, after exact completion. Keep unregistered time proofs separate.

**Acceptance checks:**
- An expired registered tree above the original scan bound is reclaimed across bounded batches under one claim and survives a restart between verified batches.
- Ambiguous partial work, conflicting writers, pins and mount changes retain the claim.
- No registered age shortcut is available to unregistered payloads.

### 2.4 TASK-ed2fcb00f4ba0ee8-s1-t4 — Persist fair discovery per scope

Rotate scope priority after a full pass and persist bounded, generation-bound enumeration progress for each admitted scope. Resume wide roots across restarts and keep registered discovery moving when the pressure checkpoint pool is full.

**Acceptance checks:**
- Fixed scope lists rotate first priority across completed sweeps.
- Eligible entries past the first 4,096 names are discovered across bounded passes and restart.
- Invalid or replaced cursors restart discovery without granting eligibility.
- A page advances only after it is acknowledged against the same verified generation. Partial coverage remains explicit.

### 2.5 TASK-ed2fcb00f4ba0ee8-s1-t5 — Retire settled recovery records

Reconcile journals, manifests, receipts and progress records after durable authority settlement. Retry interrupted retirement in bounded work after positive absence under the scope guard. Retirement uses a bounded cursor independent of payload discovery.

**Acceptance checks:**
- Settled records are reclaimed and remain reclaimable after interruption.
- A live, ambiguous or foreign record remains untouched.
- Recovery under quota or control-write faults preserves settlement evidence until positive retirement eligibility is established.

### 2.6 TASK-ed2fcb00f4ba0ee8-s1-t6 — Add and qualify macOS APFS dedicated scopes

Use the existing Darwin daemon lifecycle with a native APFS volume backend. Verify backing volume identity, quota and shared-container pressure. Enable only after a real mutation and interruption qualification.

**Acceptance checks:**
- A scope reports verified pressure when its quota or its shared container prevents growth.
- Mount replacement, a nested foreign mount, a retained descriptor and an interrupted actor cannot bypass the authority fence.
- No destructive capability is exposed before recorded Darwin qualification.

### 2.7 TASK-ed2fcb00f4ba0ee8-s1-t7 — Add and qualify Windows NTFS dedicated scopes

Begin only when native Windows daemon lifecycle, IPC and packaging support is delivered. Add NTFS volume identity and containment and optionally qualify VHDX provisioning, keeping host backing pressure distinct.

**Acceptance checks:**
- The separately tracked native Windows daemon prerequisite is verified before build admission.
- Same- and cross-volume reparse points and mount substitutions cannot escape the admitted scope.
- Writer exclusion and restart-safe recovery pass on the NTFS deployment before activation.

## 3. Test-strategy coverage

| LLD strategy item | Covered by |
| :--- | :--- |
| Held-handle namespace move and substitution are blocked by a qualified mutation domain | `t1`, `t2` |
| Large registered tree resumes bounded cleanup under one authority claim | `t3` |
| Full passes alternate first scope and wide roots resume after restart | `t4` |
| Durable settlement retires only its own records and restart retries interrupted retirement | `t5` |
| Legacy claims, lease and pin races, unchanged age and pressure boundaries | `t2`, `t3`, `t5` |
| Native runtime qualification for exact filesystem and mandatory mutation boundary | `t2` |
| macOS APFS qualification with quota and shared-container pressure | `t6` |
| Windows NTFS qualification after native daemon support | `t7` |

## 4. References

- **[[c1]]** `prior-artifact` `docs/standalone/close-managed-temp-cleanup-containment-progress-E20261203ed2fcb00/S001/LLD.md#3-contract-details`
- **[[c2]]** `prior-artifact` `docs/standalone/close-managed-temp-cleanup-containment-progress-E20261203ed2fcb00/S001/LLD.md#6-error-paths`
- **[[c3]]** `prior-artifact` `docs/standalone/close-managed-temp-cleanup-containment-progress-E20261203ed2fcb00/S001/LLD.md#4-data-model-changes`
- **[[c4]]** `prior-artifact` `docs/standalone/close-managed-temp-cleanup-containment-progress-E20261203ed2fcb00/S001/LLD.md#8-migration`
