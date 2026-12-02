<!-- insrc:artifact PLAN-05067746c91deddd-s3 -->

# Plan: STORY-05067746c91deddd-s3

## Summary

**Epic:** `manage-project-temporary-storage`
**LLD run:** `wf-1796198802973-128yrq`
**LLD effective hash:** `cc012f3d99a2...`

Ship one ordered managed-temp action contract through canonical steering, daemon refresh and packaged host setup. Verify admitted readiness and the failure behavior for each supported host and runtime combination.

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
| 1 | **`t1`** Define the canonical action and readiness contract | M | — | — | integration: Guidance actions and capability matrix; integration: Exact ordered action oracle including reserve, quiescence, evidence hold and retirement. | [[c1]] [[c2]] |
| 2 | **`t2`** Propagate through daemon refresh | S | — | `t1` | integration: Marked refresh preservation | [[c2]] [[c3]] |
| 3 | **`t3`** Preserve packaged host parity | M | — | `t1` | integration: Packaged steering parity | [[c2]] [[c3]] |
| 4 | **`t4`** Qualify live and mixed-version readiness with package smoke | M | — | `t2`, `t3` | integration: Mixed MCP and daemon versions, missing host setup, admission denial, timeout and post-readiness operation errors.; integration: Daemon refresh and packaged host parity preserve user text with refresh repeated. | [[c1]] [[c2]] [[c3]] [[c4]] |

### 2.1 TASK-05067746c91deddd-s3-t1 — Define the canonical action and readiness contract

Consume the qualified Story 1 tool names and admitted readiness outcomes. Add an ordered action section covering resolve, allocate, supervised launch, renewal, quiescence, evidence and release; include authorized pin retirement and managed failure behavior.

**Acceptance checks:**
- The action oracle obligates allocation before writes and protected launch before child access.
- Ready alone enables the managed requirement. Missing tools, old backend, scope denial, offline and failed operation have explicit outcomes.

### 2.2 TASK-05067746c91deddd-s3-t2 — Propagate through daemon refresh

Use the existing managed markers and opted-in steering refresh. Preserve user-owned text and isolate outcome reporting for targets that cannot be refreshed.

**Acceptance checks:**
- Two refreshes produce the same managed text without changing adjacent content.
- Opted-out and failed targets report appropriate outcomes without enabling misleading guidance.

### 2.3 TASK-05067746c91deddd-s3-t3 — Preserve packaged host parity

Sync the VS Code steering asset and JetBrains resource from the canonical source through existing build paths. Validate that installed-host fallback includes conditional discovery before the daemon is available.

**Acceptance checks:**
- Packaged supported host payloads carry the same action order and outcomes.
- Offline host text remains useful without invoking tools unavailable to that host.

### 2.4 TASK-05067746c91deddd-s3-t4 — Qualify live and mixed-version readiness with package smoke

Exercise old and current MCP/daemon combinations, denied repo scopes, timeout and operation failure. Publish keyed action assertions for Story 4 to reuse when qualifying actual producer launch behavior.

**Acceptance checks:**
- Smoke checks show deployed steering matches the canonical block and real admitted tool behavior.
- A managed operation encountering failure creates no unmanaged output.
- Assert observed delivery from both packaged artifacts and a refreshed opted-in repo with a live admitted MCP connection.

## 3. Test-strategy coverage

| LLD strategy item | Covered by |
| :--- | :--- |
| Guidance actions and capability matrix | `t1` |
| Marked refresh preservation | `t2` |
| Packaged steering parity | `t3` |
| Exact ordered action oracle including reserve, quiescence, evidence hold and retirement. | `t1` |
| Mixed MCP and daemon versions, missing host setup, admission denial, timeout and post-readiness operation errors. | `t4` |
| Daemon refresh and packaged host parity preserve user text with refresh repeated. | `t4` |

## 4. References

- **[[c1]]** `prior-artifact` `docs/epics/manage-project-temporary-storage-E2026120205067746/S003/LLD.md#3-contract-details`
- **[[c2]]** `prior-artifact` `docs/epics/manage-project-temporary-storage-E2026120205067746/S003/LLD.md#4-data-model-changes`
- **[[c3]]** `prior-artifact` `docs/epics/manage-project-temporary-storage-E2026120205067746/S003/LLD.md#6-interaction-with-shared-contracts`
- **[[c4]]** `prior-artifact` `docs/epics/manage-project-temporary-storage-E2026120205067746/S003/LLD.md#7-error-paths`
