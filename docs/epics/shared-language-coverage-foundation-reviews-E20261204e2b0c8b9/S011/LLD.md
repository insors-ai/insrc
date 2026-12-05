<!-- insrc:artifact LLD-e2b0c8b9b30b6a93-s11 -->

# LLD: STORY-e2b0c8b9b30b6a93-s11 — Say 'not checked' when a language's tools have moved on

## Summary

**Epic:** `shared-language-coverage-foundation-reviews`
**HLD base run:** `wf-1796377855989-yy439x`
**HLD effective hash:** `179de4e7ccb6...`

Each language states which lockfile and manifest format versions it can read, which file names look like its lockfiles, and which typecheck and test commands go with which versions of its tool. A project with an unlisted file version or an unread lookalike lockfile is reported as not checked, and no reader or project tool runs for it. The build gate asks the installed tool its version before using a language's default commands, and uses none for a version the language does not list.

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

**Stories covered:** `s1`

Only s1 is built: a new module under src/workflow/language-coverage plus a type declaration in src/types/semver.d.ts, with nothing outside importing it and no language unit shipped. Against Story s11: (1) the built language description has no place to list readable file format versions (ac1, ac2), default commands per tool version, or how to ask a tool its version (ac3, ac4); it holds one typecheck and one test command or null. Adding these changes the built contract, its registration check, its frozen-copy field list and their tests. (2) The registration check accepts description schema version 1 only; since no unit is shipped, changing the shape breaks no registered unit, only s1's test units. (3) The built marker catalogue matches known names only and has no notion of a name that looks like a lockfile (ac7). (4) The built coverage entry has a closed set of causes; none is named for an unreadable format version or an unfamiliar lockfile name, so s11 either reuses an existing cause or changes that set. (5) s1 reduces nothing s11 needs: it never reads a file's format version, never runs a tool and never chooses build commands. The build gate (ac3 to ac6) and the gathering of a repository (ac1, ac2, ac7) are designed in s7 and s2 and are not built.

**Sources:**
- .insrc/artifacts/BUILD-e2b0c8b9b30b6a93-s1.json
- src/workflow/language-coverage/unit.ts
- src/workflow/language-coverage/registry.ts
- src/workflow/language-coverage/descriptor-check.ts
- src/workflow/language-coverage/marker-catalogue.ts
- src/workflow/language-coverage/coverage.ts
- docs/epics/shared-language-coverage-foundation-reviews-E20261204e2b0c8b9/S001/TESTS.md

## 2. HLD context

> See **HLD-e2b0c8b9b30b6a93** § 2. Framework summary

**Rollout phase:** <not in any phase>

**Adjacent scope (owned by other stories — do NOT implement here):**
- `s1`: The description schema and its checker, the registry's storage and refusal messages, the shipped list of units, the schema-version rule, the default tooling provider that refuses everything, the semver, Go module and custom orderings, the contents and versioning of the marker catalogue, and the draft Gradle and Go units used in tests. — owns `sc1`, `sc2`, `sc3`, `sc4`
- `s2`: How the walk visits a root, how the .gitignore and committed-file rules and the link rules are applied and recorded, how claims are attributed and source files left out of the unclaimed list, how a hook is guarded, abandoned and cancelled, and whether the indexer's existing file filter can be reused for the ignore rule without its extra sources and exclusions. — owns `sc5`
- `s3`: The rules that put each entry under exactly one heading, heading wording, the per-host tally, the naming of skipped content, the all-audited line, the rendered text and its escaping. — owns `sc6`
- `s4`: Which causes stop and which are limits, the wording of what is missing, how the required-coverage setting is stored, validated and read, and the Review settings group with its rows in the terminal interface, the VS Code panel and the JetBrains section. — owns `sc7`
- `s5`: The advisory service and batching, the provenance-to-outcome rules including private name patterns and how an undeclared registry is explained, how the mirror and pattern settings are stored and read, matching a version against a range with the unit's comparer, retry, timeout and cancellation. — owns `sc8`
- `s6`: The permission setting and its default, the private copy and its record of copied bytes, the Linux sandbox, the macOS sandbox, the Windows Subsystem for Linux 2 protections, the hiding of home folders, other disks and shares, the recorded list of proven platforms, cancellation and the guidance for enabling permission. — owns `sc9`
- `s7`: How the build gate, the package tool and the analyzer are switched to the contents query for described languages while keeping their present paths for npm, pip-family and cargo, and the tests that pin those paths. — owns `sc10`
- `s10`: How the commit's objects are written without a checkout, how links, submodules and large-file pointers are materialised or recorded as unavailable, how the named files are checked and copied, how left-out content is listed, where the folder lives and how abandoned ones are removed; changing the review rounds and report to run on the snapshot, state its scope and take receipt identity from it; the translation of the analyze tools' paths in the read-only session and the confirmation of findings against snapshot files; keeping the freshness pause for the named files; and removing the live-checkout identity re-verification from the rounds. — owns `sc13`
- `s9`: The order of the audit; how each advisory outcome and each left-out path becomes a ledger entry; changing the review rounds and report to take a complete audit where they take the previous collector's evidence; the stopped response and its record; cancellation through the step; and removing the handler's call to the previous collector, with no flag. The previous collector stays in the repository unused by the review. — owns `sc11`
- `s8`: The case list and fixture layout with its required cases, how a missing tool or service makes a case skipped, the rule that completeness needs every case passed, the stand-in advisory transport, and the report language epics attach to their approvals. — owns `sc12`

