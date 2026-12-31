<!-- insrc:artifact PLAN-e1bfe4a4e63b6e95-s7 -->

# Plan: STORY-e1bfe4a4e63b6e95-s7

## Summary

**Epic:** `close-workflow-lifecycle-approval-gaps`
**LLD run:** `wf-1798643271811-ts2zwh`
**LLD effective hash:** `a43a397fc83e...`

Building s7 changes one daemon function and two judge prompts. The validate step learns to accept a judge's 'deferred to the Story's approval' mark on approval-worded checks, computes the Task's result itself, refuses deferrals of technical checks, and records what was set aside for the approver. A live run on the installed daemon then validates this Story's own last Task, before the BUILD and the subsumed ISSUE go to the user.

## Contents

1. [Epic impact analysis](#1-epic-impact-analysis)
2. [Tasks](#2-tasks)
3. [Test-strategy coverage](#3-test-strategy-coverage)
4. [References](#4-references)

## 1. Epic impact analysis

**Stories covered:** `s1`, `s2`, `s3`, `s4`, `s5`, `s6`

s1: insrc_workflow_end is the tool that ends ISSUE-e6fb9375 at the close of s7; the bugfix e6fe1bd4 lets it adopt an outside write. s2: BUILD approval keeps its override-reasoned human gate; s7 changes nothing there. s3: validate's designDeviations handling (checkDesignDeviations) sits in the same validate.ts and must keep working. s4: no overlap. s5: no overlap (validate is not a step-state kind). s6: render.ts changed only in the implement prompt (storyDefinitionNotes); the validate prompts s7 edits are untouched by s6. Observed across s4-s6 BUILD records: many FAILED task verdicts were on approval-worded or scope checks, the defect s7 addresses for the approval part.

**Sources:**
- /home/subho/work/dev/insors/insrc/.insrc/artifacts/BUILD-e1bfe4a4e63b6e95-s1.json
- /home/subho/work/dev/insors/insrc/.insrc/artifacts/BUILD-e1bfe4a4e63b6e95-s3.json
- /home/subho/work/dev/insors/insrc/.insrc/artifacts/BUILD-e1bfe4a4e63b6e95-s6.json
- src/daemon/steps/build-step/phases/validate.ts
- src/daemon/steps/build-step/render.ts

## 2. Tasks

| # | Task | Size | Status | Depends on | Tests | Derived from |
| :--- | :--- | :--- | :--- | :--- | :--- | :--- |
| 1 | **`t1`** Deferred checks and a daemon-computed verdict | M | — | — | integration: src/daemon/steps/build-step/__tests__/validate-deferred-checks.test.ts: an approval-worded deferral passes the Task and is listed in deferredChecks and the task round; integration: src/daemon/steps/build-step/__tests__/validate-deferred-checks.test.ts: a deferral of a technical check is refused and fails the Task; integration: src/daemon/steps/build-step/__tests__/validate-deferred-checks.test.ts: failing tests or typecheck fail the Task whatever the deferrals; integration: src/daemon/steps/build-step/__tests__/validate-deferred-checks.test.ts: judge passed:true with an unsatisfied check or scope not respected fails; integration: src/daemon/steps/build-step/__tests__/validate-deferred-checks.test.ts: an unknown deferredTo is unparseable-verdict; integration: src/daemon/steps/build-step/__tests__/validate-deferred-checks.test.ts: a passing verdict leaves the BUILD record pending (not approved); integration: src/daemon/steps/build-step/__tests__/build-step.test.ts: existing validate and designDeviations tests pass unchanged | [[c1]] [[c3]] |
| 2 | **`t2`** Task boundary in both judge prompts | S | — | `t1` | unit: src/daemon/steps/build-step/__tests__/render.test.ts: both validate prompts include the Task boundary section and deferredTo | [[c2]] |
| 3 | **`t3`** Live check and end the subsumed ISSUE | S | — | `t1`, `t2` | smoke: Validate s7/t3 on the installed daemon and record its verdict and deferredChecks | [[c4]] |

### 2.1 TASK-e1bfe4a4e63b6e95-s7-t1 — Deferred checks and a daemon-computed verdict

In src/daemon/steps/build-step/phases/validate.ts: add optional deferredTo 'story-approval' to the JUDGE_VERDICT_SCHEMA check item and JudgeVerdict; judgeShapeError refuses any other deferredTo value; add DEFERRABLE_WORDING; runValidateTurn computes passed = scopeRespected && every non-deferred check satisfied && no refused deferral && tests && typecheck && (judge.passed || at least one accepted deferral). This refines the LLD's postcondition: a judge's passed:false is overridden only when accepted deferrals explain it, so a judge that fails a Task without itemising checks still fails it; the BUILD records this as a design deviation on LLD-e1bfe4a4e63b6e95-s7. The verdict gains deferredChecks (non-empty only) and a reason naming a refused deferral or an unsatisfied check the judge passed; recordTaskRound data gains deferredChecks. designDeviations handling and BUILD persistence are unchanged.

**Acceptance checks:**
- An approval-worded check with deferredTo 'story-approval' and satisfied:false does not fail the Task when scope, the other checks, tests and typecheck pass, even if the judge said passed:false; it appears in the verdict's deferredChecks and in the task round's data
- A deferral whose check text names no presentation or approval is refused: it counts as unsatisfied, passed is false and reason names it
- A judge passed:true with an unsatisfied non-deferred check, or with scopeRespected false, gives passed:false
- Failing tests or typecheck give passed:false whatever the deferrals
- A judge passed:false with no accepted deferral still gives passed:false (existing build-step and validate-task-round tests pass unchanged)
- A deferredTo other than 'story-approval' returns unparseable-verdict and records nothing
- A passing verdict with a deferred check leaves the BUILD record pending, not approved; validation writes no approval
- The existing designDeviations tests in build-step.test.ts pass unchanged

### 2.2 TASK-e1bfe4a4e63b6e95-s7-t2 — Task boundary in both judge prompts

Add a 'Task boundary' section to src/prompts/build/validate-task.md and to renderStandaloneValidatePrompt in src/daemon/steps/build-step/render.ts: judge the Task's own code, tests and technical checks; a check, or the part of one, that names the Story's BUILD presentation or a person's approval is reported with deferredTo 'story-approval'; a technical check is never deferred; judge the technical part of a mixed check. Add deferredTo to the standalone verdict example. The rest of each prompt, and the implement prompt s6 changed, stay unchanged.

**Acceptance checks:**
- renderValidatePrompt output contains the Task boundary section and names deferredTo 'story-approval'
- renderStandaloneValidatePrompt output contains the same section and deferredTo in its verdict example
- The existing render.test.ts cases pass unchanged

### 2.3 TASK-e1bfe4a4e63b6e95-s7-t3 — Live check and end the subsumed ISSUE

After push and daemon restart (with the user's go-ahead), validate this Task on the installed daemon; its acceptance wording names the Story's BUILD presentation and approval. Record the evidence. Then the BUILD is presented and approved only on the user's yes, and ISSUE-e6fb9375e217de64 (in the wsl-s1 worktree) is presented and ended as superseded by STORY-e1bfe4a4e63b6e95-s7 on the user's yes.

**Acceptance checks:**
- On the installed daemon this Task's validation passes on its technical evidence; if the judge set the approval check aside it is listed under deferredChecks, and any failure is reported with the verdict
- Evidence of the live run is recorded in the Story's evidence folder
- BUILD-e1bfe4a4e63b6e95-s7 is presented and approved by the user
- ISSUE-e6fb9375e217de64 is ended as superseded by STORY-e1bfe4a4e63b6e95-s7 through insrc_workflow_end after insrc_present and the user's yes

## 3. Test-strategy coverage

| LLD strategy item | Covered by |
| :--- | :--- |
| src/daemon/steps/build-step/__tests__/render.test.ts: renderValidatePrompt and renderStandaloneValidatePrompt include the Task boundary section and deferredTo in the verdict example | `t2` |
| src/daemon/steps/build-step/__tests__/validate-deferred-checks.test.ts: handleValidate with a scripted judge: an approval-worded deferral passes the Task and is listed in deferredChecks and the task round | `t1` |
| src/daemon/steps/build-step/__tests__/validate-deferred-checks.test.ts: a deferral of a technical check is refused and fails the Task; failing tests or typecheck fail it whatever the deferrals; judge passed:true with an unsatisfied check fails; an unknown deferredTo is unparseable-verdict | `t1` |
| Validate this Story's last Task (whose acceptance wording names the BUILD approval) on the installed daemon; then present and approve BUILD-s7 with the user's yes; end ISSUE-e6fb9375e217de64 as superseded | `t3` |

## 4. References

- **[[c1]]** `prior-artifact` `LLD s7 contractDetails runValidateTurn and dataModelChanges (src/daemon/steps/build-step/phases/validate.ts)`
- **[[c2]]** `prior-artifact` `LLD s7 contractDetails renderValidatePrompt and renderStandaloneValidatePrompt`
- **[[c3]]** `prior-artifact` `LLD s7 errorPaths and invariantsToPreserve`
- **[[c4]]** `prior-artifact` `LLD s7 testStrategy smoke level and migration step 3`
