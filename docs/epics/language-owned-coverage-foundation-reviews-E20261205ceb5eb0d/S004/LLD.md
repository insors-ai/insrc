<!-- insrc:artifact LLD-ceb5eb0d010941f0-s4 -->

# LLD: STORY-ceb5eb0d010941f0-s4 — Account for every file in a review's scope

## Summary

**Epic:** `language-owned-coverage-foundation-reviews`
**HLD base run:** `wf-1796474811055-9c4l91`
**HLD effective hash:** `f5839fc48dbc...`
**Tracker:** [insors-ai/insrc#536](https://github.com/insors-ai/insrc/issues/536)

This Story builds the gatherer: the one place that takes a whole root, walks it once, asks every registered language to claim what it can, and returns every outcome in a coverage ledger. The walk records each skip (source-control folders, folders .gitignore leaves out, folders a language never enters), each link and each folder it could not read, by name, and judges a nested clone by its own .gitignore files and its own committed files; a file that no language claims, no rule skips and no approved not-source pattern covers is named as unaccounted, which fails the review. A language that throws, runs over time or cannot run is recorded against that language and never hides the others. The walk's file view is also what the pattern settler and every handler read, so all of them see exactly the files the review accounts for.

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
10. [References](#10-references)

## 1. HLD context

> See **HLD-ceb5eb0d010941f0** § 2. Framework summary

**Rollout phase:** Phase C: patterns and file accounting
**Owns:** `sc7` (Gathering and file accounting)
**Consumes:** `sc1` (Language unit and handlers), `sc2` (Coverage ledger vocabulary), `sc3` (Coordinate, source, graph and version model), `sc4` (Per-repository review settings), `sc5` (Tooling permission gate), `sc6` (Pattern settlement)

**Adjacent scope (owned by other stories — do NOT implement here):**
- `s1`: Reworking the existing module and its draft test units to the handler contract, including removal of the shared marker catalogue and any shared file-name rule; the description schema and its checker; the registry's refusal messages; the shipped list of units; the schema-version rule; the semver, Go module and custom orderings; how the review settings record is stored under the repository's own entry in the daemon's settings file, validated on read and written on the existing serialised writer queue with a new typed writer beside the flat key writer. — owns `sc1`, `sc2`, `sc3`, `sc4`
- `s2`: The private copy tooling runs in and its record of copied bytes, the Linux sandbox, the macOS sandbox, the Windows Subsystem for Linux 2 protections, the hiding of home folders, other disks and shares, the recorded list of proven platforms and how each platform is proven on a real machine before it is recorded, cancellation and the guidance for enabling permission. — owns `sc5`
- `s3`: Running machine tools from outside the repository and reading pinned versions; the model service behind PatternModel and which model role it uses; the check that each generated pattern is a valid, bounded pattern; the comparison of default and generated matches and the hold; when new patterns are generated; and the trial of generation against a real model that must succeed before generated patterns are relied on, with the design reworked if it fails. — owns `sc6`
- `s5`: The rules that put each entry under exactly one heading, heading wording, the per-host tally, the naming of skipped content and generated patterns, the all-covered line, the rendered text and its escaping. — owns `sc8`
- `s6`: Which causes stop and which are declared limits, the wording of what is missing, and the Review settings surface in both IDE clients that shows permission, mirrors, private name patterns, approved not-source patterns and pending pattern approvals together, lets the user change them and ask for regeneration, and is the only way a person records an approval. — owns `sc9`
- `s7`: The advisory service and batching, the source-to-outcome rules including private name patterns and how an undeclared registry is explained, matching a version against a range with the language's comparer, retry, timeout and cancellation. — owns `sc10`
- `s8`: How the commit's objects are written without a checkout; how links, submodules and large-file pointers are materialised or recorded as unavailable; how named files are checked and copied; how left-out content is listed; where the folder lives and how abandoned ones are removed; keeping the registered repository's path on the copy so that repository's settings apply; keeping the freshness pause for named files; the translation of the analyze tools' paths and the confirmation of findings against the snapshot's files. — owns `sc11`
- `s9`: The order of the audit; how each advisory outcome and each left-out path becomes a ledger entry; changing the review rounds and report to run on the snapshot and take a complete audit; the failed answer and the record kept in the repository; cancellation through the step; and removing the handler's call to the previous collector, with no flag. The previous collector stays in the repository unused by the review. — owns `sc12`
- `s10`: The case list and example layout with its required cases, how a missing tool, model or service makes a case skipped, the rule that completeness needs every case passed, the check that no credential reaches a generation prompt, the stand-in advisory transport and the report language epics attach to their approvals. — owns `sc13`
- `s11`: Switching the build gate, package tool and analyzer to the registry after TypeScript support is fully built: asking the tool's version in the repository and using that version's listed commands, running each language's typecheck and tests where languages share a folder, per-language command settings that override them, keeping explicitly set commands, the package tool's error for an unsupported language, the analyzer's unknown test status, and the tests that pin today's behaviour until the switch.

## 2. Contract details

**Surface level:** internal-shared

### 2.1 `GathererFactory.create`

```typescript
create(parts: { readonly registry: LanguageRegistry; readonly settings: ReviewSettingsStore; readonly settler: PatternSettler; readonly gates: PermissionGateFactory; readonly sweepTimeoutMs?: number; readonly readMaxBytes?: number }): Gatherer
```

**Parameters:**
- `parts: { registry: LanguageRegistry; settings: ReviewSettingsStore; settler: PatternSettler; gates: PermissionGateFactory; sweepTimeoutMs?: number; readMaxBytes?: number }` — The collaborators the gatherer reads, none created inside it, and two optional limits: sweepTimeoutMs (default 120000) and readMaxBytes (default 67108864).

**Returns:** `Gatherer` — A gatherer holding no state between calls, so one may serve concurrent gathers over different roots.

**Errors:**
- `RangeError` when sweepTimeoutMs or readMaxBytes is given and is not a positive integer, or sweepTimeoutMs is over 2147483647 (the longest a timer can run).

**Preconditions:**
- Every collaborator is supplied.

**Postconditions:**
- Nothing is read or written until gather is called.
- An omitted limit takes its default.

### 2.2 `Gatherer.gather`

```typescript
gather(request: GatherRequest): Promise<GatherResult>
```

**Parameters:**
- `request: GatherRequest` — settingsRepo (the registered repository whose settings apply), root (the tree to walk), ignoreRules, patterns, graphs and an optional AbortSignal.

**Returns:** `Promise<GatherResult>` — One UnitRun per registered unit, in languageId order, and a ledger with one entry for every skip, gap, failure, hold and unaccounted file. Entries are sorted by path then languageId, so the result does not depend on registry order. The gatherer never decides pass or fail; a ledger entry whose state is unaccounted, held, unavailable, refused or failed means the review cannot complete.

**Errors:**
- `AbortError` when request.signal aborted at any point; nothing partial is returned and open tooling sessions are closed.
- `InvalidGatherRequest` when root is not an absolute path to an existing directory, or settingsRepo is not a registered repository. These are caller mistakes, not coverage outcomes.

**Preconditions:**
- root is a directory, and settingsRepo names a registered repository.
- With ignoreRules 'gitignore', root should be a git working tree; if it is not, or `git ls-files --cached` fails or exceeds its listing limit, that is recorded as a walk-incomplete entry, not thrown.

**Postconditions:**
- The review settings are read once, first. An unreadable record yields every unit as could-not-run and one failed entry with cause settings-unreadable; nothing else runs.
- The root is walked once, depth first, entries sorted by name. Source-control folders (.git, .hg, .svn, file or folder) are skipped with 'source-control' and never read. With 'gitignore' the root's and nested .gitignore files apply through the `ignore` package, and a file git lists as committed is always kept; an ignored folder with no committed file inside is skipped whole with 'ignored' and the matching rule named; with 'none' no .gitignore rule applies and no git call is made. Other skip and link rules apply to both.
- With 'gitignore', a folder that holds its own .git entry is a nested clone. When the outer rules ignore the clone's folder and the outer repository tracks nothing in it, it is skipped whole as 'ignored' and not entered. Otherwise the clone is walked with its own .gitignore files and its own committed-file list, from `git ls-files --cached` run in the clone; the outer rules are not applied inside it, and its own .git is skipped as source-control. If that call fails, the clone folder is one unaccounted entry (cause walk-incomplete) carrying the git failure, the walk goes on with its siblings, and every unit still runs. With 'none' a folder with its own .git is an ordinary folder.
- A directory that cannot be read, a file whose type cannot be read and a file that is not a regular file each yield an unaccounted entry (walk-incomplete or file-unaccounted) naming the path and the system error. Nothing is skipped without an entry.
- No link is followed. Each link is classified after claiming: it is a gap (unaccounted, cause link-not-followed) when it leads outside root, cannot be resolved, leads into a skipped or never-entered folder, or its own path is one a unit says is relevant; except a link that is uncommitted and ignored by .gitignore, which is skipped as 'ignored' and named. A link to something inside root that is not skipped and not relevant adds no entry, because the content it points to is walked under its own path.
- The registry's refusals each yield a refused entry (language-not-supported) naming what is missing. The units are then run one at a time, never in parallel. For each unit: settle with mode 'settle' or 'stored-only' (from request.patterns), tooling from the gate for (settingsRepo, root) and the walk's file view; held scopes yield held entries (patterns-held) and unavailable scopes yield unavailable entries (patterns-unavailable); only 'ready' scopes are used for claiming; each ready scope's generated groups are copied to ledger.generatedPatterns.
- For a unit, claimProjects is asked for every walked directory inside a ready scope, with the sets of the scopes that enclose it. A claim is checked: same languageId, a project kind the descriptor declares, a directory that was walked, and manifests and lockfiles that are in the walk. A bad claim fails that unit with its detail named.
- Each non-skipped file is asked of every unit whose ready scope covers it through isRelevant, except files inside a folder that the unit itself declares never-entered within one of its own claimed projects. A file claimed by any unit is accounted. A never-entered folder no unit claims into yields one 'never-entered' skip naming the folder and the declaring language.
- A remaining file that matches an approved not-source pattern is skipped as 'approved-not-source' naming the pattern. Patterns are gitignore-style and are matched with the `ignore` package. Any other remaining file is unaccounted with cause file-unaccounted, or with cause patterns-held or patterns-unavailable when it lies inside a held or unavailable scope. Claims win over approvals; the approval never hides a claimed file.
- With graphs true, each claimed project is read once, in unit and project order: readGraph for a 'files' project kind, or resolveWithTooling inside a session from the gate for a 'tooling' kind, each bounded by the kind's graphTimeoutMs. A refusal yields a refused entry (tooling-refused) and a graph with established false and the reason; a throw or over-time call yields established false, a failed entry (unit-failed) and a failed unit, and the remaining projects still run. A graph a handler itself returns as not established is passed through unchanged and no entry is written for it here: the audit Story writes that entry.
- claimProjects and isRelevant sweeps are each bounded by sweepTimeoutMs per unit (default 120 s). A call that overruns is abandoned: handlers take no abort signal, so the call finishes in the background, its late result or late rejection is discarded and logged, and the unit is failed naming the phase. Settling has no gatherer deadline, since the settler bounds its own work, but is abortable. A handler that throws fails that unit only. A sweep is never split per file, so no per-file timer is created.
- Cancelling aborts the settler and every session, abandons running handlers, and rejects; it does not return a partial ledger.
- The request has no way to narrow the walk, so the whole of the root is accounted whatever files the review was asked about.

### 2.3 `RepositoryFiles.list`

```typescript
list(directory: string): readonly string[]
```

**Parameters:**
- `directory: string` — Repository-relative path with '/' separators, ending in '/', or '' for the root.

**Returns:** `readonly string[]` — Names of the entries the walk kept directly in that directory, relative to root, directories ending in '/', sorted. Skipped, ignored and unreadable entries are not listed.

**Errors:**
- `RangeError` when directory is not a walked, kept directory.

**Preconditions:**
- The walk has finished.

**Postconditions:**
- The answer comes from the walk's record, with no file-system call, and is the same on every call.

### 2.4 `RepositoryFiles.read`

```typescript
read(path: string): Promise<string>
```

**Parameters:**
- `path: string` — Repository-relative path of a kept file.

**Returns:** `Promise<string>` — The file's text, read as UTF-8.

**Errors:**
- `RangeError` when path is not a kept file of the walk, so a skipped file, a link or a path outside root cannot be read.
- `Error` when the file changed type since the walk, is over readMaxBytes (default 64 MiB), or cannot be read; the message names the path and the cause.

**Preconditions:**
- The walk has finished.

**Postconditions:**
- The file is opened without following a link where the platform allows it and must still be a regular file, so a file swapped for a link after the walk is refused.

### 2.5 `PatternSettler.settle`

```typescript
settle(request: SettleRequest): Promise<readonly SettledScope[]>
```

**Parameters:**
- `request: SettleRequest` — As in sc6, with the `files` field AMD-ceb5eb0d010941f0-2 adds: the walk's file view.

**Returns:** `Promise<readonly SettledScope[]>` — The scopes the unit's patterns were decided for.

**Errors:**
- `AbortError` when the request's signal aborted

**Preconditions:**
- The walk is finished, so `files` is the final view.

**Postconditions:**
- Consumed, not changed; the gatherer passes the mode, signal, gate and file view.

### 2.6 `LanguageHandlers.claimProjects`

```typescript
claimProjects(directory: string, files: RepositoryFiles, sets: readonly PatternSet[]): Promise<readonly ClaimedProject[]>
```

**Parameters:**
- `directory: string` — A walked directory inside a ready scope.
- `files: RepositoryFiles` — The walk's view.
- `sets: readonly PatternSet[]` — Pattern sets of the scopes that enclose the directory.

**Returns:** `Promise<readonly ClaimedProject[]>` — The projects the language finds in that directory.

**Postconditions:**
- Consumed, not changed. Its output is checked before use.

### 2.7 `LanguageHandlers.isRelevant`

```typescript
isRelevant(path: string, files: RepositoryFiles, sets: readonly PatternSet[]): Promise<boolean>
```

**Parameters:**
- `path: string` — A kept file, or a link path.
- `files: RepositoryFiles` — The walk's view.
- `sets: readonly PatternSet[]` — Pattern sets of the covering scopes.

**Returns:** `Promise<boolean>` — True when the language claims the file.

**Postconditions:**
- Consumed, not changed.

### 2.8 `LanguageHandlers.readGraph`

```typescript
readGraph(project: ClaimedProject, files: RepositoryFiles, sets: readonly PatternSet[]): Promise<GraphOutcome>
```

**Parameters:**
- `project: ClaimedProject` — A claimed project of a 'files' kind.
- `files: RepositoryFiles` — The walk's view.
- `sets: readonly PatternSet[]` — Pattern sets of the covering scopes.

**Returns:** `Promise<GraphOutcome>` — The project's dependency graph, or why it is not established.

**Preconditions:**
- request.graphs is true.

**Postconditions:**
- Consumed, not changed; bounded by the project kind's graphTimeoutMs.

### 2.9 `LanguageHandlers.resolveWithTooling`

```typescript
resolveWithTooling?(project: ClaimedProject, session: ToolingSession): Promise<GraphOutcome>
```

**Parameters:**
- `project: ClaimedProject` — A claimed project of a 'tooling' kind.
- `session: ToolingSession` — A sandboxed session opened by the gate for the project's directory and closed by the gatherer afterwards.

**Returns:** `Promise<GraphOutcome>` — The project's dependency graph, or why it is not established.

**Preconditions:**
- request.graphs is true and the gate returned a session, not a refusal.

**Postconditions:**
- The session is closed in every case. If close reports the checkout changed, a failed entry (unit-failed) names it.

### 2.10 `ReviewSettingsStore.read`

```typescript
read(repoPath: string): ReviewSettings | SettingUnreadable
```

**Parameters:**
- `repoPath: string` — request.settingsRepo

**Returns:** `ReviewSettings | SettingUnreadable` — The approved not-source patterns are read from it.

**Postconditions:**
- Read once per gather; the gatherer never writes settings.

### 2.11 `PermissionGateFactory.forScope`

```typescript
forScope(scope: ToolingScope): PermissionGate
```

**Parameters:**
- `scope: ToolingScope` — { settingsRepo, root } of the request.

**Returns:** `PermissionGate` — The gate handed to the settler and used to open sessions for tooling projects.

**Postconditions:**
- One gate per gather.

### 2.12 `LanguageRegistry.units`

```typescript
units(): readonly LanguageUnit[]
```

**Returns:** `readonly LanguageUnit[]` — Every registered unit; the gatherer runs all of them.

**Postconditions:**
- Read once per gather, together with refusals().

### 2.13 `lsFiles`

```typescript
lsFiles(cwd: string, flags: { cached?: boolean; others?: boolean; paths?: readonly string[]; maxBytes?: number } = {}, opts?: GitCallOptions): Promise<string[]>
```

**Parameters:**
- `cwd: string` — root, and each nested clone's folder.
- `flags: { cached?: boolean; maxBytes?: number }` — cached: true with the largest listing the tool allows, since a listing over the limit fails rather than being cut.
- `opts: GitCallOptions` _(optional)_ — The request's signal.

**Returns:** `Promise<string[]>` — The committed files of that git working tree, from which its committed folders are derived.

**Errors:**
- `GitCallFailed` when not a git working tree, over the listing limit or timed out. For the root this is recorded as a walk-incomplete entry with every unit could-not-run; for a nested clone it is a walk-incomplete entry for that folder.

**Preconditions:**
- ignoreRules is 'gitignore'.

**Postconditions:**
- Existing helper, reused unchanged and called once per git working tree.

## 3. Data model changes

### 3.1 `GatherRequest` — new

As in sc7. Has no field that narrows the walk or names files, so whole-scope coverage cannot be bypassed.


### 3.2 `UnitRun` — new

As in sc7. outcome is 'failed' when any handler call of the unit threw, overran, was abandoned or returned an invalid claim; 'could-not-run' when the unit never started (settings unreadable, walk failed); 'completed' otherwise. A unit with a failed graph for one project keeps its other projects and graphs.


### 3.3 `GatherResult` — new

As in sc7: units in languageId order and a deterministic ledger.


### 3.4 `GathererFactory parts` — field-add

Two optional fields on the parts of GathererFactory.create, sweepTimeoutMs and readMaxBytes, proposed as a sharedContract.fieldAdd on sc7 (non-breaking). Defaults are 120000 ms and 67108864 bytes; a value that is not a positive integer is refused.

```
+ readonly sweepTimeoutMs?: number; + readonly readMaxBytes?: number
```


### 3.5 `FileInventory` — new

Internal, immutable result of the walk: kept files and directories (the RepositoryFiles view), skipped paths with their SkipReason and detail, walked links with their classification inputs (target resolution result, committed, ignored), the git working trees found (the root and each nested clone, each with its committed list and rules) and walk gaps. It is built once and shared by the settler and every handler. It holds no file content.

**Call sites:**
- `src/indexer/file-filter.ts:246-292`

### 3.6 `WalkedLink` — new

Internal: path, resolved target or the reason it did not resolve, whether the target is outside root, in a source-control or ignored-skipped folder, whether the link is committed and whether .gitignore ignores it. The never-entered and relevance tests are added after claiming.


### 3.7 `SettleRequest` — field-add

AMD-ceb5eb0d010941f0-2 (pending) adds the required `files: RepositoryFiles` field. The gatherer fills it with the inventory.

```
+ readonly files: RepositoryFiles
```


### 3.8 `ledger entries of this Story` — new

Uses only existing sc2 states, causes and skip reasons: skipped (source-control, ignored, never-entered, approved-not-source); unaccounted (file-unaccounted, walk-incomplete, link-not-followed, patterns-held, patterns-unavailable); held (patterns-held); unavailable (patterns-unavailable); refused (language-not-supported, tooling-refused); failed (unit-failed, settings-unreadable). 'snapshot-left-out' is written by the snapshot Story, not here; the entry for a graph a handler returns as not established is written by the audit Story.


## 4. Diagrams

- [Sequence diagram](./sequence-diagram.html)

## 5. Interaction with shared contracts

| Contract | Role | How |
| :--- | :--- | :--- |
| `sc7` | implements | Implements GathererFactory.create and Gatherer.gather as sketched, with the two optional limit fields on the factory parts proposed as a non-breaking sc7 amendment; adds no field to GatherRequest, GatherResult or UnitRun. |
| `sc1` | consumes | Reads units() and refusals(), calls claimProjects, isRelevant, readGraph and resolveWithTooling, and provides the RepositoryFiles instance every handler reads. Handlers take no AbortSignal and sc1 is not changed: on a deadline or cancellation a running handler is abandoned and its late result discarded. |
| `sc2` | consumes | Writes every outcome as a CoverageEntry with an existing state, cause or skip reason; sets ledger.generatedPatterns from ready scopes. |
| `sc3` | consumes | Passes each GraphOutcome through unchanged in ProjectGraph; synthesises one with established false only for refusal, throw or over-time. |
| `sc4` | consumes | Reads ReviewSettings once for the approved not-source patterns; never writes. NotSourceApproval.pattern is read as a gitignore-style pattern, which is the decision of 2026-12-06; the settings record and the screen that records an approval must check and show it the same way (non-empty, no leading '!', and a preview of the files it covers). |
| `sc5` | consumes | Creates one PermissionGate for (settingsRepo, root), gives it to the settler as the tooling provider, and opens and closes a session per tooling project. |
| `sc6` | consumes | Calls settle once per unit, in registry order, with the mode derived from request.patterns, the abort signal and, once AMD-ceb5eb0d010941f0-2 is approved, the walk's file view; takes its held and unavailable scopes into the ledger. |

## 6. Error paths

**Error cases**

- **The review settings record cannot be read.** (recoverable)
  - Detection: ReviewSettingsStore.read returns an object with `unreadable: true`, checked before the walk starts.
  - Response: No walk and no handler runs. Every registered unit is returned as could-not-run, and one failed entry (cause settings-unreadable, path '.') carries the store's detail and what to fix.
  - User impact: The review fails naming the unreadable settings; nothing is guessed from defaults.
- **With ignoreRules 'gitignore', the root's committed-file list cannot be had: root is not a git working tree, git fails, the listing exceeds its size limit or the call times out.** (recoverable)
  - Detection: lsFiles throws GitCallFailed (not-a-repository, output-too-large, timed-out or another kind) before the walk makes any ignore decision.
  - Response: The walk is not started, so no 'ignored' decision is made on an unknown committed set. Every unit is returned as could-not-run, and one unaccounted entry (cause walk-incomplete, path '.') carries the git failure kind and message.
  - User impact: The review fails naming the git failure; a review of a snapshot uses ignoreRules 'none' and is not affected.
- **With ignoreRules 'gitignore', a nested clone (a folder holding its own .git) has a committed-file list that cannot be had: git fails in that folder, the listing is over its limit or the call times out.** (recoverable)
  - Detection: lsFiles run with the clone's folder as its working directory throws GitCallFailed.
  - Response: The clone's folder is recorded as one unaccounted entry (cause walk-incomplete) naming the folder and the git failure. The clone is not entered, since an ignore decision on an unknown committed set would be a guess; the walk goes on with the siblings and every unit still runs.
  - User impact: The review fails naming the clone's folder and the git failure; no file in the clone is treated as ignored or as absent.
- **A directory under root cannot be read (permission, vanished, I/O error).** (recoverable)
  - Detection: readdir throws; the error code is read from the exception.
  - Response: The directory is recorded as one unaccounted entry (cause walk-incomplete) with the code, and the walk carries on with its siblings. The files inside are unknown, so every unit still runs but the review cannot complete.
  - User impact: The review fails naming the folder; no part of it is treated as empty.
- **An entry is not a regular file, folder or link (socket, pipe, device), or its type cannot be read.** (recoverable)
  - Detection: The directory entry's type is none of file, directory or link, or the fallback lstat throws.
  - Response: One unaccounted entry (cause file-unaccounted, or walk-incomplete when the type could not be read) names the path and 'not a regular file', unless .gitignore ignores it uncommitted, in which case it is skipped as ignored.
  - User impact: The review fails naming the path until it is ignored, removed or approved as not source.
- **A link leads outside root, cannot be resolved (dangling, loop, permission), leads into a source-control, ignored or never-entered folder, or its own path is one a language says is relevant.** (recoverable)
  - Detection: readlink and realpath of the link at walk time record the target or the failure; the folder and relevance checks run after claiming, using the walk's skip records, the units' claimed projects and isRelevant on the link path.
  - Response: One unaccounted entry (cause link-not-followed) naming the link, the target and which of the four reasons applies. Exception: an uncommitted link that .gitignore ignores is skipped with 'ignored' and named, whatever the reason.
  - User impact: The review fails naming the link; the user commits it away, ignores it or removes it.
- **A language's handler throws during settle, claimProjects or isRelevant.** (recoverable)
  - Detection: The awaited call rejects (any error other than the request's own abort).
  - Response: The unit stops at that phase. It is returned as failed with the message, a failed entry (cause unit-failed, languageId set) names the phase, and its remaining phases are skipped. Other units run unchanged. The files that unit would have claimed become unaccounted, so the review cannot be reported as covered.
  - User impact: The review fails naming the language and phase; other languages' results are still returned.
- **A claimProjects or isRelevant sweep for one unit runs longer than sweepTimeoutMs (120 seconds unless the daemon's configuration sets another value).** (recoverable)
  - Detection: The sweep is raced against a timer for that unit and phase, with the limit read from the factory parts.
  - Response: The sweep is abandoned. Handlers take no abort signal, so the call is left to finish in the background; its late result or late rejection is discarded and logged, through a catch attached when the race starts, and never left as an unhandled rejection. The unit is returned as failed with a failed entry naming the phase and the limit, and the other units continue.
  - User impact: The review fails naming the language and its time limit; the limit can be raised in the daemon's configuration for a very large repository.
- **A handler returns a claim that is not valid: another languageId, a project kind the descriptor does not declare, a directory the walk did not keep, or a manifest or lockfile not in the walk.** (terminal)
  - Detection: Each claimed project is checked against the unit's descriptor and the inventory before use.
  - Response: The unit is failed with a failed entry (unit-failed) naming the bad claim; none of that unit's claims from that directory is used. Duplicate claims of the same language, kind and directory are collapsed, not an error.
  - User impact: The review fails naming a handler defect instead of acting on a wrong claim.
- **The pattern settler rejects with an error other than an abort.** (recoverable)
  - Detection: settle rejects and request.signal is not aborted.
  - Response: The unit is returned as failed (or could-not-run if it never reached a scope) with a failed entry (unit-failed) carrying the settler's message; claiming for that unit is skipped.
  - User impact: The review fails naming the language; stored patterns are untouched by the gatherer.
- **A graph read overruns its project kind's graphTimeoutMs or throws.** (recoverable)
  - Detection: The call is raced against a timer of graphTimeoutMs, with a try/catch around it and a catch on the abandoned call.
  - Response: That project's ProjectGraph is synthesised with established false and a reason; the unit is failed with a failed entry (unit-failed) naming the project directory; the unit's other projects are still read. A late result is discarded.
  - User impact: The review fails naming the language and the project.
- **A tooling project cannot get a session: permission is off, the setting is unreadable or the sandbox is unavailable.** (recoverable)
  - Detection: PermissionGate.sessionFor returns a ToolingRefusal.
  - Response: A refused entry (cause tooling-refused) names the project and the refusal's detail, and the ProjectGraph has established false with that reason. The unit is not failed: the refusal is the gate's answer, not a handler fault.
  - User impact: The review fails naming the project and how to enable tooling permission.
- **A tooling session closes with the private copy changed.** (terminal)
  - Detection: ToolingSession.close resolves with checkoutUnchanged false.
  - Response: A failed entry (unit-failed) names the project and that the tool changed its private copy; the graph it returned is still reported.
  - User impact: The review fails and the user sees the project tool wrote into its copy.
- **An approved not-source pattern cannot be used: it is empty, starts with '!', or the matcher rejects it.** (recoverable)
  - Detection: Each approved pattern is compiled once, with the `ignore` package, before matching; the settings record is meant to refuse these at save time, so this guards a record written by hand or by an older version.
  - Response: That pattern is not applied. A failed entry (cause settings-unreadable, path '.') names the pattern and the reason. The files it would have covered stay unaccounted.
  - User impact: The review fails naming the pattern, so a mistyped approval is not read as permission.
- **A handler reads a file that was not kept, changed type, is over readMaxBytes (64 MiB unless configured) or fails to open.** (recoverable)
  - Detection: RepositoryFiles.read checks the path against the inventory, opens without following a link, checks the opened handle is a regular file and checks its size.
  - Response: The read rejects with a RangeError (not kept) or an Error naming path and cause. The handler decides what that means for its own project (usually an unread input); the gatherer adds nothing.
  - User impact: A swapped or oversized file is never silently read.
- **The factory is given a limit that is not usable: sweepTimeoutMs or readMaxBytes zero, negative, fractional, not a number, or a sweepTimeoutMs over the longest a timer can run.** (recoverable)
  - Detection: GathererFactory.create checks both values when it is called, before any gather.
  - Response: create throws a RangeError naming the field and the value. An omitted limit takes its default and is not an error.
  - User impact: A mistyped daemon setting is found when the daemon builds the gatherer, not part-way through a review.
- **The registry holds no units, or a language was refused at registration.** (recoverable)
  - Detection: units() is empty, or refusals() is not empty.
  - Response: Each refusal is a refused entry (language-not-supported) naming the missing parts. With no units, every file is unaccounted. Nothing is guessed about what the language would have claimed.
  - User impact: The review fails naming the language, or every file.
- **The caller's signal aborts while the gather runs.** (recoverable)
  - Detection: The signal is checked between phases and passed to the settler, to lsFiles and to each session; a pending race ends on the abort event.
  - Response: Running handlers are abandoned (their late results discarded), open sessions are closed, and gather rejects with AbortError. No partial ledger is returned or kept.
  - User impact: The review stops without a result; nothing further is run or sent.
- **The request is not valid: root missing, not a directory, not absolute, or settingsRepo unregistered.** (terminal)
  - Detection: Checked before any other work.
  - Response: gather rejects with InvalidGatherRequest naming the field.
  - User impact: A defect in the caller, found at once.

**Edge cases**

| Input | Expected |
| :--- | :--- |
| An ignored folder that holds one committed file and many uncommitted ignored files. | The folder is entered; the committed file is kept; each uncommitted ignored file is skipped with 'ignored' and the rule named. The folder is not skipped whole. |
| A committed file matched by a .gitignore pattern. | It is kept: committed files are never skipped by ignore rules. |
| An ignored folder with no committed files, including one inside a kept folder. | One 'ignored' skip entry for the outermost such folder, naming the rule; its contents are not enumerated. |
| ignoreRules 'none' with .gitignore files present. | No .gitignore rule is applied; the .gitignore files are ordinary files like any other; source-control folders and link rules still apply; no git call is made, and a folder with its own .git is an ordinary folder apart from that .git entry. |
| A nested clone (a folder holding its own .git folder) under 'gitignore', with its own .gitignore files and its own committed files. | It is walked with its own .gitignore files and its own committed list from `git ls-files --cached` run in that folder. The outer rules are not applied inside it, so a file the outer .gitignore would ignore is judged by the clone's rules, and the clone's own .git is skipped as source-control. |
| A nested clone whose folder the outer .gitignore ignores, where the outer repository tracks nothing inside it. | It is skipped whole as 'ignored' naming the outer rule, and is not entered: no git call is made in it and its files are not enumerated. |
| A nested clone whose folder the outer .gitignore ignores, but the outer repository tracks a file inside it. | It is entered as a clone and walked with its own rules and committed list; the tracked outer file is kept because the outer committed list names it. |
| A folder with a .git file rather than a folder (a linked working tree or a submodule checkout). | The .git file is skipped as 'source-control'. The folder is treated as a nested clone and walked with its own .gitignore files and its own committed list, taken by running git in that folder. |
| A folder named like a language's never-entered folder (for instance node_modules) outside any project of that language. | It is not skipped by that rule; its files are asked of all units as usual. |
| A never-entered folder inside a project claimed by two languages, one of which declares it never entered. | The declaring language is not asked about files in it; the other language is, and any file it claims is accounted. Files in it that nobody claims are named in one 'never-entered' skip for the folder. |
| A file claimed by two languages. | It is accounted once; there is no precedence and the result is the same in either registry order. |
| A file claimed by a language that also matches an approved not-source pattern. | It stays claimed; the approval only covers files nothing claims. |
| A not-source pattern written gitignore-style: a folder pattern 'docs/', a glob '*.md', an anchored '/LICENSE' or a pattern with a path '**/fixtures/**'. | Each is matched by the `ignore` package exactly as .gitignore would, against repository-relative paths, and covers only files nothing claims. |
| README, images, a .gitignore file or any other file no language claims and no approval covers. | Each is named as file-unaccounted until the user approves a not-source pattern for it, since the framework never decides what a file is. |
| A repository with thousands of unaccounted files. | Every one is an entry; the gatherer applies no cap, and grouping for reading belongs to the report Story. |
| A handler returns a graph that is itself not established (GraphOutcome established false). | The gatherer passes it through unchanged and writes no ledger entry for it: the audit Story writes that entry. Only a refusal, a throw or an over-time call makes the gatherer build a not-established graph, and then it writes its own entry. |
| A committed path that no longer exists on disk. | It is not a file in scope and gets no entry; the walk reports only what it found. |
| A link to a file inside root with an ordinary name. | No entry: the content is walked under its own path and the link is not followed. |
| A link that is ignored and uncommitted, pointing outside root. | Skipped as 'ignored' with the detail 'link, not followed', not a gap. |
| An empty root, or a root of only skipped content. | Every unit completes with no projects; the ledger holds only skip entries; nothing is unaccounted. |
| patterns 'stored-only' for a language with no stored version. | The settler returns an unavailable scope; an unavailable entry (patterns-unavailable) names it, and files in it are unaccounted with the same cause. |
| A held scope: a project whose new patterns would drop files the defaults match. | A held entry names the scope and the left-over files; files in it that no ready scope claims are unaccounted with cause patterns-held. |
| graphs false. | No graph handler is called and no tooling session is opened; ProjectGraph lists are empty. |
| A handler that finishes late, after its sweep was abandoned or the request was cancelled. | Its result or rejection is discarded and logged; it changes no ledger, unit run or file view, and raises no unhandled rejection. |
| Names with spaces, newlines, non-ASCII characters or backslashes, and Windows path separators. | Paths are kept exactly as found, with '/' as the separator in every result; the committed list is read NUL-separated so no name is mangled. |
| root reached through a link (for instance a temp folder that is a link to another place). | root is resolved once at the start and every comparison is against the resolved path. |

**Invariants to preserve**

- A review never completes with a file that is not accounted for or a language that failed: every such outcome is an entry that names it, and the gatherer never decides that a gap is acceptable. [[c33]]
- A file is accounted only by a language's claim, the repository's .gitignore files, or a not-source pattern the user approved; the framework never decides what a file is. [[c34]]
- Every language that claims part of a repository runs, and no language takes precedence by order: the result is the same in any registry order. [[c26]]
- A folder holding committed files is never skipped by an ignore rule, only the source-control folders are never entered by a shared rule, and every skip is named. [[c43]]
- Coverage spans the whole of the review's scope, whatever files the request names. [[c42]]
- Project code runs only inside a session from the permission gate, never in the walk or in a handler call the gatherer makes outside one. [[c6]]
- A running audit can be cancelled and then sends no further requests or tool calls. [[c19]]

## 7. Test strategy

**Test framework:** `node:test with node:assert/strict, run through the repository's test coordinator and tsx, as in src/indexer/__tests__/file-filter-git-conformance.test.ts and src/workflow/language-coverage/__tests__ (fixtures.ts supplies the stand-in language units). Tests build real folders under a temp directory, and use a real git for the committed-file rules; the analyzer's test lookup found no test for these helpers, so these patterns come from the file-filter tests.`

**Test levels**

- **unit** — Each walk rule on its own, over real temp folders: source-control folders, .gitignore with and without committed files, 'none' mode, nested clones with their own rules and committed lists, never-entered folders per language, link classification, unreadable directories, special files, the file view's list and read limits (including a small configured readMaxBytes), gitignore-style not-source patterns, and entry ordering.
  - Subjects: `src/workflow/language-coverage/gatherer-walk.ts: the walk, its skip records, the nested clone handling and the link records`, `src/workflow/language-coverage/gatherer-view.ts: RepositoryFiles.list and read over the inventory`, `src/workflow/language-coverage/gatherer-guard.ts: the race of a handler call against a deadline and an abort, abandonment of the late result or rejection`, `src/workflow/language-coverage/gatherer.ts: the checks GathererFactory.create makes on sweepTimeoutMs and readMaxBytes`
  - Fixtures: `temp-folder builder for trees with links, special files and unreadable folders`, `stand-in LanguageUnit factory from src/workflow/language-coverage/__tests__/fixtures.ts with scripted handlers (claims, throws, never settles, settles late, rejects late, returns a bad claim, returns a not-established graph)`
- **integration** — The whole gather over real folders with a real git, stand-in units and a stand-in settler: claiming by every unit, accounting of every file, failure isolation, held and unavailable scopes, graphs and tooling sessions, cancellation, result order independence, a nested clone walked by its own rules, and a conformance check of the committed-file and nested .gitignore rules against git itself.
  - Subjects: `src/workflow/language-coverage/gatherer.ts: GathererFactory.create and Gatherer.gather`, `PatternSettler.settle called with the walk's file view and the mode derived from the request`, `PermissionGateFactory.forScope sessions for tooling projects`
  - Fixtures: `real git repository builder with committed files, ignored files, nested .gitignore files and nested clones (git config isolated from the machine's global ignore and exclude files)`, `stand-in PatternSettler returning ready, held and unavailable scopes`, `stand-in PermissionGate returning a session or a refusal`
- **contract** — The gatherer's types match the sc7 sketch (with the two optional limit fields on the factory parts) and use only the existing sc2 states, causes and skip reasons.
  - Subjects: `src/workflow/language-coverage/__type-tests__: GatherRequest, UnitRun, GatherResult, Gatherer, GathererFactory`
- **smoke** — Measure the 60 second target for gathering about 50,000 files with no graph handlers and no model calls, so the figure in the design is confirmed by measurement; the result is recorded, not asserted tightly.
  - Subjects: `Gatherer.gather over a generated 50,000-file tree with a stand-in claiming unit`
  - Fixtures: `generator of a 50,000-file tree`
- **live** — The link and path rules on the platforms the daemon runs on: Windows (junctions, backslashes, case-insensitive names) and macOS (case-insensitive names), run on the Windows and macOS machines used for the sandbox proofs.
  - Subjects: `the gatherer-walk and gatherer integration test files run on the Windows VM and the macOS VM`
  - Fixtures: `Windows VM`, `macOS VM`

**Acceptance mapping**

| Criterion | Proving tests |
| :--- | :--- |
| `ac22` | `src/workflow/language-coverage/__tests__/gatherer.test.ts: every unit that claims part of a root is run and each project is reported (TypeScript at the root, a second npm project in a subdirectory, a Gradle Kotlin project)`, `src/workflow/language-coverage/__tests__/gatherer.test.ts: the result is the same in any registry order and no language takes precedence` |
| `ac23` | `src/workflow/language-coverage/__tests__/gatherer.test.ts: a file no unit claims, no rule skips and no approval covers is a file-unaccounted entry naming that path`, `src/workflow/language-coverage/__tests__/gatherer.test.ts: a file inside a held scope is unaccounted with cause patterns-held` |
| `ac24` | `src/workflow/language-coverage/__tests__/gatherer.test.ts: a file matching an approved not-source pattern is skipped as approved-not-source and is not unaccounted`, `src/workflow/language-coverage/__tests__/gatherer.test.ts: gitignore-style patterns (a folder, a glob, an anchored name and a '**' path) cover the files .gitignore would cover and nothing else`, `src/workflow/language-coverage/__tests__/gatherer.test.ts: an approval never hides a file a language claims`, `src/workflow/language-coverage/__tests__/gatherer.test.ts: an unusable approved pattern (empty or starting with '!') is a failed entry and covers nothing` |
| `ac25` | `src/workflow/language-coverage/__tests__/gatherer.test.ts: a unit whose handler throws is failed and the other units still complete`, `src/workflow/language-coverage/__tests__/gatherer.test.ts: a claim sweep that overruns a small configured sweepTimeoutMs is abandoned, its late result and its late rejection are discarded with no unhandled rejection, and the unit is failed`, `src/workflow/language-coverage/__tests__/gatherer.test.ts: a graph read over its graphTimeoutMs fails the unit and the unit's other projects are still read`, `src/workflow/language-coverage/__tests__/gatherer.test.ts: unreadable review settings make every unit could-not-run with a settings-unreadable entry`, `src/workflow/language-coverage/__tests__/gatherer.test.ts: a claim that names a project kind the descriptor does not declare fails the unit`, `src/workflow/language-coverage/__tests__/gatherer.test.ts: a graph a handler returns as not established is passed through unchanged and the gatherer writes no entry for it`, `src/workflow/language-coverage/__tests__/gatherer.test.ts: create refuses a sweepTimeoutMs or readMaxBytes that is not a positive integer and applies the defaults when they are omitted` |
| `ac26` | `src/workflow/language-coverage/__tests__/gatherer.test.ts: a root holding a few named files among many others accounts for all of them`, `src/workflow/language-coverage/__tests__/gatherer-walk.test.ts: the request has no way to narrow the walk` |
| `ac27` | `src/workflow/language-coverage/__tests__/gatherer-walk.test.ts: an ignored folder with no committed file is skipped whole as ignored and the rule is named`, `src/workflow/language-coverage/__tests__/gatherer-walk.test.ts: an ignored folder with a committed file is entered, the committed file is kept and uncommitted ignored files are skipped`, `src/workflow/language-coverage/__tests__/gatherer-walk.test.ts: a committed file matched by a .gitignore pattern is kept`, `src/workflow/language-coverage/__tests__/gatherer-walk.test.ts: source-control folders and a .git file are skipped as source-control`, `src/workflow/language-coverage/__tests__/gatherer-walk.test.ts: a nested clone is walked with its own .gitignore files and its own committed list, and the outer rules are not applied inside it`, `src/workflow/language-coverage/__tests__/gatherer-walk.test.ts: a nested clone whose folder the outer .gitignore ignores, with nothing tracked inside it, is skipped whole as ignored and no git call is made in it`, `src/workflow/language-coverage/__tests__/gatherer-walk.test.ts: a failed git call in a nested clone is a walk-incomplete entry for that folder and the walk goes on`, `src/workflow/language-coverage/__tests__/gatherer-walk.test.ts: a folder with a .git file (a linked working tree or submodule) is walked as a clone and its .git file is skipped as source-control`, `src/workflow/language-coverage/__tests__/gatherer.test.ts: a folder a language never enters is skipped inside that language's projects only and is named`, `src/workflow/language-coverage/__tests__/gatherer.test.ts: another language may still claim a file inside a folder the first never enters`, `src/workflow/language-coverage/__tests__/gatherer-git-conformance.test.ts: the walk keeps and skips exactly the files git's own listing does under nested .gitignore files and under a nested clone, with the machine's exclude files isolated`, `src/workflow/language-coverage/__tests__/gatherer-walk.test.ts: with ignoreRules none no .gitignore rule applies and no git call is made` |
| `ac28` | `src/workflow/language-coverage/__tests__/gatherer-walk.test.ts: a link leading outside the root is a link-not-followed entry`, `src/workflow/language-coverage/__tests__/gatherer-walk.test.ts: a link that cannot be resolved is a link-not-followed entry`, `src/workflow/language-coverage/__tests__/gatherer.test.ts: a link into an ignored, source-control or never-entered folder is a link-not-followed entry`, `src/workflow/language-coverage/__tests__/gatherer.test.ts: a link named like a file a unit says is relevant is a link-not-followed entry`, `src/workflow/language-coverage/__tests__/gatherer-walk.test.ts: an uncommitted link that .gitignore ignores is skipped as ignored and named`, `src/workflow/language-coverage/__tests__/gatherer-walk.test.ts: a link is never followed and a harmless link inside the root adds no entry`, `src/workflow/language-coverage/__tests__/gatherer-view.test.ts: a read over a small configured readMaxBytes is refused with the path named, and a file swapped for a link after the walk is refused` |

## 8. Migration

**State before:** No gatherer exists. The only file selection code is the indexer's FileFilter (src/indexer/file-filter.ts:391-425), used by the index and the analyzer's walkers, which silently skips generated or minified files, .insrc, nested repositories, unreadable directories and non-file links, and also applies per-machine exclude and global gitignore files. The earlier coverage drafts in src/workflow/language-coverage (coverage.ts, graph.ts) are not the sc7 contract and are reworked by the first Story. The module has no importers outside src/workflow/language-coverage, and nothing walks a reviewed root or accounts for its files.

**State after:** src/workflow/language-coverage holds the gatherer: the accounted walk (which judges a nested clone by its own .gitignore files and committed list), the file view, the guard for handler calls, and GathererFactory.create with Gatherer.gather as in sc7, taking the two optional limits sweepTimeoutMs and readMaxBytes. Nothing outside the module calls it yet; the audit Story wires it into the review and the daemon supplies the two limits from its configuration. FileFilter, runFileFilter and lsFiles are unchanged, and lsFiles is called only with cached true, once per git working tree.

**Zero downtime:** yes — **Data rewrite:** no

**Steps**

1. Confirm the first Story's types for sc1, sc2, sc3 and sc4, the permission gate's types and the settler's types are in place, and that AMD-ceb5eb0d010941f0-2 (the `files` field on the settler's request) is approved and applied to the settler's request type. The gatherer cannot compile against the settler's request without it. Also confirm the sc7 amendment adding the two optional limit fields to the factory parts is approved. — ↩ rollbackable
2. Add the walk, the file view and the call guard as new files in src/workflow/language-coverage, with their unit tests. No existing file changes. — ↩ rollbackable
3. Add the gatherer and its factory, the claim and accounting steps and the ledger writer, with the integration and contract tests, including the comparison with real git on a temp repository that holds a nested clone. — ↩ rollbackable
4. Run the 50,000-file measurement and record the figure in the plan; run the walk and gatherer tests on the Windows and macOS machines and record the results. — ↩ rollbackable
5. Export the factory from the language-coverage module for the audit, snapshot and acceptance Stories to use. No call site exists until they are built; the daemon-side configuration that fills the two limits is part of the audit Story's wiring, not this one. — ↩ rollbackable

**Backward compat:** No existing public API changes. The gatherer is a new internal shared surface. FileFilter, runFileFilter, createRepoIgnoreFilter and lsFiles keep their present behaviour, so the index, the analyzer and the build checks are unaffected. The only dependencies on another change are the settler's `files` field (AMD-ceb5eb0d010941f0-2) and the two optional factory fields, both additive.

## 9. Alternatives considered

### 9.1 a1: One accounted walk, then every language over the same view — **CHOSEN**

A new walk in src/workflow/language-coverage records every file and every skip once, and that single inventory is the RepositoryFiles view all handlers and the settler read.

Add a new walk beside the existing language-coverage code. It visits the root once and produces an immutable inventory: every file kept, every skipped path with its SkipReason and detail, every link outcome, every unreadable folder (walk-incomplete). Ignore rules follow decision 6: the root's and nested .gitignore files through the `ignore` package, with git's committed list from lsFiles(cached) overriding them, applied only when GatherRequest.ignoreRules is 'gitignore'; 'none' applies no .gitignore rules and makes no git call. Source-control folders (.git, .hg, .svn) are skipped and named. A folder holding its own .git is a nested clone: it is walked with its own .gitignore files and its own lsFiles(cached) list taken in that folder; a failed nested git call is a walk-incomplete entry for that folder; an outer .gitignore that ignores the clone's folder, with nothing the outer repository tracks inside, skips it as ignored without entering it. The inventory implements RepositoryFiles (list, read) and is passed to PatternSettler.settle as the `files` field AMD-ceb5eb0d010941f0-2 adds. Gather then runs each registered unit in turn: settle (patterns 'settle' or 'stored-only'), claimProjects per settled scope directory, isRelevant per remaining file, and optionally readGraph (graphs: true). Each handler sweep is guarded: a throw, an over-time sweep (a default of 120 s, set through the optional sweepTimeoutMs on the factory parts; the descriptor's graphTimeoutMs for graph calls) or an abort becomes a failed or could-not-run UnitRun and a ledger entry, never a rejection, except cancellation, which rejects. Handlers take no abort signal, so an abandoned handler finishes in the background and its late result or rejection is discarded. The file read cap is 64 MiB by default, set through the optional readMaxBytes. Never-entered folders are applied per language inside that language's own projects (decision 45). Approved not-source patterns are gitignore-style and matched last, with the `ignore` package. A file no unit accounts for becomes a file-unaccounted entry. The walk follows no links.

### 9.2 a2: Reuse the indexer's FileFilter and add a second raw walk for the skips

Ask createFileFilter which files are included and run a second plain walk to name whatever it left out.

Call createFileFilter(root).listFiles() for the files the review accounts for, then walk the tree again without any rules and name every path the filter did not include as skipped, working out the reason afterwards by re-testing the path (built-in exclusion, ignore rule, nested repository, link). Handlers are then run over the filter's file list. This reuses the existing ignore code and the tracked-file override and adds the least new code.

**Rejected because:** Takes the indexer's rules, which are not the review's: it also applies per-machine exclude and global gitignore files, drops generated or minified files, nested repositories, unreadable directories and non-file links without a record, and so cannot name every skip or stop on a link gap (ac27 and ac28 not met).

### 9.3 a3: Refactor FileFilter into one accounted walk the indexer and the review both use

Rebuild the indexer's file filter on a shared walk that records every outcome, with per-consumer rule sets.

Extract the walk inside src/indexer/file-filter.ts into a shared walker that records every kept file, skip and link outcome with a reason. The indexer consumes it with its present rules (exclude file, global gitignore, generated or minified, .insrc) and the review consumes it with the decision-6 rules and nested-clone handling. The walker lives under src/indexer and the gatherer imports it.

**Rejected because:** Meets the criteria, but changes the indexer outside this Story's boundary and needs rule-set parameters for two consumers that deliberately differ, so it is larger than two small walkers and risks what the index holds.

### 9.4 a4: Lazy walk interleaved with handler calls

Walk directory by directory, handing each directory to the languages as it is read, so no full inventory is held.

Walk the tree depth-first and, for each directory, call each unit's claimProjects and isRelevant straight away, recording skips as they occur. RepositoryFiles.list(directory) reads that directory on demand, and the ledger is built incrementally. Only directory-level state is kept in memory.

**Rejected because:** Cannot give the pattern settler the whole file view before claiming (violates sc6 with AMD-ceb5eb0d010941f0-2), and makes it hard to show that every file was accounted.

## 10. References

- **[[c6]]** `doc` `docs/standalone/complete-language-coverage-across-reviews-E20261202ce5d9546/SPEC.md` — "Unsupported ecosystems or unresolved coverage gaps stop the review."
- **[[c19]]** `doc` `docs/plans/language-coverage-decisions.md:71` — "**Cancellable.** Cancelling ends a running build tool and sends no further requests"
- **[[c26]]** `doc` `docs/plans/language-coverage-decisions.md:198` — "**The review framework takes no language decisions:**"
- **[[c33]]** `doc` `docs/plans/language-coverage-decisions.md:241` — "**A language that is not fully supported is an error:**"
- **[[c34]]** `doc` `docs/plans/language-coverage-decisions.md:247` — "**Every file must be accounted for:**"
- **[[c42]]** `stakeholder` `DEF-ceb5eb0d010941f0 constraint k13` — "Coverage spans the whole of a review's scope, even when the request names only a few files."
- **[[c43]]** `doc` `docs/plans/language-coverage-decisions.md:32` — "**`.gitignore` decides what is skipped:** the repository's root and nested `.gitignore` files"
- **[[c44]]** `doc` `docs/plans/language-coverage-decisions.md:276` — "**Folders never entered:** (option A) only the source-control folders stay shared"
- **[[c45]]** `doc` `docs/plans/language-coverage-decisions.md:280` — "**How far a never-entered folder reaches:** (option A)"
- **[[c46]]** `code` `src/indexer/file-filter.ts:246-292` — "function walk(repoPath: string, ruleRoot: string, ig: Ignore, tracked: TrackedSets): RuleWalkResult {"
- **[[c47]]** `code` `src/workflow/git-calls.ts:130` — "export async function lsFiles(cwd: string, flags: { cached?: boolean; others?: boolean; paths?: readonly string[]; maxBytes?: number } = {}, opts?: GitCallOptions): Promise<string[]> {"
- **[[c48]]** `code` `src/daemon/db/drivers/rdbms-common.ts:2278` — "export async function withTimeout<T>("
