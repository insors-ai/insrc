<!-- insrc:artifact LLD-bbdd10cf99c45b17-s1 -->

# LLD: STORY-bbdd10cf99c45b17-s1 — Add a governed, approval-gated correction action for lifecycle-managed artifacts

## Summary

**Epic:** `add-governed-approval-gated-correction-action`
**HLD base run:** `wf-1796030714933-bcqu4f`
**HLD effective hash:** `bbdd10cf99c4...`

This Story adds a 'correct' lifecycle operation so a stuck, hash-mismatched artifact (one whose content was edited by hand after approval, leaving its recorded contentHash stale) can be legally repaired instead of permanently blocked. A human reviews the artifact's current content, gives explicit in-chat approval naming the correction, and that approval -- together with its timestamp -- is written as a first-class ChangeLogEntry through the same History/sidecar mechanism every other lifecycle operation already uses. The fix reuses the existing apply(id, op, by, ...) entry point and contentHash() function rather than adding a parallel write path.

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

**Does not apply**: Standalone Story (triage routed this request directly to a standalone design.story, no parent Epic/HLD); nothing has been built yet to analyse.

## 2. HLD context

**Framework:** Standalone feature — no parent HLD. Design directly against the repo, grounded on the s1 analyze passes. There are no HLD shared contracts to honour.
**Rollout phase:** standalone

## 3. Contract details

**Surface level:** internal-shared

### 3.1 `apply`

```typescript
apply(id: string, op: Operation, by: Actor, detail: TransitionDetail = {}, ctx: EvidenceContext = {}): Promise<ApplyResult>
```

**Parameters:**
- `id: string` — The lifecycle-managed artifact's id (e.g. TASK-<epicHash>-s6-t1).
- `op: Operation` — Now additionally accepts the new 'correct' literal.
- `by: Actor` — The approving human; already required by every operation -- for 'correct' this becomes the record of WHO authorized the repair.
- `detail: TransitionDetail` _(optional)_ — Unchanged shape; 'correct' reads no new fields from it.
- `ctx: EvidenceContext` _(optional)_ — Unchanged; passed through as today.

**Returns:** `Promise<ApplyResult>` — The reconciled Lifecycle (new revision.number + fresh contentHash, status unchanged) plus the written ChangeLogEntry (operation: 'correct', actor + timestamp first-class).

**Errors:**
- `IllegalTransitionError` when 'correct' attempted on an artifact whose current lifecycle.status is not in NON_TERMINAL.

**Preconditions:**
- Caller already resolved a human 'yes' for this specific correction, enforced one layer up at the MCP tool.

**Postconditions:**
- meta.lifecycle.revision.contentHash now equals contentHash(artifact.description, artifact.payload) computed against the CURRENT on-disk content.
- meta.lifecycle.revision.number is incremented by 1 from its prior (stale) value.
- checkHeadIntegrity on the artifact now returns {ok: true}.
- A new ChangeLogEntry with operation:'correct', the approving actor, and the approval timestamp is appended to the artifact's change log.

### 3.2 `nextLifecycle`

```typescript
nextLifecycle(a: Pick<Artifact<unknown>, 'id' | 'lifecycle'>, op: Operation, by: Actor, at: string, detail: TransitionDetail = {}): Lifecycle
```

**Parameters:**
- `op: Operation` — Gains a new case for 'correct', the only case that recomputes lc.revision itself.

**Returns:** `Lifecycle` — For op='correct': {...lc, revision: {number: lc.revision.number + 1, contentHash: contentHash(a.description, a.payload), at, by}}.

**Errors:**
- `IllegalTransitionError` when Same from/to legality check every other LIFECYCLE_TABLE-driven operation already goes through.

**Preconditions:**
- a.lifecycle.status is in LIFECYCLE_TABLE['correct'].from (NON_TERMINAL).

**Postconditions:**
- Returned Lifecycle's revision reflects the artifact's REAL current content.

### 3.3 `insrc_workflow_correct`

```typescript
insrc_workflow_correct({ artifactPath: string, repo?: string, note: string }): Promise<{ corrected: { path: string, priorHash: string, newHash: string, revision: number } } | { refused: { path: string, reason: string } }>
```

**Parameters:**
- `artifactPath: string` — Absolute path of the artifact's .json record.
- `repo: string` _(optional)_ — Absolute path of the registered repo; defaults the same way every other insrc_workflow_* tool does.
- `note: string` — The human's own stated reason for the correction, recorded verbatim as this ChangeLogEntry's outcome.summary.

**Returns:** `Promise<{corrected:{...}} | {refused:{...}}>` — corrected on success; refused when there is nothing to correct or the artifact is not eligible.

