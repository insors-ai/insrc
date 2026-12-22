<!-- insrc:artifact LLD-ceb5eb0d010941f0-s4 -->

# LLD: STORY-ceb5eb0d010941f0-s4 — Account for every file in a review's scope

## Summary

**Epic:** `language-owned-coverage-foundation-reviews`
**HLD base run:** `wf-1796474811055-9c4l91`
**HLD effective hash:** `71d88bcb48bb...`
**Tracker:** [insors-ai/insrc#536](https://github.com/insors-ai/insrc/issues/536)

This Story builds the gatherer: the one place that takes a whole root, walks it once, asks every registered language to claim what it can, and returns every outcome in a coverage ledger. The walk records each skip (source-control folders, folders .gitignore leaves out, folders a language never enters), each link and each folder it could not read, by name, and judges a nested clone by its own .gitignore files and its own committed files. A file that no language claims, whose drop a person approved, is skipped under that reason; a file that no language claims, no rule skips and no approval covers is named as unaccounted, which fails the review. A language that throws, runs over time or cannot run is recorded against that language and never hides the others. The walk's file view is also what the pattern settler and every handler read, so all of them see exactly the files the review accounts for, and a second method, scopeFiles, gives a caller that settles patterns itself (a regeneration) the same view without claiming anything. Approved not-source patterns are checked and matched through the first Story's shared pattern check and case-sensitive matcher. The time limit on a language's sweep and the size limit on one file read are daemon settings that the factory this Story exports applies whenever its caller gives none, and this Story adds the 'approved-drop' skip reason to the ledger vocabulary.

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
11. [Open questions](#11-open-questions)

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
- `s12`: Private implementation of s12: Security bootstrap on repository registration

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
- `RangeError` when sweepTimeoutMs or readMaxBytes is given in parts and is not a positive integer, or sweepTimeoutMs is over 2147483647 (the longest a timer can run).

**Preconditions:**
- Every collaborator is supplied.

**Postconditions:**
- Nothing is read or written until gather or scopeFiles is called.
- For the factory this Story exports, a limit left out of parts is read from the daemon setting (review.gathering.sweepTimeoutMs or review.gathering.readMaxBytes) at the start of each gather or scopeFiles call; a limit given in parts wins and its setting is not read.
- A setting that is absent, or a settings file that is missing or unreadable, gives the built-in default: 120000 ms for a sweep and 67108864 bytes for a read.
- A setting that is not a usable positive integer, or a sweep setting over 2147483647, gives the built-in default and a logged warning naming the setting; it never fails a gather.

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
- The review settings are read once, first, for both the approved not-source patterns and each language's approved files. An unreadable record yields every unit as could-not-run and one failed entry with cause settings-unreadable; nothing else runs.
- The root is walked once, depth first, entries sorted by name. Source-control folders (.git, .hg, .svn, file or folder) are skipped with 'source-control' and never read. With 'gitignore' the root's and nested .gitignore files apply through the `ignore` package, and a file git lists as committed is always kept; an ignored folder with no committed file inside is skipped whole with 'ignored' and the matching rule named; with 'none' no .gitignore rule applies and no git call is made. Other skip and link rules apply to both.
- With 'gitignore', a folder that holds its own .git entry is a nested clone. When the outer rules ignore the clone's folder and the outer repository tracks nothing in it, it is skipped whole as 'ignored' and not entered. Otherwise the clone is walked with its own .gitignore files and its own committed-file list, from `git ls-files --cached` run in the clone; the outer rules are not applied inside it, and its own .git is skipped as source-control. If that call fails, the clone folder is one unaccounted entry (cause walk-incomplete) carrying the git failure, the walk goes on with its siblings, and every unit still runs. With 'none' a folder with its own .git is an ordinary folder.
- A directory that cannot be read, a file whose type cannot be read and a file that is not a regular file each yield an unaccounted entry (walk-incomplete or file-unaccounted) naming the path and the system error. Nothing is skipped without an entry.
- No link is followed. Each link is classified after claiming: it is a gap (unaccounted, cause link-not-followed) when it leads outside root, cannot be resolved, leads into a skipped or never-entered folder, or its own path is one a unit says is relevant; except a link that is uncommitted and ignored by .gitignore, which is skipped as 'ignored' and named. A link to something inside root that is not skipped and not relevant adds no entry, because the content it points to is walked under its own path.
- The registry's refusals each yield a refused entry (language-not-supported) naming what is missing. The units are then run one at a time, never in parallel. For each unit: settle with mode 'settle' or 'stored-only' (from request.patterns), tooling from the gate for (settingsRepo, root) and the walk's file view; held scopes yield held entries (patterns-held) and unavailable scopes yield unavailable entries (patterns-unavailable) carrying the settler's detail, which says in words when the model could not be reached; only 'ready' scopes are used for claiming; each ready scope's generated groups are copied to ledger.generatedPatterns.
- For a unit, claimProjects is asked for every walked directory inside a ready scope, with the sets of the scopes that enclose it. A claim is checked: same languageId, a project kind the descriptor declares, a directory that was walked, and manifests and lockfiles that are in the walk. A bad claim fails that unit with its detail named.
- Each non-skipped file is asked of every unit whose ready scope covers it through isRelevant, except files inside a folder that the unit itself declares never-entered within one of its own claimed projects. A file claimed by any unit is accounted. A never-entered folder no unit claims into yields one 'never-entered' skip naming the folder and the declaring language.
- A kept file that no unit claims and whose path is among the approved files of the record of a registered unit is skipped as 'approved-drop', naming that language or languages. This is decided before the not-source patterns and before unaccounted, in held and unavailable scopes too. A claim wins. An approval never covers a link, and an approval recorded for a language that is not a registered unit counts for nothing.
- Each approved not-source pattern is first checked with the first Story's checkPattern, with negation not allowed; a pattern it refuses is not applied (see the error paths). Each usable pattern gets its own matcher from the first Story's createPatternMatcher, so matching is gitignore-style and case-sensitive as that function states, over repository-relative '/' paths. A remaining file that matches such a pattern is skipped as 'approved-not-source' naming the first pattern in the record's order that matches it. Any other remaining file is unaccounted with cause file-unaccounted, or with cause patterns-held or patterns-unavailable when it lies inside a held or unavailable scope. Claims win over approvals; an approval never hides a claimed file. The walk's own .gitignore rules are git's rules and keep using the `ignore` package.
- With graphs true, each claimed project is read once, in unit and project order: readGraph for a 'files' project kind, or resolveWithTooling inside a session from the gate for a 'tooling' kind, each bounded by the kind's graphTimeoutMs. A refusal yields a refused entry (tooling-refused) and a graph with established false and the reason; a throw or over-time call yields established false, a failed entry (unit-failed) and a failed unit, and the remaining projects still run. A graph a handler itself returns as not established is passed through unchanged and no entry is written for it here: the audit Story writes that entry.
- claimProjects and isRelevant sweeps are each bounded by sweepTimeoutMs per unit (default 120 s). A call that overruns is abandoned: handlers take no abort signal, so the call finishes in the background, its late result or late rejection is discarded and logged, and the unit is failed naming the phase. Settling has no gatherer deadline, since the settler bounds its own work, but is abortable. A handler that throws fails that unit only. A sweep is never split per file, so no per-file timer is created.
- Cancelling aborts the settler and every session, abandons running handlers, and rejects; it does not return a partial ledger.
- The request has no way to narrow the walk, so the whole of the root is accounted whatever files the review was asked about.

### 2.3 `Gatherer.scopeFiles`

```typescript
scopeFiles(request: { readonly settingsRepo: string; readonly root: string; readonly ignoreRules: 'gitignore' | 'none'; readonly signal?: AbortSignal }): Promise<RepositoryFiles>
```

**Parameters:**
- `request: { settingsRepo: string; root: string; ignoreRules: 'gitignore' | 'none'; signal?: AbortSignal }` — As for gather, without the pattern mode and the graph switch: the registered repository, the tree to walk, the ignore mode and an optional signal. Proposed for sc7 by AMD-ceb5eb0d010941f0-22.

**Returns:** `Promise<RepositoryFiles>` — The read-only view of the files in the review's scope after the walk's skip rules: the very view gather gives the settler, built by the same walk. It lets a caller that settles patterns itself, such as the settings screen asking for a regeneration, pass the whole repository's files to the settler.

**Errors:**
- `AbortError` when request.signal aborted before or during the walk; nothing is returned.
- `InvalidGatherRequest` when root is not an absolute path to an existing directory, or settingsRepo is not a registered repository.
- `ScopeWalkIncomplete` when the walk could not list part of the root: with 'gitignore' the root's committed list could not be had, a nested clone's committed list could not be had, or a directory could not be read. The message names the first such path and the cause. No partial view is returned.

**Preconditions:**
- root is a directory, and settingsRepo names a registered repository.

**Postconditions:**
- Runs the same walk as gather, with the same skip and link rules, and only that: it reads no review settings, asks no language, settles nothing, opens no tooling session and writes nothing.
- The view is the walk's immutable inventory: list and read behave as RepositoryFiles.list and RepositoryFiles.read below, with the readMaxBytes limit the factory holds, and changes made to the files afterwards are not seen by it.
- Links and files that are not regular files are not in the view, as in gather; they are not a reason to reject, because they are not files a language could be asked about.
- No request field narrows the walk, so the view is the whole of the root's scope.

### 2.4 `RepositoryFiles.list`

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

### 2.5 `RepositoryFiles.read`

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

### 2.6 `PatternSettler.settle`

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

### 2.7 `LanguageHandlers.claimProjects`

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

### 2.8 `LanguageHandlers.isRelevant`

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

### 2.9 `LanguageHandlers.readGraph`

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

### 2.10 `LanguageHandlers.resolveWithTooling`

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

### 2.11 `ReviewSettingsStore.read`

```typescript
read(repoPath: string): ReviewSettings | SettingUnreadable
```

**Parameters:**
- `repoPath: string` — request.settingsRepo

**Returns:** `ReviewSettings | SettingUnreadable` — The approved not-source patterns and each language's approved files are read from it.

**Postconditions:**
- Read once per gather by the gatherer; scopeFiles does not read it; it never writes settings.

### 2.12 `checkPattern`

```typescript
checkPattern(pattern: unknown, options?: { readonly allowNegation: boolean }): string | null
```

**Parameters:**
- `pattern: unknown` — One approved not-source pattern read from the settings record.
- `options: { allowNegation: boolean }` _(optional)_ — Passed with allowNegation false: an approved not-source pattern may not start with '!' (decision 67).

**Returns:** `string | null` — null when the pattern is usable, otherwise the reason in words.

**Postconditions:**
- Consumed from the first Story, not changed: pure and never throws. The gatherer adds no rule of its own about what a usable pattern is.

### 2.13 `createPatternMatcher`

```typescript
createPatternMatcher(patterns: readonly string[]): (path: string) => boolean
```

**Parameters:**
- `patterns: readonly string[]` — One usable approved not-source pattern, so each approved pattern has its own matcher and a skip can name it.

**Returns:** `(path: string) => boolean` — True when the repository-relative '/' path is matched, gitignore-style.

**Errors:**
- `RangeError` when a pattern is not accepted by checkPattern with negation allowed. The gatherer only passes patterns checkPattern has accepted, so it does not expect this.

**Preconditions:**
- Each pattern was accepted by checkPattern.

**Postconditions:**
- Consumed from the first Story, not changed; matching is case-sensitive once that Story's design says so, which it is owed to do.

### 2.14 `PermissionGateFactory.forScope`

```typescript
forScope(scope: ToolingScope): PermissionGate
```

**Parameters:**
- `scope: ToolingScope` — { settingsRepo, root } of the request.

**Returns:** `PermissionGate` — The gate handed to the settler and used to open sessions for tooling projects.

**Postconditions:**
- One gate per gather.

### 2.15 `LanguageRegistry.units`

```typescript
units(): readonly LanguageUnit[]
```

**Returns:** `readonly LanguageUnit[]` — Every registered unit; the gatherer runs all of them.

**Postconditions:**
- Read once per gather, together with refusals().

### 2.16 `lsFiles`

```typescript
lsFiles(cwd: string, flags: { cached?: boolean; others?: boolean; paths?: readonly string[]; maxBytes?: number } = {}, opts?: GitCallOptions): Promise<string[]>
```

**Parameters:**
- `cwd: string` — root, and each nested clone's folder.
- `flags: { cached?: boolean; maxBytes?: number }` — cached: true with the largest listing the tool allows, since a listing over the limit fails rather than being cut.
- `opts: GitCallOptions` _(optional)_ — The request's signal.

**Returns:** `Promise<string[]>` — The committed files of that git working tree, from which its committed folders are derived.

**Errors:**
- `GitCallFailed` when not a git working tree, over the listing limit or timed out. For the root this is recorded as a walk-incomplete entry with every unit could-not-run; for a nested clone it is a walk-incomplete entry for that folder. In scopeFiles either one is a ScopeWalkIncomplete rejection.

**Preconditions:**
- ignoreRules is 'gitignore'.

**Postconditions:**
- Existing helper, reused unchanged and called once per git working tree.

## 3. Data model changes

### 3.1 `GatherRequest` — new

As in sc7. Has no field that narrows the walk or names files, so whole-scope coverage cannot be bypassed.


### 3.2 `ScopeFilesRequest` — new

The argument of Gatherer.scopeFiles, as AMD-ceb5eb0d010941f0-22 states it: settingsRepo, root, ignoreRules and an optional signal. It has no pattern mode and no graph switch, since scopeFiles claims and settles nothing, and no field that narrows the walk.

```
+ interface ScopeFilesRequest { readonly settingsRepo: string; readonly root: string; readonly ignoreRules: 'gitignore' | 'none'; readonly signal?: AbortSignal }
```


### 3.3 `UnitRun` — new

As in sc7. outcome is 'failed' when any handler call of the unit threw, overran, was abandoned or returned an invalid claim; 'could-not-run' when the unit never started (settings unreadable, walk failed); 'completed' otherwise. A unit with a failed graph for one project keeps its other projects and graphs.


### 3.4 `GatherResult` — new

As in sc7: units in languageId order and a deterministic ledger.


### 3.5 `GathererFactory parts` — field-add

Two optional fields on the parts of GathererFactory.create, sweepTimeoutMs and readMaxBytes, added to sc7 by AMD-ceb5eb0d010941f0-3. Defaults are 120000 ms and 67108864 bytes; a value given in parts that is not a positive integer is refused.

```
+ readonly sweepTimeoutMs?: number; + readonly readMaxBytes?: number
```


### 3.6 `Gatherer.scopeFiles` — field-add

A second method on Gatherer, added to sc7 by AMD-ceb5eb0d010941f0-22 (proposed by the sixth Story). It is a read of the walk only and writes nothing.

```
+ scopeFiles(request: ScopeFilesRequest): Promise<RepositoryFiles>   // on Gatherer
```


### 3.7 `ScopeWalkIncomplete` — new

The error scopeFiles rejects with when part of the root could not be listed. It carries the path and the cause of the first gap. Decided in this design: a view that silently omitted files the walk could not list would let a settlement take them as absent.


### 3.8 `daemon settings review.gathering.sweepTimeoutMs and review.gathering.readMaxBytes` — field-add

Two number rows in the settings catalog, with the present defaults, so the settings surfaces show them and the boot reconcile fills them. The defaults are constants in src/config shared by the catalog and the gatherer. A small reader in the language-coverage module takes the two values from the daemon's settings file for the exported factory.

**Call sites:**
- `src/config/config-catalog.ts:102`
- `src/config/review-defaults.ts`
- `src/config/__tests__/config-catalog-contract.test.ts:89`

### 3.9 `FileInventory` — new

Internal, immutable result of the walk: kept files and directories (the RepositoryFiles view), skipped paths with their SkipReason and detail, walked links with their classification inputs (target resolution result, committed, ignored), the git working trees found (the root and each nested clone, each with its committed list and rules) and walk gaps. It is built once and shared by the settler and every handler, and by scopeFiles, which returns its view. It holds no file content. It is a walk of its own rather than the indexer's FileFilter, whose rules are not the review's, and rather than a change to the indexer or a directory-by-directory walk interleaved with the handlers.

**Call sites:**
- `src/indexer/file-filter.ts:246-292`

### 3.10 `WalkedLink` — new

Internal: path, resolved target or the reason it did not resolve, whether the target is outside root, in a source-control or ignored-skipped folder, whether the link is committed and whether .gitignore ignores it. The never-entered and relevance tests are added after claiming.


### 3.11 `approved not-source matchers` — new

Internal: for each approved not-source pattern the record holds, in order, the outcome of checkPattern (a reason when it is refused) and, for a usable pattern, a matcher from createPatternMatcher. Built once per gather, after the settings are read. It replaces the direct use of the ignore package for these patterns, so the rule for a usable pattern and the rule for matching are the first Story's and the screen that records an approval applies the same ones.


### 3.12 `SettleRequest` — field-add

AMD-ceb5eb0d010941f0-2 adds the required `files: RepositoryFiles` field. The gatherer fills it with the inventory.

```
+ readonly files: RepositoryFiles
```


### 3.13 `SkipReason` — field-modify

Adds 'approved-drop' to the type the first Story declares, as AMD-ceb5eb0d010941f0-15 states, and its words to the report's wording table where that table is already built. If the type already holds the value, nothing is added.

**Call sites:**
- `src/workflow/language-coverage/coverage.ts`

### 3.14 `ledger entries of this Story` — new

Uses sc2 states, causes and skip reasons: skipped (source-control, ignored, never-entered, approved-drop, approved-not-source); unaccounted (file-unaccounted, walk-incomplete, link-not-followed, patterns-held, patterns-unavailable); held (patterns-held); unavailable (patterns-unavailable); refused (language-not-supported, tooling-refused); failed (unit-failed, settings-unreadable). 'snapshot-left-out' is written by the snapshot Story, not here; the entry for a graph a handler returns as not established is written by the audit Story.


## 4. Diagrams

- [Sequence diagram](./sequence-diagram.html)

## 5. Interaction with shared contracts

| Contract | Role | How |
| :--- | :--- | :--- |
| `sc7` | implements | Implements GathererFactory.create and Gatherer.gather as sketched, with the two optional limit fields on the factory parts; the exported factory fills a limit left out from the daemon settings. Adds Gatherer.scopeFiles, which AMD-ceb5eb0d010941f0-22 proposes for sc7 and which must be approved before it is built. Adds no field to GatherRequest, GatherResult or UnitRun. |
| `sc1` | consumes | Reads units() and refusals(), calls claimProjects, isRelevant, readGraph and resolveWithTooling, and provides the RepositoryFiles instance every handler reads. Handlers take no AbortSignal and sc1 is not changed: on a deadline or cancellation a running handler is abandoned and its late result discarded. Calls the first Story's checkPattern and createPatternMatcher for approved not-source patterns and adds no pattern rule of its own. |
| `sc2` | consumes | Writes every outcome as a CoverageEntry; uses the states, causes and skip reasons, and adds the 'approved-drop' value of AMD-ceb5eb0d010941f0-15 to the type; sets ledger.generatedPatterns from ready scopes. |
| `sc3` | consumes | Passes each GraphOutcome through unchanged in ProjectGraph; synthesises one with established false only for refusal, throw or over-time. |
| `sc4` | consumes | Reads ReviewSettings once per gather for the approved not-source patterns and the approved files of each language record (approvedDrops, added by AMD-ceb5eb0d010941f0-14); never writes, and scopeFiles reads none of it. NotSourceApproval.pattern is a gitignore-style pattern; a pattern is usable when the first Story's checkPattern accepts it with negation not allowed (decision 67), which is the check the settings writer and the screen that records an approval apply too. |
| `sc5` | consumes | Creates one PermissionGate for (settingsRepo, root), gives it to the settler as the tooling provider, and opens and closes a session per tooling project. scopeFiles opens no gate. |
| `sc6` | consumes | Calls settle once per unit, in registry order, with the mode derived from request.patterns, the abort signal and the walk's file view (AMD-ceb5eb0d010941f0-2); takes its held and unavailable scopes into the ledger, with the settler's detail on each. A scope the settler marks unavailable because the model could not be reached (AMD-ceb5eb0d010941f0-26) is an unavailable entry like any other here: the gatherer adds no rule for it, and whether such a failure is counted is the set-up's decision. Approved files are accounted from the settings record, so sc6 needs no change for them. The view scopeFiles returns is the one a caller passes to settle in 'regenerate' mode. |

## 6. Error paths

**Error cases**

- **The review settings record cannot be read, so neither the approved patterns nor the approved files are known.** (recoverable)
  - Detection: ReviewSettingsStore.read returns an object with `unreadable: true`, checked before the walk starts.
  - Response: No walk and no handler runs. Every registered unit is returned as could-not-run, and one failed entry (cause settings-unreadable, path '.') carries the store's detail and what to fix. No approval is assumed.
  - User impact: The review fails naming the unreadable settings; nothing is guessed from defaults.
- **With ignoreRules 'gitignore', the root's committed-file list cannot be had: root is not a git working tree, git fails, the listing exceeds its size limit or the call times out.** (recoverable)
  - Detection: lsFiles throws GitCallFailed (not-a-repository, output-too-large, timed-out or another kind) before the walk makes any ignore decision.
  - Response: The walk is not started, so no 'ignored' decision is made on an unknown committed set. Every unit is returned as could-not-run, and one unaccounted entry (cause walk-incomplete, path '.') carries the git failure kind and message. In scopeFiles the same failure rejects with ScopeWalkIncomplete.
  - User impact: The review fails naming the git failure; a review of a snapshot uses ignoreRules 'none' and is not affected.
- **With ignoreRules 'gitignore', a nested clone (a folder holding its own .git) has a committed-file list that cannot be had: git fails in that folder, the listing is over its limit or the call times out.** (recoverable)
  - Detection: lsFiles run with the clone's folder as its working directory throws GitCallFailed.
  - Response: In gather the clone's folder is recorded as one unaccounted entry (cause walk-incomplete) naming the folder and the git failure. The clone is not entered, since an ignore decision on an unknown committed set would be a guess; the walk goes on with the siblings and every unit still runs. In scopeFiles the walk rejects with ScopeWalkIncomplete naming the folder.
  - User impact: The review fails naming the clone's folder and the git failure; no file in the clone is treated as ignored or as absent.
- **A directory under root cannot be read (permission, vanished, I/O error).** (recoverable)
  - Detection: readdir throws; the error code is read from the exception.
  - Response: In gather the directory is recorded as one unaccounted entry (cause walk-incomplete) with the code, and the walk carries on with its siblings. The files inside are unknown, so every unit still runs but the review cannot complete. In scopeFiles the walk rejects with ScopeWalkIncomplete naming the directory.
  - User impact: The review fails naming the folder; no part of it is treated as empty.
- **scopeFiles meets a part of the root that could not be listed: the root's or a nested clone's committed list, or a directory.** (recoverable)
  - Detection: The walk records the gap exactly as gather does; scopeFiles checks the walk's gaps before it returns the view.
  - Response: It rejects with ScopeWalkIncomplete naming the first such path in walk order and the cause, and returns no view. It does not write a ledger, since it has none.
  - User impact: A regeneration is never judged on a list with files missing; the settings screen shows the folder or git failure to fix first.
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
  - Response: The unit stops at that phase. It is returned as failed with the message, a failed entry (cause unit-failed, languageId set) names the phase, and its remaining phases are skipped. Other units run unchanged. The files that unit would have claimed become unaccounted unless an approval covers them, and the failed entry alone already means the review cannot be reported as covered.
  - User impact: The review fails naming the language and phase; other languages' results are still returned.
- **A claimProjects or isRelevant sweep for one unit runs longer than sweepTimeoutMs (120 seconds unless the daemon's configuration sets another value).** (recoverable)
  - Detection: The sweep is raced against a timer for that unit and phase, with the limit given in the factory parts or read from the daemon setting.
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
- **An approved not-source pattern cannot be used: the first Story's checkPattern, called with negation not allowed, refuses it (it is not a string, is empty, only blanks, a comment line, holds a line break or NUL, or starts with '!'), or createPatternMatcher throws a RangeError for it.** (recoverable)
  - Detection: Each approved pattern is passed to checkPattern once, before matching, and a usable one to createPatternMatcher; the settings writer refuses these at save time, so this guards a record written by hand or by an older version.
  - Response: That pattern is not applied. A failed entry (cause settings-unreadable, path '.') names the pattern and the reason checkPattern gave. The files it would have covered stay unaccounted.
  - User impact: The review fails naming the pattern, so a mistyped approval is not read as permission.
- **A handler reads a file that was not kept, changed type, is over readMaxBytes (64 MiB unless configured) or fails to open.** (recoverable)
  - Detection: RepositoryFiles.read checks the path against the inventory, opens without following a link, checks the opened handle is a regular file and checks its size.
  - Response: The read rejects with a RangeError (not kept) or an Error naming path and cause. The handler decides what that means for its own project (usually an unread input); the gatherer adds nothing.
  - User impact: A swapped or oversized file is never silently read.
- **The factory is given a limit in its parts that is not usable: sweepTimeoutMs or readMaxBytes zero, negative, fractional, not a number, or a sweepTimeoutMs over the longest a timer can run.** (recoverable)
  - Detection: GathererFactory.create checks each value given in parts when it is called, before any gather.
  - Response: create throws a RangeError naming the field and the value. An omitted limit is not an error.
  - User impact: A caller's mistake is found when it builds the gatherer, not part-way through a review.
- **A configured limit is not a usable number: zero, negative, fractional, text, or a sweep limit over 2147483647.** (recoverable)
  - Detection: The limits reader checks each value read from the settings file for a positive integer, and the sweep limit also against 2147483647.
  - Response: The built-in default is used for that limit and a warning names the setting and the value; the other limit is read as usual.
  - User impact: The gather behaves as with no setting, and the log says why.
- **The daemon's settings file is malformed or cannot be read when the limits are taken from it.** (recoverable)
  - Detection: Reading or parsing the settings file throws inside the limits reader.
  - Response: Both built-in defaults are used and a warning is logged; nothing is written to the file.
  - User impact: The gather runs with the default limits.
- **The registry holds no units, or a language was refused at registration.** (recoverable)
  - Detection: units() is empty, or refusals() is not empty.
  - Response: Each refusal is a refused entry (language-not-supported) naming the missing parts. With no units, every file not covered by a not-source pattern is unaccounted. Nothing is guessed about what the language would have claimed.
  - User impact: The review fails naming the language, or the files.
- **The caller's signal aborts while the gather or scopeFiles runs.** (recoverable)
  - Detection: The signal is checked between phases and passed to the settler, to lsFiles and to each session; a pending race ends on the abort event.
  - Response: Running handlers are abandoned (their late results discarded), open sessions are closed, and gather or scopeFiles rejects with AbortError. No partial ledger or view is returned or kept.
  - User impact: The review or the regeneration stops without a result; nothing further is run or sent.
- **The request is not valid: root missing, not a directory, not absolute, or settingsRepo unregistered.** (terminal)
  - Detection: Checked before any other work, by gather and by scopeFiles.
  - Response: The call rejects with InvalidGatherRequest naming the field.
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
| A file no language claims whose drop a person approved for one language. | Skipped as 'approved-drop' naming that language; it does not fail the review. |
| An approved file inside a held or unavailable scope. | Skipped as 'approved-drop', not unaccounted. The scope still has its own held or unavailable entry; a held entry names only the files not approved. |
| A file approved for one language that another language claims. | It is claimed; the approval changes nothing. |
| A file approved for two languages that neither claims. | One 'approved-drop' entry naming both. |
| A path approved for a language that is not a registered unit. | The approval counts for nothing; the file is judged as if never approved. |
| A link whose path is approved. | It is judged by the link rules alone. |
| A file that is approved and also matches an approved not-source pattern. | One skipped entry, 'approved-drop'. |
| An approved path whose content changed, or that was removed and created again. | It is still 'approved-drop': the approval is of the path. |
| An approved path with no file on disk, or one the walk already skipped as ignored or never entered. | No 'approved-drop' entry; the earlier skip, if any, stands. |
| An approval or an undo made while a gather runs. | The gather uses the approvals it read at the start. Any disagreement with what the settler read leaves a file unaccounted or a scope held, so the review fails rather than passes. |
| No settings file, or neither gathering setting present, and no limit in the factory parts. | 120000 ms and 67108864 bytes. |
| A caller gives one limit in the factory parts and not the other. | The given one is used and the other is read from its setting. |
| A gathering setting changed while the daemon is running. | The next gather or scopeFiles call uses the new value; one already running keeps the values it started with. |
| A configured limit larger than the default. | It is used. |
| A report table of skip reasons built before this Story. | This Story adds the words for 'approved-drop', so no entry is shown as unrecognised. |
| A not-source pattern written gitignore-style: a folder pattern 'docs/', a glob '*.md', an anchored '/LICENSE' or a pattern with a path '**/fixtures/**'. | Each is matched through createPatternMatcher exactly as .gitignore would, against repository-relative paths, and covers only files nothing claims. |
| An approved not-source pattern '*.md' and a file 'NOTES.MD'. | Not matched: matching is case-sensitive, so the file stays unaccounted unless a pattern for 'NOTES.MD' is approved. This holds once the first Story's design states case-sensitive matching, which it is owed to do. |
| An approved not-source pattern '!keep.md', '# note', 'a\nb' or one of only blanks. | checkPattern refuses it: it is not applied, a failed entry names it and the reason, and it covers nothing. |
| A literal '#' file name approved as '\#name'. | checkPattern accepts it and it matches the file named '#name' only. |
| Two approved not-source patterns that both match one file. | One 'approved-not-source' skip, naming the first of them in the record's order. |
| scopeFiles and gather over the same root and ignore mode with no change between the calls. | The two views list and read the same files, because both come from one walk with the same rules. |
| scopeFiles over a root that holds links, sockets or other entries that are not regular files. | They are not in the view; they do not make scopeFiles reject, because they are not files a language could be asked about. |
| scopeFiles over a root with ignoreRules 'none'. | No git call is made; the view holds every file except the source-control entries and the rest of the walk's skips. |
| scopeFiles called twice while files change in between. | Each call walks again and returns its own view; a view already returned is not updated. |
| README, images, a .gitignore file or any other file no language claims and no approval covers. | Each is named as file-unaccounted until the user approves a not-source pattern for it, since the framework never decides what a file is. |
| A repository with thousands of unaccounted files. | Every one is an entry; the gatherer applies no cap, and grouping for reading belongs to the report Story. |
| A handler returns a graph that is itself not established (GraphOutcome established false). | The gatherer passes it through unchanged and writes no ledger entry for it: the audit Story writes that entry. Only a refusal, a throw or an over-time call makes the gatherer build a not-established graph, and then it writes its own entry. |
| A committed path that no longer exists on disk. | It is not a file in scope and gets no entry; the walk reports only what it found. |
| A link to a file inside root with an ordinary name. | No entry: the content is walked under its own path and the link is not followed. |
| A link that is ignored and uncommitted, pointing outside root. | Skipped as 'ignored' with the detail 'link, not followed', not a gap. |
| An empty root, or a root of only skipped content. | Every unit completes with no projects; the ledger holds only skip entries; nothing is unaccounted. |
| patterns 'stored-only' for a language with no stored version. | The settler returns an unavailable scope; an unavailable entry (patterns-unavailable) names it, and files in it are unaccounted with the same cause unless approved. |
| A settler scope that is unavailable because the model could not be reached. | An unavailable entry (patterns-unavailable) carrying the settler's detail; the gatherer adds nothing about reachability. |
| A held scope: a project whose new patterns would drop files the defaults match. | A held entry names the scope and the left-over files; files in it that no ready scope claims and no approval covers are unaccounted with cause patterns-held. |
| graphs false. | No graph handler is called and no tooling session is opened; ProjectGraph lists are empty. |
| A handler that finishes late, after its sweep was abandoned or the request was cancelled. | Its result or rejection is discarded and logged; it changes no ledger, unit run or file view, and raises no unhandled rejection. |
| Names with spaces, newlines, non-ASCII characters or backslashes, and Windows path separators. | Paths are kept exactly as found, with '/' as the separator in every result; the committed list is read NUL-separated so no name is mangled. |
| root reached through a link (for instance a temp folder that is a link to another place). | root is resolved once at the start and every comparison is against the resolved path. |

**Invariants to preserve**

- A review never completes with a file that is not accounted for or a language that failed: every such outcome is an entry that names it, and the gatherer never decides that a gap is acceptable. [[c33]]
- A file is accounted only by a language's claim, the repository's ignore rules, a named never-entered or source-control rule, or an approval a person gave (a not-source pattern or a dropped file); the framework never decides what a file is. [[c34]]
- Every language that claims part of a repository runs, and no language takes precedence by order: the result is the same in any registry order. [[c26]]
- A folder holding committed files is never skipped by an ignore rule, only the source-control folders are never entered by a shared rule, and every skip is named. [[c43]]
- Coverage spans the whole of the review's scope, whatever files the request names; the view scopeFiles returns is the same whole scope. [[c42]]
- Project code runs only inside a session from the permission gate, never in the walk or in a handler call the gatherer makes outside one. [[c6]]
- A running audit can be cancelled and then sends no further requests or tool calls. [[c19]]
- A limit never fails open: an unusable setting gives the default and never an unbounded sweep or read. [[c34]]
- What makes a not-source pattern usable is written once, in the first Story's pattern check, and the gatherer and the screen that records an approval both apply it. [[c72]]

## 7. Test strategy

**Test framework:** `node:test with node:assert/strict, run through the repository's test coordinator and tsx, as in src/indexer/__tests__/file-filter-git-conformance.test.ts and src/workflow/language-coverage/__tests__ (fixtures.ts supplies the stand-in language units). Tests build real folders under a temp directory, and use a real git for the committed-file rules; the analyzer's test lookup found no test for these helpers, so these patterns come from the file-filter tests.`

**Test levels**

- **unit** — Each walk rule on its own, over real temp folders: source-control folders, .gitignore with and without committed files, 'none' mode, nested clones with their own rules and committed lists, never-entered folders per language, link classification, unreadable directories, special files, the file view's list and read limits (including a small configured readMaxBytes), the approved not-source matchers (the shared pattern check, one matcher per usable pattern, case-sensitive matching, the first matching pattern named), scopeFiles's view and its rejection on an incomplete walk, entry ordering, and the reader of the two gathering settings (absent, usable, unusable and a malformed file).
  - Subjects: `src/workflow/language-coverage/gatherer-walk.ts: the walk, its skip records, the nested clone handling and the link records`, `src/workflow/language-coverage/gatherer-view.ts: RepositoryFiles.list and read over the inventory`, `src/workflow/language-coverage/gatherer-guard.ts: the race of a handler call against a deadline and an abort, abandonment of the late result or rejection`, `src/workflow/language-coverage/gatherer-not-source.ts: the checks and matchers built from the approved not-source patterns`, `src/workflow/language-coverage/gatherer.ts: the checks GathererFactory.create makes on sweepTimeoutMs and readMaxBytes, and scopeFiles`, `src/workflow/language-coverage/gatherer-limits.ts: the limits read from the daemon's settings file`
  - Fixtures: `temp-folder builder for trees with links, special files and unreadable folders`, `stand-in LanguageUnit factory from src/workflow/language-coverage/__tests__/fixtures.ts with scripted handlers (claims, throws, never settles, settles late, rejects late, returns a bad claim, returns a not-established graph)`
- **integration** — The whole gather over real folders with a real git, stand-in units and a stand-in settler: claiming by every unit, accounting of every file including approved drops, failure isolation, held and unavailable scopes, graphs and tooling sessions, cancellation, result order independence, a nested clone walked by its own rules, limits taken from a temporary settings file, and a conformance check of the committed-file and nested .gitignore rules against git itself; and scopeFiles over the same trees, compared with the view gather hands the settler.
  - Subjects: `src/workflow/language-coverage/gatherer.ts: GathererFactory.create, Gatherer.gather and Gatherer.scopeFiles`, `PatternSettler.settle called with the walk's file view and the mode derived from the request`, `PermissionGateFactory.forScope sessions for tooling projects`
  - Fixtures: `real git repository builder with committed files, ignored files, nested .gitignore files and nested clones (git config isolated from the machine's global ignore and exclude files)`, `stand-in PatternSettler returning ready, held and unavailable scopes, one of them unavailable with a detail saying the model could not be reached`, `stand-in ReviewSettingsStore holding not-source patterns and approved files per language`, `stand-in PermissionGate returning a session or a refusal`, `a stand-in source of the two limits and a temporary settings file`
- **contract** — The gatherer's types match the sc7 sketch (with the two optional limit fields on the factory parts and scopeFiles with its request) and use only sc2 states, causes and skip reasons, the added 'approved-drop' among them; the settings catalog holds the two gathering settings with their defaults.
  - Subjects: `src/workflow/language-coverage/__type-tests__: GatherRequest, ScopeFilesRequest, UnitRun, GatherResult, Gatherer (gather and scopeFiles), GathererFactory, SkipReason`, `src/config/__tests__/config-catalog-contract.test.ts: the two rows and the pinned row count`
- **smoke** — Measure the 60 second target for gathering about 50,000 files with no graph handlers and no model calls, and scopeFiles over the same tree, so the figures in the design are confirmed by measurement; the result is recorded, not asserted tightly.
  - Subjects: `Gatherer.gather over a generated 50,000-file tree with a stand-in claiming unit`, `Gatherer.scopeFiles over the same tree`
  - Fixtures: `generator of a 50,000-file tree`
- **live** — The link and path rules on the platforms the daemon runs on: Windows (junctions, backslashes, case-insensitive names) and macOS (case-insensitive names), run on the Windows and macOS machines used for the sandbox proofs.
  - Subjects: `the gatherer-walk and gatherer integration test files run on the Windows VM and the macOS VM`
  - Fixtures: `Windows VM`, `macOS VM`

**Acceptance mapping**

| Criterion | Proving tests |
| :--- | :--- |
| `ac22` | `src/workflow/language-coverage/__tests__/gatherer.test.ts: every unit that claims part of a root is run and each project is reported (TypeScript at the root, a second npm project in a subdirectory, a Gradle Kotlin project)`, `src/workflow/language-coverage/__tests__/gatherer.test.ts: the result is the same in any registry order and no language takes precedence` |
| `ac23` | `src/workflow/language-coverage/__tests__/gatherer.test.ts: a file no unit claims, no rule skips and no approval covers is a file-unaccounted entry naming that path`, `src/workflow/language-coverage/__tests__/gatherer.test.ts: a file inside a held scope is unaccounted with cause patterns-held`, `src/workflow/language-coverage/__tests__/gatherer.test.ts: an approval recorded for a language that is not a registered unit covers nothing`, `src/workflow/language-coverage/__tests__/gatherer.test.ts: a link whose path is approved is still judged by the link rules` |
| `ac24` | `src/workflow/language-coverage/__tests__/gatherer.test.ts: a file matching an approved not-source pattern is skipped as approved-not-source and is not unaccounted`, `src/workflow/language-coverage/__tests__/gatherer-not-source.test.ts: gitignore-style patterns (a folder, a glob, an anchored name and a '**' path) cover the files .gitignore would cover and nothing else`, `src/workflow/language-coverage/__tests__/gatherer-not-source.test.ts: matching is case-sensitive, so '*.md' does not cover 'NOTES.MD'`, `src/workflow/language-coverage/__tests__/gatherer-not-source.test.ts: a pattern checkPattern refuses (empty, blanks, a comment, a line break or NUL, a leading '!') is not applied and a literal '#' name written '\#name' is accepted`, `src/workflow/language-coverage/__tests__/gatherer.test.ts: an unusable approved pattern is a failed entry naming the pattern and the reason, and covers nothing`, `src/workflow/language-coverage/__tests__/gatherer.test.ts: of two patterns that match one file the skip names the first in the record's order`, `src/workflow/language-coverage/__tests__/gatherer.test.ts: an approval never hides a file a language claims`, `src/workflow/language-coverage/__tests__/gatherer.test.ts: an unclaimed file whose drop was approved is skipped as approved-drop naming the language, in a ready, a held and an unavailable scope`, `src/workflow/language-coverage/__tests__/gatherer.test.ts: a file approved for two languages is one entry naming both, and a file also matching a not-source pattern is approved-drop` |
| `ac25` | `src/workflow/language-coverage/__tests__/gatherer.test.ts: a unit whose handler throws is failed and the other units still complete`, `src/workflow/language-coverage/__tests__/gatherer.test.ts: a claim sweep that overruns a small configured sweepTimeoutMs is abandoned, its late result and its late rejection are discarded with no unhandled rejection, and the unit is failed`, `src/workflow/language-coverage/__tests__/gatherer.test.ts: a graph read over its graphTimeoutMs fails the unit and the unit's other projects are still read`, `src/workflow/language-coverage/__tests__/gatherer.test.ts: unreadable review settings make every unit could-not-run with a settings-unreadable entry`, `src/workflow/language-coverage/__tests__/gatherer.test.ts: a claim that names a project kind the descriptor does not declare fails the unit`, `src/workflow/language-coverage/__tests__/gatherer.test.ts: a graph a handler returns as not established is passed through unchanged and the gatherer writes no entry for it`, `src/workflow/language-coverage/__tests__/gatherer.test.ts: a settler scope that is unavailable because the model could not be reached is an unavailable entry carrying the settler's detail`, `src/workflow/language-coverage/__tests__/gatherer.test.ts: create refuses a sweepTimeoutMs or readMaxBytes that is not a positive integer`, `src/workflow/language-coverage/__tests__/gatherer.test.ts: a limit left out of the factory parts is taken from the daemon setting at each gather and a limit given in parts wins`, `src/workflow/language-coverage/__tests__/gatherer-limits.test.ts: an absent setting, an unusable setting and a malformed settings file each give the built-in default` |
| `ac26` | `src/workflow/language-coverage/__tests__/gatherer.test.ts: a root holding a few named files among many others accounts for all of them`, `src/workflow/language-coverage/__tests__/gatherer-walk.test.ts: the request has no way to narrow the walk`, `src/workflow/language-coverage/__tests__/gatherer-scope-files.test.ts: scopeFiles returns the whole scope, the same files gather hands the settler, and its request has no field that narrows it`, `src/workflow/language-coverage/__tests__/gatherer-scope-files.test.ts: scopeFiles rejects with ScopeWalkIncomplete for an unreadable directory, a failed git listing at the root and a failed listing in a nested clone, naming the first path, and returns no partial view`, `src/workflow/language-coverage/__tests__/gatherer-scope-files.test.ts: scopeFiles reads no review settings, calls no unit and no settler, opens no session and rejects with AbortError when cancelled` |
| `ac27` | `src/workflow/language-coverage/__tests__/gatherer-walk.test.ts: an ignored folder with no committed file is skipped whole as ignored and the rule is named`, `src/workflow/language-coverage/__tests__/gatherer-walk.test.ts: an ignored folder with a committed file is entered, the committed file is kept and uncommitted ignored files are skipped`, `src/workflow/language-coverage/__tests__/gatherer-walk.test.ts: a committed file matched by a .gitignore pattern is kept`, `src/workflow/language-coverage/__tests__/gatherer-walk.test.ts: source-control folders and a .git file are skipped as source-control`, `src/workflow/language-coverage/__tests__/gatherer-walk.test.ts: a nested clone is walked with its own .gitignore files and its own committed list, and the outer rules are not applied inside it`, `src/workflow/language-coverage/__tests__/gatherer-walk.test.ts: a nested clone whose folder the outer .gitignore ignores, with nothing tracked inside it, is skipped whole as ignored and no git call is made in it`, `src/workflow/language-coverage/__tests__/gatherer-walk.test.ts: a failed git call in a nested clone is a walk-incomplete entry for that folder and the walk goes on`, `src/workflow/language-coverage/__tests__/gatherer-walk.test.ts: a folder with a .git file (a linked working tree or submodule) is walked as a clone and its .git file is skipped as source-control`, `src/workflow/language-coverage/__tests__/gatherer.test.ts: a folder a language never enters is skipped inside that language's projects only and is named`, `src/workflow/language-coverage/__tests__/gatherer.test.ts: another language may still claim a file inside a folder the first never enters`, `src/workflow/language-coverage/__tests__/gatherer-git-conformance.test.ts: the walk keeps and skips exactly the files git's own listing does under nested .gitignore files and under a nested clone, with the machine's exclude files isolated`, `src/workflow/language-coverage/__tests__/gatherer-walk.test.ts: with ignoreRules none no .gitignore rule applies and no git call is made` |
| `ac28` | `src/workflow/language-coverage/__tests__/gatherer-walk.test.ts: a link leading outside the root is a link-not-followed entry`, `src/workflow/language-coverage/__tests__/gatherer-walk.test.ts: a link that cannot be resolved is a link-not-followed entry`, `src/workflow/language-coverage/__tests__/gatherer.test.ts: a link into an ignored, source-control or never-entered folder is a link-not-followed entry`, `src/workflow/language-coverage/__tests__/gatherer.test.ts: a link named like a file a unit says is relevant is a link-not-followed entry`, `src/workflow/language-coverage/__tests__/gatherer-walk.test.ts: an uncommitted link that .gitignore ignores is skipped as ignored and named`, `src/workflow/language-coverage/__tests__/gatherer-walk.test.ts: a link is never followed and a harmless link inside the root adds no entry`, `src/workflow/language-coverage/__tests__/gatherer-scope-files.test.ts: links and files that are not regular files are not in the scopeFiles view and do not make it reject`, `src/workflow/language-coverage/__tests__/gatherer-view.test.ts: a read over a small configured readMaxBytes is refused with the path named, and a file swapped for a link after the walk is refused` |

## 8. Migration

**State before:** No gatherer exists. The only file selection code is the indexer's FileFilter (src/indexer/file-filter.ts:391-425), used by the index and the analyzer's walkers, which silently skips generated or minified files, .insrc, nested repositories, unreadable directories and non-file links, and also applies per-machine exclude and global gitignore files. The earlier coverage drafts in src/workflow/language-coverage (coverage.ts, graph.ts) are not the sc7 contract and are reworked by the first Story. The module has no importers outside src/workflow/language-coverage, and nothing walks a reviewed root, accounts for its files or hands a caller the file view a pattern settlement needs. The first Story's pattern check and matcher are designed but not built, and the matcher's case-sensitivity is still owed to that design.

**State after:** src/workflow/language-coverage holds the gatherer: the accounted walk (which judges a nested clone by its own .gitignore files and committed list), the file view, the guard for handler calls, and GathererFactory.create with Gatherer.gather and Gatherer.scopeFiles as in sc7 and AMD-ceb5eb0d010941f0-22, taking the two optional limits sweepTimeoutMs and readMaxBytes, and skipping approved dropped files as 'approved-drop'. Approved not-source patterns are checked with the first Story's checkPattern and matched with its createPatternMatcher, one matcher per usable pattern. The factory it exports takes a limit its caller leaves out from the daemon settings review.gathering.sweepTimeoutMs and review.gathering.readMaxBytes, which are in the settings catalog, and 'approved-drop' is part of the skip reason type. Nothing outside the module calls it yet; the audit Story wires it into the review and the settings screen calls scopeFiles for a regeneration. FileFilter, runFileFilter and lsFiles are unchanged, and lsFiles is called only with cached true, once per git working tree.

**Zero downtime:** yes — **Data rewrite:** no

**Steps**

1. Confirm the first Story's types for sc1, sc2, sc3 and sc4 (the approved files on each language record included), its checkPattern and createPatternMatcher, the permission gate's types and the settler's types are in place, with the `files` field of AMD-ceb5eb0d010941f0-2 on the settler's request. — ↩ rollbackable _(needs: `Story s1 built, with checkPattern and a case-sensitive createPatternMatcher`, `AMD-ceb5eb0d010941f0-22 approved`)_
2. Add the 'approved-drop' value to the skip reason type if it is not there, and its words to the report's wording table if that table is already built. — ↩ rollbackable
3. Add the two gathering settings to the settings catalog with the present defaults, raise the pinned row count, and add the reader of the two values. — ↩ rollbackable
4. Add the walk, the file view and the call guard as new files in src/workflow/language-coverage, with their unit tests. — ↩ rollbackable
5. Add the approved not-source checks and matchers over the first Story's functions, with their unit tests. — ↩ rollbackable
6. Add the gatherer and its factory, the claim and accounting steps, the ledger writer and scopeFiles, with the integration and contract tests, including the comparison with real git on a temp repository that holds a nested clone and the comparison of the scopeFiles view with the one gather hands the settler. — ↩ rollbackable
7. Run the 50,000-file measurement for gather and scopeFiles and record the figures in the plan; run the walk and gatherer tests on the Windows and macOS machines and record the results. — ↩ rollbackable
8. Export the factory from the language-coverage module, with the two settings applied, for the audit, snapshot, settings-screen and acceptance Stories to use. No call site exists until they are built. — ↩ rollbackable

**Backward compat:** No existing public API changes. The gatherer is a new internal shared surface. Two daemon settings and one skip reason value are added; a settings file without the two settings behaves as the defaults. FileFilter, runFileFilter, createRepoIgnoreFilter and lsFiles keep their present behaviour, so the index, the analyzer and the build checks are unaffected. The dependencies on other changes are the settler's `files` field, the approved files of the settings record, the first Story's pattern check and matcher, and the approval of the scopeFiles amendment.

## 9. Alternatives considered

### 9.1 a1: One walk behind both gather and scopeFiles; the exported factory reads the daemon's settings for limits not given; not-source patterns use the first Story's check and matcher — **CHOSEN**

scopeFiles runs the same walk as gather and returns its file view, rejecting when the walk is incomplete; not-source patterns are checked and matched through the shared functions.

The walk that builds the file inventory is one internal function. gather runs it and goes on to claim and account; scopeFiles runs it with the same skip and link rules and returns only the RepositoryFiles view, reading no review settings, claiming nothing, settling nothing and writing nothing. A walk that is incomplete (the root's committed list cannot be had, or a directory cannot be read) makes scopeFiles reject with an error naming the first gap, because a settlement compares patterns over the listed files and would take an unlisted file as absent. The two limits (sweepTimeoutMs, readMaxBytes) are added to the settings catalog and the exported factory reads them when the caller gives none, as before. Each approved not-source pattern is checked with the first Story's checkPattern with negation not allowed, and one matcher per usable pattern is built with createPatternMatcher, so matching is the shared, case-sensitive rule and a skip can name its pattern; the walk's own .gitignore rules keep using the ignore package, since they are git's rules.

### 9.2 a2: Each caller reads the limits and passes them

This Story adds the settings and a reader; every place that creates a gatherer passes the two values.

Add the two catalog rows and a function that reads them. The preview wiring, the audit composition and later callers call it and pass the values as factory parts. The factory stays free of file reads. scopeFiles and the not-source handling are as in the first alternative.

**Rejected because:** Equal on the walk and the patterns, but a caller that forgets to pass the limits silently ignores the user's setting and other Stories' designs would change.

### 9.3 a3: scopeFiles returns the partial view it could walk

On a gap, scopeFiles returns what it could list and lets the caller decide.

scopeFiles never rejects for an incomplete walk. It returns the view of what was listed, with no record of the gap, since it writes no ledger. The settler and the screen cope with a shorter list.

**Rejected because:** Cheapest, but a regeneration judged on a shortened file list could miss a left-over file and the gap is recorded nowhere; this breaks the rule that nothing is skipped without a record.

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
- **[[c71]]** `doc` `docs/plans/language-coverage-decisions.md:294` — "**Approving the drop is enough**"
- **[[c72]]** `doc` `docs/plans/language-coverage-decisions.md:332` — "**The not-source rule is the shared pattern check**"

## 11. Open questions

- Before this is built the amendment that adds scopeFiles to the gathering contract (AMD-ceb5eb0d010941f0-22) must be approved.
- The first Story's design needs a further revision: createPatternMatcher must be stated as case-sensitive, because this design's case-sensitive matching of approved not-source patterns depends on it.
- Decided in this design and open to change: an unusable gathering setting gives the built-in default with a logged warning rather than failing the gather, as other daemon settings do.
- Decided in this design and open to change: scopeFiles rejects with ScopeWalkIncomplete when part of the root could not be listed, rather than returning a shorter view, so a regeneration is never judged on missing files.
- DEF constraint k8 and criterion ac23, and the HLD framework summary, list three ways of accounting for a file; decision 48 adds a fourth. Both need a back-flow.
- Self-audit gaps (partial): the HLD context is carried as supplied (sm2); the call sites and some invariants rest on earlier analysis and the first Story's design, not a new analyzer pass (dm1, ep3); the Epic constraints were not scored one by one (alt2).
