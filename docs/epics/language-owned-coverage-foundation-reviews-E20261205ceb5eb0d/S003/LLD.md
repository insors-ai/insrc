<!-- insrc:artifact LLD-ceb5eb0d010941f0-s3 -->

# LLD: STORY-ceb5eb0d010941f0-s3 — Follow the tools a project actually uses

## Summary

**Epic:** `language-owned-coverage-foundation-reviews`
**HLD base run:** `wf-1796474811055-9c4l91`
**HLD effective hash:** `71d88bcb48bb...`
**Tracker:** [insors-ai/insrc#535](https://github.com/insors-ai/insrc/issues/535)

This Story builds the settler that decides which patterns are in force for one language in one repository. It asks the language which tools and versions apply, reuses what is stored or has the language generate patterns once through a model, checks each generated gitignore-style line and compares what the defaults match with what the generated groups match. A project is held only when its patterns drop a file the person has not approved for that language, whatever the tool version. When the model cannot be reached it says so on the scope, apart from an answer that fails the checks, and it records which tool versions are in use. Over a review's private copy it only adds to the stored records: it takes no file off a list waiting for approval and no tool version off the list of those in use. Nothing calls the settler yet, and a real-model trial must pass before any language relies on generated patterns.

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
12. [Open questions](#12-open-questions)

## 1. Epic impact analysis

**Does not apply**: No other Story of this Epic has an approved BUILD yet, so there is nothing already built to analyse.

## 2. HLD context

> See **HLD-ceb5eb0d010941f0** § 2. Framework summary

**Rollout phase:** Phase C: patterns and file accounting
**Owns:** `sc6` (Pattern settlement)
**Consumes:** `sc1` (Language unit and handlers), `sc2` (Coverage ledger vocabulary), `sc4` (Per-repository review settings), `sc5` (Tooling permission gate)

**Adjacent scope (owned by other stories — do NOT implement here):**
- `s1`: Reworking the existing module and its draft test units to the handler contract, including removal of the shared marker catalogue and any shared file-name rule; the description schema and its checker; the registry's refusal messages; the shipped list of units; the schema-version rule; the semver, Go module and custom orderings; how the review settings record is stored under the repository's own entry in the daemon's settings file, validated on read and written on the existing serialised writer queue with a new typed writer beside the flat key writer. — owns `sc1`, `sc2`, `sc3`, `sc4`
- `s2`: The private copy tooling runs in and its record of copied bytes, the Linux sandbox, the macOS sandbox, the Windows Subsystem for Linux 2 protections, the hiding of home folders, other disks and shares, the recorded list of proven platforms and how each platform is proven on a real machine before it is recorded, cancellation and the guidance for enabling permission. — owns `sc5`
- `s4`: How the walk visits a root; how the .gitignore and committed-file rules, the source-control folders, the per-project never-entered folders and the link rules are applied and recorded; how projects found only by generated patterns are settled before they are checked; how approved not-source patterns are matched; how a handler is guarded, bounded in time, abandoned and cancelled. — owns `sc7`
- `s5`: The rules that put each entry under exactly one heading, heading wording, the per-host tally, the naming of skipped content and generated patterns, the all-covered line, the rendered text and its escaping. — owns `sc8`
- `s6`: Which causes stop and which are declared limits, the wording of what is missing, and the Review settings surface in both IDE clients that shows permission, mirrors, private name patterns, approved not-source patterns and pending pattern approvals together, lets the user change them and ask for regeneration, and is the only way a person records an approval. — owns `sc9`
- `s7`: The advisory service and batching, the source-to-outcome rules including private name patterns and how an undeclared registry is explained, matching a version against a range with the language's comparer, retry, timeout and cancellation. — owns `sc10`
- `s8`: How the commit's objects are written without a checkout; how links, submodules and large-file pointers are materialised or recorded as unavailable; how named files are checked and copied; how left-out content is listed; where the folder lives and how abandoned ones are removed; keeping the registered repository's path on the copy so that repository's settings apply; keeping the freshness pause for named files; the translation of the analyze tools' paths and the confirmation of findings against the snapshot's files. — owns `sc11`
- `s9`: The order of the audit; how each advisory outcome and each left-out path becomes a ledger entry; changing the review rounds and report to run on the snapshot and take a complete audit; the failed answer and the record kept in the repository; cancellation through the step; and removing the handler's call to the previous collector, with no flag. The previous collector stays in the repository unused by the review. — owns `sc12`
- `s10`: The case list and example layout with its required cases, how a missing tool, model or service makes a case skipped, the rule that completeness needs every case passed, the check that no credential reaches a generation prompt, the stand-in advisory transport and the report language epics attach to their approvals. — owns `sc13`
- `s11`: Switching the build gate, package tool and analyzer to the registry after TypeScript support is fully built: asking the tool's version in the repository and using that version's listed commands, running each language's typecheck and tests where languages share a folder, per-language command settings that override them, keeping explicitly set commands, the package tool's error for an unsupported language, the analyzer's unknown test status, and the tests that pin today's behaviour until the switch.
- `s12`: Private implementation of s12: Security bootstrap on repository registration

## 3. Contract details

**Surface level:** internal-shared

### 3.1 `PatternSettlerFactory.create`

```typescript
create(parts: { readonly settings: ReviewSettingsStore; readonly model: PatternModel }): PatternSettler
```

**Parameters:**
- `parts: { readonly settings: ReviewSettingsStore; readonly model: PatternModel }` — The review settings store the stored patterns are read from and written to, and the model service generation asks.

**Returns:** `PatternSettler` — A settler that holds no state between requests except the lock described under settle.

**Postconditions:**
- Makes no call and reads nothing: the store and the model are used only when settle runs.
- A second factory over a stand-in clock, program lookup, scratch folder and file-comparison limits exists for tests; the shipped one uses the real ones.

### 3.2 `PatternSettler.settle`

```typescript
settle(request: SettleRequest): Promise<readonly SettledScope[]>
```

**Parameters:**
- `request: SettleRequest` — The registered repository whose settings count, the root, the one language, the tooling provider, the mode, the file view of the review's scope and an optional signal.

**Returns:** `Promise<readonly SettledScope[]>` — One settled scope per directory the language's inspection named, ordered by directory, or one 'unavailable' scope for directory '' with the default groups when the settlement could not start, so a caller always has something to record. A scope that is unavailable only because the model could not be reached carries modelUnreachable.

**Errors:**
- `AbortError` when The signal aborted before or during the settlement; nothing is stored after the abort is seen, and a write already handed to the writer completes.

**Preconditions:**
- settingsRepo is a registered repository; the daemon method that asks for the settlement checks that.
- request.unit is a registered unit; one language per request.
- In 'settle' and 'regenerate' modes, request.files lists the whole of the root's scope. Over the repository itself, a caller with a narrower view uses 'stored-only', which writes nothing. A review's private copy may lack uncommitted files, and the add-only rules for a copy are what make settling over it safe.

**Postconditions:**
- Rejects only for cancellation; every other failure is an 'unavailable' scope with the reason in detail.
- Runs one settlement at a time for the same repository and language; a second request waits, cancellably, and then sees what the first stored.
- A settlement is over the repository itself when the resolved real path of root equals that of settingsRepo. Any other root, and a root whose real path cannot be resolved, is a copy.
- Order of work: cancellation, the permission-free reads of the settings record (an unreadable record gives the unavailable scope), the language's inspection, the grouping of inspections by tool version key, then per key: reuse or generate, check, compare, store, judge against the approved files; then the keys in use are recorded; per directory the scope is returned.
- Patterns are gitignore-style lines matched with createPatternMatcher, case-sensitively, over repository-relative '/' paths of files; within a group the last matching line decides and a '!' line takes a file out again.
- A file is dropped when the default lines of a group match it and the version's lines for that group do not. A stored version is usable when its defaults digest is current and every file it drops now is on its stored left-over list or among the language's approved files.
- 'stored-only' inspects, reads the record and compares but never calls the model or writes; a key with no usable stored version is 'unavailable'. 'settle' reuses a usable version and otherwise generates once for the key. 'regenerate' generates for every current key and keeps the stored version when generation fails.
- Over the repository, a reused version whose dropped files differ from its stored left-over list is written again with the same groups and generatedAt and the current list, without asking the model, so that approving, undoing, the cleanup and the settings screen speak about the current files.
- Over a copy, a reused version is written again only when the copy drops a file the stored list does not hold, and the list written is the stored one with those files added: no file is taken off it (decision 102).
- Over a copy, the left-over list of a newly generated version holds, per group, the files it drops in the copy and every file the stored version of the same key listed for that group, taken from the record as read before the settlement's first write. A listed file is carried whether or not the copy holds it or the new lines drop it.
- A written version carries no state and no approval, and the settler never changes the approved or undone files.
- The status is worked out from the files dropped now and the approved files in the record, read again after a write. 'ready': nothing is dropped, or every dropped file is approved; the set holds the stored generated groups and the language's default groups for the others, and leftOver is empty. 'held': at least one dropped file is not approved; the set holds the default groups and leftOver names, per group, only the files not approved. 'unavailable': the set holds the default groups and detail says why. A file that is only carried in a stored list affects neither the status nor the scope's leftOver.
- Each generation asks the model through its own wrapper, which notes any ask that fails. When one did, what the language returned or threw is discarded, no further attempt is made for the key, nothing is stored for it and its scopes are 'unavailable' with the failed ask's reason.
- modelUnreachable is set, to true, only on a scope whose sole reason for being unavailable is an ask that failed with PatternModelUnavailable marked unreachable. It is left unset for an unreadable record, a refused inspection, a changed checkout, a refused write, the comparison limits, a refused or ill-formed answer and every ready or held scope.
- An approval counts for the language in this repository whatever the tool version, the directory or the generation that drops the file.
- Over the repository, in 'settle' and 'regenerate' modes, after the keys are processed, the settler writes the sorted distinct keys of the inspection as the language's keys in use, when the language has a record and the stored list differs; an empty inspection records an empty list. A key whose patterns could not be generated is still in use.
- Over a copy, in 'settle' and 'regenerate' modes, the settler writes the stored keys in use with the inspection's keys added, sorted, only when the language's record holds a list and the addition changes it. It takes no key off the list and writes none where no list is recorded (decisions 103 and 95).
- Nothing is recorded about keys in use in 'stored-only' mode, after an abort, or when the inspection was refused or a session changed the checkout. A refused write makes the scopes 'unavailable', so a version in use is never hidden from the pending list.
- The settler writes only put-patterns and set-in-use changes. It never approves, never undoes, never asks for a version or an approval to be removed and never changes the permission. The writer's own rule still drops a language's other versions when a version is put under a changed defaults digest.
- Every session the language was handed is closed before settle returns; a session that reports its checkout changed makes every scope of the request 'unavailable'.

### 3.3 `ToolProbe.machine`

```typescript
machine(request: ToolingRequest): Promise<ToolingResult>
```

**Parameters:**
- `request: ToolingRequest` — A program name, its arguments and a time limit; the program is asked on the machine, outside the repository.

**Returns:** `Promise<ToolingResult>` — The exit code and output of the program run from an empty private folder, or exitCode null with the reason in stderr.

**Postconditions:**
- Never rejects: a program that is not a bare name, cannot be found, leads into the repository or the root, a time limit that is not a whole number of milliseconds from 1 to 2147483647, more output than 1 MiB in a stream and a cancelled request are answered in the result.
- Runs without a shell, in its own process group, with the environment the reviewed-repository helper builds for the root, from a new empty owner-only folder that is removed when the settlement ends.
- Nothing of the repository is read or run: the program is found on the search path outside the repository and the root.

### 3.4 `ToolProbe.repository`

```typescript
repository(directory: string): Promise<ToolingSession | ToolingRefusal>
```

**Parameters:**
- `directory: string` — The project's directory below the root.

**Returns:** `Promise<ToolingSession | ToolingRefusal>` — What the request's tooling provider answers for that directory, with the session wrapped so the settler can see whether it was closed and whether the checkout stayed unchanged.

**Preconditions:**
- Used only by a language that asks the repository's own tool.

**Postconditions:**
- Without permission the provider's refusal is returned unchanged and nothing of the repository runs.
- Asked at most once per directory per request by the settler's own bookkeeping; a second call returns a new session.

### 3.5 `PatternModel.ask`

```typescript
ask(prompt: string, responseSchema: object): Promise<unknown>
```

**Parameters:**
- `prompt: string` — The language's own generation prompt.
- `responseSchema: object` — The JSON schema the answer must satisfy.

**Returns:** `Promise<unknown>` — The answer, checked against the schema, from the provider the pattern-generation role resolves to.

**Errors:**
- `PatternModelUnavailable` when The role resolves to no usable provider or model (unreachable true), or the provider's call failed or gave no usable answer. unreachable is what isModelCallFailure says of the error: true for a failed call, false for an answer that does not parse or fails the schema after the provider's attempts, for an input too large and for a request the server rejects for its content. The reason is the error's message and the error is its cause.

**Postconditions:**
- Asks one question at a time: a second call waits for the first.
- Resolves the provider when first asked, not when made, and never builds one outside the role router's rules (a local or CLI provider only).
- Adds nothing to the prompt except, on the settler's second and third attempt at one generation, a closing paragraph naming why the previous answer was refused.
- A cancelled call is passed on as AbortError, never as PatternModelUnavailable.

## 4. Data model changes

### 4.1 `SettleRequest, SettledScope, PatternSettler, PatternSettlerFactory` — new

The sc6 types as sketched, with the two fields the amendments add (files on SettleRequest, modelUnreachable on SettledScope), in the language-coverage module beside the sc1 types, with the settler's code in a new settlement folder of the module and the factory exported as patternSettlerFactory. A directory is written as ClaimedProject.directory writes it. In a held scope leftOver names only the files not approved.

**Call sites:**
- `src/workflow/language-coverage/unit.ts`

### 4.2 `SettledScope.modelUnreachable (sc6)` — field-add

An optional boolean, true only when the scope is unavailable solely because a call to the model failed: no connection, the model not installed, the provider's request failing, or no usable provider for the role. An answer that fails the checks or the schema, and a request the server rejects for its content, leave it unset, as does every other cause of unavailable, including a failed tool inspection (decision 78). Story s12 reads it and records no failure for a language whose only unavailable scopes carry it (decision 76). Proposed by AMD-ceb5eb0d010941f0-26.

```
+ readonly modelUnreachable?: boolean   // on SettledScope
```


### 4.3 `defaults digest` — invariant-change

The value stored as LanguagePatternRecord.defaultsDigest is the lower-case hexadecimal SHA-256 of the canonical JSON of the language's default groups sorted by group id, each as its group id, role and default patterns in the order declared, which matters because a later gitignore line overrides an earlier one. A release that changes any default line, its order, a group or a role changes it, which is what makes the stored versions of the language stale. The approved files are not tied to it.

**Call sites:**
- `src/workflow/language-coverage/unit.ts`

### 4.4 `stored pattern version content` — new

A stored version is the GeneratedPatternVersion of the settings record: only the generated groups, each the complete ordered list of lines now in force for one of the language's own default group ids; generatedAt, the settler's clock when the groups were generated; and the left-over list per group, every file the version dropped at the last settlement over the repository that wrote it, approved or not, together with any file a later settlement over a copy added. A write from a copy keeps every file the stored version listed (decision 102). It has no state and no approval. A group the version does not name keeps its defaults. When the language answers that the defaults serve the tool version, the version is stored with no groups and no files dropped, so it is not asked again; that never happens for a generation in which an ask failed.

**Call sites:**
- `src/workflow/config/repo-config-store.ts:109`

### 4.5 `approved files` — invariant-change

The settler reads the language record's approvedDrops, which only a person's action changes, and compares by repository-relative path. An approval of a deleted file stays until a person asks for the cleanup (decision 55). Counting an approved file as accounted for in a review is the gatherer's work, from the same settings record.

**Call sites:**
- `src/workflow/config/repo-config-store.ts:109`

### 4.6 `tool versions in use` — new

LanguagePatternRecord.inUseKeys, proposed for sc4 by AMD-ceb5eb0d010941f0-20 with the change set-in-use: one sorted list per language of the tool version keys in use. A settlement over the repository replaces it with the keys it saw across all directories; a settlement over a copy only adds the keys it saw (decision 103). A stored version whose key is not listed is no longer in use; with no list recorded every version counts as in use, and a copy writes none. The writer and the reader of the field are the first Story's, and the change is used as it is.

```
interface LanguagePatternRecord { ...; readonly inUseKeys?: readonly string[] }; | { kind: 'set-in-use'; languageId: string; toolVersionKeys: readonly string[] }
```

**Call sites:**
- `src/workflow/config/repo-config-store.ts:109`

### 4.7 `tool version key and directory rules` — new

A key is a non-empty text of at most 256 characters without control characters. Directories must be unique within one inspection, relative, with '/' separators, without '..' or a leading './'. A violation makes the whole inspection 'unavailable', because patterns cannot be tied to what the language could not name. The patterns of one key come from the first directory with that key, in directory order, and apply to every directory sharing it; the dropped files are compared over all of them.

**Call sites:**
- `src/workflow/language-coverage/unit.ts`

### 4.8 `generated pattern rules` — new

Replaces the earlier bounded regular-expression grammar. A generated line is accepted only when checkPattern, with negation allowed, accepts it; it is at most 256 characters; it has at most two '**' segments, because three take seconds on a long path with the matching package; every unescaped '[' is closed around at least one character with no reversed range, and it does not end in a lone backslash, both of which the package accepts and silently matches nothing with. A group has at most 64 lines and a version at most 256; a group with any line has at least one that is not a negation. A generated group must name one of the language's default group ids, and its lines replace that group's defaults. Paths longer than 1024 characters are not matched by generated lines. The language's own default lines are not held to these bounds: they are insrc's code.

**Call sites:**
- `package.json:55`
- `src/indexer/file-filter.ts:41`

### 4.9 `file comparison limits` — new

A settlement compares over at most 200,000 files and gives up after 60 seconds of matching, checked between files; either makes the key's scopes 'unavailable' as too large. One matcher is built per group and line list and reused across the files.

**Call sites:**
- `src/workflow/language-coverage/unit.ts`

### 4.10 `machine tool probe` — new

The probe's machine call uses the existing program lookup (applied to the root and, when different, to the registered repository), the reviewed-repository environment for the root, and the existing command runner from a new empty owner-only folder under the daemon's temporary folder with its own prefix; stale folders of that prefix older than a day are removed when a settlement starts. Pinned versions are not read by the settler: the language reads them as text through the file view.

**Call sites:**
- `src/daemon/tools/reviewed-repo-env.ts:102`
- `src/daemon/tools/reviewed-repo-env.ts:265`
- `src/daemon/tools/shell-helper.ts:163`

### 4.11 `pattern-generation model role` — new

A new role in the closed role registry, 'coverage.patterns', critical with default tier core: what the patterns say decides which files a review looks at, so accuracy governs and the core floor applies. The role registry's tests and the tier table in the daemon guide gain it.

**Call sites:**
- `src/config/role-taxonomy.ts`
- `src/indexer/doc-relations-provider.ts:30`

### 4.12 `pattern model service` — new

A PatternModel made from the analyze configuration and the registered repository: it resolves the role through the role router (as the document-relations selection does, requiring the family's definitions to list the model), builds the provider on first use, asks through the provider's structured completion with the given schema and up to three attempts, and serialises calls. A failure is raised as PatternModelUnavailable, whose unreachable flag comes from the existing shared test isModelCallFailure and is also set when the role yields no usable provider or model; the service looks for no wording of its own in error messages.

**Call sites:**
- `src/indexer/doc-relations-provider.ts:55`
- `src/analyze/context/model-failure.ts:64`
- `src/analyze/context/role-router.ts:167`
- `src/analyze/context/shaper-provider.ts:220`

### 4.13 `generation trial and record` — new

A live test run against a real model with a stand-in language that has its own prompt: it proves generation of gitignore-style lines, the pattern check and the hold end to end. Its dated result is recorded in the program's plan documents. A language epic does not rely on generated patterns until the trial has passed, and a failed trial reopens this design.

**Call sites:**
- `docs/plans/language-coverage-decisions.md`

## 5. Diagrams

- [Sequence diagram](./sequence-diagram.html)

## 6. Interaction with shared contracts

| Contract | Role | How |
| :--- | :--- | :--- |
| `sc6` | implements | Implements the settler and its factory as sketched, plus the two fields the amendments add: the caller's file view and modelUnreachable on a settled scope. |
| `sc1` | consumes | Calls inspectTools and generatePatterns on the unit's handlers and builds the ToolProbe and PatternModel instances the handlers are given. Uses checkPattern and createPatternMatcher of the first Story's proposed gitignore-style wording, with matching stated as case-sensitive. It adds nothing to the handlers and takes no language decision: the prompt, the tool names and the version key are the language's. |
| `sc4` | consumes | Reads the language's record, with its versions, approved files and keys in use, through ReviewSettingsStore.read and writes only put-patterns and the proposed set-in-use changes through apply. Over a copy it merges with what is stored before it writes, so the writer and its changes are used as they are. Approving, undoing and cleaning up are a person's actions and never the settler's. |
| `sc5` | consumes | Hands the request's ToolingSessionProvider to the language through ToolProbe.repository and passes its refusals on unchanged; it asks for no session itself. |
| `sc2` | consumes | Writes no ledger entry. The set's generated groups are what the caller records as the generated patterns used, and a held or unavailable status with its detail is what it records as patterns-held or patterns-unavailable. |

## 7. Error paths

**Error cases**

- **The settings record cannot be read: the file is unreadable or malformed, or the review value has the wrong shape.** (recoverable)
  - Detection: ReviewSettingsStore.read answers SettingUnreadable when the settler reads the language's record, at the start or again after a write.
  - Response: At the start: one 'unavailable' scope for directory '' with the default groups and the store's detail, with nothing asked, generated or written. After a write: the key's scopes are 'unavailable' with that detail.
  - User impact: The review stops naming the setting to fix; no patterns are chosen on a record that could not be read.
- **The real path of the root or of the registered repository cannot be resolved.** (recoverable)
  - Detection: The call that resolves the path fails.
  - Response: The root is treated as a copy, so nothing is taken off any stored list.
  - User impact: A list is never shortened on a path that could not be checked.
- **The language's inspection throws, returns a malformed answer, or names a directory twice, an absolute or climbing directory, or a tool version key that is empty, too long or has control characters.** (recoverable)
  - Detection: The settler wraps the call and checks every inspection against the directory and key rules before grouping.
  - Response: One 'unavailable' scope for directory '' with the default groups and detail naming the language, the directory or key and the rule, without modelUnreachable; the recorded keys in use are left as they were.
  - User impact: The review stops naming which language could not say what tools apply; a set-up counts it as a failure (decision 78).
- **A machine tool cannot be found, is not a bare name, leads into the repository or the root, fails to start, runs past its limit, or writes more than 1 MiB to a stream.** (recoverable)
  - Detection: The probe checks the name and the limit, resolves the program on the search path outside the repository and root, and watches the run's exit, timer and byte counts.
  - Response: ToolingResult with exitCode null and the reason in stderr; the language decides what a missing tool means, and the settler does not treat it as an error by itself.
  - User impact: A tool that is absent shows as an absent tool in the language's answer, not as a crash.
- **The repository's own tool is asked without permission, or on a platform not proven.** (recoverable)
  - Detection: The request's tooling provider answers a ToolingRefusal.
  - Response: The refusal is returned to the language unchanged; the settler does not ask again and does not fall back to running anything in the repository.
  - User impact: The language keeps working from the machine's tools and the pinned versions it reads as text.
- **A session the language was given reports that the checkout changed, or was never closed.** (recoverable)
  - Detection: The wrapper around the session records the close result; the settler closes any session left open when it finishes.
  - Response: Every scope of the request is 'unavailable' with detail saying the project's tool changed the checkout, without modelUnreachable; no keys in use are recorded and nothing is stored.
  - User impact: A tool that altered the files can not set the patterns, and the person is told.
- **The model cannot be reached: the role resolves to no usable provider or model, the connection is refused or dropped, the model is not installed, the server fails or the CLI call exits with an error.** (recoverable)
  - Detection: PatternModel.ask throws PatternModelUnavailable with unreachable true, set from isModelCallFailure or from the failed provider selection; the generation's wrapper notes it.
  - Response: The key's scopes are 'unavailable' with the reason and modelUnreachable true; no further attempt is made for the key and nothing is stored for it; stored versions are untouched; other keys are still settled and the key is still recorded as in use.
  - User impact: The review stops naming that patterns could not be generated and why; a set-up does not count it and tries again (decision 76).
- **The model is reached and gives nothing usable: the answer does not parse or meet the schema after the provider's own attempts, the prompt is too large, or the server rejects the request for its content.** (recoverable)
  - Detection: PatternModel.ask throws PatternModelUnavailable with unreachable false.
  - Response: The key's scopes are 'unavailable' with the reason and no modelUnreachable; nothing is stored for the key; stored versions are untouched and the key is still recorded as in use.
  - User impact: The review stops with the reason; a set-up counts it as a failure.
- **The language catches a failed ask and answers as if the model had spoken, for example null or groups of its own.** (recoverable)
  - Detection: The generation's wrapper around the model has noted a failed ask when the language's generation returns.
  - Response: The answer is discarded and the key is treated as the failed ask says; no version is stored.
  - User impact: A failure of the model is never stored as 'the defaults serve this version'.
- **The language's generation throws with no failed ask, returns the wrong shape, or returns a group that names no default group of the language.** (recoverable)
  - Detection: The settler checks the answer against the groups the unit declares.
  - Response: The attempt is refused with the reason and generation is tried again, up to three attempts in all, the later ones with a closing paragraph naming the reason; after the third the key's scopes are 'unavailable'.
  - User impact: A model that invents a group cannot change what is covered.
- **A generated line is refused: empty, blank, a comment, holding a line break, longer than 256 characters, with more than two '**' segments, an unclosed or reversed bracket or a lone trailing backslash; a group has only negations; or a group or version has too many lines.** (recoverable)
  - Detection: The settler checks every line with checkPattern and then its own bounds before any matcher is built.
  - Response: The attempt is refused with the line and the rule and retried; after three attempts the key's scopes are 'unavailable' naming the line.
  - User impact: A line that would match nothing without saying so, or take seconds on one path, never reaches a stored version.
- **A stored version holds a line checkPattern refuses, for example written by hand.** (recoverable)
  - Detection: createPatternMatcher throws a RangeError when the settler builds the group's matcher.
  - Response: The version is not reused: 'settle' and 'regenerate' generate for the key, and 'stored-only' answers 'unavailable' naming the line.
  - User impact: A damaged stored pattern is replaced or named, never silently matching nothing.
- **The answer of a generation attempt, or a failed ask, arrives after the signal aborted.** (recoverable)
  - Detection: The abort state is checked after the model returns or fails and before any write or scope.
  - Response: The answer is dropped and the settlement rejects with AbortError.
  - User impact: A cancelled review leaves no new patterns behind.
- **The comparison covers more than 200,000 files or goes past 60 seconds of matching.** (terminal)
  - Detection: A file count and a clock checked between files.
  - Response: The key's scopes are 'unavailable' as too large, and nothing is stored for the key.
  - User impact: The person is told the repository is too large to settle, not given a partial answer.
- **The file view cannot list a directory or fails to read a file the language asks for.** (recoverable)
  - Detection: The view throws or rejects inside the language's handler or the settler's comparison.
  - Response: The language's own error ends its inspection or generation as above; in the comparison the key's scopes are 'unavailable' naming the directory.
  - User impact: Files that could not be listed are never taken as absent, and a left-over list is never shortened because of them.
- **The write of a new version, or of a reused version's left-over list, is refused or fails.** (recoverable)
  - Detection: ReviewSettingsStore.apply answers ok false to put-patterns.
  - Response: The key's scopes are 'unavailable' with the store's detail; what was stored before stays, and none is used as ready.
  - User impact: Patterns are never used with a stored list the person cannot act on.
- **The write of the keys in use is refused or fails.** (recoverable)
  - Detection: ReviewSettingsStore.apply answers ok false to set-in-use.
  - Response: Every scope of the request is 'unavailable' with the store's detail and no modelUnreachable, since the write failed too; the stored versions written by this settlement stay and are reused next time.
  - User impact: A held version in use can never be hidden from the pending list while the review reports it as settled.
- **'stored-only' meets a tool version with no stored version, one under another defaults digest, or one that drops a file neither on its list nor approved.** (recoverable)
  - Detection: The record is compared with the key, the current digest and the files dropped now.
  - Response: The key's scopes are 'unavailable' with detail saying patterns have to be settled first; the model is not called and nothing is written.
  - User impact: A caller that must not generate learns what is missing.
- **Two settlements for the same repository and language run together.** (recoverable)
  - Detection: A lock keyed by the registered repository and the language.
  - Response: The second waits, cancellably, and then reuses what the first stored.
  - User impact: Two reviews do not generate twice or replace each other's versions.
- **The scratch folder for machine tools cannot be made or removed.** (recoverable)
  - Detection: The error of the folder's creation or removal is caught.
  - Response: Creation failure makes the machine probe answer exitCode null with the reason; removal failure is logged and a later settlement removes folders of that prefix older than a day.
  - User impact: A full disk does not crash the review.
- **The generation trial against a real model fails.** (recoverable)
  - Detection: The live trial test and its record in the plan documents.
  - Response: The trial's record is not made, language epics do not turn generated patterns on, and this design is reopened.
  - User impact: Generated patterns are not relied on until generation has been shown to work.

**Edge cases**

| Input | Expected |
| :--- | :--- |
| A language with no tools to inspect, or whose inspection returns an empty list. | An empty result. Over the repository, an empty list of keys in use is recorded when the language has a record, so its stored versions are no longer in use; over a copy nothing is removed or written. |
| Several directories share one tool version key. | One generation, from the first directory in order; the dropped files are compared over every directory; each directory gets its own scope with the same patterns; the key is recorded once. |
| A tool is upgraded and the old version's patterns dropped files nobody approved. | The new key is recorded as in use. At the next settlement over the repository the old one no longer is, so the old version's files leave the pending list; the version stays stored until a cleanup. |
| A review is the first to see a new tool version. | Its version is stored and its key added to a recorded list, so the files it drops are in the pending list while the review waits for them. |
| No list of versions in use is recorded and the settlement runs over a copy. | No list is written; every stored version already counts as in use. |
| A review's copy lacks an uncommitted file that a stored version lists as left over. | The file stays listed; the review's scope is judged without it, so a scope can be ready while Review settings still shows the file. |
| A copy generates a new version for a key whose stored list holds files the new lines no longer drop. | They stay listed until a settlement over the repository; approving one approves its drop for the language, as any approval does. |
| A release changes a language's defaults and a copy settles first. | The writer's rule drops the language's other versions, as for any settlement after a release. For each key the settlement stores again, the files its old version listed are carried into the new one; the lists of keys the copy does not have, or whose generation fails, are gone until those keys are generated again. |
| The root is the registered repository reached by another path, such as through a link. | It is the repository, since both are compared by resolved real path. |
| The tool is rolled back to a version whose stored patterns a cleanup removed. | The key has no stored version, so 'settle' generates again; approvals still apply. |
| A stored language record with no keys in use recorded, written before any settlement recorded them. | Every stored version counts as in use until the next settlement over the repository. |
| A held scope returned by 'stored-only' for a key not in the recorded list. | The scope is held as found and nothing is written; the list is brought up to date by the next 'settle'. |
| Two settlements over different commits of one repository find different keys. | The later settlement over the repository decides the recorded keys and a copy only adds to them; 'only as fresh as the last settlement' (decision 68). |
| A new tool version whose generated patterns drop only approved files. | The scope is ready at once; nobody is asked. |
| A new tool version that drops one approved file and one that is not. | The scope is held and leftOver names only the unapproved file; the stored list holds both. |
| A stored version drops a file that is new, neither on its list nor approved. | 'settle' generates once for the key; the new version is judged against the same approved files. |
| A file the stored version used to drop has been deleted. | Over the repository the version is reused and written again with the shorter list, without a model call, and the approval of the deleted file stays until a cleanup. Over a copy the list is not shortened. |
| A file that is already approved appears and the stored version drops it. | The version is reused, written again with the file on its list, and the scope is ready. |
| A person undoes an approval and the project is settled again. | The stored version is reused without a model call and the scope is held, naming the file. |
| The dropped files and the keys in use are the same as stored. | Nothing is written. |
| A held version, reused, in 'stored-only' mode. | Held scopes are returned and nothing is written. |
| An approval or an undo arrives while the model is being asked. | The status is worked out from the record read after the write, so it is respected. |
| The model is unreachable for one tool version key and another key has a usable stored version. | Only the first key's scopes are unavailable and carry modelUnreachable; the other is settled as usual. |
| One key's model is unreachable and another key's answer fails the checks. | Both are unavailable; only the first carries modelUnreachable. |
| A key with a usable stored version while the model is off. | It is reused and ready or held as usual; the model is not asked. |
| A language that answers null without asking the model while the model is off. | The answer stands: a version with no groups is stored, since no ask failed. |
| A language asks, the ask fails, and it asks again successfully within one generation. | The generation is still discarded; the next settlement tries again. |
| Files that the generated group matches but the defaults do not. | They are not dropped; only files the defaults match and the generated group does not are named. |
| A generated group '*.test.ts' then '!*.d.test.ts', against a default that matches 'a.d.test.ts'. | The negated file is dropped and named: the last matching line decides. |
| A generated line 'tests/' followed by '!tests/keep.ts'. | Accepted; 'tests/keep.ts' stays matched, as gitignore cannot take a file back out of a matched directory. |
| A default line '*.ts' and a file 'A.TS'. | Not matched by defaults or generated lines: matching is case-sensitive. |
| A generated group with no lines at all. | Every file its defaults match is dropped; the scope is held unless all are approved. |
| A generated line with a slash in the middle, such as 'src/**/*.ts', under a project in a subdirectory. | It is matched against repository-relative paths, so it is anchored at the repository root; files it no longer covers are dropped and held, never lost silently. |
| The language answers that the defaults serve a tool version. | A version with no groups and no files dropped is stored so the question is not asked again; the set holds the defaults. |
| A release changes a default line of the language or the order of its lines. | The digest differs, the language's other stored versions are replaced by the put-patterns rule, the approved files stay, and the next settlement generates again. |
| 'regenerate' fails. | The scopes are 'unavailable', with modelUnreachable when the model could not be reached; the stored version is untouched and is used again by the next 'settle'. |
| A repository holding two languages, each settled by its own request. | Each language's versions, keys in use, generated groups and approved files are separate; a file approved for one language is still unapproved for the other. |
| A path longer than 1024 characters. | Generated lines do not match it; when a default matches it, it is dropped and named. |
| A directory that is the root, written as an empty string. | Accepted, and the scope's directory is the empty string. |
| A root that is a review snapshot while the registered repository is another path. | The registered repository's settings are read and written, only adding to the left-over lists and the keys in use; programs leading into either path are refused for the machine probe. |
| A language that pins a version in a file the view lists but cannot read. | The language's read error is its own to report; the settler treats a throw from inspection as an unavailable settlement. |
| The signal aborts while waiting for the lock, during inspection, during the model call, or between files. | AbortError, and no write after the abort is seen. |

**Invariants to preserve**

- A program inside the reviewed repository, a link leading into it, or an interpreter it is started through that leads into it is never started, as the existing program lookup enforces; the machine probe uses the lookup and never widens it. [[c47]]
- The environment handed to a program carries only the listed variables, each path-valued one only when absolute and outside the repository, and no registry token or proxy value naming the repository; the machine probe uses it unchanged. [[c46]]
- The command runner never throws: spawn errors, time-outs and over-long output are reported in its result; the probe adds only its own checks in front of it. [[c48]]
- A role is a member of the closed registry with a criticality and a default tier; the router never throws for a role, and a critical role is clamped up to the core floor, which is what makes the new role's accuracy guarantee hold. [[c61]]
- A provider is built only through the role router rules and the definitions' list of models, a tier the capability does not support is refused before a provider is built, and a failure of the call is a provider failure; the pattern model follows the document-relations selection. [[c60]]
- A setting that cannot be read is never treated as a default: the strict entry read reports it, and the settler gives an unavailable scope on it. [[c57]]
- One shared test says whether a call to the model failed: it recognises the typed failure and the CLI's own wording, never wording quoted from the model's answer, and a request the server rejects for its content is not a failed call. The pattern model uses it and adds no matching of its own. [[c90]]
- A tool inspection that fails is an unavailable scope without modelUnreachable. [[c92]]

## 8. Test strategy

**Test framework:** `node:test with node:assert/strict, TypeScript run through tsx by the repository's test coordinator, in the settlement folder's __tests__ folder as the other tests of the module do; the generation trial is a live test gated behind INSRC_LIVE_TESTS=1 and reported as skipped when unset`

**Test levels**

- **unit** — Prove the generated-line rules, the digest, the comparison, the reuse and hold rules, the record of keys in use, the add-only rules over a copy, the probe rules, the lock, the model service and the unreachable mark without a real tool or model.
  - Subjects: `pattern-check.test.ts: accepted lines ('*.test.ts', 'tests/', '**/fixtures/**', '!*.d.ts', '/LICENSE') and every refusal: whatever checkPattern refuses, over 256 characters, three '**' segments, an unclosed or reversed bracket, a lone trailing backslash, a group of only negations, over 64 lines in a group and 256 in a version`, `pattern-check.test.ts: the slowest accepted shape, two '**' segments on a 1024-character path, matches within a set time`, `digest.test.ts: the defaults digest is stable for the same groups in any group order, changes with any default line, the order of the lines, a group id or a role, and is lower-case hexadecimal of length 64`, `comparison.test.ts: dropped files are those the default lines of a group match and the version's lines do not; a later '!' line drops a file; a line under a matched directory cannot take a file back; matching is case-sensitive; files only the generated group matches are not dropped; a path over 1024 characters is not matched by generated lines; the 200,000-file and 60-second limits make the key unavailable`, `settler-reuse.test.ts: a stored version under the current digest whose dropped files are all listed or approved is reused without a model call, one that drops a file neither listed nor approved causes one generation, a changed digest causes generation, and one holding a refused line is not reused`, `settler-reuse.test.ts: over the repository a reused version whose dropped files changed is written again with the same groups and generatedAt and the current list, and nothing is written when they are the same`, `settler-in-use.test.ts: settle and regenerate over the repository record the sorted distinct keys across directories, only when they differ; an empty inspection records an empty list; a key whose generation failed is recorded; nothing is recorded in stored-only mode, after an abort, after a refused inspection or a changed checkout, or for a language with no record; a refused write makes every scope unavailable`, `settler-copy.test.ts: over a copy a reused version keeps every stored left-over file and adds the ones dropped, and nothing is written when nothing is added; a newly generated version carries the stored list of the same key, also after a change of digest and for two keys in one settlement; the scope's status and leftOver ignore files only carried in a list`, `settler-copy.test.ts: over a copy the keys written are the stored ones with the inspection's added, never fewer; nothing is written for keys already listed, for an empty inspection or where no list is recorded`, `settler-copy.test.ts: a root reached through a link to the repository is treated as the repository, another folder as a copy, and a path that cannot be resolved as a copy`, `settler-approvals.test.ts: ready when every dropped file is approved or none is dropped; held naming only the unapproved files per group when one is not; an approval counts under another tool version, directory and generation, and not for another language; after an undo the same stored version is held without a model call; an approval arriving during generation is respected`, `settler-approvals.test.ts: stored-only never calls the model or writes and reports ready, held or unavailable; regenerate keeps the stored version when generation fails; a written version carries no state or approval and the approved and undone files are never changed`, `settler-keys.test.ts: inspections grouped by tool version key, one generation from the first directory in order, one scope per directory in order, each language's record separate, key and directory rule violations make the settlement unavailable, an empty inspection gives an empty result`, `settler-generation.test.ts: a null answer stores a version with no groups and no files dropped; a group naming no default group is refused; three attempts with the refusal named in a closing paragraph, then unavailable; an answer arriving after an abort is dropped and nothing is written; a refused write or an unreadable record after a write makes the scopes unavailable`, `settler-unreachable.test.ts: a failed ask marks the key's scopes modelUnreachable and ends its attempts, for a language that lets the error through, rewraps it, or catches it and answers null or groups; nothing is stored in any of them; a language that asks again successfully is still discarded`, `settler-unreachable.test.ts: an ill-formed or schema-failing answer, a too-large prompt and a rejected request leave the mark unset, as do a refused line, an unnamed group, a failed inspection, an unreadable record, a changed checkout, the comparison limits and a refused write, also when a write refusal follows an unreachable key`, `settler-lock.test.ts: two settlements for one repository and language run one after the other and the second reuses the first's version; different repositories or languages do not wait; waiting is cancellable`, `tool-probe.test.ts: machine accepts only a bare program name found outside the repository and the root, refuses a program leading into either path, a bad time limit and over-long output, runs from an empty private folder that is removed afterwards, uses the reviewed-repository environment, and never rejects; stale folders of its prefix older than a day are removed and others left`, `tool-probe.test.ts: repository passes a provider refusal on unchanged, wraps a session so a close that reports a changed checkout makes every scope unavailable, and closes sessions the language left open`, `pattern-model.test.ts: the model service resolves the role through the router on first ask, refuses a family whose definitions list no model, serialises calls, appends nothing to a prompt except the settler's closing paragraph, and raises PatternModelUnavailable with unreachable true for a failed provider selection, a ModelCallFailedError and a CLI exit, false for a shape failure, an InputTooLargeError and a rejected request, and passes an AbortError through`, `role-taxonomy.test.ts: the role coverage.patterns is in the closed registry as critical with default tier core, ids stay unique, and a critical role is clamped to the core floor`
  - Fixtures: `an in-memory review settings store that applies the put-patterns, set-in-use, approve-patterns and undo-approval rules, including the drop of other versions on a changed digest`, `a scripted PatternModel and scripted language handlers, including ones that catch and rewrap a failed ask`, `an in-memory file view with settable paths and a counter of calls`, `an injected clock, scratch folder and program lookup`, `temporary folders for the probe, including one shaped like a repository with a program inside it and a link leading into it`, `a temporary repository, a link to it and a second folder standing for a private copy`
- **integration** — Prove a settlement end to end over the real settings file, a real file view of a temporary repository, the real command runner and the real local provider. These need the first Story's set-in-use change built.
  - Subjects: `settlement-flow.test.ts: a temporary repository with two languages, each settled by its own request over a real review settings store, ends with each language's groups, keys in use and approved files stored apart`, `settlement-flow.test.ts: a held project whose files are approved through the store's approve-patterns change is ready at the next settle without asking the model, stays ready under a new tool version dropping the same files, and is held again after undo-approval`, `settlement-flow.test.ts: after the stand-in tool's version changes, the record lists only the new key and the old version stays stored`, `settlement-flow.test.ts: a settlement over a private copy that lacks an uncommitted file keeps that file and the stored keys and adds a new key whose files are listed, and the next settlement over the repository removes what is gone`, `settlement-flow.test.ts: the stored version's generated groups are what the report's patterns-used list is read from`, `settlement-flow.test.ts: machine runs a real installed program from outside a temporary repository that holds a program of the same name, and runs the one on the search path`, `settlement-flow.test.ts: with permission off the repository probe returns the refusal and nothing of the repository is started; with a stand-in provider that grants a session, the session is closed and its checkout result is read`, `settlement-flow.test.ts: with the local provider pointed at a closed port the scopes are unavailable with modelUnreachable and nothing is stored`
  - Fixtures: `a temporary repository tree with a program of the same name as an installed tool`, `a stand-in tooling session provider`, `a temporary repository settings file`, `a closed local port for the provider`
- **live** — The generation trial: prove with a real model that a stand-in language's own prompt yields gitignore-style lines the checker accepts and that the hold works before any language relies on generated patterns.
  - Subjects: `settlement.live.test.ts: the stand-in language builds its own prompt from a small fixture project, the model service answers through the pattern role, the checker accepts the answer, the comparison names the files a changed group would drop, and the settler answers held`, `settlement.live.test.ts: with a prompt that asks for an invalid line the settler refuses it, retries with the reason and ends unavailable or accepted, never stored invalid`, `settlement.live.test.ts: the dated result is written to the plan documents' trial record, and a failed run leaves no record`
  - Fixtures: `a real model reachable through the role router`, `a stand-in language unit with its own prompt and a fixture project whose test files follow a newer naming convention than the defaults`
- **contract** — Compile-time proof of the sc6 shapes.
  - Subjects: `settlement.typecheck.ts: PatternSettler, PatternSettlerFactory, SettleRequest (with the file view) and SettledScope (with the optional modelUnreachable) have the sketched members and no others, ready, held and unavailable are the only statuses, and the factory's create takes exactly the store and the model`, `settlement.typecheck.ts: the probe and the model service satisfy ToolProbe and PatternModel`
  - Fixtures: `a file under src/workflow/language-coverage/__type-tests__ whose @ts-expect-error lines must each be a real error`

**Acceptance mapping**

| Criterion | Proving tests |
| :--- | :--- |
| `ac14` | `tool-probe.test.ts: machine accepts only a bare program name found outside the repository and the root, refuses a program leading into either path, and never rejects`, `settlement-flow.test.ts: machine runs a real installed program from outside a temporary repository that holds a program of the same name, and runs the one on the search path`, `settlement-flow.test.ts: with permission off the repository probe returns the refusal and nothing of the repository is started` |
| `ac15` | `tool-probe.test.ts: repository passes a provider refusal on unchanged, wraps a session so a close that reports a changed checkout makes every scope unavailable, and closes sessions the language left open`, `settlement-flow.test.ts: with a stand-in provider that grants a session, the session is closed and its checkout result is read` |
| `ac16` | `settler-generation.test.ts: a null answer stores a version with no groups; three attempts with the refusal named, then unavailable`, `settler-keys.test.ts: one generation from the first directory in order for a tool version key and one scope per directory`, `settler-unreachable.test.ts: nothing is stored for a key whose ask failed, however the language handles the failure`, `settlement.live.test.ts: the stand-in language builds its own prompt, the model service answers through the pattern role, and the settler answers held` |
| `ac17` | `pattern-check.test.ts: every accepted line and every refusal of a generated line`, `settler-generation.test.ts: a group naming no default group is refused and an invalid line is never stored`, `settlement-flow.test.ts: the stored version's generated groups are what the report's patterns-used list is read from` |
| `ac18` | `comparison.test.ts: dropped files are those the default lines of a group match and the version's lines do not`, `settler-approvals.test.ts: held naming only the unapproved files per group, with the default groups`, `settlement-flow.test.ts: a settlement over a private copy adds a new key whose files are listed`, `settlement.live.test.ts: the comparison names the files a changed group would drop and the settler answers held` |
| `ac19` | `settler-approvals.test.ts: an approval counts under another tool version, directory and generation`, `settlement-flow.test.ts: a held project whose files are approved is ready at the next settle without asking the model and stays ready under a new tool version dropping the same files` |
| `ac20` | `digest.test.ts: the digest changes with any default line, their order, a group id or a role`, `settler-reuse.test.ts: a changed digest causes generation`, `settler-approvals.test.ts: regenerate keeps the stored version when generation fails` |
| `ac21` | `settler-keys.test.ts: each language's record is separate and the same key under two languages shares nothing`, `settlement-flow.test.ts: two languages settled by their own requests keep their groups, keys in use and approved files apart` |

## 9. Migration

**State before:** Nothing chooses a language's patterns for a repository: the module has no settler and no tool probe, and the daemon holds no stored patterns or approvals. The earlier, unapproved design checked generated patterns against a restricted regular-expression grammar and recorded nothing about which tool versions were in use; nothing of it was built. The first Story's unapproved revision makes language patterns gitignore-style, matched with the `ignore` package, whose default matching is case-insensitive and which accepts any line. The analyzer already tells a failed model call from a bad answer with one shared test, and the document-relations pass selects a role's provider the way the pattern model will (analyze bundles on model failures and role selection).

**State after:** The language-coverage module also holds a settlement folder: the settler with its factory, the machine tool probe, the generated-line checker, the defaults digest, the comparison of default and generated matches, and the pattern model service. Generated patterns are bounded gitignore-style lines. The settler holds a project only for dropped files not approved for the language, keeps each stored version's left-over list current from the repository, records the tool version keys in use, only adds to both when it runs over a copy, and marks a scope unavailable only because the model could not be reached. The role registry gains the critical role coverage.patterns. A live generation trial and its record exist in the plan documents. Nothing in a review calls the settler yet.

**Zero downtime:** yes — **Data rewrite:** no

**Steps**

1. Add the generated-line checker, the defaults digest and the comparison of default and generated matches with their unit tests. They need the sc1 pattern types, checkPattern and a case-sensitive createPatternMatcher from the first Story. — ↩ rollbackable _(needs: `Story s1 built, with gitignore-style patterns and case-sensitive matching`)_
2. Add the new role coverage.patterns to the closed role registry with its test, and the pattern model service over the role router, with the unreachable flag from the existing shared failure test, with its tests. — ↩ rollbackable
3. Add the machine tool probe and the repository probe wrapper with their tests, reusing the program lookup, the reviewed-repository environment and the command runner unchanged. — ↩ rollbackable _(needs: `Story s2 built`)_
4. Add the settler: inspection, grouping by tool version key, reuse, generation with its attempts and its watch on failed asks, storage through put-patterns, the left-over list kept current, the judgment against the approved files, the modelUnreachable mark, the record of keys in use through set-in-use, the add-only rules over a copy, the lock and cancellation, with the unit and integration tests. — ↩ rollbackable _(needs: `The sc4 amendment for the keys in use is approved (the one for approval per language already is), and both are built by the first Story.`, `The sc6 amendment for modelUnreachable is approved (the one for the file view already is).`)_
5. Run the generation trial against a real model with the stand-in language and record its dated result in the plan documents; language epics turn generated patterns on only after it passes, and a failure reopens this design. — ↩ rollbackable _(needs: `a model reachable through the role router`)_

**Backward compat:** Nothing existing is changed: the program lookup, the reviewed-repository environment, the command runner, the role router, the shared model-failure test, the document-relations selection and the indexer's use of the `ignore` package keep their behaviour. The one edit to an existing file is the added role in the closed role registry. The modelUnreachable field is optional, so a reader of a settled scope that ignores it is unaffected. No stored versions, approvals or keys in use exist yet, so the change of pattern syntax converts no data. Rolling the code back leaves any stored versions in place and unused.

## 10. Alternatives considered

### 10.1 a1: The model service classifies the failure, the settler watches every ask, and the settler itself adds only on a copy — **CHOSEN**

Revision 4, plus: over a review's copy the settler writes the union of what is stored and what it found, for left-over files and for versions in use.

Revision 4 as it stands: PatternModelUnavailable carries an unreachable flag set from the existing shared test isModelCallFailure, and set when no usable provider resolves; the settler gives each generation its own wrapper around the model, so a failed ask is seen even when the language catches it. In addition, when the root is not the registered repository, the settler merges before it writes: each group's left-over list is the stored files plus the ones dropped in the copy, and the keys in use are the stored keys plus the copy's. The settings writer and its changes are unchanged.

### 10.2 a2: Classify the error that leaves the language's generation

As a1, but the settler only looks at what generatePatterns throws.

a1 with no wrapper around the model: the settler marks a scope unreachable when the error thrown out of generatePatterns is a PatternModelUnavailable for a failed call. The add-only merge over a copy is the same.

**Rejected because:** A language that catches or rewraps the error loses the cause, and one that answers null after a failed ask would store a version that is never asked about again.

### 10.3 a3: Add-only changes in the settings writer

As a1, but the writer does the merging: put-patterns and set-in-use carry an add-only marker.

a1 with the merge moved into the settings writer: the settler marks a write from a copy as add-only and the writer unions it with the stored value inside its queued write. This changes the sc4 changes the first Story owns and needs a further amendment.

**Rejected because:** It changes the writer of a contract another Story owns, for a merge that the settler's one-at-a-time lock already protects.

## 11. References

- **[[c6]]** `doc` `docs/standalone/complete-language-coverage-across-reviews-E20261202ce5d9546/SPEC.md` — "Unsupported ecosystems or unresolved coverage gaps stop the review."
- **[[c21]]** `doc` `docs/plans/language-coverage-decisions.md:50` — "**Platforms:** Linux, macOS and WSL2."
- **[[c26]]** `doc` `docs/plans/language-coverage-decisions.md:198` — "**The review framework takes no language decisions:**"
- **[[c27]]** `doc` `docs/plans/language-coverage-decisions.md:204` — "**The search regexes find file paths, and follow the installed tools:**"
- **[[c28]]** `doc` `docs/plans/language-coverage-decisions.md:210` — "**How a handler inspects tools:**"
- **[[c29]]** `doc` `docs/plans/language-coverage-decisions.md:216` — "**Pattern groups with defaults:**"
- **[[c30]]** `doc` `docs/plans/language-coverage-decisions.md:222` — "**Files that would drop out hold the review:**"
- **[[c33]]** `doc` `docs/plans/language-coverage-decisions.md:241` — "**A language that is not fully supported is an error:**"
- **[[c34]]** `doc` `docs/plans/language-coverage-decisions.md:247` — "**Every file must be accounted for:**"
- **[[c46]]** `code` `src/daemon/tools/reviewed-repo-env.ts:102` — "export function reviewedRepoEnvironment(reviewedRepo: string, parent: NodeJS.ProcessEnv = process.env): NodeJS.ProcessEnv {"
- **[[c47]]** `code` `src/daemon/tools/reviewed-repo-env.ts:265` — "export function findReviewedProgram(name: string, reviewedRepo: string, env: NodeJS.ProcessEnv): ProgramLookup {"
- **[[c48]]** `code` `src/daemon/tools/shell-helper.ts:163` — "export function runShell("
- **[[c57]]** `code` `src/workflow/config/repo-config-store.ts:109` — "export function readRepoEntry(repoPath: string, configPath: string = repoConfigPath()): ReadResult {"
- **[[c60]]** `code` `src/indexer/doc-relations-provider.ts:55` — "export function selectDocRelationsProvider("
- **[[c61]]** `code` `src/config/role-taxonomy.ts:108` — "{ id: 'security.review', criticality: 'critical', defaultTier: 'core' },"
- **[[c70]]** `doc` `docs/plans/language-coverage-decisions.md:288` — "**Approvals are per repository and language**"
- **[[c71]]** `doc` `docs/plans/language-coverage-decisions.md:294` — "**Approving the drop is enough**"
- **[[c80]]** `doc` `docs/plans/language-coverage-decisions.md:320` — "**Approvals of deleted files stay until someone cleans up**"
- **[[c81]]** `doc` `docs/plans/language-coverage-decisions.md:321` — "**Old tool versions are left out of the pending list, and the cleanup removes them**"
- **[[c82]]** `doc` `docs/plans/language-coverage-decisions.md:322` — "**Pending approvals are shown grouped by pattern; every pattern is gitignore-style**"
- **[[c83]]** `doc` `docs/plans/language-coverage-decisions.md:333` — "**The tool versions in use are recorded at each settlement**"
- **[[c90]]** `code` `src/analyze/context/model-failure.ts:64` — "export function isModelCallFailure(err: unknown): boolean {"
- **[[c91]]** `doc` `docs/plans/language-coverage-decisions.md:352` — "**A set-up failure caused by a model that cannot be reached is not counted**"
- **[[c92]]** `doc` `docs/plans/language-coverage-decisions.md:362` — "**A language whose tool check fails is treated as used and failed**"
- **[[c93]]** `doc` `docs/plans/language-coverage-decisions.md:458` — "**A review on a private copy does not update the record of tool versions in use**"
- **[[c94]]** `doc` `docs/plans/language-coverage-decisions.md:488` — "**A review can add files to the list waiting for approval but never removes any**"
- **[[c95]]** `doc` `docs/plans/language-coverage-decisions.md:494` — "**A review can add a tool version to the record of versions in use but never removes one**"

## 12. Open questions

- Before this is built these drafts must be approved: the keys in use (AMD-ceb5eb0d010941f0-20), modelUnreachable on SettledScope (AMD-ceb5eb0d010941f0-26) and the first Story's gitignore-style patterns (AMD-ceb5eb0d010941f0-19), together with the amendment for the first Story's cleanup change.
- AMD-ceb5eb0d010941f0-20 describes the list as the keys the last settlement of the whole repository saw. Since decision 103 a settlement over a copy also adds to it. The change it proposes is the same; its wording is to be corrected at the sanity check.
- The ninth Story's design (revision 4) says a review writes no record of versions in use. Decision 103 changes that, so it is to be updated.
- A release that changes a language's defaults makes the writer drop the language's other stored versions even when a copy settles first, so the lists of versions the settlement does not store again leave the pending list until those keys are generated again. Keeping them would need a change to the first Story's writer.
- A role with no usable provider or model is marked unreachable, so a set-up does not count a configuration that names no model.
- For the eleventh Story: a caller whose file view is narrower than the whole repository must settle in 'stored-only' mode.
- The DEF constraints k28 and k29 and criterion ac19 still say an approval is remembered for a tool version; decisions 47 and 57 replace the old wording and the plan's table records it.
- Self-audit gaps (partial): the HLD context is carried as supplied (sm2); the probe and role registry call sites and some invariants rest on the earlier revision's reading (dm1, ep3); the Epic constraints were not scored one by one (alt2).