**Errors:**
- `LifecycleConflictError` when Not expected on this path -- 'correct' is deliberately excluded from INTEGRITY_CHECKED.

**Preconditions:**
- This MCP tool REQUIRES the caller to have already run insrc_present and received the user's explicit in-chat yes naming the correction.

**Postconditions:**
- Same as apply()'s postconditions for op='correct'.

## 4. Data model changes

### 4.1 `Operation` — field-add

Add the literal 'correct' to the closed union (types.ts:51-54). A non-breaking addition.

**Call sites:**
- `src/workflow/artifact-core/types.ts:51-54`

### 4.2 `LIFECYCLE_TABLE` — field-add

Add `'correct': { from: NON_TERMINAL, to: 'same' }` (lifecycle.ts:38-53), mirroring 'record-override'/'mark-stale'/'ack-stale'.

**Call sites:**
- `src/workflow/artifact-core/lifecycle.ts:36-53`

### 4.3 `Lifecycle.revision` — invariant-change

Previously every nextLifecycle case left lc.revision untouched. The new 'correct' case is the first LIFECYCLE_TABLE-driven operation that recomputes revision.number/contentHash directly -- a deliberate, narrow exception scoped to exactly the operation whose purpose is reconciling a revision that already silently went stale.

**Call sites:**
- `src/workflow/artifact-core/lifecycle.ts:211-233`
- `src/workflow/artifact-core/lifecycle-service.ts:103-108`

## 5. Error paths

**Error cases**

- **'correct' attempted on an artifact whose current lifecycle.status is NOT in NON_TERMINAL (e.g. 'withdrawn', 'superseded').** (recoverable)
  - Detection: nextLifecycle's existing from/to legality check (lifecycle.ts:216-218) finds LIFECYCLE_TABLE['correct'].from (NON_TERMINAL) does not include the artifact's current status.
  - Response: Throws IllegalTransitionError before any write or log entry.
  - User impact: insrc_workflow_correct surfaces a clear refusal naming the status; nothing on disk changes.
- **insrc_workflow_correct is invoked against an artifact that checkHeadIntegrity already reports {ok:true} for.** (recoverable)
  - Detection: The MCP tool itself runs checkHeadIntegrity as a pre-check before ever calling apply().
  - Response: Returns {refused:{path, reason:'no hash mismatch -- nothing to correct'}} without calling apply() at all.
  - User impact: Caller is told plainly there was nothing to fix; no side effects.
- **insrc_workflow_correct is invoked against an artifact whose checkIntegrity failure reason is 'head-ahead-of-log' or 'log-ahead-of-head' rather than 'hash-mismatch'.** (recoverable)
  - Detection: The MCP tool's own pre-check reads the Integrity result's reason field; 'hash-mismatch' is the only reason this tool acts on.
  - Response: Returns {refused:{path, reason:'this is a head-ahead-of-log case, already handled by the normal adoption path -- not what correct is for'}}.
  - User impact: Caller is redirected to the correct existing mechanism.
- **The artifactPath does not resolve to a real, existing artifact.** (recoverable)
  - Detection: The underlying store lookup fails to find the artifact.
  - Response: Throws the existing ArtifactNotFoundError; apply() is never reached.
  - User impact: Clear error naming the missing artifact/path.
- **insrc_workflow_correct is called by an agent that skipped the present-ask-approve discipline.** (recoverable)
  - Detection: None in code -- apply()/nextLifecycle have no way to verify an out-of-band chat approval genuinely happened; identical to the existing trust boundary every other lifecycle operation already has.
  - Response: The correction executes and logs normally; no code-level signal distinguishes a disciplined call from an undisciplined one.
  - User impact: An illegitimate correction could in principle be logged as if approved -- a known, accepted limitation shared with every other lifecycle action, not new. The audit trail at least makes it discoverable after the fact, unlike today's hand-edit path which leaves no record at all.

**Edge cases**

| Input | Expected |
| :--- | :--- |
| Artifact's stale contentHash was originally computed over an empty/near-empty body, later hand-edited to add substantial real content. | 'correct' recomputes contentHash() against whatever is CURRENTLY on disk, with no special-casing. |
| Several TASK records across the same Story all have independent hash-mismatches at once. | Each is corrected with its own separate insrc_workflow_correct call; this Story does NOT add a batch/sweep correction tool. |
| An artifact with no prior change-log entries whose head is one revision past a genuine 'head-ahead-of-log' adoption case. | insrc_workflow_correct's own pre-check distinguishes this from a true hash-mismatch and refuses accordingly. |

**Invariants to preserve**