## 3. Contract details

**Surface level:** internal-shared

### 3.1 `LanguageHooks`

```typescript
interface LanguageHooks { statedFormat?(path: string, text: string): Promise<FormatStatement>; readGraph?(project: ClaimedProject, files: RepositoryFiles): Promise<GraphOutcome>; resolveWithTooling?(project: ClaimedProject, session: ToolingSession): Promise<GraphOutcome>; compareVersions?(a: string, b: string): VersionOrder }
```

**Parameters:**
- `path: string` — The claimed file's repository-relative path, so the language knows which of its formats it is reading.
- `text: string` — The file's content as text.

**Returns:** `Promise<FormatStatement>` — statedFormat answers the format version the file states, that it states none, or that the language cannot tell, with why.

**Errors:**
- `Error` when A throw, an overrun or a malformed answer is treated as any failed hook: the project is recorded as failed and nothing else runs for it.

**Preconditions:**
- A claim rule of an auditable project kind that lists format versions put the file in the project.

**Postconditions:**
- The version is the string the language compares with its own list; the shared framework compares it for exact equality.
- A unit with any claim rule listing format versions has this hook, or registration refuses it.
- The other three hooks are as built.

### 3.2 `resolveCommandProfile`

```typescript
resolveCommandProfile(phase: 'implement' | 'validate', repoPath: string, configPath?: string, ask?: VersionAsker): Promise<{ readonly ok: true; readonly profile: CommandProfile } | { readonly ok: false; readonly error: BuildStepError }>
```

**Parameters:**
- `phase: 'implement' | 'validate'` — The build phase, as today.
- `repoPath: string` — The repository; the version is asked with it as the working directory.
- `configPath: string` _(optional)_ — The settings file, as today.
- `ask: VersionAsker` _(optional)_ — How the version query is run; the default runs the program the way the gate runs its commands, and tests replace it.

**Returns:** `Promise<{ readonly ok: true; readonly profile: CommandProfile } | { readonly ok: false; readonly error: BuildStepError }>` — The profile the phase is gated by, with default commands chosen for the installed tool's version.

**Errors:**
- `BuildStepError` when An invalid or unreadable command setting, as today.

**Preconditions:**
- The resolution designed by Story s7 is in place: a described root and its commands records come from the contents query.

**Postconditions:**
- A repository command setting wins and no tool is asked.
- A root that is not described, or is described by two or more languages, is answered as Story s7 designs and no tool is asked.
- A root described by exactly one language with tool defaults and no setting runs that language's version query once, in the repository, with a fixed limit of two minutes.
- The first listed entry whose pattern matches the whole captured version gives the commands, with source 'language-description'; if it states only one of the two commands the source is 'none'.
- A program that cannot be started, exits with an error, overruns the limit or prints no version the pattern captures, and a version no entry matches, all give source 'none', and noCommandsReason names the program, what happened and that the commands can be set for the repository.
- A language with no tool defaults gives source 'none' without asking anything.

## 4. Data model changes

### 4.1 `ClaimRule` — field-add

formatVersions: readonly string[] | null, required. A list, never empty, holds the format versions the language reads for that file name in that project kind. Null says the shared framework asks nothing about the file's version; the reader alone must refuse what it does not understand.

