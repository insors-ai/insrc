<!-- insrc:artifact PLAN-7b5dedc8bfc78991-s1 -->

# Plan: STORY-7b5dedc8bfc78991-s1

## Summary

**Epic:** `complete-wsl-native-qualification-within-signed`
**LLD run:** `wf-1797750777355-j98dc7`
**LLD effective hash:** `b3a57115c8e5...`

Measure where a live Windows and WSL qualification run spends its time, then reduce the dominant cost while preserving the existing checks. Completion requires a fresh 70-case run with both durable exports and verified fixture disposal within the signed trust window.

## Contents

1. [Epic impact analysis](#1-epic-impact-analysis)
2. [Tasks](#2-tasks)
3. [Test-strategy coverage](#3-test-strategy-coverage)
4. [References](#4-references)

## 1. Epic impact analysis

**Does not apply**: Standalone fix

## 2. Tasks

| # | Task | Size | Status | Depends on | Tests | Derived from |
| :--- | :--- | :--- | :--- | :--- | :--- | :--- |
| 1 | **`t1`** Measure the Windows and WSL qualification runtime | M | — | — | live: Qualification phase timings and bottleneck evidence | [[c1]] |
| 2 | **`t2`** Reduce the measured qualification cost | M | — | `t1` | integration: Protected qualification checks and performance comparison | [[c1]] |
| 3 | **`t3`** Qualify the complete matrix | M | — | `t2` | live: Complete timed Windows and WSL native matrix | [[c1]] |

### 2.1 TASK-7b5dedc8bfc78991-s1-t1 — Measure the Windows and WSL qualification runtime

Collect monotonic elapsed time around preparation, case checks and execution, final verification and settlement using the existing private harness.

**Acceptance checks:**
- Retain attributable timings for preparation and executed cases, and identify the measured bottleneck. Record reached and unreached phases explicitly.

### 2.2 TASK-7b5dedc8bfc78991-s1-t2 — Reduce the measured qualification cost

Apply an equivalent optimization at the measured bottleneck and verify the existing safety checks.

**Acceptance checks:**
- Show a reduction at the measured bottleneck. Verify exact inputs, order, trust expiry, ownership and refusal behaviour.

### 2.3 TASK-7b5dedc8bfc78991-s1-t3 — Qualify the complete matrix

Cold-build and enroll the updated harness, then run all required native cases with signed development authority.

**Acceptance checks:**
- All 70 cases pass within existing trust validity with zero skips. Retain durable exports, actor closure and confirmed fixture disposal.

## 3. Test-strategy coverage

| LLD strategy item | Covered by |
| :--- | :--- |
| Readiness, projection and native case checks | `t2` |
| Expiry, mutation and peer-loss refusal | `t2` |
| All 70 cases with zero required skips | `t3` |
| Durable exports, confirmed actor closure and fixture disposal | `t3` |

## 4. References

- **[[c1]]** `prior-artifact` `LLD-7b5dedc8bfc78991-s1`
