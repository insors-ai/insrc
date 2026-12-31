<!-- insrc:artifact LLD-e1bfe4a4e63b6e95-s4 -->

# LLD: STORY-e1bfe4a4e63b6e95-s4 — Convert an older-format repository when it is registered

## Summary

**Epic:** `close-workflow-lifecycle-approval-gaps`
**HLD base run:** `wf-1797921684890-qs7qhd`
**HLD effective hash:** `a43a397fc83e...`

Registering a repository now says whether its workflow records are current, absent or in the older format. An older repository is offered conversion straight away: the TUI and the IDE clients show what the preview found and run the existing converter on the user's yes, after which analysis and triage accept the repository. A repository with no workflow records is accepted without converting. The converter itself is fixed so it accepts older amendment records marked 'applied', handles a repository with no records folder and records that are already in the new shape, and puts every record back as it was if it fails part-way, naming what could not be converted.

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

**Stories covered:** `s1`, `s2`, `s3`

None of s1-s3 changed the converter, repo.add or the schema gate. What they changed that s4 must keep working: (a) s3 added approval.driftTargeted on amendment approvals (decode.ts accepts it; staleness.ts hashedAmendmentsFor counts only amendments without it). Legacy amendments converted by s4, including flat 'applied' ones, must NOT be stamped driftTargeted, so existing Epics keep the hash comparison. (b) s3 widened mark-stale/ack-stale to completed and added the 'amended-by'/'deviated-by'/'fixed-by' relations; converted heads carry no stale flag, so nothing to migrate. (c) s1-s3 each added daemon methods with matching rows in src/daemon/repo-call-audit.ts and src/daemon/threads/method-class.ts and repo-gate tests; if repo.add starts writing files (the marker, or a conversion), its audit row must change from 'daemon-store, writes no file' to modifying, and the repo-gate dispatch tests updated, following that pattern. (d) s2's approval check-in commits approved records; a conversion run at registration commits nothing itself, consistent with repo.convert today. (e) s1's t7 smoke and s2's t8 smoke both hit this Story's defects: a brand-new throwaway repo could not be converted until .insrc/artifacts existed, and a repo holding already-approved new-format records without the marker was refused, so a schema-2 marker had to be copied by hand.

**Sources:**
- /home/subho/work/dev/insors/insrc/.insrc/artifacts/BUILD-e1bfe4a4e63b6e95-s1.json
- /home/subho/work/dev/insors/insrc/.insrc/artifacts/BUILD-e1bfe4a4e63b6e95-s2.json
- /home/subho/work/dev/insors/insrc/.insrc/artifacts/BUILD-e1bfe4a4e63b6e95-s3.json
- docs/epics/close-workflow-lifecycle-approval-gaps-E20261222e1bfe4a4/S002/evidence/t8-smoke.md
- src/workflow/amendments/staleness.ts
- src/workflow/artifact-core/decode.ts

## 2. HLD context

> See **HLD-e1bfe4a4e63b6e95** § 2. Framework summary

**Rollout phase:** Phase C — older-format repositories and durable step state
**Owns:** `sc5` (Registration conversion status)

**Adjacent scope (owned by other stories — do NOT implement here):**
- `s1`: The MCP tool's argument validation and description text, the new handler module, its audit and thread-routing rows, and the rewrite of the insrc_workflow_step tool description so it names only insrc_workflow_approve and supported tools. Closing the four named ISSUE records with the new tool, each on the user's confirmation, is the story's last step. — owns `sc1`, `sc2`
- `s2`: The review-pane rendering of the blocked state and the override control in the VS Code and JetBrains clients, the widened file set the approve follow-on commits, and how the supported revision path reuses the correction tool's draft-return behaviour. — owns `sc3`
- `s3`: How a later approved change determines which earlier records it contradicts, where the flag is shown, and the acknowledgement flow, which applies the existing ack-stale operation only on the user's confirmation. — owns `sc4`
- `s5`: The on-disk layout and write path of the durable store under the daemon's own directory, reload on start, and pruning by the existing 100-entry LRU and 1-hour idle TTL. — owns `sc6`
- `s6`: Private implementation of s6: Note a changed or retired definition constraint or criterion
- `s7`: Private implementation of s7: Judge a Task on its own work, not the Story's later approval

## 3. Contract details

**Surface level:** internal-shared

### 3.1 `repo.add`

