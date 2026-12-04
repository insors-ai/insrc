<!-- insrc:artifact LLD-e2b0c8b9b30b6a93-s4 -->

# LLD: STORY-e2b0c8b9b30b6a93-s4 — Decide when required coverage is missing

## Summary

**Epic:** `shared-language-coverage-foundation-reviews`
**HLD base run:** `wf-1796377855989-yy439x`
**HLD effective hash:** `e32310a47b37...`
**Tracker:** [insors-ai/insrc#510](https://github.com/insors-ai/insrc/issues/510)

This Story builds the one rule that decides whether a review's coverage is complete or must stop, naming each thing that is missing and what would resolve it; declared limits such as private packages and skipped folders are listed and do not stop. It adds the per-repository setting in which a user declares files that must be covered, empty by default, and a 'Review' settings group shown in the terminal interface, the VS Code page and the JetBrains section. Nothing in a review calls the rule yet.

## Contents

1. [Epic impact analysis](#1-epic-impact-analysis)
2. [HLD context](#2-hld-context)
3. [Contract details](#3-contract-details)
4. [Data model changes](#4-data-model-changes)
5. [Interaction with shared contracts](#5-interaction-with-shared-contracts)
6. [Error paths](#6-error-paths)
7. [Test strategy](#7-test-strategy)
8. [Migration](#8-migration)
9. [Alternatives considered](#9-alternatives-considered)
10. [UX](#10-ux)
11. [References](#11-references)

## 1. Epic impact analysis

**Does not apply**: No Story of this Epic is built.

## 2. HLD context

> See **HLD-e2b0c8b9b30b6a93** § 2. Framework summary

**Rollout phase:** Phase B — gathering, report and stop rule
**Owns:** `sc7` (Stop decision and required coverage)
**Consumes:** `sc1` (LanguageUnit contract), `sc2` (Coverage ledger vocabulary)

**Adjacent scope (owned by other stories — do NOT implement here):**
- `s1`: The description schema and its checker, the registry's storage and refusal messages, the shipped list of units, the schema-version rule, the default tooling provider that refuses everything, the semver, Go module and custom orderings, the contents and versioning of the marker catalogue, and the draft Gradle and Go units used in tests. — owns `sc1`, `sc2`, `sc3`, `sc4`
- `s2`: How the walk visits a root, how the .gitignore and committed-file rules and the link rules are applied and recorded, how claims are attributed and source files left out of the unclaimed list, how a hook is guarded, abandoned and cancelled, and whether the indexer's existing file filter can be reused for the ignore rule without its extra sources and exclusions. — owns `sc5`
- `s3`: The rules that put each entry under exactly one heading, heading wording, the per-host tally, the naming of skipped content, the all-audited line, the rendered text and its escaping. — owns `sc6`
- `s5`: The advisory service and batching, the provenance-to-outcome rules including private name patterns and how an undeclared registry is explained, how the mirror and pattern settings are stored and read, matching a version against a range with the unit's comparer, retry, timeout and cancellation. — owns `sc8`
- `s6`: The permission setting and its default, the private copy and its record of copied bytes, the Linux sandbox, the macOS sandbox, the Windows Subsystem for Linux 2 protections, the hiding of home folders, other disks and shares, the recorded list of proven platforms, cancellation and the guidance for enabling permission. — owns `sc9`
- `s7`: How the build gate, the package tool and the analyzer are switched to the contents query for described languages while keeping their present paths for npm, pip-family and cargo, and the tests that pin those paths. — owns `sc10`
- `s10`: How the commit's objects are written without a checkout, how links, submodules and large-file pointers are materialised or recorded as unavailable, how the named files are checked and copied, how left-out content is listed, where the folder lives and how abandoned ones are removed; changing the review rounds and report to run on the snapshot, state its scope and take receipt identity from it; the translation of the analyze tools' paths in the read-only session and the confirmation of findings against snapshot files; keeping the freshness pause for the named files; and removing the live-checkout identity re-verification from the rounds. — owns `sc13`
- `s9`: The order of the audit; how each advisory outcome and each left-out path becomes a ledger entry; changing the review rounds and report to take a complete audit where they take the previous collector's evidence; the stopped response and its record; cancellation through the step; and removing the handler's call to the previous collector, with no flag. The previous collector stays in the repository unused by the review. — owns `sc11`
- `s8`: The case list and fixture layout with its required cases, how a missing tool or service makes a case skipped, the rule that completeness needs every case passed, the stand-in advisory transport, and the report language epics attach to their approvals. — owns `sc12`

## 3. Contract details

**Surface level:** internal-shared

### 3.1 `StopRuleFactory.evaluator`

```typescript
evaluator(): StopEvaluator
```

**Returns:** `StopEvaluator` — The stop rule, holding no state.

**Postconditions:**
- Two evaluators give the same decision for the same input.

### 3.2 `StopRuleFactory.settingReader`

```typescript
settingReader(): RequiredCoverageSettingReader
```

**Returns:** `RequiredCoverageSettingReader` — A reader of the required-coverage setting from the repository settings file.

**Postconditions:**
- The reader reads the file afresh on every call.

### 3.3 `StopEvaluator.evaluate`

```typescript
evaluate(ledger: CoverageLedger, setting: RequiredCoverageSetting | SettingUnreadable): CoverageDecision
```

**Parameters:**
- `ledger: CoverageLedger` — Every coverage outcome of one audit.
- `setting: RequiredCoverageSetting | SettingUnreadable` — The repository's required-coverage declaration, or the fact that it could not be read.

**Returns:** `CoverageDecision` — 'stopped' with every reason when anything requires a stop; otherwise 'complete' with the declared limits.

**Postconditions:**
- Every entry whose state is neither audited nor in-repository and whose cause is not 'declared-limit' gives a stop with that cause, its subject and path, a statement of what is missing and the entry's remedy.
- Entries whose cause is 'declared-limit' never stop; in a complete decision each is listed as a limit, never as audited.
- Every unclaimed file matching a declared pattern gives one stop with cause 'required-coverage-missing', that file as the path and the first matching pattern as the subject.
- An unreadable setting gives a stop with cause 'setting-unreadable', subject 'requiredCoverage' and path '.', in addition to every other reason.
- The rule never depends on which language an entry belongs to, and nothing turns it off.
- Stops and limits are sorted by path, subject and cause, identical ones appear once, and the same inputs give the same decision.

### 3.4 `RequiredCoverageSettingReader.read`

```typescript
read(repoPath: string): RequiredCoverageSetting | SettingUnreadable
```

**Parameters:**
- `repoPath: string` — The registered repository's path, as the key of its entry.

**Returns:** `RequiredCoverageSetting | SettingUnreadable` — The declared patterns; an empty list when the file, the entry or the key is absent; the unreadable marker with a reason otherwise.

**Postconditions:**
- A file that cannot be read or parsed, a level of the wrong shape, a value that is not a string and a value holding an invalid pattern all give the unreadable marker, never an empty list.
- The reader writes nothing.

### 3.5 `validateRepoSetting`

```typescript
validateRepoSetting(key: string, value: unknown, table?: readonly RepoFieldDef[]): RepoSettingCheck
```

**Parameters:**
- `key: string` — The setting being written; 'requiredCoverage' gains its own rule.
- `value: unknown` — The raw value received over the daemon protocol, unknown until checked here; null clears the key.
- `table: readonly RepoFieldDef[]` _(optional)_ — The row table, as today.

**Returns:** `RepoSettingCheck` — Accepted, or refused with 'invalid-value' naming the pattern and the rule it breaks.

**Postconditions:**
- A requiredCoverage value is accepted only as a string within the existing length and control-character limits that holds at least one pattern, patterns separated by semicolons, none starting with '!' or '#', containing a backslash or having a '..' segment.
- The reader applies the same rule, so what can be set can be read.
- Every other key is checked as today.

## 4. Data model changes

### 4.1 `RequiredCoverageSetting, RequiredCoverageSettingReader, StopCause, StopReason, CoverageDecision, StopEvaluator, StopRuleFactory` — new

The sc7 types exactly as sketched, in the language-coverage module, with the factory exported as stopRuleFactory. StopReason.missing names the cause in fixed words, the subject, the path, the language when there is one and the entry's detail, as raw values that a report writer makes safe when it shows them.

**Call sites:**
- `src/workflow/config/repo-config-store.ts:109`

### 4.2 `RepoConfigEntry.requiredCoverage` — field-add

An optional string on the repository's own entry holding the declared patterns separated by semicolons. Absent means nothing is required. It has no global default.

**Call sites:**
- `src/workflow/config/repo-config.ts:39-77`
- `src/daemon/steps/build-step/command-setting.ts:36-47`

### 4.3 `RepoFieldDef.group and the settings row table` — field-modify

A row's group gains the value 'Review', and a local string row 'requiredCoverage' labelled 'Required coverage' is added in it after the policy rows, so the group's rows are contiguous and repo.settings.set can write the key. Today a row's group is Tracker or Build and the screens rely on that, which the next entry changes. The shared catalogue fixture and the row tests gain the new row. Rows other Stories add to the group go after it.

**Call sites:**
- `src/config/repo-fields.ts:42-101`
- `src/config/__tests__/fixtures/repo-fields-catalog.json`
- `src/daemon/repo-settings.ts:452`

### 4.4 `Review section on the three settings screens` — invariant-change

Today the VS Code page keeps only Tracker and Build rows, and the JetBrains section puts every row that is not Build into the tracker block. The VS Code page gains a 'Review' section beside Tracker and Build that shows every row of the group with the text and select controls it already uses, posts edits the same way and stays open across a reload after a save as the Tracker section does. The JetBrains per-repository section gains a review block titled with the repository that shows the group's rows with its existing row controls, and the tracker block no longer takes them. The terminal screen already writes the group's heading. Tracker and Build rows are shown as before.

**Call sites:**
- `vscode-plugin/src/panels/repo-config.ts:116-190`
- `vscode-plugin/src/panels/webview-host.ts:131`
- `jetbrains-plugin/src/main/kotlin/ai/insors/insrc/jetbrains/settings/PerRepoSection.kt:241-282`
- `jetbrains-plugin/src/main/kotlin/ai/insors/insrc/jetbrains/settings/RepoTrackerModel.kt:63-90`
- `src/cli/panes/RepoSettingsModal.tsx:100`

### 4.5 `required-coverage pattern rule` — new

Patterns follow gitignore grammar and are matched with regard to letter case, using the ignore dependency with its case folding switched off, against the repository-relative paths in the ledger's unclaimed files; spaces around a separator and empty segments are dropped. This is the one definition of required coverage, the same for every language: a file is required when it matches a declared pattern and no described language claims it or counts it as its source. The definition is written in the setting's description and in the daemon usage guide.

**Call sites:**
- `src/indexer/file-filter.ts:41`
- `package.json:55`
- `docs/daemon.md:1494`

## 5. Interaction with shared contracts

| Contract | Role | How |
| :--- | :--- | :--- |
| `sc7` | implements | Implements the evaluator, the setting reader and the factory, adds the setting key and its validation, and shows the Review group on all three screens. |
| `sc1` | consumes | Uses the SettingUnreadable marker for a setting that cannot be read, and relies on source files of described languages never being listed as unclaimed. |
| `sc2` | consumes | Reads each entry's state, cause, subject, path, detail and remedy, and the unclaimed files. |

## 6. Error paths

**Error cases**

- **The repository settings file cannot be read or parsed, or a level of it has the wrong shape.** (recoverable)
  - Detection: The reader uses the strict entry read, which reports the failure instead of returning an empty entry.
  - Response: The unreadable marker with the reason; the evaluator turns it into a 'setting-unreadable' stop beside every other reason.
  - User impact: A review never passes on a declaration it could not read, and the user is told to fix the file.
- **The stored value is not a string, or holds an invalid pattern, for example after a hand edit.** (recoverable)
  - Detection: The reader applies the same pattern rule as the validator to the value it read.
  - Response: The unreadable marker naming the value or pattern; the decision stops.
  - User impact: A mistyped declaration is not silently ignored.
- **A value sent to be saved is invalid: empty, only separators, a leading '!' or '#', a backslash, a '..' segment, over the length limit or holding control characters.** (recoverable)
  - Detection: validateRepoSetting splits the value and tests each segment and the whole before anything is written.
  - Response: Refused with 'invalid-value' naming the pattern and rule; the stored value stays.
  - User impact: The user sees on the settings screen why it was not saved.
- **A pattern passes the rule but the matcher rejects it or a path it is asked about.** (recoverable)
  - Detection: Building the matcher and each match run inside a guard.
  - Response: The setting is treated as unreadable, giving a 'setting-unreadable' stop that names the pattern.
  - User impact: An unusable pattern stops the review instead of requiring nothing.
- **The daemon does not answer, or a settings screen cannot load the rows.** (recoverable)
  - Detection: The screens' existing result checks report the failure.
  - Response: The screens show their existing unavailable message and no editable Review row.
  - User impact: A user cannot mistake missing rows for an empty declaration they can overwrite.

**Edge cases**

| Input | Expected |
| :--- | :--- |
| An empty ledger and an empty setting. | Complete with no limits. |
| A ledger holding only private packages, git and tarball sources, an undetermined source and skipped folders and links. | Complete, each listed as a limit. |
| One unrecognised ecosystem marker. | Stopped, naming the ecosystem, the marker's path and what would support it. |
| A recognised project of a kind that is not auditable. | Stopped with cause 'ecosystem-not-audited'. |
| Two packages whose lookup was unavailable and one version that could not be compared. | Three stops, each naming the package. |
| A walk gap beside declared limits. | Stopped on the gap only; the limits are not stops. |
| A declared pattern '**/*.sql' with two unclaimed SQL files and one claimed by a language. | Two stops; the claimed file gives none. |
| A declared pattern naming source files of a registered language, such as '**/*.ts' with a TypeScript language registered. | No stop for those files: they are never listed as unclaimed. |
| A declared pattern naming files only inside a folder that was skipped. | No stop for them; the skipped folder is listed as a limit. |
| A pattern 'ops/*.SH' and a file ops/deploy.sh. | No match, because case counts. |
| Patterns 'db/' and '/Makefile', with spaces around the separator and a trailing semicolon. | Everything under db is required, only the root Makefile is required, and the spaces and empty segment are ignored. |
| A file matching two patterns. | One stop, naming the first pattern. |
| A broad pattern matching thousands of files. | One stop per file; bounding what is shown is the audit's work. |
| The key cleared with null. | Removed from the entry; nothing is required. |
| A repository entry that sets Tracker and Build keys but not requiredCoverage. | Read as no required coverage; the other keys are untouched. |
| A Review row of boolean or enum type added later. | Both IDE screens show it in the Review section with their select control. |

**Invariants to preserve**

- Tracker and Build rows are validated, stored and shown as before on all three screens. [[c1]]
- The group's rows are contiguous in the table, which the terminal screen's headings rely on. [[c3]]
- A setting that cannot be read is never treated as empty or as a default, as the build command setting already behaves. [[c2]]
- Every local row's key stays a field of the repository entry, as the compile-time check requires. [[c1]]
- The catalogue the backend and both clients test against stays one shared fixture. [[c1]]

## 7. Test strategy

**Test framework:** `node:test with node:assert/strict for the backend and the VS Code page; the JetBrains settings tests in Kotlin, run by that plugin's own build`

**Test levels**

- **unit** — Prove the stop rule, the pattern rule, the validator and the reader one rule at a time.
  - Subjects: `evaluate: each stopping cause and state, declared limits, mixed ledgers, setting-unreadable beside other reasons, language independence, sorting and repeats`, `the pattern rule: gitignore forms, case, spaces and empty segments, each refused form, first matching pattern, matcher failure`, `validateRepoSetting for requiredCoverage, and every other key unchanged`, `the reader: absent file, entry and key, unreadable and malformed files, wrong types, invalid stored values, nothing written`
  - Fixtures: `ledgers built in the test files`, `temporary settings files, including malformed ones`
- **integration** — Prove the setting travels the daemon path and appears on each screen.
  - Subjects: `repo.settings.set and repo.settings.get write, refuse, read and clear requiredCoverage`, `the VS Code page renders a Review section with the row, keeps Tracker and Build as before and posts an edit for the key`, `the JetBrains per-repository section shows a review block with the row, keeps it out of the tracker block and writes an edit`, `the terminal settings screen shows a Review heading with the row`
  - Fixtures: `the shared catalogue fixture with the new row`, `the screens' existing stub gateways, extended with a Review row of each type`
- **contract** — Compile-time and catalogue proof that the shapes stay consistent.
  - Subjects: `sc7 types and the factory; the stopping-cause wording is exhaustive over StopCause`, `the catalogue contract tests in the backend, VS Code and JetBrains agree on the new row and group`
  - Fixtures: `a file under src/workflow/language-coverage/__type-tests__ whose @ts-expect-error lines must each be a real error`

**Acceptance mapping**

| Criterion | Proving tests |
| :--- | :--- |
| `ac11` | `stop-evaluator.test.ts: an unrecognised ecosystem stops, naming it, its marker path and what would support it` |
| `ac12` | `stop-evaluator.test.ts: an unestablished graph, a failed language, a refused tooling run, a walk gap and a recognised but not audited project each stop with project, cause and remedy` |
| `ac13` | `required-coverage.test.ts: an unclaimed file stops only when a declared pattern matches it, with the same rule whatever the language`, `required-coverage.test.ts: an empty setting stops nothing` |
| `ac44` | `stop-evaluator.test.ts: an unavailable lookup and an uncomparable version each stop and name the package` |
| `ac34` | `stop-evaluator.test.ts: a ledger of private, git, tarball, undetermined and skipped entries is complete and lists each as a limit` |
| `ac49` | `repo-config.test.ts: the VS Code page shows the Review section and writes a value from it`, `InsrcSettingsTrackerTest.kt: the JetBrains section shows the review block and writes a value from it`, `repo-fields-contract.test.ts: the catalogue the screens read holds the Review group` |

## 8. Migration

**State before:** There is no rule that decides whether a security review's coverage is complete; the review lists unverified items and finishes. The settings table in src/config/repo-fields.ts has rows in the groups Tracker and Build only; the VS Code page keeps only those two groups, the JetBrains section puts every non-Build row in the tracker block, and the terminal screen heads whatever contiguous group it is given. There is no required-coverage setting (s1 analyze bundles).

**State after:** The language-coverage module also holds the stop rule, the required-coverage setting reader and their factory. The settings table has a Review group with the requiredCoverage row, stored in the repository's own entry, validated when set and when read, and shown on all three screens. No review calls the rule yet.

**Zero downtime:** yes — **Data rewrite:** no

**Steps**

1. Add the sc7 types, the evaluator and the pattern rule with their tests; this needs the s1 types in place. — ↩ rollbackable
2. Add the Review group value, the requiredCoverage row, the entry field, the validation rule and the strict reader, and update the shared catalogue fixture and row tests. — ↩ rollbackable
3. Add the Review section to the VS Code page and the JetBrains section with their tests, check the terminal screen, and document the setting in the daemon usage guide. — ↩ rollbackable

**Backward compat:** The settings protocol keeps its shape: repo.settings.get and set gain one key and one group value. An older IDE client shows nothing new in VS Code and lists the row with the tracker rows in JetBrains until it is updated. Existing entries need no change. An older daemon does not use the key if one was written.

## 9. Alternatives considered

### 9.1 a1: Pure evaluator; the setting is one text key of patterns separated by semicolons, shown in a new Review group on all three screens — **CHOSEN**

requiredCoverage is a string row of the existing settings table in a Review group, with gitignore-grammar patterns matched by the ignore package.

The evaluator is a pure function over the ledger and the setting. The setting is stored as one string key in the repository's own entry, holding patterns separated by semicolons; it is added as a row of the existing settings table in a new group named Review, validated when set and again when read, and any stored value that does not parse is unreadable. Patterns follow gitignore grammar and are matched with regard to letter case against the ledger's unclaimed files. The VS Code page and the JetBrains section each gain a Review block that shows every row of the group with the controls they already use for string, boolean and enum rows; the terminal screen shows the group as it shows any other.

### 9.2 a2: Add a list value type to the settings table and store an array

The settings table gains a string-list type, requiredCoverage is stored as an array and every screen learns to edit a list.

The evaluator, matching and Review group are as in the first shape. The settings table, its validator and repo.settings.set gain a list type, the stored value is an array, and the terminal interface, the VS Code page and the JetBrains section each gain a list editor.

**Rejected because:** Changes the settings protocol and adds a list editor in three clients for one setting, which no acceptance criterion asks for; it is only partial on k6.

### 9.3 a3: Exact file paths only

The setting lists exact repository-relative files, with no patterns.

The evaluator and Review group are as in the first shape, but the setting is a semicolon-separated list of exact repository-relative paths compared by equality with the ledger's unclaimed files. No matcher is needed.

**Rejected because:** Drops the path patterns sc7 sketches and leaves new files of a required kind unrequired without anyone noticing, so it is only partial on ac13, sc7 and k12.

## 10. UX

- [UX mock](./ux-mock.html)

## 11. References

- **[[c1]]** `code` `src/config/repo-fields.ts:49` — "readonly group: 'Tracker' | 'Build';"
- **[[c2]]** `code` `src/daemon/steps/build-step/command-setting.ts:41` — "export function readBuildCommandSetting(repoPath: string, configPath: string = repoConfigPath()): BuildCommandSetting | undefined {"
- **[[c3]]** `code` `vscode-plugin/src/panels/repo-config.ts:129` — "const fields = (await deps.repoFields()).filter(field => field.group === 'Tracker' || field.group === 'Build');"
- **[[c4]]** `code` `src/indexer/file-filter.ts:41` — "import ignore from 'ignore';"
- **[[c5]]** `prior-artifact` `.insrc/artifacts/DEF-e2b0c8b9b30b6a93.json`
- **[[c6]]** `prior-artifact` `.insrc/artifacts/HLD-e2b0c8b9b30b6a93.json`

## Citations

- **[[c1]]** `code` `src/config/repo-fields.ts:49` — "readonly group: 'Tracker' | 'Build';"
- **[[c2]]** `code` `src/daemon/steps/build-step/command-setting.ts:41` — "export function readBuildCommandSetting(repoPath: string, configPath: string = repoConfigPath()): BuildCommandSetting | undefined {"
- **[[c3]]** `code` `vscode-plugin/src/panels/repo-config.ts:129` — "const fields = (await deps.repoFields()).filter(field => field.group === 'Tracker' || field.group === 'Build');"
- **[[c4]]** `code` `src/indexer/file-filter.ts:41` — "import ignore from 'ignore';"
- **[[c5]]** `prior-artifact` `.insrc/artifacts/DEF-e2b0c8b9b30b6a93.json`
- **[[c6]]** `prior-artifact` `.insrc/artifacts/HLD-e2b0c8b9b30b6a93.json`
