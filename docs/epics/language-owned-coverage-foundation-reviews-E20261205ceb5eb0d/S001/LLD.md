<!-- insrc:artifact LLD-ceb5eb0d010941f0-s1 -->

# LLD: STORY-ceb5eb0d010941f0-s1 — Add a language by providing its handlers

## Summary

**Epic:** `language-owned-coverage-foundation-reviews`
**HLD base run:** `wf-1796474811055-9c4l91`
**HLD effective hash:** `f5839fc48dbc...`
**Tracker:** [insors-ai/insrc#533](https://github.com/insors-ai/insrc/issues/533)

This Story turns the draft language module into the contract every other Story builds on: a language is a description plus a set of required handlers, and the registry refuses one that lacks any part, naming it. The shared list of ecosystem file names is removed, the coverage and dependency vocabularies are brought to the approved shapes, and each repository gets one typed, daemon-written record of its review settings and generated patterns. The writer refuses an approval of a not-source pattern that is empty or starts with '!', because those patterns are gitignore-style, and an approval of generated patterns that names a different generation than the one the person was shown. Nothing calls the module yet and no language is shipped.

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

**Rollout phase:** Phase A: the language contract
**Owns:** `sc1` (Language unit and handlers), `sc2` (Coverage ledger vocabulary), `sc3` (Coordinate, source, graph and version model), `sc4` (Per-repository review settings)

**Adjacent scope (owned by other stories — do NOT implement here):**
- `s2`: The private copy tooling runs in and its record of copied bytes, the Linux sandbox, the macOS sandbox, the Windows Subsystem for Linux 2 protections, the hiding of home folders, other disks and shares, the recorded list of proven platforms and how each platform is proven on a real machine before it is recorded, cancellation and the guidance for enabling permission. — owns `sc5`
- `s3`: Running machine tools from outside the repository and reading pinned versions; the model service behind PatternModel and which model role it uses; the check that each generated pattern is a valid, bounded pattern; the comparison of default and generated matches and the hold; when new patterns are generated; and the trial of generation against a real model that must succeed before generated patterns are relied on, with the design reworked if it fails. — owns `sc6`
- `s4`: How the walk visits a root; how the .gitignore and committed-file rules, the source-control folders, the per-project never-entered folders and the link rules are applied and recorded; how projects found only by generated patterns are settled before they are checked; how approved not-source patterns are matched; how a handler is guarded, bounded in time, abandoned and cancelled. — owns `sc7`
- `s5`: The rules that put each entry under exactly one heading, heading wording, the per-host tally, the naming of skipped content and generated patterns, the all-covered line, the rendered text and its escaping. — owns `sc8`
- `s6`: Which causes stop and which are declared limits, the wording of what is missing, and the Review settings surface in both IDE clients that shows permission, mirrors, private name patterns, approved not-source patterns and pending pattern approvals together, lets the user change them and ask for regeneration, and is the only way a person records an approval. — owns `sc9`
- `s7`: The advisory service and batching, the source-to-outcome rules including private name patterns and how an undeclared registry is explained, matching a version against a range with the language's comparer, retry, timeout and cancellation. — owns `sc10`
- `s8`: How the commit's objects are written without a checkout; how links, submodules and large-file pointers are materialised or recorded as unavailable; how named files are checked and copied; how left-out content is listed; where the folder lives and how abandoned ones are removed; keeping the registered repository's path on the copy so that repository's settings apply; keeping the freshness pause for named files; the translation of the analyze tools' paths and the confirmation of findings against the snapshot's files. — owns `sc11`
- `s9`: The order of the audit; how each advisory outcome and each left-out path becomes a ledger entry; changing the review rounds and report to run on the snapshot and take a complete audit; the failed answer and the record kept in the repository; cancellation through the step; and removing the handler's call to the previous collector, with no flag. The previous collector stays in the repository unused by the review. — owns `sc12`
- `s10`: The case list and example layout with its required cases, how a missing tool, model or service makes a case skipped, the rule that completeness needs every case passed, the check that no credential reaches a generation prompt, the stand-in advisory transport and the report language epics attach to their approvals. — owns `sc13`
- `s11`: Switching the build gate, package tool and analyzer to the registry after TypeScript support is fully built: asking the tool's version in the repository and using that version's listed commands, running each language's typecheck and tests where languages share a folder, per-language command settings that override them, keeping explicitly set commands, the package tool's error for an unsupported language, the analyzer's unknown test status, and the tests that pin today's behaviour until the switch.

## 2. Contract details

**Surface level:** internal-shared

### 2.1 `LanguageRegistry.register`

```typescript
register(unit: LanguageUnit): RegistrationOutcome
```

**Parameters:**
- `unit: LanguageUnit` — The description and handlers of one language.

**Returns:** `RegistrationOutcome` — Registered under its languageId, or a refusal listing every missing part and every broken rule.

**Preconditions:**
- None: any value may be passed, because code that is not type-checked can register anything.

**Postconditions:**
- Never throws.
- The registry stores a deep frozen copy of the descriptor and the declared handlers bound to the object they were given on; keys that are not declared handlers are dropped.
- A unit is refused when anything is missing or inconsistent, including a languageId already registered; a refused unit never appears in units().
- Every refusal is kept and returned by refusals().
- Two units whose patterns or claims overlap are both registered; the registry ranks none above another.

### 2.2 `LanguageRegistry.refusals`

```typescript
refusals(): readonly RegistrationRefusal[]
```

**Returns:** `readonly RegistrationRefusal[]` — Every refused registration of this registry, in the order the units were offered.

**Postconditions:**
- A missing part is named by its path, such as 'patternGroups' or 'handlers.relevantFiles'.
- Empty when every offered unit was registered.

### 2.3 `LanguageRegistryFactory.shipped`

```typescript
shipped(): LanguageRegistry
```

**Returns:** `LanguageRegistry` — A fresh registry holding the units this release ships; the shipped list is empty until a language epic adds one.

**Postconditions:**
- Does not throw for a refused shipped unit: it is left out of units() and listed by refusals(), so the audit can record it as a language that is not supported. This changes today's behaviour, which throws.
- A test requires that every shipped unit registers.

### 2.4 `checkUnit`

```typescript
checkUnit(candidate: unknown): RegistrationRefusal
```

**Parameters:**
- `candidate: unknown` — The copied unit to examine.

**Returns:** `RegistrationRefusal` — All missing parts and broken rules found in one pass; both lists empty when the unit may be registered.

**Postconditions:**
- Pure; does not guard against a property read that throws, which the registry does.
- Required: descriptor, handlers, languageId (lower-case letters, digits, hyphens), schemaVersion (only 1 is known; the refusal names the known versions).
- patternGroups: at least one group; groupId non-empty and unique; role one of source, manifest, lockfile, test, other; defaults a non-empty list of strings that compile as regular expressions; at least one group of role source and one of role test.
- neverEnteredFolders: a list, possibly empty, of plain folder names (no separator, not '.' or '..').
- lockfileLookalikes: a list, possibly empty, of strings that compile as regular expressions.
- readableFormats: a list, possibly empty; each fileKind non-empty and unique, versions a list of non-empty strings, possibly empty for a format that states no version.
- projects: at least one; projectKind non-empty and unique; graphSource files or tooling; graphTimeoutMs a whole number from 1 to 2147483647, the largest delay a Node timer honours (a larger one fires at once).
- commandDefaults: at least one; tool and version non-empty; each (tool, version) pair listed once; typecheck and test each null or a non-empty list of non-empty words; resultFormat tap or exit-code.
- versionScheme: a known VersionSchemeId; any scheme other than semver and go-module requires the compareVersions handler.
- Handlers required: inspectTools, generatePatterns, searchPatterns, relevantFiles, isRelevant, claimProjects, readGraph. resolveWithTooling is required when any project kind's graphSource is tooling. A handler key that is present must hold a function.
- The check applies no rule about what a language's file names look like.

### 2.5 `LanguageHandlers`

```typescript
interface LanguageHandlers { inspectTools; generatePatterns; searchPatterns; relevantFiles; isRelevant; claimProjects; readGraph; resolveWithTooling?; compareVersions? }  // signatures exactly as in sc1
```

**Returns:** `LanguageHandlers` — The behaviour a language must supply; it answers every question about what its files mean.

**Preconditions:**
- A handler reads the repository only through the RepositoryFiles, ToolProbe, ToolingSession and PatternModel it is given.

**Postconditions:**
- The module adds no filtering to what a handler is given or returns: the change set reaches relevantFiles unchanged and its answer is returned as given.
- A handler's failure, time limit and cancellation are the caller's to guard (the walk, pattern settlement and advisory Stories). Handlers take no abort signal, so a caller that stops waiting abandons the call.

### 2.6 `VersionComparers.comparerFor`

```typescript
comparerFor(unit: LanguageUnit): (a: string, b: string) => VersionOrder
```

**Parameters:**
- `unit: LanguageUnit` — The language whose version rules apply.

**Returns:** `(a: string, b: string) => VersionOrder` — An ordering that answers less, equal, greater or uncomparable.

**Preconditions:**
- The unit was accepted by a registry.

**Postconditions:**
- semver and go-module are ordered by the framework, at any length, as today.
- Every other scheme calls the unit's compareVersions; a throw, a promise or an answer outside the four values is uncomparable.
- Never throws and never guesses.

### 2.7 `ReviewSettingsStore.read`

```typescript
read(repoPath: string): ReviewSettings | SettingUnreadable
```

**Parameters:**
- `repoPath: string` — The registered repository whose settings are read.

**Returns:** `ReviewSettings | SettingUnreadable` — The typed record, with every absent field off or empty, or the reason it cannot be read.

**Postconditions:**
- A missing file, entry or review key gives the defaults.
- An unreadable or malformed file or entry, a review value that is not an object, or any present field of the wrong shape gives SettingUnreadable naming the field; it is never answered with defaults.
- A not-source pattern must be a non-empty string. The reader does not judge its gitignore syntax, so a record written by hand with a pattern the writer would refuse (for instance one starting with '!') is still read; the gatherer guards such a pattern when it uses it.
- Unknown keys are ignored and are not removed.
- Never writes and never throws.

### 2.8 `ReviewSettingsStore.apply`

```typescript
apply(repoPath: string, change: ReviewSettingsChange): Promise<{ readonly ok: true } | { readonly ok: false; readonly detail: string }>
```

**Parameters:**
- `repoPath: string` — The registered repository; the daemon method that calls this checks registration.
- `change: ReviewSettingsChange` — One of the five changes; validated at run time because it arrives from a client.

**Returns:** `Promise<{ ok: true } | { ok: false; detail: string }>` — Whether the change is now stored.

**Preconditions:**
- Called only in the daemon, the file's single writer.

**Postconditions:**
- Never rejects.
- The change is computed from the current file inside the existing serialised, verified write, so concurrent changes do not overwrite each other.
- A record that is already unreadable is refused and left untouched.
- An invalid change is refused and nothing is written.
- set-tooling-permission and set-provenance replace that one field.
- set-not-source replaces the list of approvals. Each pattern is gitignore-style; the change is refused, naming the pattern, when a pattern is empty or only blanks or starts with '!'. Whether a pattern covers any file is not checked here: matching is the gatherer's, and the preview of the files a pattern covers belongs to the settings screen.
- put-patterns refuses a version that carries approvedAt, a held version with no left-over file, and an active version with one; it adds or replaces the version of that tool version key. When the stored defaultsDigest differs, the language's other versions are dropped, because they were generated against other defaults.
- put-patterns leaves an approved stored version as it is when the incoming groups and left-over files are the same, so a repeated generation does not undo a person's approval.
- approve-patterns turns a held version into an active one, records the time and keeps its left-over files; it refuses an unknown language or tool version, a version that was never held, and a version whose generatedAt is not the shownGeneratedAt the change carries (AMD-ceb5eb0d010941f0-1, approved).
- Every other key of the entry, of the file and unknown keys of the review record and of a language record are kept.

### 2.9 `ReviewSettingsStoreFactory.create`

```typescript
create(): ReviewSettingsStore
```

**Returns:** `ReviewSettingsStore` — The store over the daemon's settings file.

**Postconditions:**
- The file's location follows repoConfigPath, including its test override.
- A second factory over a given path and file operations exists for tests.

## 3. Data model changes

### 3.1 `LanguageDescriptor` — field-modify

Replaced by the sc1 shape: patternGroups, neverEnteredFolders, lockfileLookalikes, readableFormats, projects and commandDefaults take the place of claims, sourceSuffixes, skipDirectoryNames, testFileNaming, typecheckCommand, testCommand and resultFormat; ClaimRule and the auditable flag are removed. The pattern groups of role test are the one statement of test-file naming and commandDefaults the one statement of typecheck and test commands. DESCRIPTOR_SCHEMA_VERSION stays 1: no earlier shape was released.

**Call sites:**
- `src/workflow/language-coverage/unit.ts`
- `src/workflow/language-coverage/descriptor-check.ts`
- `src/workflow/language-coverage/registry.ts`
- `src/workflow/language-coverage/__tests__/fixtures.ts`
- `src/workflow/language-coverage/__tests__/draft-units.test.ts`

### 3.2 `LanguageUnit` — field-modify

hooks becomes handlers, with seven required handlers and two conditional ones. The sc1 base types are declared beside it: GroupPatterns, PatternSet, RepositoryFiles, ChangeSet, ClaimedProject, tooling request, result, session, refusal and provider (now asked by directory), ToolProbe, InspectedTool, ToolInspection, PatternModel and GeneratedGroup. SettingUnreadable moves to the settings types. The registry gains refusals().

**Call sites:**
- `src/workflow/language-coverage/unit.ts`
- `src/workflow/language-coverage/registry.ts`

### 3.3 `CoverageLedger` — field-modify

Replaced by the sc2 vocabulary: new causes and states (unaccounted, held, skipped with a SkipReason), NotCheckedReason without 'ignored', GeneratedPatternUse and generatedPatterns in place of unclaimedFiles. The states recognised-not-audited and not-recognised are removed.

**Call sites:**
- `src/workflow/language-coverage/coverage.ts`
- `src/workflow/language-coverage/__type-tests__/coverage.typecheck.ts`

### 3.4 `GraphOutcome` — field-add

Gains the required unread list of UnreadInput entries, as in sc3. Coordinate, ResolvedDependency, SourceKind, VersionSchemeId and the comparer types are unchanged.

**Call sites:**
- `src/workflow/language-coverage/graph.ts`
- `src/workflow/language-coverage/__tests__/fixtures.ts`

### 3.5 `MarkerCatalogue` — field-remove

markers.ts, marker-catalogue.ts and their tests are deleted; no shared list of ecosystem file names or folder names remains in the module. The default tooling provider that refuses every session (tooling-provider.ts) and its test are deleted too: nothing calls it, and the permission gate of the tooling Story supplies sessions.

**Call sites:**
- `src/workflow/language-coverage/markers.ts`
- `src/workflow/language-coverage/marker-catalogue.ts`
- `src/workflow/language-coverage/tooling-provider.ts`
- `src/workflow/language-coverage/__type-tests__/graph-and-markers.typecheck.ts`

### 3.6 `ReviewSettings` — new

The sc4 record, declared in a new types file of the module and stored as repos[repoPath].review in the daemon's repository settings file. Its parser and store live beside the settings writer in src/workflow/config; the writer module gains one exported typed update of a single entry key that runs on the same queue and read-merge-write-verify loop, and the flat key writer is unchanged. Stored rules: a held version has at least one left-over file and no approvedAt; an active version with left-over files has approvedAt. Language ids are unique in the record and tool version keys unique within a language. Whether a stored generated pattern is a valid, bounded expression and how the defaults digest is computed belong to the pattern Story, and how a private name pattern is matched to the advisory Story; here they are non-empty strings.

**Call sites:**
- `src/workflow/config/repo-config-store.ts`
- `src/workflow/config/repo-config.ts`

### 3.7 `NotSourceApproval` — new

One approved not-source pattern with its approval time and an optional reason. The pattern is gitignore-style (decision of 2026-12-06): the gatherer matches it with the `ignore` package, and the settings screen previews the files it covers. This Story owns only the stored shape and the writer's refusal of a pattern that is empty or only blanks or starts with '!'; the reader requires a non-empty string and leaves the rest to the gatherer's guard.


### 3.8 `ReviewSettingsChange` — new

The five changes of sc4. approve-patterns carries the shownGeneratedAt of the stored version the person was shown, as AMD-ceb5eb0d010941f0-1 (approved) adds to sc4; the writer refuses the approval when the stored generatedAt differs.


### 3.9 `RepoConfigEntry` — field-add

Gains an optional review value. It is not one of the flat repository fields the settings list offers, so repo.settings.set cannot write it. An older daemon keeps it, because the flat writer keeps keys it is not given. No schema migration step is needed: absent means off and empty.

**Call sites:**
- `src/workflow/config/repo-config.ts`
- `src/daemon/repo-settings.ts`
- `src/config/repo-fields.ts`

## 4. Diagrams

- [ER model](./er-model.html)

## 5. Interaction with shared contracts

| Contract | Role | How |
| :--- | :--- | :--- |
| `sc1` | implements | Declares the description, handler, unit, base and registry types as sketched; rewrites the checker and registry to them; refuses a unit missing any required part, naming it; ships an empty unit list. |
| `sc2` | implements | Declares the ledger vocabulary as sketched; types only. |
| `sc3` | implements | Declares the coordinate, source, graph and version types with unread inputs; keeps the semver and Go module ordering and calls the language's compareVersions for every other scheme. |
| `sc4` | implements | Declares the settings types and implements the strict reader and the single typed writer over the daemon's repository settings file, including the shown generation time on approve-patterns (AMD-ceb5eb0d010941f0-1, approved). The writer refuses a not-source approval whose gitignore-style pattern is empty or starts with '!'; the settings screen of Story s6 checks and previews it the same way, and the gatherer of Story s4 matches it with the `ignore` package. |

## 6. Error paths

**Error cases**

- **A unit lacks a required part, such as a required handler, a pattern group of role test or a command default.** (recoverable)
  - Detection: checkUnit looks for every required descriptor field and handler on the registry's copy of the unit and collects the paths of those that are absent or empty.
  - Response: register returns a refusal naming each missing part; the unit is not stored and the refusal is kept in refusals().
  - User impact: The language is not supported; the message says what its author must add.
- **A unit states something broken: a default or lockfile pattern that is not a regular expression, a repeated group or project kind, a tooling project kind with no resolveWithTooling, a scheme other than semver or go-module with no compareVersions, a time limit above 2147483647, a repeated (tool, version) command entry, or a languageId already registered.** (recoverable)
  - Detection: checkUnit applies each rule in one pass; the registry adds the already-registered check.
  - Response: register refuses and lists every broken rule under inconsistent.
  - User impact: The language is not supported until its author fixes each listed item.
- **Reading the unit itself throws, for example a getter on the descriptor.** (recoverable)
  - Detection: The registry catches around the copy and the check.
  - Response: A refusal saying the unit could not be read, with the languageId when it can still be read.
  - User impact: The language is not supported; the error text is reported.
- **A unit in the shipped list is refused.** (recoverable)
  - Detection: shipped() sees the refused outcome while building the registry.
  - Response: The unit is left out of units() and listed by refusals(); shipped() does not throw. A test over the real shipped list fails the build.
  - User impact: In a release that slipped through, an audit can report that language as not supported instead of crashing.
- **A language's compareVersions throws, answers with a promise or answers something outside the four values.** (recoverable)
  - Detection: The comparer guards the call and checks the answer against the four values.
  - Response: The comparison is uncomparable; a rejected promise is caught.
  - User impact: The version is reported as unavailable rather than guessed.
- **The settings file cannot be read, is not valid JSON, or the top level, repos or the repository's entry is not an object.** (recoverable)
  - Detection: The strict snapshot reader used by the settings store reports the failing level.
  - Response: read answers SettingUnreadable with that message; apply answers ok false and writes nothing.
  - User impact: Reviews and settings changes name the file problem; nothing is treated as off or empty.
- **The review value is not an object, or a present field has the wrong shape or breaks a stored rule, such as a held version carrying approvedAt or a not-source pattern that is not a non-empty string.** (recoverable)
  - Detection: The settings parser checks every present field and the stored rules, and keeps the path of the first fault.
  - Response: read answers SettingUnreadable naming the field; apply refuses and leaves the record as it is.
  - User impact: The user is told which setting to correct by hand.
- **A change from a client is malformed or of an unknown kind.** (recoverable)
  - Detection: apply validates the change at run time before the write is queued.
  - Response: ok false with a detail naming the fault; nothing is written.
  - User impact: The client shows why the change was not saved.
- **A set-not-source change carries a pattern that is empty or only blanks, or starts with '!'.** (recoverable)
  - Detection: apply checks every approval's pattern, before the write is queued, against the two rules of the gitignore-style syntax this record uses: not empty, no leading '!'.
  - Response: ok false with a detail naming the first offending pattern and the rule; the stored list is unchanged, so no part of the change is applied.
  - User impact: The person sees which pattern was refused and why, instead of an approval that would never cover a file or would be read as a negation.
- **A caller tries to store patterns that carry an approval, a held version that drops nothing, or an active version that drops files.** (recoverable)
  - Detection: The put-patterns rules are applied to the incoming version.
  - Response: The change is refused; only approve-patterns can record an approval.
  - User impact: Generated patterns can never approve themselves.
- **An approval names an unknown language or tool version, a version that was never held, or patterns generated at another time than the ones shown.** (recoverable)
  - Detection: approve-patterns compares the change, including its shownGeneratedAt, with the stored record inside the queued write.
  - Response: ok false saying which of these applies; the stored version is unchanged.
  - User impact: The person reads the current patterns and decides again.
- **The settings file keeps changing under the writer, or the write itself fails.** (recoverable)
  - Detection: The existing verified write reports file-changed or write-failed.
  - Response: apply answers ok false with that message; the queue goes on to the next write.
  - User impact: The change was not saved and can be retried.

**Edge cases**

| Input | Expected |
| :--- | :--- |
| No settings file, no entry for the repository, or no review key. | read gives tooling off and every list empty. |
| A repository entry holding other settings, and unknown keys inside the review record or a language record. | All are kept across every apply; unknown keys do not make the record unreadable. |
| Two units with the same default patterns, both able to claim one directory. | Both register and both claims stand; neither is ranked above the other. |
| A unit with empty neverEnteredFolders, lockfileLookalikes and readableFormats. | It registers; the three lists are required to be present but may be empty. |
| A project kind with graphTimeoutMs of 2147483647, and one with 2147483648. | The first registers; the second is refused. |
| A unit declaring a scheme such as pep440 with a compareVersions handler. | It registers and its handler orders its versions. |
| put-patterns with the same groups and left-over files as an approved version. | Nothing changes; the approval stands. |
| put-patterns with a different defaultsDigest than the one stored for the language. | The new version is the language's only version under the new digest; other languages are untouched. |
| approve-patterns repeated for a version already approved, naming its generation time. | ok true and nothing is written. |
| Two apply calls made at the same moment for different fields or repositories. | Both are stored; the second is computed from the file the first wrote. |
| A change set holding only removed paths, or paths no shared rule would expect. | relevantFiles receives it unchanged and its answer is returned unchanged. |
| A stored language record for a language this release does not ship. | It is read and kept; nothing removes it. |
| set-not-source with an empty list. | It is accepted and clears the approvals; the field is then empty, which is also the default. |
| A not-source pattern of an ordinary gitignore form: a folder such as 'docs/', a glob such as '*.md', an anchored name such as '/LICENSE' or a path with '**'. | It is stored exactly as given; whether and which files it covers is the gatherer's matching, and the settings screen previews it. |
| A not-source pattern that starts with '#', which gitignore reads as a comment. | The writer accepts it, since only an empty pattern or a leading '!' is refused; it matches no file, so the files stay unaccounted and the preview on the settings screen shows that it covers nothing. |
| A record written by hand holding a not-source pattern that starts with '!'. | read returns it, since the reader requires only a non-empty string, and the gatherer's guard reports it as a failed entry when it uses it; a later set-not-source through the writer replaces the list. |

**Invariants to preserve**

- Registering never throws; the registry holds a deep frozen copy of the description and handlers bound to the object they came from, so what it holds is what passed the check. [[c41]]
- The shipped list of units is a frozen list that is empty until a language epic adds a unit. [[c41]]
- semver and Go module versions are ordered at any length, and a version that cannot be read is uncomparable. [[c41]]
- The flat settings writer changes only the keys it is given and keeps other repositories, the default entry and unknown keys; the new typed writer does the same for the review key. [[c44]]
- All writes of the settings file run one at a time on the daemon's single queue, verify the file before replacing it, and never reject or stall the writes behind them. [[c44]]
- The settings file keeps its shape of schemaVersion, default and repos; adding the review key changes no schema version and needs no migration. [[c45]]

## 7. Test strategy

**Test framework:** `node:test with node:assert/strict, TypeScript run through tsx by the repository's test coordinator (npm test with file selectors)`

**Test levels**

- **unit** — Prove the registry, the unit checker, the version comparers and the settings parser rules on in-memory values.
  - Subjects: `checkUnit: each required descriptor field and handler removed in turn is named in missing`, `checkUnit: each broken rule is listed under inconsistent, including a pattern that does not compile, no source or test group, a repeated groupId, projectKind or (tool, version), the time limit boundary, tooling without resolveWithTooling, and a non-semver, non-go-module scheme without compareVersions`, `LanguageRegistry: frozen copy, bound handlers, undeclared keys dropped, repeated languageId refused, a throwing getter refused, refusals() in offer order, units() free of refused units`, `LanguageRegistryFactory: shipped() over a list holding a refused unit does not throw and reports it; the real shipped list has no refusal`, `VersionComparers: semver and go-module ordering unchanged; other schemes call compareVersions; a throw, a promise or a foreign answer is uncomparable`, `Settings parser: defaults when absent; each wrong-shaped field and each broken stored rule gives SettingUnreadable naming the field, including a not-source pattern that is not a non-empty string; a not-source pattern starting with '!' is read, not rejected`, `Not-source rule of the writer: an empty pattern, a pattern of only blanks and a pattern starting with '!' are each refused naming the pattern, while 'docs/', '*.md', '/LICENSE', '**/fixtures/**' and a '#' pattern are accepted`, `Handler pass-through: a recording test unit receives the change set, repository view and single file unchanged and its answers come back unchanged`
  - Fixtures: `validDescriptor, stubHandlers and validUnit rewritten to the sc1 shape`, `draft Gradle and Go units rewritten with pattern groups, never-entered folders, project kinds and command defaults`, `a recording unit whose handlers keep what they were called with`
- **contract** — Prove the declared types are the approved sc1 to sc4 shapes and that code that breaks them does not compile.
  - Subjects: `unit type fixture: a unit missing a required handler fails to compile; the registry interface offers register, units and refusals`, `coverage type fixture: the sc2 causes, states and not-checked reasons; the removed states do not compile`, `graph type fixture: a graph outcome without unread inputs does not compile (replaces the graph-and-markers fixture)`, `settings type fixture: the five changes, with the shown generation time (shownGeneratedAt, approved in AMD-ceb5eb0d010941f0-1) required on approve-patterns; a change without it does not compile`, `every fixture file in __type-tests__ is compiled`, `the module holds no marker catalogue, marker or tooling-provider file and exports no shared list of ecosystem file names`
  - Fixtures: `__type-tests__ files compiled by types.test.ts over a throwaway project`
- **integration** — Prove the settings store against a real file in a temporary directory, through the same queue and verified write as the flat settings writer.
  - Subjects: `read on a missing file, entry and review key`, `read and apply on an unreadable file, bad JSON and non-object levels, with the file left byte for byte as it was`, `each of the five changes, and every put-patterns and approve-patterns rule, including the refusal of an approval whose shownGeneratedAt differs from the stored generatedAt`, `set-not-source refused for an offending pattern with the stored list left as it was, and accepted for an empty list`, `other repositories, the default entry, other entry keys and unknown keys of the review and language records kept`, `a nested review record kept by writeRepoEntryKeys`, `concurrent apply calls and flat writes both stored`, `a file changed under the writer retried, and refused after the last attempt; a failed write answered ok false with the queue still working`, `a refusal found on a retry replaces the refusal of the earlier attempt`
  - Fixtures: `a temporary settings file per test`, `injected StoreSeams to change the file after the temp write and to fail a write or rename`

**Acceptance mapping**

| Criterion | Proving tests |
| :--- | :--- |
| `ac1` | `relevantFiles of a registered unit receives the change set unchanged, including removed paths, and its answer is returned unchanged`, `checkUnit refuses nothing on the grounds of what a unit's file names look like` |
| `ac2` | `searchPatterns of a registered unit receives the repository view and its patterns are returned unchanged` |
| `ac3` | `isRelevant of a registered unit receives one file path and its yes or no is returned unchanged` |
| `ac4` | `each required descriptor field and handler removed in turn is refused with that part named`, `a refused unit is absent from units() and listed by refusals()`, `shipped() over a list holding a refused unit lists the refusal without throwing` |
| `ac5` | `two units with the same default patterns both register and each claimProjects answers the same directory with nothing ranked or dropped by the registry` |
| `ac6` | `each project kind keeps its graphSource and graphTimeoutMs in the registered copy`, `a tooling project kind without resolveWithTooling is refused`, `a time limit above the timer maximum is refused and the maximum is accepted` |
| `ac7` | `semver and go-module versions are ordered at any length`, `a unit with another scheme is ordered by its compareVersions`, `a throw, a promise or a foreign answer from compareVersions is uncomparable`, `a scheme other than semver and go-module without compareVersions is refused` |
| `ac8` | `the registered descriptor states test-file naming only in pattern groups of role test and commands only in commandDefaults`, `a unit without a test group or without a command default is refused`, `the old testFileNaming, typecheckCommand and testCommand fields do not compile` |
| `ac73` | `a unit's neverEnteredFolders is kept as declared in the registered copy and a folder name holding a separator is refused`, `the module exports no shared list of folder or ecosystem file names`, `the settings record offers no field that adds a never-entered folder` |

## 8. Migration

**State before:** src/workflow/language-coverage holds a draft contract that nothing outside the module imports (analyze bundle 'Whether anything outside the module depends on it'): file-name claim rules, optional hooks, a registry whose shipped() throws on a refused unit, an older coverage ledger, a graph outcome without unread inputs, a shared catalogue of ecosystem file names and a provider that refuses every tooling session (bundles on unit.ts and registry.ts, on the checker and comparers, and on the shared files). No unit is shipped. The repository settings file holds flat fields per repository, written through one serialised, verified writer, and no review record (bundle 'The repository settings file').

**State after:** The module declares the approved sc1 to sc4 shapes: a language is a description with pattern groups and a set of required handlers, an incomplete unit is refused with every missing part named, the registry reports refusals, and no shared list of ecosystem file names remains. A repository entry may carry one nested review record, read strictly and written only by the daemon's typed writer, which refuses an approval of generated patterns that names another generation than the stored one and a not-source pattern that is empty or starts with '!'. No unit is shipped and no daemon method or client calls the new types yet.

**Zero downtime:** yes — **Data rewrite:** no

**Steps**

1. Replace the declarations of the unit, the graph and the coverage ledger with the sc1, sc3 and sc2 shapes and add the settings types of sc4 in their own file, moving the unreadable-setting type there. The approve-patterns change carries the shown generation time, as sc4 now states. — ↩ rollbackable
2. Rewrite the unit checker to the new required parts and rules, and the registry to copy handlers, keep refusals and leave a refused shipped unit out instead of throwing; point the version comparers at the handlers and call the language's comparison for every scheme other than semver and Go modules. — ↩ rollbackable
3. Delete the marker types, the marker catalogue, the default tooling provider and their tests, and replace the graph-and-markers type fixture with a graph fixture. — ↩ rollbackable
4. Rewrite the test fixtures, the draft Gradle and Go units, the remaining unit tests and type fixtures to the new shapes. — ↩ rollbackable
5. Add the optional review value to the repository entry type, export one typed single-key update from the settings writer on its existing queue, and add the strict parser and the settings store beside it with their tests. The flat key writer keeps its behaviour. The strict reader requires a not-source pattern to be a non-empty string and does not judge its syntax. — ↩ rollbackable
6. In the store's writer, refuse an approve-patterns change whose shown generation time differs from the stored one, and refuse a set-not-source change holding a pattern that is empty, only blanks or starting with '!', naming the pattern and leaving the stored list as it was. — ↩ rollbackable

**Backward compat:** The module's exported shapes change incompatibly, and nothing outside the module imports it, so no caller is kept compatible and no shim is written. The settings file stays readable by earlier daemons: the review record is one optional key, the flat writer keeps keys it is not given, and no schema version changes. Rolling the code back leaves any stored review record in place and unused. The existing flat settings reads and writes, and repo.settings.set, behave as before.

## 9. Alternatives considered

### 9.1 a1: Rework in place, hand-written checks, one nested review record — **CHOSEN**

Rewrite the module's types to the HLD sketches, keep the existing registry, checker and comparer machinery, and store the review settings as one nested 'review' object in the repository's entry.

src/workflow/language-coverage keeps its layout. unit.ts, graph.ts and coverage.ts are rewritten to sc1, sc3 and sc2, a new settings.ts declares the sc4 types, and markers.ts, marker-catalogue.ts and the unused refusing tooling provider are removed. descriptor-check.ts stays a pure hand-written check that reports every missing part and broken rule in one pass; registry.ts keeps its frozen copy and bound handlers and gains refusals(), with shipped() recording a refused unit instead of throwing. The review settings are one object under repos[repoPath].review, validated by a hand-written parser, and written by a typed writer in the repository settings store that runs on the existing serialised, verified queue. The typed writer also checks a not-source approval before it writes: the pattern is gitignore-style, so an empty pattern or one that starts with '!' is refused.

### 9.2 a2: Schema-declared descriptor and settings record

Declare the descriptor and the review record as JSON Schemas validated with ajv, with a small second pass for cross-field rules.

Same module and storage as a1, but a JSON Schema is written for LanguageDescriptor and for ReviewSettings; ajv validates shape and a second hand-written pass checks the rules a schema cannot express (a tooling project kind needs resolveWithTooling, a custom scheme needs compareVersions, a held pattern version carries no approval, a not-source pattern is not empty and does not start with '!'). Handler presence stays a hand-written check because handlers are functions.

**Rejected because:** Also workable, but states every type twice and still needs hand-written cross-field rules, for no behaviour the Story asks for.

### 9.3 a3: Rework in place, review settings as separate entry keys

As a1, but the review settings are four separate keys of the repository's entry, each validated on its own.

The module is reworked as in a1. The entry gains reviewAllowProjectTooling (boolean), reviewProvenance, reviewNotSource and reviewLanguages; the permission goes through the existing flat writer and the three structured values through the new typed writer on the same queue. The reader assembles ReviewSettings from the four and reports unreadable when any of them is invalid.

**Rejected because:** Splitting the record lets the generic flat writer set a review value without its checks and weakens the one-record, one-writer contract.

## 10. References

- **[[c10]]** `stakeholder` `user statement in chat while defining 'private package'` — "private packages by this definition doesn't allow access to source, so there's nothing that can be scanned"
- **[[c11]]** `stakeholder` `user decision in chat on git-URL dependencies and private proxies` — "I'd treat them as not checked, because the review shouldn't fetch arbitrary remote code"
- **[[c23]]** `doc` `docs/plans/language-coverage-decisions.md:171` — "**Unknown file format versions are refused:**"
- **[[c26]]** `doc` `docs/plans/language-coverage-decisions.md:198` — "**The review framework takes no language decisions:**"
- **[[c29]]** `doc` `docs/plans/language-coverage-decisions.md:216` — "**Pattern groups with defaults:**"
- **[[c30]]** `doc` `docs/plans/language-coverage-decisions.md:222` — "**Files that would drop out hold the review:**"
- **[[c33]]** `doc` `docs/plans/language-coverage-decisions.md:241` — "**A language that is not fully supported is an error:**"
- **[[c34]]** `doc` `docs/plans/language-coverage-decisions.md:247` — "**Every file must be accounted for:**"
- **[[c41]]** `code` `src/workflow/language-coverage/registry.ts:19` — "export const SHIPPED_LANGUAGE_UNITS: readonly LanguageUnit[] = Object.freeze([]);"
- **[[c44]]** `code` `src/workflow/config/repo-config-store.ts:46` — "export type EntryPatch = Readonly<Record<string, string | boolean | null>>;"
- **[[c45]]** `code` `src/workflow/config/repo-config.ts:82` — "export interface RepoConfigFile {"
