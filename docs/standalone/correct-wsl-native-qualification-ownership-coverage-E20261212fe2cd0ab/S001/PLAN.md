<!-- insrc:artifact PLAN-fe2cd0ab52d3ed65-s1 -->

# Plan: STORY-fe2cd0ab52d3ed65-s1

## Summary

**Epic:** `correct-wsl-native-qualification-ownership-coverage`
**LLD run:** `wf-1797082197442-9htj5z`
**LLD effective hash:** `e7b06ae2cd5c...`

Build a protected execution view for the private WSL native qualification suite and retain the original fixture owner until evidence export and disposal settle. Verify credential overwrite in the isolated service. Rebuild the exact corrected source and run the complete native matrix on Windows-hosted WSL with genuine qualification authority.

## Contents

1. [Epic impact analysis](#1-epic-impact-analysis)
2. [Tasks](#2-tasks)
3. [Test-strategy coverage](#3-test-strategy-coverage)
4. [References](#4-references)

## 1. Epic impact analysis

**Does not apply**: Standalone defect story

## 2. Tasks

| # | Task | Size | Status | Depends on | Tests | Derived from |
| :--- | :--- | :--- | :--- | :--- | :--- | :--- |
| 1 | **`t1`** Verify WSL readiness and establish the trusted supervisor | M | — | — | live: Selected WSL host readiness and enrolled-user privilege verification | [[c1]] [[c3]] |
| 2 | **`t2`** Create and verify the protected execution view | L | — | `t1` | integration: Protected view byte correspondence, write rejection and dependency resolution | [[c1]] [[c2]] [[c3]] |
| 3 | **`t3`** Integrate native actor and image accounting | L | — | `t2` | integration: Owned process image accounting and kernel closure | [[c1]] [[c2]] [[c4]] |
| 4 | **`t4`** Verify credential overwrite and failure cleanup | S | — | `t3` | integration: Isolated credential overwrite, absence verification and failure cleanup | [[c1]] [[c4]] |
| 5 | **`t5`** Retain original fixture authority through export and disposal | L | — | `t2`, `t3` | integration: Original fixture identity, export acknowledgement and confined disposal | [[c1]] [[c3]] [[c5]] |
| 6 | **`t6`** Validate the corrected harness and versioned evidence | M | — | `t4`, `t5` | smoke: Qualification compatibility, historical evidence and diagram consistency | [[c1]] [[c4]] [[c5]] |
| 7 | **`t7`** Prepare the exact corrected WSL candidate and grant | M | — | `t6` | live: Cold WSL build, inventory and genuine grant binding | [[c1]] [[c5]] [[c6]] |
| 8 | **`t8`** Run the complete WSL matrix and retain corrected evidence | L | — | `t7` | live: Complete native matrix, durable exports and terminal closure | [[c1]] [[c5]] [[c6]] |

### 2.1 TASK-fe2cd0ab52d3ed65-s1-t1 — Verify WSL readiness and establish the trusted supervisor

Prove fixed qualification-only bootstrap, protected storage and namespace capabilities on the selected Windows-hosted WSL distro. Bind the supervisor to this invocation and verify privilege drop and bounded shutdown.

**Acceptance checks:**
- Readiness records the actual distro, UID, ext4 binding and required kernel capability outcomes.
- Failed prerequisites stop before native execution. Fixed helper bytes and the live control peer are authenticated.

### 2.2 TASK-fe2cd0ab52d3ed65-s1-t2 — Create and verify the protected execution view

Project independent candidate, official runtime, harness and declared platform baseline files into the closed read-only view. Record exact byte correspondence, link topology, safe metadata and protected identities.

**Acceptance checks:**
- The immutable copy matches the admitted logical inventory and revised harness fingerprint.
- Cases receive only the protected view and owned noexec ext4 fixture. Source drift and unexplained images make the run unavailable.
- Independent backing inodes have no writable alias or source hardlink. Verify protections from the enrolled execution identity.

### 2.3 TASK-fe2cd0ab52d3ed65-s1-t3 — Integrate native actor and image accounting

Run the fixed case plan through the protected view as the enrolled user. Account for actual executable images across addons, shared libraries, helper processes and services, including short-lived actors, and prove process closure.

**Acceptance checks:**
- All expected protected identities correlate to their owned actors. Unknown identities or incomplete accounting fail qualification.
- Every required case has an outcome, and kernel observations prove service and descendant closure.

### 2.4 TASK-fe2cd0ab52d3ed65-s1-t4 — Verify credential overwrite and failure cleanup

Exercise a distinct second synthetic value on the same service and account, verify read-back, then delete and confirm absence within the isolated service session.

**Acceptance checks:**
- Real Secret Service evidence confirms creation, overwrite, read-back, deletion and absence.
- Failed mutation paths attempt cleanup and accurately report its outcome. Evidence contains no secret values.

### 2.5 TASK-fe2cd0ab52d3ed65-s1-t5 — Retain original fixture authority through export and disposal

Keep the original parent and run handles live across actor closure, durable evidence export, original-run disposal and terminal settlement. Bind acknowledgements to the current run and exact evidence bytes.

**Acceptance checks:**
- Disposal follows actor closure, genuine context recheck and durable export acknowledgement.
- Replacement, lost ownership or mismatched acknowledgement refuses disposal. Unrelated data stays intact and actual partial progress is reported.
- Identity mismatch preserves unrelated data and yields no success receipt. Interruption records retained or partial disposition.

### 2.6 TASK-fe2cd0ab52d3ed65-s1-t6 — Validate the corrected harness and versioned evidence

Verify defensive invariants through the owned coordinator, including protected-view identity, persistent execution accounting, live disposal confinement, export order and credential failure handling. Keep historical evidence readable under its original guarantees.

**Acceptance checks:**
- Defensive checks use owned fresh fixtures and require explicit refusal or preservation at the relevant boundary.
- Existing qualification, inventory and evidence checks pass, with applicable Linux and macOS compatibility recorded.

### 2.7 TASK-fe2cd0ab52d3ed65-s1-t7 — Prepare the exact corrected WSL candidate and grant

Build the approved source cold on enrolled WSL ext4 with official pinned tooling. Freeze the harness and baseline, measure the candidate and issue fresh genuine qualification authority.

**Acceptance checks:**
- Record exact commit, cold build, runtime and inventory identities. Verify revised harness fingerprint, current binding and monotonic floors.

### 2.8 TASK-fe2cd0ab52d3ed65-s1-t8 — Run the complete WSL matrix and retain corrected evidence

Run all required native cases on the authenticated candidate. Retain pre-disposal and terminal exports, actual process and original fixture disposition, and the corrected qualification result.

**Acceptance checks:**
- Evidence binds the exact source, inventory, protected view, genuine grant and complete required case results.
- Required native cases have zero skips. Both evidence exports and actual verified disposal and process closure are retained. Final BUILD approval follows complete story validation.

## 3. Test-strategy coverage

| LLD strategy item | Covered by |
| :--- | :--- |
| Existing wsl-native-cases.test.ts genuine qualification checks and full required plan accounting | `t6`, `t8` |
| Versioned evidence: no v1 result upgrades, replayed/mismatched exports refuse, owner close/disposal sequence is once-only | `t5`, `t6` |
| Source subject unchanged; revised real harness fingerprint and floors required | `t7` |
| Admitted initializer/helper marker is observed and an alternate marker is never produced after forced original-source replace/restore or in-place writes | `t2`, `t3` |
| Tampering with the protected view as the enrolled UID fails, including pre-existing write FDs to original source and symlink/hardlink/ancestor aliases | `t2` |
| Relative dependency/ORIGIN resolution and internal library loads stay inside independently copied immutable material | `t2`, `t3` |
| Declared file-image accounting covers Node, Python and short-lived helper/shared-library children before they exit, including transient load/unload; unobserved descendants and unknown/deleted images refuse | `t3`, `t8` |
| Replace each ancestor, namespace or run entry at every protected handoff boundary; compare original held FD identity and preserve unrelated sibling contents | `t5` |
| Protected original host parent is inaccessible to case UID; cases inherit only namespace-local fixture FDs; cross-mount rename/hardlink transplant and proc/FD escape attempts cannot import an outside sibling | `t1`, `t5` |
| Quarantine no-replace collision, source-entry swap, foreign mount, links, hardlink anomaly and original-context drift refuse before recursive erase | `t5` |
| Exporter loss before acknowledgement preserves fixtures; exact acknowledgement proceeds; wrong run/bytes/stage/replay and controller restart cannot authorize deletion | `t5` |
| Failure during disposal records partial progress, preserves unrelated data and never returns deletionConfirmed=true | `t5` |
| Actual keytar/Secret Service absent -> create A -> read A -> update same account to distinct B -> read B -> delete -> absent on the same private session | `t4`, `t8` |
| Failures before/after each mutating stage, including a write that persists then rejects, trigger cleanup obligation and cannot pass | `t4` |
| Update/delete/readback/service death yields accurate unconfirmed cleanup and kernel-proven closure or an unavailable result | `t3`, `t4` |
| Outputs and logs contain no generated secret, encoded value or secret-derived hash | `t4` |
| Actual privileged fixed setup/namespace readiness, non-root cases and original ext4 fixture device/UUID with separately recorded view mount IDs | `t1`, `t8` |
| Fresh cold official Node 22.22.1/npm/headers build, full candidate/dependency/native inventory and genuine current signed installer/qualification authority | `t7` |
| Complete current native case plan, including addons, shared libraries, all fixed helper execution and real credential update | `t8` |
| Actual per-descendant executable-image observation; use an owned fixed Linux-x64 supervisor synchronized at exec/file-backed executable mapping/unmap/exit events and tracking all threads/children, not a final Node-only maps sample. Observer starts before application entry, records mapping identities from held objects, distinguishes Node anonymous JIT mappings, and refuses unknown/untraced mapping mechanisms. No generic attach-by-PID route; only spawned owned cases. Protected closed view is the preventive execution boundary while this observer supplies complete accounting. | `t3`, `t8` |
| Durable full pre-disposal evidence export, original-run disposal, terminal export, protected-view teardown and actual outer-controller wait/reap evidence | `t5`, `t8` |
| Build/typecheck and affected existing inventory/plan/admission tests on Linux | `t6` |
| Source/build compatibility on macOS for shared script import/packaging paths; root WSL view/disposal has no Darwin fallback | `t6` |
| Preserve shipped model-definition validator regression behavior and daemon/client IPC payloads | `t6` |
| Inspect generated ownership diagram/source and required ordered-flow documentation against actual lifecycle changes | `t6` |

## 4. References

- **[[c1]]** `prior-artifact` `docs/standalone/correct-wsl-native-qualification-ownership-coverage-E20261212fe2cd0ab/S001/LLD.md:35`
- **[[c2]]** `prior-artifact` `docs/standalone/correct-wsl-native-qualification-ownership-coverage-E20261212fe2cd0ab/S001/LLD.md:117`
- **[[c3]]** `prior-artifact` `docs/standalone/correct-wsl-native-qualification-ownership-coverage-E20261212fe2cd0ab/S001/LLD.md:180`
- **[[c4]]** `prior-artifact` `docs/standalone/correct-wsl-native-qualification-ownership-coverage-E20261212fe2cd0ab/S001/LLD.md:245`
- **[[c5]]** `prior-artifact` `docs/standalone/correct-wsl-native-qualification-ownership-coverage-E20261212fe2cd0ab/S001/LLD.md:281`
- **[[c6]]** `prior-artifact` `docs/standalone/correct-wsl-native-qualification-ownership-coverage-E20261212fe2cd0ab/S001/LLD.md:300`
