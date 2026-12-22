<!-- insrc:artifact LLD-a9c381c41406d482-s1 -->

# LLD: STORY-a9c381c41406d482-s1 — Definition amendments for constraints and acceptance criteria

## Summary

**Epic:** `definition-amendments-constraints-acceptance-criteria`
**HLD base run:** `wf-1797932184844-1ngtqu`
**HLD effective hash:** `49786dc69add...`

An approved Epic definition can't be edited, so its constraints and acceptance criteria go out of date. This Story adds a typed note, the definition.supersede amendment, that says a constraint or criterion is now worded differently or is retired, with the reason. A note is proposed, presented and approved through the existing amendment lifecycle, so a person approves it and no agent-facing tool writes an approval. Readers (design.story, design.epic, the tracker, the definition page, plan and build) show the original text with the note beside it. A note never changes the HLD hash and never marks a design stale. Proposing a note for a target that does not exist fails.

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

**Does not apply**: Standalone Story with no other built Story in the Epic.

## 2. HLD context

**Framework:** Standalone feature — no parent HLD. Design directly against the repo, grounded on the s1 analyze passes. There are no HLD shared contracts to honour.
**Rollout phase:** standalone

## 3. Contract details

**Surface level:** internal-shared

### 3.1 `proposeDefinitionAmendment`

```typescript
proposeDefinitionAmendment(repoPath: string, record: DefinitionAmendmentRecord, opts?: ProposeOptions): Promise<void>
```

**Parameters:**
- `repoPath: string` — Absolute path of a registered repo.
- `record: DefinitionAmendmentRecord` — The pending note: target, effect, reason, deciding record, definitionBaseHash.
- `opts: ProposeOptions` _(optional)_ — Same options as proposeAmendment.

**Returns:** `Promise<void>` — Resolves once the pending record is written; writes no approval.

**Errors:**
- `definition-target-absent` when The constraint or criterion the record names is not in the stored definition.
- `invalid-amendment-base` when hldBaseRunId and definitionBaseHash are both empty or both set.
- `definition-not-approved` when The Epic has no approved definition to write a note against.

**Preconditions:**
- The Epic's definition is approved
- record.hldBaseRunId is the empty string and record.definitionBaseHash is the hash of the stored definition

**Postconditions:**
- A pending record exists in the AMD store
- The stored definition file is unchanged

### 3.2 `getEffectiveDefinition`

```typescript
getEffectiveDefinition(repoPath: string, epicHash: string): EffectiveDefinition
```

**Parameters:**
- `repoPath: string` — Absolute path of a registered repo.
- `epicHash: string` — The Epic's hash.

**Returns:** `EffectiveDefinition` — The stored definition, the latest approved note per target, and the orphaned notes (approved notes whose target is gone).

**Errors:**
- `ArtifactMissingError` when The Epic has no approved definition.

**Preconditions:**
- The Epic's definition is approved

**Postconditions:**
- Never writes
- The latest approved note per target wins
- A retired criterion keeps its stored text and its reason
- A note whose target is missing is returned in the orphaned list only

### 3.3 `annotateConstraints`

```typescript
annotateConstraints(constraints: readonly DefineConstraint[], effective: EffectiveDefinition): readonly AnnotatedConstraint[]
```

**Parameters:**
- `constraints: readonly DefineConstraint[]` — The reader's copy of body.constraints.
- `effective: EffectiveDefinition` — From getEffectiveDefinition.

**Returns:** `readonly AnnotatedConstraint[]` — Each constraint with its latest approved note, if any.

**Postconditions:**
- Same order and length as the input
- The input is not mutated

### 3.4 `annotateCriteria`

```typescript
annotateCriteria(storyId: string, criteria: readonly DefineCriterion[], effective: EffectiveDefinition): readonly AnnotatedCriterion[]
```

**Parameters:**
- `storyId: string` — The Story whose criteria these are.
- `criteria: readonly DefineCriterion[]` — The reader's copy of story.acceptanceCriteria.
- `effective: EffectiveDefinition` — From getEffectiveDefinition.

**Returns:** `readonly AnnotatedCriterion[]` — Each criterion with its latest approved note, if any.

**Postconditions:**
- Same order and length as the input
- The input is not mutated

### 3.5 `renderSupersededLine`

