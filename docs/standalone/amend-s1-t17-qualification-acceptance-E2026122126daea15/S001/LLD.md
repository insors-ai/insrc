<!-- insrc:artifact LLD-26daea15e41531ca-s1 -->

# LLD: STORY-26daea15e41531ca-s1 — Amend S1 T17 qualification acceptance

## Summary

**Epic:** `amend-s1-t17-qualification-acceptance`
**HLD base run:** `wf-1797880046437-5aibko`
**HLD effective hash:** `26daea15e415...`

Amend S1 T17 acceptance to use the verified sequence 27 receipts after the WSL disk move. Preserve the original T16 baseline and require cumulative BUILD approval after validation.

## Contents

1. [HLD context](#1-hld-context)
2. [Contract details](#2-contract-details)
3. [Error paths](#3-error-paths)
4. [Test strategy](#4-test-strategy)
5. [Alternatives considered](#5-alternatives-considered)
6. [References](#6-references)

## 1. HLD context

**Framework:** Documentation-only standalone change to the acceptance criteria of S1 T17.
**Rollout phase:** undefined

## 2. Contract details

**Surface level:** internal

## 3. Error paths

**Error cases**

- **Incomplete or inconsistent receipt** (recoverable)
  - Detection: Static receipt and digest check
  - Response: Leave T17 open and report missing evidence
  - User impact: S1 remains open

## 4. Test strategy

**Test framework:** `Read-only evidence checks`

**Test levels**

- **unit** — Check the documentation and retained evidence
  - Subjects: `Case count and receipt digests`, `Original build logs`, `Approval order`, `Relative citations`

**Acceptance mapping**

| Criterion | Proving tests |
| :--- | :--- |
| `ac1` | `Verify existing receipts without rerunning native tests` |

## 5. Alternatives considered

### 5.1 a1: Amend T17 acceptance — **CHOSEN**

Recognize replacement measured context

Revise the acceptance criteria in the governed S1 plan and cite existing receipts.

### 5.2 a2: Record addendum alone

Capture context without revising acceptance

Add evidence rationale in the reconciliation narrative and retain the current plan wording.

**Rejected because:** An evidence addendum alone leaves the T17 acceptance mismatch.

## 6. References

- **[[c1]]** `doc` `docs/epics/deliver-native-windows-daemon-E20261206b96c4010/S001/PLAN.md`
- **[[c2]]** `doc` `docs/epics/deliver-native-windows-daemon-E20261206b96c4010/S001/T16-IMPLEMENTATION.md`
- **[[c3]]** `doc` `docs/epics/deliver-native-windows-daemon-E20261206b96c4010/S001/evidence/s1-t17-merged-2026-12-21/README.md`
- **[[c4]]** `doc` `docs/epics/deliver-native-windows-daemon-E20261206b96c4010/evidence/s1-build-approval-cadence-2026-12-07.json`