```typescript
rpc('repo.add', { path: string; steering?: boolean }) => Promise<{ ok: true; steering?: SteeringResult; mcp?: McpResult; buildDefaults: BuildDefaultsResult; conversion: RepoAddConversion & { changes?: number | undefined } }>
```

**Parameters:**
- `path: string` — Absolute path of the repository to register (unchanged).
- `steering: boolean` _(optional)_ — Existing optional steering and MCP wiring flag (unchanged).

**Returns:** `{ ok: true; ...; conversion: RepoAddConversion & { changes?: number } }` — The existing result plus `conversion`: schema 'current' or 'none' with conversion 'not-needed'; schema 'older' with conversion 'offered' and the preview's number of changes, or 'failed' with the preview's problems (and refusals such as a non-git repository or uncommitted changes) as `failures`. Registration itself never fails because of the record format.

**Errors:**
- `existing repo.add errors` when The path is not a directory or the registry refuses it; unchanged.

**Preconditions:**
- The path is an existing directory.

**Postconditions:**
- The repository is registered exactly as before.
- No file in the repository is written or changed by the classification or the preview: repo.add stays a daemon-store call that writes no repository file.
- A classification error (unreadable marker, preview crash) is reported as conversion 'failed' with the reason, never thrown.

### 3.2 `RepoSchemaGate.read`

```typescript
RepoSchemaGate.read(repo: string): RepoSchema
```

**Parameters:**
- `repo: string` — Repository root.

**Returns:** `RepoSchema` — The marker's version, or version 1 when there is no marker; a repository with no marker and no workflow record heads under .insrc/artifacts now reads as the current version (2), so the gate admits it.

**Errors:**
- `RepoSchemaError` when The marker exists but cannot be read or has no valid version (unchanged).

**Postconditions:**
- A repository with any workflow record head and no marker still reads as version 1.

### 3.3 `repoSchemaRefusal`

```typescript
repoSchemaRefusal(repo: string | undefined): string | undefined
```

**Parameters:**
- `repo: string | undefined` _(optional)_ — Repository the call targets.

**Returns:** `string | undefined` — Unchanged rule through RepoSchemaGate.read, so a repository with no workflow records is no longer refused; the refusal text for an older repository names the conversion offered at registration as well as repo.convert.

**Postconditions:**
- An older-format repository is still refused until it is converted.

### 3.4 `flatToHead`

```typescript
flatToHead(flat: Obj, epicCreatedAt: string | undefined): { head: Obj } | { problem: string }
```

**Parameters:**
- `flat: Obj` — A flat (pre-lifecycle) amendment record.
- `epicCreatedAt: string | undefined` _(optional)_ — Fallback creation time (unchanged).

**Returns:** `{ head: Obj } | { problem: string }` — Status 'applied' now converts to an approved head: the approval time is appliedAt when present, otherwise the record has no approval time; the applied note is kept in the approval's reason; the approver is recorded as unknown (the migration actor), never invented; the approval is never marked driftTargeted.

**Errors:**
- `problem` when A status other than pending, approved, rejected or applied is still a plan problem ('has the unknown status').

**Postconditions:**
- The converted head reads through the existing decoder and amendment readers.
- repairFlatAmendments gets the same behaviour because it reuses convertAll.

### 3.5 `applyConversion`

```typescript
applyConversion(repo: string, plan: ConversionPlan, deps: ConversionDeps, options?: ApplyOptions): Promise<ConversionResult>
```

**Parameters:**
- `repo: string` — Repository root.
- `plan: ConversionPlan` — The preview the user accepted.
- `deps: ConversionDeps` — Lifecycle, history and clock (unchanged).
- `options: ApplyOptions` _(optional)_ — Unchanged.

**Returns:** `ConversionResult` — As today on success, with the marker written last.

**Errors:**
- `ConversionRefused` when Unchanged refusals before any write (not git, merge in progress, uncommitted changes, changed repository, plan problems).
- `ConversionIncomplete` when A step or the final sweep fails after writing began; before it is thrown the protected paths are restored to their committed state from git, files the apply created there are removed, .insrc/convert-progress.json is removed and no marker is written. Its problem list names each record that could not be converted.