```typescript
renderSupersededLine(note: DefinitionAmendmentRecord): string
```

**Parameters:**
- `note: DefinitionAmendmentRecord` — An approved note.

**Returns:** `string` — The one line every reader prints: replaced with the current text, or retired, with the reason and the amendment id.

**Postconditions:**
- Single line, no markup the page and the prompts cannot both show

### 3.6 `listApprovedDefinitionAmendments`

```typescript
listApprovedDefinitionAmendments(repoPath: string, epicHash: string): readonly DefinitionAmendmentRecord[]
```

**Parameters:**
- `repoPath: string` — Absolute path of a registered repo.
- `epicHash: string` — The Epic's hash.

**Returns:** `readonly DefinitionAmendmentRecord[]` — Approved definition notes in apply order.

**Postconditions:**
- Never includes an HLD amendment

### 3.7 `listApprovedAmendments`

```typescript
listApprovedAmendments(repoPath: string, epicHash: string): readonly AmendmentRecord[]
```

**Parameters:**
- `repoPath: string` — Absolute path of a registered repo.
- `epicHash: string` — The Epic's hash.

**Returns:** `readonly AmendmentRecord[]` — Approved HLD amendments only; a definition note is filtered out.

**Postconditions:**
- The HLD effective hash computed from it is the same with or without definition notes

### 3.8 `readPlanUpstream`

```typescript
readPlanUpstream(repoPath: string, epicHash: string, storyId: string): PlanUpstream
```

**Parameters:**
- `repoPath: string` — Absolute path of a registered repo.
- `epicHash: string` — The Epic's hash.
- `storyId: string` — The Story being planned.

**Returns:** `PlanUpstream` — Gains definitionNotes: the Story's annotated criteria and the Epic's annotated constraints, or null for a standalone Story (it has no definition).

**Postconditions:**
- Existing fields lld, hldSlice and storyDependsOn are unchanged

### 3.9 `checkAcceptanceMapping`

```typescript
checkAcceptanceMapping(body: LldBody, storyAcIds: readonly string[], retiredIds?: readonly string[]): readonly string[]
```

**Parameters:**
- `body: LldBody` — The LLD body being checked.
- `storyAcIds: readonly string[]` — Every criterion id in the stored definition for the Story.
- `retiredIds: readonly string[]` _(optional)_ — Ids a note has retired.

**Returns:** `readonly string[]` — Problems found, empty when the mapping holds.

**Postconditions:**
- A retired id is not required to have a proving test
- A retired id that the mapping still names is accepted, not reported as unknown
- A replaced criterion keeps its id and must still be mapped

### 3.10 `renderStoryBody`

```typescript
renderStoryBody(epicRef: string, story: DefineStory, epicSlug: string, epicHash: string, createdAt: string, repo?: RepoRef, artifactId?: string, notes?: EffectiveDefinition): string
```

**Parameters:**
- `epicRef: string` — Existing parameter.
- `story: DefineStory` — Existing parameter.
- `epicSlug: string` — Existing parameter.
- `epicHash: string` — Existing parameter.
- `createdAt: string` — Existing parameter.
- `repo: RepoRef` _(optional)_ — Existing parameter.
- `artifactId: string` _(optional)_ — Existing parameter.
- `notes: EffectiveDefinition` _(optional)_ — New: when given, each criterion with a note gets the superseded line under it.

**Returns:** `string` — The Story issue body, unchanged when notes is absent.

**Postconditions:**
- Identical output when notes is absent

### 3.11 `renderImplementPrompt`

```typescript
renderImplementPrompt(repoPath: string, ref: ResolvedTask, resolvedDecisions: string, profile?: CommandProfile): string
```

**Parameters:**
- `repoPath: string` — Existing parameter.
- `ref: ResolvedTask` — Existing parameter; names the Epic and Story.
- `resolvedDecisions: string` — Existing parameter.
- `profile: CommandProfile` _(optional)_ — Existing parameter.

**Returns:** `string` — The implement prompt; gains a block of the Story's superseded or retired criteria and Epic constraints when notes exist.

**Postconditions:**
- Prompt is unchanged when the Story has no notes or no definition

## 4. Data model changes

### 4.1 `Amendment` — field-add

