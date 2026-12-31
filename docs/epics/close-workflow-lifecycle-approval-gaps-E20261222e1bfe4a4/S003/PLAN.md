<!-- insrc:artifact PLAN-e1bfe4a4e63b6e95-s3 -->

# Plan: STORY-e1bfe4a4e63b6e95-s3

## Summary

**Epic:** `close-workflow-lifecycle-approval-gaps`
**LLD run:** `wf-1798434942822-7x76hy`
**LLD effective hash:** `a43a397fc83e...`

The build first teaches the lifecycle to flag completed records and to clear a flag on update, then adds the three flag sources (amendment approval, BUILD deviations, bugfix design impact) on top of the existing approval paths. The staleness scan and plan gate are moved onto stored flags without changing older Epics. Finally a bound acknowledgement call and its MCP tool are added, with the flag reported wherever records are listed, and the loop is checked live.

## Contents

1. [Epic impact analysis](#1-epic-impact-analysis)
2. [Tasks](#2-tasks)
3. [Test-strategy coverage](#3-test-strategy-coverage)
4. [References](#4-references)

## 1. Epic impact analysis

**Stories covered:** `s1`, `s2`

s1: the ack call reuses s1's binding (expectedHeadHash checked before and under the lock, confirmation-required / head-changed shapes) and its handler pattern in src/daemon/workflow-end.ts; ISSUE-60749d5c012580e7 (a late refused write may leave a journal trace) applies to the ack too. s1 also added the 'defer' approval and 'resume' step; a deferred ISSUE's designImpact flags only when its bugfix BUILD is approved, so deferral does not flag. s2: workflow.revise writes through updateContent, so clearing the flag there makes revise the 'updated' path with no change to revise itself; s2's revisionPresentable gives approved LLD/HLD digests for the ack; s2's approve-pipeline check-in now commits more files on approval, and flag writes from approval must be included in that set (they change LLD heads and logs). s2's known limit (revise does not apply per-step schema limits) is unaffected.

**Sources:**
- /home/subho/work/dev/insors/insrc/.insrc/artifacts/BUILD-e1bfe4a4e63b6e95-s1.json
- /home/subho/work/dev/insors/insrc/.insrc/artifacts/BUILD-e1bfe4a4e63b6e95-s2.json
- /home/subho/work/dev/insors/insrc/.insrc/artifacts/LLD-e1bfe4a4e63b6e95-s3.json

## 2. Tasks

| # | Task | Size | Status | Depends on | Tests | Derived from |
| :--- | :--- | :--- | :--- | :--- | :--- | :--- |
| 1 | **`t1`** Lifecycle: flag completed records and clear a flag on update | S | — | — | unit: src/workflow/artifact-core/__tests__/lifecycle.test.ts: mark-stale / ack-stale from completed keep status; withdrawn and superseded refuse; unit: src/workflow/artifact-core/__tests__/lifecycle-service.test.ts: updateContent clears the flag with resolution 'updated'; identical content leaves it | [[c2]] [[c3]] [[c1]] |
| 2 | **`t2`** Flag the LLDs an approved amendment alters | M | — | `t1` | unit: src/workflow/amendments/__tests__/drift-targets.test.ts: altered LLDs per amendment type; proposing LLD excluded; integration: src/daemon/__tests__/drift-on-approve.test.ts: AMD approval flags owning and consuming LLDs only; failure reported in driftFlagFailures; check-in includes flagged files | [[c1]] [[c2]] [[c7]] |
| 3 | **`t3`** Staleness scan, plan gate and chain status honour stored flags | M | — | `t2` | unit: src/workflow/__tests__/gates-stale.test.ts: flagged LLD refused; drift-marked amendments ignored in the hash check; legacy amendments unchanged; unit: src/workflow/amendments/__tests__/staleness.test.ts: stored flags reported with cause; chain status shows it | [[c1]] [[c9]] |
| 4 | **`t4`** Record BUILD design deviations and flag them on BUILD approval | M | — | `t1` | integration: src/daemon/steps/build-step/__tests__/design-deviations.test.ts: invalid-design-deviation refused; valid list recorded; integration: src/daemon/__tests__/drift-on-approve.test.ts: BUILD approval flags designDeviations targets; ended target skipped; none flags nothing | [[c4]] [[c7]] |
| 5 | **`t5`** ISSUE designImpact flags on its bugfix BUILD approval | M | — | `t4` | integration: src/daemon/__tests__/drift-on-approve.test.ts: bugfix BUILD approval flags the ISSUE's designImpact targets; ISSUE approval or defer flags nothing | [[c5]] [[c7]] |
| 6 | **`t6`** workflow.ackDrift daemon call | M | — | `t1` | integration: src/daemon/__tests__/workflow-ack-drift.test.ts: each refusal; success with reason and actor; pending and approved records | [[c1]] [[c7]] |
| 7 | **`t7`** MCP tool and drift reporting | M | — | `t3`, `t6` | integration: src/workflow/__tests__/pending.test.ts and artifact-content tests: drift present on a flagged record, absent otherwise; integration: src/mcp/__tests__/present-dispatch.test.ts: drift map for presented and revisable names; ack tool argument checks; tool-surface golden | [[c1]] [[c6]] |
| 8 | **`t8`** Live check on a throwaway repo | S | — | `t2`, `t3`, `t5`, `t7` | smoke: S003/evidence/t8-smoke.md: amendment flags only the altered LLD; acknowledge and revise clear flags | [[c8]] |

### 2.1 TASK-e1bfe4a4e63b6e95-s3-t1 — Lifecycle: flag completed records and clear a flag on update

Widen mark-stale and ack-stale to also accept 'completed'; make LifecycleService.updateContent remove lifecycle.stale on a content change and record resolution 'updated' with the cleared cause on the update entry.

**Acceptance checks:**
- mark-stale and ack-stale succeed on a completed record and leave its status unchanged; withdrawn and superseded still refuse
- an update that changes content on a flagged record removes lifecycle.stale and its change-log entry records resolution 'updated' and the cleared cause
- an update with identical content writes nothing and leaves the flag

### 2.2 TASK-e1bfe4a4e63b6e95-s3-t2 — Flag the LLDs an approved amendment alters

Compute an amendment's altered LLDs from its type and the HLD's storyBoundaries (owner and consumers of its contractId; none for addStory, rollout.* and nonFunctional.retarget; the proposing LLD excluded). After approveAmendment stores the approval, stamp the amendment with a drift marker and mark-stale each altered, existing LLD with upstream = the AMD; report failures as driftFlagFailures without undoing the approval, and include the flagged records' files in the approval's check-in.

**Acceptance checks:**
- a sharedContract amendment flags exactly the owning and consuming Stories' existing LLDs, naming the AMD and its revision
- addStory, rollout.* and nonFunctional.retarget amendments flag nothing
- the LLD that proposed the amendment is not flagged
- a failing mark-stale is logged, the amendment stays approved, the other LLDs are flagged, and insrc_workflow_approve's result lists the failure under driftFlagFailures
- a newly approved amendment carries the drift marker
- with commitArtifacts on, the flagged LLDs' head and log files are part of the approval's check-in

### 2.3 TASK-e1bfe4a4e63b6e95-s3-t3 — Staleness scan, plan gate and chain status honour stored flags

scanLldStaleness reports an LLD with lifecycle.stale as stale with the flag's cause; both it and requireApprovedLld leave drift-marked amendments out of the effective-hash comparison, so legacy amendments behave as today. requireApprovedLld refuses an unacknowledged flagged LLD with the cause and how to clear it; the chain status shows the cause.

**Acceptance checks:**
- a flagged LLD is reported stale with its cause and refused by the plan gate until updated or acknowledged
- a drift-marked amendment never hash-stales an LLD it did not flag
- an Epic whose amendments carry no drift marker keeps today's staleness result
- the chain status shows STALE with the flag's cause for a flagged LLD

### 2.4 TASK-e1bfe4a4e63b6e95-s3-t4 — Record BUILD design deviations and flag them on BUILD approval

Add an optional designDeviations argument to insrc_build_step validate and the daemon validate phase; check each target is an existing HLD, LLD or DEF of the same Epic (else refuse invalid-design-deviation) and record the list on the BUILD record (last call wins). On BUILD approval, mark-stale each named record with upstream = the BUILD, skipping ended targets, reporting failures, and including the flagged records' files in the approval's check-in.

**Acceptance checks:**
- validate with a bad or foreign target refuses invalid-design-deviation and changes nothing
- validate with valid targets records designDeviations on the BUILD record
- approving the BUILD flags each named record naming the BUILD; a BUILD without designDeviations flags nothing
- an ended target is skipped and reported as target-ended
- with commitArtifacts on, the flagged records' head and log files are part of the approval's check-in

### 2.5 TASK-e1bfe4a4e63b6e95-s3-t5 — ISSUE designImpact flags on its bugfix BUILD approval

Add an optional designImpact field to the ISSUE body and its issue-capture schema; when the BUILD of that ISSUE's bugfix is approved, mark-stale each named design record with upstream = the ISSUE through t4's flagging path, skipping ended targets and reporting failures. Approving or deferring the ISSUE itself flags nothing.

**Acceptance checks:**
- an ISSUE with designImpact flags the named records when its bugfix BUILD is approved, naming the ISSUE
- approving or deferring the ISSUE flags nothing
- an ISSUE without designImpact flags nothing; existing ISSUEs stay valid

### 2.6 TASK-e1bfe4a4e63b6e95-s3-t6 — workflow.ackDrift daemon call

Add the bound acknowledgement handler following workflow.end: resolve the record, refuse invalid-request, confirmation-required, head-changed and not-flagged, then apply ack-stale with the reason and actor under expectedHeadHash, returning a DriftResolution. Register it in handler-runtime, repo-call-audit and threads/method-class, and document it in docs/daemon.md.

**Acceptance checks:**
- each refusal is returned with its shape and nothing is written
- a valid acknowledgement clears the flag, keeps the status, and the ack-stale entry carries the reason and actor
- works for a pending record (headDigests) and an approved or completed record (revisionDigests)
- the call appears in the audit and thread-routing tables

### 2.7 TASK-e1bfe4a4e63b6e95-s3-t7 — MCP tool and drift reporting

Add insrc_workflow_ack_drift (argument checks, relay to workflow.ackDrift); add the optional drift field to the pending list and the content reply and a drift map to insrc_present for presented and revisable names; regenerate the tool-surface golden and the steering catalog rows in src/prompts/steering-block.md, CLAUDE.md and AGENTS.md.

**Acceptance checks:**
- the tool refuses a missing digest or blank reason without calling the daemon and relays the daemon's answer otherwise
- a flagged record shows drift (cause, kind, revision, since) in the pending list, the content reply and insrc_present; an unflagged record shows none
- the tool-surface golden and the steering catalog list insrc_workflow_ack_drift

### 2.8 TASK-e1bfe4a4e63b6e95-s3-t8 — Live check on a throwaway repo

Rebuild and restart the daemon; on a throwaway repo outside /tmp, approve an amendment and see only the altered LLD flagged; present it and acknowledge it with the user's yes; revise another flagged record and see the flag cleared with resolution 'updated'; then unregister and delete the repo.

**Acceptance checks:**
- only the altered LLD is flagged after the amendment approval
- the acknowledgement, made after insrc_present and the user's yes, clears the flag with the reason recorded
- a revision clears another flag with resolution 'updated'
- the throwaway repo is unregistered and deleted

## 3. Test-strategy coverage

| LLD strategy item | Covered by |
| :--- | :--- |
| src/workflow/amendments/__tests__/drift-targets.test.ts (amendment type -> altered LLDs from the HLD's storyBoundaries; proposing LLD excluded) | `t2` |
| src/workflow/artifact-core/__tests__/lifecycle.test.ts (mark-stale / ack-stale allowed from completed; status unchanged) | `t1` |
| src/workflow/artifact-core/__tests__/lifecycle-service.test.ts (updateContent clears lifecycle.stale with resolution 'updated'; identical content leaves it) | `t1` |
| src/workflow/__tests__/gates-stale.test.ts (requireApprovedLld refuses a flagged LLD; ignores drift-marked amendments in the hash check; legacy amendments unchanged) | `t3` |
| src/workflow/amendments/__tests__/staleness.test.ts (scanLldStaleness reports stored flags with their cause) | `t3` |
| src/daemon/__tests__/workflow-ack-drift.test.ts (confirmation-required, head-changed, not-flagged, invalid-request, success with reason and actor in the ack-stale entry, pending and approved records) | `t6` |
| src/daemon/__tests__/drift-on-approve.test.ts (AMD approval flags the owning and consuming LLDs only; BUILD approval flags designDeviations targets; bugfix BUILD approval flags the ISSUE's designImpact targets; an ended target is skipped and reported; a failing mark-stale does not undo the approval) | `t2`, `t4`, `t5` |
| src/daemon/steps/build-step/__tests__ (validate refuses invalid-design-deviation and records valid designDeviations) | `t4` |
| src/workflow/__tests__/pending.test.ts and artifact-content tests (drift field present on a flagged record, absent otherwise) | `t7` |
| src/mcp/__tests__/present-dispatch.test.ts (drift map for presented and revisable names) and the tool-surface golden for insrc_workflow_ack_drift | `t7` |
| approve an amendment and see only the altered LLD flagged; present it and acknowledge with the user's yes; revise another flagged record and see the flag cleared with resolution 'updated' | `t8` |

## 4. References

- **[[c1]]** `prior-artifact` `LLD s3 contractDetails.api`
- **[[c2]]** `prior-artifact` `LLD s3 dataModelChanges: Lifecycle.stale (sc4 DriftFlag)`
- **[[c3]]** `prior-artifact` `LLD s3 dataModelChanges: LIFECYCLE_TABLE mark-stale / ack-stale`
- **[[c4]]** `prior-artifact` `LLD s3 dataModelChanges: BUILD body designDeviations`
- **[[c5]]** `prior-artifact` `LLD s3 dataModelChanges: ISSUE body designImpact`
- **[[c6]]** `prior-artifact` `LLD s3 dataModelChanges: pending / artifactContent / insrc_present drift field`
- **[[c7]]** `prior-artifact` `LLD s3 errorPaths`
- **[[c8]]** `prior-artifact` `LLD s3 testStrategy smoke level`
- **[[c9]]** `prior-artifact` `LLD s3 migration`