- Every ChangeLogEntry already requires actor+timestamp on every entry regardless of operation (types.ts:58-70) -- 'correct' must not special-case this away. [[c1]]
- checkIntegrity only runs for operations in INTEGRITY_CHECKED=['approve','review','complete'] (lifecycle-service.ts:67) -- 'correct' must NOT be added to that list. [[c2]]
- No existing lifecycle operation performs a governed content/hash correction, and a separate existing 'adoption' mechanism already handles head-ahead-of-log -- 'correct' must not duplicate or interfere with that path. [[c3]]

## 6. Test strategy

**Test framework:** `node:test`

**Test levels**

- **unit** — Exercise the new 'correct' Operation through LifecycleService.apply/nextLifecycle in isolation, mirroring lifecycle-adopt.test.ts's own Kit/service harness style.
  - Subjects: `src/workflow/artifact-core/lifecycle.ts (LIFECYCLE_TABLE['correct'], nextLifecycle's new case)`, `src/workflow/artifact-core/lifecycle-service.ts (LifecycleService.apply with op='correct')`, `src/workflow/artifact-core/lifecycle.ts (checkHeadIntegrity, contentHash)`
  - Fixtures: `A seeded artifact head hand-mutated without bumping revision.number/contentHash, reproducing a genuine hash-mismatch`, `A seeded artifact in a TERMINAL status for the illegal-transition error case`, `A seeded artifact with no mismatch at all for the no-op refusal case`
- **integration** — Exercise insrc_workflow_correct end-to-end against a real on-disk artifact file, the same shape as Story s6's own concrete t1 repro.
  - Subjects: `The new insrc_workflow_correct MCP tool`, `A real TASK-*.json artifact fixture with a stale meta.lifecycle.revision.contentHash`
  - Fixtures: `A temp-directory artifact fixture with body.summary hand-edited after approval, matching Story s6's TASK-639cd2159a87aedb-s6-t1.json defect shape`

**Acceptance mapping**

| Criterion | Proving tests |
| :--- | :--- |
| `ac1` | `unit: nextLifecycle(op='correct') recomputes revision.contentHash via contentHash() and checkHeadIntegrity reports {ok:true} afterward`, `integration: insrc_workflow_correct against the hand-edited TASK fixture resolves {corrected:{...}} with newHash matching a fresh contentHash() computation` |
| `ac2` | `unit: the ChangeLogEntry for a 'correct' call carries actor and timestamp as first-class fields`, `integration: the caller-supplied actor appears verbatim as the logged entry's actor.id` |
| `ac3` | `unit: readWithHistory(id).changeLog's last entry has operation:'correct', retrievable through the same History/sidecar read path` |
| `ac4` | `unit: 'correct' resolves a hash-mismatch on a TASK-kind AND a PLAN-kind fixture, proving type-agnostic behavior` |
| `ac5` | `unit: 'correct' on a TERMINAL-status fixture throws IllegalTransitionError with nothing written or logged`, `integration: insrc_workflow_correct against a no-mismatch artifact returns a refusal and leaves the file byte-identical`, `integration: insrc_workflow_correct against a head-ahead-of-log fixture refuses, distinguishing it from true hash-mismatch`, `integration: insrc_workflow_correct against a nonexistent artifactPath throws ArtifactNotFoundError` |
| `ac6` | `unit: reproduces lifecycle-adopt.test.ts's own 'hash-mismatch' repro case and shows 'correct' is now the resolution path that suite documents as missing` |

## 7. Migration

**State before:** Operation (types.ts:51-54) is a closed union of 18 values with no correction/repair member. INTEGRITY_CHECKED (lifecycle-service.ts:67) is ['approve','review','complete']. No existing artifact has ever had an Operation value outside today's 18-member union logged against it.

**State after:** Operation has a 19th member, 'correct'. LIFECYCLE_TABLE has one more row. nextLifecycle has one more switch case. INTEGRITY_CHECKED is UNCHANGED. A new insrc_workflow_correct MCP tool exists. No existing artifact's stored data changes merely by this code shipping.

**Zero downtime:** yes — **Data rewrite:** no

**Steps**

1. Add 'correct' to the Operation union in types.ts. — ↩ rollbackable
2. Add the 'correct' row to LIFECYCLE_TABLE in lifecycle.ts. — ↩ rollbackable
3. Add the 'correct' case to nextLifecycle's switch. — ↩ rollbackable
4. Confirm 'correct' is NOT added to INTEGRITY_CHECKED. — ↩ rollbackable
5. Add the insrc_workflow_correct MCP tool. — ↩ rollbackable
6. No backfill or data rewrite of existing artifacts. — ↩ rollbackable

**Backward compat:** Purely additive: a new Operation union member, a new LIFECYCLE_TABLE row, a new switch case, and a new MCP tool. No existing Operation value, LIFECYCLE_TABLE row, or nextLifecycle case is modified or removed. INTEGRITY_CHECKED staying unchanged is itself a backward-compatibility guarantee.

