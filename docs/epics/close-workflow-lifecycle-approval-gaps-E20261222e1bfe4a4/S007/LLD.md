<!-- insrc:artifact LLD-e1bfe4a4e63b6e95-s7 -->

# LLD: STORY-e1bfe4a4e63b6e95-s7 — Judge a Task on its own work, not the Story's later approval

## Summary

**Epic:** `close-workflow-lifecycle-approval-gaps`
**HLD base run:** `wf-1797921684890-qs7qhd`
**HLD effective hash:** `a43a397fc83e...`

Task validation judges a Task on its own work. The validate judge may mark an acceptance check that names the Story's later BUILD presentation or a person's approval of it as deferred to that approval; the daemon then computes the Task's result itself from the remaining checks, scope, tests and typecheck, refuses a deferral whose check names no presentation or approval, and records the deferred checks on the verdict and the task log so the person approving the BUILD sees them. Presentation and approval of the BUILD do not change.

## Contents

1. [Epic impact analysis](#1-epic-impact-analysis)
2. [HLD context](#2-hld-context)
3. [Contract details](#3-contract-details)
4. [Data model changes](#4-data-model-changes)
5. [Error paths](#5-error-paths)
6. [Test strategy](#6-test-strategy)
7. [Migration](#7-migration)
8. [Alternatives considered](#8-alternatives-considered)
9. [References](#9-references)

## 1. Epic impact analysis

**Stories covered:** `s1`, `s2`, `s3`, `s4`, `s5`, `s6`

None of s1-s6 changed the validate judge prompt or the verdict combination in src/daemon/steps/build-step/phases/validate.ts. s3 added designDeviations handling to validate (checkDesignDeviations) and to BUILD approval; s7 must keep it. s2 made the approval of a BUILD record an override-reasoned human gate; s7 must keep the BUILD presented and approved by a person (ac3). s6 touched src/daemon/steps/build-step/render.ts only in the implement prompt (definition notes via storyDefinitionNotes), not the validate prompt; s7's render change must leave that intact. s1, s4 and s5 do not touch validation. Observed during s1-s6: several validations failed on checks phrased as 'with the user's yes' or 'presented and approved', which is the defect s7 fixes.

**Sources:**
- /home/subho/work/dev/insors/insrc/.insrc/artifacts/BUILD-e1bfe4a4e63b6e95-s3.json
- /home/subho/work/dev/insors/insrc/.insrc/artifacts/BUILD-e1bfe4a4e63b6e95-s6.json
- /home/subho/work/dev/insors/insrc/.insrc/artifacts/BUILD-e1bfe4a4e63b6e95-s2.json
- src/daemon/steps/build-step/phases/validate.ts
- src/daemon/steps/build-step/render.ts

## 2. HLD context

> See **HLD-e1bfe4a4e63b6e95** § 2. Framework summary

**Rollout phase:** <not in any phase>

**Adjacent scope (owned by other stories — do NOT implement here):**
- `s1`: The MCP tool's argument validation and description text, the new handler module, its audit and thread-routing rows, and the rewrite of the insrc_workflow_step tool description so it names only insrc_workflow_approve and supported tools. Closing the four named ISSUE records with the new tool, each on the user's confirmation, is the story's last step. — owns `sc1`, `sc2`
- `s2`: The review-pane rendering of the blocked state and the override control in the VS Code and JetBrains clients, the widened file set the approve follow-on commits, and how the supported revision path reuses the correction tool's draft-return behaviour. — owns `sc3`
- `s3`: How a later approved change determines which earlier records it contradicts, where the flag is shown, and the acknowledgement flow, which applies the existing ack-stale operation only on the user's confirmation. — owns `sc4`
- `s4`: Older-format detection during repo.add, the converter extension for flat legacy amendments, and leaving original records intact when conversion fails part-way. — owns `sc5`
- `s5`: The on-disk layout and write path of the durable store under the daemon's own directory, reload on start, and pruning by the existing 100-entry LRU and 1-hour idle TTL. — owns `sc6`
- `s6`: Private implementation of s6: Note a changed or retired definition constraint or criterion

## 3. Contract details

**Surface level:** internal

### 3.1 `renderValidatePrompt`

```typescript
renderValidatePrompt(repoPath: string, ref: ResolvedTask, evidence?: string, profile?: CommandProfile): string
```

**Parameters:**
- `repoPath: string` — the repository
- `ref: ResolvedTask` — the Task being validated
- `evidence: string` _(optional)_ — the daemon's check results
- `profile: CommandProfile` _(optional)_ — the project's command profile

**Returns:** `string` — the judge prompt from src/prompts/build/validate-task.md, now with a 'Task boundary' section: the Task is judged on its own code, tests and technical checks; a check (or the part of a check) that names the Story's BUILD presentation or a person's approval of it is reported with deferredTo 'story-approval' and is not failed for that approval being pending; a technical check is never deferred

**Preconditions:**
- the template asset exists

**Postconditions:**
- every other section of the prompt is unchanged

### 3.2 `renderStandaloneValidatePrompt`

```typescript
renderStandaloneValidatePrompt(spec: StandaloneValidateSpec): string
```

**Parameters:**
- `spec: StandaloneValidateSpec` — the standalone Story being validated

**Returns:** `string` — the standalone judge prompt with the same 'Task boundary' section and the deferredTo field in its verdict example

**Postconditions:**
- every other line is unchanged

### 3.3 `runValidateTurn`

```typescript
runValidateTurn(...): Promise<BuildStepDone | BuildStepError> (unchanged signature; internal to src/daemon/steps/build-step/phases/validate.ts)
```

**Returns:** `BuildStepDone | BuildStepError` — the verdict. passed is now computed by the daemon: scopeRespected && every non-deferred check satisfied && every deferral accepted && tests passed && typecheck clean. The verdict gains deferredChecks (the accepted deferrals, check text and evidence) and, when a deferral was refused, names it in reason

**Errors:**
- `unparseable-verdict` when deferredTo is present on a check but is not 'story-approval' (judgeShapeError)

**Preconditions:**
- the judge returned a verdict of the existing shape

**Postconditions:**
- a deferral whose check text names no presentation or approval (DEFERRABLE_WORDING) is refused and counts as an unsatisfied check
- the task round records deferredChecks in its data, so the BUILD record's task log shows what was left to the approval
- the BUILD record is persisted exactly as before; no approval, presentation or completion path changes

## 4. Data model changes

### 4.1 `JudgeVerdict check item` — field-add

Optional deferredTo: 'story-approval' on each check of JUDGE_VERDICT_SCHEMA and JudgeVerdict. Absent means judged as today. With it, satisfied is not counted; evidence says what is pending.

**Call sites:**
- `src/daemon/steps/build-step/phases/validate.ts`

### 4.2 `Task verdict / task round data` — field-add

The verdict returned to the caller and the task round's data gain deferredChecks: { check: string; evidence: string }[] (only when non-empty), listing the checks left to the Story's approval.

**Call sites:**
- `src/daemon/steps/build-step/phases/validate.ts`

### 4.3 `verdict passed` — invariant-change

passed is computed by the daemon from scopeRespected, the non-deferred checks and its own test and typecheck results, instead of trusting judge.passed. A judge passed:true with an unsatisfied non-deferred check now fails; a judge passed:false whose only unsatisfied checks are accepted deferrals now passes.

**Call sites:**
- `src/daemon/steps/build-step/phases/validate.ts`

## 5. Error paths

**Error cases**

- **The judge defers a technical check (one whose text names no presentation or approval), trying to pass a Task whose check is unmet** (recoverable)
  - Detection: runValidateTurn tests each deferred check's text against DEFERRABLE_WORDING (presentation, presented, approval, approve, approved, person, human, user's yes, sign-off); a deferral whose text does not match is refused
  - Response: the refused deferral counts as an unsatisfied check; passed is false and reason names the refused deferral
  - User impact: the Task fails with a reason saying the check cannot be deferred; the builder fixes the work or the check wording
- **The judge returns a check with deferredTo set to an unknown value** (recoverable)
  - Detection: judgeShapeError checks deferredTo is absent or exactly 'story-approval'
  - Response: unparseable-verdict error; no verdict is recorded
  - User impact: the validate call reports an unusable verdict and can be run again
- **The judge says passed:true while a non-deferred check is unsatisfied or scope is not respected** (recoverable)
  - Detection: the daemon recomputes passed from the checks and scopeRespected instead of reading judge.passed
  - Response: passed is false; reason keeps the judge's reason and adds that the daemon found an unsatisfied check
  - User impact: an inconsistent verdict can no longer pass a Task
- **Tests fail or typecheck is not clean while the judge defers an approval check** (recoverable)
  - Detection: results.tests.ok / results.typecheck.ok, unchanged
  - Response: passed is false whatever the deferrals, as today
  - User impact: technical failures still fail the Task (ac2)

**Edge cases**

| Input | Expected |
| :--- | :--- |
| A check whose technical part is met and whose wording also says 'presented and approved by the user' | the judge may defer it (wording matches); the Task passes on its technical evidence and the check is listed in deferredChecks for the approver |
| A check whose technical part is NOT met and whose wording also names approval | the prompt says to defer only the approval part and judge the rest; a judge that marks it satisfied:false without deferring fails the Task, as it should |
| A verdict with no deferredTo on any check | passed equals scopeRespected && all checks satisfied && tests && typecheck, which matches today's rule for a consistent judge; no deferredChecks field appears |
| A judge passed:false whose only unsatisfied checks are accepted deferrals and scope is respected | passed is true; deferredChecks lists them |
| A standalone (no-plan) build | the same boundary section and the same daemon computation apply |

**Invariants to preserve**

- A failing daemon test or typecheck result fails the Task whatever the judge says (passed && testsPassed && typecheckClean in runValidateTurn). [[c1]]
- Validation never approves or presents anything: the BUILD record is persisted as a side effect and approval stays with approveArtifactByJsonPath via insrc_workflow_approve after insrc_present. [[c3]]
- The judge verdict shape (taskId, passed, checks[check, satisfied, evidence], scopeRespected, reason) stays readable: deferredTo is optional and older verdicts parse unchanged. [[c1]]

## 6. Test strategy

**Test framework:** `node:test with node:assert/strict, run through tsx (as the existing build-step tests)`

**Test levels**

- **unit** — The judge prompts carry the Task boundary section and the deferredTo field; the rest of each prompt is unchanged
  - Subjects: `src/daemon/steps/build-step/__tests__/render.test.ts: renderValidatePrompt and renderStandaloneValidatePrompt include the Task boundary section and deferredTo in the verdict example`
- **integration** — The daemon's verdict combination: deferrals accepted or refused, passed recomputed, deferredChecks recorded, technical failures still failing
  - Subjects: `src/daemon/steps/build-step/__tests__/validate-deferred-checks.test.ts: handleValidate with a scripted judge: an approval-worded deferral passes the Task and is listed in deferredChecks and the task round`, `src/daemon/steps/build-step/__tests__/validate-deferred-checks.test.ts: a deferral of a technical check is refused and fails the Task; failing tests or typecheck fail it whatever the deferrals; judge passed:true with an unsatisfied check fails; an unknown deferredTo is unparseable-verdict`
  - Fixtures: `the stub judge provider (_setBuildValidateProviderForTests) and check runner (_setBuildValidateCheckRunnerForTests) the existing validate tests use`
- **smoke** — On the installed daemon, a real Task whose acceptance wording names the Story's approval validates on its own technical evidence, and its BUILD is still presented and approved by the user
  - Subjects: `Validate this Story's last Task (whose acceptance wording names the BUILD approval) on the installed daemon; then present and approve BUILD-s7 with the user's yes; end ISSUE-e6fb9375e217de64 as superseded`

**Acceptance mapping**

| Criterion | Proving tests |
| :--- | :--- |
| `ac1` | `src/daemon/steps/build-step/__tests__/validate-deferred-checks.test.ts: an approval-worded deferral passes the Task and is listed in deferredChecks and the task round`, `src/daemon/steps/build-step/__tests__/render.test.ts: both validate prompts include the Task boundary section` |
| `ac2` | `src/daemon/steps/build-step/__tests__/validate-deferred-checks.test.ts: a deferral of a technical check is refused and fails the Task; failing tests or typecheck fail it whatever the deferrals; judge passed:true with an unsatisfied check fails` |
| `ac3` | `src/daemon/steps/build-step/__tests__/validate-deferred-checks.test.ts: a passing verdict leaves the BUILD record pending (not approved) and insrc_present lists it`, `smoke: BUILD-s7 is presented and approved only on the user's yes` |
| `ac4` | `smoke: ISSUE-e6fb9375e217de64 is ended as superseded by STORY-e1bfe4a4e63b6e95-s7 through insrc_workflow_end after insrc_present and the user's yes` |

## 7. Migration

**State before:** Per the s1 bundle on src/daemon/steps/build-step/phases/validate.ts and src/prompts/build/validate-task.md: the judge is told every acceptance check must be objectively satisfied, and runValidateTurn takes judge.passed as given (passed = judge.passed && tests && typecheck). A check naming the Story's later presentation or human approval fails the Task while that approval is pending.

**State after:** Both validate prompts carry a Task boundary section; a check naming the Story's BUILD presentation or a person's approval may be marked deferredTo 'story-approval'. runValidateTurn computes passed from scopeRespected, the non-deferred checks and its own tests and typecheck, refuses a deferral whose check names no presentation or approval, and records accepted deferrals as deferredChecks on the verdict and the task round. BUILD presentation and approval are unchanged.

**Zero downtime:** yes — **Data rewrite:** no

**Steps**

1. Add the optional deferredTo field to the judge verdict schema and shape check, and compute passed in the daemon from the checks, scope, tests and typecheck, with the wording test for deferrals and deferredChecks on the verdict and the task round — ↩ rollbackable
2. Add the Task boundary section and the deferredTo field in the verdict example to src/prompts/build/validate-task.md and renderStandaloneValidatePrompt — ↩ rollbackable
3. Live check on the installed daemon with this Story's last Task, then end ISSUE-e6fb9375e217de64 with the user's yes — ✕ non-rollbackable

**Backward compat:** Internal surface only. deferredTo and deferredChecks are optional and additive; verdicts and task rounds written before s7 read unchanged. A consistent judge verdict with no deferrals yields the same passed value as before; only an inconsistent verdict (judge passed:true with an unsatisfied check or scope not respected) now fails where it used to pass.

## 8. Alternatives considered

### 8.1 a1: Prompt boundary only

Tell the judge, in both validate prompts, that a check about the Story's later BUILD presentation or human approval is not judged at Task validation and does not fail the Task.

Add a 'Task boundary' section to src/prompts/build/validate-task.md and to renderStandaloneValidatePrompt: Task validation judges the Task's own code, tests and technical checks; presenting the Story's BUILD and a person's approval of it happen after every Task is validated and are not this judge's to assess. A check whose only unmet part is that later approval is reported satisfied with evidence naming the pending approval. No schema or daemon change; passed stays judge.passed && tests && typecheck.

**Rejected because:** Smallest, but it writes 'satisfied' for checks it did not judge (k4 violates) and leaves ac2 to the judge's reading (partial).

### 8.2 a2: Typed deferred check, daemon recomputes passed — **CHOSEN**

The judge marks a check about the Story's later presentation or approval as deferred; the daemon computes passed from the non-deferred checks, scope and its own results, and records the deferred checks for the human approval.

Extend JUDGE_VERDICT_SCHEMA's check item with an optional deferredTo: 'story-approval' and a reason in evidence. Both validate prompts gain a 'Task boundary' section explaining when to use it: only for a check, or the part of a check, that names the Story's BUILD presentation or a person's approval of it. runValidateTurn recomputes passed = scopeRespected && every non-deferred check satisfied && tests && typecheck, rather than trusting judge.passed; a deferred check is accepted only when its text names presentation or approval (a fixed wording test), otherwise it counts as unsatisfied, so a judge cannot defer a technical check. The verdict carries the deferred checks apart (deferredChecks), and the BUILD record/TESTS render lists them as 'left to the Story's approval' so the person approving sees them. Approval, presentation and completion paths are unchanged.

### 8.3 a3: Strip approval clauses before the judge sees them

The daemon removes acceptance-check text that mentions later presentation or approval before building the judge prompt.

In renderValidatePrompt, filter or rewrite each acceptance check, dropping clauses that match presentation/approval wording, so the judge only ever sees technical checks; the dropped clauses are listed nowhere.

**Rejected because:** Violates ac2 and k4 by silently rewriting acceptance wording.

## 9. References

- **[[c1]]** `code` `src/daemon/steps/build-step/phases/validate.ts`
- **[[c2]]** `code` `src/prompts/build/validate-task.md`
- **[[c3]]** `code` `src/workflow/gates.ts`
- **[[c4]]** `step-output` `s1 context.assemble`
- **[[c5]]** `prior-artifact` `ISSUE-e6fb9375e217de64 (Separate task validation from cumulative BUILD approval)`
