<!-- insrc:artifact LLD-e1bfe4a4e63b6e95-s5 -->

# LLD: STORY-e1bfe4a4e63b6e95-s5 — Keep in-progress workflow and analysis runs across a daemon restart

## Summary

**Epic:** `close-workflow-lifecycle-approval-gaps`
**HLD base run:** `wf-1797921684890-qs7qhd`
**HLD effective hash:** `a43a397fc83e...`

A workflow stage or an analysis that is part-way through now survives a daemon restart: the next turn sent with the same continuation token carries on where it stopped. The daemon writes each in-progress run to a small file under ~/.insrc/step-state before it hands back the token, and reads those files back when it starts. A token whose run has finished, or that went unused past the existing one-hour limit, now gets a plain answer saying so, instead of a message blaming a restart.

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

**Stories covered:** `s1`, `s2`, `s3`, `s4`

None of s1-s4 changed the step-state store, its three loaders, the workflow/analyze state codecs or the shutdown path. s1 (end/defer/resume) and s2 (override reason, check-in, revise) added daemon calls and MCP tools that are single-shot, not multi-turn, so they hold no step state. s3 added BUILD designDeviations to the build-step validate phase; the build step is not a step-state kind. s4 changed repo.add, repo.convert and the repo-schema gate; a repo-schema refusal happens before a workflow step mints state. s2 and s3 edited src/daemon/handler-runtime.ts, src/daemon/repo-call-audit.ts and docs/daemon.md, which s5 must keep working but does not need to change unless it adds a daemon call (it does not). The s4 lesson applies: a test fixture under ~/.insrc must never be touched, so the durable directory must be injectable and default off in tests.

**Sources:**
- .insrc/artifacts/BUILD-e1bfe4a4e63b6e95-s1.json
- .insrc/artifacts/BUILD-e1bfe4a4e63b6e95-s2.json
- .insrc/artifacts/BUILD-e1bfe4a4e63b6e95-s3.json
- .insrc/artifacts/BUILD-e1bfe4a4e63b6e95-s4.json

## 2. HLD context

> See **HLD-e1bfe4a4e63b6e95** § 2. Framework summary

**Rollout phase:** Phase C — older-format repositories and durable step state
**Owns:** `sc6` (Durable step-state entry)

**Adjacent scope (owned by other stories — do NOT implement here):**
- `s1`: The MCP tool's argument validation and description text, the new handler module, its audit and thread-routing rows, and the rewrite of the insrc_workflow_step tool description so it names only insrc_workflow_approve and supported tools. Closing the four named ISSUE records with the new tool, each on the user's confirmation, is the story's last step. — owns `sc1`, `sc2`
- `s2`: The review-pane rendering of the blocked state and the override control in the VS Code and JetBrains clients, the widened file set the approve follow-on commits, and how the supported revision path reuses the correction tool's draft-return behaviour. — owns `sc3`
- `s3`: How a later approved change determines which earlier records it contradicts, where the flag is shown, and the acknowledgement flow, which applies the existing ack-stale operation only on the user's confirmation. — owns `sc4`
- `s4`: Older-format detection during repo.add, the converter extension for flat legacy amendments, and leaving original records intact when conversion fails part-way. — owns `sc5`
- `s6`: Private implementation of s6: Note a changed or retired definition constraint or criterion
- `s7`: Private implementation of s7: Judge a Task on its own work, not the Story's later approval

## 3. Contract details

**Surface level:** internal

### 3.1 `LocalStepStateStore`

```typescript
class LocalStepStateStore implements SharedStepStateStore { constructor(now?: () => number, _assertOwner?: (owner: string) => void, durableDir?: string | undefined) }
```

**Parameters:**
- `now: () => number` _(optional)_ — Clock, as today (tests inject a fake).
- `_assertOwner: (owner: string) => void` _(optional)_ — Unchanged.
- `durableDir: string | undefined` _(optional)_ — Directory holding one subdirectory per kind with one file per entry. Undefined keeps today's memory-only store (the default for every test and for ThreadServices' default); the daemon passes PATHS.stepState.

**Returns:** `LocalStepStateStore` — When durableDir is set, the constructor has synchronously loaded every readable entry file into the in-memory maps (active entries) and the miss records (finished and expired), applying the TTL to entries that aged out while the daemon was down.

**Errors:**
- `none thrown` when An unreadable, unparsable or wrong-format file is skipped and logged with its path; a missing directory is created on first write.

