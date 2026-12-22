<!-- insrc:artifact LLD-40446ed6c53a56e3-s1 -->

# LLD: STORY-40446ed6c53a56e3-s1 — Reclaim disposable installer qualification files after verified closure

## Summary

**Epic:** `reclaim-disposable-installer-qualification-files-after`
**HLD base run:** `wf-1797959940103-q7c6j8`
**HLD effective hash:** `9b90ce77b4bd...`

Native qualification reclaims generated files from an exclusively controlled VM workspace after the phase and its dependencies have closed. The Ollama worker records the final identities of logs it owns after publishing child exit. Qualification retains that evidence, resumes interrupted retirement, and uses a fresh sealed candidate to execute changed build inputs.

## Contents

1. [Epic impact analysis](#1-epic-impact-analysis)
2. [HLD context](#2-hld-context)
3. [Contract details](#3-contract-details)
4. [Data model changes](#4-data-model-changes)
5. [Diagrams](#5-diagrams)
6. [Error paths](#6-error-paths)
7. [Test strategy](#7-test-strategy)
8. [Migration](#8-migration)
9. [Alternatives considered](#9-alternatives-considered)
10. [References](#10-references)

## 1. Epic impact analysis

**Does not apply**.

## 2. HLD context

**Framework:** Standalone feature — no parent HLD. Design directly against the repo, grounded on the s1 analyze passes. There are no HLD shared contracts to honour.
**Rollout phase:** standalone

## 3. Contract details

**Surface level:** internal-shared

### 3.1 `runRetainedQualificationPhase`

```typescript
runRetainedQualificationPhase(config: QualificationCycle, phaseId: string, supervisor?: SupervisorTiming): Promise<RetainedPhaseOutcome>
```

**Parameters:**
- `config: QualificationCycle` — Frozen phase order, source, workspace, environment, and evidence paths.
- `phaseId: string` — Admitted phase to execute or replay.
- `supervisor: SupervisorTiming` _(optional)_ — Existing guest supervisor timing budget.

**Returns:** `RetainedPhaseOutcome` — Original outcome when replayed or a newly verified phase result.

**Errors:**
- `Closure or inventory error` when The phase holder, daemon, transport, or dependency evidence is missing or a path differs from its admitted identity.

**Preconditions:**
- The VM qualification account controls the fresh, owner-private workspace for the lifetime of the phase and retirement.
- Launching a phase requires the runner, source, and sealed candidate to agree.

**Postconditions:**
- Generated paths are reclaimed only after verified closure.
- Retained results, owner journals and shared fixtures remain available.

### 3.2 `executeOllamaServiceWorker`

```typescript
executeOllamaServiceWorker(location: InstallationLocation, recordRelativePath: string, options: ServiceWorkerOptions): Promise<void>
```

**Parameters:**
- `location: InstallationLocation` — Private installation owning the worker.
- `recordRelativePath: string` — Path of the admitted service attempt.
- `options: ServiceWorkerOptions` — Qualified native target and existing internal test seams.

**Returns:** `void` — Worker execution completed.

**Errors:**
- `Receipt publication or closure error` when Log metadata or journal publication cannot be verified.

**Preconditions:**
- The worker holds the existing admitted service lock and opens each log exclusively.

**Postconditions:**
- The verified child exit record is published before supplemental log evidence.
- A log receipt binds the final active and optional rotated log identities to the existing service admission.

## 4. Data model changes

### 4.1 `Ollama worker log ownership receipt` — new

One service admission owns zero or one optional receipt. A receipt names one active and zero or one rotated log by fixed role and sealed file identity. The worker publishes it under its existing lock after the child exit record. The qualification reader requires a matching admission, worker exit, released lock and exact file identity. The private receipt resides in the parent of the existing log directory and leaves attempt and exit record formats readable by older runtimes.

**Call sites:**
- `src/installer/ollama-service-worker.ts`
- `src/installer/ollama-service-records.ts`
- `scripts/run-installer-qualification-cycle.mjs`

### 4.2 `Disposable phase inventory` — invariant-change

Every eligible path comes from the admitted workspace inventory or a verified worker receipt. New retirement uses the pinned workspace and directory handles and unlinks verified leaves without moving them. Single-link files retain their original metadata until removal. Surviving hard links require the saved content proof when link counts change. Retry treats an already absent inventoried entry as completed and re-verifies everything still present. Previously staged single-link entries without independent evidence stay available for controlled one-time reclamation.

**Call sites:**
- `scripts/installer-qualification-workspace.mjs`
- `scripts/installer-qualification-empty-workspace.py`
- `scripts/run-installer-qualification-cycle.mjs`

## 5. Diagrams

- [Sequence diagram](./sequence-diagram.html)

## 6. Error paths

**Error cases**

- **A path differs from the recorded file identity or an unknown entry is present.** (recoverable)
  - Detection: The directory-handle traversal compares each extant entry against its bound inventory and verifies receipt-bound logs.
  - Response: Stop retirement and preserve unverified files.
  - User impact: The phase outcome is retained and the next phase waits for reconciliation.
- **Log ownership receipt publication fails.** (recoverable)
  - Detection: The worker's exclusive durable publication reports an error after it writes the child exit fact.
  - Response: Preserve the child exit record. Require independent proof before retiring any new or rotated log.
  - User impact: Lifecycle inspection can still read child exit. Qualification cleanup can remain pending.
- **The next live phase is requested with the old sealed candidate and changed build inputs.** (recoverable)
  - Detection: The checkout and candidate admission compare canonical source location, commit and clean build inputs.
  - Response: Refuse to launch and preserve old reports. Stage a fresh signed or otherwise qualified sealed candidate before the next live run.
  - User impact: Existing phases can be audited, and live qualification remains bound to its candidate.

**Edge cases**

| Input | Expected |
| :--- | :--- |
| A previously admitted leaf is absent after interruption. | Continue after verifying every remaining path. Keep the original stored outcome. |
| An older worker has no log receipt. | Reclaim unchanged originally inventoried files with verified closure. Preserve logs with unverified new identities. |
| A former private staging directory has an unresolved moved file. | Preserve the workspace until authorized reclamation verifies the old evidence. Never infer ownership from the staging directory timestamp. |

**Invariants to preserve**

- The exact live phase must run from the frozen candidate checkout with unchanged tracked build inputs. [[c1]]
- The original outcome and phase evidence remain replayable without starting the worker again or lowering the free-space reserve. [[c2]]
- The published child exit fact remains separate from log ownership evidence and compatible with existing installation readers. [[c3]]

## 7. Test strategy

**Test framework:** `Node.js node:test with tsx and the existing private-runtime worker fixture`

**Test levels**

- **integration** — Exercise closed worker log rotation and confirm that child exit is already durable when the receipt is published.
  - Subjects: `scripts/__tests__/installer-qualification-cycle.test.ts: Verify receipt-bound rotation, reject replacements and preserve legacy unverified logs.`, `src/installer/__tests__/ollama-production-worker.test.ts: Verify real worker rotation, existing two-log layout, and exit-before-receipt ordering.`
  - Fixtures: `Existing private Node 22 worker and sealed qualification fixtures.`
- **unit** — Verify uninterrupted and resumed cleanup and exercise exclusive-workspace ownership.
  - Subjects: `scripts/__tests__/installer-qualification-cycle.test.ts: Resume from a partially emptied workspace, preserve a changed remaining entry and refuse an unresolved legacy stage.`
- **live** — Verify the macOS and Linux phase boundary once a fresh candidate is sealed.
  - Subjects: `Run native phases serially on macOS UTM and Linux OrbStack with the shared USB disk. Record preserved evidence, reclaimed phase files, and the original reserve before advancing.`

**Acceptance mapping**

| Criterion | Proving tests |
| :--- | :--- |
| `ac1` | `Verify receipt-bound rotation and child exit ordering. Preserve an unverified replacement and a legacy log with a new inode.` |
| `ac2` | `Resume from an interrupted retirement and return the same original outcome while protecting retained data.` |
| `ac3` | `Run separate platform qualifications from freshly sealed source, using the existing free-space floor.` |

## 8. Migration

**State before:** Existing exact reports replay against the originally frozen candidate. The native qualification scripts inventory and stage disposable files. Older worker attempts and terminal facts can be read without an ownership receipt, as shown by the worker and cycle analyze bundles.

**State after:** Current workers additionally emit a private receipt. Cleanup uses original inventory and receipt-bound identities, resumes a partially emptied workspace, and leaves unverifiable prior staging entries intact. New live phases use a candidate sealed from the changed source.

**Zero downtime:** yes — **Data rewrite:** no

**Steps**

1. Retain original outcomes, owner journals and candidate evidence. Verify that a confirmed legacy phase can replay when its former disposable workspace is already absent or safely emptied. — ↩ rollbackable
2. Use the recorded worker receipt when available and preserve the original path and file-identity fallback for older workers. Keep existing exit journals compatible. — ↩ rollbackable
3. Publish and qualify a fresh sealed candidate for live phases using the revised source. Run the macOS and Linux guests serially. — ↩ rollbackable

**Backward compat:** No public API or previous service record format changes. Old retained outcomes remain readable. Automatic deletion requires the evidence actually available for that phase.

## 9. Alternatives considered

### 9.1 a1: Worker receipts and descriptor-relative retirement — **CHOSEN**

Bind closed logs to the worker and use the existing private workspace inventory for retirement.

Publish a private log receipt after the existing exit fact, and use original descriptor-relative identities for cleanup. Remove mutable staging-time heuristics from newly admitted cleanup. Preserve linked-file evidence and require a newly sealed candidate for changed code.

### 9.2 a2: Durable staged deletion ledger

Retain a durable intent and verified content identity for each file staged before removal.

Keep staging every leaf and publish a per-leaf durable record including content evidence before the first namespace change. Use the same private worker receipt for logs.

**Rejected because:** Resumable staging is feasible, but its full content reads and durable writes add avoidable USB I/O under the approved ownership model.

## 10. References

- **[[c1]]** `code` `scripts/run-exact-installer-qualification.mjs`
- **[[c2]]** `code` `scripts/run-installer-qualification-cycle.mjs`
- **[[c3]]** `code` `src/installer/ollama-service-worker.ts`
- **[[c4]]** `code` `scripts/installer-qualification-empty-workspace.py`
- **[[c5]]** `code` `src/installer/__tests__/ollama-production-worker.test.ts`
- **[[c6]]** `doc` `docs/standalone/reclaim-disposable-installer-qualification-files-after-E2026122240446ed6/S001/evidence/legacy-replay.md`
- **[[c7]]** `stakeholder` `Operator approval of exclusive per-VM qualification workspace control and worker log ownership recording on 2026-12-22`