A new union member definition.supersede with target (constraint {constraintId, storyId?} or criterion {storyId, criterionId}), effect (replaced with current text, or retired), reason and decidingRecord. It is stored and approved like any other amendment kind.

```
type Amendment = ...existing 11 HLD kinds | DefinitionSupersede
```

**Call sites:**
- `src/workflow/amendments/types.ts:43`
- `src/workflow/amendments/applier.ts`

### 4.2 `AmendmentRecord` — field-add

Adds optional definitionBaseHash. hldBaseRunId stays required and is the empty string for a definition note. A validation rule requires exactly one of the two to hold a value; an HLD amendment keeps its hldBaseRunId and no definitionBaseHash.

```
+ definitionBaseHash?: string | undefined
```

**Call sites:**
- `src/workflow/amendments/types.ts:43`
- `src/workflow/amendments/store.ts:169`

### 4.3 `EffectiveDefinition` — new

Read-side view: the stored definition, the latest approved note per target, and the orphaned notes. It carries the definition's own hash but is never mixed into the HLD effective hash.

**Call sites:**
- `src/workflow/amendments/effective.ts:50`
- `src/workflow/runners/design-story/index.ts:93`
- `src/workflow/runners/design-epic/index.ts:108`
- `src/workflow/runners/tracker/context.ts:71`
- `src/workflow/gates.ts:476`
- `src/daemon/steps/build-step/render.ts:258`
- `src/workflow/tracker/conventions.ts:167`

### 4.4 `PlanUpstream` — field-add

Adds definitionNotes, null for a standalone Story.

**Call sites:**
- `src/workflow/gates.ts:476`

### 4.5 `LldMeta` — invariant-change

No field is added. LldMeta at src/workflow/artifacts/lld.ts:193 stays as it is, because a definition note never marks a design stale.

**Call sites:**
- `src/workflow/artifacts/lld.ts:193`

## 5. Error paths

**Error cases**

- **A note is proposed for a constraint or criterion that is not in the stored definition** (recoverable)
  - Detection: proposeDefinitionAmendment looks the target up in the approved definition before writing and finds no constraint id or no criterion id under that Story.
  - Response: Throws definition-target-absent and writes nothing.
  - User impact: The person sees which id was not found and can fix a typo; no pending note is left behind.
- **A note record has both bases set, or neither** (recoverable)
  - Detection: The record check in proposeDefinitionAmendment counts the non-empty fields among hldBaseRunId and definitionBaseHash and requires exactly one.
  - Response: Throws invalid-amendment-base and writes nothing.
  - User impact: A malformed record cannot enter the store.
- **A note is proposed before the Epic's definition is approved** (recoverable)
  - Detection: proposeDefinitionAmendment reads the definition through the approved-definition gate, which throws ArtifactMissingError for an unapproved or missing one.
  - Response: Throws definition-not-approved and writes nothing.
  - User impact: The person is told to approve the definition first or edit it directly.
- **A definition note is approved while its definition has since changed (a Story was appended)** (recoverable)
  - Detection: definitionBaseHash on the record no longer equals the stored definition's hash when getEffectiveDefinition reads it.
  - Response: The note still applies if its target exists; a differing hash alone is not an error. A target that no longer exists puts the note in the orphaned list.
  - User impact: An orphaned note is shown with a warning and changes nothing else.
- **A note is approved whose target has gone missing (a re-framed definition dropped it)** (recoverable)
  - Detection: getEffectiveDefinition cannot match the note's target to any constraint or criterion.
  - Response: The note is returned in the orphaned list, not applied, and not counted for any reader's annotation.
  - User impact: A warning appears beside the definition and in the note's own listing; no design is affected.
- **A definition note reaches a reader that sums HLD amendments** (recoverable)
  - Detection: listApprovedAmendments and approvedInApplyOrder would include it unless filtered by kind.
  - Response: listApprovedAmendments returns HLD kinds only, so getEffectiveHash and the applier never see a definition note; the applier refuses a definition kind if handed one.
  - User impact: No HLD hash change and no stale designs.
- **The note-filing workflow is asked to approve or to write an approval** (recoverable)
  - Detection: The workflow only calls proposeDefinitionAmendment; the contract has no approval member and the approval tool is not part of the workflow's tool set.
  - Response: There is no approval path in the workflow; approval remains only in insrc_workflow_approve with an explicit in-chat yes.
  - User impact: A note stays pending until a person approves it.