**Preconditions:**
- Only the daemon's main thread constructs a durable store (one daemon per ~/.insrc is enforced by the run-files guard).

**Postconditions:**
- A token returned by mint/update before the restart resolves by read/take after it, unless it finished, expired or was evicted.

### 3.2 `SharedStepStateStore.mint`

```typescript
mint<P>(kind: StepKind, payload: P): Promise<string>
```

**Parameters:**
- `kind: StepKind` — Unchanged.
- `payload: P` — Unchanged.

**Returns:** `Promise<string>` — The new token, returned only after its entry file has been written by temp file, fsync and rename (durable store), so a token a client holds always has a file behind it.

**Errors:**
- `ConnectionExecutionError('unsupported-temporary')` when Unchanged: a session-memory execution never reaches the shared store.
- `Error('step-state capacity exceeded')` when Unchanged.

**Preconditions:**
- Unchanged LRU (100 per kind) and TTL sweep run first; a swept entry becomes an expired miss record, an LRU-evicted one is removed with its file.

**Postconditions:**
- When the payload is not JSON-safe (a Map, Set, Date, function, bigint, undefined in an array, non-finite number or cycle), it is held in memory only and a warning names the kind and the first offending path; when the file write fails, the entry stays in memory and the error is logged. In both cases the run works until the daemon restarts.

### 3.3 `SharedStepStateStore.update`

```typescript
update<P>(kind: StepKind, token: string | undefined, payload: P): Promise<string>
```

**Parameters:**
- `kind: StepKind` — Unchanged.
- `token: string | undefined` _(optional)_ — The superseded token, as today.
- `payload: P` — Unchanged.

**Returns:** `Promise<string>` — The next token. Its file (which names the token it supersedes) is renamed into place before the old token's file is deleted, so a crash between the two leaves the old turn resumable and reload drops whichever entry a newer one supersedes.

**Errors:**
- `as mint` when As mint.

**Postconditions:**
- Exactly one live entry per run after reload.

### 3.4 `SharedStepStateStore.read`

```typescript
read<P>(kind: StepKind, token: string): Promise<StepStateEntry<P> | StepLookupMiss | undefined>
```

**Parameters:**
- `kind: StepKind` — Unchanged.
- `token: string` — Unchanged.

