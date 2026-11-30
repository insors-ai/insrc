<!-- insrc:artifact PLAN-bbdd10cf99c45b17-s1 -->

# Plan: STORY-bbdd10cf99c45b17-s1

## Summary

**Epic:** `add-governed-approval-gated-correction-action`
**LLD run:** `wf-1796030714933-bcqu4f`
**LLD effective hash:** `bbdd10cf99c4...`

Building this Story is a small, additive change entirely inside src/workflow/artifact-core/: a new Operation literal, a new LIFECYCLE_TABLE row and nextLifecycle case that recompute an artifact's revision from its real current content, and a new insrc_workflow_correct MCP tool that gates all of it behind the same present-ask-approve discipline every other lifecycle action already uses. The build closes with unit tests mirroring the existing lifecycle-adopt.test.ts suite's own harness, plus integration tests against a real on-disk fixture reproducing Story s6's own motivating defect.

## Contents

1. [Epic impact analysis](#1-epic-impact-analysis)
2. [Tasks](#2-tasks)
3. [Test-strategy coverage](#3-test-strategy-coverage)
4. [References](#4-references)

## 1. Epic impact analysis

**Does not apply**: Standalone Story; nothing has been built yet to analyse.

## 2. Tasks

| # | Task | Size | Status | Depends on | Tests | Derived from |
| :--- | :--- | :--- | :--- | :--- | :--- | :--- |
| 1 | **`t1`** Add 'correct' to the Operation union | S | — | — | unit: Operation union includes 'correct' as a valid literal (type-level, verified via a value assignable to Operation) | [[c1]] |
| 2 | **`t2`** Add the 'correct' LIFECYCLE_TABLE row and nextLifecycle case | S | — | `t1` | unit: nextLifecycle(op='correct') recomputes revision.contentHash via contentHash() and checkHeadIntegrity reports {ok:true} afterward; unit: LIFECYCLE_TABLE['correct'].from equals NON_TERMINAL and .to equals 'same' | [[c2]] |
| 3 | **`t3`** Verify INTEGRITY_CHECKED is unchanged and unit-test apply()/nextLifecycle for 'correct' | M | — | `t2` | unit: INTEGRITY_CHECKED still reads exactly ['approve','review','complete'] after adding 'correct'; unit: a hand-mutated (hash-mismatched) fixture is resolved by apply(id,'correct',by) and checkHeadIntegrity reports ok:true afterward; unit: the ChangeLogEntry for a 'correct' call carries actor and timestamp as first-class fields; unit: readWithHistory(id).changeLog's last entry has operation:'correct', retrievable through the same History/sidecar read path; unit: reproduces lifecycle-adopt.test.ts's own 'hash-mismatch' repro case and shows 'correct' is now the resolution path that suite documents as missing; unit: 'correct' on a TERMINAL-status fixture throws IllegalTransitionError with nothing written or logged | [[c2]] [[c3]] |
| 4 | **`t4`** Add the insrc_workflow_correct MCP tool | M | — | `t2` | integration: insrc_workflow_correct against a head-ahead-of-log fixture refuses, distinguishing it from true hash-mismatch; integration: insrc_workflow_correct against a nonexistent artifactPath throws ArtifactNotFoundError | [[c1]] [[c2]] |
| 5 | **`t5`** Integration-test insrc_workflow_correct end-to-end against a real on-disk fixture | S | — | `t3`, `t4` | integration: insrc_workflow_correct against the hand-edited TASK fixture resolves {corrected:{...}} with newHash matching a fresh contentHash() computation; integration: 'correct' resolves a hash-mismatch on a TASK-kind AND a PLAN-kind fixture, proving type-agnostic behavior; integration: insrc_workflow_correct against a no-mismatch artifact returns a refusal and leaves the file byte-identical; integration: the caller-supplied actor appears verbatim as the logged entry's actor.id | [[c3]] |

### 2.1 TASK-bbdd10cf99c45b17-s1-t1 — Add 'correct' to the Operation union

Add the literal 'correct' as a new member of the Operation union in types.ts, the single root type every downstream change hangs off.

**Acceptance checks:**
- Operation includes 'correct' as a valid literal
- No other Operation member or its own usage is altered

### 2.2 TASK-bbdd10cf99c45b17-s1-t2 — Add the 'correct' LIFECYCLE_TABLE row and nextLifecycle case

Add `'correct': { from: NON_TERMINAL, to: 'same' }` to LIFECYCLE_TABLE, and the matching nextLifecycle switch case that recomputes revision.number/contentHash from the artifact's current content via the existing contentHash() function.

**Acceptance checks:**
- LIFECYCLE_TABLE['correct'] = {from: NON_TERMINAL, to: 'same'}
- nextLifecycle(op='correct') returns a Lifecycle whose revision.contentHash equals contentHash(a.description, a.payload) against CURRENT content, and revision.number is incremented by 1
- checkHeadIntegrity on the resulting Lifecycle reports {ok:true}
- npx tsc --noEmit passes repo-wide with no missing-case/exhaustiveness errors introduced by the new Operation member -- every switch over Operation elsewhere in the codebase that the compiler flags is updated, not suppressed

### 2.3 TASK-bbdd10cf99c45b17-s1-t3 — Verify INTEGRITY_CHECKED is unchanged and unit-test apply()/nextLifecycle for 'correct'

Confirm INTEGRITY_CHECKED remains exactly ['approve','review','complete'] (an explicit non-change to verify, not a code edit), and add unit tests mirroring lifecycle-adopt.test.ts's own Kit/service harness covering the hash-mismatch resolution, the ChangeLogEntry's actor+timestamp, the History/sidecar read-back, and the illegal-transition refusal.

**Acceptance checks:**
- INTEGRITY_CHECKED still reads exactly ['approve','review','complete'] -- 'correct' is not present in it
- Unit test: a hand-mutated (hash-mismatched) fixture is resolved by apply(id,'correct',by) and checkHeadIntegrity reports ok:true afterward
- Unit test: the written ChangeLogEntry has operation:'correct' with actor and timestamp set to the caller-supplied Actor and apply time
- Unit test: store.readWithHistory(id).changeLog's last entry is retrievable through the same History/sidecar path approve/review entries use
- Unit test: 'correct' on a TERMINAL-status fixture throws IllegalTransitionError with nothing written or logged, mirroring lifecycle-adopt.test.ts's own assertion style

### 2.4 TASK-bbdd10cf99c45b17-s1-t4 — Add the insrc_workflow_correct MCP tool

Add a new MCP tool that reads the target artifact, runs checkHeadIntegrity as its own pre-check (refusing when there is no real hash-mismatch, or when the Integrity reason is something other than 'hash-mismatch' such as head-ahead-of-log), and otherwise calls LifecycleService.apply(id, 'correct', actor, {...}), returning {corrected:{...}} or {refused:{...}}.

**Acceptance checks:**
- Tool refuses with a clear reason (no apply() call) when checkHeadIntegrity already reports ok:true for the target
- Tool refuses with a reason distinguishing 'head-ahead-of-log'/'log-ahead-of-head' from 'hash-mismatch', redirecting to the existing adoption path, without ever misapplying 'correct' to the wrong discrepancy
- Tool surfaces the existing ArtifactNotFoundError for a nonexistent artifactPath
- Tool's own contract documents that it REQUIRES the caller to have already run insrc_present and obtained the user's explicit in-chat yes before it is invoked (the same discipline as insrc_workflow_approve)

### 2.5 TASK-bbdd10cf99c45b17-s1-t5 — Integration-test insrc_workflow_correct end-to-end against a real on-disk fixture

Add integration tests exercising insrc_workflow_correct against a real temp-directory artifact fixture reproducing Story s6's own TASK-639cd2159a87aedb-s6-t1.json defect shape (body hand-edited after approval, stale contentHash), and a second fixture of a different artifact kind (e.g. PLAN) with the same defect shape, proving the fix is type-agnostic.

**Acceptance checks:**
- insrc_workflow_correct against the hand-edited TASK fixture resolves {corrected:{priorHash,newHash,revision}} with newHash matching a fresh contentHash() computation, and the file's checkHeadIntegrity now reports ok:true
- The identical defect shape on a PLAN-kind fixture resolves the same way, proving no per-kind branching
- insrc_workflow_correct against a no-mismatch artifact returns a refusal and leaves the file byte-identical

## 3. Test-strategy coverage

| LLD strategy item | Covered by |
| :--- | :--- |
| src/workflow/artifact-core/lifecycle.ts (LIFECYCLE_TABLE['correct'], nextLifecycle's new case) | `t2`, `t3` |
| src/workflow/artifact-core/lifecycle-service.ts (LifecycleService.apply with op='correct') | `t3` |
| src/workflow/artifact-core/lifecycle.ts (checkHeadIntegrity, contentHash) | `t2`, `t3` |
| The new insrc_workflow_correct MCP tool | `t4`, `t5` |
| A real TASK-*.json artifact fixture with a stale meta.lifecycle.revision.contentHash | `t5` |

## 4. References

- **[[c1]]** `prior-artifact` `LLD-bbdd10cf99c45b17-s1` — "contractDetails.api 'apply'/'insrc_workflow_correct' entries and dataModelChanges 'Operation' entry"
- **[[c2]]** `prior-artifact` `LLD-bbdd10cf99c45b17-s1` — "dataModelChanges 'LIFECYCLE_TABLE'/'Lifecycle.revision' entries, contractDetails.api 'nextLifecycle' entry, and errorPaths.invariantsToPreserve's INTEGRITY_CHECKED invariant"
- **[[c3]]** `prior-artifact` `LLD-bbdd10cf99c45b17-s1` — "testStrategy (unit + integration levels, acceptanceMapping ac1-ac6) and errorPaths.invariantsToPreserve's adoption-path invariant"
