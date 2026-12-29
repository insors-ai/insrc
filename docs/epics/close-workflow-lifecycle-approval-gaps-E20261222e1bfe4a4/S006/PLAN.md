<!-- insrc:artifact PLAN-e1bfe4a4e63b6e95-s6 -->

# Plan: STORY-e1bfe4a4e63b6e95-s6

## Summary

**Epic:** `close-workflow-lifecycle-approval-gaps`
**LLD run:** `wf-1798540025053-4qvwzf`
**LLD effective hash:** `a43a397fc83e...`

Building s6 adds a new amendment kind for definition notes and keeps it out of every HLD path at one choke point, then adds the store function, daemon call and MCP tool that propose a note. Readers and the definition page then show approved notes beside the original text, and the approval path approves a note without flagging designs and commits the re-rendered definition page. A live check on a throwaway repository closes it, followed by ending EPIC-a9c381c41406d482 as superseded.

## Contents

1. [Epic impact analysis](#1-epic-impact-analysis)
2. [Tasks](#2-tasks)
3. [Test-strategy coverage](#3-test-strategy-coverage)
4. [References](#4-references)

## 1. Epic impact analysis

**Stories covered:** `s1`, `s2`, `s3`, `s4`, `s5`

s1: insrc_workflow_end ends a pending note unchanged; the t6 live check ends EPIC-a9c381c41406d482 with it. s2: the approval check-in (src/daemon/approve-pipeline.ts) gains one definition-note entry; insrc_workflow_revise excludes AMD and re-renders the DEF page through renderDefinePage, so its DEF re-render must pass the notes. s3: gates.ts sets driftTargeted and calls flagApprovedAmendment for every AMD; a note must skip both, and approvedInApplyOrder's filter keeps notes out of effectiveDriftHld. s4: the converter reads legacy flat AMDs without inspecting kind; notes are only written in the current shape, no change. s5: no interaction.

**Sources:**
- .insrc/artifacts/BUILD-e1bfe4a4e63b6e95-s1.json
- .insrc/artifacts/BUILD-e1bfe4a4e63b6e95-s2.json
- .insrc/artifacts/BUILD-e1bfe4a4e63b6e95-s3.json
- .insrc/artifacts/BUILD-e1bfe4a4e63b6e95-s4.json
- .insrc/artifacts/BUILD-e1bfe4a4e63b6e95-s5.json

## 2. Tasks

| # | Task | Size | Status | Depends on | Tests | Derived from |
| :--- | :--- | :--- | :--- | :--- | :--- | :--- |
| 1 | **`t1`** Definition note amendment kind and record validation | M | — | — | unit: src/workflow/amendments/__tests__/definition-notes.test.ts: record validator accepts a note and refuses mixed bases and malformed targets or effects; unit: src/workflow/amendments/__tests__/store.test.ts and src/workflow/convert/__tests__ pass unchanged | [[c5]] [[c6]] |
| 2 | **`t2`** Keep notes out of every HLD path | S | — | `t1` | unit: src/workflow/amendments/__tests__/definition-notes.test.ts: an approved note leaves getEffectiveHash and scanLldStaleness unchanged; approvedInApplyOrder excludes it; applyOne throws; driftTargetStories returns [] | [[c2]] [[c6]] |
| 3 | **`t3`** proposeDefinitionAmendment | M | — | `t1` | unit: src/workflow/amendments/__tests__/definition-notes.test.ts: proposeDefinitionAmendment writes one pending AMD; each refusal names its target or field and writes nothing | [[c1]] [[c6]] |
| 4 | **`t4`** workflow.proposeDefinitionNote daemon call and insrc_definition_note MCP tool | M | — | `t3` | integration: src/daemon/__tests__/workflow-definition-note.test.ts: the daemon call refuses an unregistered repo, forwards refusals, and writes a pending AMD that insrc_present lists as presented; integration: src/mcp/__tests__/definition-note-tool.test.ts: argument validation, forwarding, description wording; tool-list snapshot and steering rows; unit: src/daemon/__tests__/repo-call-audit.test.ts, repo-call-table.test.ts and daemon-doc-repo-table.test.ts pass with the new row | [[c1]] [[c8]] [[c9]] |
| 5 | **`t5`** getEffectiveDefinition and the definition readers | M | — | `t1` | unit: src/workflow/amendments/__tests__/definition-notes.test.ts: getEffectiveDefinition latest-wins with replacedBy, orphaned notes, no-notes identity; integration: src/workflow/__tests__/definition-notes-readers.test.ts: requireApprovedEpic, readPlanUpstream, the design.story and design.epic contexts and the tracker context show the original text with the note | [[c3]] [[c6]] |
| 6 | **`t6`** Notes on the DEF page and its re-renders | M | — | `t5` | integration: src/workflow/__tests__/definition-notes-readers.test.ts: renderDefinePage and each re-render path show the note; no-notes output is unchanged | [[c3]] [[c6]] |
| 7 | **`t7`** Approve a note without drift flagging and commit the DEF page | M | — | `t2`, `t6` | integration: src/daemon/__tests__/workflow-definition-note.test.ts: approving the note through the approve pipeline flags no record, leaves every LLD's staleness unchanged, and commits the re-rendered DEF page with the AMD head; unit: src/workflow/amendments/__tests__/definition-notes.test.ts: approveAmendment approves a note without driftTargeted or flagging | [[c4]] [[c9]] [[c6]] |
| 8 | **`t8`** Live check on a throwaway repository | S | — | `t4`, `t5`, `t7` | smoke: Propose, present and approve a note on a throwaway repository; DEF page and design.story start show it; no LLD flagged; missing-criterion refusal; smoke: End EPIC-a9c381c41406d482 as superseded by STORY-e1bfe4a4e63b6e95-s6 | [[c7]] [[c8]] |

### 2.1 TASK-e1bfe4a4e63b6e95-s6-t1 — Definition note amendment kind and record validation

Add DefinitionSupersede (target, effect, reason, decidingRecord) to the Amendment union and AMENDMENT_TYPES, and an optional definitionBaseHash to AmendmentRecord. isAmendmentRecord validates the note's target and effect shape and enforces exactly one base: a note has hldBaseRunId '' and a non-empty definitionBaseHash; every other kind has a non-empty hldBaseRunId and no definitionBaseHash.

**Acceptance checks:**
- isAmendmentRecord accepts a well-formed note and every existing HLD amendment record unchanged
- isAmendmentRecord refuses a note with a non-empty hldBaseRunId or no definitionBaseHash, an HLD kind with definitionBaseHash, and a note with a malformed target or effect
- Existing amendment tests and the s4 convert tests pass unchanged

### 2.2 TASK-e1bfe4a4e63b6e95-s6-t2 — Keep notes out of every HLD path

approvedInApplyOrder returns HLD kinds only, so the effective HLD, its hash, the staleness scan, the plan gate, effectiveDriftHld and delivery currency never see a note. applyOne gets an explicit note case that throws AmendmentApplyError; driftTargetStories returns [] for a note.

**Acceptance checks:**
- getEffectiveHash and scanLldStaleness give the same results with and without an approved note
- approvedInApplyOrder never returns a note
- applyAmendments throws a named error when handed a note directly; driftTargetStories returns []

### 2.3 TASK-e1bfe4a4e63b6e95-s6-t3 — proposeDefinitionAmendment

Store function that checks the input (non-blank reason and replacement text, decidingRecord an artifact id), that the Epic's DEF is approved, and that the target exists (global constraint, Story-local constraint, Story, criterion), then writes one pending AMD with hldBaseRunId '' and definitionBaseHash set to the approved DEF's content hash. Every refusal returns a coded error naming the problem and writes nothing.

**Acceptance checks:**
- A valid note writes exactly one pending AMD with the right shape
- definition-target-absent names the missing id for a constraint, a Story-local constraint, a Story and a criterion, and no file is written
- definition-not-approved and invalid-definition-note refusals write nothing

### 2.4 TASK-e1bfe4a4e63b6e95-s6-t4 — workflow.proposeDefinitionNote daemon call and insrc_definition_note MCP tool

A daemon call wrapping proposeDefinitionAmendment, registered with the repo gate and an audit row as a modifying call, a docs/daemon.md row, and an MCP tool that validates its arguments and forwards to it, with its tool-list snapshot and steering catalog rows (CLAUDE.md, AGENTS.md, steering block). Both names are internal to s6, per the user.

**Acceptance checks:**
- The daemon call refuses a missing or unregistered repo and forwards each coded refusal
- A valid call writes a pending AMD that insrc_present lists as presented
- The MCP tool refuses bad arguments before calling the daemon; the tool-list snapshot, steering rows and repo-call audit and doc tables pass
- The tool description says proposing never approves and names insrc_present and insrc_workflow_approve

### 2.5 TASK-e1bfe4a4e63b6e95-s6-t5 — getEffectiveDefinition and the definition readers

getEffectiveDefinition attaches approved notes to the stored DEF (latest wins, earlier marked replacedBy, orphaned notes listed apart). requireApprovedEpic returns it, and the prompt builders of design.story, design.epic, plan (readPlanUpstream), build (via the plan upstream) and the tracker show each note beside its item.

**Acceptance checks:**
- Each reader shows the original text with the note's new wording or 'Retired' and its reason
- Two notes on one item show the later as current and the earlier as replaced; a note on a removed item is listed apart
- A definition with no notes reads exactly as before

### 2.6 TASK-e1bfe4a4e63b6e95-s6-t6 — Notes on the DEF page and its re-renders

renderDefinePage renders each note beside its item and a 'Notes on removed items' list. Its other callers (tracker-auto, tracker link, questions, revise) pass the notes so any re-render keeps them.

**Acceptance checks:**
- The DEF page shows each noted item's original text with the note, its reason and deciding record
- Every re-render path keeps the notes
- A definition with no notes renders byte-for-byte as before

### 2.7 TASK-e1bfe4a4e63b6e95-s6-t7 — Approve a note without drift flagging and commit the DEF page

In approveArtifactByJsonPath (src/workflow/gates.ts) and approveAmendment, a note is approved without driftTargeted and without flagApprovedAmendment. The daemon approval re-renders the DEF page with the notes, and one definition-note entry in s2's check-in file-set rule (src/daemon/approve-pipeline.ts) adds the Define's json, md and log to the commit; the TUI path commits nothing, as today. Other kinds are unchanged. A failed page write leaves the approval standing and is reported.

**Acceptance checks:**
- Approving a note through insrc_workflow_approve flags no record and leaves every LLD's staleness unchanged
- approveAmendment skips drift flagging for a note
- The approval commit contains the AMD head and the re-rendered DEF page, json and log; other AMD approvals commit the same files as before
- A page write failure leaves the note approved and is reported in the approval result

### 2.8 TASK-e1bfe4a4e63b6e95-s6-t8 — Live check on a throwaway repository

On a throwaway repository under /home/subho/work/tmp with a copy of an approved epic: propose a note through the MCP tool, present it, approve it on the user's yes, and confirm the DEF page and a design.story start show it and no LLD is flagged; propose a note on a missing criterion and confirm the refusal. Then, in this repository, end EPIC-a9c381c41406d482 as superseded by STORY-e1bfe4a4e63b6e95-s6 with insrc_present and the user's yes.

**Acceptance checks:**
- The note is proposed, presented and approved on the user's yes; the DEF page and a design.story start show it; no LLD is flagged
- A note on a missing criterion is refused naming it, and nothing is written
- EPIC-a9c381c41406d482 is ended as superseded by STORY-e1bfe4a4e63b6e95-s6

## 3. Test-strategy coverage

| LLD strategy item | Covered by |
| :--- | :--- |
| src/workflow/amendments/__tests__/definition-notes.test.ts: proposeDefinitionAmendment success writes one pending AMD with hldBaseRunId '' and definitionBaseHash; each refusal (not-approved, target-absent for constraint / story / criterion / Story-local constraint, invalid note) writes nothing | `t3` |
| src/workflow/amendments/__tests__/definition-notes.test.ts: approvedInApplyOrder excludes notes; getEffectiveHash and scanLldStaleness equal with and without an approved note; applyOne throws on a note; driftTargetStories returns [] | `t2` |
| src/workflow/amendments/__tests__/definition-notes.test.ts: getEffectiveDefinition latest-wins with replacedBy, orphaned notes, no-notes identity | `t5` |
| src/workflow/amendments/__tests__/definition-notes.test.ts: record validator refuses a note with hldBaseRunId set and an HLD kind with definitionBaseHash | `t1` |
| src/daemon/__tests__/workflow-definition-note.test.ts: the daemon call refuses an unregistered repo, forwards refusals, and writes a pending AMD that insrc_present lists as presented | `t4` |
| src/daemon/__tests__/workflow-definition-note.test.ts: approving the note through the approve pipeline flags no record, leaves every LLD's staleness unchanged, and commits the re-rendered DEF page with the AMD head | `t7` |
| src/workflow/__tests__/definition-notes-readers.test.ts: requireApprovedEpic, readPlanUpstream, the design.story and design.epic contexts, the tracker context and renderDefinePage all show the original text with the note | `t5`, `t6` |
| src/mcp/__tests__/definition-note-tool.test.ts: insrc_definition_note validates arguments and forwards to the daemon call; tool-list snapshot and steering catalog rows | `t4` |
| Propose a note through the MCP tool, present it, approve it with the user's yes, confirm the DEF page and a design.story start show it and no LLD is flagged; propose a note on a missing criterion and confirm the refusal | `t8` |
| End EPIC-a9c381c41406d482 in this repository as superseded by STORY-e1bfe4a4e63b6e95-s6 after the BUILD is approved, with insrc_present and the user's yes (ac5) | `t8` |

## 4. References

- **[[c1]]** `prior-artifact` `LLD s6 contractDetails proposeDefinitionAmendment`
- **[[c2]]** `prior-artifact` `LLD s6 contractDetails approvedInApplyOrder`
- **[[c3]]** `prior-artifact` `LLD s6 contractDetails getEffectiveDefinition, requireApprovedEpic, renderDefinePage`
- **[[c4]]** `prior-artifact` `LLD s6 contractDetails approveAmendment`
- **[[c5]]** `prior-artifact` `LLD s6 dataModelChanges`
- **[[c6]]** `prior-artifact` `LLD s6 errorPaths`
- **[[c7]]** `prior-artifact` `LLD s6 testStrategy`
- **[[c8]]** `prior-artifact` `LLD s6 migration`
- **[[c9]]** `stakeholder` `User resolution of LLD s6 open questions q68487446 (names internal to s6) and q4dee7a8b (definition-note entry in s2's check-in rule)`