**Returns:** `Promise<StepStateEntry<P> | StepLookupMiss | undefined>` — The entry (touchedAt refreshed in memory; the file's touchedAt rewritten at most once a minute per token); a StepLookupMiss { error: 'step-finished' } or { error: 'step-expired', touchedAt } when the token's run finished or aged out; undefined when the token was never issued by this daemon's store, was superseded by a later turn, was evicted, or its miss record was pruned.

**Errors:**
- `ConnectionExecutionError('unsupported-temporary')` when Unchanged.

**Postconditions:**
- Reading never changes a miss record.

### 3.5 `SharedStepStateStore.take`

```typescript
take<P>(kind: StepKind, token: string): Promise<StepStateEntry<P> | StepLookupMiss | undefined>
```

**Parameters:**
- `kind: StepKind` — Unchanged.
- `token: string` — Unchanged.

**Returns:** `Promise<StepStateEntry<P> | StepLookupMiss | undefined>` — As today the first call returns the entry and consumes it (single use), and the entry's file is rewritten as finished; any later call returns { error: 'step-finished' }. An entry past the TTL returns { error: 'step-expired' }.

**Errors:**
- `ConnectionExecutionError('unsupported-temporary')` when Unchanged.

**Postconditions:**
- The lookup-and-consume stays one synchronous step in memory, so a race still yields the entry once.

### 3.6 `SharedStepStateStore.release`

```typescript
release(kind: StepKind, token: string): Promise<void>
```

**Parameters:**
- `kind: StepKind` — Unchanged.
- `token: string` — Unchanged.

**Returns:** `Promise<void>` — The entry leaves the live map and becomes a finished miss record; its file is rewritten as a DurableStepEntry with status 'finished' and no payload.

**Postconditions:**
- A later read of the token returns { error: 'step-finished' }.

### 3.7 `loadState`

```typescript
loadState(token: string): Promise<WorkflowStepStatePayload> (workflow); loadState(token: string, execution?: ConnectionExecutionContext): Promise<StepStatePayload> (analyze); loadState(token: string): Promise<StatePayload> (security-review)
```

**Parameters:**
- `token: string` — Unchanged.

**Returns:** `the kind's payload` — Unchanged on a hit, after a check that the stored payload's version equals the kind's STATE_VERSION (workflow, analyze).

**Errors:**
- `StateTokenNotFound (workflow, analyze) / Error (security-review)` when On a miss, the message says plainly which case it is and never mentions a restart: 'finished' (the run already completed, or a confirm_wait token was already used), 'expired' (unused for an hour since <touchedAt>), or 'not known to this daemon' (never issued here, superseded by a later turn, or removed because more than 100 newer runs were held). Each ends with how to start again.
- `WorkflowStateDecodeError('wrong-version') / StepStateDecodeError('wrong-version')` when The stored payload was saved by a different insrc version; the message says the run cannot continue and to start again with phase='start'.

**Postconditions:**
- A payload of another version is never used.

### 3.8 `decodeState`

```typescript
decodeState(token: string, execution?: ConnectionExecutionContext): Promise<StepStatePayload> (analyze)
```

**Parameters:**
- `token: string` — Unchanged.

**Returns:** `Promise<StepStatePayload>` — Unchanged on a hit.

**Errors:**
- `StepStateDecodeError('not-found')` when A miss now uses a new 'not-found' code (as workflow's decodeState already does) instead of 'malformed', with the loader's plain message.

## 4. Data model changes

### 4.1 `DurableStepEntry (sc6) and its file envelope` — new

One file per token at <PATHS.stepState>/<kind>/<token>.json: { format: 1, entry: DurableStepEntry, supersedes?: string }. entry = { kind, token, touchedAt: ISO string, status: 'active' | 'finished', payload }. status 'finished' has payload null. An 'active' entry whose touchedAt is older than the kind's TTL when it is swept or loaded is rewritten with payload null and read back as { error: 'step-expired', touchedAt }. Miss records (finished, expired) are kept 7 days and at most 1,000 per kind, then deleted on start-up and on each sweep. An LRU-evicted entry's file is deleted. Written by temp file in the same directory, fsync, rename; tokens are URL-safe base64 so they are safe file names.

```
+ PATHS.stepState/<kind>/<token>.json  { format: 1, entry: { kind, token, touchedAt, status, payload }, supersedes? }
```

**Call sites:**
- `src/daemon/threads/step-state.ts`

### 4.2 `PATHS.stepState` — field-add

join(INSRC_DIR, 'step-state') in the paths layout. Only the daemon's main thread uses it.

**Call sites:**
- `src/shared/paths.ts`
- `src/daemon/main.ts:292`

### 4.3 `StepLookupMiss (sc6) on read/take` — field-modify

read and take widen their result from StepStateEntry<P> | undefined to StepStateEntry<P> | StepLookupMiss | undefined. The in-memory store keeps the miss records too, so a finished or expired token is reported plainly with or without a restart. The hub passes the value through unchanged (structured clone).

**Call sites:**
- `src/daemon/threads/step-state.ts`
- `src/daemon/steps/analyze-step/state-store.ts:151-163`
- `src/daemon/steps/workflow-step/state-store.ts:38-47`
- `src/workflow/security-review/handle-security-review-step.ts:221-231`

### 4.4 `Step payload version on load` — invariant-change

Workflow and analyze payloads are version-checked when loaded, not only when encoded, because a payload can now outlive the process that wrote it.

**Call sites:**
- `src/daemon/steps/workflow-step/state.ts:109`
- `src/daemon/steps/analyze-step/state.ts:160-185`

## 5. Diagrams

- [Sequence diagram](./sequence-diagram.html)

## 6. Interaction with shared contracts

| Contract | Role | How |
| :--- | :--- | :--- |
| `sc6` | implements | DurableStepEntry is the 'entry' of each file under PATHS.stepState; StepLookupMiss is what read and take return for a finished or expired token. The token stays the existing opaque value, and the 100-entry LRU and 1-hour idle TTL are unchanged. |

## 7. Error paths

**Error cases**

- **The daemon is killed (SIGKILL, crash, power loss) while an entry file is being written.** (recoverable)
  - Detection: The write goes to a temp file in the same kind directory and is renamed over the token's file only after fsync; on reload, leftover temp files (name prefix '.tmp-') are recognised by name.
  - Response: Leftover temp files are deleted at start-up; the token's previous file, if any, is intact and loaded. A mint whose rename never happened never returned its token, so no client holds it.
  - User impact: The client retries the turn with the token it already holds, which still resolves; nothing is lost.
- **The daemon dies between update's rename of the new entry and the delete of the superseded one.** (recoverable)
  - Detection: At reload both files are present and the new file's envelope names the old token in 'supersedes'.
  - Response: Reload keeps the newer entry, deletes the superseded file and does not record a miss for it.
  - User impact: The newest token continues; the superseded one reads as 'not known', as it does today after a turn.
- **An entry file cannot be written (disk full, permission denied, read-only home).** (recoverable)
  - Detection: The temp write, fsync or rename rejects.
  - Response: The entry stays in the in-memory map, the token is returned, and an error is logged with the kind, token and errno; the next write for the run tries the file again.
  - User impact: The run continues normally in this daemon; only resuming it after a restart is lost, which the log names.
- **A payload is not JSON-safe (a Map, Set, Date, function, bigint, undefined inside an array, non-finite number or a cycle somewhere in preparedBlob, executor or stepOutputs).** (recoverable)
  - Detection: A walker checks the payload before the write and reports the first offending path.
  - Response: The entry is kept in memory only, no file is written, and a warning names the kind and the path, so a silent lossy JSON round trip can never happen.
  - User impact: Same as a failed write: the run continues until a restart, and the log says why it would not survive one.
- **An entry file on disk is unreadable, not valid JSON, has an unknown format number, or its kind or token disagrees with its path.** (terminal)
  - Detection: Reload parses each file and checks format === 1, entry.kind equals the directory, entry.token equals the file name and status is 'active' or 'finished'.
  - Response: The file is skipped and left in place, and a warning names its path; it is never loaded as an entry.
  - User impact: That one token reads as 'not known'; every other run resumes.
- **A stored workflow or analyze payload was written by a different insrc version.** (terminal)
  - Detection: The kind's loader compares payload.version with its STATE_VERSION after a hit.
  - Response: WorkflowStateDecodeError / StepStateDecodeError 'wrong-version' saying the run was saved by another insrc version and cannot continue, and to start the stage again with phase='start'.
  - User impact: The user restarts that stage instead of receiving a misread run.

**Edge cases**

| Input | Expected |
| :--- | :--- |
| A token for a run that reached done (released) is sent again, before or after a restart. | The loader says the run already finished and to start a new one with phase='start'; no mention of a restart. |
| A token left unused for more than an hour, then swept (or found aged out at reload), is sent again. | The loader says the run expired after an hour unused, last used at <touchedAt>. |
| A token whose run was released, sent again after the miss record's 7-day retention. | 'not known to this daemon' with the three honest causes; no mention of a restart. |
| A security-review confirm_wait token used a second time, before or after a restart. | take returns step-finished and the message says the token was already used. |
| An entry that is active at shutdown and whose touchedAt passes the TTL while the daemon is down. | Reload rewrites it as expired (payload dropped); the token reads as expired. |
| The 101st live entry of a kind evicts the least recently touched one. | Its file is deleted and it reads as 'not known', whose message names eviction as a possible cause; no miss record is kept (eviction is not the TTL). |
| A session-memory (temporary connection) analysis. | Unchanged: it stays in the analyze private map, never reaches the shared store, and is not resumable after a restart. |
| Tests and any ThreadServices built without a durable directory. | The store is memory-only exactly as today and never touches ~/.insrc. |
| ~/.insrc/step-state does not exist at start-up. | Reload finds nothing; the directory and kind subdirectories are created on the first write. |
| A read refreshes touchedAt and the daemon is killed within the same minute. | The file's touchedAt may be up to one minute older than the last read; with the one-hour TTL this can shorten the run's remaining life by at most a minute. |

**Invariants to preserve**

- Tokens keep their current opaque format and the existing per-kind rules: rotate-token on update, a 100-entry LRU and a one-hour idle TTL swept on every mint, a read that refreshes touchedAt, and take as a single-use read-and-delete whose lookup-and-consume is one synchronous step. [[c10]]
- A session-memory execution never reaches the shared store: assertNoSessionPersistence still guards every op, so a temporary connection's data never lands in a durable sink. [[c10]]
- Workers reach step state only through the hub; only the daemon's main thread reads or writes ~/.insrc/step-state (the daemon owns all storage). [[c12]]
- listLocal keeps returning only live, unexpired entries, most recently touched first, without sweeping (the team gate and park-offer depend on it). [[c10]]

## 8. Test strategy

**Test framework:** `node:test via tsx (npx tsx --test), as src/daemon/threads/__tests__/step-state.test.ts uses`

**Test levels**

- **unit** — The durable LocalStepStateStore on a temporary directory: write path, reload, crash leftovers, misses, pruning, JSON safety, and that the memory-only default is unchanged.
  - Subjects: `src/daemon/threads/step-state.ts`
  - Fixtures: `A fresh temporary directory per test (never ~/.insrc)`, `An injected clock to age entries past the TTL and miss records past 7 days`
- **unit** — Each kind's loader: plain finished / expired / not-known messages with no restart claim, the version check on load, analyze decodeState's new 'not-found' code, security-review's already-used message.
  - Subjects: `src/daemon/steps/workflow-step/state-store.ts`, `src/daemon/steps/workflow-step/state.ts`, `src/daemon/steps/analyze-step/state-store.ts`, `src/daemon/steps/analyze-step/state.ts`, `src/workflow/security-review/handle-security-review-step.ts`
  - Fixtures: `A durable store installed with installStepStateStore over a temporary directory`
- **integration** — A restart in-process: drive real workflow and analyze turns, drop the store, build a new durable store over the same directory, and continue with the same token; also that the real payloads of all three kinds pass the JSON-safety check.
  - Subjects: `src/daemon/steps/workflow-step/state-store.ts`, `src/daemon/steps/analyze-step/state-store.ts`, `src/daemon/threads/step-state.ts`
  - Fixtures: `The existing workflow and analyze step test fixtures (stub workflow, analyze-step state fixtures)`
- **smoke** — Live: on the installed daemon, start a workflow stage and an analysis, restart the daemon with daemon-ctl.sh, then continue both with their tokens; replay a finished token.
  - Subjects: `installed daemon`
  - Fixtures: `A throwaway repository under ~/work/tmp registered for the check`

**Acceptance mapping**

| Criterion | Proving tests |
| :--- | :--- |
| `ac1` | `step-state-durable.test.ts: a workflow-kind entry minted and updated by one store is read with the same token by a new store over the same directory (payload and RunEntryMeta intact)`, `workflow-step-restart.test.ts: a stub workflow run part-way through continues with the same token after the store is rebuilt over the same directory`, `smoke: a workflow stage continues after daemon-ctl.sh restart` |
| `ac2` | `step-state-durable.test.ts: an analyze-kind entry survives a rebuilt store; a session-memory analysis never writes a file`, `analyze-step-restart.test.ts: an analysis part-way through (after plan) continues with the same token after the store is rebuilt`, `smoke: an analysis continues after daemon-ctl.sh restart` |
| `ac3` | `step-state-durable.test.ts: release then read returns step-finished, a swept entry returns step-expired with touchedAt, before and after a rebuild; an entry aged past the TTL while 'down' loads as expired`, `step-lookup-messages.test.ts: each kind's loader message for finished, expired and not-known names that case and does not contain 'restart'`, `step-lookup-messages.test.ts: security-review take used twice reports already used`, `smoke: replaying a finished workflow token reports it finished` |

## 9. Migration

**State before:** Per the s1 bundle on src/daemon/threads/step-state.ts: LocalStepStateStore holds every analyze, workflow and security-review entry in an in-memory Map on the main thread (ThreadServices' default, src/daemon/threads/main-services.ts:168), so a daemon restart loses every in-progress run. read/take return StepStateEntry | undefined, a released token is indistinguishable from an unknown one, and each kind's loader (src/daemon/steps/workflow-step/state-store.ts:38-47, src/daemon/steps/analyze-step/state-store.ts:151-163, src/workflow/security-review/handle-security-review-step.ts:221-231) reports a miss as 'the insrc daemon was restarted'. Payload versions are checked only on encode.

**State after:** The daemon builds its LocalStepStateStore over ~/.insrc/step-state; each shared-store entry is a file written before its token is returned and reloaded at start. read/take return StepStateEntry | StepLookupMiss | undefined; loaders report finished, expired or not-known plainly and check the payload version on load. Tests and any store built without a directory behave exactly as before.

**Zero downtime:** yes — **Data rewrite:** no

**Steps**

1. Add PATHS.stepState and the optional durableDir to LocalStepStateStore, with the file write path, reload and miss records; the default (no directory) stays memory-only. — ↩ rollbackable
2. Widen read/take to return StepLookupMiss, keep miss records in memory, and update the three loaders' messages and the analyze decodeState code; add the version check on load. — ↩ rollbackable
3. Have src/daemon/main.ts build ThreadServices with a durable LocalStepStateStore over PATHS.stepState. No existing data needs rewriting: the directory starts empty, and tokens issued by the daemon being replaced were in memory and are lost by that one restart, as today. — ↩ rollbackable
4. Rollback: an older daemon ignores ~/.insrc/step-state; the directory can be deleted by hand at any time without affecting anything but in-progress runs. — ↩ rollbackable

**Backward compat:** No IPC call, MCP tool shape or token format changes. read/take are internal to the daemon (main thread and its own workers through the hub) and every caller is updated in the same change. The first restart onto this version still loses runs held by the previous daemon's memory; every restart after that keeps them.

## 10. Alternatives considered

### 10.1 a1: One JSON file per entry behind LocalStepStateStore — **CHOSEN**

LocalStepStateStore gains an optional durable directory; every mint/update/release/take writes or removes one file per token by write-then-rename before the call returns, and the constructor reloads the directory.

Add an optional `durableDir` to LocalStepStateStore (default undefined = today's memory-only store, which every test keeps). The daemon (src/daemon/main.ts / ThreadServices) passes PATHS.stepState = ~/.insrc/step-state. Layout: <dir>/<kind>/<token>.json holding a DurableStepEntry (sc6: kind, token, touchedAt ISO, status 'active', payload). mint/update write the new token's file by temp-file + fsync + rename before resolving, then (update) delete the old token's file; release/take replace the entry with a small tombstone file (status 'finished', no payload); a TTL sweep or LRU eviction replaces it with an expired tombstone. A read updates touchedAt in memory and rewrites the file lazily (at most once a minute per token) so reads stay cheap. The constructor reads the directory synchronously, loading active entries into the in-memory maps and tombstones into a bounded per-kind tombstone map (1,000 newest, 7 days). The hub handlers and HubStepStateStore are unchanged; the kinds' loaders gain the plain finished/expired messages and a payload-version check. Payloads are checked JSON-safe before writing; a payload that is not stays memory-only with a warning.

### 10.2 a2: An LMDB sub-database in the existing graph.lmdb environment

Store DurableStepEntry records in a new LMDB sub-database, keyed by kind+token, written in a transaction per operation.

Open a `step-state` named database in the daemon's existing LMDB environment (PATHS.lmdb). mint/update/release/take each run one write transaction (put new, delete old, put tombstone). Reload iterates the sub-database at start. The LocalStepStateStore keeps its in-memory maps as a cache over LMDB. Same loader message and version-check changes as a1.

**Rejected because:** Atomic updates, but couples workflow and analysis turns to graph-store health and needs a second access path into the guarded LMDB environment (ac1/ac2 partial).

### 10.3 a3: Append-only journal per kind with compaction

Append every mint/update/release/expiry as a JSON line to <dir>/<kind>.jsonl and replay it on start, compacting when it grows.

Each op appends one line (op, token, touchedAt, payload when minting) with fsync; start-up replays the journal into the in-memory maps and tombstones; a compaction rewrites the journal from the live state (temp + rename) when it passes a size threshold. Same loader changes as a1.

**Rejected because:** Meets the criteria but writes the whole payload per turn into an ever-growing journal and adds compaction and torn-line recovery (k4 partial).

## 11. References

- **[[c1]]** `step-output` `s1 LldContext (analyze bundles + epicImpact)`
- **[[c2]]** `analyze-bundle` `insrc_analyze_step how-does-it-work bundle on the shared step-state store (file scope)`
- **[[c3]]** `step-output` `s2 alternatives, s3 judgment (winner a1)`
- **[[c4]]** `step-output` `s4 contract detail`
- **[[c5]]** `step-output` `s5 error paths`
- **[[c6]]** `step-output` `s6 test strategy, s7 migration, s8 checklist`
- **[[c7]]** `prior-artifact` `HLD-e1bfe4a4e63b6e95 sc6 Durable step-state entry`
- **[[c8]]** `code` `src/daemon/threads/step-state.ts`
- **[[c10]]** `prior-artifact` `DEF-e1bfe4a4e63b6e95 existing capability c10 (multi-turn step state)`
- **[[c12]]** `prior-artifact` `DEF-e1bfe4a4e63b6e95 existing capability c12 (daemon-owned storage)`