**Edge cases**

| Input | Expected |
| :--- | :--- |
| Two approved notes on the same criterion | The latest by approval order wins; the earlier note is kept in the record and not shown as current. |
| A note retires a criterion and a later note replaces it | The later note wins, so the criterion shows the replacement text and is required again by checkAcceptanceMapping. |
| A retired criterion is still named in an LLD's acceptanceMapping | checkAcceptanceMapping accepts it; it is not reported as unknown and not required. |
| A replaced criterion keeps its id | It is still required to have a proving test, because its id is unchanged. |
| A standalone Story (no definition) | readPlanUpstream returns definitionNotes null and the build prompt is unchanged; a note cannot target a standalone Story because proposeDefinitionAmendment finds no definition. |
| An Epic with no definition notes at all | Every reader output is identical to today, because annotators add nothing and renderStoryBody is given no notes. |
| A note targets a constraint that applies to the whole Epic (no storyId) | It is shown in the Epic's constraints and in every reader of those constraints; it marks no design stale. |
| A note's reason or replacement text contains markdown or a newline | renderSupersededLine collapses it to one line so the page and the prompts print it the same way. |

**Invariants to preserve**

- The approved definition file is never written by a note; a note is stored in the AMD store and merged at read time. [[c4]]
- The HLD effective hash is computed from HLD amendments only, so a definition note leaves it unchanged. [[c3]]
- A definition note and an HLD amendment share one store and lifecycle: the same ids, the pending, present and approve gates. [[c2]]
- The amendment union keeps its eleven HLD members unchanged; the new member is added beside them. [[c1]]
- scanLldStaleness is unchanged: a definition note never adds a stale reason to any LLD. [[c9]]
- readPlanUpstream keeps lld, hldSlice and storyDependsOn as they are; definitionNotes is added beside them. [[c5]]
- checkAcceptanceMapping without retiredIds behaves exactly as it does today. [[c6]]
- renderStoryBody without notes produces exactly today's issue body. [[c7]]
- renderImplementPrompt without notes produces exactly today's prompt. [[c8]]

## 6. Test strategy

**Test framework:** `node:test, run through the repo's test coordinator (npm test -- '<glob>'); existing amendment tests live in src/workflow/amendments/__tests__ and build-step tests in src/daemon/steps/build-step/__tests__`

**Test levels**

- **unit** — Pure functions: record validation, latest-note-wins, retired and orphaned handling, one-line rendering, mapping rule for retired ids.
  - Subjects: `src/workflow/amendments/__tests__/definition-amendment.test.ts: getEffectiveDefinition, annotateConstraints, annotateCriteria, renderSupersededLine`, `src/workflow/amendments/__tests__/definition-amendment.test.ts: checkAcceptanceMapping with retiredIds`
  - Fixtures: `a small approved definition with two constraints and two Stories`
- **integration** — The real AMD store and a real approved definition on disk: propose, list, approve, and read back.
  - Subjects: `src/workflow/amendments/__tests__/definition-amendment-store.test.ts: proposeDefinitionAmendment, listApprovedDefinitionAmendments, listApprovedAmendments`, `src/workflow/amendments/__tests__/effective-and-staleness.test.ts: HLD effective hash and scanLldStaleness are the same before and after a definition note`
  - Fixtures: `a temp repo with an approved definition and, for the hash test, an approved HLD`, `epic-head.ts helper in src/workflow/amendments/__tests__`
- **integration** — Every reader shows the note and none writes the stored definition.
  - Subjects: `src/workflow/amendments/__tests__/definition-readers.test.ts: design.story readUpstream, design.epic readUpstream, tracker context, definition page, readPlanUpstream, renderStoryBody, renderImplementPrompt`, `the standalone Story case returns definitionNotes null and an unchanged prompt`
  - Fixtures: `the same temp repo as the store test`
- **contract** — A reader scan that fails when a reader of body.constraints or story.acceptanceCriteria does not go through the annotators, so a new reader cannot skip the notes; and the filing workflow has no approval member.
  - Subjects: `src/workflow/amendments/__tests__/definition-readers.test.ts: reader scan`, `the note-filing workflow's registered tool set contains no approval call`

