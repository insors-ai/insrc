<!-- insrc:artifact LLD-56dbacf7c5b20de4-s4 -->

# LLD: STORY-56dbacf7c5b20de4-s4 — Decide when required coverage is missing

## Summary

**Epic:** `shared-language-coverage-foundation-reviews`
**HLD base run:** `wf-1796365658678-tibrqm`
**HLD effective hash:** `a299926f9605...`

This Story builds the one rule that decides whether a review's coverage is complete or must stop, naming each thing that is missing and what would resolve it. Declared limits such as private packages are listed and do not stop. It also adds the per-repository setting in which a user declares files that must be covered; the setting is empty by default, and one that cannot be read stops the review. Nothing in a review calls it yet.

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
10. [References](#10-references)
11. [Open questions](#11-open-questions)

## 1. Epic impact analysis

**Does not apply**: No Story of this Epic has an approved BUILD yet, so there is nothing already built to analyse.

## 2. HLD context

> See **HLD-56dbacf7c5b20de4** § 2. Framework summary

**Rollout phase:** Phase D — the stop decision
**Owns:** `sc7` (Stop decision and required coverage)
**Consumes:** `sc1` (LanguageUnit contract), `sc2` (Coverage ledger vocabulary)

**Adjacent scope (owned by other stories — do NOT implement here):**
- `s1`: The descriptor schema and its checker, the registry's storage and refusal messages, the schema-version rule, the default tooling session provider that refuses everything, the named version schemes behind VersionComparers, the contents and versioning of the marker catalogue, and the draft Gradle and Go units used in tests to check the schema before it is frozen. — owns `sc1`, `sc2`, `sc3`, `sc4`
- `s2`: How the walk visits the repository (skip directory names, links not followed, depth bound, unreadable folders recorded), how claims are attributed, how a hook is guarded and abandoned at its declared time limit and its session closed, how a changed checkout is recorded as a failure, how files read are tracked, and the sort that makes registration order irrelevant. — owns `sc5`
- `s3`: The rules that put each entry under exactly one heading, heading wording, the explicit all-audited line and the rendered text. It reads only the ledger. — owns `sc6`
- `s5`: The advisory service choice and batching, the provenance-to-outcome rules, how mirror declarations are stored and read, matching a version against an affected range with the unit's comparer, and the retry and timeout behaviour that makes a lookup unavailable. — owns `sc8`
- `s6`: The permission setting and its default, the isolated runner behind a session (private workspace, read-only checkout, environment), the check that the checkout is unchanged on close, and the guidance that tells the user how to enable permission. — owns `sc9`
- `s7`: How the build gate, the package tool and the analyzer are switched to the contents query for described languages while keeping their present paths for npm, pip-family and cargo until each is migrated, characterization tests that pin those paths, and tests that show the contents query and gathering give the same claims for a described language. — owns `sc10`
- `s9`: The order of the audit; how each advisory outcome becomes a ledger entry; how the content identity is computed with the existing content-identity function before and after the audit and over which files; changing the review rounds and report to take a complete audit where they take the previous collector's evidence today (identity re-verification and receipt identity, matched advisories as findings, the coverage section and limits where the unverified list is); the stopped response of the security review step; removing the handler's call to the previous collector, with no flag. The previous collector and its helpers are left in the repository unused by the review, for the TypeScript, Python and Rust epics to reuse or delete. — owns `sc11`
- `s8`: The case list and fixture layout, how a missing real tool makes a case skipped, the rule that a language is not declared complete from skipped cases alone, and the report language epics attach to their approvals. — owns `sc12`

## 3. Contract details

**Surface level:** internal-shared

### 3.1 `StopEvaluator.evaluate`

```typescript
evaluate(ledger: CoverageLedger, setting: RequiredCoverageSetting | SettingUnreadable): CoverageDecision
```

**Parameters:**
- `ledger: CoverageLedger` — Every coverage outcome of one audit.
- `setting: RequiredCoverageSetting | SettingUnreadable` — The repository's required-coverage declaration, or the fact that it could not be read.

**Returns:** `CoverageDecision` — 'stopped' with every reason when anything requires a stop; otherwise 'complete' with the declared limits.

**Postconditions:**
- Every entry whose state is neither audited nor in-repository and whose cause is not 'declared-limit' gives a stop with that cause, its subject and path, a statement of what is missing and the entry's remedy.
- Entries whose cause is 'declared-limit' never stop; in a complete decision each is listed as a limit.
- Every unclaimed file matching a declared pattern gives one stop with cause 'required-coverage-missing', that file as the path and the first matching pattern as the subject.
- An unreadable setting gives a stop with cause 'setting-unreadable' in addition to every other reason.
- The rule never depends on which language an entry belongs to.
- Stops and limits are sorted by path, subject and cause, identical ones appear once, and the same inputs give the same decision.

### 3.2 `RequiredCoverageSettingReader.read`

```typescript
read(repoPath: string): RequiredCoverageSetting | SettingUnreadable
```

**Parameters:**
- `repoPath: string` — The registered repository's path, as the key of its entry.

**Returns:** `RequiredCoverageSetting | SettingUnreadable` — The declared patterns; an empty list when the file or the entry or the key is absent; the unreadable marker with a reason otherwise.

**Postconditions:**
- A file that cannot be read or parsed, a level of the wrong shape, a value that is not a string and a value holding an invalid pattern all give the unreadable marker, never an empty list.
- The reader writes nothing.

### 3.3 `validateRepoSetting`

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

### 4.1 `RequiredCoverageSetting, RequiredCoverageSettingReader, StopCause, StopReason, CoverageDecision, StopEvaluator` — new

The sc7 types exactly as sketched, in the language-coverage module. StopReason.missing names the cause in fixed words, the subject, the path, the language when there is one and the entry's detail.

**Call sites:**
- `src/daemon/steps/build-step/command-setting.ts:36-47`

### 4.2 `RepoConfigEntry.requiredCoverage` — field-add

An optional string on the repository's own entry holding the declared patterns separated by semicolons. Absent means nothing is required. It has no global default.

**Call sites:**
- `src/workflow/config/repo-config.ts:39`
- `src/workflow/config/repo-config-store.ts:84-118`

### 4.3 `RepoFieldDef.group and the settings row table` — field-modify

The group of a row gains the value 'Review', and a local string row 'requiredCoverage' is added in it, so repo.settings.set can write the key. Today a row's group is Tracker or Build and clients rely on that: the VS Code panel shows only those two groups and the JetBrains section lists any other group with the tracker rows. The shared catalogue fixture and the row tests are updated with the new row.

**Call sites:**
- `src/config/repo-fields.ts:42-108`
- `vscode-plugin/src/panels/repo-config.ts:129`
- `src/config/__tests__/fixtures/repo-fields-catalog.json`

### 4.4 `required-coverage pattern rule` — new

Patterns follow gitignore grammar, matched case-sensitively with the existing ignore dependency against the repository-relative paths in the ledger's unclaimed files. This is the one definition of required coverage: a file is required when it matches a declared pattern, and it is covered when a registered language claims it, so that it is no longer unclaimed. The definition is written where the setting row is described and in the daemon usage guide.

**Call sites:**
- `src/indexer/file-filter.ts:41`
- `src/config/repo-fields.ts:182-212`

## 5. Interaction with shared contracts

| Contract | Role | How |
| :--- | :--- | :--- |
| `sc7` | implements | Implements StopEvaluator and RequiredCoverageSettingReader, the requiredCoverage setting and its validation. |
| `sc1` | consumes | Returns SettingUnreadable for any setting that cannot be read, following the rule that it is never treated as empty. |
| `sc2` | consumes | Reads each entry's state, cause, subject, path and remedy, and the unclaimed files. It relies on writers giving every declared limit the cause 'declared-limit' and every marker entry a remedy saying what would make the ecosystem supported. |

## 6. Error paths

**Error cases**

- **The settings file cannot be read, is not valid JSON or has the wrong shape at the repository's level.** (recoverable)
  - Detection: readRepoEntry answers not ok with the level it failed at; only a missing file counts as empty.
  - Response: read gives the unreadable marker with that reason, and evaluate adds a 'setting-unreadable' stop.
  - User impact: The review stops and says the setting must be repaired, instead of running as if nothing were required.
- **The stored requiredCoverage value is not a string, as a hand edit writing an array would make it.** (recoverable)
  - Detection: read checks the value's type before parsing it.
  - Response: The unreadable marker naming the key and the type found.
  - User impact: A declaration written in the wrong form is never silently ignored.
- **The stored value holds a pattern that breaks the rule, such as a negation, a backslash path or a '..' segment, or holds no pattern at all.** (recoverable)
  - Detection: read applies the same pattern rule as validation to every segment between semicolons.
  - Response: The unreadable marker naming the pattern and the rule.
  - User impact: A pattern that could never match, or would remove another declaration, stops the review rather than weakening it.
- **A user tries to set an invalid value.** (recoverable)
  - Detection: validateRepoSetting parses the value with the pattern rule before anything is written.
  - Response: repo.settings.set refuses with invalid-value naming the pattern; the stored value is unchanged.
  - User impact: The mistake is reported when it is made.
- **A ledger entry carries a state that is not audited or in-repository with a cause the rule does not list, as untyped code could produce.** (recoverable)
  - Detection: The rule tests for the one cause that does not stop, 'declared-limit', rather than listing the causes that do.
  - Response: The entry stops the review with its cause carried through.
  - User impact: An unknown gap fails safe.

**Edge cases**

| Input | Expected |
| :--- | :--- |
| A ledger with only audited and in-repository entries and an empty setting. | complete with no limits. |
| A ledger whose only gaps are declared limits for private packages, git and tarball sources, an undeclared proxy and an undetermined source. | complete, each listed as a limit with its reason; none is reported as audited. |
| Declared limits together with one real gap. | stopped, naming the real gap only. |
| An empty setting and many unclaimed files. | No stop for any of them. |
| A declared pattern that matches no unclaimed file. | No stop: nothing required is uncovered. |
| A declared pattern matching files that a registered language claims. | No stop, because claimed files are not unclaimed. |
| A pattern matching ordinary source files of a described language. | Each of those files stops the review, since no language claims them; the remedy says to claim them or change the setting. |
| A pattern naming files under a directory the walk skips. | No stop, because such files never appear in the ledger. |
| A pattern naming a directory, or without a slash. | Gitignore meaning: files beneath the directory match, and a pattern without a slash matches at any depth. |
| A file matching two declared patterns. | One stop, naming the first pattern. |
| A file name differing only in case from a pattern. | No match. |
| Several gaps for several languages and projects. | One stop each, sorted by path, subject and cause. |

**Invariants to preserve**

- Only a missing settings file or an absent key is empty; any other failure to read is reported, as readRepoEntry and the build command reader already do. [[c1]]
- The build command settings and their reader behave as before. [[c2]]
- Every existing setting is validated as today; the new rule applies to its own key only. [[c3]]
- The tracker and build rows the clients already show keep their keys, labels and groups. [[c4]]

## 7. Test strategy

**Test framework:** `node:test with node:assert/strict, run through npm test; settings tests use a temporary repo-config.json, and the client contract tests read the shared catalogue fixture`

**Test levels**

- **unit** — Prove the stop rule, the pattern rule and the reader one case at a time.
  - Subjects: `StopEvaluator.evaluate: every cause stops, declared limits do not, audited and in-repository are ignored, required-coverage matches, unreadable setting, ordering and repeats, language independence`, `pattern parsing and matching: separators, rejected forms, gitignore meaning, case sensitivity`, `RequiredCoverageSettingReader.read: absent file, absent entry, absent key, valid value, unreadable file, invalid JSON, wrong types and invalid patterns`, `validateRepoSetting for requiredCoverage and unchanged checks for existing keys`
  - Fixtures: `ledgers built in the test files`, `temporary repo-config.json files, including malformed ones`
- **integration** — Prove a value set through the daemon's settings method is the value the reader returns.
  - Subjects: `repo.settings.set with requiredCoverage followed by read, including clearing it and a refused value`
  - Fixtures: `the existing repo settings test harness with a temporary config path`
- **contract** — Compile-time proof of the sc7 shapes and the settings key list, and the shared catalogue fixture agreeing with the row table.
  - Subjects: `StopCause excludes 'declared-limit', CoverageDecision is a two-member union, requiredCoverage is a RepoConfigEntry key`, `the shared catalogue fixture equals the row table in the terminal, VS Code and JetBrains contract tests`
  - Fixtures: `a file under src/workflow/language-coverage/__type-tests__`, `the updated repo-fields-catalog.json`

**Acceptance mapping**

| Criterion | Proving tests |
| :--- | :--- |
| `ac11` | `stop-evaluator.test.ts: an unrecognised ecosystem stops, naming the ecosystem, its marker path and what would support it` |
| `ac12` | `stop-evaluator.test.ts: a graph not established, a failed language and a refused tooling run each stop, naming the project, cause and remedy` |
| `ac13` | `stop-evaluator.test.ts: an unclaimed file stops only when a declared pattern matches it, whatever the language`, `required-coverage.test.ts: the default is empty and a set value is read back` |
| `ac44` | `stop-evaluator.test.ts: unavailable lookups and uncomparable versions stop, naming each affected package` |
| `ac34` | `stop-evaluator.test.ts: a ledger with only declared limits is complete and lists each limit, none as audited` |

## 8. Migration

**State before:** Per-repository settings are keys of the repository's entry in repo-config.json, declared as rows in one table with the groups Tracker and Build, validated and written by repo.settings.set, and read strictly: the build command reader refuses to fall back on a setting it cannot read. No setting declares required coverage and nothing decides from a coverage ledger whether a review must stop (s1 analyze bundles).

**State after:** The language-coverage module holds the stop rule and the required-coverage reader. The repository's entry may hold requiredCoverage, set through the existing settings method under a new Review group and listed in the shared catalogue. No review calls the rule yet, and the existing settings behave as before.

**Zero downtime:** yes — **Data rewrite:** no

**Steps**

1. Add the sc7 types and the stop rule with their tests; this needs the s1 vocabulary types in place. — ↩ rollbackable
2. Add the optional entry key, the pattern rule, its validation and the strict reader with their tests. — ↩ rollbackable
3. Add the Review row to the settings table, update the shared catalogue fixture and the three clients' contract tests, and write the definition of required coverage into the daemon usage guide. — ↩ rollbackable

**Backward compat:** The setting is additive and absent by default, so no existing repository changes behaviour and no stored data is rewritten. The settings catalogue gains one row in a new group: the terminal interface shows it, the VS Code panel does not show rows outside Tracker and Build, and the JetBrains section lists it with the tracker rows. Existing rows keep their keys, labels and groups. A repository file holding the key is read without error by an older daemon, which ignores it.

## 9. Alternatives considered

### 9.1 a1: Pure evaluator; the setting is one text key holding patterns separated by semicolons — **CHOSEN**

requiredCoverage is a string key of the repository's entry, set through the existing settings table, with gitignore-grammar patterns matched by the ignore package the repository already uses.

The evaluator is a pure function over the ledger and the setting. The setting is stored as one string key in the repository's own entry, holding patterns separated by semicolons; it is added as a row of the existing settings table, validated when set and validated again when read, and any stored value that does not parse is unreadable. Patterns follow gitignore grammar and are matched case-sensitively against the ledger's unclaimed files with the existing ignore package.

### 9.2 a2: Add a list value type to the settings table and store an array

The settings table gains a string-list type, requiredCoverage is stored as an array of patterns, and every client learns to edit a list.

The evaluator and matching are as in the first shape. The settings table, its validator and repo.settings.set gain a list type, the stored value is an array, and the terminal interface, the VS Code panel and the JetBrains settings section each gain a list editor for it.

**Rejected because:** It changes the settings protocol and three client editors for one setting, which no Story's boundary covers.

### 9.3 a3: Exact file paths only

The setting lists exact repository-relative files, with no patterns.

The evaluator is as in the first shape, but the setting is a semicolon-separated list of exact repository-relative paths compared by equality with the ledger's unclaimed files. No matcher is needed.

**Rejected because:** It drops the path globs sc7 sketches and leaves new files of a required kind unrequired without anyone noticing.

## 10. References

- **[[c1]]** `code` `src/workflow/config/repo-config-store.ts:109` — "export function readRepoEntry(repoPath: string, configPath: string = repoConfigPath()): ReadResult {"
- **[[c2]]** `code` `src/daemon/steps/build-step/command-setting.ts:41` — "export function readBuildCommandSetting(repoPath: string, configPath: string = repoConfigPath()): BuildCommandSetting | undefined {"
- **[[c3]]** `code` `src/config/repo-fields.ts:175` — "export function validateRepoSetting(key: string, value: unknown, table: readonly RepoFieldDef[] = REPO_TRACKER_FIELDS): RepoSettingCheck {"
- **[[c4]]** `code` `vscode-plugin/src/panels/repo-config.ts:129` — "const fields = (await deps.repoFields()).filter(field => field.group === 'Tracker' || field.group === 'Build');"
- **[[c5]]** `code` `src/indexer/file-filter.ts:41` — "import ignore from 'ignore';"
- **[[c6]]** `prior-artifact` `.insrc/artifacts/HLD-56dbacf7c5b20de4.json`
- **[[c7]]** `prior-artifact` `.insrc/artifacts/DEF-56dbacf7c5b20de4.json`

## 11. Open questions

- Review settings in the IDE clients: this Story adds a 'Review' settings group that the VS Code panel will not show and the JetBrains section will list with the tracker rows. The mirror and tooling-permission settings of later Stories will use the same group. Decide which Story updates both plugins to show it.
- Source files can be declared required: because languages claim only manifests and lockfiles, a pattern such as '**/*.ts' stops every review of a TypeScript repository. Confirm that this is the intended meaning, or ask for language descriptions to declare their source file suffixes (an HLD amendment).
- Declared files under skipped directories are never seen, so a pattern naming them has no effect and does not stop.
- A required file gives one stop each, so a broad pattern can produce thousands; the audit design has to bound how they are shown.