**Call sites:**
- `src/workflow/language-coverage/unit.ts:17-21`
- `src/workflow/language-coverage/descriptor-check.ts`
- `src/workflow/language-coverage/registry.ts:21-26`

### 4.2 `LanguageDescriptor` — field-modify

typecheckCommand and testCommand are removed. toolDefaults: ToolDefaults | null replaces them: a version query (program, arguments and a regular expression with exactly one capture for the version, tried on standard output and then standard error) and a non-empty list of entries, each a regular expression the whole captured version must match with its typecheck command or null and its test command or null. Each language decides how finely its entries match. lockfileLookalikes: readonly string[], required and possibly empty, holds regular-expression sources matched against a file's name. resultFormat stays one per language. The description schema version stays 1 because no unit is shipped.

```
- readonly typecheckCommand: readonly string[] | null
- readonly testCommand: readonly string[] | null
+ readonly toolDefaults: { readonly versionQuery: { readonly program: string; readonly args: readonly string[]; readonly versionPattern: string }; readonly versions: readonly { readonly versionMatch: string; readonly typecheckCommand: readonly string[] | null; readonly testCommand: readonly string[] | null }[] } | null
+ readonly lockfileLookalikes: readonly string[]
```

**Call sites:**
- `src/workflow/language-coverage/unit.ts:32-48`
- `src/workflow/language-coverage/registry.ts:21-26`
- `src/workflow/language-coverage/descriptor-check.ts`

### 4.3 `gathering of a claimed project` — invariant-change

Applies to the gathering Story s2 designs, for projects of auditable kinds. Lookalike names: a walked file or link lying directly in the project's directory, whose name matches one of the claiming language's lockfileLookalikes, matches no registered unit's claim rule and no catalogue marker, and ends with no registered source suffix, gives the project an entry with state 'not-checked', cause 'graph-not-established', subject the project kind, naming the file; claim and gather both report it. File versions: gather alone calls statedFormat for each claimed file whose rule lists versions, before any reader or tooling session. A version not in the list, or an answer that the language cannot tell, gives the same state and cause, naming the file and the version stated. A file that states none goes to the reader. A project with either entry has no hook run beyond statedFormat, no tooling session and no graph. When the reader answers that the graph is not established, the entry also names the project's claimed files.

**Call sites:**
- `src/workflow/language-coverage/coverage.ts`

### 4.4 `RepositoryContents` — field-modify

Each commands record Story s7 designs carries languageId, directory, resultFormat and the language's toolDefaults in place of resolved typecheck and test commands. The contents query asks no tool; only the build gate resolves a record into commands. The analyzer, the package tool and the repository settings screen ask no version.

**Call sites:**
- `src/daemon/steps/build-step/validation-checks.ts:894-903`
- `src/daemon/repo-settings.ts`

## 5. Diagrams

- [ER model](./er-model.html)

## 6. Interaction with shared contracts

| Contract | Role | How |
| :--- | :--- | :--- |
| `sc1` | consumes | Changes the description and hook types Story s1 built, their registration check and their field list: ClaimRule.formatVersions, LanguageDescriptor.toolDefaults and lockfileLookalikes in, typecheckCommand and testCommand out, and the statedFormat hook. |
| `sc2` | consumes | Uses the existing state 'not-checked' with the existing cause 'graph-not-established' and a project kind as subject. No state, cause or field is added, so the stop rule and the report treat these entries as they do any gap. |
| `sc4` | consumes | Reads the catalogue to leave a marked name alone. The catalogue is unchanged. |
| `sc5` | consumes | Adds two checks to the gathering Story s2 designs without changing its types. The checks run under that Story's hook guard. |
| `sc10` | consumes | Changes what each commands record holds and has the build gate choose commands from it after asking the tool its version. |

## 7. Error paths

**Error cases**

- **A claimed file states a format version its language does not list.** (recoverable)
  - Detection: The shared gathering compares the version statedFormat answers with the list on the claim rule that put the file in the project.
  - Response: The project gets an entry with state 'not-checked' and cause 'graph-not-established' naming the file, the version it states and the versions the language reads; no reader and no tooling session run for it.
  - User impact: The project is a named gap and is never reported clean until the language support lists the version.
