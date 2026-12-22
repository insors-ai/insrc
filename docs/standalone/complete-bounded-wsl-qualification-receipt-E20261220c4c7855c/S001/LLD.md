<!-- insrc:artifact LLD-c4c7855c8e94acc5-s1 -->

# LLD: STORY-c4c7855c8e94acc5-s1 — Complete the bounded WSL qualification receipt

## Summary

**Epic:** `complete-bounded-wsl-qualification-receipt`
**HLD base run:** `wf-1797827888236-zgzkge`
**HLD effective hash:** `40cfad144a85...`

The protected WSL worker emits a bounded receipt after final verification and settlement. Windows validates it against the two exports it has already durably saved and acknowledges final success only after the supervisor exits cleanly.

## Contents

1. [HLD context](#1-hld-context)
2. [Contract details](#2-contract-details)
3. [Data model changes](#3-data-model-changes)
4. [Diagrams](#4-diagrams)
5. [Error paths](#5-error-paths)
6. [Test strategy](#6-test-strategy)
7. [Migration](#7-migration)
8. [Alternatives considered](#8-alternatives-considered)
9. [References](#9-references)

## 1. HLD context

**Framework:** Standalone feature — no parent HLD. Design directly against the repo, grounded on the s1 analyze passes. There are no HLD shared contracts to honour.
**Rollout phase:** standalone

## 2. Contract details

**Surface level:** internal

## 3. Data model changes

### 3.1 `Protected worker terminal receipt` — field-modify

One receipt for each successfully settled protected invocation, emitted by the Node worker on stdout for the WSL supervisor to relay to Windows. The JSON object carries phase passed, qualification false, caseCount, deletionConfirmed true, preDisposalEvidenceSha256 and terminalEvidenceSha256. Cap encoded worker stdout to the existing 256 KiB budget, including any terminator. The two digests each refer to exactly one export of the same invocation. The Windows controller owns the durable copies and accepts the protected receipt only if the case count matches the saved pre-disposal evidence and both digests equal its acknowledged exports. The protected receipt uses no output path; development fixtures that return file paths keep their own existing contract.

**Call sites:**
- `scripts/__tests__/fixtures/wsl-native-suite-entry.mjs`
- `scripts/__tests__/fixtures/wsl-qualification-control-launch.py`
- `scripts/__tests__/fixtures/wsl-qualification-export-controller.ps1`
- `scripts/wsl-native-protected-owner.mjs`

### 3.2 `Terminal disposition evidence` — invariant-change

Each protected run has one provisional terminal export owned by the protected scope. Keep deletionConfirmed false in that export. A saved, correlated final receipt is the Windows confirmation after supervisor closure. If final output cannot be confirmed, retain the existing pending or interrupted record and both available exports.

**Call sites:**
- `scripts/__tests__/fixtures/wsl-qualification-scope.py`
- `scripts/__tests__/fixtures/wsl-qualification-export-controller.ps1`

## 4. Diagrams

- [Sequence diagram](./sequence-diagram.html)

## 5. Error paths

**Error cases**

- **Worker output unavailable or invalid** (recoverable)
  - Detection: Require settled channel, clean worker exit, bounded JSON and exact successful receipt shape.
  - Response: Withhold the controller result and retain evidence already written.
  - User impact: The run remains unconfirmed.
- **Receipt disagrees with the Windows exports** (recoverable)
  - Detection: Compare both digests to the same-run acknowledgements and the integer case count to the saved case evidence.
  - Response: Withhold confirmation and keep exports for diagnosis.
  - User impact: The operator can inspect the saved artifacts.
- **Authority or owner closure check fails** (recoverable)
  - Detection: Existing admission, recheck, supervisor closure and settlement gates refuse the run.
  - Response: Keep the existing fail-closed path and pending disposition reporting.
  - User impact: Qualification remains incomplete.

**Edge cases**

| Input | Expected |
| :--- | :--- |
| Full evidence exceeds 256 KiB while within the existing evidence export limit. | Full evidence is exported and receipt size remains bounded. |

**Invariants to preserve**

- Keep the worker file-size and existing evidence budgets. [[c2]]
- Keep durable acknowledgement, signed authority and verified settlement before confirmation. [[c3]]

## 6. Test strategy

**Test framework:** `Existing TypeScript node:test runner and Windows/WSL VM qualification harness`

**Test levels**

- **contract** — Exercise receipt size and correlation with evidence larger than the worker limit, and reject bad receipt shape, digests and count.
  - Subjects: `Bounded protected receipt`, `Windows final receipt validation`
- **integration** — Verify closure and interrupted settlement behavior with existing owner tests.
  - Subjects: `scripts/__tests__/wsl-native-cases.test.ts`, `scripts/__tests__/wsl-qualification-disposal.test.ts`
- **live** — Run the complete matrix using the exact cold-built candidate and enrolled harness on the Windows VM.
  - Subjects: `70 passing cases`, `Both verified exports`, `Successful supervisor closure`, `Validated final receipt and confirmed disposition`

**Acceptance mapping**

| Criterion | Proving tests |
| :--- | :--- |
| `ac1` | `Emit a bounded receipt for multi-megabyte full evidence` |
| `ac2` | `Reject invalid receipt, missing export, digest or count mismatch and failed closure` |
| `ac3` | `Complete actual Windows/WSL matrix with final verified disposition within the existing signed interval` |

## 7. Migration

**State before:** The s1 structural map shows a protected worker result file followed by the final stdout summary.

**State after:** The matched qualification harness and Windows controller exchange a bounded receipt tied to the saved exports.

**Zero downtime:** yes — **Data rewrite:** no

**Steps**

1. Stage and enroll the matching frozen fixture and controller as one test candidate using the existing enrollment procedure. — ✕ non-rollbackable

**Backward compat:** Existing evidence and receipts remain readable as historical artifacts. An older runner requires its matching controller and current approved enrollment. Previously consumed authority sequences remain consumed.

## 8. Alternatives considered

### 8.1 a1: Bounded protected receipt — **CHOSEN**

Use the existing evidence exports and a compact final receipt.

Keep one protected receipt per successful run, referencing both existing evidence exports by digest. Preserve the development file contract.

### 8.2 a2: Chunked duplicate result archive

Store a manifest and bounded result chunks.

Keep the existing evidence exports and add a separate full result artifact made of bounded chunks correlated by a manifest.

**Rejected because:** A chunked archive can meet the limits but adds a second persistence lifecycle.

## 9. References

- **[[c1]]** `code` `scripts/__tests__/fixtures/wsl-native-suite-entry.mjs`
- **[[c2]]** `code` `scripts/__tests__/fixtures/wsl-qualification-control-launch.py`
- **[[c3]]** `code` `scripts/__tests__/fixtures/wsl-qualification-scope.py`
- **[[c4]]** `code` `scripts/__tests__/fixtures/wsl-qualification-export-controller.ps1`
- **[[c5]]** `code` `scripts/wsl-native-protected-owner.mjs`
- **[[c6]]** `code` `scripts/__tests__/wsl-native-cases.test.ts`
- **[[c7]]** `code` `scripts/__tests__/wsl-qualification-disposal.test.ts`
- **[[c8]]** `prior-artifact` `docs/standalone/complete-bounded-wsl-qualification-receipt-E20261220c4c7855c/ISSUE.md`
