<!-- insrc:artifact PLAN-700d3081a7d6399d-s1 -->

# Plan: STORY-700d3081a7d6399d-s1

## Summary

**Epic:** `resume-dev-predecessor-retirement-after-successor`
**LLD run:** `wf-1797851723995-v5xn8q`
**LLD effective hash:** `18adf280d5fb...`

Verify the current committed successor before resuming pending POSIX dev retirement. Keep the original cutover proof and existing deletion checks. Prove recovery with focused installer fixtures for a managed restart, interrupted cleanup and conflicting readiness.

## Contents

1. [Epic impact analysis](#1-epic-impact-analysis)
2. [Tasks](#2-tasks)
3. [Test-strategy coverage](#3-test-strategy-coverage)
4. [References](#4-references)

## 1. Epic impact analysis

**Does not apply**: The approved ISSUE and LLD anchor a standalone bug fix.

## 2. Tasks

| # | Task | Size | Status | Depends on | Tests | Derived from |
| :--- | :--- | :--- | :--- | :--- | :--- | :--- |
| 1 | **`t1`** Verify successor readiness before resuming retirement | M | — | — | integration: Retirement rejects conflicting or changing successor readiness; integration: Original cutover instance retirement preserves predecessor actor and metadata checks | [[c1]] [[c2]] [[c3]] [[c6]] |
| 2 | **`t2`** Prove retirement recovery on a managed restart | M | — | `t1` | integration: Retirement resumes after an authenticated restart of the selected successor; integration: Interrupted predecessor retirement resumes safely after a verified relaunch | [[c2]] [[c3]] [[c4]] [[c5]] [[c6]] [[c7]] |

### 2.1 TASK-700d3081a7d6399d-s1-t1 — Verify successor readiness before resuming retirement

Update the retirement owner to authenticate the committed successor after a relaunch and guard the existing cleanup phases with the same current instance proof.

**Acceptance checks:**
- Retain the historical cutover record and the same-instance path. Admit a different live instance only when the current owned socket, authenticated READY reply, private activation record and start or restart intent match the exact committed successor, inventory and installation.
- Pin the validated instance for one attempt. Recheck readiness at phase boundaries and verify the pinned identity, socket, controller selection, alias and checkpoint under controller ownership before structural changes. Recheck before the bounded file-removal pass after scanning quarantine.
- Keep predecessor actor closure, directory and tree identity, deadline and metadata archival. Return pending on conflicting, stale or changed proof. Exercise missing or mismatched admission, changed endpoint or daemon, and the existing original-instance and actor checks in the focused dev-cutover fixture.
- Retain the existing terminal and retry entry points and persisted layouts. Keep the fix within predecessor retirement and its surrounding tests.

### 2.2 TASK-700d3081a7d6399d-s1-t2 — Prove retirement recovery on a managed restart

Exercise the positive relaunch through the installed lifecycle fixture and verify resumption from the existing retirement checkpoints.

**Acceptance checks:**
- Build on the installed dev-cutover fixture using an owned home. Commit a timestamped successor, keep a predecessor retirement pending, and perform the managed graceful stop and start of the same successor. Prove the new live instance and selected binding before calling retirement through the existing API.
- Verify removal of the recorded predecessor, preserved Git and scratch evidence, and unchanged successor selection. Confirm the original cutover proof is unchanged and the harness closes every owned actor.
- Use owned fixtures to resume pending, moving and deleting checkpoints after a verified relaunch. Assert that invalid or edited contents remain protected and repeat successful retirement idempotently.
- Run the surrounding Node 22 installer tests and typecheck. Retain disposition, actor closure and stable evidence paths for the hosted tests.

## 3. Test-strategy coverage

| LLD strategy item | Covered by |
| :--- | :--- |
| Retirement resumes after an authenticated restart of the selected successor | `t2` |
| Retirement rejects conflicting or changing successor readiness | `t1` |
| Interrupted predecessor retirement resumes safely after a verified relaunch | `t2` |
| Original cutover instance retirement preserves predecessor actor and metadata checks | `t1` |

## 4. References

- **[[c1]]** `prior-artifact` `docs/standalone/resume-dev-predecessor-retirement-after-successor-E20261221700d3081/S001/LLD.md#2-contract-details`
- **[[c2]]** `prior-artifact` `docs/standalone/resume-dev-predecessor-retirement-after-successor-E20261221700d3081/S001/LLD.md#5-error-paths`
- **[[c3]]** `prior-artifact` `docs/standalone/resume-dev-predecessor-retirement-after-successor-E20261221700d3081/S001/LLD.md#3-data-model-changes`
- **[[c4]]** `prior-artifact` `docs/standalone/resume-dev-predecessor-retirement-after-successor-E20261221700d3081/S001/LLD.md#6-test-strategy`
- **[[c5]]** `prior-artifact` `docs/standalone/resume-dev-predecessor-retirement-after-successor-E20261221700d3081/S001/LLD.md#7-migration`
- **[[c6]]** `analyze-bundle` `src/installer/__tests__/dev-cutover.test.ts:144-234`
- **[[c7]]** `analyze-bundle` `src/installer/__tests__/installed-dev-cutover.test.ts`