- **A language cannot tell what version a claimed file states.** (recoverable)
  - Detection: statedFormat answers that it cannot tell, with why.
  - Response: The same entry as an unlisted version, giving the file and the language's explanation.
  - User impact: The project is a named gap.
- **statedFormat throws, overruns its limit or answers something malformed, or the claimed file cannot be read for it.** (recoverable)
  - Detection: The hook guard that surrounds every hook run, and a shape check of the answer.
  - Response: State 'failed', cause 'unit-failed', naming the file; nothing else runs for the project and the language's run is recorded as failed.
  - User impact: The project is a named gap and the failure is visible.
- **A file that states no format version holds something the reader does not understand.** (recoverable)
  - Detection: The reader answers that the graph is not established.
  - Response: The entry gathering already records for such an answer, state 'unavailable' with cause 'graph-not-established' and the reader's reason, whose detail also lists the project's claimed files. This is the criterion's 'not checked': a gap that stops, never clean.
  - User impact: The report names the files and the reader's reason.
- **A lockfile under an unfamiliar name lies in a project's folder.** (recoverable)
  - Detection: A name in the project's directory matches one of its language's lockfileLookalikes and is neither claimed, marked by the catalogue nor a source file.
  - Response: State 'not-checked', cause 'graph-not-established', naming the file; no reader and no tooling session run for the project.
  - User impact: The project is not checked until the file is removed or the language support claims or stops matching it.
- **The version query cannot be started, exits with an error or overruns two minutes.** (recoverable)
  - Detection: The result of running the query in the repository.
  - Response: No default command: source 'none' with noCommandsReason naming the program, what happened and that the commands can be set for the repository.
  - User impact: The build gate runs nothing for that root and says why.
- **The query's output holds no version the pattern captures, or no entry matches the captured version.** (recoverable)
  - Detection: The capture is tried on standard output and then standard error, and each entry's pattern is tried against the whole capture.
  - Response: Source 'none' with noCommandsReason naming the program and the version found, or that none was found.
  - User impact: No command meant for another version is run; the user can set the commands for the repository.
- **A unit declares the new fields wrongly.** (recoverable)
  - Detection: The registration check: formatVersions absent, empty or holding an empty string; a list with no statedFormat hook; a pattern that does not compile; a version pattern without exactly one capture; an empty list of version entries; lockfileLookalikes or toolDefaults absent.
  - Response: The unit is refused and the refusal names each missing or inconsistent field.
  - User impact: A language author learns at registration what to fix.

**Edge cases**

| Input | Expected |
| :--- | :--- |
| One file name claimed by two project kinds with different version lists. | Each project is judged by the list of the rule that put the file in it. |
| A claimed file that states no format version under a rule that lists versions. | It goes to the reader, which refuses what it does not understand. |
| Versions '9' and '9.0' where only '9.0' is listed. | '9' is unlisted: file format versions are compared exactly. |
| A lookalike name in a folder below a project that holds no project itself. | No entry; the file is listed as unclaimed, as today. |
| A folder holding projects of two languages and a file only one language's patterns match. | Only that language's projects in the folder get the entry. |
| A lookalike name that another registered language claims, or that the catalogue marks. | No lookalike entry: the file is read or already reported. |
| A project kind that is not auditable. | No version or lookalike check; it is already reported as recognised but not audited. |
| A project with both a lookalike file and an unlisted version. | Both entries are recorded and no reader or tooling runs. |
| A tool that prints its version on standard error. | The version is captured from standard error when standard output gives none. |
| A listed version whose entry states only a typecheck command. | Source 'none', saying which command is missing. |
| A repository with a command setting and an unlisted tool version. | The setting's commands run and no tool is asked. |

**Invariants to preserve**

- A repository command setting wins over any default, and the synchronous profile of a setting or project type asks no tool. [[c2]]
- A root no registered language describes is gated exactly as before. [[c2]]
- The graph outcome and dependency model, and the ledger's states and causes, are unchanged. [[c1]]
- A unit is copied and checked from its declared fields at registration, so every new field is part of that list. [[c1]]
- The previous security audit's handling of npm lockfiles is not changed by this Story. [[c3]]

## 8. Test strategy

**Test framework:** `node:test run through tsx, in __tests__ folders beside the code`

**Test levels**

