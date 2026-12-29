<!-- insrc:artifact PLAN-234a7cbf82f2e3df-s1 -->

# Plan: STORY-234a7cbf82f2e3df-s1

## Summary

**Epic:** `apply-macos-qualification-timing-installed-daemon`
**LLD run:** `wf-1798522421432-ixco9g`
**LLD effective hash:** `d100c12c95b8...`

Admit the fixed private timing profile inside the verified installed daemon, and capture the effective policy through the lifetime wrapper's readiness channel. Match those observations to the exact live installations before advancing the qualification transition. Use focused local tests and one isolated macOS UTM transition to verify the behavior and retain evidence for the release gate.

## Contents

1. [Epic impact analysis](#1-epic-impact-analysis)
2. [Tasks](#2-tasks)
3. [Test-strategy coverage](#3-test-strategy-coverage)
4. [References](#4-references)

## 1. Epic impact analysis

**Does not apply**: Standalone ISSUE, although its result supplies evidence for installer epic S8 T6.

## 2. Tasks

| # | Task | Size | Status | Depends on | Tests | Derived from |
| :--- | :--- | :--- | :--- | :--- | :--- | :--- |
| 1 | **`t1`** Admit private timing during installed-daemon boot | M | — | — | unit: Only a verified installed activation with the current private owner admits the fixed timing profile; unit: Normal unmanaged and migration paths cannot infer private timing from the ambient selector | [[c1]] [[c2]] |
| 2 | **`t2`** Retain timing evidence from the owned daemon fork | M | — | `t1` | integration: Private readiness rejects absent malformed mismatched and replayed daemon timing evidence; integration: The broker retains one matching daemon timing observation per expected endpoint; integration: The selected installed daemon reports its effective timing at readiness | [[c2]] [[c3]] [[c4]] |
| 3 | **`t3`** Require matching live-daemon evidence in exact qualification | M | — | `t2` | integration: The timing verdict matches exact inspected release instance and operation identity; integration: The exact runner correlates the live predecessor before switching endpoints | [[c3]] [[c4]] [[c5]] |
| 4 | **`t4`** Qualify one exact transition on macOS UTM | M | — | `t3` | smoke: An isolated macOS exact installer transition records process-local slow-vm timing for each required live daemon | [[c5]] [[c6]] |

### 2.1 TASK-234a7cbf82f2e3df-s1-t1 — Admit private timing during installed-daemon boot

Extend the private delivery client and broker role for daemon activation, then admit the fixed policy after the installed entry and live launch have been verified and before data lease acquisition and application import. Scope the call to the approved activation path. Exercise the existing normal, private normal, source and migration paths with focused tests.

**Acceptance checks:**
- A selected live private activation admits the owner-approved slow-vm profile in the exact child process before the data lease and application start.
- A missing or invalid private owner fails through the existing admission error and leaves no new lease or application startup.
- Ordinary managed, source and migration launches keep their existing behavior. An ambient selector cannot opt them into private timing.

### 2.2 TASK-234a7cbf82f2e3df-s1-t2 — Retain timing evidence from the owned daemon fork

Add the qualification-only readiness observation to the selected daemon and verify it in the installed lifetime wrapper. Reuse the admitted identity, owned IPC channel and broker scope for bounded delivery. Track the private receipt through closure and keep existing public status and shutdown frames compatible.

**Acceptance checks:**
- The daemon reads its effective profile and budget values at readiness and reports them with its PID on the owned child channel.
- The wrapper checks the PID, boot binding, readiness identity and policy before forwarding the record. Missing, malformed or unadmitted observations cannot pass.
- The broker correlates the record to its active phase and expected launch. An identical retry is idempotent before phase change. Stale or conflicting records are rejected without replacing prior evidence or exposing credentials.
- Ordinary readiness, migration, and graceful shutdown remain compatible, including if private submission fails.

### 2.3 TASK-234a7cbf82f2e3df-s1-t3 — Require matching live-daemon evidence in exact qualification

Match each required observation to the installed manager's independent release, operation and instance inspection while that endpoint is live. Wait for bounded evidence submission before changing the broker selection or stopping the final daemon. Extend exact timing evidence and targeted tests for delayed or failed submissions and endpoint rotation.

**Acceptance checks:**
- A predecessor and successor selected for proof each have one matching observation for their own installed daemon identity and operation.
- A role-delivery entry, stale side of the transition, wrong release or instance, absent record and normal policy cannot satisfy the slow-profile proof.
- Reused launch and retained shutdown evidence, failure records and closure behavior stay intact. Existing exact normal-profile and native-control runs retain their scope.
- An observation racing predecessor-to-successor selection is either collected under the matching live predecessor or rejected within the existing owned budget. The scenario cannot silently proceed without it.

### 2.4 TASK-234a7cbf82f2e3df-s1-t4 — Qualify one exact transition on macOS UTM

After focused local validation, preflight frozen proof-capable inputs with distinct release identities, exact source provenance and a dedicated VM qualification home. Run one private slow-vm transition on the SSD-backed macOS UTM guest with no concurrent guest qualification. Verify the protected installation sentinel and confirm owned cleanup before another guest run. Retain the precise sealed identity and timing evidence for S8 T6.

**Acceptance checks:**
- The run records source, release, target, Node runtime, artifacts, evidence scope and owned closure for the exact native scenario.
- The exact live predecessor and successor report slow-vm with the expected effective budget values; installation, upgrade and owned shutdown evidence agree with those instances.
- Historical evidence remains attributed to its original candidate. A blocked or partially verified run cannot establish this proof.
- The protected installation sentinel is unchanged and the two sealed release identities and daemon instances are independently distinguishable.

## 3. Test-strategy coverage

| LLD strategy item | Covered by |
| :--- | :--- |
| Only a verified installed activation with the current private owner admits the fixed timing profile | `t1` |
| Normal unmanaged and migration paths cannot infer private timing from the ambient selector | `t1` |
| Private readiness rejects absent malformed mismatched and replayed daemon timing evidence | `t2` |
| The broker retains one matching daemon timing observation per expected endpoint | `t2` |
| The selected installed daemon reports its effective timing at readiness | `t2` |
| The timing verdict matches exact inspected release instance and operation identity | `t3` |
| An isolated macOS exact installer transition records process-local slow-vm timing for each required live daemon | `t4` |

## 4. References

- **[[c1]]** `prior-artifact` `docs/standalone/apply-macos-qualification-timing-installed-daemon-E20261229234a7cbf/S001/LLD.md:39-57`
- **[[c2]]** `prior-artifact` `docs/standalone/apply-macos-qualification-timing-installed-daemon-E20261229234a7cbf/S001/LLD.md:59-79`
- **[[c3]]** `prior-artifact` `docs/standalone/apply-macos-qualification-timing-installed-daemon-E20261229234a7cbf/S001/LLD.md:81-126`
- **[[c4]]** `prior-artifact` `docs/standalone/apply-macos-qualification-timing-installed-daemon-E20261229234a7cbf/S001/LLD.md:132-164`
- **[[c5]]** `prior-artifact` `docs/standalone/apply-macos-qualification-timing-installed-daemon-E20261229234a7cbf/S001/LLD.md:166-191`
- **[[c6]]** `prior-artifact` `docs/standalone/apply-macos-qualification-timing-installed-daemon-E20261229234a7cbf/S001/LLD.md:193-206`
