<!-- insrc:artifact LLD-7b5dedc8bfc78991-s1 -->

# LLD: STORY-7b5dedc8bfc78991-s1 — Design the approved fix for WSL native qualification exceeding the signed trust window. Profile and reduce runtime, preserve all safeguards.

## Summary

**Epic:** `complete-wsl-native-qualification-within-signed`
**HLD base run:** `wf-1797750777355-j98dc7`
**HLD effective hash:** `b3a57115c8e5...`

Measure elapsed time across protected-view preparation, case execution, final verification and settlement. Optimize the measured cost with the existing ordered case plan, signed trust window, and input and ownership checks. Qualify the complete run with both durable exports on the selected Windows and WSL host.

## Contents

1. [Epic impact analysis](#1-epic-impact-analysis)
2. [HLD context](#2-hld-context)
3. [Contract details](#3-contract-details)
4. [Error paths](#4-error-paths)
5. [Test strategy](#5-test-strategy)
6. [Migration](#6-migration)
7. [Alternatives considered](#7-alternatives-considered)
8. [References](#8-references)

## 1. Epic impact analysis

**Does not apply**: Standalone corrective story

## 2. HLD context

**Framework:** Standalone feature — no parent HLD. Design directly against the repo, grounded on the s1 analyze passes. There are no HLD shared contracts to honour.
**Rollout phase:** standalone

## 3. Contract details

**Surface level:** internal

## 4. Error paths

**Error cases**

- **Signed trust expires before settlement.** (recoverable)
  - Detection: The existing verifier rejects the expired trust record and the supervisor records the interrupted disposition.
  - Response: Close owned actors, retain the fixture and report the unavailable result.
  - User impact: Qualification remains pending.
- **Source or ownership changes during qualification.** (recoverable)
  - Detection: Existing integrity checks and ownership checks refuse a changed input or peer.
  - Response: Stop the run and retain its evidence and fixture disposition.
  - User impact: Fresh authorized qualification is required.

**Edge cases**

| Input | Expected |
| :--- | :--- |
| A valid run approaches expiry while verifying the final state. | All required checks and exports complete only within the current authority constraints. |

**Invariants to preserve**

- Case coverage, protected input verification, actor closure, and both export acknowledgements precede confirmed disposal. [[c1]]

## 5. Test strategy

**Test framework:** `Existing npm test coordinator and the Windows-hosted native qualification harness.`

**Test levels**

- **integration** — Check that the optimized path preserves protection, ordering and refusal behaviour.
  - Subjects: `Readiness, projection and native case checks`, `Expiry, mutation and peer-loss refusal`
- **live** — Compare measured elapsed phases and prove qualification within the existing trust window.
  - Subjects: `All 70 cases with zero required skips`, `Durable exports, confirmed actor closure and fixture disposal`
  - Fixtures: `Selected Windows VM and Ubuntu 24.04 WSL2`, `Fresh cold build and signed development grant`

**Acceptance mapping**

| Criterion | Proving tests |
| :--- | :--- |
| `ac1` | `Retain phase timing and all 70 successful required cases under the existing trust window.` |
| `ac2` | `Verify expiry and integrity still refuse, and verify both durable exports and confirmed disposition on success.` |

## 6. Migration

**State before:** The fixed fixture entry composes the suite and protected owner, and the privileged launcher opens the protected scope. The current host exhausted the signed window.

**State after:** The same private qualification interface completes the required case plan within that window and produces existing evidence formats.

**Zero downtime:** yes — **Data rewrite:** no

**Steps**

1. Build a fresh candidate, enroll the measured harness, issue its existing type of development grant, and compare the new run with the archived timing. — ↩ rollbackable

**Backward compat:** The public runtime interfaces and historical evidence formats are preserved.

## 7. Alternatives considered

### 7.1 a1: Optimize the existing private harness — **CHOSEN**

Measure the protected phases and remove verified redundant work.

Keep the current signed run and outputs. Collect bounded phase timings and optimize the measured bottleneck while preserving all checks and sequencing.

### 7.2 a2: Use a faster qualification host

Run the existing matrix on a faster approved Windows and WSL2 host.

Use an explicitly qualified Windows and WSL2 environment with more predictable storage and compute throughput. Keep the same runner contract.

**Rejected because:** Another host could supply evidence for its profile, while the current VM's failure would remain unresolved.

## 8. References

- **[[c1]]** `analyze-bundle` `s1`
- **[[c2]]** `prior-artifact` `ISSUE-7b5dedc8bfc78991`
- **[[c3]]** `doc` `docs/standalone/correct-wsl-native-qualification-ownership-coverage-E20261212fe2cd0ab/S001/evidence/dec20-wsl-enrollment-and-matrix-expiry.json`
