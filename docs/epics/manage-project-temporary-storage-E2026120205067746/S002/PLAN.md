<!-- insrc:artifact PLAN-05067746c91deddd-s2 -->

# Plan: STORY-05067746c91deddd-s2

## Summary

**Epic:** `manage-project-temporary-storage`
**LLD run:** `wf-1796198791597-spv9c3`
**LLD effective hash:** `cc012f3d99a2...`

Build the separately supervised temp sweeper after Story 1's contract is qualified. Keep destructive removal platform-gated, and publish correlated sweep status and persistent pressure alerts without changing cadence, configured retention or admission.

## Contents

1. [Epic impact analysis](#1-epic-impact-analysis)
2. [Tasks](#2-tasks)
3. [Test-strategy coverage](#3-test-strategy-coverage)
4. [References](#4-references)

## 1. Epic impact analysis

**Does not apply**: No Story of the Epic has an approved BUILD.

## 2. Tasks

| # | Task | Size | Status | Depends on | Tests | Derived from |
| :--- | :--- | :--- | :--- | :--- | :--- | :--- |
| 1 | **`t1`** Implement retention and pressure policy | M | — | — | unit: Threshold and class policy; integration: Confirmed orphan anchor, interval boundary, and registered normal-only policy. | [[c1]] [[c2]] |
| 2 | **`t2`** Implement bounded unregistered stability tracking | M | — | `t1` | unit: Unregistered stability; integration: Checkpoint rotation, large subtree progress and descendant change during resumed scans. | [[c2]] [[c3]] |
| 3 | **`t3`** Qualify contained removal and restart settlement | M | — | `t1` | integration: Lease/pin races; integration: Mount and traversal exclusion; integration: No destructive call after conflict; verified handling of root/path changes, same-device mount boundaries and partial deletion. | [[c2]] [[c4]] |
| 4 | **`t4`** Supervise the daemon sweep and integrate policy with claims | M | — | `t2`, `t3` | integration: Interruption and restart | [[c1]] [[c2]] [[c3]] [[c4]] |
| 5 | **`t5`** Expose correlated diagnostics and local pressure alerts | M | — | `t4` | integration: Alert and status; integration: Real local CLI or IDE consumer on reconnect; current partial pressure plus failed delivery leaves cadence and admission unchanged.; integration: Full control volume keeps blocked and stale numeric status distinct. | [[c1]] [[c5]] |

### 2.1 TASK-05067746c91deddd-s2-t1 — Implement retention and pressure policy

Consume S1's approved scope, inactivity and claim contracts after its build qualification. Add positive typed cadence and class retention configuration, monotonic/conservative time evaluation and same-filesystem usage samples.

**Acceptance checks:**
- Hourly default, scratch 1h/cache 1d/evidence 7d, exactly 85% normal and greater than 85% pressure.
- Normal mode only considers registered confirmed-inactive entries. An invalid starting sample blocks a cleanup pass.

### 2.2 TASK-05067746c91deddd-s2-t2 — Implement bounded unregistered stability tracking

Use restart-safe per-filesystem checkpoints, stable subtree identity and fair per-scope traversal. Separate partial traversal progress from complete comparable observations. Reset on uncertain time, identity, coverage or descendant change.

**Acceptance checks:**
- A pressure candidate needs complete equivalent observations separated by at least 24h.
- Fair rotation preserves progress under backlog and reports persistently unqualifiable candidates.

### 2.3 TASK-05067746c91deddd-s2-t3 — Qualify contained removal and restart settlement

Implement the platform-qualified native containment boundary around a granted S1 claim. Revalidate scope, relative handle identities and mount traversal, account for removal or quarantine on the same filesystem, and retain unresolved claims after interruption. Gate destructive startup by qualification.

**Acceptance checks:**
- A conflict, mount substitution, symlink, or unproven platform never reaches destructive traversal.
- Restart verifies original, moved or incomplete state before retiring a claim; unsupported combinations report disabled destructive cleanup.
- Keep each OS destructive path disabled until a real filesystem with mount boundaries and interrupted deletion passes qualification.

### 2.4 TASK-05067746c91deddd-s2-t4 — Supervise the daemon sweep and integrate policy with claims

Start a dedicated worker when the authority is ready. Keep one sweep per filesystem with bounded resource use and an orderly shutdown. Re-enumerate admitted project and daemon scopes and record partial causes; keep blocked attempts visible when control storage is full.

**Acceptance checks:**
- No overlapping sweep occurs for one filesystem. Interruptions keep durable claims protected.
- Unregistered eligibility never enters normal mode and no candidate bypasses the authority fence.

### 2.5 TASK-05067746c91deddd-s2-t5 — Expose correlated diagnostics and local pressure alerts

Extend daemon status to serve the latest attempt separately from past completed metrics and surface pressure in a real local operator view. Deduplicate by sweep ID, including reconnect, and keep blocked status in memory when persistence is unavailable.

**Acceptance checks:**
- Post-sweep pressure alerts without changing cadence, class windows or admission, including measurable pressure on a partial scan.
- Status differentiates incomplete or stale results from a new completed sweep.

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

## 4. References

- **[[c1]]** `prior-artifact` `docs/epics/manage-project-temporary-storage-E2026120205067746/S002/LLD.md#3-contract-details`
- **[[c2]]** `prior-artifact` `docs/epics/manage-project-temporary-storage-E2026120205067746/S002/LLD.md#4-data-model-changes`
- **[[c3]]** `prior-artifact` `docs/epics/manage-project-temporary-storage-E2026120205067746/S002/LLD.md#6-interaction-with-shared-contracts`
- **[[c4]]** `prior-artifact` `docs/epics/manage-project-temporary-storage-E2026120205067746/S002/LLD.md#7-error-paths`
- **[[c5]]** `prior-artifact` `docs/epics/manage-project-temporary-storage-E2026120205067746/S002/LLD.md#8-test-strategy`
