<!-- insrc:artifact LLD-ceb5eb0d010941f0-s11 -->

# LLD: STORY-ceb5eb0d010941f0-s11 — The build gate, package tool and analyzer stop guessing

## Summary

**Epic:** `language-owned-coverage-foundation-reviews`
**HLD base run:** `wf-1796474811055-9c4l91`
**HLD effective hash:** `71d88bcb48bb...`
**Tracker:** [insors-ai/insrc#545](https://github.com/insors-ai/insrc/issues/545)

The build gate, package tool and analyzer ask the registered languages instead of guessing from root files. A command the user set runs as written; otherwise the gate reads the tool's version in the repository and runs that language's listed commands in the root project and in every project that owns a changed or test file, and a build that needs a language not yet set up asks once, fails saying why and is run again. The package tool runs the commands the languages list for their package managers, and keeps its own for five managers only for a caller that names one no language lists yet. There is no feature switch; the Story is built only after TypeScript support is fully built.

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

**Rollout phase:** Phase G: other tools stop guessing, after TypeScript
**Consumes:** `sc1` (Language unit and handlers), `sc2` (Coverage ledger vocabulary), `sc4` (Per-repository review settings), `sc5` (Tooling permission gate), `sc6` (Pattern settlement), `sc7` (Gathering and file accounting)

**Adjacent scope (owned by other stories — do NOT implement here):**
- `s1`: Reworking the existing module and its draft test units to the handler contract, including removal of the shared marker catalogue and any shared file-name rule; the description schema and its checker; the registry's refusal messages; the shipped list of units; the schema-version rule; the semver, Go module and custom orderings; how the review settings record is stored under the repository's own entry in the daemon's settings file, validated on read and written on the existing serialised writer queue with a new typed writer beside the flat key writer. — owns `sc1`, `sc2`, `sc3`, `sc4`
- `s2`: The private copy tooling runs in and its record of copied bytes, the Linux sandbox, the macOS sandbox, the Windows Subsystem for Linux 2 protections, the hiding of home folders, other disks and shares, the recorded list of proven platforms and how each platform is proven on a real machine before it is recorded, cancellation and the guidance for enabling permission. — owns `sc5`
- `s3`: Running machine tools from outside the repository and reading pinned versions; the model service behind PatternModel and which model role it uses; the check that each generated pattern is a valid, bounded pattern; the comparison of default and generated matches and the hold; when new patterns are generated; and the trial of generation against a real model that must succeed before generated patterns are relied on, with the design reworked if it fails. — owns `sc6`
- `s4`: How the walk visits a root; how the .gitignore and committed-file rules, the source-control folders, the per-project never-entered folders and the link rules are applied and recorded; how projects found only by generated patterns are settled before they are checked; how approved not-source patterns are matched; how a handler is guarded, bounded in time, abandoned and cancelled. — owns `sc7`
- `s5`: The rules that put each entry under exactly one heading, heading wording, the per-host tally, the naming of skipped content and generated patterns, the all-covered line, the rendered text and its escaping. — owns `sc8`
- `s6`: Which causes stop and which are declared limits, the wording of what is missing, and the Review settings surface in both IDE clients that shows permission, mirrors, private name patterns, approved not-source patterns and pending pattern approvals together, lets the user change them and ask for regeneration, and is the only way a person records an approval. — owns `sc9`
- `s7`: The advisory service and batching, the source-to-outcome rules including private name patterns and how an undeclared registry is explained, matching a version against a range with the language's comparer, retry, timeout and cancellation. — owns `sc10`
- `s8`: How the commit's objects are written without a checkout; how links, submodules and large-file pointers are materialised or recorded as unavailable; how named files are checked and copied; how left-out content is listed; where the folder lives and how abandoned ones are removed; keeping the registered repository's path on the copy so that repository's settings apply; keeping the freshness pause for named files; the translation of the analyze tools' paths and the confirmation of findings against the snapshot's files. — owns `sc11`
- `s9`: The order of the audit; how each advisory outcome and each left-out path becomes a ledger entry; changing the review rounds and report to run on the snapshot and take a complete audit; the failed answer and the record kept in the repository; cancellation through the step; and removing the handler's call to the previous collector, with no flag. The previous collector stays in the repository unused by the review. — owns `sc12`
- `s10`: The case list and example layout with its required cases, how a missing tool, model or service makes a case skipped, the rule that completeness needs every case passed, the check that no credential reaches a generation prompt, the stand-in advisory transport and the report language epics attach to their approvals. — owns `sc13`
- `s12`: Private implementation of s12: Security bootstrap on repository registration

## 2. Contract details

**Surface level:** internal

### 2.1 `resolveCommandProfile`

```typescript
resolveCommandProfile(phase: 'implement' | 'validate', repoPath: string, files: readonly string[], configPath?: string): Promise<{ readonly ok: true; readonly profiles: readonly CommandProfile[]; readonly notes: readonly string[] } | { readonly ok: false; readonly error: BuildStepError }>
```

**Parameters:**
- `phase: 'implement' | 'validate'` — The build phase, named in an error message.
- `repoPath: string` — The registered repository the build runs in.
- `files: readonly string[]` — The Story's changed files and named test files, which decide the nested projects to check; empty at implement.
- `configPath: string` _(optional)_ — Settings file override used by tests.

**Returns:** `Promise<{ ok: true; profiles; notes } | { ok: false; error }>` — The profiles the phase is gated and prompted by, resolved once at phase entry, and what the result must say about languages that are not set up.

**Errors:**
- `BuildStepError invalid-command-setting` when A command setting is malformed, names an unregistered language, or the settings file is unreadable.
- `BuildStepError language-root-not-claimed` when No user command is set and no registered language is in use, or at validate no project is left to check.
- `BuildStepError language-not-set-up` when A language that needs its default commands waits for a person: requested, already-pending, no-client or only-undone.
- `BuildStepError language-being-set-up` when Its set-up was started or is waiting or running: started or in-progress.
- `BuildStepError language-set-up-stopped` when Its set-up failed three times and is no longer retried.
- `BuildStepError language-patterns-unavailable` when The delegate answers not-needed although the language is not ready.
- `BuildStepError language-commands-unlisted` when No listed default holds the tool version found, more than one tool found has one, or the default lacks a typecheck or a test command.
- `BuildStepError language-tool-version-unknown` when The tool's version in the repository could not be read for a project that needs a default.
- `BuildStepError language-answers-unavailable` when A needed answer cannot be had: the gather or the delegate call rejects, a language run failed, or the review settings record is unreadable.

**Preconditions:**
- repoPath is a registered repository.

**Postconditions:**
- A user command is never replaced, runs at the repository root as written and never waits for a language.
- No typecheck or test command comes from anywhere but a user setting or commandDefaultFor.
- No default pattern group is used to recognise or claim anything.
- No model call is made and no set-up run is awaited.
- Nothing is approved and nothing is written by this function.

### 2.2 `commandDefaultFor`

```typescript
commandDefaultFor(unit: LanguageUnit, tool: string, version: string | null): CommandDefault | null
```

**Parameters:**
- `unit: LanguageUnit` — The language of the project.
- `tool: string` — A tool the language's inspection found in the repository.
- `version: string | null` — The version read in the checkout.

**Returns:** `CommandDefault | null` — The one default whose version range holds the version, as the first design states.

**Postconditions:**
- The gate matches no version itself.

### 2.3 `security.bootstrap.requestApproval`

```typescript
({ repoPath: string; languageId: string }) => Promise<{ status: 'requested' | 'already-pending' | 'started' | 'in-progress' | 'stopped' | 'no-client' | 'only-undone' | 'not-needed' | 'unreadable'; message: string }>
```

**Parameters:**
- `repoPath: string` — The registered repository.
- `languageId: string` — The language the build needs.

**Returns:** `{ status; message }` — The twelfth Story's in-daemon method, the one call a build makes; it decides whether a person must approve or a run is queued, and returns without waiting for either.

**Errors:**
- `rejection` when An unregistered path, an unknown language, or its own stored-only gather fails.

**Preconditions:**
- Called from inside the daemon only.
- It works whatever REVIEW_ENABLED is (decision 91).

**Postconditions:**
- The message is shown in the build error unchanged.
- The build calls security.bootstrap.run never.

### 2.4 `Gatherer.gather`

```typescript
gather(request: GatherRequest): Promise<GatherResult>
```

**Parameters:**
- `request: GatherRequest` — patterns 'stored-only', graphs false, ignoreRules 'gitignore'.

**Returns:** `Promise<GatherResult>` — Every language's settled scopes and claimed projects. A language is in use when it has either.

**Errors:**
- `rejection` when Cancelled or failed.

**Postconditions:**
- Nothing is written and no model is called.
- A held or unavailable language is seen by its scopes although it claims nothing.
- An unreadable review record shows as a ledger entry with cause 'settings-unreadable'.

### 2.5 `LanguageHandlers.inspectTools`

```typescript
inspectTools(files: RepositoryFiles, probe: ToolProbe): Promise<readonly ToolInspection[]>
```

**Parameters:**
- `files: RepositoryFiles` — The read-only view of the repository.
- `probe: ToolProbe` — repository() answers from the direct session in the checkout.

**Returns:** `Promise<readonly ToolInspection[]>` — The gate reads the versions with from 'repository', taking for a project the inspection of the nearest directory at or above it.

**Errors:**
- `ToolingRefusal` when The version cannot be read: language-tool-version-unknown.

**Postconditions:**
- Nothing is written.

### 2.6 `readBuildCommandSetting`

```typescript
readBuildCommandSetting(repoPath: string, configPath?: string): BuildCommandSetting | undefined
```

**Parameters:**
- `repoPath: string` — The registered repository.
- `configPath: string` _(optional)_ — Settings file override.

**Returns:** `BuildCommandSetting | undefined` — The commands the user set, now including languageCommands; undefined when the fields are blank.

**Errors:**
- `BuildSettingUnreadable` when The settings file cannot be read or is malformed (unchanged).

**Postconditions:**
- An absent key is not set.

### 2.7 `applyBuildDefaults`

```typescript
applyBuildDefaults(repoPath: string, deps?: BuildDefaultsDeps): Promise<BuildDefaultsOutcome>
```

**Parameters:**
- `repoPath: string` — The repository being added or migrated.
- `deps: BuildDefaultsDeps` _(optional)_ — As today.

**Returns:** `Promise<BuildDefaultsOutcome>` — applied false with reason 'left-blank' for every repository.

**Postconditions:**
- Writes nothing, so repo.add and both migration routes write no default command (decision 53).

### 2.8 `buildSetupFor`

```typescript
buildSetupFor(repoPath: string, entry: RepoConfigEntry | undefined): BuildSetup
```

**Parameters:**
- `repoPath: string` — The registered repository.
- `entry: RepoConfigEntry | undefined` — The repository's settings entry.

**Returns:** `BuildSetup` — projectType 'unknown', the source 'repo-setting', 'invalid' or 'none', and no suggestion.

**Postconditions:**
- The screens show blank fields and offer nothing to fill them with; the result's shape is unchanged.

### 2.9 `resolveManager`

```typescript
resolveManager(input: ToolInput, cwd: string, id: string): Promise<PackageManagerDescriptor | ToolResult>
```

**Parameters:**
- `input: ToolInput` — Carries the optional `manager` name.
- `cwd: string` — The directory the call is about, used only when no manager is named.
- `id: string` — The calling tool, named in a failure.

**Returns:** `Promise<PackageManagerDescriptor | ToolResult>` — The commands to run for one manager, or a failed result.

**Errors:**
- `failed ToolResult 'unknown package manager'` when A named manager that no registered language lists and that is not one of the five built in; the known names are listed.
- `failed ToolResult 'language not set up'` when No manager named, no claimed project, and a language in use that is not ready has a scope there.
- `failed ToolResult 'unsupported language'` when No manager named and no claimed project otherwise, including outside a registered repository.
- `failed ToolResult 'package managers differ'` when Claimed projects at the nearest folder name different managers.

**Postconditions:**
- A named manager takes the commands of the registered language that lists it; only when none does, the built-in entry for pip, pipenv, poetry, go or cargo (decision 99). No gather is made.
- A named manager is never replaced by a detected one; today an unknown name is ignored and detection runs.
- With no name, the manager is the packageManager of the project kind of the nearest claimed project at or above cwd, with the commands that language lists (decisions 93 and 98). Nothing is detected from a lockfile or from the built-in entries.
- No request is raised and no set-up is started.

### 2.10 `auditArgv`

```typescript
auditArgv(manager: Manager, opts?: AuditArgvOpts): { argv: string[]; expectsJson: boolean; nonZeroOk: boolean }
```

**Parameters:**
- `manager: Manager` — One of today's eight names.
- `opts: AuditArgvOpts` _(optional)_ — requirementsPath, noDeps and lockfileOnly, as today.

**Returns:** `{ argv; expectsJson; nonZeroOk }` — Unchanged.

**Postconditions:**
- Used only for a pkg_audit call that passes reviewedRepo, requirementsPath or noDeps; that path, with its folder checks and hardening, behaves as today.
- A plain pkg_audit runs the audit command of the resolved manager's entry instead.

## 3. Data model changes

### 3.1 `LanguageAnswers` — new

Internal to the daemon, built from the registry, the gatherer (made with the repository's permission gate), and a LanguageSetup port that calls the delegate. It answers: which languages are in use, with their scopes and claimed projects, a language being in use when it has either; whether a language is ready (every scope 'ready'); the command profiles; the claimed project of a path, which is the nearest claimed folder at or above it for that language; and a path's test status. One module serves all three tools, so test names and commands are stated once.

**Call sites:**
- `src/daemon/steps/build-step/validation-checks.ts:894`
- `src/daemon/tools/builtins/pkg/index.ts:58`
- `src/analyze/explore/test-locate.ts:47`
- `src/daemon/steps/daemon-client.ts:99`
- `src/daemon/threads/method-class.ts:375`

### 3.2 `Set-up rule of the build gate` — new

A language needs setting up only when the build needs its default commands: it has no languageCommands entry and the flat pair is blank. Every such language in use is checked at phase entry, also when its projects are all nested, so the request is raised as early as implement. For one that is not ready the gate calls requestApproval, never waits, and fails with the code its status maps to and the answer's message; every language that needs setting up is asked, one after another, and all are named in one error. A language covered by a user command runs it whatever its state; the profile's note says what is waiting and nothing is raised or queued.

**Call sites:**
- `src/daemon/steps/build-step/phases/implement.ts:58`
- `src/daemon/steps/build-step/phases/validate.ts:223`

### 3.3 `Projects the gate checks` — invariant-change

With default commands the gate checks, for each language, the root project when the language claims the root and every claimed project that owns a changed or named test file, each with that folder as the working directory (decision 94). A file belongs to the nearest claimed project at or above it. This replaces the tsconfig folder scan, which did the same for TypeScript only. A user command is run once at the repository root as written, as today; no nested project is added to it.

**Call sites:**
- `src/daemon/steps/build-step/validation-checks.ts:419`
- `src/daemon/steps/build-step/phases/validate.ts:223`

### 3.4 `Test files the gate can recognise` — invariant-change

A path is a test file when a ready language's 'test'-role patterns match it. A file the call names for a language that is not ready, or for no language, is run as given. Where the gate has to find test files itself (a build with no plan and no mapping) and cannot recognise them for a language in use, the tests check is reported not passed with the reason, never as passed. The fixed expressions and the '.test.ts' rule are removed.

**Call sites:**
- `src/daemon/steps/build-step/validation-checks.ts:104`
- `src/daemon/steps/build-step/validation-checks.ts:894`

### 3.5 `CommandProfile and ValidationCheckPlan` — field-add

CommandProfile gains languageId (null for the flat pair) and directory (a project folder; '' for the root), and commandsSource gains 'language-default' and loses 'node-default'. The plan gains one check per profile with its own commands, timeouts, result format and test files; the checks run one after another, all are run even after a failure, and the gate passes only when each passed. The flat pair runs once for every language without its own entry, and alone when no language is in use. The implement prompt names the resolved commands instead of the per-type guidance.

**Call sites:**
- `src/daemon/steps/build-step/validation-checks.ts:894`
- `src/daemon/steps/build-step/render.ts:66`

### 3.6 `Project-type detection` — field-remove

detectProjectType, the marker list, the built-in Node commands, the per-type test expressions and guidance, the tsconfig scan, the package tool's lockfile walk and its command switches for install, add, remove and outdated are removed with their tests, which are replaced by tests of the new behaviour. ProjectType stays only as the value 'unknown' in the settings screens' result.

**Call sites:**
- `src/daemon/steps/build-step/validation-checks.ts:87`
- `src/daemon/repo-settings.ts:193`
- `src/daemon/tools/builtins/pkg/index.ts:58`
- `src/daemon/tools/builtins/pkg/index.ts:110`

### 3.7 `BuildCommandSetting` — field-add

An optional languageCommands key beside typecheckCommand, testCommand and resultFormat in the repository's settings entry, one pair per language, validated by the flat rules. A language's own entry wins over the flat pair, which wins over the language's listed default. Like the flat pair it runs at the repository root. The key is added to the field list that repo.settings.set and the settings screens read.

**Call sites:**
- `src/daemon/steps/build-step/command-setting.ts:41`

### 3.8 `DirectCheckoutSession` — new

A ToolingSessionProvider (sc1) whose session runs a program in the build's own checkout, with no private copy and no sandbox, because the build gate already runs project code there (k21). close() reports checkoutUnchanged by comparing git status before and after. It is used only to answer ToolProbe.repository() when the gate reads a tool version to choose a command; gathering keeps the permission gate.

**Call sites:**
- `src/daemon/steps/build-step/validation-checks.ts:894`

### 3.9 `repo-config schema version 2` — new

A second numbered start-up step. For every entry in the settings file, registered or not, whose typecheckCommand, testCommand and resultFormat are all present and exactly equal one row of the old defaults table (python, go, rust, jvm with 'exit-code'), the three keys are removed in one write. Any other entry is left as it is. The step is not stamped if a write fails and runs again at the next start; once stamped it does not run again, so a command the user types later, even the same text, is kept. An older daemon sees a newer version and runs nothing.

**Call sites:**
- `src/daemon/repo-settings.ts:216`

### 3.10 `Built-in package manager commands` — new

Five entries in the package tool, for pip, pipenv, poetry, go and cargo, in the same shape as a description's (PackageManagerDescriptor, the first Story), holding the commands the tool runs today. Read only for a manager the caller names that no registered language lists (decision 99). Nothing is detected from them, and a language that lists a manager replaces the whole entry, its null commands included. npm, pnpm and yarn have no built-in entry: TypeScript's description lists them.

**Call sites:**
- `src/daemon/tools/builtins/pkg/index.ts:110`
- `src/daemon/tools/builtins/pkg/index.ts:180`

### 3.11 `Package tool answers` — invariant-change

install, add, remove, outdated and a plain audit build their command from the resolved entry: frozen uses the entry's frozen form and production its flags, dev puts the entry's development flags before the names, remove passes names only when the entry takes them and shows its note, and the output is parsed as JSON and a non-zero exit accepted as the entry says. A command the entry does not have fails naming the manager and the command. A result's manager is a name, no longer one of a fixed eight. The `manager` input lists the names the shipped languages give plus the five built in, worked out when the tools are registered, so a new language needs no edit. The approval text shows the manager the same resolution gives, or 'unknown'.

**Call sites:**
- `src/daemon/tools/builtins/pkg/index.ts:46`
- `src/daemon/tools/builtins/pkg/index.ts:58`
- `src/daemon/tools/builtins/pkg/index.ts:259`

### 3.12 `Analyzer test status` — field-add

test.locate marks each hit 'test' when a ready language's test patterns match its file and 'unknown' when the language of the file is not ready, no language claims it or languages disagree; a file a ready language says is not a test is left out. For files whose status is unknown the existing name search still proposes candidates, which are only ever marked 'unknown'. It raises no request and starts no set-up.

**Call sites:**
- `src/analyze/explore/test-locate.ts:47`
- `src/analyze/explore/test-locate.ts:108`

## 4. Diagrams

- [ER model](./er-model.html)
- [Sequence diagram](./sequence-diagram.html)

## 5. Interaction with shared contracts

| Contract | Role | How |
| :--- | :--- | :--- |
| `sc1` | consumes | Reads the descriptor's commandDefaults through commandDefaultFor, each project kind's packageManager (AMD-ceb5eb0d010941f0-28) and the packageManagers commands (AMD-ceb5eb0d010941f0-29), its test-role patterns and projects; calls inspectTools for the versions. |
| `sc2` | consumes | Reads the gather's ledger for 'settings-unreadable'; writes no entry. |
| `sc4` | consumes | The daemon's settings store is passed to the gatherer's factory; this Story reads and writes nothing in the record itself. |
| `sc5` | consumes | The gather is made with the repository's permission gate and never changes the permission; the version read in the checkout is the build gate's own allowed case (k21). |
| `sc6` | consumes | Only through the gatherer in stored-only mode: a scope's status says whether a language is ready. |
| `sc7` | consumes | Gatherer.gather gives the languages in use, their scopes and claimed projects, graphs off. |

## 6. Error paths

**Error cases**

- **No user command is set and no registered language is in use in the repository.** (recoverable)
  - Detection: readBuildCommandSetting returns no commands and no unit has a scope or a claimed project.
  - Response: language-root-not-claimed, naming the repository and saying to set commands with repo.settings.set or that the language is not supported. No project type and no default command is guessed.
  - User impact: The build stops before anything runs. This includes a repository that held only the old default commands in a language not yet supported.
- **At validate, no project is left to check: the languages claim no root project and no changed or test file belongs to a claimed project.** (recoverable)
  - Detection: The selected profile list is empty and no user command is set.
  - Response: language-root-not-claimed, saying which files belong to no project. An empty set of checks is never a pass.
  - User impact: The person sets commands or the files are brought into a project.
- **A language that needs its default commands was never set up, or has dropped files waiting.** (recoverable)
  - Detection: It is in use and not ready; requestApproval answers requested or already-pending.
  - Response: language-not-set-up with the answer's message. No default pattern is used and nothing is claimed for it.
  - User impact: The person approves in VS Code or the terminal UI and runs the build again.
- **No screen is connected to show the request, or every waiting file is one the person undid.** (recoverable)
  - Detection: requestApproval answers no-client or only-undone.
  - Response: language-not-set-up with the message, which names opening a screen or Review settings.
  - User impact: Nothing is approved and nothing runs.
- **The language has no patterns for the tool version in use and nothing waits for a person, or a set-up is already going.** (recoverable)
  - Detection: requestApproval answers started or in-progress.
  - Response: language-being-set-up with the message, which says to run the build again and, when known, why the last attempt did not finish. The build does not wait.
  - User impact: The person runs the build again later.
- **The language's set-up failed three times in a row.** (recoverable)
  - Detection: requestApproval answers stopped.
  - Response: language-set-up-stopped with the last reason and Generate again in Review settings. No card is raised.
  - User impact: The person fixes the cause and generates again, or sets commands.
- **requestApproval answers not-needed although the language is not ready.** (recoverable)
  - Detection: The answer is compared with the gate's own readiness.
  - Response: language-patterns-unavailable with the scope's detail. The language is never treated as ready on the delegate's word.
  - User impact: A disagreement between the two shows as an error, not as a passed check.
- **The call to the delegate fails: the method is unknown, its own gather throws, or the thread is gone.** (recoverable)
  - Detection: The in-daemon call rejects.
  - Response: language-answers-unavailable with the failure; no request is claimed to have been raised.
  - User impact: The build stops; the cause is in the message.
- **A language run in the gather failed or could not run, or the gather rejects.** (recoverable)
  - Detection: A UnitRun outcome of 'failed' or 'could-not-run', or a rejection.
  - Response: When user commands cover everything they still run and the failure is a note, with test files taken only from the call. Otherwise language-answers-unavailable naming the language; other languages' answers are not used alone.
  - User impact: A user's own commands keep working; default commands never run on a partial answer.
- **The review settings record is unreadable.** (recoverable)
  - Detection: The gather's ledger holds 'settings-unreadable', or requestApproval answers unreadable.
  - Response: language-answers-unavailable where a default is needed; a note where user commands cover everything.
  - User impact: The record has to be repaired before default commands run.
- **A command setting is unreadable or malformed, or languageCommands names an unregistered language.** (recoverable)
  - Detection: readBuildCommandSetting or the per-language check throws.
  - Response: invalid-command-setting as today. No default is used on a setting that could not be read.
  - User impact: The build stops before anything runs.
- **No listed default holds the tool version, more than one tool found has one, or the default lacks a typecheck or a test command.** (recoverable)
  - Detection: commandDefaultFor answers null for every inspected tool, answers for two, or returns a null command.
  - Response: language-commands-unlisted naming the language, folder, tools and versions. Nothing runs alone.
  - User impact: The person sets the commands or the language lists the version.
- **The tool version cannot be read, or the direct session changes the checkout while reading it.** (recoverable)
  - Detection: No version with from 'repository', a refusal or timeout, or checkoutUnchanged false.
  - Response: language-tool-version-unknown, or language-answers-unavailable naming the changed paths. No machine or pinned version is used instead.
  - User impact: The build stops before any command runs.
- **The gate has to find test files itself for a language in use that it cannot recognise them for.** (recoverable)
  - Detection: No mapping is given, and the language is not ready or no language covers the touched files.
  - Response: The tests check is reported not passed, saying why. The typecheck still runs.
  - User impact: The build is not reported as passing on tests that did not run.
- **One project's typecheck or test fails.** (recoverable)
  - Detection: A check result with a non-zero exit or a failed case.
  - Response: The gate fails naming the language and folder; the other checks still run.
  - User impact: All failures are seen at once.
- **The package tool is asked, with no manager named, about a directory no claimed project covers.** (recoverable)
  - Detection: No claimed project of any language at or above the directory, or the directory is in no registered repository.
  - Response: A failed result: 'language not set up' naming the language when a not-ready language has a scope there, 'unsupported language' otherwise, with how to pass `manager`. No manager is guessed and no request is raised.
  - User impact: The caller sees which of the two it is.
- **Claimed projects at the nearest folder name different package managers.** (recoverable)
  - Detection: Their project kinds' packageManager values differ.
  - Response: A failed result naming the managers. No one of them is picked.
  - User impact: The caller passes `manager`.
- **A caller names a manager that no registered language lists and that is not one of the five built in.** (recoverable)
  - Detection: The name is looked up in the shipped units' packageManagers and then in the built-in entries.
  - Response: A failed result naming it and listing the known managers. Detection is not run in its place.
  - User impact: A misspelt name is reported instead of being ignored as today.
- **The resolved manager has no command for what was asked, for example add.** (recoverable)
  - Detection: The entry's command is null.
  - Response: A failed result naming the manager and the command; nothing is started and no built-in command is used instead.
  - User impact: The caller does it by hand, or the language adds the command.
- **The analyzer cannot answer: the gather rejects or a language is not ready.** (recoverable)
  - Detection: A rejection or an unavailable scope.
  - Response: The affected files are 'unknown'; the analyzer run does not fail.
  - User impact: Test status degrades visibly.
- **Clearing a stored default fails to write, or the settings file is unreadable at start.** (recoverable)
  - Detection: The write result is not ok, or the strict read fails.
  - Response: The step is not stamped and runs again at the next start; nothing else in the file is touched.
  - User impact: A stale default stays until a later start and, as a stored command, runs.

**Edge cases**

| Input | Expected |
| :--- | :--- |
| A repository holding exactly one row of the old defaults when the new daemon first starts. | All three keys are removed; its screens show blank fields. |
| An entry for a removed repository holding old defaults. | Cleared too, so adding it again does not bring them back. |
| A user's commands that differ from the old table in any of the three values. | Kept. |
| A user who typed exactly an old row before the cleanup ran. | Cleared once; typed again afterwards it is kept. |
| A newly registered Python, Go, Rust or Java repository. | No command is written. |
| A flat pair is set and the repository's language is not set up. | The pair runs at the root; the result notes the language and what is waiting; nothing is raised. |
| One language has its own entry and is not set up, another needs a default and is ready. | The first runs its entry once at the root; the second runs its default. |
| Two languages need setting up. | Each is asked, one after another, and one error names both. |
| Every project of a language is nested and the root is not claimed. | At implement its readiness is still checked; at validate the projects owning changed or test files are checked. |
| A change in one nested project of a repository with a root project. | The root and that project are checked; other nested projects are not. |
| A nested project inside another nested project. | A file belongs to the nearest one. |
| A nested project's tool is a different version from the root's. | Each project takes the default for its own version. |
| A file the call names as a test for a language that is not set up, or for no language. | It is run as given. |
| A tool upgrade whose new patterns drop only files already approved. | This build fails as being set up; the next one finds the language ready without anyone being asked. |
| A first build in a repository with nothing stored, with no screen open. | language-not-set-up with no-client; nothing is queued. |
| REVIEW_ENABLED is false. | The build gate, its requests and set-ups work the same (decision 91). |
| The package tool or the analyzer meets a language that is not set up. | An error or 'unknown'; no popup is raised. A named manager still works in the package tool. |
| Two languages claim a file and disagree on whether it is a test. | 'unknown'. |
| A package call in a sub-folder of a claimed project. | The nearest project's manager is used. |
| A call that names pip in a repository with no supported language, or outside any registered repository. | The built-in pip commands run. |
| A call that names pip once a shipped language lists pip. | The language's entry is used, including where it has no command. |
| A call that names npm. | TypeScript's entry is used; there is no built-in npm. |
| A shipped language with a new manager. | The package tool offers its name and runs its commands with no edit to the tool. |
| frozen or production asked of a manager whose entry has no frozen form or no production flags. | The option has no effect, as today. |
| A remove with a manager whose entry takes no names, such as go. | The command runs without them and the entry's note is shown. |
| A pkg_audit with reviewedRepo, requirementsPath or noDeps. | The same checks, program and arguments as today. |

**Invariants to preserve**

- A command the user set runs unchanged and at the repository root: neither the registry, a language default, a tool version nor a language's set-up state replaces or delays it. [[c36]]
- The two commands of a setting are set together, per language as for the repository. [[c3]]
- A setting that cannot be read stops the build; no default is used on it. [[c3]]
- The profile is resolved once at phase entry and passed on. [[c3]]
- A language never takes precedence by order: every claiming language runs and a build passes only when each passed. [[c35]]
- A project other than the root that owns a changed or test file is still checked. [[c3]]
- A check that ran nothing is never reported as passed. [[c3]]
- The analyzer never fails for an unsupported language; it says 'unknown'. [[c37]]
- A build never waits for a set-up run. [[c111]]
- No tool or screen reached by an agent approves anything; the gate only asks the daemon to raise a request. [[c102]]
- An audit asked to protect a reviewed repository starts only the programs and arguments it starts today, after the same checks of its folder. [[c122]]

## 7. Test strategy

**Test framework:** `node:test with node:assert/strict, run through the test coordinator and tsx; the existing build-step, package tool, analyze and repo-settings test files keep their framework; live tests are gated by INSRC_LIVE_TESTS=1`

**Test levels**

- **unit** — Each rule of the answers module, the set-up rule and the changed functions, with stand-in registry, gatherer, delegate port and tool probe.
  - Subjects: `language-use.test.ts: a language with a held or unavailable scope and no claimed project is in use and not ready; one with no scope and no claimed project is not in use`, `setup-rule.test.ts: a not-ready language that needs a default calls requestApproval once and never run; requested, already-pending, no-client and only-undone give language-not-set-up, started and in-progress give language-being-set-up, stopped gives language-set-up-stopped, not-needed gives language-patterns-unavailable, unreadable or a rejected call gives language-answers-unavailable; the message is shown unchanged; two languages are asked one after another and named in one error; the build returns without waiting on a delegate that never finishes its run`, `user-commands.test.ts: the flat pair and a per-language entry run at the repository root with the language not set up, carry a note and call requestApproval never; a failed language run or unreadable record is a note when user commands cover everything and an error when a default is needed`, `commands-order.test.ts: a language's own entry wins over the flat pair, the pair over a listed default, a default over an error; no command and no language in use gives language-root-not-claimed; no project left to check at validate gives the same and never passes`, `commands-default.test.ts: the default for the version read in the repository is used; an unlisted version, two tools with defaults or a null command gives language-commands-unlisted; an unreadable version gives language-tool-version-unknown; a machine or pinned version is never used`, `commands-projects.test.ts: the root project and every project owning a changed or named test file are checked, each in its own folder with the default for its own version; other nested projects are not; a file belongs to the nearest project; with every project nested readiness is still checked at implement; user commands add no nested project`, `setting-languages.test.ts: languageCommands is validated by the flat rules, an unregistered language is refused, and a flat-keys-only setting reads as before`, `test-files.test.ts: a ready language's test patterns recognise files; a file the call names is run as given for a not-ready or unknown language; where the gate must find files and cannot, the tests check is not passed with the reason`, `test-status.test.ts: 'test', not-test left out, and 'unknown' for a not-ready language, an unclaimed file and disagreeing languages; name-search candidates are only ever 'unknown'; no request is raised`, `direct-session.test.ts: runs in the given checkout, reports checkoutUnchanged false when the program writes, refuses a program outside it`, `package-manager.test.ts: with no name, the manager of the nearest claimed project's kind with that language's commands, 'language not set up' for a not-ready language with a scope there, 'unsupported language' otherwise and outside a registered repository, differing managers failing, nothing detected from a lockfile and no request raised`, `package-manager.test.ts: a named manager takes a registered language's entry, else the built-in one for pip, pipenv, poetry, go or cargo, makes no gather, and an unknown name fails listing the known ones; a listed manager replaces the built-in entry, null commands included; npm with no language listing it is unknown`, `package-commands.test.ts: install, add, remove, outdated and a plain audit start exactly the entry's arguments; frozen, production and dev; remove without names and its note; a null command starts nothing and fails naming it; JSON parsing and accepted non-zero exit follow the entry`, `package-commands.test.ts: each built-in entry and each TypeScript entry produces, for every option, the arguments the tool starts today`, `the tool's `manager` input offers the shipped languages' managers and the five built in, and a stand-in language with a new manager appears with no edit`
  - Fixtures: `stand-in LanguageRegistry, Gatherer and LanguageSetup recording its calls`, `stand-in units with test groups, command defaults, project kinds naming a package manager and packageManagers entries, one with a null add`, `a recorded table of today's arguments per manager and option, and a stand-in shell that records what is started`, `temporary git repository and temporary repo-config.json`
- **unit** — Prove that the daemon no longer writes build commands and that stored defaults are cleared exactly.
  - Subjects: `defaults-blank.test.ts: applyBuildDefaults writes nothing and answers 'left-blank' for python, go, rust and jvm roots, so repo.add, the first start-up step and repo.buildDefaults.migrate write nothing`, `defaults-blank.test.ts: buildSetupFor reports projectType 'unknown', the right source and no suggestion, and the terminal and VS Code settings models show blank fields with no offer to fill them`, `clear-defaults.test.ts: an entry equal to each of the four old rows is cleared in one write, registered or not; an entry differing in any value, holding two of the keys or holding a Node project's commands is untouched; other keys survive`, `clear-defaults.test.ts: a failed write leaves the step unstamped and it runs again; once stamped a retyped old command is kept; an older daemon reading version 2 runs nothing`
  - Fixtures: `temporary repo-config.json with the four old rows and near misses`, `temporary repositories of each project type`
- **integration** — The gate, the tools and registration end to end over a real temporary repository and the real settings file, and the order the Story is built in.
  - Subjects: `typescript-shipped.test.ts: the shipped registry lists a typescript unit that loads with its command defaults, test group, project kinds and npm, pnpm and yarn entries, so this Story's code cannot be in the tree before TypeScript support is`, `gate-setup.test.ts: an implement call on a repository whose stand-in language has no record fails with language-not-set-up, the stand-in delegate stores ready patterns through the real settings store, and the next call runs the listed commands`, `gate-in-daemon-call.test.ts: requestApproval reaches the delegate from a session thread through the in-daemon route and is unknown on the socket, and works with REVIEW_ENABLED false`, `gate-two-languages.test.ts: both languages' checks run, each read in its own format, fail when either fails, and the second runs after the first failed`, `gate-version.test.ts: a stand-in tool's version read through the direct session picks the listed commands; an unlisted one stops naming the version`, `analyzer-gate-agree.test.ts: the files the gate treats as tests and the files test.locate marks 'test' are the same set, and an added stand-in language changes the gate, package tool and analyzer with no edit`, `the existing reviewed-repository audit tests pass unchanged`
  - Fixtures: `temporary git repository per case with stand-in tools on a private PATH`, `stand-in delegate registered as an in-daemon method`, `the shipped language registry`
- **contract** — The consumed shapes stay as their owners state them and no tool names a language.
  - Subjects: `consumer-shape.test.ts: the LanguageSetup port matches the twelfth Story's requestApproval statuses, the direct session satisfies ToolingSessionProvider and the built-in entries satisfy PackageManagerDescriptor`, `no-language-names.test.ts: the gate and analyzer hold no language, marker file, lockfile name or test-file expression; the package tool holds no detection by file name, and no commands beyond the five built-in entries and the reviewed-repository audit`, `no-agent-approval.test.ts: no code in this Story calls approval.answer, security.bootstrap.run or the approve change of the settings store`
- **live** — A real tool's version is read in a real repository and its listed command runs.
  - Subjects: `language-answers-live.test.ts: with INSRC_LIVE_TESTS=1 the direct session reads the real node version, the typescript unit's default is chosen and the gate runs it; skipped when unset`
  - Fixtures: `node on the path`, `INSRC_LIVE_TESTS=1`

**Acceptance mapping**

| Criterion | Proving tests |
| :--- | :--- |
| `ac62` | `typescript-shipped.test.ts` |
| `ac63` | `commands-order.test.ts`, `defaults-blank.test.ts` |
| `ac64` | `user-commands.test.ts`, `commands-order.test.ts`, `clear-defaults.test.ts` |
| `ac65` | `commands-default.test.ts`, `gate-version.test.ts`, `direct-session.test.ts`, `setup-rule.test.ts` |
| `ac66` | `gate-two-languages.test.ts`, `setting-languages.test.ts`, `commands-projects.test.ts` |
| `ac67` | `package-manager.test.ts` |
| `ac68` | `test-status.test.ts` |
| `ac69` | `analyzer-gate-agree.test.ts`, `test-files.test.ts` |
| `ac71` | `no-language-names.test.ts`, `analyzer-gate-agree.test.ts`, `package-commands.test.ts`, `package-manager.test.ts` |

## 8. Migration

**State before:** The build gate tells one project type from the files at the repository root, gives only a Node project a built-in typecheck and test command, and otherwise runs the commands the repository's settings hold (s1: how the build gate chooses commands). Registration, a start-up migration step and repo.buildDefaults.migrate write typical commands for python, go, rust and jvm repositories into those settings, and nothing records who wrote a command. The package tool picks a manager from lockfiles and builds commands from switches over eight managers, and ignores a manager name outside them (s1: how the package tool picks a manager); test.locate recognises test files with two fixed expressions. No code outside the language-coverage module reads the registry, whose shipped list is empty until TypeScript support is built.

**State after:** One module, LanguageAnswers, answers all three tools from the registry and stored, ready patterns, with no switch. Build commands are blank unless the user sets them; the user's commands always run; otherwise each language's listed command for the tool version runs in the root project and in every project owning a changed or test file. A build that needs a language that is not set up asks for it to be set up, fails saying why and is run again. A repository no language uses, with no user command, is an error. The package tool runs the commands the languages list, keeps its own five only for a named manager no language lists, and never guesses; the analyzer answers from the languages.

**Zero downtime:** yes — **Data rewrite:** yes

**Steps**

1. Do not start building this Story until TypeScript support is fully built and listed in the shipped registry (decision 88), with npm, pnpm and yarn entries in its packageManagers; add the test that fails without it. — ↩ rollbackable _(needs: `TypeScript language epic complete: the shipped registry lists a typescript unit with command defaults, a test group, a package manager per project kind and the npm, pnpm and yarn commands`, `Stories s1 (with AMD-ceb5eb0d010941f0-28 and -29), s3, s4 and s12 are built`, `AMD-ceb5eb0d010941f0-28 and -29 approved`, `The approval-exchange fix 276a059d is in the running daemon`)_
2. Add the answers module, the set-up port over the delegate's requestApproval method, the direct checkout session and the new types and error codes, with nothing calling them. — ↩ rollbackable
3. Add the optional languageCommands key to the settings entry and to the field list. — ↩ rollbackable
4. Change the build gate to resolve profiles and run a check for each, with the set-up rule; remove the project-type detection, the built-in commands, the fixed test expressions and the tsconfig scan with their tests. — ↩ rollbackable
5. Before changing the package tool, record the arguments it starts today for every manager and option. Then add the five built-in entries, build every command from the resolved entry, remove the lockfile walk and the four command switches, keep the reviewed-repository audit as it is, and change the analyzer to ask the answers module. — ↩ rollbackable
6. Make the default writer write nothing and the settings payload offer no suggestion. — ↩ rollbackable
7. Add the second numbered start-up step that clears stored defaults matching the old table, in every entry, and raise the expected schema version. — ✕ non-rollbackable _(needs: `Step 6 is in place, so nothing writes a default again`)_
8. Run the full test sweep once and record the result; release steps 2 to 7 together, never a part of them. — ↩ rollbackable

**Backward compat:** Commands the user set run unchanged. Stored commands exactly equal to an old default are removed, including one a user happened to type identically. A repository with no user command in a language not supported, which today runs the stored default or the Node default, stops with an error until its language is supported or commands are set. A repository in a supported language with no user command stops once until the language is set up. repo.add's buildDefaults answers applied false with 'left-blank' and repo.buildDefaults.migrate writes nothing; the settings screens show blank build fields and no suggestion, with no client change. Package tool calls that name one of today's eight managers run the same commands (npm, pnpm and yarn from TypeScript's description, the other five from the tool until a language lists them); calls that name none work only inside a claimed project; an unknown name is now refused instead of ignored. The reviewed-repository audit is unchanged. test.locate gains one optional field.

## 9. Alternatives considered

### 9.1 a1: One module of language answers; the package tool runs commands from the descriptions, with a fallback for named managers — **CHOSEN**

The current design, with the package tool's switches replaced by the description's commands and a five-manager table used only for a named manager no language lists.

As the current revision: LanguageAnswers gathers stored-only and serves the gate, package tool and test locator, and the build asks the delegate and never settles. The package tool builds its commands from a PackageManagerDescriptor: the one a registered language lists for the manager, else, only when the caller named it, a built-in entry of the same shape for pip, pipenv, poetry, go or cargo. Detection gives only a manager that a claimed project's kind names. The reviewed-repository audit forms stay as they are.

### 9.2 a2: Each tool asks the gatherer and the registry itself

No shared module: the gate, package tool and test locator each gather and read what they need.

As a1 for the package commands, but each of the three call sites builds its own gatherer call and works out ready languages, claimed projects and test patterns itself.

**Rejected because:** Behaves the same today but writes the rules for ready, claimed and test three times, so the build gate and analyzer can drift apart, against ac69.

### 9.3 a3: Claims without stored patterns, using the description's defaults

The three tools match default patterns directly and never need a set-up.

The tools apply the descriptor's default pattern groups and claimProjects without the settler; command defaults still come from the version read in the checkout. The package tool reads commands as in a1.

**Rejected because:** Matching default patterns without a set-up ignores the patterns in force, which contradicts sc6, and recognises files differently from the review.

## 10. References

- **[[c3]]** `code` `src/daemon/steps/build-step/validation-checks.ts:52` — "export type ProjectType = 'node' | 'python' | 'go' | 'rust' | 'jvm' | 'unknown';"
- **[[c24]]** `doc` `docs/plans/language-coverage-decisions.md:177` — "**Default commands depend on the tool version:**"
- **[[c28]]** `doc` `docs/plans/language-coverage-decisions.md:210` — "**How a handler inspects tools:**"
- **[[c35]]** `doc` `docs/plans/language-coverage-decisions.md:254` — "**Languages sharing a folder:**"
- **[[c36]]** `doc` `docs/plans/language-coverage-decisions.md:258` — "**The build gate follows the same rule:**"
- **[[c37]]** `doc` `docs/plans/language-coverage-decisions.md:263` — "**Analyzer and package tool:**"
- **[[c94]]** `code` `src/daemon/tools/builtins/pkg/index.ts:58` — "async function detectManager(cwd: string): Promise<Manager | undefined> {"
- **[[c95]]** `code` `src/analyze/explore/test-locate.ts:47` — "const TEST_PATH_RX = /(^|\/)(tests?|__tests__|test|spec|specs)\/|(^|\/)(test_|spec_)/i;"
- **[[c96]]** `code` `src/daemon/steps/build-step/command-setting.ts:41` — "export function readBuildCommandSetting(repoPath: string, configPath: string = repoConfigPath()): BuildCommandSetting | undefined {"
- **[[c97]]** `code` `src/daemon/steps/build-step/validation-checks.ts:894` — "export function resolveCommandProfile("
- **[[c98]]** `code` `src/workflow/language-coverage/registry.ts:19` — "export const SHIPPED_LANGUAGE_UNITS: readonly LanguageUnit[] = Object.freeze([]);"
- **[[c99]]** `doc` `docs/epics/language-owned-coverage-foundation-reviews-E20261205ceb5eb0d/HLD.md:518` — "**Phase G: other tools stop guessing, after TypeScript**"
- **[[c101]]** `doc` `docs/plans/language-coverage-decisions.md:312` — "**Build commands are blank unless the user sets them**"
- **[[c102]]** `doc` `docs/plans/language-coverage-decisions.md:307` — "**One approval flow, raised by the daemon**"
- **[[c103]]** `doc` `docs/plans/language-coverage-decisions.md:316` — "**Your own commands run without language setup**"
- **[[c104]]** `code` `src/daemon/repo-settings.ts:216` — "export async function applyBuildDefaults("
- **[[c105]]** `code` `src/daemon/repo-settings.ts:266` — "export const REPO_CONFIG_SCHEMA_VERSION = 1;"
- **[[c106]]** `code` `src/daemon/steps/daemon-client.ts:99` — "export function createInDaemonClient("
- **[[c107]]** `code` `src/daemon/threads/method-class.ts:375` — "export const IN_DAEMON_SHARED_METHODS: ReadonlySet<string> = new Set(['chat.dropSession']);"
- **[[c109]]** `doc` `docs/epics/language-owned-coverage-foundation-reviews-E20261205ceb5eb0d/S003/LLD.md:77` — "One settled scope per directory the language's inspection named"
- **[[c111]]** `doc` `docs/plans/language-coverage-decisions.md:405` — "**A build does not wait for a language set-up**"
- **[[c112]]** `doc` `docs/plans/language-coverage-decisions.md:411` — "**A language's default commands are listed by version range, written as package dependencies are**"
- **[[c113]]** `doc` `docs/plans/language-coverage-decisions.md:418` — "**No feature switch for the registry-driven build gate, package tool and analyzer**"
- **[[c114]]** `doc` `docs/plans/language-coverage-decisions.md:437` — "**The build gate can run a language set-up while `REVIEW_ENABLED` is false**"
- **[[c115]]** `doc` `docs/plans/language-coverage-decisions.md:447` — "**Each project kind states its package manager**"
- **[[c116]]** `doc` `docs/plans/language-coverage-decisions.md:451` — "**In every language, a folder with its own project file is its own project and is checked**"
- **[[c117]]** `doc` `docs/epics/language-owned-coverage-foundation-reviews-E20261205ceb5eb0d/S012/LLD.md:302` — "One module with three operations, hosted on the daemon's one shared-state thread."
- **[[c118]]** `doc` `docs/epics/language-owned-coverage-foundation-reviews-E20261205ceb5eb0d/S001/LLD.md:132` — "commandDefaultFor(unit: LanguageUnit, tool: string, version: string | null): CommandDefault | null"
- **[[c119]]** `code` `src/daemon/steps/build-step/validation-checks.ts:419` — "if (!file.endsWith('.ts') && !file.endsWith('.tsx')) continue;"
- **[[c120]]** `doc` `docs/plans/language-coverage-decisions.md:472` — "**Each language lists its package manager's commands in its own description**"
- **[[c121]]** `doc` `docs/plans/language-coverage-decisions.md:477` — "**A manager named by the caller keeps working before its language is supported**"
- **[[c122]]** `code` `src/daemon/tools/builtins/pkg/index.ts:519` — "async function reviewedAuditRefusal(input: ToolInput, cwd: string): Promise<string | undefined> {"
- **[[c123]]** `code` `src/daemon/tools/builtins/pkg/index.ts:110` — "function installArgv(manager: Manager): string[] {"

## 11. Open questions

- The package audit's reviewed-repository, requirements-file and no-dependencies forms stay built into the tool, for today's eight managers only. They serve the old security collector. This reads decision 98 as covering a manager's ordinary commands.
- TypeScript's language epic must list npm, pnpm and yarn with the commands the tool runs today; without them a call that names npm stops working when this Story is built.
- A user's own command, flat or per language, runs once at the repository root; the check of nested projects applies to default commands only. This is this design's reading of decision 94.
- HLD back-flow: this Story's boundary lists no dependency on the twelfth Story, although the build gate calls its in-daemon method.
- Definition and HLD wording: ac64 and the boundary should speak of commands the user set (decisions 53 and 54); registration writes no build commands; ac62 is met by build order and the boundary's 'until the switch' no longer applies (decision 88).
- Per-language commands are kept beside the flat build commands in the repository's settings entry (key languageCommands), not in the sc4 review settings, because the review never reads them.
- commandDefaultFor, packageManager and the manager commands rest on AMD-ceb5eb0d010941f0-28 and -29, and requestApproval on the twelfth Story's design; all are still drafts.
- The build gate and analyzer each gather over the whole root for an answer that needs only claimed folders and scopes. sc7 could offer a claims-only call; this Story does not ask for it.
- A file the call names as a test is run as given when its language is not set up, and a build with no plan cannot pass its tests check until the language is set up.
- The language handlers take a read-only view of the repository (RepositoryFiles); this Story must get it from the gathering module rather than write a second one.
- Clearing the old defaults needs a reader that lists every settings entry, which does not exist today, and it clears once a command a user happened to type identically.
- sc1's ToolInspection is read through a direct session in the checkout, which the first and second Stories should confirm fits the ToolingSession contract.
- Self-audit gaps (partial): call sites and invariants rest on direct reads, not on analyzer bundles (dm1, ep3); the alternatives were not scored against every Epic constraint (alt2).