- **unit** — The registration check and field list for the new declarations.
  - Subjects: `Registration refuses each wrong declaration of formatVersions, statedFormat, toolDefaults and lockfileLookalikes, and names it`, `A registered unit keeps the new fields in its frozen copy`
  - Fixtures: `The draft Gradle and Go units of Story s1, extended with the new fields`
- **unit** — File version and lookalike checks in gathering.
  - Subjects: `An unlisted or untellable file version gives a not-checked entry naming file and version, and no reader or tooling session runs`, `A versionless file reaches the reader, and a refusal lists the claimed files`, `A failing statedFormat is recorded as a failed unit`, `A lookalike name in a project folder gives a not-checked entry from both claim and gather; claimed, marked, source and subfolder files do not`, `Each language's patterns apply only to its own projects`, `Claim runs no hook`
  - Fixtures: `Temporary repositories with fake language units whose hooks record their calls`, `A stand-in tooling provider that records session requests`
- **unit** — Command choice by tool version in the build gate.
  - Subjects: `A listed version gives that entry's commands, the first matching entry winning`, `The query runs once with the repository as working directory`, `An unlisted version, a missing program, a failing exit, an overrun, an uncaptured version and a half-stated entry each give no commands and a reason`, `A version on standard error is captured`, `A repository setting, an undescribed root, two languages and null tool defaults ask nothing`
  - Fixtures: `A stand-in version asker that records its calls`, `A contents query over a test registry`
- **integration** — The whole path with a real program and across the framework.
  - Subjects: `Both build phases gate a described temporary repository with commands chosen from a real script that prints a version`, `The contents query, the analyzer's test lookup, the package tool and the settings read over a described repository start no version query`, `A ledger from a repository with an unlisted version or a lookalike file stops and renders as a gap, never as all audited`
  - Fixtures: `A temporary repository holding an executable script that prints a version and records each run`

**Acceptance mapping**

| Criterion | Proving tests |
| :--- | :--- |
| `ac1` | `An unlisted or untellable file version gives a not-checked entry naming file and version, and no reader or tooling session runs`, `A ledger from a repository with an unlisted version or a lookalike file stops and renders as a gap, never as all audited` |
| `ac2` | `A versionless file reaches the reader, and a refusal lists the claimed files` |
| `ac3` | `A listed version gives that entry's commands, the first matching entry winning`, `The query runs once with the repository as working directory`, `Both build phases gate a described temporary repository with commands chosen from a real script that prints a version` |
| `ac4` | `An unlisted version, a missing program, a failing exit, an overrun, an uncaptured version and a half-stated entry each give no commands and a reason` |
| `ac5` | `A repository setting, an undescribed root, two languages and null tool defaults ask nothing` |
| `ac6` | `The contents query, the analyzer's test lookup, the package tool and the settings read over a described repository start no version query`, `Claim runs no hook` |
| `ac7` | `A lookalike name in a project folder gives a not-checked entry from both claim and gather; claimed, marked, source and subfolder files do not`, `A ledger from a repository with an unlisted version or a lookalike file stops and renders as a gap, never as all audited` |

## 9. Migration

**State before:** The built description holds one typecheck and one test command or null, no file format versions and no lookalike names, and no unit is shipped (`src/workflow/language-coverage/unit.ts:32-48`, `src/workflow/language-coverage/registry.ts:19`). The build gate takes a repository setting or the project type's default and asks no tool its version (`src/daemon/steps/build-step/validation-checks.ts:894-903`). Gathering and the described-language command path are designed in Stories s2 and s7 and not yet built.

**State after:** The description states readable file versions, lookalike names and commands per tool version; gathering reports a project with an unlisted file version or a lookalike lockfile as not checked; and the build gate chooses a described language's default commands only after asking the installed tool its version.

**Zero downtime:** yes — **Data rewrite:** no

**Steps**

1. Build this Story after Stories s2 and s7, whose gathering and command resolution it changes, and before Story s8, so the shared acceptance suite is written against the final description. — ↩ rollbackable
2. Add the new declarations and the statedFormat hook to the description types, the registration check and the copied field list, remove the single command pair, and give the test units the new fields. — ↩ rollbackable
3. Add the lookalike check to claiming and the file version check to gathering, before any reader or tooling session. — ↩ rollbackable
4. Change the commands record of the contents query to carry the tool defaults and have the build gate's command resolution ask the version. — ↩ rollbackable