**Preconditions:**
- The repository is a git repository with no uncommitted changes under the protected paths (existing check, now also the rollback's source).

**Postconditions:**
- A repository with no .insrc/artifacts converts as an empty conversion and gets the marker.
- A head that already carries a lifecycle is snapshotted from that lifecycle, so the sweep no longer reports an already-approved record as 'approved, it was pending'.
- After a failure, git shows no change under the protected paths.

### 3.6 `handleRepoConvert`

```typescript
handleRepoConvert(params: unknown, repoEnv: string | undefined): Promise<ConversionReport | RepairReport | { error: string; failures?: Array<{ path: string; reason: string }> }>
```

**Parameters:**
- `params: { repo?: string; mode?: 'preview' | 'apply' | 'repair-preview' | 'repair' }` — Unchanged.
- `repoEnv: string | undefined` _(optional)_ — Fallback repository (unchanged).

**Returns:** `ConversionReport | RepairReport | { error; failures? }` — On a failed apply the error also carries `failures`, one entry per record that could not be converted (path relative to the repository and reason), the same shape as sc5's failures, so the client that offered conversion shows them.

**Postconditions:**
- A successful apply leaves the repository admitted by repoSchemaRefusal.

## 4. Data model changes

### 4.1 `RepoAddConversion (sc5)` — new

New `conversion` field on the repo.add result: schema 'current' | 'older' | 'none', conversion 'not-needed' | 'offered' | 'failed' (repo.add never reports 'converted'; that outcome is reported by repo.convert apply), failures?: { path, reason }[], plus an optional `changes` count when offered. Read by the VS Code registrar (notification with Convert, which calls repo.convert preview then apply), the TUI add flow (asks, then calls repo.convert) and the JetBrains onboarding (shows the same notice).

```
+ conversion: { schema: 'current'|'older'|'none'; conversion: 'not-needed'|'converted'|'offered'|'failed'; failures?: {path:string;reason:string}[]; changes?: number }
```

**Call sites:**
- `src/daemon/handler-runtime.ts:360-428`
- `vscode-plugin/src/workspace/registrar.ts:56`
- `src/cli/services/repo.ts:52-58`
- `jetbrains-plugin/src/main/kotlin/ai/insors/insrc/jetbrains/onboarding/OnboardingLifecycle.kt:68`

### 4.2 `Repository schema marker (.insrc/schema.json)` — invariant-change

A repository with no marker and no workflow record heads reads as current. So that it stays current once it has records, the artifact store writes the version-2 marker (writeRepoSchema) when it writes the first head into a repository that has neither a marker nor any head. A repository with heads and no marker is unchanged: older, refused until converted.

**Call sites:**
- `src/workflow/artifact-core/repo-schema.ts`
- `src/daemon/repo-schema-guard.ts:27-36`
- `src/workflow/artifact-core/store.ts:177`

### 4.3 `Flat amendment record status 'applied'` — field-modify

Accepted by the converter as approved; appliedAt becomes the approval time when present; appliedNote is kept as the approval reason; approver unknown; no driftTargeted mark, so existing Epics keep the legacy hash staleness check (s3).

**Call sites:**
- `src/workflow/convert/amendments.ts:27-56`
- `src/workflow/convert/repair-amendments.ts`

## 5. Diagrams

- [Sequence diagram](./sequence-diagram.html)

## 6. Interaction with shared contracts

| Contract | Role | How |
| :--- | :--- | :--- |
| `sc5` | implements | repo.add returns RepoAddConversion as its `conversion` field; the failed-apply error from repo.convert carries the same failures shape. All three clients read it under the same names (k6). |

## 7. Error paths

**Error cases**

- **The preview run during repo.add throws (an unreadable marker, a corrupt head, a git call failing).** (recoverable)
  - Detection: repo.add wraps the classification and planConversion in a try/catch after the registry row is written.
  - Response: Return conversion 'failed' with one failure naming the reason; the registration itself succeeds.
  - User impact: The repository is registered; the client shows why conversion cannot be offered, and analysis stays refused with the gate's reason.
- **The preview of an older repository lists problems (for example an amendment with an unknown status) or the repository is not a git repository or has uncommitted changes under the protected paths.** (recoverable)
  - Detection: planConversion returns problems, or throws ConversionRefused before any write.
  - Response: repo.add reports conversion 'failed' with each problem's file and reason (or the refusal message) as failures; nothing is written.
  - User impact: The user sees exactly which records block conversion, or that they must commit or stash first.
- **applyConversion fails after it began writing (a step throws ConversionIncomplete, the sweep finds unconverted heads, or an unexpected error).** (recoverable)
  - Detection: A try/catch around the write steps in applyConversion, entered only after the plan checks pass.
  - Response: Restore the protected paths to HEAD with git (checkout of tracked files, removal of untracked files the apply created there), delete .insrc/convert-progress.json, write no marker, then rethrow; handleRepoConvert returns { error, failures }.
  - User impact: The records are exactly as committed; the client lists what could not be converted.
- **The git restore itself fails after a failed apply.** (recoverable)
  - Detection: The restore's git call throws inside the failure handler.
  - Response: Report both errors: the conversion failure with its failures, and that the automatic restore failed, naming `git checkout -- .insrc docs` (the protected paths) as the manual undo; keep the progress file so a retry is refused until the tree is clean.
  - User impact: Rare; the user has the exact command to restore the committed state.
- **The client calls repo.convert apply after the repository changed since repo.add's preview.** (recoverable)
  - Detection: The existing plan-changed check in applyConversion.
  - Response: Refused with 'the repository changed since the plan was made: run the preview again', before any write.
  - User impact: The client re-runs the preview and offers again.

**Edge cases**

| Input | Expected |
| :--- | :--- |
| A repository with no .insrc directory at all. | repo.add reports schema 'none', conversion 'not-needed'; the gate admits it; repo.convert apply on it writes only the marker instead of throwing ENOENT. |
| A repository with .insrc/artifacts holding only non-head files (logs, feedback sidecars) and no marker. | Treated as 'none' only when there is no head file; any head makes it 'older'. |
| A repository whose heads are already lifecycle-shaped but has no marker (this Epic's own records copied elsewhere). | 'older' and 'offered' with zero or few changes; apply succeeds and writes the marker, because the before-snapshot reads each head's lifecycle. |
| A flat amendment with status 'applied' and appliedAt. | Converted to an approved head with approval time appliedAt, approver the migration actor, no driftTargeted; readable by the amendment readers. |
| A flat amendment with status 'applied' and only appliedNote. | Converted to approved with the note kept as the approval reason and no approval time invented. |
| A repository already at marker version 2 registered again. | schema 'current', conversion 'not-needed', no preview run; registration is a no-op for conversion. |
| The first head written into a repository with no marker and no heads. | The store writes the version-2 marker with that write, so the repository stays admitted. |

**Invariants to preserve**

- The daemon owns every write: clients reach conversion only through repo.add and repo.convert, and repo.add writes no repository file. [[c12]]
- A repository with workflow record heads and no marker is still refused by the gate until it is converted; only a repository with no heads is admitted unconverted. [[c9]]
- The marker is written last, only after a clean sweep (src/workflow/convert/marker.ts:38-49). [[c9]]
- Legacy amendments converted by s4 are never marked driftTargeted, so Epics approved before s3 keep the legacy hash staleness check. [[c4]]
- Missing approval details of a converted record stay unknown; the converter never invents an approver or time. [[c12]]

## 8. Test strategy

**Test framework:** `node:test with assert/strict, run through tsx (the convention of every file test.locate found in src/workflow/convert/__tests__ and src/daemon/__tests__)`

**Test levels**

- **unit** — The converter fixes and the gate classification in isolation.
  - Subjects: `flatToHead / convertAll with status 'applied' (appliedAt, note only), and an unknown status still refused (src/workflow/convert/__tests__/convert-amendments.test.ts)`, `RepoSchemaGate.read: no marker and no heads reads as current; any head and no marker reads as 1 (src/workflow/artifact-core/__tests__/repo-schema.test.ts)`, `The store writes the version-2 marker with the first head of a repository with neither (src/workflow/artifact-core/__tests__/store-write.test.ts)`, `repo.add's conversion classification: current, none, older-offered, older-failed with failures, preview throwing reported as failed (src/daemon/__tests__/repo-add-conversion.test.ts, new)`
  - Fixtures: `The legacy-repo.ts fixture extended with flat 'applied' amendments`, `A git-initialised temp repository helper (existing in convert tests)`
- **integration** — The full apply path on git-initialised repositories.
  - Subjects: `apply on a repository with no .insrc writes only the marker (src/workflow/convert/__tests__/convert-apply.test.ts)`, `apply on a repository with lifecycle-shaped heads and no marker succeeds (convert-apply.test.ts)`, `apply on a legacy repository with flat 'applied' amendments converts them, and the amendment readers and staleness read them without driftTargeted (convert-amendments.test.ts)`, `apply failing part-way (a step forced to throw after writes) leaves `git status --porcelain` empty under the protected paths, no progress file and no marker, and its error lists the records (convert-apply.test.ts)`, `handleRepoConvert returns { error, failures } for that failure (src/daemon/__tests__/repo-convert.test.ts)`, `After apply, repoSchemaRefusal admits the repository and re-running repo.add reports current/not-needed (src/daemon/__tests__/repo-schema-entry-points.test.ts)`
- **contract** — Clients and daemon agree on the sc5 shape and repo.add stays a no-write call.
  - Subjects: `repo.add audit row unchanged (daemon-store, writes no repository file) and its result includes conversion (src/daemon/__tests__/repo-call-audit.test.ts)`, `VS Code registrar shows the offer and calls repo.convert preview then apply only on the user's Convert (vscode-plugin registrar tests)`, `TUI addRepo surfaces conversion and asks before calling repo.convert (src/cli tests)`, `JetBrains onboarding reads conversion and shows the notice (jetbrains-plugin onboarding tests)`
- **smoke** — The live daemon on a throwaway copy of a real older-format repository.
  - Subjects: `Register a throwaway older repository under ~/work/tmp, see the offer, convert on yes, then call insrc_triage on it successfully; register a throwaway empty repository and call triage without converting`

**Acceptance mapping**

| Criterion | Proving tests |
| :--- | :--- |
| `ac1` | `repo-add-conversion.test.ts: older repository reports schema 'older', conversion 'offered' with changes, and writes no file`, `repo-schema-entry-points.test.ts: after repo.convert apply the gate admits the repository; a repository with no heads is admitted without converting`, `registrar and TUI tests: the offer is shown and Convert calls repo.convert`, `smoke: register, convert on yes, then triage succeeds` |
| `ac2` | `convert-amendments.test.ts: flat 'applied' amendments (with appliedAt, with only a note) convert to approved heads with approver unknown and no driftTargeted, and read back through the amendment readers`, `convert-amendments.test.ts: an unknown status is still a plan problem` |
| `ac3` | `convert-apply.test.ts: a part-way failure leaves the protected paths identical to HEAD, removes convert-progress.json, writes no marker, and the error names each record`, `repo-convert.test.ts: the failed apply returns { error, failures }` |

## 9. Migration

**State before:** repo.add (src/daemon/handler-runtime.ts:360-428) never looks at the record format and returns no conversion status. The gate (src/daemon/repo-schema-guard.ts:27-36 via src/workflow/artifact-core/repo-schema.ts) reads a repository with no marker as version 1, so even a repository with no workflow records is refused by analysis and triage. repo.convert apply (src/workflow/convert/apply.ts:108-144) throws ENOENT on a repository without .insrc/artifacts, fails the sweep on lifecycle-shaped heads without a marker, refuses flat amendments with status 'applied' (src/workflow/convert/amendments.ts:34), and a part-way failure leaves rewritten heads and .insrc/convert-progress.json behind.

**State after:** repo.add returns a `conversion` status (sc5) and writes nothing; clients offer repo.convert for an older repository. A repository with no workflow record heads is admitted, and gets its marker with its first head. repo.convert apply converts empty repositories, lifecycle-shaped repositories without a marker and flat 'applied' amendments, and a part-way failure restores the committed state and names what failed.

**Zero downtime:** yes — **Data rewrite:** no

**Steps**

1. Ship the converter fixes (flat 'applied' amendments, missing .insrc/artifacts, lifecycle-aware before-snapshot) and the failure rollback; no stored record changes until a user converts. — ↩ rollbackable
2. Ship the gate change (no heads reads as current) together with the store writing the marker on a repository's first head, so no repository can gain heads without a marker after this point. — ↩ rollbackable
3. Add the optional `conversion` field to the repo.add result; existing clients ignore it. — ↩ rollbackable
4. Update the VS Code registrar, the TUI add flow and the JetBrains onboarding to read `conversion` and offer repo.convert on the user's yes. — ↩ rollbackable
5. Each user converts an older repository when offered; the conversion is one git-revertible change in that repository and is never run without their yes. — ↩ rollbackable

**Backward compat:** repo.add's request is unchanged and its result only gains an optional field, so older clients keep working and simply show no offer. repo.convert's modes and success shapes are unchanged; its error gains an optional `failures` list. A repository already at marker version 2 behaves exactly as before. Repositories with workflow records and no marker are still refused until converted, as today.

## 10. Alternatives considered

### 10.1 a1: Report and offer at registration; convert only on request — **CHOSEN**

repo.add classifies the record format and returns sc5 with a preview summary, never writing; clients offer the existing repo.convert, which is fixed for empty repos, already-new-format heads and flat 'applied' amendments, and rolls back on failure.

repo.add calls a new read-only classifier after registering: marker version 2 or above -> schema 'current', conversion 'not-needed'; no workflow heads under .insrc/artifacts -> schema 'none', conversion 'not-needed'; otherwise schema 'older' and it runs the existing preview (planConversion), returning conversion 'offered' with the number of changes, or 'failed' with the preview's problems as sc5 failures. repo.add writes nothing, so its audit row stays daemon-store. The schema gate lets a repository with no workflow heads through, and the artifact store writes the version-2 marker when it creates the first head of a repository that has none, so a new repository never needs converting. The TUI's add flow shows the offer and, on the user's yes, calls repo.convert apply; the VS Code registrar shows a notification with a Convert action that does the same. The converter gains three fixes used by every path (repo.convert, repair): flat amendments with status 'applied' convert as approved with their appliedAt (or the note alone) kept and the approver left unknown, never stamped driftTargeted; a repository with no .insrc/artifacts is an empty conversion; a head that already carries a lifecycle is read from it for the before-snapshot, so the sweep stops reporting 'approved, it was pending'. An apply that fails after it began writing restores the protected paths to the committed state with git (the apply already requires a clean tree there), removes its progress file and reports the failure with what could not be converted.

### 10.2 a2: Convert automatically at registration when the preview is clean

repo.add runs the preview and, when it lists no problems and the tree is clean, applies the conversion itself before returning sc5 'converted'; otherwise it reports 'offered' or 'failed'.

As a1 for classification, the converter fixes and the rollback, but for schema 'older' repo.add goes on from a clean preview to repo.convert's apply path in the daemon and reports 'converted' with the marker written, or 'failed' with what could not be converted after rolling back. A preview with problems, a dirty tree or a non-git repository is reported 'offered' or 'failed' without writing. repo.add's audit row becomes modifying, and its repo-gate tests change accordingly. Clients need no new action for the clean case; they show the sc5 result.

**Rejected because:** Meets the criteria but makes every automatic registration a file-modifying call; k4 is only partial.

### 10.3 a3: The caller chooses: offer by default, convert when asked

repo.add takes an optional conversion: 'offer' | 'auto' (default 'offer'); the TUI asks the user at add time and passes 'auto', automatic registrations get the offer.

As a1, plus an optional repo.add parameter. With 'auto' (only sent by a client that asked the user), a clean preview is applied inside repo.add as in a2 and reported 'converted'; with 'offer' or no parameter, repo.add behaves as a1. The VS Code registrar sends no parameter and shows a Convert action; the TUI asks before adding and passes 'auto' on yes. repo.add's audit row becomes modifying because one of its modes writes.

**Rejected because:** As safe as a1 but adds a duplicate conversion route for no user-visible gain: the TUI asking and then calling repo.convert gives the same one-step experience.

## 11. References

- **[[c1]]** `analyze-bundle` `s1.analyzeBundles[0]: conversion flow and refusals (src/workflow/convert)`
- **[[c2]]** `analyze-bundle` `s1.analyzeBundles[1]: repo.add and the schema gate`
- **[[c3]]** `step-output` `s1.analyzeBundles[2]: reproduced conversion failures on scratch repositories`
- **[[c4]]** `prior-artifact` `DEF-e1bfe4a4e63b6e95 capability c4 (approval and staleness)`
- **[[c5]]** `prior-artifact` `HLD-e1bfe4a4e63b6e95 sc5 Registration conversion status`
- **[[c6]]** `doc` `https://github.com/insors-ai/insrc/issues/608`
- **[[c7]]** `step-output` `s3: alternatives judgment, winner a1`
- **[[c9]]** `prior-artifact` `DEF-e1bfe4a4e63b6e95 capability c9 (repository schema conversion)`
- **[[c12]]** `prior-artifact` `DEF-e1bfe4a4e63b6e95 capability c12 (daemon-owned storage, accuracy first)`
