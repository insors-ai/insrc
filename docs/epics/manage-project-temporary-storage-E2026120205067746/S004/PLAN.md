<!-- insrc:artifact PLAN-05067746c91deddd-s4 -->

# Plan: STORY-05067746c91deddd-s4

## Summary

**Epic:** `manage-project-temporary-storage`
**LLD run:** `wf-1796198797371-isbgg0`
**LLD effective hash:** `cc012f3d99a2...`

Cut over controlled producers after the shared authority, sweep telemetry and agent guidance are qualified. Use verified child scope, independently classified caches and a crash-safe evidence handoff, then prove the outcome with real native evidence readers and correlated sweeps.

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
| 1 | **`t1`** Audit producer coverage and provenance | M | — | — | integration: Producer inventory coverage; integration: Source scan plus producer matrix against wrappers, fixed-location exclusions, and tsx cache behavior. | [[c1]] [[c2]] |
| 2 | **`t2`** Route daemon, provider, IDE and tool producers | M | — | `t1` | integration: Concurrent project and daemon-scope routing | [[c1]] [[c2]] [[c3]] |
| 3 | **`t3`** Route the test coordinator and effective child caches | M | — | `t1` | integration: Child scoped environment and ownership; integration: Two real scope contexts and daemonless harness with nested children and verified effective temp and cache writes. | [[c1]] [[c2]] [[c3]] |
| 4 | **`t4`** Implement crash-safe native VS Code evidence handoff | M | — | `t3` | integration: Native VS Code cache and evidence; smoke: Evidence export and blocked launch recovery; integration: Real native report reader before and after eligible cache cleanup, protected live group, and handoff failure at each publication boundary. | [[c2]] [[c3]] [[c4]] |
| 5 | **`t5`** Qualify the end-to-end cutover | M | — | `t2`, `t3`, `t4` | integration: Legacy unmanaged sentinel; integration: Both cleanup modes and persistent pressure; smoke: Packaged host guidance/producer parity; integration: Fresh sweep ID and scope coverage plus targeted on-disk evidence and cache assertions.; integration: Historical unmanaged sentinel and old published path remain accessible after both modes. | [[c1]] [[c2]] [[c3]] [[c4]] [[c5]] |

### 2.1 TASK-05067746c91deddd-s4-t1 — Audit producer coverage and provenance

Use the approved Story 1, 2 and 3 contracts. Confirm the producer matrix against direct temp paths, wrapper callers and effective child cache options. Record scope, class, owner, child launch and disposal for each covered entry point and justify fixed locations by owner and filesystem invariant.

**Acceptance checks:**
- Every observed daemon, provider, tool, CLI and controlled test family has a migration row or explicit fixed-location decision.
- Parallel project work and explicitly projectless work have distinct mappings.

### 2.2 TASK-05067746c91deddd-s4-t2 — Route daemon, provider, IDE and tool producers

Apply managed scope, classification and pre-exec launch protection at actual provider, direct IDE, daemon validation/analyzer, built-in tool, workflow and source qualification seams. Keep operation/child provenance, ownership and existing explicit disposition and trust paths.

**Acceptance checks:**
- Failure before verified binding cannot start real writes and no shared environment is mutated.
- Active or uncertain subprocesses retain protection, and reports still resolve through their normal readers.

### 2.3 TASK-05067746c91deddd-s4-t3 — Route the test coordinator and effective child caches

Integrate coordinator-owned runs, nested fixtures and native launches with the shared authority in daemon and deliberately isolated standalone runs. Allocate scratch, test-run evidence and actual regenerable tsx cache separately, using verified tool-level overrides where needed.

**Acceptance checks:**
- Tests observe actual writes inside the correct entry for two checkouts and standalone paths.
- Existing runner lifecycle and child process-group ownership remain effective.

### 2.4 TASK-05067746c91deddd-s4-t4 — Implement crash-safe native VS Code evidence handoff

Drain and prove the VS Code group, enumerate required evidence, verify and publish a stable compatibility-shaped evidence generation, then release original scratch and separately reclaimable cache. Persist handoff intent so recovery reconciles the published generation before release.

**Acceptance checks:**
- A real report reader opens equivalent published files before and after cache reclamation.
- Every crash boundary leaves protected source or a complete visible evidence generation.

### 2.5 TASK-05067746c91deddd-s4-t5 — Qualify the end-to-end cutover

Run real native and scoped producer fixtures and verify Story 3 host guidance, Story 2 fresh sweep correlation and target-level outcomes. Exercise normal and pressure modes, unaffected unmanaged paths and active or uncertain ownership. Compare outputs through existing consumers.

**Acceptance checks:**
- Matching sweep ID, volume and covered scope plus direct filesystem assertions prove which cache was reclaimed and which evidence survived.
- Packaged and daemonless routes use the approved contract; old published references and unmanaged sentinel remain readable.
- Require evidence via the existing native report consumer and capture cache path outcomes separately for each exercised run.

## 3. Test-strategy coverage

| LLD strategy item | Covered by |
| :--- | :--- |
| Producer inventory coverage | `t1` |
| Concurrent project and daemon-scope routing | `t2` |
| Child scoped environment and ownership | `t3` |
| Native VS Code cache and evidence | `t4` |
| Legacy unmanaged sentinel | `t5` |
| Both cleanup modes and persistent pressure | `t5` |
| Packaged host guidance/producer parity | `t5` |
| Evidence export and blocked launch recovery | `t4` |
| Two real scope contexts and daemonless harness with nested children and verified effective temp and cache writes. | `t3` |
| Source scan plus producer matrix against wrappers, fixed-location exclusions, and tsx cache behavior. | `t1` |
| Real native report reader before and after eligible cache cleanup, protected live group, and handoff failure at each publication boundary. | `t4` |
| Fresh sweep ID and scope coverage plus targeted on-disk evidence and cache assertions. | `t5` |
| Historical unmanaged sentinel and old published path remain accessible after both modes. | `t5` |

## 4. References

- **[[c1]]** `prior-artifact` `docs/epics/manage-project-temporary-storage-E2026120205067746/S004/LLD.md#3-contract-details`
- **[[c2]]** `prior-artifact` `docs/epics/manage-project-temporary-storage-E2026120205067746/S004/LLD.md#4-data-model-changes`
- **[[c3]]** `prior-artifact` `docs/epics/manage-project-temporary-storage-E2026120205067746/S004/LLD.md#6-interaction-with-shared-contracts`
- **[[c4]]** `prior-artifact` `docs/epics/manage-project-temporary-storage-E2026120205067746/S004/LLD.md#7-error-paths`
- **[[c5]]** `prior-artifact` `docs/epics/manage-project-temporary-storage-E2026120205067746/S004/LLD.md#8-test-strategy`
