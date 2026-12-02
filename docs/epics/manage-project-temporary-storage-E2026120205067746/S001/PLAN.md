<!-- insrc:artifact PLAN-05067746c91deddd-s1 -->

# Plan: STORY-05067746c91deddd-s1

## Summary

**Epic:** `manage-project-temporary-storage`
**LLD run:** `wf-1796199143407-vzper9`
**LLD effective hash:** `cc012f3d99a2...`

Build one authority shared by daemon, MCP and standalone producers. Qualify canonical scope, crash-safe subprocess reservations, durable leases and holds, and overlap-safe claims before downstream Stories consume them.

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
| 1 | **`t1`** Resolve and bind managed scopes | M | — | — | unit: Canonical checkout aliases, nested inputs, worktree separation and full-path hash vectors.; integration: Independent local and daemon clients resolve matching roots.; integration: Daemon, MCP and local authority agree across conflicting startup temp settings and nested child overrides.; integration: Stable daemon scope is internal, separate from checkout keys, and discoverable after restart. | [[c1]] |
| 2 | **`t2`** Implement durable entry and lease lifecycle | M | — | `t1` | unit: Confirmed process exit, PID reuse, unknown liveness and expired live leases.; integration: Interrupted allocation and restart recovery preserve incomplete records. | [[c2]] |
| 3 | **`t3`** Protect launches and borrowers across process failure | M | — | `t2` | integration: Crash before spawn, before bind and after bind with first child or grandchild alive; gate and uncertainty preserve work. | [[c2]] [[c3]] |
| 4 | **`t4`** Implement evidence pin lifecycle | M | — | `t2` | unit: Release preserves retention class and pins.; integration: Ordinary evidence vs durable pin, authorized retirement and pin races with claims. | [[c2]] [[c4]] |
| 5 | **`t5`** Publish typed cleanup observations and recoverable claims | M | — | `t1`, `t2`, `t3`, `t4` | integration: Registration, renewal and pin races against cleanup claims on overlapping paths.; integration: Symlink, mount and root replacement fail closed.; integration: Payload and authority exhaustion, claim conflict and interrupted claim settlement. | [[c1]] [[c2]] [[c3]] [[c4]] |
| 6 | **`t6`** Expose repo-scoped MCP operations and readiness | M | — | `t1`, `t2`, `t3`, `t4`, `t5` | integration: Registered tool schema, repository admission, canonical key parity and scoped lease ownership. | [[c1]] [[c2]] [[c3]] [[c4]] [[c5]] |
| 7 | **`t7`** Qualify the ownership contract for consumers | M | — | `t5`, `t6` | integration: Authority contract qualification across guarded processes and filesystems. | [[c1]] [[c2]] [[c3]] [[c4]] [[c5]] |

### 2.1 TASK-05067746c91deddd-s1-t1 — Resolve and bind managed scopes

Add shared canonical checkout and daemon-scope resolution in the paths layer. Read or initialize one user-private authority binding with its configured state location, payload filesystem identity and disjoint daemon key. Require explicit isolated context for standalone tests. Preserve OS temp provenance through child overrides.

**Acceptance checks:**
- Golden hash, alias and worktree vectors match across daemon, local and scoped clients.
- A daemon restart retains the same internal scope; wrong identity and inherited ambient override cannot open a different namespace.

### 2.2 TASK-05067746c91deddd-s1-t2 — Implement durable entry and lease lifecycle

Publish versioned scope and entry state through a process-safe transaction boundary. Allocate before writes, renew with the current verified owner, preserve unknown liveness, and record completion and orphan inactivity conservatively across clock and restart changes.

**Acceptance checks:**
- A failed allocation exposes no unprotected writable path.
- Lease expiry or a reused PID cannot change ownership while liveness is uncertain; duplicate release preserves recorded class and time.

### 2.3 TASK-05067746c91deddd-s1-t3 — Protect launches and borrowers across process failure

Extend the existing owned launch seam with persistent pre-exec reservation, verified binding and a fail-closed gate. Close reservations only after verified never-started or drained proof and require every reservation to close before release. Qualify process identity per platform.

**Acceptance checks:**
- Crash before spawn, before binding and with a live grandchild keeps the allocation protected.
- An unsupported or uncertain platform result preserves ownership; EOF before authorization prevents the real child from executing.