**Acceptance mapping**

| Criterion | Proving tests |
| :--- | :--- |
| `ac1` | `definition-amendment.test.ts: a definition.supersede record for a constraint and for a criterion is accepted with target, effect, reason and deciding record`, `definition-amendment-store.test.ts: a record with both bases set, or neither, is refused with invalid-amendment-base` |
| `ac2` | `definition-amendment-store.test.ts: a proposed note is pending, appears in the AMD listing, and is approved only through the same approval path as an HLD amendment`, `definition-readers.test.ts: the note-filing workflow's tool set has no approval call` |
| `ac3` | `definition-amendment-store.test.ts: the approved definition file has the same bytes before and after a note is proposed and approved` |
| `ac4` | `definition-readers.test.ts: design.story, design.epic, tracker context, definition page, plan upstream, issue body and implement prompt each show the superseded line beside the target; a reader scan fails for any reader that does not use the annotators` |
| `ac5` | `effective-and-staleness.test.ts: approving a definition note leaves the HLD effective hash unchanged and scanLldStaleness reports no LLD stale for it, including for an Epic-level constraint note` |
| `ac6` | `definition-amendment.test.ts: the latest approved note for a target wins and a retired criterion keeps its text with the reason`, `definition-amendment-store.test.ts: proposing a note whose target is absent throws definition-target-absent and writes nothing`, `definition-amendment.test.ts: an approved note whose target is missing is returned in the orphaned list and annotates nothing`, `definition-amendment.test.ts: checkAcceptanceMapping with retiredIds neither requires nor rejects a retired id` |

## 7. Migration

**State before:** Amendments are HLD-only (src/workflow/amendments/types.ts, store.ts, applier.ts, effective.ts, staleness.ts). An approved definition can gain a whole Story through appendStoryToDefine (src/workflow/gates.ts:222) but no constraint or criterion can be changed or retired. The design.story, design.epic and tracker readers take body.constraints and story.acceptanceCriteria straight from the stored definition, the definition page is rendered from it alone, readPlanUpstream (src/workflow/gates.ts:476) reads the definition only for story.dependsOn, and the build implement prompt (src/daemon/steps/build-step/render.ts:258) reads no criteria from it. checkAcceptanceMapping (src/workflow/artifacts/lld.ts:576) requires a proving test for every criterion id in the stored definition.

**State after:** A definition.supersede member sits in the Amendment union and is proposed, presented and approved through the existing AMD store. proposeDefinitionAmendment refuses an absent target. getEffectiveDefinition, annotateConstraints, annotateCriteria and renderSupersededLine feed every reader: design.story, design.epic, tracker context, the definition page, readPlanUpstream (new definitionNotes field), renderStoryBody and renderImplementPrompt. listApprovedAmendments returns HLD kinds only, so the HLD hash and LLD staleness are unchanged. checkAcceptanceMapping takes an optional retiredIds list. A new insrc_workflow_step workflow files a pending note and nothing more. LldMeta is unchanged.

**Zero downtime:** yes — **Data rewrite:** no

**Steps**

1. Add the definition.supersede union member, the optional definitionBaseHash on AmendmentRecord, the exactly-one-base validation, and an applier refusal for a definition kind. No reader yet changes behaviour. — ↩ rollbackable
2. Split the amendment listing: listApprovedAmendments returns HLD kinds only; add listApprovedDefinitionAmendments and proposeDefinitionAmendment with the absent-target refusal. Prerequisite for every later step: the existing amendment tests must pass unchanged. — ↩ rollbackable
3. Add EffectiveDefinition with getEffectiveDefinition, the orphaned list, annotateConstraints, annotateCriteria and renderSupersededLine, plus the unit tests for latest-wins, retired and orphaned. — ↩ rollbackable
4. Move the readers onto the annotators one at a time: design.story and design.epic readUpstream, tracker context, the definition page, and renderStoryBody. Each is checked by its reader test and by the reader scan. — ↩ rollbackable
5. Add definitionNotes to readPlanUpstream and the notes block to renderImplementPrompt, and give checkAcceptanceMapping its optional retiredIds argument, passed from the orchestrator check (src/workflow/orchestrator.ts:2277). Behaviour without notes is byte-identical. — ↩ rollbackable
6. Register the new note-filing workflow in insrc_workflow_step. It calls proposeDefinitionAmendment only; the contract test asserts that its tool set contains no approval call. — ↩ rollbackable