## 8. Alternatives considered

### 8.1 a1: New 'correct' Operation, hash-reconciliation only — **CHOSEN**

Add 'correct' to the Operation union + LIFECYCLE_TABLE (status-preserving, skips INTEGRITY_CHECKED) with a nextLifecycle case that recomputes revision.contentHash/number from current content; expose via a new insrc_workflow_approve mode gated by present-ask-approve.

Add 'correct' as an 18th Operation value in types.ts. Add `'correct': { from: NON_TERMINAL, to: 'same' }` to LIFECYCLE_TABLE in lifecycle.ts (mirrors 'record-override'/'mark-stale' shape: status-preserving). Add a `case 'correct':` to nextLifecycle's switch that computes `contentHash(a.description, a.payload)` against the artifact's CURRENT content and returns `{...lc, revision: {number: lc.revision.number + 1, contentHash: fresh, at, by}}` -- the one case that touches lc.revision instead of leaving it alone. Deliberately do NOT add 'correct' to INTEGRITY_CHECKED (lifecycle-service.ts:67) -- apply() skips checkIntegrity for any op not in that list, which is exactly what lets 'correct' run against an artifact currently failing checkHeadIntegrity. Expose through LifecycleService.apply(id, 'correct', userActor, {...}), called from a new mode on the MCP surface (e.g. insrc_workflow_approve's own tool, or a sibling insrc_workflow_correct) that: reads the artifact, computes stored-vs-fresh hash, requires insrc_present + an explicit in-chat yes naming the correction before calling apply. The correction's own ChangeLogEntry gets actor+timestamp for free via the existing apply() plumbing (no special-casing needed, confirmed in s1's grounding) -- it does NOT touch body/description/citations, only reconciles the stale hash field to match content that is ASSUMED already correct going in.

### 8.2 a2: New 'correct' Operation that can also apply a body edit atomically

Same lifecycle plumbing as a1, but the exposed tool also accepts an optional new body/description/citations payload, writing the content change (via the existing writeArtifact 'content' kind) and the 'correct' log entry in one governed, approval-gated call.

Everything in a1, PLUS: the exposed MCP call accepts an optional `content` payload (new body/description/citations). When present, it first calls writeArtifact(path, {...head, body: content.body, ...}, 'content') -- the EXISTING, already-correct raw-write path (src/workflow/storage.ts:178-182) that properly reconciles revision.number/contentHash when prior differs from next -- then immediately calls LifecycleService.apply(id, 'correct', userActor, {...}) to log the human's approval of that specific change as a ChangeLogEntry, closing the loop so NO caller (human or agent) ever needs an out-of-band JSON hand-edit again, for a correction OR for the original kind of mistake that caused this Story. When `content` is omitted, behaves exactly like a1 (hash-only reconciliation for an already-correct body).

**Rejected because:** Satisfies the same constraints as a1 but adds body-editing scope the Story never asked for -- a reasonable future Story, not this one.

### 8.3 a3: No Operation union change -- ad-hoc repair write with a plain audit note

Skip extending Operation/LIFECYCLE_TABLE entirely; on a detected hash-mismatch, have insrc_workflow_approve itself recompute and patch revision.contentHash via a raw write, recording the actor/timestamp as free-text metadata rather than a real ChangeLogEntry.

insrc_workflow_approve catches the LifecycleConflictError('hash-mismatch'), computes the fresh hash via the existing contentHash() export, and -- after presenting + an explicit yes -- writes the corrected meta.lifecycle.revision.contentHash directly to the artifact's JSON file, appending a note (e.g. into meta.envelope.description or a new non-schema field) recording who approved it and when. No change to Operation, LIFECYCLE_TABLE, nextLifecycle, or History/sidecar.

**Rejected because:** Fails the two constraints that matter most (first-class audit-trail fields, History/sidecar logging) by design -- included only to make that tradeoff explicit.

## 9. References

- **[[c1]]** `code` `src/workflow/artifact-core/lifecycle-service.ts:89-180` — "LifecycleService.apply signature, Operation union, ChangeLogEntry shape (also src/workflow/artifact-core/types.ts:51-70)"
- **[[c2]]** `code` `src/workflow/artifact-core/lifecycle-service.ts:67` — "INTEGRITY_CHECKED gating (also lifecycle-service.ts:103-108) and nextLifecycle's per-Operation switch (also src/workflow/artifact-core/lifecycle.ts:36-53,211-233)"
- **[[c3]]** `code` `src/workflow/artifact-core/__tests__/lifecycle-adopt.test.ts:88-114` — "capability-discovery grep confirming no existing correction operation (also src/workflow/artifact-core/history.ts and src/workflow/artifact-core/store.ts:70)"
