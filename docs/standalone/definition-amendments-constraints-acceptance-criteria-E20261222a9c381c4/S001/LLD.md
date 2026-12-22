<!-- insrc:artifact LLD-a9c381c41406d482-s1 -->

# LLD: STORY-a9c381c41406d482-s1 — Definition amendments for constraints and acceptance criteria

## Summary

**Epic:** `definition-amendments-constraints-acceptance-criteria`
**HLD base run:** `wf-1797919140735-wmbnd4`
**HLD effective hash:** `a9c381c41406...`

This Story lets a person record, in a tracked and approved note, that a constraint or acceptance criterion of an approved Epic definition no longer says what is current: what is current instead (or that it no longer applies), why, and which decision says so. The approved definition is never edited. Every stage that quotes constraints or criteria, and the rendered definition page, shows the original text with the note beside it, and a design written before a note landed is marked out of date only when the note concerns it.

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
10. [Open questions](#10-open-questions)

## 1. Epic impact analysis

**Does not apply**: A standalone Story: there is no Epic with built Stories to analyse.

## 2. HLD context

**Framework:** Standalone feature — no parent HLD. Design directly against the repo, grounded on the s1 analyze passes. There are no HLD shared contracts to honour.
**Rollout phase:** standalone

## 3. Contract details

**Surface level:** internal-shared

### 3.1 `proposeDefinitionAmendment`

```typescript
proposeDefinitionAmendment(repoPath: string, input: DefinitionSupersedeInput, opts?: AmendmentDecisionOptions): Promise<AmendmentRecord>
```

**Parameters:**
- `repoPath: string` — The registered repository that holds the definition.
- `input: DefinitionSupersedeInput` — Epic hash, target, effect, current statement when replaced, reason, deciding record and citations.
- `opts: AmendmentDecisionOptions` _(optional)_ — The same decision options the HLD amendments take.

**Returns:** `Promise<AmendmentRecord>` — The new pending record, id 'AMD-<epicHash>-<n>', with type 'definition.supersede'.

**Errors:**
- `DefinitionAmendmentError` when The Epic has no readable approved definition, the target is not in it, the reason or the deciding record is empty, a replaced note has no current statement, or a retired note has one.

**Preconditions:**
- The Epic's definition is approved.

**Postconditions:**
- The definition file is not written.
- The record is written as a draft head through the same store as every amendment and needs the same present and approve steps.
- Nothing is applied until the record is approved.

### 3.2 `getEffectiveDefinition`

```typescript
getEffectiveDefinition(repoPath: string, epicHash: string): EffectiveDefinition
```

**Parameters:**
- `repoPath: string` — The repository.
- `epicHash: string` — The Epic.

**Returns:** `EffectiveDefinition` — The stored definition untouched, the latest approved note per target, and the definition effective hash.

**Errors:**
- `ArtifactMissingError` when The Epic has no definition file.

**Postconditions:**
- Of several approved notes for one target the latest by approval time is the one shown; the earlier ones stay in history.
- A note whose target is no longer found (a Story removed) is returned in an 'orphaned' list and is not shown against any text.
- Reads approved definition amendments only; pending, rejected and HLD amendments are ignored.

### 3.3 `annotateConstraints`

```typescript
annotateConstraints(effective: EffectiveDefinition, storyId?: string): readonly AnnotatedConstraint[]
```

**Parameters:**
- `effective: EffectiveDefinition` — The result of getEffectiveDefinition.
- `storyId: string` _(optional)_ — When given, the Story's local constraints are included.

**Returns:** `readonly AnnotatedConstraint[]` — Each constraint with its original text and, when a note applies, a superseded block.

**Postconditions:**
- The original id and text are never changed.
- Pure.

### 3.4 `annotateCriteria`

```typescript
annotateCriteria(effective: EffectiveDefinition, storyId: string): readonly AnnotatedCriterion[]
```

**Parameters:**
- `effective: EffectiveDefinition` — The result of getEffectiveDefinition.
- `storyId: string` — The Story whose criteria are wanted.

**Returns:** `readonly AnnotatedCriterion[]` — Each criterion with its original given, when and then and, when a note applies, a superseded block.

**Postconditions:**
- The original given, when and then are never changed.
- Pure.

### 3.5 `renderSupersededLine`

```typescript
renderSupersededLine(note: SupersededNote): string
```

**Parameters:**
- `note: SupersededNote` — One approved note.

**Returns:** `string` — One plain-text line: superseded or no longer applies, what is current, the reason and the deciding record.

**Postconditions:**
- The same line is used by the rendered definition page and by every prompt, so a stage cannot word it differently.
- Pure.

### 3.6 `listApprovedAmendments`

```typescript
listApprovedAmendments(repoPath: string, epicHash: string): AmendmentRecord[]
```

**Parameters:**
- `repoPath: string` — The repository.
- `epicHash: string` — The Epic.

**Returns:** `AmendmentRecord[]` — Approved HLD amendments only, as before.

**Postconditions:**
- Definition amendments are left out, so the HLD effective hash and the staleness scan do not change when one is approved.
- A new listApprovedDefinitionAmendments returns the definition ones in approval order.

### 3.7 `scanLldStaleness`

```typescript
scanLldStaleness(repoPath: string, epicHash: string, baseHld: HldArtifact): readonly StaleLldEntry[]
```

**Parameters:**
- `repoPath: string` — The repository.
- `epicHash: string` — The Epic.
- `baseHld: HldArtifact` — The base HLD.

**Returns:** `readonly StaleLldEntry[]` — One entry per LLD; an LLD is also stale, with reason 'definition-amendment-<id>', when an approved note concerns an Epic-level constraint or its own Story and its record of applied definition notes lacks that id.

**Postconditions:**
- An LLD written before this Story, with no such record, counts as having applied none.
- A note about another Story's criterion does not make this LLD stale.
- The existing acknowledgement of a stale LLD works for the new reason.

## 4. Data model changes

### 4.1 `DefinitionSupersede (a new member of the Amendment union)` — new

Names one target: an Epic constraint, a Story's local constraint, or a Story's criterion. Effect is 'replaced' with the current statement, or 'retired' with none. Reason and decidingRecord (a decision number or document reference) are required.

```
{ type: 'definition.supersede'; target: { kind: 'constraint'; constraintId: string; storyId?: string } | { kind: 'criterion'; storyId: string; criterionId: string }; effect: 'replaced' | 'retired'; current?: string; reason: string; decidingRecord: string }
```

**Call sites:**
- `src/workflow/amendments/types.ts`

### 4.2 `AmendmentRecord` — field-modify

A definition amendment has no HLD, so hldBaseRunId is the empty string for it and a new optional definitionBaseHash carries the content hash of the definition it was written against. Every HLD record is unchanged.

```
+ definitionBaseHash?: string
```

**Call sites:**
- `src/workflow/amendments/types.ts`
- `src/workflow/amendments/store.ts`

### 4.3 `EffectiveDefinition, SupersededNote, AnnotatedConstraint, AnnotatedCriterion` — new

The stored definition with the latest approved note per target, an orphaned list and a definition effective hash computed from the definition's content hash and the ids of the approved notes.

```
EffectiveDefinition { definition: DefineArtifact; notes: readonly SupersededNote[]; orphaned: readonly SupersededNote[]; effectiveHash: string }; SupersededNote { amendmentId; target; effect; current?; reason; decidingRecord; approvedAt }
```

**Call sites:**
- `src/workflow/gates.ts`
- `src/workflow/artifacts/define.ts`

### 4.4 `LLD meta` — field-add

design.story records which definition notes it was written against, so staleness can tell a note it has not seen.

```
+ definitionAmendmentsApplied?: readonly string[]
```

**Call sites:**
- `src/workflow/artifacts/lld.ts`
- `src/workflow/amendments/staleness.ts`

## 5. Error paths

**Error cases**

- **A note is proposed for a target the definition does not hold (a constraint id, Story id or criterion id that is not there).** (recoverable)
  - Detection: proposeDefinitionAmendment reads the definition and looks the target up before writing anything.
  - Response: It throws DefinitionAmendmentError naming the missing target and writes no record.
  - User impact: The person is told which id was not found and nothing is saved.
- **A note has no reason or no deciding record, a replaced note has no current statement, or a retired note carries one.** (recoverable)
  - Detection: The input check at the start of proposeDefinitionAmendment tests each field for empty or blank text and tests effect against current.
  - Response: It throws DefinitionAmendmentError naming the field and writes nothing.
  - User impact: A note that does not say why or on whose word cannot be saved.
- **The Epic's definition is missing, unreadable or not approved.** (recoverable)
  - Detection: readDefineArtifact throws, or the approval state read from its lifecycle is not 'approved'.
  - Response: getEffectiveDefinition throws ArtifactMissingError; proposeDefinitionAmendment refuses with DefinitionAmendmentError.
  - User impact: A note cannot be written against a definition nobody approved; an unapproved one is simply edited as before.
- **An approved note's target is no longer in the definition (a Story was removed or a criterion renumbered).** (recoverable)
  - Detection: getEffectiveDefinition cannot find the target while placing the note.
  - Response: The note is returned in the orphaned list, shown nowhere against text, and listed by the amendment listing so a person can see it.
  - User impact: A note is never silently attached to the wrong text, and is never silently lost.
- **A stored amendment record is malformed (a definition.supersede with no target, or an unknown effect).** (recoverable)
  - Detection: isAmendmentRecord and a new isDefinitionSupersede guard reject it when the store reads the head.
  - Response: The store skips it, as it does for other malformed heads, and the listing names the file as unreadable; getEffectiveDefinition ignores it.
  - User impact: A damaged note does not break the readers; it is reported.
- **A reader still takes the stored constraints or criteria directly and not through getEffectiveDefinition.** (recoverable)
  - Detection: A test lists every place that reads body.constraints or story.acceptanceCriteria for a prompt or page and fails for one that does not call the annotators.
  - Response: The build fails until the reader is moved.
  - User impact: No stage quotes a superseded criterion without its note.
- **Approving a definition note changes the HLD effective hash.** (recoverable)
  - Detection: A test approves a note and compares the HLD effective hash and every LLD's staleness before and after.
  - Response: listApprovedAmendments leaves definition amendments out, so nothing changes; the test fails if it does.
  - User impact: A definition note does not mark every design out of date.

**Edge cases**

| Input | Expected |
| :--- | :--- |
| Two approved notes for the same target. | The later approved one is shown; the earlier stays in the record and the listing. |
| A note on a constraint that is local to one Story. | Shown with that Story's constraints only; it does not make other Stories' designs stale. |
| A retired criterion. | Its original text is still shown, marked 'no longer applies' with the reason, and no replacement text. |
| A note is rejected, or is still pending. | It is ignored by every reader; nothing is shown and no design is made stale. |
| An Epic with no approved definition amendment. | getEffectiveDefinition returns the stored definition, an empty note list and the same output as before for every reader. |
| A design written before this feature, with no record of applied definition notes. | It counts as having applied none, so it is stale only when an approved note concerns an Epic-level constraint or its own Story. |
| A note is approved on a Story that was added later by the add-story path. | It is placed like any other, since the definition read already holds that Story. |
| A person acknowledges a stale design for a definition note. | The existing acknowledgement is stored and the entry shows as acknowledged, as for an HLD amendment. |

**Invariants to preserve**

- An approved definition's stored text, its approval and its signoffs are not changed by any amendment; the only existing change to it is adding a whole Story. [[c1]]
- The HLD effective hash and the staleness of LLDs are computed from HLD amendments only, as before. [[c2]]
- An amendment is written as a draft, shown to a person, and takes effect only on that person's approval; a rejected record is never reused. [[c3]]

## 6. Test strategy

**Test framework:** `node:test with node:assert/strict, run through the test coordinator (npm test -- 'src/workflow/**/*.test.ts'), as the existing amendments tests do`

**Test levels**

- **unit** — Prove the pure rules: note validation, latest-note-wins, orphaning, annotation and the one rendered line.
  - Subjects: `proposeDefinitionAmendment input checks: unknown constraint, Story or criterion; blank reason or deciding record; replaced without a current statement; retired with one`, `getEffectiveDefinition: no notes, one note, two notes for one target, a retired criterion, a note on a Story's local constraint, an orphaned note, pending and rejected notes ignored`, `annotateConstraints and annotateCriteria never change original text and attach the note only to its target`, `renderSupersededLine: replaced and retired wording, the same line for the page and the prompts`, `isDefinitionSupersede and isAmendmentRecord accept a good record and reject a malformed one`, `definition effective hash is stable for the same definition and note ids and changes when a note is added`
  - Fixtures: `a temporary repository with an approved Define (the existing epic-head helper in the amendments tests)`, `a builder for definition.supersede records`
- **integration** — Run the real store, lifecycle and readers together: a note goes from draft to approved and every reader shows it, with the definition file unchanged.
  - Subjects: `a note proposed, presented and approved through the store; the definition JSON is byte-identical before and after`, `the design.story judge and test prompts, the design.epic prompt, the tracker issue text and the rendered definition page all show the superseded line for a noted target and nothing extra when there is none`, `approving a definition note leaves the HLD effective hash and every LLD's staleness as before`, `an LLD is stale with reason definition-amendment-<id> only when the note concerns an Epic-level constraint or its own Story, and the acknowledgement works for it`, `listAmendments shows both kinds, and listApprovedAmendments returns HLD ones only`, `a test that finds every reader of body.constraints or story.acceptanceCriteria used for a prompt or page and fails when one does not use the annotators`
  - Fixtures: `a temporary repository with an approved Define, an approved HLD and two LLDs`, `the existing amendment store helpers`
- **contract** — Pin the new union member and the record fields so a later change cannot loosen them.
  - Subjects: `type tests: a definition.supersede without a target, with an unknown effect, or a record kind missing from the guard each fail to compile`, `an exhaustiveness check over the Amendment union that covers the new member in the HLD applier (which must refuse it) and in the definition reader`
  - Fixtures: `builders for amendments`

**Acceptance mapping**

| Criterion | Proving tests |
| :--- | :--- |
| `ac1` | `definition-amendment.test.ts: a note on a constraint, a Story's local constraint or a criterion is accepted, and each invalid input is refused naming the field` |
| `ac2` | `definition-amendment-store.test.ts: a note is a draft until approved, takes effect only on approval, and a rejected one is never reused` |
| `ac3` | `definition-amendment-store.test.ts: the definition JSON and its approval are byte-identical after a note is proposed and approved` |
| `ac4` | `definition-readers.test.ts: the design.story, design.epic and tracker texts and the rendered page show the superseded line, and the reader scan fails for any reader that does not use the annotators` |
| `ac5` | `effective-and-staleness.test.ts: approving a definition note leaves the HLD effective hash unchanged, and an LLD is stale for it only when the note concerns it` |
| `ac6` | `definition-amendment.test.ts: the latest approved note for a target wins, a retired criterion keeps its text with the reason, and a note with a missing target is returned as orphaned` |

## 7. Migration

**State before:** Amendments are HLD-only (src/workflow/amendments/types.ts, store.ts, applier.ts, effective.ts, staleness.ts). An approved definition can gain a whole Story through appendStoryToDefine (src/workflow/gates.ts) but no constraint or criterion can be changed or retired. The design.story, design.epic and tracker readers take body.constraints and story.acceptanceCriteria straight from the stored definition, and the definition page is rendered from it alone.

**State after:** The Amendment union has one more member, definition.supersede, stored and approved like the others. getEffectiveDefinition returns the stored definition with the latest approved note per target, and the readers and the definition page use it, showing the original text and the superseded line together. The HLD hash and the staleness scan read HLD amendments only, plus a separate staleness reason for a definition note that concerns a design. The definition file is never written.

**Zero downtime:** yes — **Data rewrite:** no

**Steps**

1. Add the definition.supersede member, its guard and the optional definitionBaseHash field to the amendment types, and make the HLD applier refuse the new member. — ↩ rollbackable
2. Make listApprovedAmendments return HLD amendments only, add listApprovedDefinitionAmendments, and add the proposal function with its input checks. — ↩ rollbackable
3. Add getEffectiveDefinition, the annotators, the superseded line and the definition effective hash, with their tests. — ↩ rollbackable
4. Move each reader of constraints and criteria (design.story, design.epic, tracker context, the definition page) to the annotators, and add the test that finds a reader that was not moved. — ↩ rollbackable
5. Add the optional applied-notes field to the LLD meta, write it when design.story completes, and add the definition reason to the staleness scan with its tests. — ↩ rollbackable

**Backward compat:** Additive. An existing amendment record, definition, HLD, LLD or listing is read exactly as before: with no definition amendment, getEffectiveDefinition returns the stored definition and the readers print what they printed, and an LLD without the new meta field counts as having applied no definition notes. The one behaviour change is that listApprovedAmendments no longer returns a definition amendment, which no existing record is. An older daemon that reads a definition amendment fails isAmendmentRecord and skips it, so it ignores notes until updated; no data is rewritten.

## 8. Alternatives considered

### 8.1 a1: One new amendment type in the existing family, read through one effective-definition reader — **CHOSEN**

Add a 'definition.supersede' member to the Amendment union, stored and approved like every other amendment, and give every reader of the definition one function that returns the definition with the notes attached.

The Amendment union gains one shape, definition.supersede, naming one target (an Epic constraint id, or a Story id with a criterion id), the current statement, the reason and the deciding record. It is written, presented and approved through the same store, ids and lifecycle as the HLD amendments, so no new gate exists. The approved definition file is never written. A new getEffectiveDefinition(repo, epicHash) returns the stored definition plus, for each target, its latest approved note (a later note for the same target replaces an earlier one); the design.story, design.epic and tracker readers and the rendered definition page call it instead of reading the body directly, and print the note beside the original text, marked superseded. The HLD effective hash and staleness scan filter definition amendments out, so an LLD is not marked stale by a definition note; a separate definition effective hash lets a later stage see that a note has landed since it was written.

### 8.2 a2: A separate definition-amendment family with its own store

A second record kind with its own id, store, applier, effective computation and listing, kept apart from the HLD amendments.

A new record DAM-<epicHash>-<n> with its own types, store, lifecycle and listing, anchored to the definition's revision rather than an HLD run. It has its own applier and effective-definition function and its own staleness scan against a definition hash. The HLD code is not touched, so the two kinds cannot interfere. Readers call the new effective-definition function as in the first shape, and the amendment listings show both families side by side.

**Rejected because:** A second family means the approval tool, chat cards and listings each learn a second kind, and the store, ids and lifecycle are written twice for one new kind of note.

### 8.3 a3: Write the superseded note into the approved definition

Add an optional superseded note to each constraint and criterion in the definition file itself, written in place as the Story-adding path does.

DefineConstraint and DefineAcceptanceCriterion gain an optional superseded field with the current statement, reason and decision. A new function in the gates module writes it into the approved definition with a content revision, re-renders the page and keeps the approval, as appendStoryToDefine does for a whole Story. No amendment record exists; the readers already see the field in the body.

**Rejected because:** It writes into the approved definition, which this Story must never do, and has no draft, present or approve step for the note.

## 9. References

- **[[c1]]** `code` `src/workflow/gates.ts:222` — "export function appendStoryToDefine(repoPath: string, epicHash: string, story: DefineStory): DefineArtifact {"
- **[[c2]]** `code` `src/workflow/amendments/effective.ts:50` — "export function getEffectiveHash("
- **[[c3]]** `code` `src/workflow/amendments/store.ts:169` — "export async function proposeAmendment(repoPath: string, record: AmendmentRecord, opts?: AmendmentDecisionOptions): Promise<void> {"
- **[[c4]]** `code` `src/workflow/amendments/types.ts:43` — "export type Amendment ="
- **[[c5]]** `code` `src/workflow/runners/design-story/index.ts:93` — "function readUpstream(ctx: StepRunnerContext): StandaloneStoryContext {"
- **[[c6]]** `doc` `docs/plans/language-coverage-decisions.md:502` — "## Where the approved definition and high-level design are out of date (2026-12-11)"

## 10. Open questions

- The Story as filed has no acceptance criteria. ac1 to ac6 in the test mapping were written from its stated needs: a typed note per constraint or criterion (ac1), the same draft, present and approve gates (ac2), the approved definition untouched (ac3), notes shown wherever the definition is read (ac4), HLD hash and staleness unaffected except as designed (ac5), and latest note wins, retired and orphaned notes (ac6). Please confirm or correct them.
- How a person or an agent files a note is not designed here. This Story builds the function that writes the pending record and the readers; an entry point (an insrc_workflow_step workflow, a TUI action or both) is left to the plan. Recommended: a person asks in chat and the agent calls the function, with approval only through the existing approval tool, so no new way to approve is added.
- A note on an Epic-level constraint marks every design of that Epic out of date, because every design is written against the Epic's constraints. My reading is that this is right; the acknowledgement of a stale design lets a person clear one that the note does not change. The alternative, to mark none and only show the note, was not chosen.
- hldBaseRunId is the empty string for a definition amendment, with definitionBaseHash added beside it. My reading is that this is less disruptive than making hldBaseRunId optional for every reader of the record.
- The plan and build stages quote criteria through the LLD and the Story rather than from the definition; this Story moves the definition readers (design.story, design.epic, tracker context and the page) and does not change the plan or build prompts. Confirm that is enough, or name the stage to change.
- Self-audit gaps (partial): cd1 (the new names appear in no earlier analysis), dm1 (src/workflow/artifacts/lld.ts is named for the LLD meta but was not read in an analysis pass), ep3 (invariants cite code references, not analysis bundles), alt2 (with no Story criteria the alternatives were scored against five needs taken from the Story text) and ts1 (the criteria were written by the design).
