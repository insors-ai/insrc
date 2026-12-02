<!-- insrc:artifact PLAN-70a5cdf485d5d5d1-s1 -->

# Plan: STORY-70a5cdf485d5d5d1-s1

## Summary

**Epic:** `restore-managed-temp-protection-launch-handoff`
**LLD run:** `wf-1796223015020-g31ylg`
**LLD effective hash:** `b621665d6e1c...`

Preserve durable registry protection before changing the cleanup and launch consumers. Validate pre-exec authorization and crash recovery independently, then qualify the real MCP path, retained-data upgrades, and scope isolation.

## Contents

1. [Epic impact analysis](#1-epic-impact-analysis)
2. [Tasks](#2-tasks)
3. [Test-strategy coverage](#3-test-strategy-coverage)
4. [References](#4-references)

## 1. Epic impact analysis

**Does not apply**: Standalone corrective work item anchored to an ISSUE.

## 2. Tasks

| # | Task | Size | Status | Depends on | Tests | Derived from |
| :--- | :--- | :--- | :--- | :--- | :--- | :--- |
| 1 | **`t1`** Require complete durable registry records | M | — | — | unit: Omitted claim and launch metadata blocks mutation and deletion claims; unit: Only complete legacy records migrate under the scope guard | [[c1]] [[c3]] |
| 2 | **`t2`** Recover cleanup claims from the authority | M | — | `t1` | integration: Restart discovers a durable claim with no returned ID; integration: Original absence after interrupted quarantine preserves the claim | [[c1]] [[c3]] [[c5]] |
| 3 | **`t3`** Require durable one-shot authorization before native exec | M | — | `t1` | integration: Premature, repeated and wrong-scope arm cannot start another command; integration: Native exec requires the exact durable arm | [[c1]] [[c2]] [[c3]] |
| 4 | **`t4`** Reconcile supervised launches after restart | M | — | `t3` | integration: Restart discovers and settles verified never-started or drained launches; integration: Missing or mismatched receipt keeps an armed launch protected | [[c1]] [[c2]] [[c3]] |
| 5 | **`t5`** Connect the owning MCP host to supervised launch | M | — | `t3`, `t4` | integration: MCP allocate, prepare, launch, drain and release uses one authenticated actor; integration: Unavailable launch host and mismatched peer or checkout deny execution | [[c1]] [[c2]] [[c4]] |
| 6 | **`t6`** Qualify readiness and existing temp parent provisioning | M | — | `t5` | integration: Existing 0775 parent upgrades through explicit provisioning with files intact; integration: Launch readiness distinguishes a missing supervisor, unsupported protocol and an operational launch path | [[c1]] [[c3]] [[c4]] |
| 7 | **`t7`** Recover retention and isolate scope discovery faults | M | — | `t1` | unit: Released and orphaned entries wait a provable full interval across boot changes; unit: A corrupt scope is reported while healthy scopes remain discoverable | [[c1]] [[c3]] [[c5]] |
| 8 | **`t8`** Qualify the complete corrective authority path | M | — | `t2`, `t6`, `t7` | integration: MCP allocate, prepare, launch, drain and release uses one authenticated actor; integration: Restart discovers a durable claim with no returned ID; integration: Independent worker and producer fixtures preserve evidence across drain and separate storage failures | [[c1]] [[c2]] [[c4]] [[c5]] |

### 2.1 TASK-70a5cdf485d5d5d1-s1-t1 — Require complete durable registry records

Require explicit safety fields and verify stored ownership before guarded migration. Preserve incomplete and unresolved legacy records without inventing proof.

**Acceptance checks:**
- Omitting claims or launches yields scoped uncertainty and denies mutations.
- Complete legacy records migrate atomically with protection preserved.

### 2.2 TASK-70a5cdf485d5d5d1-s1-t2 — Recover cleanup claims from the authority

Persist claimant, target and quarantine identity with the grant. Expose outstanding claims and verify settlement against proof tied to the same generation. Leave native traversal and hourly sweeps to the cleanup story.

**Acceptance checks:**
- A new worker discovers a durable fence after the granting worker exits without returning its ID.
- Original-path absence after quarantine preserves the fence until a qualified outcome is verified.

### 2.3 TASK-70a5cdf485d5d5d1-s1-t3 — Require durable one-shot authorization before native exec

Add the exact monitor bind, reserve-and-run and prepared consumption, and a durable arm proof for the native supervisor. Qualify the authority-to-native handshake with the existing process wrapper.

**Acceptance checks:**
- The native supervisor starts only after the exact monitor bind and durable arm for the reservation.
- Premature, repeated and wrong-scope arm cannot start another command.

### 2.4 TASK-70a5cdf485d5d5d1-s1-t4 — Reconcile supervised launches after restart

Enumerate unsettled records, validate the version-specific never-started rule or exact monitor drain receipt, and transition the lease only after every launch is settled.

**Acceptance checks:**
- Restart discovers and settles verified never-started or drained launches.
- An armed launch with missing or mismatched proof remains protected after restart.

### 2.5 TASK-70a5cdf485d5d5d1-s1-t5 — Connect the owning MCP host to supervised launch

Route an admitted prepared reservation through the existing owning peer and authorized host execution boundary. Preserve repository scope checks and require verified drain before release.

**Acceptance checks:**
- MCP allocate, prepare, launch, drain and release uses one authenticated actor.
- An unavailable execution path and mismatched actor or scope fail closed.

### 2.6 TASK-70a5cdf485d5d5d1-s1-t6 — Qualify readiness and existing temp parent provisioning

Add an intended-operation readiness probe that exercises the installed launch prerequisites without writing. Document and exercise the explicit owner-verified permission upgrade while preserving existing content.

**Acceptance checks:**
- An existing 0775 test parent upgrades through explicit provisioning with files intact.
- Launch readiness distinguishes a missing supervisor, unsupported protocol and an operational launch path.

### 2.7 TASK-70a5cdf485d5d5d1-s1-t7 — Recover retention and isolate scope discovery faults

Preserve original completion and record a conservative current-boot observation for inactive content. Enumerate healthy scopes alongside scoped faults while retaining global binding checks.

**Acceptance checks:**
- Released and orphaned entries wait a provable full interval across boot changes.
- A corrupt scope is reported while healthy scopes remain discoverable.

### 2.8 TASK-70a5cdf485d5d5d1-s1-t8 — Qualify the complete corrective authority path

Exercise supported host launch, independent producer and claimant restart, separate authority and payload storage, and documented upgrade boundaries. Record unsupported cases for consumer stories.

**Acceptance checks:**
- Exercise independent claimant restart with a lost claim result, evidence hold retention, native process-tree drain, and separate payload and authority exhaustion decisions.
- Record supported platform, tested upgrade, and remaining consumer boundaries for cleanup, steering, and adoption.

## 3. Test-strategy coverage

| LLD strategy item | Covered by |
| :--- | :--- |
| Omitted claim and launch metadata blocks mutation and deletion claims | `t1` |
| Only complete legacy records migrate under the scope guard | `t1` |
| Released and orphaned entries wait a provable full interval across boot changes | `t7` |
| A corrupt scope is reported while healthy scopes remain discoverable | `t7` |
| MCP allocate, prepare, launch, drain and release uses one authenticated actor | `t5`, `t8` |
| Premature, repeated and wrong-scope arm cannot start another command | `t3` |
| Restart discovers and settles verified never-started or drained launches | `t4` |
| Restart discovers a durable claim with no returned ID | `t2`, `t8` |
| Original absence after interrupted quarantine preserves the claim | `t2` |
| Existing 0775 parent upgrades through explicit provisioning with files intact | `t6` |
| Launch readiness distinguishes a missing supervisor, unsupported protocol and an operational launch path | `t6` |

## 4. References

- **[[c1]]** `prior-artifact` `LLD s1 Contract details and approved correction scope`
- **[[c2]]** `prior-artifact` `LLD s1 Supervised launch sequence and one-shot authorization`
- **[[c3]]** `prior-artifact` `LLD s1 Registry, proof, retention and discovery data model`
- **[[c4]]** `prior-artifact` `LLD s1 Readiness, error handling and migration`
- **[[c5]]** `prior-artifact` `LLD s1 Test strategy and acceptance mapping`
