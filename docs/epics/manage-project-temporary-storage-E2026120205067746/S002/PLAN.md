<!-- insrc:artifact PLAN-05067746c91deddd-s2 -->

# Plan: STORY-05067746c91deddd-s2

## Summary

**Epic:** `manage-project-temporary-storage`
**LLD run:** `wf-1796234772279-xi6zz0`
**LLD effective hash:** `cc012f3d99a2...`

Build the S2 sweeper against the completed S1 authority. Establish conservative retention and whole-subtree proof, then qualify contained removal with durable claim receipts before enabling the supervised worker. Publish scoped faults and measured local pressure through the approved reporting policy.

## Contents

1. [Epic impact analysis](#1-epic-impact-analysis)
2. [Tasks](#2-tasks)
3. [Test-strategy coverage](#3-test-strategy-coverage)
4. [References](#4-references)

## 1. Epic impact analysis

**Stories covered:** `s1`

S1 completed all seven original tasks. Its separately completed corrective build qualified typed scope discovery, durable retention and recovery, and native launch drain. S2 consumes the authority as implemented: reconcile launch and inactivity state before classifying, use retentionAnchor for elapsed time, distinguish scope faults from global binding failure, recover claims by authority enumeration, and supply a native claim-bound verifier for removal. S2 owns whole-subtree stability, contained native removal, scheduling and coverage. The HLD interface sketches predate the corrective build. This LLD records the current consumer signatures under the same capabilities and ownership boundaries.

**Sources:**
- docs/epics/manage-project-temporary-storage-E2026120205067746/S001/BUILD.md
- docs/epics/manage-project-temporary-storage-E2026120205067746/S001/TESTS.md
- docs/epics/manage-project-temporary-storage-E2026120205067746/S001/LLD.md
- docs/standalone/restore-managed-temp-protection-launch-handoff-E2026120270a5cdf4/S001/BUILD.md
- docs/standalone/restore-managed-temp-protection-launch-handoff-E2026120270a5cdf4/S001/QUALIFICATION.md
- src/shared/managed-temp-authority.ts
- src/shared/managed-temp-ownership.ts

## 2. Tasks

| # | Task | Size | Status | Depends on | Tests | Derived from |
| :--- | :--- | :--- | :--- | :--- | :--- | :--- |
| 1 | **`t1`** Implement retention and pressure policy | M | approved r1 | — | unit: Threshold and class policy; integration: Confirmed orphan anchor, interval boundary, and registered normal-only policy.; integration: Registered retention survives reboot and requires a full proven current-boot interval. | [[c1]] [[c2]] [[c3]] |
| 2 | **`t2`** Implement bounded unregistered stability tracking | M | approved r1 | `t1` | unit: Unregistered stability; integration: Checkpoint rotation, large subtree progress and descendant change during resumed scans. | [[c2]] [[c3]] |
| 3 | **`t3`** Qualify contained removal and restart settlement | L | approved r1 | `t2` | integration: Lease/pin races; integration: Mount and traversal exclusion; integration: No destructive call after conflict; verified handling of root/path changes, same-device mount boundaries and partial deletion.; integration: A stable root with a changed descendant is rejected at native handoff.; integration: Restart recovers a lost claim result and verifies the exact quarantine and removal receipt. | [[c2]] [[c4]] [[c3]] |
| 4 | **`t4`** Supervise the daemon sweep and integrate policy with claims | M | approved r1 | `t2`, `t3` | integration: Interruption and restart; integration: Worker replacement within one PID waits for prior native actor quiescence. | [[c1]] [[c2]] [[c3]] [[c4]] |
| 5 | **`t5`** Expose correlated diagnostics and local pressure alerts | M | approved r1 | `t4` | integration: Alert and status; integration: Real local CLI or IDE consumer on reconnect; current partial pressure plus failed delivery leaves cadence and admission unchanged.; integration: Full control volume keeps blocked and stale numeric status distinct.; integration: A scoped discovery or refresh fault reports partial coverage while healthy scopes progress. | [[c1]] [[c5]] [[c3]] [[c4]] |

### 2.1 TASK-05067746c91deddd-s2-t1 — Implement retention and pressure policy

Consume S1's approved scope, inactivity and claim contracts after its build qualification. Add positive typed cadence and class retention configuration, monotonic/conservative time evaluation and same-filesystem usage samples. Refresh S1 inactivity before eligibility snapshots and evaluate retentionAnchor on the same boot and clock basis. Preserve inactiveAt as original completion evidence.

**Acceptance checks:**
- Hourly default, scratch 1h/cache 1d/evidence 7d, exactly 85% normal and greater than 85% pressure.
- Normal mode only considers registered confirmed-inactive entries. An invalid starting sample blocks a cleanup pass.
- After reboot require a complete provable interval on the current durable anchor. Uncertain elapsed time leaves the entry protected.

### 2.2 TASK-05067746c91deddd-s2-t2 — Implement bounded unregistered stability tracking

Use restart-safe per-filesystem checkpoints, stable subtree identity and fair per-scope traversal. Separate partial traversal progress from complete comparable observations. Reset on uncertain time, identity, coverage or descendant change. Produce the completed whole-subtree evidence consumed by t3. Carry root, target, descendants, mount evidence and comparable observation timestamps into the native handoff.

**Acceptance checks:**
- A pressure candidate needs complete equivalent observations separated by at least 24h.
- Fair rotation preserves progress under backlog and reports persistently unqualifiable candidates.
- Partial coverage, a changed descendant or lost comparability invalidates the current stability proof.

### 2.3 TASK-05067746c91deddd-s2-t3 — Qualify contained removal and restart settlement

Implement the platform-qualified native containment boundary around a granted S1 claim. Revalidate scope, relative handle identities and mount traversal, account for removal or quarantine on the same filesystem, and retain unresolved claims after interruption. Gate destructive startup by qualification. Use the authority-selected quarantine path and a durable, claim-bound native receipt verified through the S1 callback. Revalidate t2’s completed subtree proof at the native boundary. Qualify recovery against original, quarantine and interrupted removal states.

**Acceptance checks:**
- A conflict, mount substitution, symlink, or unproven platform never reaches destructive traversal.
- Restart verifies original, moved or incomplete state before retiring a claim; unsupported combinations report disabled destructive cleanup.
- Keep each OS destructive path disabled until a real filesystem with mount boundaries and interrupted deletion passes qualification.
- A changed descendant blocks even when the top-level target identity is unchanged.
- Mount-qualified removal returns a durable receipt tied to the claim generation and both paths. Wrong, absent or ambiguous proof retains the fence.

### 2.4 TASK-05067746c91deddd-s2-t4 — Supervise the daemon sweep and integrate policy with claims

Start a dedicated worker when the authority is ready. Keep one sweep per filesystem with bounded resource use and an orderly shutdown. Re-enumerate admitted project and daemon scopes and record partial causes; keep blocked attempts visible when control storage is full. Consume listScopes() with scope faults, apply current daemon project admission, and refresh inactivity. After a valid initial sample, enumerate durable claims before fresh claims and establish prior worker and native actor quiescence even when worker generations share a PID.

**Acceptance checks:**
- No overlapping sweep occurs for one filesystem. Interruptions keep durable claims protected.
- Unregistered eligibility never enters normal mode and no candidate bypasses the authority fence.
- One scoped failure preserves healthy scope progress. Global binding failure blocks the pass.
- A replacement worker can recover a lost claim result without a second native actor starting for the same fence.

### 2.5 TASK-05067746c91deddd-s2-t5 — Expose correlated diagnostics and local pressure alerts

Extend daemon status to serve the latest attempt separately from past completed metrics and surface pressure in a real local operator view. Deduplicate by sweep ID, including reconnect, and keep blocked status in memory when persistence is unavailable. Publish scoped discovery and refresh faults as partial coverage and global binding failures as blocked attempts. Retain the previous valid volume report when the latest sample cannot be verified.

**Acceptance checks:**
- Post-sweep pressure alerts without changing cadence, class windows or admission, including measurable pressure on a partial scan.
- Status differentiates incomplete or stale results from a new completed sweep.
- A valid post-sample above 85% drives the existing local alert even when scoped faults limit coverage.

## 3. Test-strategy coverage

| LLD strategy item | Covered by |
| :--- | :--- |
| Threshold and class policy | `t1` |
| Unregistered stability | `t2` |
| Lease/pin races | `t3` |
| Interruption and restart | `t4` |
| Alert and status | `t5` |
| Mount and traversal exclusion | `t3` |
| Confirmed orphan anchor, interval boundary, and registered normal-only policy. | `t1` |
| Checkpoint rotation, large subtree progress and descendant change during resumed scans. | `t2` |
| No destructive call after conflict; verified handling of root/path changes, same-device mount boundaries and partial deletion. | `t3` |
| Real local CLI or IDE consumer on reconnect; current partial pressure plus failed delivery leaves cadence and admission unchanged. | `t5` |
| Full control volume keeps blocked and stale numeric status distinct. | `t5` |
| Registered retention survives reboot and requires a full proven current-boot interval. | `t1` |
| A stable root with a changed descendant is rejected at native handoff. | `t3` |
| Restart recovers a lost claim result and verifies the exact quarantine and removal receipt. | `t3` |
| Worker replacement within one PID waits for prior native actor quiescence. | `t4` |
| A scoped discovery or refresh fault reports partial coverage while healthy scopes progress. | `t5` |

## 4. References

- **[[c1]]** `prior-artifact` `docs/epics/manage-project-temporary-storage-E2026120205067746/S002/LLD.md#3-contract-details`
- **[[c2]]** `prior-artifact` `docs/epics/manage-project-temporary-storage-E2026120205067746/S002/LLD.md#4-data-model-changes`
- **[[c3]]** `prior-artifact` `docs/epics/manage-project-temporary-storage-E2026120205067746/S002/LLD.md#6-interaction-with-shared-contracts`
- **[[c4]]** `prior-artifact` `docs/epics/manage-project-temporary-storage-E2026120205067746/S002/LLD.md#7-error-paths`
- **[[c5]]** `prior-artifact` `docs/epics/manage-project-temporary-storage-E2026120205067746/S002/LLD.md#8-test-strategy`
