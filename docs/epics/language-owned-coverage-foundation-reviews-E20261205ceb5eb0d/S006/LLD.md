<!-- insrc:artifact LLD-ceb5eb0d010941f0-s6 -->

# LLD: STORY-ceb5eb0d010941f0-s6 — Fail the review when coverage is missing

## Summary

**Epic:** `language-owned-coverage-foundation-reviews`
**HLD base run:** `wf-1796474811055-9c4l91`
**HLD effective hash:** `71d88bcb48bb...`
**Tracker:** [insors-ai/insrc#538](https://github.com/insors-ai/insrc/issues/538)

This Story decides whether a review's coverage is complete or stops with named reasons, and builds the Review settings screens in VS Code (an editor panel) and the terminal UI, with the one queue that runs Generate again and language set-ups one at a time under a time limit. The daemon does the grouping, cleanup listing and run bookkeeping, so both clients only draw one screen model. While REVIEW_ENABLED is off, the screens show only pattern approvals, undo, clean up and Generate again; the review-only settings are hidden.

## Contents

1. [HLD context](#1-hld-context)
2. [Contract details](#2-contract-details)
3. [Data model changes](#3-data-model-changes)
4. [Diagrams](#4-diagrams)
5. [Interaction with shared contracts](#5-interaction-with-shared-contracts)
6. [Error paths](#6-error-paths)
7. [Test strategy](#7-test-strategy)
8. [Migration](#8-migration)
9. [Alternatives considered](#9-alternatives-considered)
10. [UX](#10-ux)
11. [References](#11-references)
12. [Open questions](#12-open-questions)

## 1. HLD context

> See **HLD-ceb5eb0d010941f0** § 2. Framework summary

**Rollout phase:** Phase D: report, failure and settings surface
**Owns:** `sc9` (Stop decision)
**Consumes:** `sc1` (Language unit and handlers), `sc2` (Coverage ledger vocabulary), `sc4` (Per-repository review settings), `sc5` (Tooling permission gate), `sc6` (Pattern settlement), `sc7` (Gathering and file accounting), `sc8` (Coverage report)

**Adjacent scope (owned by other stories — do NOT implement here):**
- `s1`: Reworking the existing module and its draft test units to the handler contract, including removal of the shared marker catalogue and any shared file-name rule; the description schema and its checker; the registry's refusal messages; the shipped list of units; the schema-version rule; the semver, Go module and custom orderings; how the review settings record is stored under the repository's own entry in the daemon's settings file, validated on read and written on the existing serialised writer queue with a new typed writer beside the flat key writer. — owns `sc1`, `sc2`, `sc3`, `sc4`
- `s2`: The private copy tooling runs in and its record of copied bytes, the Linux sandbox, the macOS sandbox, the Windows Subsystem for Linux 2 protections, the hiding of home folders, other disks and shares, the recorded list of proven platforms and how each platform is proven on a real machine before it is recorded, cancellation and the guidance for enabling permission. — owns `sc5`
- `s3`: Running machine tools from outside the repository and reading pinned versions; the model service behind PatternModel and which model role it uses; the check that each generated pattern is a valid, bounded pattern; the comparison of default and generated matches and the hold; when new patterns are generated; and the trial of generation against a real model that must succeed before generated patterns are relied on, with the design reworked if it fails. — owns `sc6`
- `s4`: How the walk visits a root; how the .gitignore and committed-file rules, the source-control folders, the per-project never-entered folders and the link rules are applied and recorded; how projects found only by generated patterns are settled before they are checked; how approved not-source patterns are matched; how a handler is guarded, bounded in time, abandoned and cancelled. — owns `sc7`
- `s5`: The rules that put each entry under exactly one heading, heading wording, the per-host tally, the naming of skipped content and generated patterns, the all-covered line, the rendered text and its escaping. — owns `sc8`
- `s7`: The advisory service and batching, the source-to-outcome rules including private name patterns and how an undeclared registry is explained, matching a version against a range with the language's comparer, retry, timeout and cancellation. — owns `sc10`
- `s8`: How the commit's objects are written without a checkout; how links, submodules and large-file pointers are materialised or recorded as unavailable; how named files are checked and copied; how left-out content is listed; where the folder lives and how abandoned ones are removed; keeping the registered repository's path on the copy so that repository's settings apply; keeping the freshness pause for named files; the translation of the analyze tools' paths and the confirmation of findings against the snapshot's files. — owns `sc11`
- `s9`: The order of the audit; how each advisory outcome and each left-out path becomes a ledger entry; changing the review rounds and report to run on the snapshot and take a complete audit; the failed answer and the record kept in the repository; cancellation through the step; and removing the handler's call to the previous collector, with no flag. The previous collector stays in the repository unused by the review. — owns `sc12`
- `s10`: The case list and example layout with its required cases, how a missing tool, model or service makes a case skipped, the rule that completeness needs every case passed, the check that no credential reaches a generation prompt, the stand-in advisory transport and the report language epics attach to their approvals. — owns `sc13`
- `s11`: Switching the build gate, package tool and analyzer to the registry after TypeScript support is fully built: asking the tool's version in the repository and using that version's listed commands, running each language's typecheck and tests where languages share a folder, per-language command settings that override them, keeping explicitly set commands, the package tool's error for an unsupported language, the analyzer's unknown test status, and the tests that pin today's behaviour until the switch.
- `s12`: Private implementation of s12: Security bootstrap on repository registration

## 2. Contract details

**Surface level:** public

### 2.1 `StopEvaluatorFactory.create`

```typescript
create(): StopEvaluator
```

**Returns:** `StopEvaluator` — An evaluator that holds no state.

**Postconditions:**
- Never throws.
- Two evaluators given the same ledger give equal decisions.
- The evaluator reads no clock, file, network, setting, flag or model.

### 2.2 `StopEvaluator.evaluate`

```typescript
evaluate(ledger: CoverageLedger): CoverageDecision
```

**Parameters:**
- `ledger: CoverageLedger` — The coverage ledger of one audit.

**Returns:** `CoverageDecision` — 'complete' with the limits when no entry is in a failing state; otherwise 'stopped' with one StopReason for every entry in the state unaccounted, held, unavailable, refused or failed.

**Errors:**
- `CoverageLedgerError` when The entries are not a list, an entry is not an object, an entry's state is none of the nine sc2 states, a failing-state entry has the cause 'declared-limit' or a cause outside sc2, a not-checked entry has another cause, or the ledger holds no entry at all. The error names the position and what it found.

**Preconditions:**
- The ledger is the complete result of an audit.

**Postconditions:**
- Each failing entry gives exactly one StopReason, ordered by path, then subject, then language id with none first, in UTF-16 order.
- A StopReason carries the entry's cause, subject and path, a fixed 'missing' sentence for the cause followed by the entry's detail, the entry's toResolve text (or a fixed sentence when it is blank) and the remedies fixed for that cause.
- A held entry with a language id gets an approve-patterns remedy naming that language. An unaccounted entry with the cause patterns-held gets one for each language that has a held entry at a folder containing its path, in language id order, and none when there is no such entry.
- Every not-checked entry is a limit; skipped, in-repository and audited entries are neither a limit nor a stop. A file skipped because its drop was approved is therefore not a stop.
- The decision is 'complete' exactly when there is no StopReason, and no setting, flag or argument changes that; REVIEW_ENABLED is not read here.

### 2.3 `repo.reviewSettings.get`

```typescript
(params: { repo: string }) => Promise<{ ok: true; screen: ReviewSettingsScreen } | RpcRefusal>
```

**Parameters:**
- `repo: string` — The absolute path of the registered repository chosen in the screen's dropdown.

**Returns:** `{ ok: true; screen: ReviewSettingsScreen } | RpcRefusal` — The one screen model: the settings with their headings, the pending and approved files grouped into pattern rows, and each language's run and set-up status, or the unreadable detail.

**Errors:**
- `repo-not-registered` when The path is not a registered repository.
- `invalid-request` when The parameters are not an object holding a string repo.

**Preconditions:**
- Called over the daemon's IPC from a client a person operates; no MCP tool exposes it.
- The client filled its dropdown from the daemon's existing repo.list.

**Postconditions:**
- Changes nothing and runs no tool.
- With REVIEW_ENABLED false, reviewOnly is null: the tooling permission, mirrors, private name patterns and not-source patterns are not sent. With it true, reviewOnly holds all four.
- Pending, approved and languages are the same whatever the flag.
- Pending lists, per language, every path not approved that is left over by a stored version whose tool version is in use. A version is not in use when the language record holds inUseKeys and does not list its key; with no list every version counts as in use.
- Pending files are grouped into rows of one tool version, pattern group and default pattern line. Within a version a file is listed once, under the first of the descriptor's groups that drops it, and under the last default line of that group, not starting with '!', that matches it; a file no line matches is in a row with no pattern.
- A pending file whose approval was undone carries undoneAt, taken from the language record.
- Approved lists, per language, every approved path with its time, grouped by group and default pattern line the same way, whether or not a stored version still drops it or the file still exists.
- Languages lists every registered language and every language with a stored record, with the latest regeneration run held in memory; setup 'waiting' or 'running' when the queue holds a job for the repository and language and no regeneration run of its own is waiting or running; and the set-up failure when the record's failure count is three or more at the descriptor's current bootstrapVersion.
- Languages are ordered by id and files by path. Nothing is cut short.
- A record the strict reader refuses is returned as unreadable, never as an empty record.

### 2.4 `repo.reviewSettings.apply`

```typescript
(params: { repo: string; change: ScreenChange }) => Promise<{ ok: true; screen: ReviewSettingsScreen } | RpcRefusal>
```

**Parameters:**
- `repo: string` — The repository of the screen the change was made from.
- `change: ScreenChange` — One change a person makes: set-tooling-permission, set-provenance, set-not-source, approve-patterns, undo-approval or clean-up. The two list saves carry basedOn, the value the person edited from.

**Returns:** `{ ok: true; screen: ReviewSettingsScreen } | RpcRefusal` — The screen as it is after the change.

**Errors:**
- `repo-not-registered` when The path is not a registered repository.
- `invalid-request` when The change is not one of the six kinds or a field has the wrong type or is missing, including basedOn; this includes put-patterns, set-bootstrap-result and set-in-use, which only the daemon's own code writes.
- `not-enabled` when REVIEW_ENABLED is false and the change is set-tooling-permission, set-provenance or set-not-source.
- `setting-unreadable` when The stored record cannot be read; nothing is written.
- `refused` when The writer refused the change and the message is its detail: 'changed elsewhere, reload' with the list's name, a not-source or private name pattern the shared check refuses, a file to approve that is neither left over nor approved, a file to undo that is not approved, an empty list or an unknown language. A clean-up that names anything the daemon's own cleanup list does not now hold is also refused with 'changed elsewhere, reload'.

**Preconditions:**
- Called over the daemon's IPC from a client a person operates; no MCP tool exposes it.
- A client sends the repository named in the screen it drew, not whatever its dropdown shows when the call is made.

**Postconditions:**
- The change is made only through ReviewSettingsStore.apply.
- approve-patterns, undo-approval and clean-up work whatever the flag.
- For set-not-source a stored pattern keeps its approvedAt and a new one is stamped with the daemon's clock.
- Exactly the files sent are approved or undone, all or none.
- For clean-up the handler works out the cleanup list again and passes the change on only when every path and version key sent is in it, so a file that has come back is not removed.
- A refused change leaves the stored record as it was.

### 2.5 `repo.reviewSettings.cleanupPlan`

```typescript
(params: { repo: string }) => Promise<{ ok: true; plan: CleanupPlan } | RpcRefusal>
```

**Parameters:**
- `repo: string` — The absolute path of a registered repository.

**Returns:** `{ ok: true; plan: CleanupPlan } | RpcRefusal` — What a cleanup would remove: per language, the recorded paths that no longer exist, saying what each was, and the stored versions no longer in use. An empty list means there is nothing to clean up.

**Errors:**
- `repo-not-registered` when The path is not a registered repository.
- `invalid-request` when The parameters are not an object holding a string repo.
- `setting-unreadable` when The stored record cannot be read.
- `repository-unavailable` when The repository's own folder is missing or cannot be read, so no file can be judged as deleted.

**Preconditions:**
- Called over the daemon's IPC; no MCP tool exposes it.

**Postconditions:**
- Writes nothing.
- Works whatever the flag.
- A path is listed only when the file system answers that nothing exists at it under the repository; any other answer, such as no permission, keeps it.
- Approved, undone and left-over paths are checked; a path in more than one of them is listed once, as approved, else undone, else pending.
- A version is listed only when the language record holds inUseKeys and does not list its key.

### 2.6 `repo.reviewSettings.previewNotSource`

```typescript
(params: { repo: string; pattern: string }) => Promise<{ ok: true; preview: PatternPreview } | RpcRefusal>
```

**Parameters:**
- `repo: string` — The absolute path of a registered repository.
- `pattern: string` — A candidate not-source pattern, not yet saved.

**Returns:** `{ ok: true; preview: PatternPreview } | RpcRefusal` — Whether the pattern is acceptable and the files the review would skip because of it.

**Errors:**
- `repo-not-registered` when The path is not a registered repository.
- `invalid-request` when The parameters are not an object holding a string repo and a string pattern.
- `not-enabled` when REVIEW_ENABLED is false.
- `preview-failed` when The gatherer rejected; the message carries its reason.

**Preconditions:**
- Called over the daemon's IPC; no MCP tool exposes it.

**Postconditions:**
- Writes nothing.
- A pattern that the shared checkPattern refuses without negation gives valid false with its reason words and no walk.
- Otherwise the files are those the real gatherer marks 'approved-not-source' with the candidate as the only approved pattern, at most 200 with the total, and the preview says when the walk was incomplete. A file already skipped as approved-drop is not listed, since the pattern would not change it.

### 2.7 `repo.reviewSettings.regenerate`

```typescript
(params: { repo: string; languageId: string }) => Promise<{ ok: true; screen: ReviewSettingsScreen } | RpcRefusal>
```

**Parameters:**
- `repo: string` — The absolute path of a registered repository.
- `languageId: string` — The registered language whose patterns are generated again.

**Returns:** `{ ok: true; screen } | RpcRefusal` — The run is queued and goes on in the background; the screen shows it as waiting or running.

**Errors:**
- `repo-not-registered` when The path is not a registered repository.
- `invalid-request` when The parameters are not an object holding a string repo and a string languageId.
- `unknown-language` when The registry holds no unit with that id.
- `setting-unreadable` when The stored record cannot be read; no run is started.
- `busy` when A Generate again for the same repository and language is already waiting or running. A set-up job for it does not make this busy: the new run waits behind it.

**Preconditions:**
- Called over the daemon's IPC; no MCP tool exposes it.

**Postconditions:**
- Answers without waiting for the run.
- Works whatever the flag.
- The run is a job of kind 'regenerate' on the daemon's one queue, behind whatever was asked earlier, set-up runs included. It is 'waiting' until its turn begins and then 'running'.
- A run takes the repository's file view from the gatherer's scopeFiles and calls the settler once in 'regenerate' mode with the gate for the registered repository, passing the queue's signal to both. It has no cancel; the only thing that stops it is the queue's time limit.
- A run ends 'finished' when the settler resolved and no scope is 'unavailable' (held counts as finished), else 'failed' with the reason; a run stopped at the time limit is failed, naming review.bootstrap.timeoutMinutes. Stored patterns are changed only by the settler, which keeps the stored version of a key it could not generate.
- After a finished run, a language record that holds bootstrapFailures gets set-bootstrap-result 'reset' at the descriptor's bootstrapVersion, because regenerating is asking for the language by hand (decision 71). A failed run writes no failure count.
- Run state lives in memory only; after a daemon restart no run is shown.

### 2.8 `ReviewRunQueue.add`

```typescript
add<T>(job: { readonly repoPath: string; readonly languageIds?: readonly string[]; readonly kind: 'set-up' | 'regenerate' }, run: (signal: AbortSignal) => Promise<T>): Promise<T>
```

**Parameters:**
- `job: { repoPath: string; languageIds?: readonly string[]; kind: 'set-up' | 'regenerate' }` — What the job is for; with no languageIds it covers every language of the repository.
- `run: (signal: AbortSignal) => Promise<T>` — The work, called when the job's turn begins.

**Returns:** `Promise<T>` — Settles as run settles.

**Errors:**
- `the run's own rejection` when run rejected; the caller gets the rejection and the queue goes on to the next job.

**Preconditions:**
- Called on the shared-state thread.
- run passes the signal to the calls that honour it.

**Postconditions:**
- One job runs at a time for the whole daemon, in the order asked, set-up and regenerate alike (decision 85).
- The time limit is read from review.bootstrap.timeoutMinutes when the job's turn begins; an absent, unreadable or out-of-range value means 60. The signal aborts when the limit passes and for no other reason (decision 97).
- A waiting job is not timed, and there is no cancel.
- The next job starts only when the running job's promise has settled, so model calls never overlap.

### 2.9 `ReviewRunQueue.find`

```typescript
find(repoPath: string, languageId?: string): 'waiting' | 'running' | undefined
```

**Parameters:**
- `repoPath: string` — The repository asked about.
- `languageId: string` _(optional)_ — One language; absent asks about any job of the repository.

**Returns:** `'waiting' | 'running' | undefined` — 'running' when a matching job is running, else 'waiting' when one waits, else undefined.

**Postconditions:**
- Changes nothing.
- A job with no languageIds matches every language of its repository.

### 2.10 `createReviewSettingsHandlers`

```typescript
(parts: ReviewSettingsServices) => Readonly<Record<'repo.reviewSettings.get' | 'repo.reviewSettings.apply' | 'repo.reviewSettings.cleanupPlan' | 'repo.reviewSettings.previewNotSource' | 'repo.reviewSettings.regenerate', (params: unknown) => Promise<unknown>>>
```

**Parameters:**
- `parts: ReviewSettingsServices` — The settings store, registry, settler, gatherer factory, gate factory, queue, flag value, registration check, file probe and clock.

**Returns:** `Readonly<Record<string, (params: unknown) => Promise<unknown>>>` — The five daemon handlers, sharing the queue they are given and their run states.

**Preconditions:**
- The daemon builds the parts and the handlers once, on the shared-state thread, and shares the parts with the audit runner and the set-up delegate.

**Postconditions:**
- Every handler validates its parameters and never throws.
- A background run never leaves an unhandled rejection.
- No handler is registered as an MCP tool.

### 2.11 `ReviewSettingsStore.apply`

```typescript
apply(repoPath: string, change: ReviewSettingsChange): Promise<{ ok: true } | { ok: false; detail: string }>
```

**Parameters:**
- `repoPath: string` — The registered repository.
- `change: ReviewSettingsChange` — The screen's change, or the reset of a language's set-up failures after a finished run.

**Returns:** `Promise<{ ok: true } | { ok: false; detail: string }>` — The writer's answer, passed to the screen as 'refused' with its detail when not ok.

**Preconditions:**
- sc4 has the shape the first Story's design gives it: approved and undone files, inUseKeys, the changes with basedOn, clean-up and set-bootstrap-result, and the refusal of a bad private name pattern.

**Postconditions:**
- The daemon is the only writer; this Story adds no rule of its own to what the writer accepts, apart from the cleanup handler's check against its own list.

## 3. Data model changes

### 3.1 `StopRules (cause table)` — new

A fixed table inside stop-evaluator.ts: for each of the fifteen failing causes the 'missing' sentence and the ordered remedies. It is code, not a setting.

```
file-unaccounted: not-source setting, needs-language-support, change-repository; language-not-supported: needs-language-support; unit-failed: retry, needs-language-support; walk-incomplete: retry, change-repository; link-not-followed: change-repository; patterns-held: approve-patterns; patterns-unavailable: retry; graph-not-established: retry, change-repository; tooling-refused: tooling-permission setting, retry; format-not-readable: needs-language-support, change-repository; lockfile-unread: change-repository, retry; lockfile-not-in-scope: change-repository, retry; version-uncomparable: needs-language-support; advisory-unavailable: retry; settings-unreadable: retry
```

**Call sites:**
- `src/workflow/language-coverage/coverage.ts`

### 3.2 `ResolveBy approve-patterns (sc9)` — invariant-change

The remedy is { kind: 'approve-patterns'; languageId }, with no tool version key, because an approval belongs to the repository and language. A breaking sc9 amendment (AMD-ceb5eb0d010941f0-17); nothing is built against the earlier shape.

```
- readonly toolVersionKey: string
```


### 3.3 `ReviewSettingsScreen` — new

The one payload both clients show for the chosen repository, or unreadable with its detail. Seven fixed headings, in order: Project tooling, Registry mirrors, Private name patterns, Not source, Pending pattern approvals, Approved patterns, Languages. The first four are review-only: their values are one block, reviewOnly, which is null while REVIEW_ENABLED is false, and a client then draws only the last three sections (decision 92).

```
type ReviewSettingsScreen = { kind: 'ready'; repo: string; reviewOnly: { tooling: { allowed: boolean; provenPlatforms: readonly ToolingPlatform[] }; mirrors: readonly MirrorDeclaration[]; privateNamePatterns: readonly string[]; notSource: readonly NotSourceApproval[] } | null; pending: readonly PendingLanguage[]; approved: readonly ApprovedLanguage[]; languages: readonly LanguageStatus[]; headings: ScreenHeadings } | { kind: 'unreadable'; detail: string }
```

**Call sites:**
- `src/daemon/repo-settings.ts`

### 3.4 `ReviewRunQueue` — new

One in-memory queue for the whole daemon, for Generate again and set-up runs (decision 85). It runs one job at a time in the order asked and itself applies the time limit (decision 97). It has no cancel and keeps nothing across a restart. This Story builds it; Story s12 and the build-time set-up use it.

```
interface ReviewRunQueue { add<T>(job: { readonly repoPath: string; readonly languageIds?: readonly string[]; readonly kind: 'set-up' | 'regenerate' }, run: (signal: AbortSignal) => Promise<T>): Promise<T>; find(repoPath: string, languageId?: string): 'waiting' | 'running' | undefined }
```

**Call sites:**
- `src/daemon/handler-runtime.ts:35`

### 3.5 `review.bootstrap.timeoutMinutes` — new

A daemon setting in the config catalogue: a number, default 60, read by the queue for each job. A value that is absent, unreadable or not a whole number from 1 to 1440 means 60 and is logged.

**Call sites:**
- `src/config/config-catalog.ts:119`

### 3.6 `REVIEW_ENABLED` — new

One exported constant in one shared module (src/shared/review-enabled.ts), false until the review framework is integrated; not a setting (decision 90). The handlers take its value as a part, so tests set it either way. The stop evaluator does not read it.

```
export const REVIEW_ENABLED: boolean = false
```


### 3.7 `Shared-state method family` — invariant-change

'repo.reviewSettings.' joins the families served on the one shared-state thread, so the five session-class methods, the one queue, the run states and the settings writer are one copy. Without it each client session's thread would have its own queue. The preview's asynchronous walk then also runs on that thread.

```
SHARED_STATE_FAMILIES: + 'repo.reviewSettings.'
```

**Call sites:**
- `src/daemon/threads/method-class.ts:346`

### 3.8 `Repository dropdown` — new

At the top of the screen in both clients, filled from the daemon's existing repo.list with each repository's name and path, as the extension's repository configuration panel already does. Its first entry is 'Choose a repository' and no settings are shown until one is chosen; a screen opened from a place that already names a repository, such as the terminal's Repos pane, starts with it chosen. Choosing another repository loads its screen; where the lists hold unsaved text the client asks before discarding it. Nothing about the choice is stored by the daemon.

**Call sites:**
- `vscode-plugin/src/panels/repo-config.ts:189`
- `vscode-plugin/src/panels/daemon-gateway.ts:79`
- `src/cli/services/repo.ts:32`
- `src/daemon/handler-runtime.ts:488`

### 3.9 `PendingLanguage and PendingRow` — new

One language's files that still need approval, as rows of one tool version, pattern group and default pattern line, each with its file count; clients show a row closed and list its files on request. Approving a row or a language sends the paths of its files that were not undone; an undone file has its own 'Approve again'. The versions that drop a pending file are listed with their generated patterns. Worked out when the screen is read; nothing of it is stored.

```
interface PendingRow { readonly toolVersionKey: string; readonly groupId: string; readonly pattern: string | null; readonly files: readonly { readonly path: string; readonly undoneAt?: string }[] } interface PendingLanguage { readonly languageId: string; readonly fileCount: number; readonly rows: readonly PendingRow[]; readonly versions: readonly { readonly toolVersionKey: string; readonly generatedAt: string; readonly groups: readonly GroupPatterns[] }[] }
```

**Call sites:**
- `src/daemon/repo-settings.ts`

### 3.10 `ApprovedLanguage and ApprovedRow` — new

One language's approved files with their approval times, as rows of one group and default pattern line, with no tool version because an approval is of a path. Undo acts on one file, one row or the whole language.

```
interface ApprovedRow { readonly groupId: string | null; readonly pattern: string | null; readonly files: readonly ApprovedDrop[] } interface ApprovedLanguage { readonly languageId: string; readonly fileCount: number; readonly rows: readonly ApprovedRow[] }
```

**Call sites:**
- `src/daemon/repo-settings.ts`

### 3.11 `LanguageStatus and RegenerationRun` — new

One row per language under Languages, with its Generate again button. A run is held in daemon memory per repository and language and the latest one replaces the earlier; it is waiting until the queue gives it its turn. setup says a set-up run for the language is waiting or running. setupFailed is shown as 'set-up failed, not retrying' with the reason. A language with a record but no registered unit is shown with no button.

```
interface RegenerationRun { readonly state: 'waiting' | 'running' | 'finished' | 'failed'; readonly requestedAt: string; readonly startedAt?: string; readonly endedAt?: string; readonly reason?: string; readonly scopes?: readonly RegenerateScope[] } interface LanguageStatus { readonly languageId: string; readonly registered: boolean; readonly run?: RegenerationRun; readonly setup?: 'waiting' | 'running'; readonly setupFailed?: { readonly count: number; readonly lastAt: string; readonly lastReason: string } }
```

**Call sites:**
- `src/daemon/repo-settings.ts`

### 3.12 `ScreenChange` — new

The six changes a person can make; the first three are refused while REVIEW_ENABLED is false. set-not-source carries no time for a new pattern because the daemon stamps it. basedOn is the value the edit started from: a client that refreshes while a list holds unsaved text keeps the old basedOn for that list, so an outdated save is still refused.

```
type ScreenChange = { kind: 'set-tooling-permission'; allow: boolean } | { kind: 'set-provenance'; provenance: ProvenanceSetting; basedOn: ProvenanceSetting } | { kind: 'set-not-source'; patterns: readonly { pattern: string; reason?: string }[]; basedOn: readonly NotSourceApproval[] } | { kind: 'approve-patterns'; languageId: string; files: readonly string[] } | { kind: 'undo-approval'; languageId: string; files: readonly string[] } | { kind: 'clean-up'; languages: readonly { languageId: string; gonePaths: readonly string[]; versionKeys: readonly string[] }[] }
```

**Call sites:**
- `src/daemon/repo-settings.ts`

### 3.13 `CleanupPlan` — new

What the Clean up button lists before asking to confirm. The client turns the confirmed list into a clean-up change.

```
interface CleanupPlan { readonly languages: readonly { readonly languageId: string; readonly gone: readonly { readonly path: string; readonly was: 'approved' | 'undone' | 'pending' }[]; readonly versions: readonly { readonly toolVersionKey: string; readonly generatedAt: string }[] }[] }
```

**Call sites:**
- `src/daemon/repo-settings.ts`

### 3.14 `PatternPreview and RegenerateScope` — new

PatternPreview is invalid with a reason, or valid with total, at most 200 files, truncated, incomplete and an optional note; RegenerateScope is directory, status and detail from the settler.

```
type PatternPreview = { valid: false; reason: string } | { valid: true; total: number; files: readonly string[]; truncated: boolean; incomplete: boolean; note?: string }; interface RegenerateScope { readonly directory: string; readonly status: 'ready' | 'held' | 'unavailable'; readonly detail?: string }
```

**Call sites:**
- `src/daemon/repo-settings.ts`

### 3.15 `ReviewSettingsServices` — new

The parts the five handlers need, built once in the daemon. Preview wraps the store in an in-memory overlay whose apply always refuses. The file probe answers whether something exists at a path, or that it cannot tell.

```
interface ReviewSettingsServices { readonly settings: ReviewSettingsStore; readonly registry: LanguageRegistry; readonly settler: PatternSettler; readonly gatherers: GathererFactory; readonly gates: PermissionGateFactory; readonly queue: ReviewRunQueue; readonly reviewEnabled: boolean; isRegistered(repo: string): boolean; entryAt(absolutePath: string): Promise<'present' | 'absent' | 'unknown'>; now(): string }
```

**Call sites:**
- `src/daemon/repo-settings.ts`

### 3.16 `VS Code Review settings panel` — new

An editor panel: a webview tab in the active editor column, like the repository configuration panel; it is not a sidebar view, and the extension adds no view container for it (decision 100). The panel holds the repository dropdown and the sections the screen carries: all seven, or Pending pattern approvals, Approved patterns and Languages when reviewOnly is null. Pending and approved rows open to their files; approving, undoing, cleaning up and turning project tooling on ask for confirmation; a language's Generate again is disabled while its own run waits or runs; while any run or set-up is waiting or running the panel reads the screen again about every five seconds without replacing list text the person has edited. A refusal is shown with its words and the panel offers to reload. Repository and service text is drawn with control, bidirectional and zero-width characters made visible.

**Call sites:**
- `vscode-plugin/src/extension.ts:484`
- `vscode-plugin/src/panels/repo-config.ts:189`
- `vscode-plugin/src/panels/daemon-gateway.ts:79`

### 3.17 `Terminal Review settings screen` — new

A modal in the terminal UI (two new files, src/cli/panes/ReviewSettingsModal.tsx and a pure src/cli/panes/review-settings-model.ts that turns the screen payload into rows), opened from the Repos pane with the key 'v' and capturing global keys while open. Its first row is the repository chooser, preset to the repository selected on the pane. It draws the same sections as the panel with the daemon's headings. Enter opens a pattern row to its files; approve and undo act on a file, a row or a language and ask for confirmation, as do cleaning up and turning project tooling on; mirrors and patterns are listed one per row and added through the single-line prompt or removed, with the whole list sent with its basedOn; preview shows a busy line until it answers; generate again returns at once and the screen is read again about every five seconds while anything is waiting or running. Every piece of repository or service text is drawn with control, bidirectional and zero-width characters made visible. It calls no daemon method but the five and repo.list.

**Call sites:**
- `src/cli/panes/ReposPane.tsx:110`
- `src/cli/panes/ReposPane.tsx:187`
- `src/cli/panes/RepoSettingsModal.tsx:26`
- `src/cli/ui/widgets.tsx:39`
- `src/cli/ui/widgets.tsx:58`
- `src/cli/services/repo.ts:32`

### 3.18 `Terminal review-settings services` — new

Five members on the Services facade's config group, each a thin rpc wrapper over one of the five methods, with no client deadline on preview. The repository list uses the existing repository service. Tests replace them with fakes as the tracker settings tests do.

**Call sites:**
- `src/cli/services/config.ts:41`
- `src/cli/services/index.ts:161`
- `src/shared/ipc-client.ts:66`
- `src/cli/services/repo.ts:32`

### 3.19 `Review settings contract fixture` — new

One JSON file of sample requests, payloads and refusals for the five methods, including a screen with pattern rows and approved files, the screen with reviewOnly null, the screen after an undo with the file marked undone, a waiting, a running and a failed regeneration, a waiting set-up, a set-up failure, a cleanup list, an outdated save's refusal, a not-enabled refusal, a repository list for the dropdown and the not-source pattern cases. The daemon, VS Code and terminal tests read it.

```
src/config/__tests__/fixtures/review-settings-screen.json
```

**Call sites:**
- `src/config/repo-fields.ts`

### 3.20 `Daemon call audit entries` — field-add

Five entries: get, cleanupPlan and previewNotSource read-only; apply and regenerate write to the repository's own settings entry, each naming repo as its repository parameter. The five are session-class methods.

```
+ 'repo.reviewSettings.get' | 'repo.reviewSettings.apply' | 'repo.reviewSettings.cleanupPlan' | 'repo.reviewSettings.previewNotSource' | 'repo.reviewSettings.regenerate'
```

**Call sites:**
- `src/daemon/threads/method-class.ts:296`

## 4. Diagrams

- [ER model](./er-model.html)
- [Sequence diagram](./sequence-diagram.html)

## 5. Interaction with shared contracts

| Contract | Role | How |
| :--- | :--- | :--- |
| `sc9` | implements | Implements StopEvaluator and its factory in one new pure file, with the approve-patterns remedy amended to name only the language. |
| `sc1` | consumes | Reads the registry's units: a group's default pattern lines, matched one at a time with createPatternMatcher, to put files into rows; the unit to regenerate; and bootstrapVersion to tell whether a set-up failure still holds. |
| `sc2` | consumes | Reads the nine states and the causes. No new ledger field is needed; the heldToolVersionKey amendment filed earlier (AMD-ceb5eb0d010941f0-6) is obsolete. |
| `sc4` | consumes | Reads ReviewSettings, including approved and undone files, inUseKeys (AMD-ceb5eb0d010941f0-20) and bootstrapFailures, and writes only through ReviewSettingsStore.apply: the screen's six changes, and set-bootstrap-result 'reset' after a finished run. Never sends put-patterns or set-in-use. The refusal of an outdated save and of a bad private name pattern is the writer's. |
| `sc5` | consumes | Reads provenPlatforms and builds the gate used as the tooling provider for regeneration. |
| `sc6` | consumes | Calls settle in 'regenerate' mode for one language with the whole repository's file view and the queue's signal, which the settler rejects on; never writes a pattern version itself. |
| `sc7` | consumes | The preview runs the real gatherer with an overlay store (consumer amendment AMD-ceb5eb0d010941f0-5). A regeneration takes the whole repository's file view from Gatherer.scopeFiles with the queue's signal, a method the fourth Story's design now holds and AMD-ceb5eb0d010941f0-22 adds to sc7. |
| `sc8` | consumes | The mirrors heading is the one the reporter's 'how to declare' sentence names; the evaluator's text is shown through plainText. The terminal screen does not use plainText's markdown escaping and applies only the visible-character rule. |

## 6. Error paths

**Error cases**

- **The ledger given to the evaluator is not a list of entries, an entry is not an object, an entry's state is outside the nine sc2 states, or a cause does not fit its state.** (terminal)
  - Detection: evaluate checks the list, then each entry's state, then its cause against the fifteen failing causes, before it builds any StopReason.
  - Response: It raises a CoverageLedgerError naming the entry's position and what it found; it drops, relabels and defaults nothing.
  - User impact: The review fails as an internal error instead of passing with a gap.
- **The ledger holds no entry at all.** (terminal)
  - Detection: evaluate checks the entry count first.
  - Response: It raises a CoverageLedgerError saying nothing was accounted for.
  - User impact: An empty audit is never reported complete.
- **The list of repositories for the dropdown cannot be read.** (recoverable)
  - Detection: The client's repo.list call fails.
  - Response: The client shows the failure and no settings.
  - User impact: Nothing can be changed until the daemon answers.
- **A settings method is called with a path that is not a registered repository, for example one removed after the dropdown was filled.** (recoverable)
  - Detection: Each handler asks the daemon's registration check before it reads or writes.
  - Response: It answers repo-not-registered and touches nothing; the client says so and reads the repository list again.
  - User impact: The person chooses another repository.
- **A settings method receives parameters of the wrong shape, a list save without basedOn, or a change that is not one of the screen's six, including put-patterns, set-bootstrap-result and set-in-use.** (terminal)
  - Detection: Each handler validates its parameters at run time, because the caller is another process.
  - Response: It answers invalid-request naming the field; nothing is written.
  - User impact: Only a faulty client sees it.
- **A review-only change or a preview arrives while REVIEW_ENABLED is false.** (terminal)
  - Detection: The handler reads the flag value in its parts, after validating the parameters and before it reads, writes or walks.
  - Response: It answers not-enabled; nothing is written or walked.
  - User impact: Neither client draws the controls that would send it, so only a faulty client sees it.
- **The stored review record is unreadable.** (recoverable)
  - Detection: ReviewSettingsStore.read returns unreadable with a detail.
  - Response: get returns the unreadable screen with no editable values; apply, cleanupPlan and regenerate answer setting-unreadable and write and start nothing.
  - User impact: The person sees why and repairs the settings file.
- **A save of mirrors, private names or Not source was made from a list that has since changed.** (recoverable)
  - Detection: The writer compares basedOn with the stored value inside the queued write.
  - Response: apply answers refused with 'changed elsewhere, reload' and the list's name; nothing is written; the client keeps the typed text and offers to reload.
  - User impact: The person reloads, sees the other change and makes theirs again.
- **A saved list holds a pattern the shared check refuses: an empty, blank, comment or '!'-leading not-source pattern, or a private name pattern with a character outside the allowed set, made of '*' alone or longer than 256 characters. This includes a bad pattern already stored and sent along with an unrelated mirror change.** (recoverable)
  - Detection: ReviewSettingsStore.apply returns not ok, naming the pattern.
  - Response: apply answers refused with the writer's words; nothing is written.
  - User impact: The person corrects or removes the named pattern and saves again.
- **A file sent to approve is no longer dropped by any stored version and is not approved, or a file sent to undo is no longer approved.** (recoverable)
  - Detection: The writer compares the files with the stored record inside the queued write.
  - Response: apply answers refused naming the file; none of the files is changed.
  - User impact: The person reloads and approves what is still pending.
- **Between listing a cleanup and confirming it, a listed file came back or a listed tool version is in use again.** (recoverable)
  - Detection: The clean-up handler works out the list again and checks that everything sent is in it.
  - Response: It answers refused with 'changed elsewhere, reload' and removes nothing.
  - User impact: The person presses Clean up again and confirms the new list.
- **The repository's folder is missing or cannot be read when a cleanup is asked for, for example an unmounted disk, which would make every recorded file look deleted.** (recoverable)
  - Detection: cleanupPlan and the clean-up change check that the repository root is a readable directory before probing any file.
  - Response: They answer repository-unavailable and list and remove nothing.
  - User impact: No approval is lost; the person makes the folder available and tries again.
- **The file system cannot say whether a recorded file exists, for example because of permissions.** (recoverable)
  - Detection: The probe answers 'unknown' for any failure other than that nothing is there.
  - Response: The path is not listed for removal.
  - User impact: The approval stays.
- **A preview cannot run or is incomplete.** (recoverable)
  - Detection: previewNotSource finds a rejection or walk-incomplete entries in the gatherer's ledger.
  - Response: A rejection answers preview-failed; an incomplete walk returns what was found with incomplete set.
  - User impact: The person sees that the list is not complete before saving.
- **The gatherer's matcher rejects a candidate pattern that passed the shared check.** (recoverable)
  - Detection: previewNotSource finds a failed ledger entry for the candidate.
  - Response: It returns valid false with the entry's detail.
  - User impact: The person changes the pattern.
- **Regenerate is pressed for a repository and language whose own run is waiting or running, from the same or another client.** (recoverable)
  - Detection: The handler looks the pair up in the in-memory runs.
  - Response: It answers busy and starts nothing.
  - User impact: The person waits for the run shown.
- **The language id given to regenerate is not in the registry.** (recoverable)
  - Detection: regenerate looks the unit up in the registry.
  - Response: It answers unknown-language; no run is recorded.
  - User impact: A language with a record but no unit has no button, so only a faulty client sees it.
- **The background run fails: the file view cannot be taken, the settler rejects, or a scope comes back unavailable.** (recoverable)
  - Detection: The run catches every rejection and reads each scope's status.
  - Response: The run is marked failed with the reason; stored patterns stay as the settler left them, which for a key it could not generate is unchanged; the set-up failure count is not touched; the queue goes on.
  - User impact: The screen shows 'failed' with the reason and the button can be pressed again.
- **A run passes the time limit.** (recoverable)
  - Detection: The queue's timer aborts the job's signal, and the walk or the settler rejects for cancellation.
  - Response: The run is marked failed naming review.bootstrap.timeoutMinutes; the failure count is not touched; the next job starts once the run has settled.
  - User impact: The person sees why and can press Generate again.
- **The time limit setting is missing, unreadable or not a whole number from 1 to 1440.** (recoverable)
  - Detection: The queue checks the value when a job's turn begins.
  - Response: It uses 60 minutes and logs it.
  - User impact: A bad setting cannot remove the limit.
- **The run finishes but the reset of the language's set-up failures is refused.** (recoverable)
  - Detection: ReviewSettingsStore.apply answers not ok.
  - Response: The run stays finished and the failure is logged; the screen still shows the set-up failure.
  - User impact: The person sees both and can press Generate again.
- **The daemon restarts while a run is waiting or running.** (recoverable)
  - Detection: Run state and the queue are only in memory, so the restarted daemon holds none.
  - Response: get reports no run; stored patterns are what was last written.
  - User impact: The person presses Generate again. Nothing says the run was interrupted, as decision 59 accepts.
- **A client calls a daemon that does not have these methods, or lacks one of them.** (recoverable)
  - Detection: The daemon answers method not found, or a screen comes back without the reviewOnly, pending, approved or languages field.
  - Response: The client says the daemon is too old for Review settings and disables what it cannot do; it never treats a missing list as an empty one, and reads only an explicit null reviewOnly as the flag being off.
  - User impact: The person updates the daemon.
- **The daemon cannot be reached.** (recoverable)
  - Detection: The client's call fails at the transport; in the terminal the services call rejects.
  - Response: The client shows that it lost contact, stops polling, disables editing and reloads when reopened or reconnected.
  - User impact: Nothing is changed while it is unreachable.
- **Repository or service text in the screen or dropdown contains markup, in VS Code, or terminal control sequences, bidirectional controls or zero-width characters, in the terminal.** (terminal)
  - Detection: Client tests feed hostile strings through both renderings.
  - Response: VS Code escapes it, and the terminal model replaces each such character with a visible code before drawing. What is sent back are the stored values, not the drawn text.
  - User impact: Hostile names cannot change what the person sees.
- **The terminal screen is closed while a preview is still running or while it is polling a run.** (recoverable)
  - Detection: The modal's live flag is cleared when it unmounts, as the tracker settings modal does.
  - Response: The poll stops and a late answer is ignored; the daemon's run goes on.
  - User impact: The next opening shows the run or its result.

**Edge cases**

| Input | Expected |
| :--- | :--- |
| No repository is registered. | The screen says so and shows no settings. |
| The person picks another repository while an answer for the first is still coming. | The late answer is not drawn; a change already sent applies to the repository it named. |
| The person picks another repository while a mirror or pattern list holds unsaved text. | The client asks before discarding it. |
| The screen is read again for a waiting or running run while a list holds unsaved text. | The text and its earlier basedOn are kept; other parts of the screen are refreshed. |
| Two windows edit the same list and save one after the other. | The first is stored; the second is refused with 'changed elsewhere, reload'. |
| REVIEW_ENABLED false. | Only Pending pattern approvals, Approved patterns and Languages are drawn; approve, undo, clean up and Generate again work. |
| A tooling permission already stored as on while REVIEW_ENABLED is false. | It is not shown and cannot be changed from the screen; the gate still honours what is stored. |
| Generate again pressed while a long set-up is running. | It is accepted and shown as waiting, and its time limit starts only when its turn begins. |
| A set-up for the language is waiting or running and no Generate again is. | The language shows the set-up as waiting or running; its button stays usable. |
| A set-up job for the whole repository, with no languages named, is waiting or running. | Every language shows it, including any the set-up will find it has nothing to do for. |
| A pending file whose approval was undone. | It is marked with the date, is left out of the row's and the language's Approve, and has its own Approve again. |
| A row or language whose pending files were all undone. | No bulk Approve is offered for it. |
| One file left over by two groups of one version. | Listed once, under the first of the descriptor's groups. |
| One file left over by two tool versions in use. | Listed in one row of each version; the language's file count counts it once; approving either removes it from both. |
| A left-over file that no default line of the current description matches. | It is in a row with no pattern, shown as 'other', and can still be approved. |
| Default lines where a later '!' line follows the line that matches. | The row is named by the last line not starting with '!' that matches. |
| A file dropped only by the patterns of a tool version not in use. | Not listed as pending; a cleanup offers to remove that version. |
| A language record with no inUseKeys. | Every version counts as in use and no version is offered for cleanup. |
| An approved file that was deleted and then recreated before any cleanup. | The approval still holds. |
| A cleanup with nothing to remove. | The client says so and asks for no confirmation. |
| A recorded path whose parent folder became a file. | It counts as gone. |
| A new generation drops a further file between loading the screen and approving. | Only the files sent are approved; the new one stays pending. |
| An approval is undone and the repository is settled again. | The file is pending again, marked as undone, and every project that drops it is held until it is approved again or new patterns stop dropping it. Reviews already finished are not reopened or marked (decision 96). |
| A file whose drop was approved from the chat card. | It is listed under Approved patterns like any other and can be undone. |
| A held entry with no language id, or an unaccounted patterns-held file with no containing held entry. | The StopReason is still produced, with no approve-patterns remedy. |
| An unaccounted patterns-held file under held entries of two languages. | Two approve-patterns remedies, in language id order. |
| A failing-state entry whose toResolve is blank. | The StopReason's toResolve is the fixed sentence built from its remedies. |
| A ledger holding only audited, in-repository, skipped and not-checked entries. | Complete, with every not-checked entry listed as a limit and none reported clean. |
| A not-source pattern written as '\#notes'. | Accepted; it covers a file named '#notes'. |
| A private name pattern without '/', such as 'core'. | Saved; as in gitignore it covers any part of a name, so also '@angular/core'. |
| A pattern that matches more than 200 files in a preview. | 200 paths with the total and truncated true. |
| A candidate previewed while other not-source patterns are stored. | Only the candidate is used. |
| A stored not-source pattern saved again. | It keeps its approvedAt. |
| Two languages are regenerated at once, or one language in two repositories. | One runs and the other shows waiting; they run one after the other. |
| A run for a language with no scope in the repository. | It finishes with an empty scopes list. |
| A run that ends with scopes held for approval. | It counts as finished; the dropped files appear under pending. |
| A language that failed set-up three times and whose description now has a higher bootstrapVersion. | Set-up failed is not shown, since it will be tried again. |
| Project tooling turned on on an unproven platform. | Stored as permission; the gate still refuses to run. |
| Hundreds of pending files in one row, shown in a small terminal. | The file list scrolls and states the total; the row's approve key shows the count and asks to confirm. |

**Invariants to preserve**

- A review never completes while any entry is unaccounted, held, unavailable, refused or failed; no flag and no setting weakens the stop. [[c12]]
- Private packages, git or tarball sources and ignored content are declared limits, never reported clean, and alone never stop a review. [[c33]]
- Every file in scope is accounted for by a claim, a named skip rule or an approval a person gave; anything else fails the review naming the file. [[c34]]
- Project code runs only with explicit per-repository permission, off by default; no MCP tool or agent-facing path writes the permission, an approval or its undo. [[c6]]
- A person's approval covers the files of the row or language they acted on, for the repository of that screen, and no file added since. An approval belongs to the repository and language and lasts until a person undoes it or cleans up a deleted file. [[c76]]
- An approval a person undid comes back only when a person chooses that file in Review settings. [[c77]]
- Not-source patterns are matched gitignore-style, so the preview and the review use one matcher. [[c43]]
- Review settings are written only by the daemon through the typed store; repo.settings.get, repo.settings.set, the repoFields catalogue and the existing terminal tracker settings modal are left as they are. [[c44]]

## 7. Test strategy

**Test framework:** `node:test with node:assert/strict, run through the test coordinator and tsx, for the daemon, the terminal UI (src/cli/__tests__, rendering the real App with faked services as settings-modal.test.ts does) and the VS Code extension (vscode-plugin/src/panels/__tests__ beside repo-config.test.ts and repo-fields-contract.test.ts)`

**Test levels**

- **unit** — Prove the stop evaluator on its own: every cause, every remedy, the limits, the order, the approve remedy and the fail-closed errors.
  - Subjects: `stop-evaluator.test.ts: an entry in each of the unaccounted, held, unavailable, refused and failed states gives exactly one StopReason carrying its cause, subject, path, the fixed missing sentence followed by its detail, and the remedies fixed for its cause; a table-driven case covers each of the fifteen failing causes`, `stop-evaluator.test.ts: the remedy list of each of the fifteen causes equals the table in the LLD, in order, and tooling-refused names the tooling-permission setting, file-unaccounted names the not-source setting and every cause that has a remedy names at least one`, `stop-evaluator.test.ts: an entry's own toResolve text is kept as given, and a blank or all-blank toResolve is replaced by a sentence built from the remedies, so no stop has an empty instruction`, `stop-evaluator.test.ts: a ledger of only audited, in-repository, skipped and not-checked entries gives 'complete' whose limits are every not-checked entry in order, and none of the limits is in any stop`, `stop-evaluator.test.ts: git-url, tarball-url, source-not-accessible, undeclared-proxy and source-undetermined not-checked entries, a skipped ignored link and a skipped approved drop are limits or skipped, never stops`, `stop-evaluator.test.ts: one entry in a failing state beside any number of limits gives 'stopped' with exactly that one stop`, `stop-evaluator.test.ts: a held entry gets an approve-patterns remedy naming its language and nothing else; an unaccounted patterns-held file gets one per language with a held entry at a containing folder, in language id order, with the folders '', '.' and './' meaning the root`, `stop-evaluator.test.ts: a held entry with no language id and a patterns-held file with no containing held entry get no approve-patterns remedy and still give a stop`, `stop-evaluator.test.ts: stops and limits are ordered by path, then subject, then language id with none first, by UTF-16 code unit, and the same ledger given in another order gives equal decisions`, `stop-evaluator.test.ts: the ledger is not changed and the text of a stop is not escaped`, `stop-evaluator.test.ts: an entries value that is not a list, an entry that is not an object, a state outside the nine, a failing-state entry with the cause declared-limit or an unknown cause, a not-checked entry with another cause and an empty ledger each raise a CoverageLedgerError naming the position and what was found`, `stop-evaluator.test.ts: no argument, option or ledger field turns a stop into 'complete': evaluate takes one parameter, the factory takes none, and a ledger entry carrying an extra 'ignore' or 'allow' field changes nothing`
  - Fixtures: `ledger builders for every state and cause (the module's fixtures.ts builders extended)`
- **unit** — Prove the one queue, its time limit and the flag constant.
  - Subjects: `review-run-queue.test.ts: one job runs at a time for the whole queue, in the order asked, set-up and regenerate jobs alike, and add settles as its run does`, `review-run-queue.test.ts: a rejected run reaches its caller and the next job still starts`, `review-run-queue.test.ts: a job past the limit has its signal aborted and the next job starts only after its run has settled; a job that ends in time is never aborted and leaves no timer`, `review-run-queue.test.ts: the limit is read when a job's turn begins, so a waiting job is not timed and a setting changed while it waits applies to it`, `review-run-queue.test.ts: an absent, unreadable, non-number, fractional, zero, negative or over-1440 setting gives 60 minutes and is logged; 1 and 1440 are used as given`, `review-run-queue.test.ts: find answers running for the running job and waiting for a waiting one, running when both match, matches a job's named languages only, matches every language for a job naming none, and answers undefined for another repository`, `review-enabled.test.ts: REVIEW_ENABLED is false as shipped, and review.bootstrap.timeoutMinutes is in the config catalogue with the default 60`
  - Fixtures: `node:test mock timers`, `runs the test can hold open`, `a stand-in setting reader`
- **unit** — Prove the five daemon handlers over stand-in parts: the screen with the flag on and off, pattern rows, the six changes, the cleanup, the preview and queued regeneration.
  - Subjects: `review-settings-rpc.test.ts: with the flag on, get on a registered repository with defaults returns tooling off, no mirrors, no private patterns, no not-source patterns, nothing pending and nothing approved, one language row per registered unit and the seven fixed headings`, `review-settings-rpc.test.ts: with the flag off, get returns reviewOnly null and no stored tooling permission, mirror, private name or not-source value, with pending, approved and languages the same as with the flag on`, `review-settings-rpc.test.ts: with the flag off, set-tooling-permission, set-provenance, set-not-source and previewNotSource answer not-enabled and write and walk nothing, while approve-patterns, undo-approval, clean-up, cleanupPlan and regenerate work`, `review-settings-rpc.test.ts: get groups unapproved left-over files into rows of tool version, group and the last default line not starting with '!' that matches, with file counts; a file of two groups is listed once per version and a file no line matches is in a row with no pattern`, `review-settings-rpc.test.ts: get leaves out the versions whose key is not in inUseKeys and lists every version when the record holds no inUseKeys`, `review-settings-rpc.test.ts: get marks a pending file with undoneAt when the language record lists it as undone, marks no other file, and marks it for that language only`, `review-settings-rpc.test.ts: get groups every approved path by group and default line, including one no version drops and one that no longer exists, and no path appears in both lists`, `review-settings-rpc.test.ts: get on an unreadable record returns kind 'unreadable' with the detail and no values`, `review-settings-rpc.test.ts: get shows set-up failed with its reason only for a failure count of three or more at the descriptor's current bootstrapVersion`, `review-settings-rpc.test.ts: get shows setup waiting or running for a language the queue holds a job for when it has no regeneration run of its own, and not beside its own waiting or running run`, `review-settings-rpc.test.ts: apply makes each of the six changes through the store and returns the screen after the change; set-not-source passes basedOn, stamps a new pattern with the injected clock and keeps the stored approvedAt of a pattern already stored`, `review-settings-rpc.test.ts: apply refuses put-patterns, set-bootstrap-result, set-in-use, an unknown kind, a list save without basedOn, a missing field and a wrong type with invalid-request, writing nothing`, `review-settings-rpc.test.ts: apply passes the writer's refusal through as 'refused' with its words: an outdated basedOn, a refused not-source or private name pattern, a file neither left over nor approved, an undo of a file not approved, an empty list and an unknown language`, `review-settings-rpc.test.ts: cleanupPlan lists approved, undone and left-over paths that are absent, each once with what it was, and the versions not in use; a path the probe cannot judge is kept and nothing is written`, `review-settings-rpc.test.ts: cleanupPlan and a clean-up change answer repository-unavailable and list and remove nothing when the repository folder is missing or unreadable`, `review-settings-rpc.test.ts: a clean-up naming a file that has come back, or a version in use again, is refused with 'changed elsewhere, reload' and writes nothing; one within the current list is passed to the writer`, `review-settings-rpc.test.ts: apply, cleanupPlan and regenerate on an unreadable record answer setting-unreadable and write and start nothing`, `review-settings-rpc.test.ts: every method answers repo-not-registered for a path that is not registered, before any read or write`, `review-settings-rpc.test.ts: previewNotSource checks the pattern with the shared checkPattern and walks nothing for a pattern it refuses; the same verdict table as the shared fixture's pattern cases`, `review-settings-rpc.test.ts: previewNotSource passes the gatherer a store overlay whose read holds the candidate as the only not-source approval and the stored approved files, and whose apply refuses; it requests stored-only patterns and no graphs, and the real store is never written`, `review-settings-rpc.test.ts: previewNotSource lists the paths the ledger skipped as approved-not-source, at most 200, with the total, truncated and incomplete flags, and says a pattern covers nothing when none are skipped`, `review-settings-rpc.test.ts: previewNotSource turns a gatherer rejection into preview-failed and a failed entry for the candidate into valid false with the entry's detail`, `review-settings-rpc.test.ts: regenerate answers before the settler resolves, adds a regenerate job to the queue, shows the run as waiting then running, and passes the settler the file view from scopeFiles, regenerate mode, the unit, the gate for the registered repository and the queue's signal`, `review-settings-rpc.test.ts: a second regenerate for the same repository and language is busy whether the first waits or runs; a set-up job for it does not make it busy; runs for another language or repository are accepted, show waiting and call the settler only after the first resolves`, `review-settings-rpc.test.ts: a run ends finished with its scopes, held counting as finished, or failed with the reason when the file view or settler rejects, a scope is unavailable or the time limit passes, and the next regenerate is accepted`, `review-settings-rpc.test.ts: a finished run of a language with set-up failures writes set-bootstrap-result reset at the descriptor's bootstrapVersion; a failed or timed-out run writes nothing, and a refused reset leaves the run finished`
  - Fixtures: `stand-in ReviewSettingsStore over an in-memory record, including an unreadable one and a refusing one`, `stand-in PatternSettler the test can hold open, GathererFactory with scopeFiles and PermissionGateFactory returning ready, held and unavailable scopes and a canned ledger`, `a real ReviewRunQueue with mock timers`, `stand-in file probe answering present, absent and unknown`, `stand-in language units with default pattern lines and a bootstrapVersion`, `fixed clock`
- **integration** — Prove the daemon methods against the real typed store, a real gatherer over real folders and the real audit and method-class tables, and that nothing agent-facing can reach them.
  - Subjects: `review-settings-rpc.integration.test.ts: against a temporary settings file and the real store, a set-not-source then a get shows the pattern with a daemon-stamped time, and a second save from the earlier basedOn is refused and leaves the file byte-for-byte as it was`, `review-settings-rpc.integration.test.ts: approving the pending files moves them to approved and the stored versions read as active; undoing one moves that file back to pending marked as undone and its versions read as held, a second undo is refused, and approving it again removes the mark`, `review-settings-rpc.integration.test.ts: an approval still applies after a version of another tool version is stored that drops the same file`, `review-settings-rpc.integration.test.ts: a list with one file the record no longer drops is refused whole and none of it is approved`, `review-settings-rpc.integration.test.ts: two registered repositories keep separate screens, and an approval for one leaves the other's record unchanged`, `review-settings-rpc.integration.test.ts: over a real folder, deleting an approved file and then cleaning up removes its approval and keeps the others, and recreating it before the cleanup keeps it`, `review-settings-rpc.integration.test.ts: previewNotSource over a real temporary git repository with committed files, an ignored file, a nested clone and a claimed file lists exactly the files the real gatherer marks approved-not-source, and gitignore-style folder, glob, anchored name and '**' patterns each match as the gatherer matches them`, `review-settings-rpc.integration.test.ts: the preview's list for each pattern equals the approved-not-source entries of a real gather run with that pattern saved, so the screen and the review cannot differ`, `review-settings-rpc.integration.test.ts: regenerate with a stand-in model returns at once, and after the run a get shows the dropped files under pending rows; a second regenerate during the run is busy`, `repo-call-audit.test.ts: every one of the five methods has an audit entry, get, cleanupPlan and previewNotSource are read-only and apply and regenerate are daemon-store entries naming repo`, `method-class.test.ts: all five methods are session-class methods served on the shared-state thread`, `review-settings-no-agent-path.test.ts: no registered MCP tool, tool name, tool description or handler in src/mcp references a repo.reviewSettings method or the review settings writer, and no insrc_* tool writes the tooling permission, an approval or its undo`, `review-settings-no-agent-path.test.ts: the five methods are registered with the daemon's IPC handlers and are absent from the MCP server's tool list and handler map`, `decision-67 agreement: one pattern-cases fixture (empty, blanks, a comment line, a line break, leading '!', '\#name', a folder, a glob, an anchored name, a '**' path) gives the same accepted or refused verdict from the typed writer of Story s1 and from the preview check, with the same reason words`
  - Fixtures: `temporary settings file and real typed store`, `real temporary git repository builder with committed, ignored and nested-clone content, with git configuration isolated from the machine`, `stand-in language unit that claims some files`, `stand-in model for the settler`
- **contract** — Keep the daemon and the two clients on one payload by having all of them read the same fixture, and keep the wording the reporter relies on.
  - Subjects: `src/config/__tests__/review-settings-contract.test.ts: every sample in review-settings-screen.json (ready with all seven sections, ready with reviewOnly null, ready with defaults, pattern rows and approved rows, the screen after an undo, a waiting, a running and a failed run, a waiting set-up, a set-up failure, a cleanup list, unreadable, each refusal code) is produced exactly by the daemon handlers over the matching stand-in state`, `vscode-plugin/src/panels/__tests__/review-settings-contract.test.ts: the extension's gateway parses every fixture response into its types, including reviewOnly null, undoneAt, rows, runs, setup and the cleanup list, and rejects a response with a missing required field`, `src/cli/__tests__/review-settings-model.test.ts: the terminal model turns every fixture screen into rows without loss, under the daemon's headings`, `the fixture's headings (Project tooling, Registry mirrors, Private name patterns, Not source, Pending pattern approvals, Approved patterns, Languages) are the ones both clients draw, and the howToDeclare sentence of the reporter names the Registry mirrors heading and Review settings`, `a ready payload without the reviewOnly, approved or languages field is treated by each client as a daemon too old, never as off or empty, and an unknown extra field is ignored`
  - Fixtures: `src/config/__tests__/fixtures/review-settings-screen.json`
- **unit** — Prove the VS Code panel opens in the editor, offers the repository dropdown, shows the screen model and sends the right calls, and that repository text cannot act as markup.
  - Subjects: `vscode-plugin/src/panels/__tests__/review-settings.test.ts: the command opens the screen as a panel in the active editor column, and the extension contributes no sidebar view or view container for it`, `vscode-plugin/src/panels/__tests__/review-settings.test.ts: the dropdown lists every registered repository by name and path after 'Choose a repository', nothing is shown until one is chosen, and choosing one calls get for it`, `review-settings.test.ts: with no registered repository, a failed repo.list and a repository removed since the list was read each show their message with no editing control, the last reading the list again`, `review-settings.test.ts: choosing another repository asks before discarding unsaved list text, an answer for the repository no longer chosen is not drawn, and every change sends the repository of the drawn screen`, `review-settings.test.ts: the panel shows the seven sections together, from one get, with the fixed headings, for a ready payload`, `review-settings.test.ts: for a payload with reviewOnly null the panel draws only Pending pattern approvals, Approved patterns and Languages, with their controls working, and offers no permission, mirror, private name, not-source or preview control`, `review-settings.test.ts: an unreadable payload shows its detail and no editing control, and a daemon that answers method-not-found shows the too-old message and no editing control`, `review-settings.test.ts: pending files show as closed rows of pattern, language, tool version and count that open to their files; Approve on a row or a language asks for confirmation with the count and sends exactly those not undone`, `review-settings.test.ts: an undone file is marked with its date, Approve again sends only that file, and a language with only undone files offers no bulk Approve`, `review-settings.test.ts: approved rows open to files with their times; Undo approval for a file, a row and a language each ask for confirmation and send exactly those files`, `review-settings.test.ts: a 'refused' answer to an approval or an undo reloads the screen and shows the writer's words; nothing is shown as done`, `review-settings.test.ts: turning the tooling permission on asks for consent through the existing consent gate and sends nothing when the person declines; turning it off sends at once`, `review-settings.test.ts: a not-source preview shows the files, the total, 'more' when truncated, 'may be incomplete' when incomplete and the covers-nothing note; an invalid verdict disables Save for that pattern; Save sends set-not-source with every pattern in the list`, `review-settings.test.ts: the mirrors, private name patterns and not-source lists can be added to and removed from, each Save sends one change with basedOn and the screen is replaced by the returned one`, `review-settings.test.ts: an outdated save shows 'changed elsewhere, reload', keeps the typed text and offers to reload; a refused private name pattern shows the writer's words`, `review-settings.test.ts: Clean up lists files and versions, asks to confirm and sends exactly that list; with nothing to remove it says so and sends nothing; declining sends nothing`, `review-settings.test.ts: Generate again shows waiting then running and disables that language meanwhile, shows busy, finished or failed with the reason, and reads the screen again while anything waits or runs without replacing unsaved text or its basedOn`, `review-settings.test.ts: a waiting or running set-up is shown with its button usable and keeps the panel reading again until it ends`, `review-settings.test.ts: a language with set-up failed shows 'set-up failed, not retrying' with the reason and can still be generated again`, `review-settings.test.ts: repository names, file names, patterns, hosts, language ids and refusal details holding markup such as '<img onerror>', '&amp;' and a closing script tag are drawn as text, and the stored path is what is sent back`
  - Fixtures: `the shared review-settings-screen.json fixture`, `stand-in gateway that records calls and answers from the fixture`, `the existing consent gate stand-in of repo-config.test.ts`, `stand-in panel host that records the view type and column`
- **unit** — Prove the terminal screen: the repository chooser, the same sections and calls with the flag on and off, confirmations, long lists and hostile text.
  - Subjects: `review-settings-modal.test.ts: 'v' on the Repos pane opens the screen with the selected repository chosen, shows the seven sections from one get, captures global keys while open, and Esc closes it`, `review-settings-modal.test.ts: for a payload with reviewOnly null only Pending pattern approvals, Approved patterns and Languages are drawn and no key edits a review-only setting`, `review-settings-modal.test.ts: the repository row lists the registered repositories, picking another loads its screen, a late answer for the previous one is not drawn and every change names the drawn repository`, `review-settings-modal.test.ts: 's' still opens the tracker settings modal and the other Repos pane and global keys behave as before`, `review-settings-modal.test.ts: pattern rows show their counts and open on Enter; approving a row or a language asks for confirmation and sends exactly the files not undone; declining sends nothing`, `review-settings-modal.test.ts: an undone file is marked and its approve-again key asks for confirmation and sends only that file`, `review-settings-modal.test.ts: undoing a file, a row and a language of approved files each ask for confirmation, send exactly those files and redraw from the returned screen`, `review-settings-modal.test.ts: turning project tooling on asks for confirmation, turning it off does not`, `review-settings-modal.test.ts: adding and removing a mirror, a private name pattern and a not-source pattern sends the whole list with its basedOn; an outdated save shows the refusal and keeps the typed text; a not-source preview shows files, total and flags`, `review-settings-modal.test.ts: the cleanup key lists files and versions, asks to confirm and sends exactly that list, and with nothing to remove says so`, `review-settings-modal.test.ts: generate again returns at once, shows waiting, running, finished or failed, shows a set-up's waiting or running, reads the screen again while anything waits or runs, stops when the screen is closed and shows set-up failed with its reason`, `review-settings-modal.test.ts: a refusal shows the writer's words and reloads; an unreadable record, a daemon without the methods and a lost connection show their message with no editing key accepted`, `review-settings-model.test.ts: repository names, file names, patterns, hosts, language ids and refusal details holding escape sequences, carriage returns, bidirectional controls, zero-width characters and unpaired surrogates are turned into visible codes, and no such character reaches a rendered frame`, `review-settings-model.test.ts: a row with hundreds of pending files gives a scrolling list that states the total and can reach the last file`
  - Fixtures: `the shared review-settings-screen.json fixture`, `faked Services facade with the five review settings members and the repository list, as settings-modal.test.ts fakes the config group`, `ink render helper already used by the terminal tests`
- **smoke** — Look at the two real screens once, since the tests cannot judge layout.
  - Subjects: `with two registered sandbox repositories holding pending and approved files, open Review settings in VS Code and the terminal UI, with the flag off as shipped and once with it on in a development build, choose each repository, read the sections, approve a row, undo, approve again, delete an approved file and clean up, generate two languages again to see one wait, and record what was seen per client; reported by the builder, not run by the gate`
  - Fixtures: `two sandbox repositories with prepared review settings records`
- **unit** — Prove nothing else moved: the flat repository settings, the repo fields catalogue and the evaluator's file stay pure.
  - Subjects: `the existing repo-settings.test.ts, the repo-fields-contract tests in the daemon and VS Code, and the terminal settings model and modal tests pass unchanged`, `stop-evaluator.ts imports only the coverage types and the reporter's error from the module, and holds no clock, file, network, settings, flag or model call`, `a type fixture in __type-tests__ shows that StopEvaluator offers evaluate and nothing else, that StopEvaluatorFactory offers create, and that a StopReason without resolveBy, a ResolveBy of another kind or an approve-patterns remedy with a tool version does not compile`
  - Fixtures: `the module's type-test project setup already used by types.test.ts`

**Acceptance mapping**

| Criterion | Proving tests |
| :--- | :--- |
| `ac32` | `stop-evaluator.test.ts: an entry in each of the unaccounted, held, unavailable, refused and failed states gives exactly one StopReason carrying its cause, subject, path, the fixed missing sentence followed by its detail, and the remedies fixed for its cause; a table-driven case covers each of the fifteen failing causes`, `stop-evaluator.test.ts: the remedy list of each of the fifteen causes equals the table in the LLD, in order, and tooling-refused names the tooling-permission setting, file-unaccounted names the not-source setting and every cause that has a remedy names at least one`, `stop-evaluator.test.ts: an entry's own toResolve text is kept as given, and a blank or all-blank toResolve is replaced by a sentence built from the remedies, so no stop has an empty instruction` |
| `ac33` | `stop-evaluator.test.ts: an entry in each of the unaccounted, held, unavailable, refused and failed states gives exactly one StopReason carrying its cause, subject, path, the fixed missing sentence followed by its detail, and the remedies fixed for its cause; a table-driven case covers each of the fifteen failing causes`, `stop-evaluator.test.ts: a held entry gets an approve-patterns remedy naming its language and nothing else; an unaccounted patterns-held file gets one per language with a held entry at a containing folder, in language id order, with the folders '', '.' and './' meaning the root` |
| `ac34` | `stop-evaluator.test.ts: an entry in each of the unaccounted, held, unavailable, refused and failed states gives exactly one StopReason carrying its cause, subject, path, the fixed missing sentence followed by its detail, and the remedies fixed for its cause; a table-driven case covers each of the fifteen failing causes`, `stop-evaluator.test.ts: one entry in a failing state beside any number of limits gives 'stopped' with exactly that one stop` |
| `ac35` | `stop-evaluator.test.ts: a ledger of only audited, in-repository, skipped and not-checked entries gives 'complete' whose limits are every not-checked entry in order, and none of the limits is in any stop`, `stop-evaluator.test.ts: git-url, tarball-url, source-not-accessible, undeclared-proxy and source-undetermined not-checked entries, a skipped ignored link and a skipped approved drop are limits or skipped, never stops`, `stop-evaluator.test.ts: no argument, option or ledger field turns a stop into 'complete': evaluate takes one parameter, the factory takes none, and a ledger entry carrying an extra 'ignore' or 'allow' field changes nothing` |
| `ac36` | `vscode-plugin/src/panels/__tests__/review-settings.test.ts: the command opens the screen as a panel in the active editor column, and the extension contributes no sidebar view or view container for it`, `vscode-plugin/src/panels/__tests__/review-settings.test.ts: the dropdown lists every registered repository by name and path after 'Choose a repository', nothing is shown until one is chosen, and choosing one calls get for it`, `review-settings.test.ts: the panel shows the seven sections together, from one get, with the fixed headings, for a ready payload`, `src/cli/__tests__/review-settings-modal.test.ts: 'v' on the Repos pane opens the screen with the selected repository chosen, shows the seven sections from one get, captures global keys while open, and Esc closes it`, `review-settings.test.ts: pending files show as closed rows of pattern, language, tool version and count that open to their files; Approve on a row or a language asks for confirmation with the count and sends exactly those not undone`, `review-settings.test.ts: an undone file is marked with its date, Approve again sends only that file, and a language with only undone files offers no bulk Approve`, `review-settings.test.ts: approved rows open to files with their times; Undo approval for a file, a row and a language each ask for confirmation and send exactly those files`, `review-settings.test.ts: Clean up lists files and versions, asks to confirm and sends exactly that list; with nothing to remove it says so and sends nothing; declining sends nothing`, `review-settings.test.ts: for a payload with reviewOnly null the panel draws only Pending pattern approvals, Approved patterns and Languages, with their controls working, and offers no permission, mirror, private name, not-source or preview control`, `review-settings.test.ts: Generate again shows waiting then running and disables that language meanwhile, shows busy, finished or failed with the reason, and reads the screen again while anything waits or runs without replacing unsaved text or its basedOn`, `review-settings-rpc.integration.test.ts: approving the pending files moves them to approved and the stored versions read as active; undoing one moves that file back to pending marked as undone and its versions read as held, a second undo is refused, and approving it again removes the mark`, `review-settings-no-agent-path.test.ts: no registered MCP tool, tool name, tool description or handler in src/mcp references a repo.reviewSettings method or the review settings writer, and no insrc_* tool writes the tooling permission, an approval or its undo`, `src/config/__tests__/review-settings-contract.test.ts: every sample in review-settings-screen.json (ready with all seven sections, ready with reviewOnly null, ready with defaults, pattern rows and approved rows, the screen after an undo, a waiting, a running and a failed run, a waiting set-up, a set-up failure, a cleanup list, unreadable, each refusal code) is produced exactly by the daemon handlers over the matching stand-in state` |

## 8. Migration

**State before:** No code decides whether coverage is enough: the module's coverage.ts is types only and nothing evaluates a ledger. The daemon exposes repository settings only as flat rows through repo.settings.get and repo.settings.set, and lists registered repositories through repo.list. It has no queue for language runs and no REVIEW_ENABLED constant, and repo.reviewSettings is not among the families served on the shared-state thread. The VS Code repository configuration panel already has a repository dropdown and opens as an editor panel. The terminal UI changes the flat rows through RepoSettingsModal, opened with 's' on the Repos pane. Stories s1 to s5 are built before this one: the sc2 and sc4 types, the typed review-settings writer, the permission gate, the pattern settler, the gatherer and the coverage reporter.

**State after:** The language-coverage module holds one more pure file, stop-evaluator.ts, that nothing calls until Story s9 does. The daemon has one run queue with a time limit setting, the REVIEW_ENABLED constant set to false, and five IPC-only methods (repo.reviewSettings.get, apply, cleanupPlan, previewNotSource and regenerate) on the shared-state thread, each with an audit entry; no MCP tool reaches them. VS Code, as an editor panel, and the terminal UI each have a Review settings screen with a repository dropdown that, as shipped, shows pending approvals, approved patterns and languages, both reading one shared fixture. The JetBrains plugin is not changed. repo.list, repo.settings.get, repo.settings.set, config.catalog's shape, the repoFields table and the terminal tracker settings modal are unchanged; the config catalogue gains one row.

**Zero downtime:** yes — **Data rewrite:** no

**Steps**

1. Confirm the sc9 approve-patterns remedy amendment is approved, then add stop-evaluator.ts to the language-coverage module with the evaluator, its factory, the fixed cause table, the approve remedy rule, its type fixture and the unit tests. Nothing imports it yet. — ↩ rollbackable _(needs: `AMD-ceb5eb0d010941f0-17 is approved.`)_
2. Confirm what the screens rely on is built by its owners: in s1 the writer's basedOn refusal, clean-up, set-bootstrap-result, inUseKeys and the private name check; in s3 the recording of versions in use; in s4 the gatherer's scopeFiles. This Story builds none of them. — ↩ rollbackable _(needs: `AMD-ceb5eb0d010941f0-14, -16, -20 and -22 are approved, and Stories s1 to s5 are built.`)_
3. Add the REVIEW_ENABLED constant, the review.bootstrap.timeoutMinutes catalogue row and the run queue that reads it, with their tests. Nothing uses them yet. — ↩ rollbackable
4. Add the daemon's review settings handlers with the screen, row, change, cleanup, preview and services types, the grouping by default pattern line, the cleanup list and its check, the preview overlay store, the flag rules and the queued regeneration, with unit tests over stand-in parts. Nothing registers them yet. — ↩ rollbackable _(needs: `AMD-ceb5eb0d010941f0-5 (s6 consumes sc7) is approved.`)_
5. Add the shared review-settings-screen.json fixture, the daemon contract test that produces it from the handlers and the pattern-cases test that holds the writer and the preview check to one verdict table. — ↩ rollbackable
6. Build the services parts and the one queue once in the daemon's handler runtime, add 'repo.reviewSettings.' to the shared-state families, register the five handlers as session-class methods, add the five audit entries and the integration and no-agent-path tests. This is the first step that makes the methods callable; it is the shared wiring Stories s9 and s12 reuse. — ↩ rollbackable
7. Add the five gateway calls, the Review settings editor panel with its repository dropdown and the command that opens it to the VS Code extension, adding no sidebar view, reusing the consent gate for turning permission on and a confirmation for approving, undoing and cleaning up, with its tests. — ↩ rollbackable
8. Add the five terminal service members, the pure review settings model, the Review settings modal with its repository chooser and the 'v' key with its hint on the Repos pane, with the terminal tests. — ↩ rollbackable
9. Run the daemon, terminal and VS Code suites together, with the existing repository settings tests unchanged and the module's type tests, then look at the two screens once and record what was seen. — ↩ rollbackable

**Backward compat:** Everything is additive to what is released. repo.list, repo.settings.get, repo.settings.set, config.catalog and the repoFields table are not changed, and the 's' key still opens the tracker settings modal. The five new methods are unknown to an older daemon: a newer client gets 'method not found' and says the daemon is too old, and an older client simply has no screen. The JetBrains plugin calls none of them and behaves as before. The evaluator has no caller until Story s9, and no released code reads the earlier remedy shape. Rolling the code back leaves any stored review record and the timeout setting in place and unused; a cleanup, once confirmed, is not undone by a rollback, but removes only entries for files that did not exist and versions not in use.

## 9. Alternatives considered

### 9.1 a1: The daemon builds the grouped screen; one added read method lists the cleanup; run state is part of the screen — **CHOSEN**

Keep the four methods, add one that lists what a cleanup would remove, and let get answer grouped rows, waiting and running runs and set-up failures.

The daemon groups pending and approved files by the default pattern line that covers each, so both clients draw the same rows. A fifth method, cleanupPlan, lists the approvals of deleted files and the saved patterns of versions not in use; the confirmed list goes back through apply as a clean-up change. Generate again runs on the one queue, and get reports each language's run and set-up status while clients read it again during a run. The review-only settings are left out while the flag is off. VS Code opens the screen as an editor panel.

### 9.2 a2: Everything in get, with no added method

Each read of the screen also computes what a cleanup would remove, so the button only confirms a list already held.

As the first shape, but get computes the cleanup list every time, checking every recorded path on disk, and the clients show it when the button is pressed.

**Rejected because:** The cleanup list shown may be out of date, every read checks every recorded file on disk, and decision 55 names the cleanup as its own daemon method.

### 9.3 a3: A job interface for regeneration and a one-call cleanup

Regenerate returns a job id read through a status method, and cleanup is one method with a dry-run switch that also writes.

regenerate returns a job id; a separate status method answers for a job. cleanup with dryRun lists what it would remove and without it removes, writing outside apply.

**Rejected because:** Its cleanup writes the settings record outside the one change path, breaking sc4's single writer, and a client that loses the job id cannot show a running regeneration.

## 10. UX

- [UX mock](./ux-mock.html)

## 11. References

- **[[c6]]** `doc` `docs/standalone/complete-language-coverage-across-reviews-E20261202ce5d9546/SPEC.md:13` — "requiring explicit approval before executing project code"
- **[[c12]]** `stakeholder` `user decision in chat on when the stop is enforced` — "go with option 1"
- **[[c30]]** `doc` `docs/plans/language-coverage-decisions.md:222` — "**Files that would drop out hold the review:**"
- **[[c33]]** `doc` `docs/plans/language-coverage-decisions.md:241` — "**A language that is not fully supported is an error:**"
- **[[c34]]** `doc` `docs/plans/language-coverage-decisions.md:247` — "**Every file must be accounted for:**"
- **[[c43]]** `doc` `docs/plans/language-coverage-decisions.md:32` — "**`.gitignore` decides what is skipped:**"
- **[[c44]]** `code` `src/workflow/config/repo-config-store.ts:46` — "export type EntryPatch = Readonly<Record<string, string | boolean | null>>;"
- **[[c60]]** `code` `src/workflow/language-coverage/coverage.ts:27` — "export type CoverageEntry ="
- **[[c62]]** `code` `src/daemon/repo-settings.ts:408` — "export function createRepoSettingsHandlers(deps: RepoSettingsDeps): RpcHandlers {"
- **[[c63]]** `code` `src/daemon/handler-runtime.ts:35` — "const SELF_GATED_METHODS: ReadonlySet<string> = new Set(['workflow.approve', 'workflow.approvePipeline', 'repo.settings.set']);"
- **[[c65]]** `code` `vscode-plugin/src/panels/repo-config.ts:189` — "export function renderRepoConfig(deps: RepoConfigRendererDeps): RepoConfigRenderer {"
- **[[c70]]** `code` `src/cli/panes/ReposPane.tsx:110` — "input === 's' && current !== undefined"
- **[[c71]]** `doc` `docs/plans/language-coverage-decisions.md:294` — "**Approving the drop is enough**"
- **[[c72]]** `doc` `docs/epics/language-owned-coverage-foundation-reviews-E20261205ceb5eb0d/S001/LLD.md:199` — "approve-patterns adds the named files to the language's approvedDrops"
- **[[c73]]** `stakeholder` `user decision in chat on the terminal screen` — "this screen should also be available in the TUI"
- **[[c74]]** `stakeholder` `user decision in chat on approved patterns and undo` — "Should it have an "Approved patterns" section, listing the dropped files, with an "Undo approval" button? - yes"
- **[[c76]]** `doc` `docs/plans/language-coverage-decisions.md:288` — "**Approvals are per repository and language**"
- **[[c77]]** `doc` `docs/plans/language-coverage-decisions.md:298` — "**An undone approval is not given again by the card**"
- **[[c78]]** `doc` `docs/plans/language-coverage-decisions.md:302` — "**Choose the repository in Review settings**"
- **[[c79]]** `doc` `docs/plans/language-coverage-decisions.md:304` — "**JetBrains is parked**"
- **[[c80]]** `doc` `docs/plans/language-coverage-decisions.md:320` — "**Approvals of deleted files stay until someone cleans up**"
- **[[c81]]** `doc` `docs/plans/language-coverage-decisions.md:321` — "**Old tool versions are left out of the pending list, and the cleanup removes them**"
- **[[c82]]** `doc` `docs/plans/language-coverage-decisions.md:322` — "**Pending approvals are shown grouped by pattern; every pattern is gitignore-style**"
- **[[c83]]** `doc` `docs/plans/language-coverage-decisions.md:323` — "**An outdated save is refused**"
- **[[c84]]** `doc` `docs/plans/language-coverage-decisions.md:324` — "**Regenerate runs in the background, with no Stop button**"
- **[[c85]]** `doc` `docs/plans/language-coverage-decisions.md:325` — "**No socket-level check on the Review settings methods**"
- **[[c86]]** `doc` `docs/plans/language-coverage-decisions.md:330` — "**A language that fails three bootstraps in a row is no longer retried automatically**"
- **[[c87]]** `doc` `docs/plans/language-coverage-decisions.md:332` — "**The not-source rule is the shared pattern check**"
- **[[c88]]** `doc` `docs/plans/language-coverage-decisions.md:333` — "**The tool versions in use are recorded at each settlement**"
- **[[c89]]** `doc` `docs/plans/language-coverage-decisions.md:335` — "**Private name patterns are gitignore-style and checked on save**"
- **[[c90]]** `doc` `docs/plans/language-coverage-decisions.md:336` — "**"Generate again" is how a failed set-up is retried by hand**"
- **[[c91]]** `doc` `docs/plans/language-coverage-decisions.md:400` — "**"Generate again" waits in the same one-at-a-time queue as set-up runs**"
- **[[c92]]** `doc` `docs/plans/language-coverage-decisions.md:430` — "**One flag, `REVIEW_ENABLED`, keeps the security review parts dormant**"
- **[[c93]]** `doc` `docs/plans/language-coverage-decisions.md:442` — "**The set-up controls of Review settings stay available while `REVIEW_ENABLED` is false**"
- **[[c94]]** `doc` `docs/plans/language-coverage-decisions.md:463` — "**Undoing an approval does not reopen completed reviews**"
- **[[c95]]** `doc` `docs/plans/language-coverage-decisions.md:467` — "**A Generate again run has the same time limit as a set-up run**"
- **[[c96]]** `doc` `docs/epics/language-owned-coverage-foundation-reviews-E20261205ceb5eb0d/S012/LLD.md:313` — "ReviewRunQueue (the sixth design's one queue)"
- **[[c97]]** `code` `src/daemon/threads/method-class.ts:346` — "const SHARED_STATE_FAMILIES = ['chat.', 'todos.', 'understanding.', 'models.'] as const;"
- **[[c98]]** `code` `src/config/config-catalog.ts:119` — "path: 'review.maxJsonBytes', type: 'number'"
- **[[c99]]** `doc` `docs/plans/language-coverage-decisions.md:482` — "**Review settings opens as an editor panel in VS Code**"
- **[[c100]]** `code` `vscode-plugin/src/extension.ts:484` — "const panel = vscode.window.createWebviewPanel(viewType, title, vscode.ViewColumn.Active, { enableScripts: true });"

## 12. Open questions

- AMD-ceb5eb0d010941f0-20 (sc4 inUseKeys) and -22 (sc7 scopeFiles) are still drafts and must be approved before this Story is built; -5, -14, -16 and -17 are approved; -6 and -13 are obsolete and must not be approved.
- The screen differs from the DEF criterion ac36 ('either IDE client') and the HLD s6 boundary ('both IDE clients'): JetBrains is parked by decision 51, the terminal UI is added, and while REVIEW_ENABLED is false the review-only settings are not shown (decision 92). The boundary also says this surface is the only way a person records an approval, which Story s12's chat card goes beyond. DEF constraints k28 and k29 and the HLD still tie approvals to a tool version. The DEF and HLD need a back-flow.
- The evaluator raises a CoverageLedgerError for an empty ledger so nothing completes on no record; Story s9 must decide how a scope with no file at all is reported.
- The reporter's fixed 'how to declare' sentence (Story s5) must name the 'Registry mirrors' heading and 'Review settings', because a test here checks that.
- The run queue, the REVIEW_ENABLED constant, the time limit setting and the daemon wiring are built here first and used by Stories s9, s11 and s12, though none of them is in an HLD shared contract; the order of those builds should be fixed in the plan.
- Design readings to confirm at the sanity check: Clean up stays available while the flag is off, because it belongs to pattern approvals; and a set-up job that names no languages shows as waiting or running on every language of its repository.
- Self-check limits: the repo.reviewSettings method names appear in no HLD sketch, the code facts come from direct reads and not from the analyzer, the invariants cite decisions rather than analyzer bundles, the alternatives were not scored against each Epic constraint, and the diagrams and card were not rendered and looked at.
