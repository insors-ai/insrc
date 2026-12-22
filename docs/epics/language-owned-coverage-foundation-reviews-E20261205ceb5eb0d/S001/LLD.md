<!-- insrc:artifact LLD-ceb5eb0d010941f0-s1 -->

# LLD: STORY-ceb5eb0d010941f0-s1 — Add a language by providing its handlers

## Summary

**Epic:** `language-owned-coverage-foundation-reviews`
**HLD base run:** `wf-1796474811055-9c4l91`
**HLD effective hash:** `71d88bcb48bb...`
**Tracker:** [insors-ai/insrc#533](https://github.com/insors-ai/insrc/issues/533)

This Story turns the draft language module into the contract every other Story builds on: a language is a description plus required handlers, and the registry refuses one that lacks any part, naming it. A language's file patterns are gitignore-style and matched by case; its default commands are listed by version range, written as package dependencies are, each project kind names its package manager, and the description lists the commands that manager runs. Each repository gets one typed, daemon-written record of its review settings, generated patterns, approvals, the tool versions in use and failed set-ups. Nothing calls the module yet and no language is shipped.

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
- `s12`: Private implementation of s12: Security bootstrap on repository registration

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
- A unit is also refused when it gives a package manager that a registered unit lists with different commands, naming the manager and that language.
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
- Does not guard against a property read that throws, which the registry does.
- Required: descriptor, handlers, languageId (lower-case letters, digits, hyphens), schemaVersion (only 1 is known; the refusal names the known versions).
- bootstrapVersion is required: a whole number of at least 1. A language raises it when what a repository must be prepared with for that language changes; shipped units start at 1.
- patternGroups: at least one group; groupId non-empty and unique; role one of source, manifest, lockfile, test, other; defaults a non-empty list of gitignore-style patterns, each accepted by checkPattern with negation allowed, and at least one of them not starting with '!'; at least one group of role source and one of role test.
- neverEnteredFolders: a list, possibly empty, of plain folder names (no separator, not '.' or '..').
- lockfileLookalikes: a list, possibly empty, of gitignore-style patterns, each accepted by checkPattern; a pattern is matched against a file name or a path as .gitignore would.
- readableFormats: a list, possibly empty; each fileKind non-empty and unique, versions a list of non-empty strings, possibly empty for a format that states no version.
- projects: at least one; projectKind non-empty and unique; graphSource files or tooling; graphTimeoutMs a whole number from 1 to 2147483647, the largest delay a Node timer honours; packageManager a non-empty string with no whitespace that names an entry of packageManagers.
- packageManagers: at least one; manager a non-empty string with no whitespace, unique; install, add, remove, outdated and audit each present, holding a command or null; every argument list of a command non-empty with non-empty words; a flag list possibly empty.
- commandDefaults: at least one; tool non-empty; typecheck and test each null or a non-empty list of non-empty words; resultFormat tap or exit-code.
- versionRange: one or more comparators separated by spaces, each an operator (=, >, >=, <, <=) written directly before a version; all must hold. Refused: no operator, any other operator or wildcard, a bound the language's ordering cannot order, and a range that admits no version.
- For the semver and go-module schemes a bound of one or two numbers is read with the missing numbers as zero, and only after >= or <; after =, > or <= the full three numbers are required.
- Two ranges of the same tool that overlap, or whose bounds cannot be ordered against each other, are refused, naming both.
- versionScheme: a known VersionSchemeId; any scheme other than semver and go-module requires the compareVersions handler.
- Handlers required: inspectTools, generatePatterns, searchPatterns, relevantFiles, isRelevant, claimProjects, readGraph. resolveWithTooling is required when any project kind's graphSource is tooling. A handler key that is present must hold a function.
- A refused pattern or range is named with its group or tool and the reason.
- Calls no handler other than compareVersions, and only to order range bounds.
- The check applies no rule about what a language's file names look like.

### 2.5 `commandDefaultFor`

```typescript
commandDefaultFor(unit: LanguageUnit, tool: string, version: string | null): CommandDefault | null
```

**Parameters:**
- `unit: LanguageUnit` — The language whose list and version ordering apply.
- `tool: string` — The tool's name as the list writes it.
- `version: string | null` — The version in use; null when the inspection could not tell.

**Returns:** `CommandDefault | null` — The one entry of that tool whose range holds for the version, or null when there is no default.

**Preconditions:**
- The unit was accepted by a registry.

**Postconditions:**
- Never throws and never guesses.
- null when the version is null, the tool is not listed, no range holds, or the version cannot be ordered against a bound.
- For the semver and go-module schemes a version of one or two numbers is read with the missing numbers as zero.
- A pre-release is ordered below its release, so 1.23.0-rc1 satisfies <1.23.

### 2.6 `checkPattern`

```typescript
checkPattern(pattern: unknown, options?: { readonly allowNegation: boolean }): string | null
```

**Parameters:**
- `pattern: unknown` — One pattern line to examine.
- `options: { allowNegation: boolean }` _(optional)_ — Whether a leading '!' is allowed. Language patterns allow it (decision 57); an approved not-source pattern does not.

**Returns:** `string | null` — null when the pattern is usable, otherwise the reason it is not, in words a person can read.

**Postconditions:**
- Pure and never throws.
- Not usable: not a string, empty, only blanks, a comment line (a leading '#' not escaped), holding a line break or NUL, or, when allowNegation is false, starting with '!'.
- Whether the `ignore` package accepts the line is not trusted alone: it takes any string, so these rules are the checker's.
- The one place the rule is written: the descriptor checker, the settings writer's not-source check and the pattern settler's check of a generated pattern use it.

### 2.7 `createPatternMatcher`

```typescript
createPatternMatcher(patterns: readonly string[], options?: { readonly ignoreCase: boolean }): (path: string) => boolean
```

**Parameters:**
- `patterns: readonly string[]` — Gitignore-style lines, in order. Each must be accepted by checkPattern with negation allowed.
- `options: { ignoreCase: boolean }` _(optional)_ — Whether letter case is ignored. Off unless asked for; private package names ask for it (decision 70).

**Returns:** `(path: string) => boolean` — True when the path is matched: the last line that matches decides, and a '!' line re-includes. A path is repository-relative with '/' separators; a directory ends in '/'.

**Errors:**
- `RangeError` when a pattern is not accepted by checkPattern; the message names it.

**Preconditions:**
- Patterns come from a unit the registry accepted, from a generated pattern the settler checked or from the stored record.

**Postconditions:**
- Matching is done with the `ignore` package and so follows .gitignore rules for anchors, '**', trailing '/' and escapes.
- Letter case counts unless ignoreCase is true; the package's own default is to ignore it, so the matcher always sets it.
- Pure; the same patterns, options and path always give the same answer.
- The pattern settler, the walk and the languages match through it, so no one re-implements the rule.

### 2.8 `checkPrivateNamePattern`

```typescript
checkPrivateNamePattern(pattern: unknown): string | null
```

**Parameters:**
- `pattern: unknown` — One private package name pattern.

**Returns:** `string | null` — null when the pattern is usable, otherwise the reason it is not.

**Postconditions:**
- Pure and never throws.
- Usable only when it is a string of 1 to 256 characters made of ASCII letters, digits and @ / . _ - : ~ + *, holding at least one letter or digit.
- So '*' alone, '/' alone, '!', '#', blanks and regular-expression text are refused: a broken pattern would match nothing and let a private name be sent (decision 70).
- The settings writer uses it to refuse a save, and the advisory Story uses it on a stored pattern.

### 2.9 `LanguageHandlers`

```typescript
interface LanguageHandlers { inspectTools; generatePatterns; searchPatterns; relevantFiles; isRelevant; claimProjects; readGraph; resolveWithTooling?; compareVersions? }  // signatures exactly as in sc1
```

**Returns:** `LanguageHandlers` — The behaviour a language must supply; it answers every question about what its files mean.

**Preconditions:**
- A handler reads the repository only through the RepositoryFiles, ToolProbe, ToolingSession and PatternModel it is given.

**Postconditions:**
- The module adds no filtering to what a handler is given or returns: the change set reaches relevantFiles unchanged and its answer is returned as given.
- A handler's failure, time limit and cancellation are the caller's to guard. Handlers take no abort signal, so a caller that stops waiting abandons the call.

### 2.10 `VersionComparers.comparerFor`

```typescript
comparerFor(unit: LanguageUnit): (a: string, b: string) => VersionOrder
```

**Parameters:**
- `unit: LanguageUnit` — The language whose version rules apply.

**Returns:** `(a: string, b: string) => VersionOrder` — An ordering that answers less, equal, greater or uncomparable.

**Preconditions:**
- The unit was accepted by a registry.

**Postconditions:**
- semver and go-module are ordered by the framework, at any length, as today; the zero filling of short versions belongs to range matching only and does not change this ordering.
- Every other scheme calls the unit's compareVersions; a throw, a promise or an answer outside the four values is uncomparable.
- Never throws and never guesses.

### 2.11 `ReviewSettingsStore.read`

```typescript
read(repoPath: string): ReviewSettings | SettingUnreadable
```

**Parameters:**
- `repoPath: string` — The registered repository whose settings are read.

**Returns:** `ReviewSettings | SettingUnreadable` — The typed record, with every absent field off or empty, or the reason it cannot be read.

**Postconditions:**
- A missing file, entry or review key gives the defaults.
- An unreadable or malformed file or entry, a review value that is not an object, or any present field of the wrong shape gives SettingUnreadable naming the field; it is never answered with defaults.
- Each stored version is answered with a state worked out at read time: 'held' when any of its left-over paths is not in the language's approvedDrops, 'active' otherwise. The state is never taken from the file.
- A language record without approvedDrops, undoneDrops or bootstrapFailures reads each as empty or absent. Without inUseKeys it stays absent, which means never recorded.
- inUseKeys, when present, must be a list of non-empty strings with none repeated.
- An empty defaultsDigest is accepted only on a record with no versions.
- bootstrapFailures, when present, must be an object with a whole count of at least 1, non-empty lastAt and lastReason, and a whole atVersion; anything else is unreadable.
- A not-source pattern and a private name pattern must be non-empty strings. The reader judges neither pattern's syntax; their users guard a pattern the writer would refuse.
- Unknown keys are ignored and are not removed.
- Never writes and never throws.

### 2.12 `ReviewSettingsStore.apply`

```typescript
apply(repoPath: string, change: ReviewSettingsChange): Promise<{ readonly ok: true } | { readonly ok: false; readonly detail: string }>
```

**Parameters:**
- `repoPath: string` — The registered repository; the daemon method that calls this checks registration.
- `change: ReviewSettingsChange` — One of the nine changes; validated at run time because it arrives from a client.

**Returns:** `Promise<{ ok: true } | { ok: false; detail: string }>` — Whether the change is now stored.

**Preconditions:**
- Called only in the daemon, the file's single writer.

**Postconditions:**
- Never rejects.
- The change is computed from the current file inside the existing serialised, verified write, so concurrent changes do not overwrite each other.
- A record that is already unreadable is refused and left untouched.
- An invalid change is refused and nothing is written; a change is applied whole or not at all.
- set-tooling-permission replaces that one field.
- set-provenance and set-not-source carry basedOn, the whole value the person saw. The change is refused with the words 'changed elsewhere, reload' and the name of the list when the stored value is not equal to basedOn, element by element and in order. A change without basedOn is refused.
- set-provenance replaces the provenance field; it is refused, naming the pattern and the reason, when a private name pattern fails checkPrivateNamePattern. set-not-source replaces the list of approvals; it is refused, naming the pattern, when a pattern fails checkPattern with negation not allowed.
- put-patterns adds or replaces the version of that tool version key and never touches approvedDrops, undoneDrops, inUseKeys or bootstrapFailures. It refuses a version that carries a state or an approval. When the stored defaultsDigest differs, the language's other versions are dropped and both lists are kept.
- approve-patterns adds the named files to the language's approvedDrops with the writer's time and removes them from undoneDrops; a file already approved keeps its time. It refuses an unknown language, an empty list, and any file that is neither left over by a stored version of that language nor already approved, naming it. It approves exactly the files named. It clears the language's bootstrapFailures.
- undo-approval moves the named files from the language's approvedDrops to its undoneDrops with the writer's time. It refuses an unknown language, an empty list, and a file that is not approved, naming it. It clears the language's bootstrapFailures.
- clean-up takes a list of languages, each with gonePaths and versionKeys, and removes them: every gone path from approvedDrops, from undoneDrops and from the left-over files of every version kept, and every named version. It refuses an empty list, an unknown language, a path that is in none of those places and a version key that is not stored, naming it. A path left over by a version that is removed counts as gone with it.
- set-in-use replaces the language's inUseKeys with the given tool version keys, which may be none. It refuses a language with no record and an empty or repeated key.
- set-bootstrap-result with outcome 'failed' adds one to the language's count and stores the writer's time, the non-empty reason and atVersion; when the stored atVersion differs the count starts again at 1. A language with no record gets one, with an empty defaultsDigest and no versions, so a first failed set-up is counted. 'succeeded' and 'reset' remove bootstrapFailures and write nothing for a language with no record. A languageId that is not lower-case letters, digits and hyphens is refused.
- A path is never in both approvedDrops and undoneDrops of one language.
- Every other key of the entry, of the file and unknown keys of the review record and of a language record are kept.

### 2.13 `ReviewSettingsStoreFactory.create`

```typescript
create(): ReviewSettingsStore
```

**Returns:** `ReviewSettingsStore` — The store over the daemon's settings file.

**Postconditions:**
- The file's location follows repoConfigPath, including its test override.
- A second factory over a given path and file operations exists for tests.

## 3. Data model changes

### 3.1 `LanguageDescriptor` — field-modify

Replaced by the sc1 shape: patternGroups, neverEnteredFolders, lockfileLookalikes, readableFormats, projects, packageManagers and commandDefaults take the place of claims, sourceSuffixes, skipDirectoryNames, testFileNaming, typecheckCommand, testCommand and resultFormat; ClaimRule and the auditable flag are removed. Patterns are gitignore-style (decision 57). It also gains a required bootstrapVersion, a whole number from 1. DESCRIPTOR_SCHEMA_VERSION stays 1: no earlier shape was released.

**Call sites:**
- `src/workflow/language-coverage/unit.ts`
- `src/workflow/language-coverage/descriptor-check.ts`
- `src/workflow/language-coverage/registry.ts`

### 3.2 `PackageManagerDescriptor` — new

The commands one package manager runs, as argument lists to which the package names are appended (decision 98). Install has a frozen form that replaces the command and production flags; add has development flags placed before the names; remove says whether it takes names and may carry a note; outdated and audit say whether the output is JSON and whether a non-zero exit still counts. A command the manager does not have is null. An absent frozen form or an empty flag list leaves the option without effect, as today.

```
interface PackageReport { readonly argv: readonly string[]; readonly json: boolean; readonly nonZeroExitOk: boolean }
interface PackageManagerDescriptor { readonly manager: string; readonly install: { readonly argv: readonly string[]; readonly frozenArgv: readonly string[] | null; readonly productionFlags: readonly string[] } | null; readonly add: { readonly argv: readonly string[]; readonly devFlags: readonly string[] } | null; readonly remove: { readonly argv: readonly string[]; readonly takesPackages: boolean; readonly note: string | null } | null; readonly outdated: PackageReport | null; readonly audit: PackageReport | null }
```

**Call sites:**
- `src/workflow/language-coverage/unit.ts`
- `src/workflow/language-coverage/descriptor-check.ts`
- `src/workflow/language-coverage/registry.ts`

### 3.3 `CommandDefault` — new

One default per tool and version range (decision 87): the range is text such as '>=1.22 <1.23'. The ranges of one tool do not overlap, so at most one entry answers for a version.

```
interface CommandDefault { readonly tool: string; readonly versionRange: string; readonly typecheck: readonly string[] | null; readonly test: readonly string[] | null; readonly resultFormat: 'tap' | 'exit-code' }
```

**Call sites:**
- `src/workflow/language-coverage/unit.ts`
- `src/workflow/language-coverage/descriptor-check.ts`
- `src/workflow/language-coverage/version-comparers.ts`

### 3.4 `ProjectKindDescriptor` — field-add

Gains the required packageManager (decision 93), which names an entry of packageManagers and which Story s11's package tool reads.

```
interface ProjectKindDescriptor { readonly projectKind: string; readonly graphSource: 'files' | 'tooling'; readonly graphTimeoutMs: number; readonly packageManager: string }
```

**Call sites:**
- `src/workflow/language-coverage/unit.ts`
- `src/workflow/language-coverage/descriptor-check.ts`

### 3.5 `PatternLine` — new

Internal rule, not a stored type: one gitignore-style line over a repository-relative '/' path. checkPattern is the one check, createPatternMatcher the one matcher, case-sensitive unless asked otherwise; checkPrivateNamePattern is the stricter check for a private package name pattern. The `ignore` package is already a dependency.

**Call sites:**
- `src/workflow/language-coverage/descriptor-check.ts:54`
- `src/workflow/language-coverage/descriptor-check.ts:140`
- `package.json:55`

### 3.6 `LanguageUnit` — field-modify

hooks becomes handlers, with seven required handlers and two conditional ones. The sc1 base types are declared beside it. SettingUnreadable moves to the settings types. The registry gains refusals().

**Call sites:**
- `src/workflow/language-coverage/unit.ts`
- `src/workflow/language-coverage/registry.ts`

### 3.7 `CoverageLedger` — field-modify

Replaced by the sc2 vocabulary: new causes and states (unaccounted, held, skipped with a SkipReason), NotCheckedReason without 'ignored', GeneratedPatternUse and generatedPatterns in place of unclaimedFiles. The states recognised-not-audited and not-recognised are removed.

**Call sites:**
- `src/workflow/language-coverage/coverage.ts`

### 3.8 `GraphOutcome` — field-add

Gains the required unread list of UnreadInput entries, as in sc3. Coordinate, ResolvedDependency, SourceKind, VersionSchemeId and the comparer types are unchanged.

**Call sites:**
- `src/workflow/language-coverage/graph.ts`

### 3.9 `MarkerCatalogue` — field-remove

The marker types, the marker catalogue, their tests and the default tooling provider that refuses every session are deleted; no shared list of ecosystem file names or folder names remains in the module.

**Call sites:**
- `src/workflow/language-coverage/unit.ts`
- `src/workflow/language-coverage/registry.ts`
- `src/workflow/language-coverage/marker-catalogue.ts:63`

### 3.10 `ReviewSettings` — new

The sc4 record, declared in a new types file of the module and stored as repos[repoPath].review in the daemon's repository settings file. Its parser and store live beside the settings writer; the writer module gains one exported typed update of a single entry key that runs on the same queue and read-merge-write-verify loop. Language ids are unique in the record, tool version keys unique within a language, approved paths and undone paths each unique within a language, and no path is in both. Whether a stored pattern is valid and how the defaults digest is computed belong to the pattern Story.

**Call sites:**
- `src/workflow/config/repo-config-store.ts:46`
- `src/workflow/config/repo-config.ts:82`

### 3.11 `LanguagePatternRecord` — new

One language of a repository: its id, the digest of the defaults its versions were generated against (empty on a record a failed set-up created), the stored versions, approvedDrops, undoneDrops, the tool version keys in use when last recorded (decision 68) and, when set-up has failed, bootstrapFailures. The lists belong to this record, not to a version.

```
interface LanguagePatternRecord { readonly languageId: string; readonly defaultsDigest: string; readonly versions: readonly StoredPatternVersion[]; readonly approvedDrops: readonly ApprovedDrop[]; readonly undoneDrops: readonly UndoneDrop[]; readonly inUseKeys?: readonly string[]; readonly bootstrapFailures?: BootstrapFailures }
```

**Call sites:**
- `src/workflow/config/repo-config.ts:82`

### 3.12 `BootstrapFailures` — new

How many set-ups for this language in this repository failed in a row (decision 65), when the last one failed, why, and the bootstrapVersion of the language when it did. A time-limit end and a failed tool check count (decisions 75 and 78); the caller decides which outcomes to report. Absent when none failed.

```
interface BootstrapFailures { readonly count: number; readonly lastAt: string; readonly lastReason: string; readonly atVersion: number }
```

**Call sites:**
- `src/workflow/config/repo-config.ts:82`

### 3.13 `ApprovedDrop` — new

One file a person approved to drop: a repository-relative '/' path and when it was approved. It stays until a person undoes it or a cleanup removes it, even if the file is gone.

```
interface ApprovedDrop { readonly path: string; readonly approvedAt: string }
```

**Call sites:**
- `src/workflow/config/repo-config.ts:82`

### 3.14 `UndoneDrop` — new

One file whose approval a person undid: its path and when. It is removed only when the file is approved again or a cleanup removes it.

```
interface UndoneDrop { readonly path: string; readonly undoneAt: string }
```

**Call sites:**
- `src/workflow/config/repo-config.ts:82`

### 3.15 `StoredPatternVersion` — new

The patterns of one tool version: key, groups, generation time and left-over files. state is answered by read and never stored; there is no approvedAt. put-patterns takes the same shape without state, named GeneratedPatternVersion.

```
interface GeneratedPatternVersion { readonly toolVersionKey: string; readonly groups: readonly GroupPatterns[]; readonly generatedAt: string; readonly leftOver: readonly LeftOverFiles[] }; interface StoredPatternVersion extends GeneratedPatternVersion { readonly state: 'active' | 'held' }
```

**Call sites:**
- `src/workflow/config/repo-config.ts:82`

### 3.16 `NotSourceApproval` — new

One approved not-source pattern with its approval time and an optional reason; the writer refuses a pattern that checkPattern refuses with negation not allowed.

**Call sites:**
- `src/workflow/config/repo-config.ts:82`

### 3.17 `ReviewSettingsChange` — new

Nine changes: set-tooling-permission, set-provenance and set-not-source (the last two carry basedOn, decision 58), put-patterns, approve-patterns, undo-approval, clean-up (decisions 55 and 56), set-in-use (decision 68) and set-bootstrap-result (decision 65).

```
| { kind: 'set-provenance'; provenance: ProvenanceSetting; basedOn: ProvenanceSetting } | { kind: 'set-not-source'; approvals: readonly NotSourceApproval[]; basedOn: readonly NotSourceApproval[] } | { kind: 'put-patterns'; languageId: string; defaultsDigest: string; version: GeneratedPatternVersion } | { kind: 'approve-patterns'; languageId: string; files: readonly string[] } | { kind: 'undo-approval'; languageId: string; files: readonly string[] } | { kind: 'clean-up'; languages: readonly { languageId: string; gonePaths: readonly string[]; versionKeys: readonly string[] }[] } | { kind: 'set-in-use'; languageId: string; toolVersionKeys: readonly string[] } | { kind: 'set-bootstrap-result'; languageId: string; outcome: 'failed' | 'succeeded' | 'reset'; reason?: string; atVersion: number }
```

**Call sites:**
- `src/workflow/config/repo-config-store.ts:46`

### 3.18 `RepoConfigEntry` — field-add

Gains an optional review value. It is not one of the flat repository fields, so repo.settings.set cannot write it. An older daemon keeps it. No schema migration step is needed: absent means off and empty.

**Call sites:**
- `src/workflow/config/repo-config.ts:82`
- `src/config/repo-fields.ts`

## 4. Diagrams

- [ER model](./er-model.html)

## 5. Interaction with shared contracts

| Contract | Role | How |
| :--- | :--- | :--- |
| `sc1` | implements | Declares the description, handler, unit, base and registry types as sketched, plus the required bootstrapVersion (AMD-ceb5eb0d010941f0-11), gitignore-style patterns with checkPattern and createPatternMatcher (AMD-ceb5eb0d010941f0-19), the version range and each project kind's package manager with commandDefaultFor (AMD-ceb5eb0d010941f0-28), and the package manager commands proposed here; rewrites the checker and registry to them; ships an empty unit list. |
| `sc2` | implements | Declares the ledger vocabulary as sketched; types only. |
| `sc3` | implements | Declares the coordinate, source, graph and version types with unread inputs; keeps the semver and Go module ordering and calls the language's compareVersions for every other scheme. |
| `sc4` | implements | Declares the settings types and implements the strict reader and the single typed writer, with approval per language, the undone files, the cleanup, the failure count, the versions in use (AMD-ceb5eb0d010941f0-20) and the stale-save refusal. The writer refuses a not-source approval that checkPattern refuses and a private name pattern that checkPrivateNamePattern refuses. |

## 6. Error paths

**Error cases**

- **A unit lacks a required part, such as a required handler, a pattern group of role test, a command default, a project kind's packageManager, the packageManagers list or one of its five command keys, or bootstrapVersion.** (recoverable)
  - Detection: checkUnit looks for every required descriptor field and handler on the registry's copy of the unit and collects the paths of those that are absent or empty.
  - Response: register returns a refusal naming each missing part; the unit is not stored and the refusal is kept in refusals().
  - User impact: The language is not supported; the message says what its author must add.
- **A unit states something broken: a pattern checkPattern refuses, a pattern group whose patterns are all negations, a repeated group or project kind, a tooling project kind with no resolveWithTooling, a scheme other than semver or go-module with no compareVersions, a time limit above 2147483647, a bootstrapVersion that is not a whole number of at least 1, or a languageId already registered.** (recoverable)
  - Detection: checkUnit applies each rule in one pass; the registry adds the already-registered check.
  - Response: register refuses and lists every broken rule under inconsistent, naming the group and the reason for a pattern.
  - User impact: The language is not supported until its author fixes each listed item.
- **A unit's package managers are broken: a project kind names a manager with no entry, a manager is listed twice, or a command has an empty argument list or an empty word.** (recoverable)
  - Detection: checkUnit checks each entry and looks up every project kind's packageManager among them.
  - Response: register refuses, naming the manager, the command and the reason.
  - User impact: A missing command is found when the language is added, not when the package tool is used.
- **Two languages give one package manager different commands.** (recoverable)
  - Detection: register compares each of the unit's entries with the entry of the same name in every registered unit.
  - Response: The later unit is refused, naming the manager and the language that already lists it. The test over the shipped list fails the build.
  - User impact: A manager never has two meanings.
- **A command default's version range cannot be read: no operator, an unknown operator or wildcard, a short bound after =, > or <=, a bound the ordering cannot order, or a range that admits no version.** (recoverable)
  - Detection: checkUnit parses each range and orders its bounds with the language's comparer.
  - Response: register refuses, naming the tool, the range and the reason.
  - User impact: The author corrects the range; no default is ever matched by guess.
- **Two version ranges of one tool overlap, or their bounds cannot be ordered against each other.** (recoverable)
  - Detection: checkUnit compares the greater lower bound with the lesser upper bound of each pair of ranges of a tool.
  - Response: register refuses, naming both ranges.
  - User impact: A version can never have two defaults.
- **Reading the unit itself throws, for example a getter on the descriptor.** (recoverable)
  - Detection: The registry catches around the copy and the check.
  - Response: A refusal saying the unit could not be read, with the languageId when it can still be read.
  - User impact: The language is not supported; the error text is reported.
- **A unit in the shipped list is refused.** (recoverable)
  - Detection: shipped() sees the refused outcome while building the registry.
  - Response: The unit is left out of units() and listed by refusals(); shipped() does not throw. A test over the real shipped list fails the build.
  - User impact: In a release that slipped through, an audit can report that language as not supported instead of crashing.
- **createPatternMatcher is given a pattern that checkPattern refuses.** (recoverable)
  - Detection: The matcher checks every pattern when it is built.
  - Response: It throws a RangeError naming the pattern and the reason, before any path is matched.
  - User impact: A bad stored or generated pattern is found when it is first used, never silently ignored.
- **A language's compareVersions throws, answers with a promise or answers something outside the four values.** (recoverable)
  - Detection: The comparer guards the call and checks the answer against the four values.
  - Response: The comparison is uncomparable; a rejected promise is caught.
  - User impact: The version is reported as unavailable, and a command default is not matched by guess.
- **The settings file cannot be read, is not valid JSON, or the top level, repos or the repository's entry is not an object.** (recoverable)
  - Detection: The strict snapshot reader used by the settings store reports the failing level.
  - Response: read answers SettingUnreadable with that message; apply answers ok false and writes nothing.
  - User impact: Reviews and settings changes name the file problem; nothing is treated as off or empty.
- **The review value is not an object, or a present field has the wrong shape or breaks a stored rule: a bad or duplicated approved or undone path, a path in both lists, an empty pattern, a bad bootstrapFailures value, a repeated or empty inUseKeys entry, or an empty defaultsDigest on a record with versions.** (recoverable)
  - Detection: The settings parser checks every present field and the stored rules and keeps the path of the first fault.
  - Response: read answers SettingUnreadable naming the field; apply refuses and leaves the record as it is.
  - User impact: The user is told which setting to correct by hand; nothing is guessed at.
- **A change from a client is malformed or of an unknown kind.** (recoverable)
  - Detection: apply validates the change at run time before the write is queued.
  - Response: ok false with a detail naming the fault; nothing is written.
  - User impact: The client shows why the change was not saved.
- **A set-not-source change carries a pattern that checkPattern refuses with negation not allowed.** (recoverable)
  - Detection: apply checks every approval's pattern before the write is queued.
  - Response: ok false naming the first offending pattern and the rule; the stored list is unchanged.
  - User impact: The person sees which pattern was refused and why.
- **A set-provenance change carries a private name pattern that checkPrivateNamePattern refuses, including one already stored and sent back unchanged.** (recoverable)
  - Detection: apply checks every private name pattern before the write is queued.
  - Response: ok false naming the pattern and the rule; the stored setting is unchanged.
  - User impact: A pattern that would match nothing is corrected before it can let a private name be sent.
- **A set-provenance or set-not-source change is made from an outdated view: its basedOn is not equal to the stored value, or it carries none.** (recoverable)
  - Detection: apply compares basedOn with the stored value inside the queued write.
  - Response: ok false with the words 'changed elsewhere, reload' and the name of the list; nothing is written.
  - User impact: No list is silently overwritten from a second window.
- **A caller tries to store a generated version that carries a state or an approval.** (recoverable)
  - Detection: The put-patterns rules are applied to the incoming version.
  - Response: The change is refused; only approve-patterns can record an approval.
  - User impact: Generated patterns can never approve themselves.
- **An approval names an unknown language, no file, or a file that no stored version drops and that is not already approved.** (recoverable)
  - Detection: approve-patterns compares each named file with the stored record inside the queued write.
  - Response: ok false naming the first such file; nothing is changed.
  - User impact: The person reads the current list and decides again.
- **An undo names an unknown language, no file, or a file that is not approved.** (recoverable)
  - Detection: undo-approval compares each named file with the stored approved paths inside the queued write.
  - Response: ok false naming the first such file; nothing is moved.
  - User impact: The person is shown what is approved now.
- **A clean-up names an unknown language, an empty list, a path in none of the language's lists, or a version key that is not stored.** (recoverable)
  - Detection: clean-up compares each item with the stored record inside the queued write.
  - Response: ok false naming the first such item; nothing is removed.
  - User impact: The screen shows the current record and the person asks again.
- **A set-in-use names a language with no record, or an empty or repeated key.** (recoverable)
  - Detection: apply validates the keys before the write is queued and the language inside it.
  - Response: ok false with a detail; the stored keys are unchanged.
  - User impact: Versions in use stay as last recorded; nothing is cleaned on a bad list.
- **A set-bootstrap-result carries a languageId that is not well formed, a 'failed' outcome with no reason, or an atVersion that is not a whole number.** (recoverable)
  - Detection: apply validates the change before the write is queued.
  - Response: ok false with a detail; the count is unchanged.
  - User impact: The set-up's own bookkeeping error is logged by its caller.
- **The settings file keeps changing under the writer, or the write itself fails.** (recoverable)
  - Detection: The existing verified write reports file-changed or write-failed.
  - Response: apply answers ok false with that message; the queue goes on to the next write.
  - User impact: The change was not saved and can be retried.

**Edge cases**

| Input | Expected |
| :--- | :--- |
| No settings file, no entry for the repository, or no review key. | read gives tooling off and every list empty. |
| A repository entry holding other settings, and unknown keys inside the review record or a language record. | All are kept across every apply. |
| Two units with the same default patterns, both able to claim one directory. | Both register and both claims stand. |
| Two languages that both list npm with the same commands. | Both register. |
| A manager with no add, remove or outdated command. | It registers with those commands null. |
| A unit with empty neverEnteredFolders, lockfileLookalikes and readableFormats. | It registers. |
| A project kind with graphTimeoutMs of 2147483647, and one with 2147483648. | The first registers; the second is refused. |
| A unit declaring a scheme such as pep440 with a compareVersions handler. | It registers and its handler orders its versions and range bounds. |
| A language pattern group written as '*.ts' then '!*.d.ts'. | It registers; the matcher matches 'a.ts' and not 'a.d.ts'. |
| A language pattern group whose only line is '!*.d.ts'. | It is refused. |
| A language pattern that starts with '#', and one written '\\#notes.txt'. | The first is refused as a comment line; the second matches a file named '#notes.txt'. |
| A language pattern 'README.md' against the path 'readme.md'. | No match: letter case counts. |
| A semver tool with the range '>=1.22 <1.23' and versions 1.22.5, 1.23.0, 1.23.0-rc1 and 1.22. | 1.22.5 and 1.22 get the default, 1.23.0 does not, 1.23.0-rc1 does because it is ordered below 1.23.0. |
| The ranges '<=1.22' and '<=1.22.0' for a semver tool. | The first is refused as short after <=; the second is accepted. |
| Two ranges of one tool, '<2' and '>=2', and two others, '<=2.0.0' and '>=2.0.0'. | The first pair registers; the second is refused as overlapping at 2.0.0. |
| Two different tools whose ranges overlap. | Both register; ranges are compared within one tool. |
| commandDefaultFor with a null version, an unlisted tool or a version the ordering cannot read. | null. |
| A new tool version whose left-over files are all already approved. | It reads as active at once. |
| A new tool version that drops one approved file and one that is not. | It reads as held until the unapproved file is approved. |
| A new tool version that drops fewer files than were approved. | It reads as active; the other approvals stay. |
| Two tool versions of one language, one dropping an approved file and one an unapproved file. | The first reads as active and the second as held. |
| put-patterns with a different defaultsDigest than the one stored. | The new version is the only one; approvedDrops, undoneDrops and bootstrapFailures are kept. |
| A first set-up fails for a language with no record, then patterns are stored for it. | A record with an empty digest and a count of 1 is created; put-patterns sets the digest and keeps the count. |
| A 'succeeded' or 'reset' result for a language with no record. | ok true; nothing is written. |
| set-in-use with an empty list. | It is stored; no stored version of that language counts as in use. |
| A record without inUseKeys. | Every stored version counts as in use. |
| The same file approved again. | ok true; its approval time is kept. |
| A file is undone, then approved again. | It is approved with a new time and is no longer listed as undone. |
| A file approved for two languages and undone for one. | It is marked undone for that language only. |
| An undone file that no stored version drops any more. | The mark stays until a clean-up removes it. |
| An approved file that no longer exists in the repository. | The approval stays until a person asks for a clean-up. |
| A clean-up that removes the only version that dropped a gone file. | The version is removed; the record, other approvals and undone files are kept. |
| A clean-up that names a gone path a kept version still lists as left over. | The path is removed from that version's left-over files too. |
| A clean-up that removes a version some project still uses. | The writer removes what it is told to; the version is generated again at the next settlement. |
| A file approved for one language and dropped by another. | It is still unapproved for the other language. |
| A version that drops nothing. | It reads as active. |
| Two apply calls made at the same moment for different fields or repositories. | Both are stored. |
| Two set-not-source changes made from the same view, one after the other. | The second is refused with 'changed elsewhere, reload'. |
| Private name patterns '@acme/*', 'core' and 'core/'. | All three are accepted; 'core' also covers '@angular/core', and 'core/' covers only names under a part called core, not the name core itself, as in .gitignore. |
| The private name patterns '*', '/' and '^acme.*$'. | Each is refused. |
| Three failed set-ups for one language, then a fourth at a different atVersion. | The count is 3, then restarts at 1. |
| A bootstrapFailures record, then approve-patterns or undo-approval for that language. | The record is removed; other languages' counts stay. |
| A change set holding only removed paths. | relevantFiles receives it unchanged and its answer is returned unchanged. |
| A stored language record for a language this release does not ship. | It is read and kept. |
| set-not-source with an empty list and a matching basedOn. | It clears the approvals. |
| A hand-written not-source pattern starting with '!' or a private name pattern holding '^'. | read returns it; the code that uses it guards it. |

**Invariants to preserve**

- Registering never throws; the registry holds a deep frozen copy of the description and handlers bound to the object they came from. [[c41]]
- The shipped list of units is a frozen list that is empty until a language epic adds a unit. [[c41]]
- semver and Go module versions are ordered at any length, and a version that cannot be read is uncomparable. [[c41]]
- The flat settings writer changes only the keys it is given and keeps other repositories, the default entry and unknown keys; the new typed writer does the same for the review key. [[c44]]
- All writes of the settings file run one at a time on the daemon's single queue, verify the file before replacing it, and never reject or stall the writes behind them. [[c44]]
- A change is applied whole or not at all, and a list a person replaces is never overwritten by a save made from a view that is not the stored one. [[c44]]
- The settings file keeps its shape of schemaVersion, default and repos; adding the review key changes no schema version and needs no migration. [[c45]]

## 7. Test strategy

**Test framework:** `node:test with node:assert/strict, TypeScript run through tsx by the repository's test coordinator (npm test with file selectors)`

**Test levels**

- **unit** — Prove the registry, the unit checker, range matching, the pattern checks and matcher, the version comparers and the settings parser rules on in-memory values.
  - Subjects: `checkUnit: each required descriptor field and handler removed in turn is named in missing, including bootstrapVersion, a project kind's packageManager, the packageManagers list and each of its five command keys`, `checkUnit: each broken rule is listed under inconsistent, including a refused pattern, a pattern group of only negations, no source or test group, a repeated groupId or projectKind, the time limit boundary, tooling without resolveWithTooling, another scheme without compareVersions, and a bad bootstrapVersion`, `checkUnit, package managers: a project kind naming a manager with no entry, a repeated manager and an empty argument list or word are refused; a null command and an empty flag list are accepted`, `LanguageRegistry, managers: two units listing one manager with the same commands both register; with different commands the later one is refused, naming the manager and the first language`, `checkUnit, ranges: no operator, '^', '~', 'x', an empty string, a range admitting nothing, a short bound after =, > or <=, an unorderable bound and two overlapping ranges of one tool are refused with the tool and range named; adjacent ranges and overlapping ranges of different tools are accepted; a custom scheme's ranges are checked with its compareVersions`, `commandDefaultFor: each operator alone and combined, short versions under semver and go-module, a pre-release below its release, a custom scheme, and null for a null, unlisted or unorderable version`, `checkPattern: usable lines give null; empty, blank, a comment, a line break, a NUL, a non-string and, with negation not allowed, a '!' line each give a reason`, `createPatternMatcher: the last matching line wins, '!' re-includes, directory, anchored and '**' forms behave as .gitignore does, letter case counts unless ignoreCase is true, and a refused pattern throws RangeError`, `checkPrivateNamePattern: '@acme/*', 'core', 'com.acme:*' accepted; '*', '/', '!x', '#x', a blank, a regular expression, a non-ASCII letter and 257 characters refused`, `LanguageRegistry: frozen copy, bound handlers, undeclared keys dropped, repeated languageId refused, a throwing getter refused, refusals() in offer order`, `LanguageRegistryFactory: shipped() over a list holding a refused unit reports it without throwing; the real shipped list has no refusal`, `VersionComparers: semver and go-module ordering unchanged, a short version still uncomparable there; other schemes call compareVersions; a throw, a promise or a foreign answer is uncomparable`, `Settings parser: defaults when absent; each wrong-shaped field and broken stored rule gives SettingUnreadable naming it, including inUseKeys with an empty or repeated key and an empty defaultsDigest on a record with versions; absent lists read empty and absent inUseKeys stays absent`, `Settings parser, state: active with no left-over file or all approved, held otherwise, and a stored state is not believed`, `Handler pass-through: a recording unit receives the change set, repository view and file unchanged and its answers come back unchanged`
  - Fixtures: `validDescriptor, stubHandlers and validUnit rewritten to the sc1 shape with version ranges and package managers with their commands`, `draft Gradle and Go units rewritten to the same shape, the Gradle one with null add and remove commands`, `a recording unit whose handlers keep what they were called with`, `a table of pattern lines and paths with the answers .gitignore gives`, `a unit with a custom version scheme`
- **contract** — Prove the declared types are the sc1 to sc4 shapes and that code that breaks them does not compile.
  - Subjects: `unit type fixture: a unit missing a required handler, bootstrapVersion, packageManager or packageManagers fails to compile; a command default with a version field instead of versionRange fails; a package manager entry without one of its five command keys fails`, `coverage type fixture: the sc2 causes, states and not-checked reasons; the removed states do not compile`, `graph type fixture: a graph outcome without unread inputs does not compile`, `settings type fixture: the nine changes; approve-patterns and undo-approval require files; set-provenance and set-not-source require basedOn; clean-up requires gonePaths and versionKeys; set-in-use requires toolVersionKeys; set-bootstrap-result requires atVersion; put-patterns with a state does not compile`, `every fixture file in __type-tests__ is compiled`, `the module holds no marker catalogue, marker or tooling-provider file and exports no shared list of ecosystem file names`
  - Fixtures: `__type-tests__ files compiled by types.test.ts over a throwaway project`
- **integration** — Prove the settings store against a real file in a temporary directory, through the same queue and verified write as the flat settings writer.
  - Subjects: `read on a missing file, entry and review key`, `read and apply on an unreadable file, bad JSON and non-object levels, with the file left as it was`, `each of the nine changes, and every put-patterns rule, with no state ever written`, `approve-patterns adds exactly the named files, keeps an existing time, takes them out of undoneDrops and refuses an unknown language, an empty list and a file nothing drops`, `a new tool version dropping the same or fewer approved files reads active; one dropping a further file reads held`, `approvals, undone marks, inUseKeys and the failure count survive a change of defaultsDigest`, `undo-approval moves exactly the named files and refuses a file that is not approved`, `set-not-source and set-provenance refused for an offending pattern with the stored value left as it was`, `a save from an outdated or missing basedOn is refused with 'changed elsewhere, reload' and the file is unchanged`, `clean-up removes the named paths and versions, keeps everything else, and refuses unknown items with nothing removed`, `set-in-use replaces the list, stores an empty one, and is refused for a language with no record or a repeated key`, `set-bootstrap-result: a failure for a language with no record creates it and counts 1; three count to 3; another atVersion restarts at 1; 'succeeded' and 'reset' clear it and write nothing where there is no record; put-patterns after a first failure keeps the count`, `other repositories, the default entry, other entry keys and unknown keys kept; a nested review record kept by writeRepoEntryKeys`, `concurrent apply calls and flat writes both stored`, `a file changed under the writer retried then refused; a failed write answered ok false with the queue still working`
  - Fixtures: `a temporary settings file per test`, `injected StoreSeams to change the file after the temp write and to fail a write or rename`

**Acceptance mapping**

| Criterion | Proving tests |
| :--- | :--- |
| `ac1` | `relevantFiles of a registered unit receives the change set unchanged and its answer is returned unchanged`, `checkUnit refuses nothing on the grounds of what a unit's file names look like` |
| `ac2` | `searchPatterns of a registered unit receives the repository view and its patterns are returned unchanged`, `a refused pattern is named with its group` |
| `ac3` | `isRelevant of a registered unit receives one file path and its yes or no is returned unchanged` |
| `ac4` | `each required descriptor field and handler removed in turn is refused with that part named`, `a refused unit is absent from units() and listed by refusals()`, `shipped() over a list holding a refused unit lists the refusal without throwing` |
| `ac5` | `two units with the same default patterns both register and each claims the same directory with nothing ranked or dropped` |
| `ac6` | `each project kind keeps its graphSource and graphTimeoutMs in the registered copy`, `a tooling project kind without resolveWithTooling is refused`, `a time limit above the timer maximum is refused and the maximum accepted` |
| `ac7` | `semver and go-module versions are ordered at any length`, `a unit with another scheme is ordered by its compareVersions`, `commandDefaultFor answers null for a version the ordering cannot read`, `a scheme other than semver and go-module without compareVersions is refused` |
| `ac8` | `the registered descriptor states test-file naming only in pattern groups of role test and commands only in commandDefaults`, `commandDefaultFor returns the one entry whose range holds`, `a unit without a test group or without a command default is refused`, `the old testFileNaming, typecheckCommand and testCommand fields do not compile` |
| `ac73` | `a unit's neverEnteredFolders is kept as declared and a folder name holding a separator is refused`, `the module exports no shared list of folder or ecosystem file names` |

## 8. Migration

**State before:** src/workflow/language-coverage holds a draft contract that nothing outside the module imports: file-name claim rules, optional hooks, a registry whose shipped() throws on a refused unit, an older coverage ledger, a graph outcome without unread inputs and a shared catalogue of ecosystem file names. The draft checker compiles patterns as regular expressions (src/workflow/language-coverage/descriptor-check.ts:54, :140) and the framework comparers cannot order a two-number version. No unit is shipped. The repository settings file holds flat fields per repository, written through one serialised, verified writer, and no review record. The package tool builds its commands from a switch over eight managers (s1: what the package tool runs). Earlier revisions of this design were not built.

**State after:** The module declares the sc1 to sc4 shapes: gitignore-style pattern groups matched by case, default commands listed by version range with commandDefaultFor to read them, a package manager per project kind with the commands it runs, a bootstrap version and required handlers. An incomplete or inconsistent unit is refused with every fault named, and no shared list of ecosystem file names remains. A repository entry may carry one nested review record, read strictly and written only by the daemon's typed writer: provenance with checked private name patterns, not-source approvals, pattern versions, approved and undone files, versions in use and failed set-ups. No unit is shipped and no daemon method or client calls the new types yet.

**Zero downtime:** yes — **Data rewrite:** no

**Steps**

1. Replace the declarations of the unit, the graph and the coverage ledger with the sc1, sc3 and sc2 shapes, including bootstrapVersion, versionRange, packageManager and packageManagers, and add the sc4 settings types in their own file, moving the unreadable-setting type there. — ↩ rollbackable _(needs: `The amendments for bootstrapVersion, gitignore-style patterns, versionRange with packageManager, the package manager commands (sc1) and for approval per language, undoneDrops, the cleanup, the failure count, inUseKeys and basedOn (sc4) are approved.`)_
2. Add checkPattern, checkPrivateNamePattern and createPatternMatcher in a file of their own, built on the `ignore` package and case-sensitive unless asked otherwise, with their tests. — ↩ rollbackable
3. Add the range parser and commandDefaultFor beside the version comparers, with their tests. — ↩ rollbackable
4. Rewrite the unit checker to the new required parts and rules, including patterns, ranges and package managers, and the registry to copy handlers, keep refusals, refuse a conflicting manager and leave a refused shipped unit out; point the version comparers at the handlers. — ↩ rollbackable
5. Delete the marker types, the marker catalogue, the default tooling provider and their tests, and replace the graph-and-markers type fixture with a graph fixture. — ↩ rollbackable
6. Rewrite the test fixtures, the draft Gradle and Go units, the remaining unit tests and type fixtures to the new shapes. — ↩ rollbackable
7. Add the optional review value to the repository entry type, export one typed single-key update from the settings writer on its existing queue, and add the strict parser and the settings store beside it with their tests. The flat key writer keeps its behaviour. — ↩ rollbackable
8. In the store's writer, add the nine changes with their refusals, including the stale-save and private-name checks, set-in-use and the creation of a language record by a failed set-up; never write a version's state. — ↩ rollbackable

**Backward compat:** The module's exported shapes change incompatibly, and nothing outside the module imports it, so no caller is kept compatible and no shim is written. The settings file stays readable by earlier daemons: the review record is one optional key, the flat writer keeps keys it is not given, and no schema version changes. No review record exists yet, so no data is converted. Rolling the code back leaves any stored review record in place and unused. The existing flat settings reads and writes, repo.settings.set and the package tool behave as before.

## 9. Alternatives considered

### 9.1 a1: Commands listed as data in the description — **CHOSEN**

Revision 2 plus a packageManagers list: each entry gives the argument lists of the five package operations, and the checker ties project kinds to it.

LanguageDescriptor gains a required packageManagers list. Each entry names a manager and gives, as argument lists, its install (with frozen and production forms), add (with development flags), remove, outdated and audit commands, saying for the last two whether the output is JSON and whether a non-zero exit still counts. Every project kind's packageManager must name an entry, and the registry refuses two languages that give one manager different commands.

### 9.2 a2: A handler that builds each command

Each language implements a handler that answers the argument list for a manager and an operation.

LanguageHandlers gains packageCommand(manager, operation, options). The description names managers only; the registry can check that the handler exists but not what it answers.

**Rejected because:** A handler that answers nothing for a manager could not be refused at registration, and a table is enough for the managers known.

### 9.3 a3: A shared catalogue of managers that languages point to

The framework keeps one table of manager commands and a language only names the managers it uses.

One table in the language-coverage module holds the commands of every manager; the description lists names from it.

**Rejected because:** A new manager would need an edit outside the language, which decision 98 rules out.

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
- **[[c47]]** `doc` `docs/plans/language-coverage-decisions.md:288` — "**Approvals are per repository and language**"
- **[[c49]]** `doc` `docs/plans/language-coverage-decisions.md:298` — "**An undone approval is not given again by the card**"
- **[[c57]]** `doc` `docs/plans/language-coverage-decisions.md:322` — "**Pending approvals are shown grouped by pattern; every pattern is gitignore-style**"
- **[[c65]]** `doc` `docs/plans/language-coverage-decisions.md:330` — "**A language that fails three bootstraps in a row is no longer retried automatically**"
- **[[c68]]** `doc` `docs/plans/language-coverage-decisions.md:333` — "**The tool versions in use are recorded at each settlement**"
- **[[c70]]** `doc` `docs/plans/language-coverage-decisions.md:335` — "**Private name patterns are gitignore-style and checked on save**"
- **[[c87]]** `doc` `docs/plans/language-coverage-decisions.md:411` — "**A language's default commands are listed by version range, written as package dependencies are**"
- **[[c88]]** `code` `src/workflow/language-coverage/version-comparers.ts:55` — "const release = head === head.trim() ? valid(head) : null;"
- **[[c93]]** `doc` `docs/plans/language-coverage-decisions.md:447` — "**Each project kind states its package manager**"
- **[[c98]]** `doc` `docs/plans/language-coverage-decisions.md:472` — "**Each language lists its package manager's commands in its own description**"
- **[[c99]]** `code` `src/daemon/tools/builtins/pkg/index.ts:110` — "function installArgv(manager: Manager): string[] {"

## 11. Open questions

- The amendments this design needs must be approved before it is built: versionRange and packageManager (AMD-ceb5eb0d010941f0-28), the package manager commands proposed by this run, and the drafts AMD-ceb5eb0d010941f0-18, -19 and -20. Drafts -6, -9, -10 and -13 are no longer needed and must not be approved.
- The DEF constraints k27 to k29 and the HLD sketches still say regular expressions and an approval remembered for a tool version, and k33 speaks of each supported tool version; decisions 47, 57 and 87 replace them and the definition cannot be edited in place.
- Story s6's save screen must use checkPrivateNamePattern, Story s7 must drop its own '*' matcher for createPatternMatcher with ignoreCase (decision 70), and Story s11 must use commandDefaultFor, packageManager and the package manager commands.
- Readings made here, to confirm at the sanity check: a bound of one or two numbers is allowed only after >= and <; a private name pattern with no letter or digit is refused; a pattern ending in '/' such as 'core/' is accepted although, as in .gitignore, it does not cover the name 'core' itself; two languages that give one manager different commands are not both accepted.
- Self-audit gaps (partial): call sites and invariants rest on direct reads made in earlier runs, not on analyzer bundles (dm1, ep3).