**Backward compat:** No language unit is shipped and no stored data holds a description, so nothing registered or saved has to change. Repositories no language describes are claimed and gated exactly as before. resolveCommandProfile gains one optional parameter. Reverting the build restores the previous types.

## 10. Alternatives considered

### 10.1 a1: The graph reader reports versions, the framework compares

Claim rules list readable format versions; each graph outcome says what version every file it read states, and the gatherer refuses the project when one is not listed.

The language description gains, on each claim rule, the format versions it can read (or a statement that the file states none), and a list of default command pairs per tool version with the program, arguments and pattern used to ask the version, in place of the single command pair. The graph outcome a hook returns gains one statement per claimed file: its path and the version it states, or that it states none. The shared gathering compares each statement with the rule's list and treats the project as not checked, naming the file and version, when a version is unlisted or a claimed file has no statement. A reader that does not understand a versionless file returns an outcome that is not established, naming the file. The build command profile asks the version in the repository when no repository setting exists and picks the listed pair or none. The marker catalogue gains one rule for names that look like lockfiles, and gathering marks a project holding such an unread, unlisted file as not checked.

**Rejected because:** An unlisted version is only learned from a reader that has already run: a refused or failed tooling run, or a format the reader cannot open, leaves the version unnamed, and tooling runs for files the language cannot read.

### 10.2 a2: A separate version hook, checked before any reader runs — **CHOSEN**

Claim rules list readable format versions; a new unit hook states a file's version, and the gatherer compares it before running any graph reader or project tooling.

The language description gains, on each claim rule, the format versions it can read (or a statement that the file states none), and a list of default command pairs per tool version with the program, arguments and pattern used to ask the version, in place of the single command pair. A language unit gains one hook that is given a claimed file's text and answers the version it states, that it states none, or that it cannot tell. Registration requires the hook when any rule lists versions. The shared gathering runs it under the existing hook guard for every claimed file of an auditable project before the graph reader or tooling session; an unlisted version or an answer of cannot tell leaves the project not checked, naming the file and version, and nothing else runs for it. A reader that does not understand a versionless file returns an outcome that is not established, naming the file. The build command profile asks the version in the repository when no repository setting exists and picks the listed pair or none. The marker catalogue gains one rule for names that look like lockfiles, and gathering marks a project holding such an unread, unlisted file as not checked.

### 10.3 a3: The description says where the version is written

Claim rules declare both the readable versions and where each file states its version, and the shared framework extracts and compares it with no language code.

The language description gains, on each claim rule, the readable format versions and a declared location of the version: a key path for a structured file or a pattern with one capture for a text file, or a statement that the file states none. It also gains default command pairs per tool version with the program, arguments and pattern used to ask the version, in place of the single command pair. The shared framework reads each claimed file of an auditable project, extracts the version from the declared location before any graph reader or tooling runs, and leaves the project not checked when the version is unlisted or cannot be found where declared. A reader that does not understand a versionless file returns an outcome that is not established, naming the file. The build command profile asks the version in the repository when no repository setting exists and picks the listed pair or none. The marker catalogue gains one rule for names that look like lockfiles, and gathering marks a project holding such an unread, unlisted file as not checked.

**Rejected because:** It relies on the shared framework reading several structured formats or on text patterns, which can miss or misread a version, and costs the most.

## 11. References

- **[[c1]]** `code` `src/workflow/language-coverage/unit.ts:32-48` — "The built language description (analyze bundle language-description)."
- **[[c2]]** `code` `src/daemon/steps/build-step/validation-checks.ts:894-903` — "How the build gate chooses commands (analyze bundle build-gate-commands)."
- **[[c3]]** `code` `src/workflow/security-review/audit-workspace.ts:287` — "The one place a lockfile format version is read today (analyze bundle lockfile-format-reading)."
- **[[c4]]** `doc` `docs/plans/language-coverage-decisions.md` — "Decisions 26 to 30, version drift."
- **[[c5]]** `prior-artifact` `HLD-e2b0c8b9b30b6a93`
- **[[c6]]** `prior-artifact` `LLD-e2b0c8b9b30b6a93-s2`
- **[[c7]]** `prior-artifact` `LLD-e2b0c8b9b30b6a93-s7`
- **[[c8]]** `stakeholder` `Decision 30 (2026-12-05): each language implementation decides which file names look like its lockfiles`