### 2.4 TASK-05067746c91deddd-s1-t4 — Implement evidence pin lifecycle

Implement generation-safe pin and authorized retirement on the existing entry transaction boundary. Keep ordinary evidence retention based on durable inactivity. Record holds separately from lease ownership.

**Acceptance checks:**
- Release preserves pins and evidence class; unauthorized retirement fails.
- Retirement resumes ordinary evidence eligibility and is serialized with conflicting claim decisions.

### 2.5 TASK-05067746c91deddd-s1-t5 — Publish typed cleanup observations and recoverable claims

Expose scope enumeration and registered, proven-absent and uncertain observations with normalized target and identity. Acquire and settle versioned, overlapping claims through the writer and pin transaction. Keep Story 2 containment and eligibility policy outside this task.

**Acceptance checks:**
- A stale generation, ambiguous metadata or protection conflict cannot grant a claim.
- When payload space is exhausted, writable authority storage still grants claims. Authority exhaustion blocks deletion; interrupted claims remain fenced until verified settlement.

### 2.6 TASK-05067746c91deddd-s1-t6 — Expose repo-scoped MCP operations and readiness

Register documented resolve, allocate, renew, release, launch preparation, pin, retirement and non-mutating readiness operations. Enforce admitted repository scope and verified process/token binding through daemon IPC; leave daemon-only scope and sweep controls internal.

**Acceptance checks:**
- MCP and local resolution agree. Repo mismatch and stale launch token cannot allocate or bind.
- Readiness distinguishes ready, unsupported, scope-denied, unreachable and failed without writing payload.

### 2.7 TASK-05067746c91deddd-s1-t7 — Qualify the ownership contract for consumers

Exercise separately launched processes with an isolated authority and payload, including authority/payload exhaustion, filesystem identity replacement and restart recovery. Publish contract test evidence for S2 and S3.

**Acceptance checks:**
- No interrupted or corrupt state degrades into proven absence.
- Consumer-facing tests cover scope discovery, reservation and borrower lifecycle, pin/claim races and typed error propagation.
- Record the supported platform and authority conditions, contract outcome fixtures, and operator-visible blocked reasons alongside qualification.

## 3. Test-strategy coverage

| LLD strategy item | Covered by |
| :--- | :--- |
| Canonical checkout aliases, nested inputs, worktree separation and full-path hash vectors. | `t1` |
| Confirmed process exit, PID reuse, unknown liveness and expired live leases. | `t2` |
| Release preserves retention class and pins. | `t4` |
| Independent local and daemon clients resolve matching roots. | `t1` |
| Interrupted allocation and restart recovery preserve incomplete records. | `t2` |
| Registration, renewal and pin races against cleanup claims on overlapping paths. | `t5` |
| Symlink, mount and root replacement fail closed. | `t5` |
| Registered tool schema, repository admission, canonical key parity and scoped lease ownership. | `t6` |
| Daemon, MCP and local authority agree across conflicting startup temp settings and nested child overrides. | `t1` |
| Stable daemon scope is internal, separate from checkout keys, and discoverable after restart. | `t1` |
| Crash before spawn, before bind and after bind with first child or grandchild alive; gate and uncertainty preserve work. | `t3` |
| Payload and authority exhaustion, claim conflict and interrupted claim settlement. | `t5` |
| Ordinary evidence vs durable pin, authorized retirement and pin races with claims. | `t4` |

## 4. References

- **[[c1]]** `prior-artifact` `docs/epics/manage-project-temporary-storage-E2026120205067746/S001/LLD.md#3-contract-details`
- **[[c2]]** `prior-artifact` `docs/epics/manage-project-temporary-storage-E2026120205067746/S001/LLD.md#4-data-model-changes`
- **[[c3]]** `prior-artifact` `docs/epics/manage-project-temporary-storage-E2026120205067746/S001/LLD.md#6-interaction-with-shared-contracts`
- **[[c4]]** `prior-artifact` `docs/epics/manage-project-temporary-storage-E2026120205067746/S001/LLD.md#7-error-paths`
- **[[c5]]** `prior-artifact` `docs/epics/manage-project-temporary-storage-E2026120205067746/S001/LLD.md#8-test-strategy`
