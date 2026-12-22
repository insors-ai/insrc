<!-- insrc:artifact PLAN-c4c7855c8e94acc5-s1 -->

# Plan: STORY-c4c7855c8e94acc5-s1

## Summary

**Epic:** `complete-bounded-wsl-qualification-receipt`
**LLD run:** `wf-1797827888236-zgzkge`
**LLD effective hash:** `40cfad144a85...`

The protected WSL worker hands the supervisor a bounded receipt after settlement. Windows verifies that receipt against the durable exports. The finished candidate is validated with the complete native matrix on the Windows VM.

## Contents

1. [Tasks](#1-tasks)
2. [Test-strategy coverage](#2-test-strategy-coverage)
3. [References](#3-references)

## 1. Tasks

| # | Task | Size | Status | Depends on | Tests | Derived from |
| :--- | :--- | :--- | :--- | :--- | :--- | :--- |
| 1 | **`t1`** Emit and relay a bounded protected worker receipt | S | — | — | unit: Bounded protected receipt with multi-megabyte evidence; integration: Refuse invalid worker receipt or failed worker closure; integration: WSL native cases regression suite | [[c1]] [[c2]] [[c3]] |
| 2 | **`t2`** Validate Windows confirmation against saved evidence | M | — | `t1` | integration: Windows final receipt correlation and refusal paths; integration: WSL qualification disposal regression suite | [[c1]] [[c2]] [[c3]] |
| 3 | **`t3`** Qualify the matched candidate in the Windows VM | M | — | `t2` | live: Complete Windows and WSL matrix with a verified final receipt | [[c3]] [[c4]] |

### 1.1 TASK-c4c7855c8e94acc5-s1-t1 — Emit and relay a bounded protected worker receipt

Replace the protected worker result file with a bounded JSON receipt and validate it at the WSL supervisor handoff.

**Acceptance checks:**
- A multi-megabyte evidence payload produces a bounded receipt with both settlement digests and the passed case count.
- Missing, malformed or oversized output, nonzero worker exit and unsettled channel are refused. Existing worker and evidence limits remain in force and development output remains compatible.

### 1.2 TASK-c4c7855c8e94acc5-s1-t2 — Validate Windows confirmation against saved evidence

Require supervisor closure and exact receipt correlation with the saved same-run evidence before persisting confirmation.

**Acceptance checks:**
- Both existing exports receive durable read-back acknowledgement. Windows verifies both digests and the successful case count before persisting the final receipt.
- Invalid or missing receipt or export, count or digest mismatch, and failed closure withhold confirmation and retain evidence.

### 1.3 TASK-c4c7855c8e94acc5-s1-t3 — Qualify the matched candidate in the Windows VM

Cold-build the exact candidate, stage and enroll its matching frozen harness and controller, then run and retain the full Windows and WSL validation.

**Acceptance checks:**
- All 70 planned cases pass with verified exports, owner and supervisor closure, and a verified final receipt within the existing signed interval.
- Verify 70 unique passing case IDs match the plan. Retain candidate and enrollment identity, phase timing, both export digests, final controller-result digest, and explicit verified disposition. Require fresh authority for retries.

## 2. Test-strategy coverage

| LLD strategy item | Covered by |
| :--- | :--- |
| Bounded protected receipt | `t1` |
| Windows final receipt validation | `t2` |
| scripts/__tests__/wsl-native-cases.test.ts | `t1` |
| scripts/__tests__/wsl-qualification-disposal.test.ts | `t2` |
| 70 passing cases | `t3` |
| Both verified exports | `t3` |
| Successful supervisor closure | `t3` |
| Validated final receipt and confirmed disposition | `t3` |

## 3. References

- **[[c1]]** `prior-artifact` `docs/standalone/complete-bounded-wsl-qualification-receipt-E20261220c4c7855c/S001/LLD.md#3-data-model-changes`
- **[[c2]]** `prior-artifact` `docs/standalone/complete-bounded-wsl-qualification-receipt-E20261220c4c7855c/S001/LLD.md#5-error-paths`
- **[[c3]]** `prior-artifact` `docs/standalone/complete-bounded-wsl-qualification-receipt-E20261220c4c7855c/S001/LLD.md#6-test-strategy`
- **[[c4]]** `prior-artifact` `docs/standalone/complete-bounded-wsl-qualification-receipt-E20261220c4c7855c/S001/LLD.md#7-migration`
