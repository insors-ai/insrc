<!-- insrc:artifact LLD-e2b0c8b9b30b6a93-s7 -->

# LLD: STORY-e2b0c8b9b30b6a93-s7 — Reviewers and maintainers get one answer about which languages a repository contains

## Summary

**Epic:** `shared-language-coverage-foundation-reviews`
**HLD base run:** `wf-1796377855989-yy439x`
**HLD effective hash:** `e32310a47b37...`
**Tracker:** [insors-ai/insrc#513](https://github.com/insors-ai/insrc/issues/513)

This Story gives the build gate, the package tool and the analyzer one question about the registered languages: which projects a repository holds, which source files are theirs and how their tests are named and run, answered by the same claiming the security review uses, over the live repository with its .gitignore rules and without running anything. Each tool uses the answer only where registered languages account for what it is asking about and otherwise behaves as it does today. While no language is registered, nothing changes.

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

**Does not apply**: No Story of this Epic is built.

## 2. HLD context

> See **HLD-e2b0c8b9b30b6a93** § 2. Framework summary

**Rollout phase:** Phase D — one answer for the other tools
**Owns:** `sc10` (Repository contents query)
**Consumes:** `sc1` (LanguageUnit contract), `sc5` (Gathering contract)

**Adjacent scope (owned by other stories — do NOT implement here):**
- `s1`: The description schema and its checker, the registry's storage and refusal messages, the shipped list of units, the schema-version rule, the default tooling provider that refuses everything, the semver, Go module and custom orderings, the contents and versioning of the marker catalogue, and the draft Gradle and Go units used in tests. — owns `sc1`, `sc2`, `sc3`, `sc4`
- `s2`: How the walk visits a root, how the .gitignore and committed-file rules and the link rules are applied and recorded, how claims are attributed and source files left out of the unclaimed list, how a hook is guarded, abandoned and cancelled, and whether the indexer's existing file filter can be reused for the ignore rule without its extra sources and exclusions. — owns `sc5`
- `s3`: The rules that put each entry under exactly one heading, heading wording, the per-host tally, the naming of skipped content, the all-audited line, the rendered text and its escaping. — owns `sc6`
- `s4`: Which causes stop and which are limits, the wording of what is missing, how the required-coverage setting is stored, validated and read, and the Review settings group with its rows in the terminal interface, the VS Code panel and the JetBrains section. — owns `sc7`
- `s5`: The advisory service and batching, the provenance-to-outcome rules including private name patterns and how an undeclared registry is explained, how the mirror and pattern settings are stored and read, matching a version against a range with the unit's comparer, retry, timeout and cancellation. — owns `sc8`
- `s6`: The permission setting and its default, the private copy and its record of copied bytes, the Linux sandbox, the macOS sandbox, the Windows Subsystem for Linux 2 protections, the hiding of home folders, other disks and shares, the recorded list of proven platforms, cancellation and the guidance for enabling permission. — owns `sc9`
- `s10`: How the commit's objects are written without a checkout, how links, submodules and large-file pointers are materialised or recorded as unavailable, how the named files are checked and copied, how left-out content is listed, where the folder lives and how abandoned ones are removed; changing the review rounds and report to run on the snapshot, state its scope and take receipt identity from it; the translation of the analyze tools' paths in the read-only session and the confirmation of findings against snapshot files; keeping the freshness pause for the named files; and removing the live-checkout identity re-verification from the rounds. — owns `sc13`
- `s9`: The order of the audit; how each advisory outcome and each left-out path becomes a ledger entry; changing the review rounds and report to take a complete audit where they take the previous collector's evidence; the stopped response and its record; cancellation through the step; and removing the handler's call to the previous collector, with no flag. The previous collector stays in the repository unused by the review. — owns `sc11`
- `s8`: The case list and fixture layout with its required cases, how a missing tool or service makes a case skipped, the rule that completeness needs every case passed, the stand-in advisory transport, and the report language epics attach to their approvals. — owns `sc12`

## 3. Contract details

**Surface level:** internal-shared

### 3.1 `RepositoryContentsQueryFactory.create`

```typescript
create(parts: { readonly registry: LanguageRegistry; readonly gatherers: GathererFactory; readonly catalogue: MarkerCatalogue }): RepositoryContentsQuery
```

**Parameters:**
- `parts: { readonly registry: LanguageRegistry; readonly gatherers: GathererFactory; readonly catalogue: MarkerCatalogue }` — The registered languages, the gathering factory and the marker catalogue.

**Returns:** `RepositoryContentsQuery` — A query holding the parts and nothing between calls.

**Postconditions:**
- The gatherer it makes uses the refusing tooling provider, so no query can run project code.

### 3.2 `RepositoryContentsQuery.contentsOf`

```typescript
contentsOf(repoPath: string, scope: 'root-only' | 'whole-repository'): Promise<RepositoryContents>
```

**Parameters:**
- `repoPath: string` — Absolute path of the directory asked about.
- `scope: 'root-only' | 'whole-repository'` — Whether only projects at that directory count, or all beneath it.

**Returns:** `Promise<RepositoryContents>` — The claimed projects in the scope; for each language with such a project, its source suffixes and test file patterns; and one commands record per language and project directory.

**Errors:**
- `none thrown` when A directory that cannot be walked answers with whatever was claimed, possibly nothing; the gaps are logged.

**Postconditions:**
- It calls gathering's claim with the 'gitignore' rules; no hook is called and no tooling session is asked for.
- The projects are exactly those claim reports for the same state, filtered by scope.
- With no registered unit the answer is empty and nothing is read.
- Results are sorted and do not depend on registration order.

### 3.3 `resolveCommandProfile`

```typescript
resolveCommandProfile(phase: 'implement' | 'validate', repoPath: string, configPath?: string): Promise<{ readonly ok: true; readonly profile: CommandProfile } | { readonly ok: false; readonly error: BuildStepError }>
```

**Parameters:**
- `phase: 'implement' | 'validate'` — The build phase, as today.
- `repoPath: string` — The repository.
- `configPath: string` _(optional)_ — The settings file, as today.

**Returns:** `Promise<{ readonly ok: true; readonly profile: CommandProfile } | { readonly ok: false; readonly error: BuildStepError }>` — The profile the phase is gated by, resolved with the repository's described contents.

**Errors:**
- `BuildStepError` when An invalid or unreadable command setting, as today.

**Postconditions:**
- A repository command setting still wins over any default.
- When the root is not described, or no registered language claims it, the profile is exactly today's.
- When the root is described by one or more registered languages, the profile carries testNaming with the id, source suffixes and test file patterns of each.
- When the root is described by exactly one registered language and has no setting, the profile has its commands and result format with source 'language-description'; if it states only one of the two commands the source is 'none' and noCommandsReason says which command is missing.
- When two or more registered languages claim a described root, there are no default commands and noCommandsReason names them.

### 3.4 `commandProfileOf`

```typescript
commandProfileOf(repoPath: string, configPath?: string): CommandProfile
```

**Parameters:**
- `repoPath: string` — The repository.
- `configPath: string` _(optional)_ — The settings file, as today.

**Returns:** `CommandProfile` — Today's profile, from the setting and the project type; it asks nothing about described languages.

**Errors:**
- `InvalidCommandSetting` when As today.

**Postconditions:**
- It stays synchronous and unchanged, and the check plans and prompt renderers keep it as their default when no profile is given.
- Both build phases pass the profile resolveCommandProfile gave them to every renderer, check plan and mapping call, so the default is never what a phase is gated by.

### 3.5 `commandSettingError`

```typescript
commandSettingError(phase: 'implement' | 'validate', repoPath: string, configPath?: string): BuildStepError | undefined
```

**Parameters:**
- `phase: 'implement' | 'validate'` — The build phase, as today.
- `repoPath: string` — The repository.
- `configPath: string` _(optional)_ — The settings file, as today.

**Returns:** `BuildStepError | undefined` — The error of an invalid command setting, or undefined.

**Postconditions:**
- It stays synchronous: it judges the setting through commandProfileOf and gives the same error resolveCommandProfile gives for it.

### 3.6 `mappingGuidance`

```typescript
mappingGuidance(profile: CommandProfile, unit: 'Task' | 'Story'): MappingGuidance
```

**Parameters:**
- `profile: CommandProfile` — The phase's profile.
- `unit: 'Task' | 'Story'` — What fails when a case fails, as today.

**Returns:** `MappingGuidance` — What a case's file may be and how its result is read.

**Postconditions:**
- The file-by-exit-code rule applies when the result format is exit-code and the source is 'repo-setting' or 'language-description'.
- For a profile with testNaming the case file wording says that a file ending in a listed source suffix must be a tracked test file matching that language's patterns, lists them, and says that any other file follows today's rule, also when there are no commands.
- For every other profile the text is today's.

### 3.7 `checkTestMapping`

```typescript
checkTestMapping(mapping: readonly TestMappingEntry[], named: readonly NamedTest[], trackedFiles: readonly string[], anyTestFile?: boolean, testNaming?: RepositoryContents['languages']): readonly string[]
```

**Parameters:**
- `mapping: readonly TestMappingEntry[]` — The supplied mapping, as today.
- `named: readonly NamedTest[]` — As today.
- `trackedFiles: readonly string[]` — As today.
- `anyTestFile: boolean` _(optional)_ — As today.
- `testNaming: RepositoryContents['languages']` _(optional)_ — The described languages' source suffixes and test file patterns.

**Returns:** `readonly string[]` — The faults of the mapping.

**Postconditions:**
- With testNaming, a case's file ending in one of its source suffixes must be a tracked file matching that language's patterns, either language's when two share the suffix; the fault names the language.
- Every other file, and every file without testNaming, is judged as today.

### 3.8 `usableStoredMapping`

```typescript
usableStoredMapping(stored: readonly TestMappingEntry[], named: readonly NamedTest[], anyTestFile?: boolean, testNaming?: RepositoryContents['languages']): readonly TestMappingEntry[]
```

**Parameters:**
- `stored: readonly TestMappingEntry[]` — The stored mapping, as today.
- `named: readonly NamedTest[]` — As today.
- `anyTestFile: boolean` _(optional)_ — As today.
- `testNaming: RepositoryContents['languages']` _(optional)_ — The described languages' source suffixes and test file patterns.

**Returns:** `readonly TestMappingEntry[]` — The entries that can still be used.

**Postconditions:**
- With testNaming, a stored case whose file ends in one of its source suffixes is kept only when the file matches that language's patterns.
- Every other case is kept or dropped as today.

### 3.9 `buildSetupFor`

```typescript
buildSetupFor(repoPath: string, entry: RepoConfigEntry | undefined): Promise<BuildSetup>
```

**Parameters:**
- `repoPath: string` — The repository.
- `entry: RepoConfigEntry | undefined` — The repository's own settings entry, as today.

**Returns:** `Promise<BuildSetup>` — The build setup shown on the settings screen.

**Postconditions:**
- It becomes asynchronous because claiming is; its caller, the settings read, awaits it.
- For a described root with no command setting the source is 'language-description' and no typical commands are offered; every other answer is today's.
- It reads and never writes.

### 3.10 `detectManager`

```typescript
detectManager(cwd: string): Promise<Manager | undefined>
```

**Parameters:**
- `cwd: string` — The package tool's working directory.

**Returns:** `Promise<Manager | undefined>` — The manager to use, or undefined.

**Postconditions:**
- A claimed file is one of the files the present rule looks for that a registered language claims at cwd. When there is at least one, the project kinds of the claiming projects that are manager names decide: exactly one distinct name is used, several give undefined, and when none is a manager name the present precedence is applied to the unclaimed files only.
- When no file the present rule looks for is claimed, the present rule decides, unchanged.
- When nothing is detected and registered languages claim projects at cwd, the tool's failure names each language and project kind and says it has no commands for it.
- A manager passed explicitly is used as today.

### 3.11 `runTestLocate`

```typescript
runTestLocate(exp: Exploration, ctx: ExplorationRunnerContext): Promise<TestLocateOutput>
```

**Parameters:**
- `exp: Exploration` — The exploration, as today.
- `ctx: ExplorationRunnerContext` — The runner context, as today.

**Returns:** `Promise<TestLocateOutput>` — The same output, with described languages' files judged by their descriptions.

**Postconditions:**
- A file ending in a described language's source suffix, whose project directory is a described one holding a project of that language, is counted as a test exactly when its repository-relative path matches one of that language's patterns, either language's when two of that directory's languages share the suffix.
- Every other file is judged by today's two patterns, unchanged.

## 4. Data model changes

### 4.1 `RepositoryContents, RepositoryContentsQuery, RepositoryContentsQueryFactory` — new

The sc10 types exactly as sketched, in the language-coverage module, with the factory exported as repositoryContentsQueryFactory and one query over the shipped registry that the three tools use, which tests can replace.

**Call sites:**
- `src/daemon/steps/build-step/validation-checks.ts:52-130`
- `src/daemon/tools/builtins/pkg/index.ts:57-88`
- `src/analyze/explore/test-locate.ts:73-120`

### 4.2 `described directory rule` — new

A directory is described when registered languages claim at least one project there and every root marker of the build gate's present rule found in it is among the files they claim there. The build gate, the analyzer and the settings screen's build setup all use this one rule, so a directory holding any undescribed ecosystem's marker keeps today's behaviour in each.

**Call sites:**
- `src/daemon/steps/build-step/validation-checks.ts:52-130`
- `src/daemon/repo-settings.ts:193-230`

### 4.3 `CommandProfile` — field-modify

It gains an optional testNaming, of the type RepositoryContents['languages'] with each language's id, source suffixes and test file patterns, set when the root is described by one or more languages, and an optional noCommandsReason, and its source of commands gains 'language-description'. Default commands come only from a root described by exactly one language. The rule that commands are empty exactly when the source is 'none' is kept. Where noCommandsReason is present the gate's note gives it in place of the fixed hint about a project that is not Node, and the prompts name the description's commands where they are the source.

**Call sites:**
- `src/daemon/steps/build-step/validation-checks.ts:52-130`
- `src/daemon/steps/build-step/validation-checks.ts:320-362`
- `src/daemon/steps/build-step/validation-checks.ts:828-834`

### 4.4 `which files are a build's tests` — invariant-change

Today a build's test files are .test.ts files unless a non-Node project's repo setting states its commands. Where the profile carries testNaming, a file ending in a source suffix of one of its languages is a test exactly when it matches that language's test file patterns, either language's when two share the suffix. Every other file is judged as today, the own-test-files answer included, which itself does not change. The same split applies everywhere the question is asked: the touched test files of a trivial build, the files a mapped or stored case may name, and the wording of the prompts and mapping guidance. Without testNaming every answer is today's.

**Call sites:**
- `src/daemon/steps/build-step/validation-checks.ts:483-545`
- `src/daemon/steps/build-step/render.ts:188-210`
- `src/daemon/steps/build-step/test-mapping.ts:75-170`
- `src/daemon/steps/build-step/phases/validate.ts:271-287`

### 4.5 `command profile resolution` — invariant-change

resolveCommandProfile becomes asynchronous because claiming is, and the two phases await it once at their entry and pass its profile to every renderer, check plan and mapping call. commandProfileOf, commandSettingError, and the check plans' and renderers' default stay synchronous, so their other callers and the existing tests are unaffected. The present project type detection is unchanged.

**Call sites:**
- `src/daemon/steps/build-step/validation-checks.ts:888-910`
- `src/daemon/steps/build-step/validation-checks.ts:483-545`
- `src/daemon/steps/build-step/render.ts:258-276`
- `src/daemon/steps/build-step/phases/implement.ts:58`
- `src/daemon/steps/build-step/phases/implement.ts:103`
- `src/daemon/steps/build-step/phases/validate.ts:223`
- `src/daemon/steps/build-step/phases/validate.ts:243-247`
- `src/daemon/steps/build-step/phases/validate.ts:384-389`
- `src/daemon/steps/build-step/__tests__/validation-checks.test.ts:1044-1048`

### 4.6 `build setup shown in repository settings` — field-modify

buildSetupFor becomes asynchronous. For a repository whose root is described, the setup reports source 'language-description' and offers no typical commands, and adding the repository stores no defaults over it. Otherwise it is as today.

**Call sites:**
- `src/daemon/repo-settings.ts:193-230`
- `src/daemon/repo-settings.ts:435`

### 4.7 `package tool detection` — invariant-change

Files a registered language claims are decided by the claiming descriptions before any precedence; the fixed precedence applies to claimed files not at all when a claiming kind is a manager name, and otherwise only to the unclaimed ones. Newly described languages get no package commands.

**Call sites:**
- `src/daemon/tools/builtins/pkg/index.ts:41-52`
- `src/daemon/tools/builtins/pkg/index.ts:57-88`

### 4.8 `analyzer test-file rule` — invariant-change

Today two fixed patterns judge every file. A project directory is one that holds a claimed project or a root marker of the build gate's present rule, and a file's project directory is the nearest such at or above it. A file of a described language whose project directory is a described one holding that language is judged by that language's patterns instead, so the analyzer and the build gate agree; every other file keeps the two patterns.

**Call sites:**
- `src/analyze/explore/test-locate.ts:47-48`
- `src/analyze/explore/test-locate.ts:73-120`

## 5. Diagrams

- [Component dependencies](./component-dependency.html)

## 6. Interaction with shared contracts

| Contract | Role | How |
| :--- | :--- | :--- |
| `sc10` | implements | Implements the query and its factory, and switches the build gate, the package tool and the analyzer to it under the described directory rule. |
| `sc1` | consumes | Reads descriptors through the shipped registry: claim rules, project kinds, source suffixes, test file patterns, commands and result format. |
| `sc5` | consumes | Calls claim with the 'gitignore' rules and the refusing tooling provider; reads projects and logs the ledger's gaps. |

## 7. Error paths

**Error cases**

- **Claiming meets gaps: an unreadable folder, a directory that is not a git working tree, or a git query that fails.** (recoverable)
  - Detection: The ledger claim returns holds walk-incomplete entries.
  - Response: The query answers with what was claimed and logs the gaps; a tool that finds nothing claimed keeps today's behaviour.
  - User impact: A tool never fails because part of a tree could not be read.
- **The directory asked about is missing or unreadable.** (recoverable)
  - Detection: Claim answers no projects with an entry for the root.
  - Response: An empty answer; each tool behaves as today and reports its own errors.
  - User impact: No new failure appears.
- **Claim or the query throws unexpectedly.** (recoverable)
  - Detection: Each tool calls the query inside a guard.
  - Response: The tool logs it and uses today's rules; the build gate's profile is today's.
  - User impact: A fault in the shared core cannot block the build gate, the package tool or the analyzer.
- **A repository command setting is invalid or unreadable.** (recoverable)
  - Detection: The existing setting reader raises its error before the profile is built.
  - Response: The same BuildStepError as today, from the profile resolution and from the synchronous setting check.
  - User impact: The user fixes the setting as before.
- **A described root has no commands: one command is undeclared, or two languages claim it.** (recoverable)
  - Detection: Resolution reads the claiming descriptions and finds no single pair of commands.
  - Response: A profile with source 'none', noCommandsReason and the claiming languages' test naming; the gate runs nothing and its note gives that reason.
  - User impact: The builder learns what is missing instead of being told the project is not a Node one.
- **A language's test file pattern throws while judging a path.** (recoverable)
  - Detection: Matching runs inside a guard that catches the throw; the patterns were compiled once at registration to check them.
  - Response: The file is judged by today's rule and the failure is logged with the language.
  - User impact: A pattern that fails on a path cannot fail an analysis or a build check.

**Edge cases**

| Input | Expected |
| :--- | :--- |
| No language registered. | The query answers empty without reading, and all three tools behave exactly as today. |
| A repository with only a package.json, with a newly described language registered that claims nothing there. | All three tools behave as today. |
| A root holding go.mod and package.json with a Go language registered. | The root is not described, because package.json is claimed by nobody: the build gate, settings and analyzer keep today's behaviour there. |
| A described Go root with a repository command setting and the exit-code format. | The setting's commands are used, the description's test patterns decide which .go files are tests, and the mapping guidance gives the file-by-exit-code rule. |
| A described root without a setting whose language states the exit-code format. | Source 'language-description', the same file-by-exit-code rule, and a case may name a tracked source file of the language matching its patterns. |
| A described language that declares a typecheck command and no test command. | No default commands, source 'none', with a reason naming the missing test command; its source files are still judged by its patterns. |
| Two described languages claiming one described root. | No default commands; the reason names both; each language's source files are judged by its own patterns, in the build gate as in the analyzer, and other files by today's rule. |
| Two described languages that declare the same source suffix claiming one root. | A file with that suffix is a test when it matches either language's patterns. |
| A mapped case naming a .go file in a described Go root that matches none of the Go patterns. | A mapping fault naming the language. |
| A mapped case naming a .test.ts file in a described Go root. | Judged as today, because its suffix is not one of the Go suffixes. |
| A stored case written before the language was registered, naming a file with its suffix. | Kept only if the file matches the patterns now; otherwise dropped, so its test has nothing to run. |
| A trivial build in a described root. | A touched file with a described suffix is its test when it matches that language's patterns; other touched files are judged as today. |
| A renderer or check plan called without a profile, as existing tests do. | Today's profile, synchronously. |
| A test-like file name of a described language outside any of its test patterns, such as a helper under a tests folder. | The build gate and the analyzer both count it as not a test. |
| A file with a described suffix whose project directory holds no project of that language. | The analyzer judges it by today's patterns. |
| A described project nested inside an undescribed one, and the reverse. | In the analyzer each file follows its project directory: described there, the description; otherwise today's rules. The build gate asks about the root only and judges by the root's description. |
| The package tool in a directory where a described language claims Cargo-named files beside an unclaimed yarn.lock. | The claiming project kinds decide when one of them is a manager name; when none is, today's precedence over the unclaimed files answers yarn. |
| The package tool in a directory where a described language claims the only files it looks for, under kinds that are no manager names. | Nothing is detected, and the failure names the language and kinds. |
| A project in a folder the .gitignore rules skip with nothing committed. | Not claimed by the query, as the audit of a snapshot would not hold it either. |
| An uncommitted new project in an unignored folder. | The tools see it; a review sees it only when its files are named. |

**Invariants to preserve**

- For npm, the pip family and cargo, which have no registered language, the build gate's type, commands and test naming are those of today. [[c1]]
- Commands are empty exactly when the source is 'none'. [[c1]]
- The setting error check stays synchronous and gives the same error. [[c1]]
- A phase resolves its profile once and passes it on, and a caller giving no profile to a renderer or check plan gets today's, synchronously. [[c2]]
- A file no described suffix covers is judged as today by the mapping check, the stored mapping and the trivial build. [[c2]]
- The package tool's lockfile precedence and the settings screen's build setup answers are unchanged for undescribed repositories. [[c3]]
- The analyzer's two patterns still judge every file no description decides. [[c4]]

## 8. Test strategy

**Test framework:** `node:test`

**Test levels**

- **unit** — The contents query, the described directory rule and each tool's switch, with fake languages registered.
  - Subjects: `The query answers empty without reading when nothing is registered, calls claim with the 'gitignore' rules and the refusing provider, filters by scope and sorts independently of registration order`, `The described directory rule for a described root, a mixed root, and a root nobody claims`, `The command profile: setting wins; one described language with both commands; only one command gives 'none' with its reason; two languages give 'none' naming both and carry both languages' test naming; mixed and unclaimed roots equal today's profile; a throwing query equals today's`, `The gate's note gives the profile's reason when there are no commands, and today's hint otherwise`, `Test naming: a file with a described suffix is judged by its language's patterns and every other file as today, with two languages on one root and two sharing a suffix, in the trivial build's touched tests, the mapping check, the stored mapping and the guidance wording, and the exit-code rule applies for both sources (also the first Story's criterion that a description's test naming and commands are used by the build gate)`, `A .test.ts case in a described Go root is judged as today, and a .go file matching no Go pattern is a fault`, `Renderers and check plans called without a profile give today's, the setting error check stays synchronous, and the existing render and validation tests pass unchanged`, `Both phases pass their resolved profile to every renderer, check plan and mapping call`, `Package tool detection: claimed files deciding with one manager name, several, none with precedence over the unclaimed files only, no claimed file, an explicit manager, and the failure text naming language and kind`, `The analyzer's judging by a file's project directory, including nesting both ways, a shared suffix and a throwing pattern (also the first Story's criterion for the analyzer)`, `The asynchronous repository settings build setup for described and undescribed roots, and that no defaults are stored over a described one`
  - Fixtures: `Fake language units with suffixes, test patterns, commands and project kinds, two of them sharing a suffix`, `Temporary git repositories with .gitignore files`
- **integration** — The four tools agree on one repository, and nothing changes for undescribed ones.
  - Subjects: `On a repository of a fake language, the query's projects equal the projects a gather reports, and the build gate, package tool and analyzer give answers matching its description, its test naming and commands included`, `On a root holding two fake languages, the build gate and the analyzer give the same test or not-test answer for each of their source files`, `A build of a fake language's repository validates a case in a test file named only by the description's pattern, from the implement prompt to the test record`, `A fake language added by registering its description only, with no other change, is seen by all of them`, `With the shipped, empty registry, the existing build gate, package tool, analyzer and repository settings tests pass unchanged apart from awaiting the build setup`, `On npm, pip-family and cargo fixtures with a fake language registered, each tool's output equals its output with an empty registry`
  - Fixtures: `A multi-project repository holding a fake language beside npm, pip and cargo projects, and a root holding two fake languages`
- **contract** — The query matches sc10 and stays the only reading of described languages.
  - Subjects: `The exported types match the sc10 sketch`, `The build gate, package tool, analyzer and settings reach described languages only through the query: a replaced query changes all of them`

**Acceptance mapping**

| Criterion | Proving tests |
| :--- | :--- |
| `ac22` | `On a repository of a fake language, the query's projects equal the projects a gather reports, and the build gate, package tool and analyzer give answers matching its description, its test naming and commands included`, `On a root holding two fake languages, the build gate and the analyzer give the same test or not-test answer for each of their source files`, `Test naming: a file with a described suffix is judged by its language's patterns and every other file as today, with two languages on one root and two sharing a suffix, in the trivial build's touched tests, the mapping check, the stored mapping and the guidance wording, and the exit-code rule applies for both sources (also the first Story's criterion that a description's test naming and commands are used by the build gate)`, `The analyzer's judging by a file's project directory, including nesting both ways, a shared suffix and a throwing pattern (also the first Story's criterion for the analyzer)`, `The build gate, package tool, analyzer and settings reach described languages only through the query: a replaced query changes all of them` |
| `ac23` | `With the shipped, empty registry, the existing build gate, package tool, analyzer and repository settings tests pass unchanged apart from awaiting the build setup`, `On npm, pip-family and cargo fixtures with a fake language registered, each tool's output equals its output with an empty registry`, `Renderers and check plans called without a profile give today's, the setting error check stays synchronous, and the existing render and validation tests pass unchanged` |
| `ac24` | `A fake language added by registering its description only, with no other change, is seen by all of them`, `A build of a fake language's repository validates a case in a test file named only by the description's pattern, from the implement prompt to the test record` |

## 9. Migration

**State before:** The build gate decides a repository's type from a fixed list of root files and takes its test naming and default commands from that type; the repository settings screen shows a build setup from the same detection through a synchronous function; the package tool guesses a manager from a fixed lockfile precedence over a closed list of names; and the analyzer judges every file as a test or not by two fixed patterns. None of them reads the shared language descriptions.

**State after:** All of them ask one repository contents query over the registered languages, answered by the same claiming the security review uses. Where a root is described, a file with a described source suffix is judged a test or not by its language's description in the build gate, and in the analyzer under a described project directory; everywhere else each tool behaves as before. With the shipped registry empty, no behaviour differs.

**Zero downtime:** yes — **Data rewrite:** no

**Steps**

1. Add the repository contents query, its factory, the described directory rule and the replaceable query over the shipped registry to the language-coverage module, with their unit tests. No tool uses them yet. — ↩ rollbackable
2. Make the phases' command profile resolution asynchronous, leaving the synchronous profile function, the setting error check and the defaults of renderers and check plans synchronous; the existing build gate tests must pass unchanged. — ↩ rollbackable
3. Add the optional test naming and reason for no commands to the command profile and the new source of commands; apply the described directory rule in profile resolution and handle the split by source suffix and the source in the touched tests, the mapping checks, the mapping guidance, the gate's note and the prompts. — ↩ rollbackable
4. Make the repository settings build setup asynchronous and switch it to the same rule, offering no typical commands and storing no defaults for a described root. — ↩ rollbackable
5. Switch package manager detection to let claiming descriptions decide the files they claim before any precedence, and name the claimed language when nothing is detected. — ↩ rollbackable
6. Switch the analyzer's test locating to the described patterns for files of a described language under a described project directory. — ↩ rollbackable
7. Run the unchanged behaviour checks with the empty shipped registry and the agreement checks with fake languages registered. — ↩ rollbackable

**Backward compat:** The phase-level profile resolution of the build step and the settings build setup become asynchronous; their callers, the two phases and the settings read, are changed with them. The synchronous profile function, the setting error check, the renderers and check plans keep their signatures and defaults. The command profile gains only optional fields and one more source of commands, and the two mapping functions gain an optional parameter, so existing callers are unaffected. The build setup the settings screen receives can carry the new source only for a described root, which cannot occur while no language is registered; the two editor plugins show the source as text they receive. The package tool's input and output shapes and the analyzer's output shape are unchanged. No stored settings are read differently or rewritten.

## 10. Alternatives considered

### 10.1 a1: Answer from gathering's claim, and switch a tool only where a described language claims what it asks about — **CHOSEN**

One query over claim with ignore rules; each tool consults it and otherwise behaves as today.

contentsOf calls gathering's claim over the live repository with ignore rules and gives the claimed projects, each claiming language's source suffixes and test file patterns, and its commands per directory. The build gate uses the answer when described languages account for every root marker it sees, judging each file of a described source suffix by that language's patterns; the package tool uses it when they claim the files it would judge; the analyzer decides files of a described source suffix by that language's patterns under a described project. Everything else keeps today's rules. With no language registered the answer is empty.

### 10.2 a2: Give the query its own light scanner of the root

contentsOf matches claim rules against directory entries itself, without gathering.

contentsOf lists the directory, or walks it, and applies the claim rules itself, staying synchronous for root-only questions so the build gate's functions need not change. Each tool consults it as in the first shape.

**Rejected because:** A light scanner would be a second implementation of claiming that can answer differently from gathering's about the same repository, against ac22, k5 and the gathering contract, which gives this query claiming only.

### 10.3 a3: Merge described markers into each tool's own tables

At start-up each tool adds the registered languages' claim names and test patterns to its existing tables.

The build gate appends described markers and commands to its project table, the package tool to its precedence list and the analyzer to its patterns, so each keeps its own code paths. contentsOf is a thin listing of the registry.

**Rejected because:** Merging markers into each tool's own tables keeps each tool claiming and ordering its own way, so one description could get different answers, against ac22, k5, sc5 and sc10.

## 11. References

- **[[c1]]** `code` `src/daemon/steps/build-step/validation-checks.ts:59-60` — "are empty when `commandsSource` is 'none': the gate then has nothing to run."
- **[[c2]]** `code` `src/daemon/steps/build-step/validation-checks.ts:487` — "profile: CommandProfile = commandProfileOf(repoPath),"
- **[[c3]]** `code` `src/daemon/tools/builtins/pkg/index.ts:57` — "/** Walk lockfile precedence to guess which manager runs this project. */"
- **[[c4]]** `code` `src/analyze/explore/test-locate.ts:48` — "const TEST_STEM_RX = /^(test_|spec_)|(_test|_spec)$/i;"
- **[[c5]]** `doc` `docs/plans/language-coverage-decisions.md:86-87` — "The repository contents query keeps its full walk. Newly described languages get no"
- **[[c6]]** `prior-artifact` `.insrc/artifacts/LLD-56dbacf7c5b20de4-s7.json`
- **[[c7]]** `code` `src/daemon/repo-settings.ts:193` — "export function buildSetupFor(repoPath: string, entry: RepoConfigEntry | undefined): BuildSetup {"
- **[[c8]]** `code` `src/daemon/steps/build-step/validation-checks.ts:906` — "export function commandSettingError(phase: 'implement' | 'validate', repoPath: string, configPath?: string): BuildStepError | undefined {"

## Citations

- **[[c1]]** `code` `src/daemon/steps/build-step/validation-checks.ts:59-60` — "are empty when `commandsSource` is 'none': the gate then has nothing to run."
- **[[c2]]** `code` `src/daemon/steps/build-step/validation-checks.ts:487` — "profile: CommandProfile = commandProfileOf(repoPath),"
- **[[c3]]** `code` `src/daemon/tools/builtins/pkg/index.ts:57` — "/** Walk lockfile precedence to guess which manager runs this project. */"
- **[[c4]]** `code` `src/analyze/explore/test-locate.ts:48` — "const TEST_STEM_RX = /^(test_|spec_)|(_test|_spec)$/i;"
- **[[c5]]** `doc` `docs/plans/language-coverage-decisions.md:86-87` — "The repository contents query keeps its full walk. Newly described languages get no"
- **[[c6]]** `prior-artifact` `.insrc/artifacts/LLD-56dbacf7c5b20de4-s7.json`
- **[[c7]]** `code` `src/daemon/repo-settings.ts:193` — "export function buildSetupFor(repoPath: string, entry: RepoConfigEntry | undefined): BuildSetup {"
- **[[c8]]** `code` `src/daemon/steps/build-step/validation-checks.ts:906` — "export function commandSettingError(phase: 'implement' | 'validate', repoPath: string, configPath?: string): BuildStepError | undefined {"
