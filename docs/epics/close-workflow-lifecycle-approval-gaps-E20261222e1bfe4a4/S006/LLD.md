<!-- insrc:artifact LLD-e1bfe4a4e63b6e95-s6 -->

# LLD: STORY-e1bfe4a4e63b6e95-s6 — Note a changed or retired definition constraint or criterion

## Summary

**Epic:** `close-workflow-lifecycle-approval-gaps`
**HLD base run:** `wf-1797921684890-qs7qhd`
**HLD effective hash:** `a43a397fc83e...`

A person can approve a typed note that rewords or retires one constraint or acceptance criterion of an approved Epic definition, with a reason. The note is an amendment of a new kind: a session proposes it through a new tool, it is presented and approved like any other amendment, and once approved every stage that reads the definition, and the definition page, shows the original text with the note beside it. Notes never touch the HLD, so approving one changes no HLD hash and marks no design stale.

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
11. [Open questions](#11-open-questions)

## 1. Epic impact analysis

**Stories covered:** `s1`, `s2`, `s3`, `s4`, `s5`

s1: insrc_workflow_end already ends a pending AMD (pending-review is endable), so a proposed note can be withdrawn with no change; ac5 uses it to end EPIC-a9c381c41406d482 as superseded by STORY-e1bfe4a4e63b6e95-s6. s2: the approval check-in commits an AMD's head and flagged records but not a re-rendered DEF page; a note approval must re-render and commit the DEF page so the definition page shows it (ac2). insrc_workflow_revise excludes AMD, which is consistent: a note is changed by proposing another note, not revised. s3: approveAmendment always sets driftTargeted and runs flagApprovedAmendment; driftTargetStories returns [] for an unlisted kind, but effectiveDriftHld replays all approved amendments onto the HLD, so a note must be kept out of that list (and out of the hash and staleness paths) or applyAmendments throws and the note would hash-stale every LLD, breaking ac3. s4: the converter reads legacy flat AMD records without inspecting the kind; a note is only ever written in the current shape, so no converter change is needed beyond not rejecting the kind. s5: no interaction (step-state store).

**Sources:**
- .insrc/artifacts/BUILD-e1bfe4a4e63b6e95-s1.json
- .insrc/artifacts/BUILD-e1bfe4a4e63b6e95-s2.json
- .insrc/artifacts/BUILD-e1bfe4a4e63b6e95-s3.json
- .insrc/artifacts/BUILD-e1bfe4a4e63b6e95-s4.json
- .insrc/artifacts/BUILD-e1bfe4a4e63b6e95-s5.json

## 2. HLD context

> See **HLD-e1bfe4a4e63b6e95** § 2. Framework summary

**Rollout phase:** <not in any phase>

**Adjacent scope (owned by other stories — do NOT implement here):**
- `s1`: The MCP tool's argument validation and description text, the new handler module, its audit and thread-routing rows, and the rewrite of the insrc_workflow_step tool description so it names only insrc_workflow_approve and supported tools. Closing the four named ISSUE records with the new tool, each on the user's confirmation, is the story's last step. — owns `sc1`, `sc2`
- `s2`: The review-pane rendering of the blocked state and the override control in the VS Code and JetBrains clients, the widened file set the approve follow-on commits, and how the supported revision path reuses the correction tool's draft-return behaviour. — owns `sc3`
- `s3`: How a later approved change determines which earlier records it contradicts, where the flag is shown, and the acknowledgement flow, which applies the existing ack-stale operation only on the user's confirmation. — owns `sc4`
- `s4`: Older-format detection during repo.add, the converter extension for flat legacy amendments, and leaving original records intact when conversion fails part-way. — owns `sc5`
- `s5`: The on-disk layout and write path of the durable store under the daemon's own directory, reload on start, and pruning by the existing 100-entry LRU and 1-hour idle TTL. — owns `sc6`
- `s7`: Private implementation of s7: Judge a Task on its own work, not the Story's later approval

## 3. Contract details

**Surface level:** internal-shared

### 3.1 `proposeDefinitionAmendment`

```typescript
proposeDefinitionAmendment(repoPath: string, input: { epicHash: string; target: DefinitionTarget; effect: DefinitionEffect; reason: string; decidingRecord?: string | undefined; proposedBy: AmendmentRecord['proposedBy'] }): Promise<{ readonly amendmentId: string } | { readonly error: 'definition-not-approved' | 'definition-target-absent' | 'invalid-definition-note'; readonly detail: string }>
```

**Parameters:**
- `repoPath: string` — Registered repository the Epic belongs to
- `input.epicHash: string` — Epic whose approved DEF the note targets
- `input.target: DefinitionTarget` — {kind:'constraint', constraintId, storyId?} for a global or Story-local constraint, or {kind:'criterion', storyId, criterionId}
- `input.effect: DefinitionEffect` — {kind:'replaced', text} to reword, or {kind:'retired'} to retire
- `input.reason: string` — Why the item no longer holds; non-blank
- `input.decidingRecord: string` _(optional)_ — Artifact id of the record that decided the change, shown beside the note
- `input.proposedBy: AmendmentRecord['proposedBy']` — Workflow/run/step that proposed it, as for HLD amendments

**Returns:** `Promise<{ amendmentId } | { error, detail }>` — The id of the pending AMD written, or a refusal naming why; a refusal writes nothing

**Errors:**
- `definition-not-approved` when The Epic has no approved DEF (draft, pending, rejected, ended or missing)
- `definition-target-absent` when The named constraint, Story or criterion is not in the approved DEF; detail names the missing id (ac4)
- `invalid-definition-note` when Blank reason, blank replacement text, or a decidingRecord that is not an artifact id

**Preconditions:**
- The Epic's DEF is approved

**Postconditions:**
- On success exactly one new AMD head exists with status pending, amendment.type 'definition.supersede', hldBaseRunId '' and definitionBaseHash = the approved DEF's content hash
- On refusal no file is written

### 3.2 `approvedInApplyOrder`

```typescript
approvedInApplyOrder(records: readonly AmendmentRecord[]): AmendmentRecord[]
```

**Parameters:**
- `records: readonly AmendmentRecord[]` — Every amendment record of an Epic

**Returns:** `AmendmentRecord[]` — The approved HLD amendments in apply order; definition notes are now excluded

**Postconditions:**
- No returned record has amendment.type 'definition.supersede', so getEffectiveHld, getEffectiveHash, scanLldStaleness, the plan gate (src/workflow/gates.ts:458), effectiveDriftHld and src/workflow/delivery/currency.ts never see a note (ac3)

### 3.3 `getEffectiveDefinition`

```typescript
getEffectiveDefinition(repoPath: string, epicHash: string, define: DefineArtifact): DefineArtifact & { readonly definitionNotes: readonly DefinitionNoteView[] }
```

**Parameters:**
- `repoPath: string` — Repository
- `epicHash: string` — Epic
- `define: DefineArtifact` — The approved DEF as stored; never modified

**Returns:** `DefineArtifact & { definitionNotes }` — The stored definition unchanged, plus one view per approved note (target, original text, effect, reason, decidingRecord, amendmentId, approvedAt); the latest approved note on an item wins and earlier ones are listed as replaced; a note whose target is no longer in the DEF is returned with orphaned: true

**Preconditions:**
- define is the Epic's approved DEF

**Postconditions:**
- The original constraint and criterion text is never altered (k4)

### 3.4 `requireApprovedEpic`

```typescript
requireApprovedEpic(repoPath: string, epicHash: string): DefineArtifact & { readonly definitionNotes: readonly DefinitionNoteView[] }
```

**Parameters:**
- `repoPath: string` — Repository
- `epicHash: string` — Epic

**Returns:** `DefineArtifact & { definitionNotes }` — The approved DEF read through getEffectiveDefinition, so design.story, design.epic, readPlanUpstream (plan and build) and the tracker context all receive the notes (ac2)

**Errors:**
- `ArtifactNotApprovedError` when Unchanged: the DEF is not approved

**Postconditions:**
- Callers that ignore definitionNotes behave as before

### 3.5 `renderDefinePage`

```typescript
renderDefinePage(artifact: DefineArtifact & { readonly definitionNotes?: readonly DefinitionNoteView[] | undefined }): string
```

**Parameters:**
- `artifact: DefineArtifact & { definitionNotes? }` — Definition, optionally with its notes

**Returns:** `string` — The DEF page; each noted constraint or criterion keeps its original text and gains a 'Note (AMD-…)' line with the new wording or 'Retired', the reason and the deciding record (ac2)

**Postconditions:**
- A definition with no notes renders byte-for-byte as before

### 3.6 `approveAmendment`

```typescript
approveAmendment(repoPath: string, amendmentId: string, approvedBy: string, opts?: AmendmentDecisionOptions): Promise<AmendmentRecord>
```

**Parameters:**
- `repoPath: string` — Repository
- `amendmentId: string` — Pending AMD
- `approvedBy: string` — Approver
- `opts: AmendmentDecisionOptions` _(optional)_ — Lifecycle options

**Returns:** `Promise<AmendmentRecord>` — The approved record

**Errors:**
- `AmendmentImmutabilityError` when Unchanged: the amendment is not pending

**Preconditions:**
- Called only from the insrc_workflow_approve pipeline

**Postconditions:**
- A definition note is approved without driftTargeted and without flagApprovedAmendment, so no record is flagged (ac3); the approval check-in re-renders the DEF page and commits it with the AMD head

## 4. Data model changes

### 4.1 `Amendment (union)` — field-add

New member DefinitionSupersede { type: 'definition.supersede'; target: DefinitionTarget; effect: DefinitionEffect; reason: string; decidingRecord?: string | undefined }. DefinitionTarget = { kind: 'constraint'; constraintId: string; storyId?: string | undefined } | { kind: 'criterion'; storyId: string; criterionId: string }. DefinitionEffect = { kind: 'replaced'; text: string } | { kind: 'retired' }. Exhaustive switches (applyOne in src/workflow/amendments/applier.ts:58, driftTargetStories) handle it: applyOne throws if a note ever reaches it, driftTargetStories returns [].

**Call sites:**
- `src/workflow/amendments/types.ts:43`
- `src/workflow/amendments/applier.ts:58`
- `src/workflow/amendments/drift-targets.ts:48`

### 4.2 `AmendmentRecord` — field-add

Optional definitionBaseHash: the content hash of the approved DEF the note was proposed against. Invariant: a definition note has hldBaseRunId '' and a non-empty definitionBaseHash; every other kind has a non-empty hldBaseRunId and no definitionBaseHash. The record validator refuses any other combination.

**Call sites:**
- `src/workflow/amendments/types.ts:177`
- `src/workflow/amendments/store.ts:130`

### 4.3 `DefinitionNoteView` — new

Read-side view, never stored: { amendmentId, target, originalText, effect, reason, decidingRecord?, approvedAt, orphaned?: true, replacedBy?: string }. Produced by getEffectiveDefinition from approved notes; consumed by the definition readers and renderDefinePage.

**Call sites:**
- `src/workflow/gates.ts:245`
- `src/workflow/record-pages.ts:49`

## 5. Diagrams

- [Sequence diagram](./sequence-diagram.html)

## 6. Error paths

**Error cases**

- **A note names a constraint, Story or criterion id that the approved DEF does not have (ac4)** (recoverable)
  - Detection: proposeDefinitionAmendment reads the approved DEF and looks the target up: a constraint id in body.constraints (or in the named Story's local constraints), a Story id in body.stories, a criterion id in that Story's acceptanceCriteria
  - Response: Returns { error: 'definition-target-absent', detail } naming the missing id and where it was looked for; no AMD id is allocated and no file is written
  - User impact: The session sees which id is wrong and can propose again with the right one
- **The Epic's DEF is not approved (draft, pending, rejected, ended or missing)** (recoverable)
  - Detection: proposeDefinitionAmendment reads the DEF lifecycle status before checking the target
  - Response: Returns { error: 'definition-not-approved', detail } with the current status; nothing is written
  - User impact: A note can only qualify an approved definition; a draft one is revised instead
- **Blank reason, blank replacement text, or a decidingRecord that is not an artifact id** (recoverable)
  - Detection: Input validation in the daemon call before any read of the store; decidingRecord checked with ArtifactIds.parse
  - Response: Returns { error: 'invalid-definition-note', detail } naming the field; nothing is written
  - User impact: The caller fixes the field and retries
- **A definition note reaches an HLD path (applyAmendments, driftTargetStories) through a caller that bypasses approvedInApplyOrder** (terminal)
  - Detection: applyOne's switch has an explicit 'definition.supersede' case
  - Response: applyOne throws AmendmentApplyError naming the note as not an HLD amendment, rather than silently changing the HLD; driftTargetStories returns []
  - User impact: A future caller that forgets the filter fails loudly in tests instead of staling designs
- **The DEF page cannot be re-rendered after a note is approved (write error)** (recoverable)
  - Detection: The approval check-in's page write throws
  - Response: The approval stands (the AMD is approved); the failure is logged and reported in the approval result like s2's other check-in failures, and the next DEF page render (tracker link, revise) shows the note
  - User impact: The page shows the note after the next re-render; readers that use getEffectiveDefinition already see it
- **A stored AMD record has a definition.supersede amendment with a non-empty hldBaseRunId, or an HLD kind with definitionBaseHash set** (recoverable)
  - Detection: isAmendmentRecord / amendmentOfHead validation
  - Response: The record is treated as malformed and skipped by listAmendments with a warning, as other malformed records are
  - User impact: A hand-edited or corrupt note never reaches the HLD or the definition view

**Edge cases**

| Input | Expected |
| :--- | :--- |
| Two approved notes on the same criterion | getEffectiveDefinition shows the later approved one as current and lists the earlier with replacedBy naming the later AMD id; both stay readable |
| A note whose target was later removed from the DEF (the DEF was revised after the note) | Returned with orphaned: true and shown in a separate 'Notes on removed items' list on the DEF page; never attached to another item |
| A Story-local constraint (constraint with storyId) | Looked up in that Story's local constraints; a global constraint with the same id is not matched |
| A retired criterion | Readers show the original text struck as 'Retired' with the reason; the criterion id stays in the DEF so existing 'operationalizes' and validate mappings still resolve |
| A pending note that the user decides against | Ended with insrc_workflow_end (withdraw) after insrc_present and the user's yes, as any pending AMD; it never reaches the definition view |
| A DEF with no notes | requireApprovedEpic returns definitionNotes: [] and renderDefinePage output is byte-for-byte unchanged |
| An Epic whose HLD has approved amendments and also approved notes | getEffectiveHash and the staleness scan give the same values as with the notes absent |

**Invariants to preserve**

- Approving a definition note changes no HLD effective hash and flags no record: notes are excluded at approvedInApplyOrder and approved without driftTargeted or flagApprovedAmendment [[c12]]
- The approved DEF's stored text is never modified by a note; notes are read-side views [[c12]]
- Approval of a note happens only through insrc_workflow_approve after insrc_present; proposing writes a pending record and never approves [[c4]]
- A refused proposal writes nothing [[c12]]
- An ended note keeps its content and history readable [[c2]]

## 7. Test strategy

**Test framework:** `node:test via tsx (npx tsx --test), as the existing src/workflow/amendments/__tests__ suites use`

**Test levels**

- **unit** — Note record shape, validation, target lookup and the HLD exclusion
  - Subjects: `src/workflow/amendments/__tests__/definition-notes.test.ts: proposeDefinitionAmendment success writes one pending AMD with hldBaseRunId '' and definitionBaseHash; each refusal (not-approved, target-absent for constraint / story / criterion / Story-local constraint, invalid note) writes nothing`, `src/workflow/amendments/__tests__/definition-notes.test.ts: approvedInApplyOrder excludes notes; getEffectiveHash and scanLldStaleness equal with and without an approved note; applyOne throws on a note; driftTargetStories returns []`, `src/workflow/amendments/__tests__/definition-notes.test.ts: getEffectiveDefinition latest-wins with replacedBy, orphaned notes, no-notes identity`, `src/workflow/amendments/__tests__/definition-notes.test.ts: record validator refuses a note with hldBaseRunId set and an HLD kind with definitionBaseHash`
  - Fixtures: `temp repo with an approved DEF (global and Story-local constraints, two Stories with criteria), an approved HLD with one approved HLD amendment, and an approved LLD`
- **integration** — Daemon call, MCP tool, approval pipeline and every definition reader
  - Subjects: `src/daemon/__tests__/workflow-definition-note.test.ts: the daemon call refuses an unregistered repo, forwards refusals, and writes a pending AMD that insrc_present lists as presented`, `src/daemon/__tests__/workflow-definition-note.test.ts: approving the note through the approve pipeline flags no record, leaves every LLD's staleness unchanged, and commits the re-rendered DEF page with the AMD head`, `src/workflow/__tests__/definition-notes-readers.test.ts: requireApprovedEpic, readPlanUpstream, the design.story and design.epic contexts, the tracker context and renderDefinePage all show the original text with the note`, `src/mcp/__tests__/definition-note-tool.test.ts: insrc_definition_note validates arguments and forwards to the daemon call; tool-list snapshot and steering catalog rows`
- **smoke** — Live end to end on a throwaway repository under /home/subho/work/tmp
  - Subjects: `Propose a note through the MCP tool, present it, approve it with the user's yes, confirm the DEF page and a design.story start show it and no LLD is flagged; propose a note on a missing criterion and confirm the refusal`, `End EPIC-a9c381c41406d482 in this repository as superseded by STORY-e1bfe4a4e63b6e95-s6 after the BUILD is approved, with insrc_present and the user's yes (ac5)`

**Acceptance mapping**

| Criterion | Proving tests |
| :--- | :--- |
| `ac1` | `definition-notes.test.ts: proposeDefinitionAmendment writes one pending AMD`, `workflow-definition-note.test.ts: the pending note is presented and approved only through the approve pipeline`, `smoke: propose, present, approve with the user's yes` |
| `ac2` | `definition-notes-readers.test.ts: every reader and the DEF page show the original text with the note`, `definition-notes.test.ts: getEffectiveDefinition latest-wins and orphaned` |
| `ac3` | `definition-notes.test.ts: getEffectiveHash and scanLldStaleness unchanged by an approved note`, `workflow-definition-note.test.ts: approving the note flags no record` |
| `ac4` | `definition-notes.test.ts: target-absent refusals name the missing id and write nothing`, `smoke: a note on a missing criterion is refused` |
| `ac5` | `smoke: EPIC-a9c381c41406d482 ended as superseded by STORY-e1bfe4a4e63b6e95-s6 through insrc_workflow_end` |

## 8. Migration

**State before:** The Amendment union has 11 HLD kinds and every approved amendment counts toward the effective HLD, its hash and staleness (src/workflow/amendments/types.ts:43, src/workflow/amendments/store.ts:294, src/workflow/amendments/effective.ts:50). There is no way to qualify an approved definition's constraint or criterion: the only changes are revising the DEF back to draft (s2) or a separate epic (EPIC-a9c381c41406d482, still a draft). Definition readers read the stored DEF as-is (src/workflow/gates.ts:245) and the DEF page renders it unchanged (src/workflow/record-pages.ts:49).

**State after:** A 'definition.supersede' amendment kind exists, proposed through the new insrc_definition_note tool and workflow.proposeDefinitionNote daemon call, presented and approved like any AMD. approvedInApplyOrder excludes notes, so no HLD hash, staleness or drift path sees them. requireApprovedEpic returns the definition with its approved notes, and the DEF page shows each note beside its item. EPIC-a9c381c41406d482 is ended as superseded by STORY-e1bfe4a4e63b6e95-s6.

**Zero downtime:** yes — **Data rewrite:** no

**Steps**

1. Add the DefinitionSupersede member to the Amendment union and the optional definitionBaseHash to AmendmentRecord; widen the record validator with the exactly-one-base rule — ↩ rollbackable
2. Filter notes out of approvedInApplyOrder and give applyOne and driftTargetStories explicit note cases — ↩ rollbackable
3. Add proposeDefinitionAmendment, the daemon call, its repo-gate and audit rows, and the MCP tool with its steering and snapshot rows — ↩ rollbackable
4. Approve notes without drift flagging and re-render and commit the DEF page in the approval check-in — ↩ rollbackable
5. Add getEffectiveDefinition, return it from requireApprovedEpic, and render notes on the DEF page — ↩ rollbackable
6. After the BUILD is approved, end EPIC-a9c381c41406d482 as superseded by STORY-e1bfe4a4e63b6e95-s6 with insrc_present and the user's yes — ✕ non-rollbackable

**Backward compat:** Existing AMD records are unchanged and keep their hldBaseRunId; the new field is optional and absent on them, so the effective HLD, its hash and every LLD's staleness stay identical. requireApprovedEpic's return type gains a field, so existing callers compile and behave as before. renderDefinePage output is byte-for-byte unchanged for a definition with no notes. An older daemon reading a repository that holds a note would see an unknown amendment kind: applyAmendments would throw for it, so a repository with approved notes needs this daemon version.

## 9. Alternatives considered

### 9.1 a1: Note as an AMD kind, kept out of the HLD list at the choke point, proposed through a dedicated MCP tool — **CHOSEN**

definition.supersede joins the Amendment union and AMD store; approvedInApplyOrder returns HLD kinds only; a new listApprovedDefinitionNotes and getEffectiveDefinition feed every definition reader; insrc_definition_note proposes.

Add DefinitionSupersede ({type:'definition.supersede', target: {kind:'constraint', constraintId, storyId?} | {kind:'criterion', storyId, criterionId}, effect: {kind:'replaced', text} | {kind:'retired'}, reason, decidingRecord?}) to the Amendment union and an optional definitionBaseHash to AmendmentRecord (exactly one of hldBaseRunId / definitionBaseHash non-empty). approvedInApplyOrder, the single choke point listApprovedAmendments and delivery/currency.ts use, keeps only HLD kinds, so the effective HLD, its hash, the staleness scan, the plan gate and s3's drift replay never see a note (ac3). A new listApprovedDefinitionNotes and getEffectiveDefinition(define, notes) return the stored definition with each item's latest approved note attached (and orphaned notes); requireApprovedEpic's callers (design.story, design.epic, readPlanUpstream, the build implement prompt via the plan upstream, the tracker context) and renderDefinePage read through it (ac2). A note is proposed through a new daemon call workflow.proposeDefinitionNote and MCP tool insrc_definition_note that check the target against the approved DEF and write a pending AMD, never an approval (ac1, ac4); it is presented and approved by the existing insrc_present and insrc_workflow_approve. Approving a note skips s3's drift flagging and its check-in re-renders and commits the DEF page.

### 9.2 a2: Separate NOTE record kind outside the AMD store

A new artifact kind (DNOTE-<epicHash>-<n>) with its own store and lifecycle, never seen by amendment code.

Introduce a new artifact kind with its own id scheme, codec, lifecycle rows, pending-list entry, present/approve support, check-in rule, converter entry and page renderer. The HLD amendment code is untouched because it never lists the new kind. Definition readers read the notes through getEffectiveDefinition as in a1.

**Rejected because:** Safe for ac3 but partial on ac1, k2 and k6 and the largest cost: it re-wires every lifecycle surface for a new kind.

### 9.3 a3: Note as an AMD kind proposed by design.story/plan synthesize only

As a1, but with no new tool: notes are proposed only as amendment proposals emitted by a design.story or plan run.

Same data model and choke-point filter as a1. Instead of a dedicated tool, the design.story (and plan) synthesize schemas accept definitionNoteProposals alongside amendmentProposals; the orchestrator writes them as pending AMDs after checking the target.

**Rejected because:** Same data model as a1 but ac1 is only partial: a build or review session cannot propose a note without starting a design run.

## 10. References

- **[[c1]]** `step-output` `s1 context.assemble`
- **[[c2]]** `prior-artifact` `DEF-e1bfe4a4e63b6e95 capability c2 (ended records stay readable)`
- **[[c3]]** `code` `src/workflow/amendments/store.ts:294`
- **[[c4]]** `prior-artifact` `DEF-e1bfe4a4e63b6e95 capability c4 (approval only through the approval tool)`
- **[[c5]]** `prior-artifact` `docs/standalone/definition-amendments-constraints-acceptance-criteria-E20261222a9c381c4/S001/LLD.md`
- **[[c6]]** `step-output` `s8 checklist.verify`
- **[[c7]]** `step-output` `s3 alternatives.judge`
- **[[c8]]** `code` `src/workflow/gates.ts:245`
- **[[c12]]** `prior-artifact` `DEF-e1bfe4a4e63b6e95 capability c12 (daemon owns storage; accuracy first)`

## 11. Open questions

- cd1 (partial): the daemon call workflow.proposeDefinitionNote and the MCP tool insrc_definition_note are new names not in the HLD; s6 owns no shared contract, so they are treated as s6's internal scope. Confirm, or name them in an HLD amendment.
- sbdry5 (partial): adding the re-rendered DEF page to a note approval's check-in uses s2's approval check-in (s2 owns its widened file set). The design adds one entry for the new AMD kind and does not change s2's rule for other kinds.

## Resolved questions

- `q68487446` — cd1 (partial): the daemon call workflow.proposeDefinitionNote and the MCP tool insrc_definition_note are new names not in the HLD; s6 owns no shared contract, so they are treated as s6's internal scope. Confirm, or name them in an HLD amendment.
  - **resolved**: Confirm s6 scope — User chose: both names are internal to s6, kept in the s6 LLD; no HLD change. _(2026-12-29T11:01:16.321Z)_
- `q4dee7a8b` — sbdry5 (partial): adding the re-rendered DEF page to a note approval's check-in uses s2's approval check-in (s2 owns its widened file set). The design adds one entry for the new AMD kind and does not change s2's rule for other kinds.
  - **resolved**: Add the AMD entry in s2 — User chose: one definition-note entry in s2's existing check-in rule, built under s6; the rule for other kinds is unchanged. _(2026-12-29T11:01:34.700Z)_

## Citations

- **[[c1]]** `step-output` `s1 context.assemble`
- **[[c2]]** `prior-artifact` `DEF-e1bfe4a4e63b6e95 capability c2 (ended records stay readable)`
- **[[c3]]** `code` `src/workflow/amendments/store.ts:294`
- **[[c4]]** `prior-artifact` `DEF-e1bfe4a4e63b6e95 capability c4 (approval only through the approval tool)`
- **[[c5]]** `prior-artifact` `docs/standalone/definition-amendments-constraints-acceptance-criteria-E20261222a9c381c4/S001/LLD.md`
- **[[c6]]** `step-output` `s8 checklist.verify`
- **[[c7]]** `step-output` `s3 alternatives.judge`
- **[[c8]]** `code` `src/workflow/gates.ts:245`
- **[[c12]]** `prior-artifact` `DEF-e1bfe4a4e63b6e95 capability c12 (daemon owns storage; accuracy first)`
