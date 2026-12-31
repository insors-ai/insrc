<!-- insrc:artifact LLD-e1bfe4a4e63b6e95-s3 -->

# LLD: STORY-e1bfe4a4e63b6e95-s3 — Flag design records that drift from later changes

## Summary

**Epic:** `close-workflow-lifecycle-approval-gaps`
**HLD base run:** `wf-1797921684890-qs7qhd`
**HLD effective hash:** `a43a397fc83e...`

When a later change that alters the design is approved (an HLD amendment, a deviation a build records, or a bugfix that changes a design), the earlier design records it alters are flagged as out of date, naming that change. Only the records the change actually touches are flagged. A flag clears when the record is updated, or when the user acknowledges the drift with a reason through a new tool bound to what they were shown. The flag is visible in the pending list, the review content and insrc_present's answer.

## Contents

1. [Epic impact analysis](#1-epic-impact-analysis)
2. [HLD context](#2-hld-context)
3. [Contract details](#3-contract-details)
4. [Data model changes](#4-data-model-changes)
5. [Diagrams](#5-diagrams)
6. [Interaction with shared contracts](#6-interaction-with-shared-contracts)
7. [Error paths](#7-error-paths)
8. [Test strategy](#8-test-strategy)
9. [Migration](#9-migration)
10. [Alternatives considered](#10-alternatives-considered)
11. [References](#11-references)

## 1. Epic impact analysis

**Stories covered:** `s1`, `s2`

s1 built the confirmation binding (sc1) this Story consumes: insrc_present returns headDigests, workflow.end refuses confirmation-required / head-changed, and the store re-checks expectedHeadHash under the record's lock (known limit ISSUE-60749d5c012580e7: a late conflict may leave a journal trace). The acknowledgement tool follows the workflow-end handler, audit row, thread row and MCP tool pattern (src/daemon/workflow-end.ts, src/mcp/server.ts). s2 built workflow.revise (src/daemon/workflow-revise.ts), which is the 'update' path that must clear a flag with resolution 'updated'; it writes through LifecycleService.updateContent, which today keeps lifecycle.stale. s2 also added workflow.revisionPresentable so insrc_present lists an approved revisable record as `revisable` with revisionDigests: an approved, flagged LLD or HLD is acknowledged by binding to that digest, so s3 needs no new presentation path for approved records. s2's withheld-approval reporting (blockReason, overridable) is where a stale flag could be surfaced in the review pane without new pane controls. Neither earlier Story changed mark-stale, ack-stale, the amendment store or the staleness scan.

**Sources:**
- /home/subho/work/dev/insors/insrc/.insrc/artifacts/BUILD-e1bfe4a4e63b6e95-s1.json
- /home/subho/work/dev/insors/insrc/.insrc/artifacts/BUILD-e1bfe4a4e63b6e95-s2.json
- docs/epics/close-workflow-lifecycle-approval-gaps-E20261222e1bfe4a4/S002/evidence/t8-smoke.md

## 2. HLD context

> See **HLD-e1bfe4a4e63b6e95** § 2. Framework summary

**Rollout phase:** Phase B — approval surfaces and drift flagging
**Owns:** `sc4` (Drift flag)
**Consumes:** `sc1` (Human confirmation binding)

**Adjacent scope (owned by other stories — do NOT implement here):**
- `s1`: The MCP tool's argument validation and description text, the new handler module, its audit and thread-routing rows, and the rewrite of the insrc_workflow_step tool description so it names only insrc_workflow_approve and supported tools. Closing the four named ISSUE records with the new tool, each on the user's confirmation, is the story's last step. — owns `sc1`, `sc2`
- `s2`: The review-pane rendering of the blocked state and the override control in the VS Code and JetBrains clients, the widened file set the approve follow-on commits, and how the supported revision path reuses the correction tool's draft-return behaviour. — owns `sc3`
- `s4`: Older-format detection during repo.add, the converter extension for flat legacy amendments, and leaving original records intact when conversion fails part-way. — owns `sc5`
- `s5`: The on-disk layout and write path of the durable store under the daemon's own directory, reload on start, and pruning by the existing 100-entry LRU and 1-hour idle TTL. — owns `sc6`
- `s6`: Private implementation of s6: Note a changed or retired definition constraint or criterion
- `s7`: Private implementation of s7: Judge a Task on its own work, not the Story's later approval

## 3. Contract details

**Surface level:** internal-shared

### 3.1 `workflow.ackDrift`

```typescript
(params: { repo: string; artifactPath: string; expectedHeadHash: string; reason: string; actor?: unknown }) => Promise<DriftResolution | ConfirmationRefusal | { error: 'not-flagged' | 'invalid-request'; detail: string }>
```

**Parameters:**
- `artifactPath: string` — the flagged record: an artifact id or its .md/.json path
- `expectedHeadHash: string` — sc1 binding: the headDigests entry (pending record) or revisionDigests entry (approved record) insrc_present returned
- `reason: string` — why the drift is accepted; recorded on the ack-stale change-log entry

**Returns:** `DriftResolution` — the flag is cleared by ack-stale; resolution 'acknowledged' with the reason and time; status unchanged

**Errors:**
- `confirmation-required` when expectedHeadHash missing
- `head-changed` when the record changed after it was presented (checked before and under the record's lock)
- `not-flagged` when the record carries no drift flag
- `invalid-request` when missing repo, artifactPath or a blank reason

**Preconditions:**
- the user was shown the record through insrc_present and said yes in chat to acknowledging this drift

**Postconditions:**
- lifecycle.stale is absent
- the change log's ack-stale entry carries the reason and actor
- nothing else in the head changes

### 3.2 `insrc_workflow_ack_drift`

```typescript
MCP tool { artifactPath: string; expectedHeadHash: string; reason: string; repo?: string } -> workflow.ackDrift
```

**Parameters:**
- `artifactPath: string` — the flagged record
- `expectedHeadHash: string` — sc1 binding from insrc_present
- `reason: string` — the acknowledgement reason

**Returns:** `DriftResolution | refusal` — relayed unchanged from the daemon; a refusal is an error result

**Errors:**
- `argument error` when a missing expectedHeadHash or blank reason is refused before the daemon is called

**Preconditions:**
- insrc_present opened the record in the same turn
- explicit in-chat yes naming this acknowledgement

**Postconditions:**
- same as workflow.ackDrift

### 3.3 `approveAmendment`

```typescript
(repoPath: string, amendmentId: string, opts?: AmendmentDecisionOptions) => Promise<...> (unchanged signature; adds the drift flagging after approval)
```

**Parameters:**
- `amendmentId: string` — the amendment being approved

**Returns:** `unchanged` — as today; after the approval is stored, each LLD the amendment alters is marked stale with upstream = the AMD record and its revision

**Errors:**
- `logged warning` when marking one record fails: the approval stands, the failure is logged and reported in the approval's follow-on, and the remaining records are still flagged

**Preconditions:**
- the amendment is approved through insrc_workflow_approve

**Postconditions:**
- only LLDs of Stories that own or consume the amendment's contractId carry a flag; addStory, rollout.* and nonFunctional.retarget flag nothing

### 3.4 `LifecycleService.updateContent`

```typescript
(id: string, by: Actor, payload: HeadPayload, opts?: ContentWriteOptions) => Promise<boolean> (unchanged signature)
```

**Parameters:**
- `payload: HeadPayload` — the record's new body and citations

**Returns:** `boolean` — as today; a content change on a flagged record also removes lifecycle.stale and records resolution 'updated' (with the cause it cleared) in the update entry's outcome data

**Errors:**
- `unchanged` when as today

**Postconditions:**
- an update that changes content never leaves a flag behind; an update that changes nothing leaves the flag

### 3.5 `requireApprovedLld`

```typescript
(repoPath: string, epicHash: string, storyId: string) => LldArtifact (unchanged signature)
```

**Parameters:**
- `storyId: string` — the Story whose LLD the plan stage needs

**Returns:** `LldArtifact` — refuses an LLD with an unacknowledged drift flag; the hash comparison no longer counts amendments that carry targeted flags

**Errors:**
- `ArtifactNotApprovedError` when the LLD carries a drift flag, naming its cause and how to clear it

**Postconditions:**
- one amendment never both flags and hash-stales the same LLD

### 3.6 `scanLldStaleness`

```typescript
(repoPath: string, epicHash: string, baseHld: HldArtifact) => StaleLldEntry[] (unchanged signature)
```

**Parameters:**
- `baseHld: HldArtifact` — the Epic's base HLD

**Returns:** `StaleLldEntry[]` — an LLD is stale when it carries a drift flag, or when its stored effective hash differs only by amendments approved before targeted flagging (legacy amendments with no drift marker)

**Postconditions:**
- the chain status shows the flag's cause as the stale reason

## 4. Data model changes

### 4.1 `Lifecycle.stale (sc4 DriftFlag)` — field-modify

No new storage: a DriftFlag is lifecycle.stale = { upstream: { entityId: <causing AMD/BUILD/ISSUE id>, type: <its kind>, relation: 'amended-by' | 'deviated-by' | 'fixed-by' }, upstreamRevision, since }. flaggedArtifactId is the head's id, causedBy.kind is derived from the relation, flaggedAt is since. A second flag on an already flagged record replaces the cause with the newer change; the earlier cause stays in the change log.

**Call sites:**
- `src/workflow/artifact-core/lifecycle.ts:298-310`
- `src/workflow/artifact-core/types.ts:143`

### 4.2 `LIFECYCLE_TABLE mark-stale / ack-stale` — invariant-change

Both operations are status-preserving; their allowed statuses widen from NON_TERMINAL to NON_TERMINAL plus 'completed', so the LLD and HLD of an already built Story can be flagged and acknowledged. Withdrawn and superseded records stay out. No other operation's table row changes.

**Call sites:**
- `src/workflow/artifact-core/lifecycle.ts:298-310`

### 4.3 `BUILD body designDeviations` — field-add

Optional designDeviations: { artifactId: string; change: string }[] on the BUILD record, set from an optional `designDeviations` argument of insrc_build_step validate (the last call's value wins). Each artifactId must be an HLD, LLD or DEF of the same Epic; others are refused at validate with invalid-test-mapping-style refusal 'invalid-design-deviation'. On BUILD approval each named record is flagged with relation 'deviated-by'.

**Call sites:**
- `src/workflow/epic-built-state.ts:222`

### 4.4 `ISSUE body designImpact` — field-add

Optional designImpact: { artifactId: string; change: string }[] on an ISSUE, authored at issue capture. When the bugfix's own BUILD is approved, each named design record is flagged with upstream = the ISSUE and relation 'fixed-by'. A standalone ISSUE with no designImpact flags nothing.

**Call sites:**
- `src/workflow/artifacts/issue.ts:42-50`

### 4.5 `pending / artifactContent / insrc_present drift field` — field-add

Each pending-list entry and the content reply gain optional drift: { causedBy: { artifactId, kind, revision }, since }. insrc_present returns a drift map (name -> the same) for every presented or revisable name that carries a flag.

**Call sites:**
- `src/workflow/pending.ts`
- `src/workflow/artifact-content.ts`
- `src/mcp/server.ts`

## 5. Diagrams

- [Sequence diagram](./sequence-diagram.html)

## 6. Interaction with shared contracts

| Contract | Role | How |
| :--- | :--- | :--- |
| `sc4` | implements | DriftFlag is lifecycle.stale written by mark-stale from the three approval points; DriftResolution is either the update entry's outcome data (resolution 'updated') or the ack-stale entry (resolution 'acknowledged', with reason), both in the change log. |
| `sc1` | consumes | workflow.ackDrift requires expectedHeadHash from insrc_present (headDigests or revisionDigests), re-checked under the record's lock through the store, and refuses with s1's confirmation-required / head-changed shapes. |

## 7. Error paths

**Error cases**

- **Flagging one altered record fails after the causing change is approved (store error, damaged head, lock timeout)** (recoverable)
  - Detection: the mark-stale write for that record throws or returns false inside the post-approval flagging loop
  - Response: the approval stands; the failure is logged with the record id and cause, the loop continues with the remaining records, and the approval result lists the record under driftFlagFailures so the agent can report it
  - User impact: one record may stay unflagged until the approval is re-run or the record is flagged by a later change; the user is told which one
- **An acknowledgement is sent without a digest, or for a record that changed after it was presented** (recoverable)
  - Detection: workflow.ackDrift checks expectedHeadHash is present, compares it with the head before the write, and the store re-checks it under the record's lock
  - Response: refuse with s1's confirmation-required or head-changed shape (with currentHeadHash); nothing is written
  - User impact: the agent must present the record again and ask again
- **An acknowledgement for a record that carries no drift flag** (recoverable)
  - Detection: the head's lifecycle.stale is absent when read before the write (and ack-stale's own precondition under the lock)
  - Response: refuse with not-flagged; nothing is written
  - User impact: none; the agent reports the record is already current
- **A build validate names a design deviation target that is not an HLD, LLD or DEF of the same Epic, or does not exist** (recoverable)
  - Detection: validate resolves each designDeviations artifactId through the artifact id parser and the store before recording it
  - Response: refuse the validate call with invalid-design-deviation naming the bad id; the task's record is not changed
  - User impact: the agent corrects the id and validates again
- **An ISSUE's designImpact names a record that has since been withdrawn or superseded** (recoverable)
  - Detection: at BUILD approval the flagging loop reads the target's status before mark-stale
  - Response: skip that target, log it, and list it under driftFlagFailures with reason 'target-ended'
  - User impact: an ended record is never flagged; the user sees which target was skipped

**Edge cases**

| Input | Expected |
| :--- | :--- |
| an approved amendment of type storyBoundary.addStory, rollout.* or nonFunctional.retarget | no existing LLD is flagged and the hash scan does not mark any LLD stale for it (ac3) |
| a sharedContract amendment whose contract is owned by s1 and consumed by s2 and s3, where only s1 and s3 have an LLD | the s1 and s3 LLDs are flagged; nothing is created for s2 |
| a record already flagged by amendment AMD-1 is flagged again by AMD-2 | lifecycle.stale names AMD-2; the change log keeps both mark-stale entries |
| an amendment proposed by an LLD whose own approval comes after the amendment's (the LLD already includes it) | the proposing LLD is not flagged: the LLD that proposed the amendment is excluded by its proposedBy reference |
| the flagged record is updated with content identical to its current content | no update entry is written and the flag stays |
| a completed Story's LLD is altered by a later amendment | it is flagged (mark-stale now allows 'completed') and its status stays completed |
| an amendment approved before this Story shipped (no drift marker on its record) | the hash scan keeps treating it as today, so existing Epics' staleness does not change |

**Invariants to preserve**

- mark-stale and ack-stale never change a record's status; only lifecycle.stale and the change log change [[c11]]
- approval stays only through insrc_workflow_approve; flagging is a follow-on of an approval and never approves or blocks one [[c4]]
- an acknowledgement acts only on the exact revision the user was shown (sc1) and is always recorded with its reason and actor [[c1]]
- the plan gate still refuses an LLD that is out of date and unacknowledged, whether the cause is a stored flag or a legacy hash mismatch [[c11]]
- only the daemon writes lifecycle state; the MCP tool only relays [[c12]]

## 8. Test strategy

**Test framework:** `node:test via tsx (npx tsx --test --test-force-exit), as used across src/**/__tests__`

**Test levels**

- **unit** — the flag rules: which records each change alters, the lifecycle table widening, update clearing the flag, and the plan gate and scan honouring stored flags
  - Subjects: `src/workflow/amendments/__tests__/drift-targets.test.ts (amendment type -> altered LLDs from the HLD's storyBoundaries; proposing LLD excluded)`, `src/workflow/artifact-core/__tests__/lifecycle.test.ts (mark-stale / ack-stale allowed from completed; status unchanged)`, `src/workflow/artifact-core/__tests__/lifecycle-service.test.ts (updateContent clears lifecycle.stale with resolution 'updated'; identical content leaves it)`, `src/workflow/__tests__/gates-stale.test.ts (requireApprovedLld refuses a flagged LLD; ignores drift-marked amendments in the hash check; legacy amendments unchanged)`, `src/workflow/amendments/__tests__/staleness.test.ts (scanLldStaleness reports stored flags with their cause)`
  - Fixtures: `a temp repo with an Epic: HLD with storyBoundaries for s1..s3, approved LLDs for s1 and s3, AMD records of each amendment type`
- **integration** — each approval point flags the right records, and the acknowledgement call honours the binding
  - Subjects: `src/daemon/__tests__/workflow-ack-drift.test.ts (confirmation-required, head-changed, not-flagged, invalid-request, success with reason and actor in the ack-stale entry, pending and approved records)`, `src/daemon/__tests__/drift-on-approve.test.ts (AMD approval flags the owning and consuming LLDs only; BUILD approval flags designDeviations targets; bugfix BUILD approval flags the ISSUE's designImpact targets; an ended target is skipped and reported; a failing mark-stale does not undo the approval)`, `src/daemon/steps/build-step/__tests__ (validate refuses invalid-design-deviation and records valid designDeviations)`, `src/workflow/__tests__/pending.test.ts and artifact-content tests (drift field present on a flagged record, absent otherwise)`, `src/mcp/__tests__/present-dispatch.test.ts (drift map for presented and revisable names) and the tool-surface golden for insrc_workflow_ack_drift`
  - Fixtures: `the existing daemon test kit for a registered temp repo`, `a stub daemon for MCP dispatch tests`
- **smoke** — the whole loop on a throwaway repo with the rebuilt daemon
  - Subjects: `approve an amendment and see only the altered LLD flagged; present it and acknowledge with the user's yes; revise another flagged record and see the flag cleared with resolution 'updated'`
  - Fixtures: `a throwaway repo outside /tmp, unregistered and deleted afterwards`

**Acceptance mapping**

| Criterion | Proving tests |
| :--- | :--- |
| `ac1` | `drift-on-approve: AMD approval flags the owning and consuming LLDs naming the AMD`, `drift-on-approve: BUILD approval flags its designDeviations targets naming the BUILD`, `drift-on-approve: bugfix BUILD approval flags the ISSUE's designImpact targets naming the ISSUE`, `lifecycle: mark-stale allowed on a completed record`, `pending / artifact-content / present-dispatch: the flag and its cause are reported` |
| `ac2` | `workflow-ack-drift: acknowledgement clears the flag and the ack-stale entry carries reason and actor`, `workflow-ack-drift: refuses without a digest, on a changed head, and on an unflagged record`, `lifecycle-service: updateContent clears the flag with resolution 'updated' on the update entry`, `smoke: acknowledge and revise on a throwaway repo` |
| `ac3` | `drift-targets: addStory, rollout.* and nonFunctional.retarget alter no LLD; a contract change leaves non-owning, non-consuming Stories alone; the proposing LLD is excluded`, `gates-stale / staleness: a drift-marked amendment does not hash-stale any LLD`, `drift-on-approve: a BUILD with no designDeviations and an ISSUE with no designImpact flag nothing` |

## 9. Migration

**State before:** Staleness is computed: scanLldStaleness and requireApprovedLld compare each LLD's stored HLD effective hash with the current one, so any approved amendment marks every LLD of the Epic stale (bundle 'Today's computed LLD-vs-HLD staleness'). mark-stale and ack-stale exist but only the TUI's ack-stale path calls them, and only from non-terminal statuses (bundle 'Existing stale operations and their data'). BUILD deviations and bugfix design changes are prose only and flag nothing (bundle 'What each kind of later change says about what it alters'). An update keeps lifecycle.stale (bundle 'Updates and where flags can be shown').

**State after:** Approving an amendment, a BUILD with designDeviations, or a bugfix BUILD whose ISSUE has designImpact applies mark-stale to exactly the records the change alters, naming the cause. New amendments carry a drift marker so the hash comparison ignores them; legacy amendments are compared as before. Updates clear the flag; insrc_workflow_ack_drift clears it with a reason on the user's yes. The pending list, content reply and insrc_present report the flag.

**Zero downtime:** yes — **Data rewrite:** no

**Steps**

1. Widen mark-stale and ack-stale to also accept 'completed' records; no stored data changes — ↩ rollbackable
2. Make updateContent clear lifecycle.stale on a content change and record resolution 'updated' on the update entry — ↩ rollbackable
3. Add the optional designDeviations field to the BUILD record and validate argument, and the optional designImpact field to the ISSUE body; absent fields mean no flags, so existing records stay valid — ↩ rollbackable
4. Add targeted flagging after amendment, BUILD and bugfix-BUILD approval; stamp each newly approved amendment with a drift marker — ↩ rollbackable
5. Make scanLldStaleness and requireApprovedLld honour stored flags and skip drift-marked amendments in the hash comparison; legacy amendments without the marker keep today's behaviour — ↩ rollbackable
6. Add workflow.ackDrift with its audit and thread rows, the insrc_workflow_ack_drift MCP tool, the drift field in pending, content and insrc_present, and regenerate the tool-surface golden and steering catalog — ↩ rollbackable

**Backward compat:** No existing call changes shape; all new fields are optional and additive. Existing Epics keep their current staleness because amendments approved before this ships carry no drift marker and are compared by hash as today. The TUI's ack-stale keeps working. A rollback leaves drift-marked amendments compared by hash again and any stored flags readable as today's lifecycle.stale, which ack-stale already clears.

## 10. Alternatives considered

### 10.1 a1: Targeted stored flags from each approval point — **CHOSEN**

Each approval point names the records the change alters and applies mark-stale to exactly those; ack-stale through a new human-gated tool, and any content update, clear it.

The three kinds of later change each say what they alter, in structured form. An approved amendment alters the LLDs of the Stories that own or consume its contractId (sharedContract.* and storyBoundary.reassignOwnership/addConsumer), read from the HLD's storyBoundaries; storyBoundary.addStory, rollout.* and nonFunctional.retarget alter no existing LLD. A build validate call may carry optional designDeviations [{ artifactId, change }], recorded on the BUILD record; an ISSUE may carry optional designImpact [{ artifactId, change }]. When the amendment, the BUILD, or the bugfix's own BUILD is approved, each named, approved design record is marked stale through the existing mark-stale operation with upstream = the causing record (AMD, BUILD or ISSUE id and revision): this is the sc4 DriftFlag. The flag clears on a content update (LifecycleService.updateContent clears lifecycle.stale and records resolution 'updated' on the change-log entry) or on a reasoned acknowledgement through a new insrc_workflow_ack_drift tool and workflow.ackDrift daemon call that applies ack-stale, bound to insrc_present's digest (sc1; headDigests for a pending record, revisionDigests for an approved one). The plan gate's upstream check honours the stored flag, and the hash-based scan stops flagging LLDs for amendments that carry targeted flags, so one amendment never flags twice. The pending list, the content call and insrc_present report a record's flag (cause, kind, since).

### 10.2 a2: Drift computed on read from recorded upstream revisions

Store nothing at approval time; work out on every read whether a later approved change touches a record, and store only acknowledgements.

Each design record already records the HLD it was written against; extend that to every upstream it derives from. On every read (pending list, content call, plan gate) compare those against later approved amendments, BUILD deviations and bugfixes and report a record as drifted when one of them names it. An acknowledgement writes ack-stale; an update re-records the upstream revisions. No mark-stale call is made at approval time.

**Rejected because:** Partial on ac2 and sc4 because nothing is written when a record goes out of date, and every read scans the Epic's later changes.

### 10.3 a3: Manual flag tool only

Add a human-gated insrc_workflow_flag_drift tool the agent calls after a change is approved, plus the acknowledgement tool; no automatic flagging.

Two new MCP tools and daemon calls: one applies mark-stale to a named record with a named cause, the other applies ack-stale; both bound to insrc_present's digest. Amendment approval narrows the hash-based scan as in a1, but deviations and bugfixes are flagged only when the agent calls the flag tool after the user agrees.

**Rejected because:** Partial on ac1: flagging deviations and bugfixes depends on the agent calling a tool, which k4 (accuracy over cost) does not accept for ledger state.

## 11. References

- **[[c1]]** `code` `src/workflow/artifact-core/lifecycle.ts:298-310`
- **[[c2]]** `code` `src/workflow/artifact-core/types.ts:143`
- **[[c3]]** `code` `src/workflow/gates.ts:415-450`
- **[[c4]]** `code` `src/workflow/gates.ts:626`
- **[[c5]]** `code` `src/workflow/amendments/staleness.ts`
- **[[c6]]** `code` `src/workflow/amendments/types.ts`
- **[[c7]]** `code` `src/workflow/amendments/store.ts:188`
- **[[c8]]** `code` `src/workflow/artifact-core/lifecycle-service.ts:300`
- **[[c9]]** `code` `src/workflow/epic-built-state.ts:222`
- **[[c10]]** `code` `src/workflow/artifacts/issue.ts:42-50`
- **[[c11]]** `code` `src/workflow/pending.ts`
- **[[c12]]** `code` `src/mcp/server.ts`
- **[[c13]]** `prior-artifact` `BUILD-e1bfe4a4e63b6e95-s1`
- **[[c14]]** `prior-artifact` `BUILD-e1bfe4a4e63b6e95-s2`