**Backward compat:** Existing HLD amendments, their ids, the AMD store layout and the HLD effective hash are unchanged. hldBaseRunId stays required, so every existing record and reader keeps working. checkAcceptanceMapping, renderStoryBody, renderImplementPrompt and readPlanUpstream give today's output when there are no notes or the Story is standalone. The one addition a reader of the amendment union must know is the new kind, which listApprovedAmendments filters out.

## 8. Alternatives considered

### 8.1 a1: New definition.supersede member in the existing Amendment union — **CHOSEN**

A definition note is one more Amendment kind, stored, presented and approved through the existing AMD store, ids and lifecycle.

Add a definition.supersede member to the Amendment union in src/workflow/amendments/types.ts. Its target is a constraint ({constraintId, storyId?}) or a criterion ({storyId, criterionId}); its effect is replaced (with the current text) or retired; it carries a reason and the deciding record. AmendmentRecord keeps hldBaseRunId required (the empty string for a definition note) and adds definitionBaseHash; validation requires exactly one of the two to hold a value. A new proposeDefinitionAmendment fails when the target is absent. getEffectiveDefinition returns the stored definition plus the latest approved note per target and an orphaned list; annotateConstraints and annotateCriteria add the note to a reader's copy; renderSupersededLine is the one line every reader prints. listApprovedAmendments keeps returning HLD kinds only so the HLD effective hash is unchanged. No design is ever marked stale by a note.

### 8.2 a2: Separate definition-notes store with its own record type and lifecycle

A new DefinitionNote record and store beside the AMD store, with its own ids, states and approval path.

Create src/workflow/definition-notes/ with a DefinitionNote record (target, effect, reason, decidingRecord, definitionBaseHash), its own store directory, id scheme, pending and approved states, and a dedicated approval path. Readers call a getEffectiveDefinition that reads only this store. The amendment union and the HLD effective hash are not touched at all.

**Rejected because:** Duplicates the whole lifecycle (present, approve, supersede, list) and needs a second approval path, which the rule that no agent-facing tool writes an approval makes harder to review, for no gain on any criterion.

### 8.3 a3: Edit the approved definition in place as a content revision

Allow an approved Define to take a constraint or criterion edit as a content revision that keeps the approval, as appendStoryToDefine does for a Story.

Add a gate beside appendStoryToDefine in src/workflow/gates.ts that rewrites a constraint or criterion in the stored definition as a content revision and keeps the approval. Readers need no change because the stored text itself is edited. The previous wording is only kept in the revision history.

**Rejected because:** Edits the approved definition in place, which breaks ac3 and weakens the human approval gate; it also records no typed note and has no retired or orphaned handling (violates ac6).

## 9. References

- **[[c1]]** `code` `src/workflow/amendments/types.ts:43`
- **[[c2]]** `code` `src/workflow/amendments/store.ts:169`
- **[[c3]]** `code` `src/workflow/amendments/effective.ts:50` — "export function getEffectiveHash("
- **[[c4]]** `code` `src/workflow/gates.ts:222` — "export function appendStoryToDefine(repoPath: string, epicHash: string, story: DefineStory): DefineArtifact {"
- **[[c5]]** `code` `src/workflow/gates.ts:476` — "export function readPlanUpstream(repoPath: string, epicHash: string, storyId: string): PlanUpstream {"
- **[[c6]]** `code` `src/workflow/artifacts/lld.ts:576`
- **[[c7]]** `code` `src/workflow/tracker/conventions.ts:167`
- **[[c8]]** `code` `src/daemon/steps/build-step/render.ts:258`
- **[[c9]]** `code` `src/workflow/amendments/staleness.ts`

## 10. Open questions

- The new note-filing workflow's name and its prompts are left to the plan. Constraint: it may only call proposeDefinitionAmendment and must not include any approval call.
- renderImplementPrompt (src/daemon/steps/build-step/render.ts:258) was read after the s1 analysis, not in an s1 bundle. The plan should confirm how ResolvedTask carries the Epic and Story ids, and that renderStandaloneImplementPrompt (render.ts:304) stays unchanged because a standalone Story has no definition.
