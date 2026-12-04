<!-- insrc:artifact LLD-56dbacf7c5b20de4-s7 -->

# LLD: STORY-56dbacf7c5b20de4-s7 — Reviewers and maintainers get one answer about which languages a repository contains

## Summary

**Epic:** `shared-language-coverage-foundation-reviews`
**HLD base run:** `wf-1796365658678-tibrqm`
**HLD effective hash:** `a299926f9605...`

This Story gives the build gate, the package tool and the analyzer one question about the registered languages: which projects a repository holds and how their tests are named and run, answered by the same claiming the security review uses and without running any hook. Each tool uses the answer only where a registered language claims what it is asking about and otherwise behaves as it does today. While no language is registered, nothing changes.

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

**Rollout phase:** Phase C — the report and one answer about a repository
**Owns:** `sc10` (Repository contents query)
**Consumes:** `sc1` (LanguageUnit contract), `sc5` (Gathering contract)

**Adjacent scope (owned by other stories — do NOT implement here):**
- `s1`: The descriptor schema and its checker, the registry's storage and refusal messages, the schema-version rule, the default tooling session provider that refuses everything, the named version schemes behind VersionComparers, the contents and versioning of the marker catalogue, and the draft Gradle and Go units used in tests to check the schema before it is frozen. — owns `sc1`, `sc2`, `sc3`, `sc4`
- `s2`: How the walk visits the repository (skip directory names, links not followed, depth bound, unreadable folders recorded), how claims are attributed, how a hook is guarded and abandoned at its declared time limit and its session closed, how a changed checkout is recorded as a failure, how files read are tracked, and the sort that makes registration order irrelevant. — owns `sc5`
- `s3`: The rules that put each entry under exactly one heading, heading wording, the explicit all-audited line and the rendered text. It reads only the ledger. — owns `sc6`
- `s4`: The definition of which causes stop and which are limits, the wording of what is missing, how the required-coverage setting is stored in the repository's entry, validated and read, and the refusal to treat an unreadable setting as empty. It only decides: it calls no gatherer or service and is wired into no review. — owns `sc7`
- `s5`: The advisory service choice and batching, the provenance-to-outcome rules, how mirror declarations are stored and read, matching a version against an affected range with the unit's comparer, and the retry and timeout behaviour that makes a lookup unavailable. — owns `sc8`
- `s6`: The permission setting and its default, the isolated runner behind a session (private workspace, read-only checkout, environment), the check that the checkout is unchanged on close, and the guidance that tells the user how to enable permission. — owns `sc9`
- `s9`: The order of the audit; how each advisory outcome becomes a ledger entry; how the content identity is computed with the existing content-identity function before and after the audit and over which files; changing the review rounds and report to take a complete audit where they take the previous collector's evidence today (identity re-verification and receipt identity, matched advisories as findings, the coverage section and limits where the unverified list is); the stopped response of the security review step; removing the handler's call to the previous collector, with no flag. The previous collector and its helpers are left in the repository unused by the review, for the TypeScript, Python and Rust epics to reuse or delete. — owns `sc11`
- `s8`: The case list and fixture layout, how a missing real tool makes a case skipped, the rule that a language is not declared complete from skipped cases alone, and the report language epics attach to their approvals. — owns `sc12`

## 3. Contract details

**Surface level:** internal-shared

### 3.1 `RepositoryContentsQuery.contentsOf`

```typescript
contentsOf(repoPath: string, scope: 'root-only' | 'whole-repository'): Promise<RepositoryContents>
```

**Parameters:**
- `repoPath: string` — Absolute path of the directory asked about.
- `scope: 'root-only' | 'whole-repository'` — Whether only projects at that directory count, or all beneath it.

**Returns:** `Promise<RepositoryContents>` — The claimed projects in the scope; the test naming patterns of each language with such a project; and one commands record per language and directory, from the description.

**Errors:**
- `none thrown` when A directory that cannot be walked answers with whatever was claimed, possibly nothing; the gaps are logged.

**Postconditions:**
- No hook is called and no tooling session is asked for.
- The projects are exactly those gathering's claim reports for the same state, filtered by scope.
- With no registered unit the answer is empty and nothing is read.
- Results are sorted and do not depend on registration order.

### 3.2 `resolveCommandProfile`

```typescript
resolveCommandProfile(phase: 'implement' | 'validate', repoPath: string, configPath?: string): Promise<{ readonly ok: true; readonly profile: CommandProfile } | { readonly ok: false; readonly error: BuildStepError }>
```

**Parameters:**
- `phase: 'implement' | 'validate'` — The build phase, as today.
- `repoPath: string` — The repository.
- `configPath: string` _(optional)_ — The settings file, as today.

**Returns:** `Promise<{ readonly ok: true; readonly profile: CommandProfile } | { readonly ok: false; readonly error: BuildStepError }>` — The profile the phase is gated by, now resolved with the repository's described contents.

**Errors:**
- `BuildStepError` when An invalid or unreadable command setting, as today.

**Postconditions:**
- A repository command setting still wins over any default.
- When any root marker of the present rule is claimed by no registered language, or no registered language claims the root, the profile is exactly today's.
- When exactly one registered language claims the root and every present root marker is among its claimed files, its description gives the test file naming, and, without a setting, the commands and result format with source 'language-description'; if it states only one of the two commands the source is 'none' with that reason.
- When two or more registered languages claim the root and no marker is unclaimed, there are no default commands and the reason names them.

### 3.3 `detectManager`

```typescript
detectManager(cwd: string): Promise<Manager | undefined>
```

**Parameters:**
- `cwd: string` — The package tool's working directory.

**Returns:** `Promise<Manager | undefined>` — The manager to use, or undefined.

**Postconditions:**
- When registered languages claim files at cwd that the present rule looks for, their project kinds that are manager names decide: exactly one is used, several give undefined, none falls back to the present rule.
- Otherwise the present precedence decides, unchanged.
- When nothing is detected and registered languages claim projects at cwd, the tool's failure names each language and project kind and says it has no commands for it.
- A manager passed explicitly is used as today.

### 3.4 `runTestLocate`

```typescript
runTestLocate(exp: Exploration, ctx: ExplorationRunnerContext): Promise<TestLocateOutput>
```

**Parameters:**
- `exp: Exploration` — The exploration, as today.
- `ctx: ExplorationRunnerContext` — The runner context, as today.

**Returns:** `Promise<TestLocateOutput>` — The same output, with described test files included.

**Postconditions:**
- Every file counted as a test today is still counted.
- A file is also counted when it lies under a registered language's project and matches one of that language's naming patterns against its repository-relative path.

## 4. Data model changes

### 4.1 `RepositoryContents, RepositoryContentsQuery` — new

The sc10 types exactly as sketched, in the language-coverage module, implemented over gathering's claim with the shipped registry, the marker catalogue and the refusing tooling provider.

**Call sites:**
- `src/daemon/steps/build-step/validation-checks.ts:77-124`
- `src/daemon/tools/builtins/pkg/index.ts:58-88`
- `src/analyze/explore/test-locate.ts:95-115`

### 4.2 `CommandProfile` — field-modify

It gains an optional languageId and optional testFilePatterns, and its commandsSource gains 'language-description'. The rule that commands are empty exactly when the source is 'none' is kept. Where testFilePatterns are present they decide which touched files are tests, wherever the build gate asks today whether a project names its own test files, and the implement and validate prompts name the description's commands.

**Call sites:**
- `src/daemon/steps/build-step/validation-checks.ts:77-124`
- `src/daemon/steps/build-step/validation-checks.ts:352-362`

### 4.3 `command profile resolution` — invariant-change

commandProfileOf and resolveCommandProfile are synchronous today and become asynchronous, and the check-plan and prompt functions that default to resolving a profile themselves take it from their caller, so every part of a phase uses the one resolved at its start. detectProjectType itself is unchanged.

**Call sites:**
- `src/daemon/steps/build-step/validation-checks.ts:894-904`
- `src/daemon/steps/build-step/validation-checks.ts:352-362`

### 4.4 `build setup shown in repository settings` — field-modify

For a repository whose root a registered language claims under the same rule, the setup reports source 'language-description' and offers no typical commands, and adding the repository stores no defaults over it. Otherwise it is as today.

**Call sites:**
- `src/daemon/repo-settings.ts:194`
- `src/daemon/repo-settings.ts:226`

### 4.5 `package tool detection` — invariant-change

The fixed lockfile precedence applies only to files no registered language claims; claimed ones are decided by the claiming descriptions without precedence.

**Call sites:**
- `src/daemon/tools/builtins/pkg/index.ts:41-52`
- `src/daemon/tools/builtins/pkg/index.ts:58-88`

### 4.6 `analyzer test-file rule` — invariant-change

The generic path and stem patterns stay for every file; described naming patterns add to them under that language's projects.

**Call sites:**
- `src/analyze/explore/test-locate.ts:47-48`
- `src/analyze/explore/test-locate.ts:95-115`

## 5. Interaction with shared contracts

| Contract | Role | How |
| :--- | :--- | :--- |
| `sc10` | implements | Implements RepositoryContentsQuery and switches the build gate, the package tool and the analyzer to it for what registered languages claim. |
| `sc5` | consumes | Calls Gatherer.claim only; it never gathers. |
| `sc1` | consumes | Reads descriptions through the registry. It needs two statements from the s1 design: one shipped registry, built from the repository's list of language units and empty today, that every consumer reads; and that a testFileNaming pattern is matched against a repository-relative path written with '/'. |

## 6. Error paths

**Error cases**

- **The directory asked about is missing or cannot be walked in whole or part.** (recoverable)
  - Detection: Gathering's claim answers with walk-incomplete entries, which the query counts.
  - Response: The answer holds whatever was claimed and the gaps are logged; each tool then behaves as it does for what is not claimed.
  - User impact: A tool may fall back to its present behaviour for an unreadable part; the security review, which reads the entries, still stops on it.
- **The contents query fails unexpectedly while a tool is asking.** (recoverable)
  - Detection: The call is awaited inside the tool's existing error handling.
  - Response: The build phase returns its error and does not gate on a guessed profile; the package tool and the analyzer report the failure in their existing result.
  - User impact: A fault is visible and no wrong commands are run.
- **A registered language's description gives a test command but no typecheck command, or the reverse.** (recoverable)
  - Detection: Resolution checks both commands of the claiming description before using them.
  - Response: The source is 'none' with the reason naming the language and the missing command.
  - User impact: The gate says why it has nothing to run instead of running half a check; setting both commands in the repository resolves it.
- **Two or more registered languages claim the root and no marker is left unclaimed.** (recoverable)
  - Detection: Resolution counts the distinct languages among root projects.
  - Response: No default commands, project source 'none', with the languages named.
  - User impact: The owner states the commands in the repository settings; neither language is preferred.
- **Registered languages claim a package-tool directory with several manager project kinds.** (recoverable)
  - Detection: detectManager collects the distinct claimed kinds that are manager names.
  - Response: No manager is detected and the failure asks for an explicit one, naming the claims.
  - User impact: The user chooses rather than having one chosen by order.
- **A registered language the package tool has no commands for claims the directory.** (terminal)
  - Detection: detectManager finds nothing and the described projects at cwd are non-empty.
  - Response: The failure names the language and project kind and says the package tool cannot operate on it.
  - User impact: The same languages are reported as elsewhere, with an honest limit.

**Edge cases**

| Input | Expected |
| :--- | :--- |
| No language is registered. | Every tool behaves byte for byte as today, and the query reads nothing. |
| A Node repository with no registered language claiming its files. | Exactly today's gate, package detection and test rule, whatever other languages are registered. |
| A root holding package.json, claimed by nothing, and a registered language's file. | Today's profile, because a root marker is unclaimed. |
| A root claimed by one registered language whose markers the present rule lists, such as a Gradle build file. | Its description's commands and test naming. |
| A repository command setting on a repository a registered language claims at the root. | The setting's commands, with the description's test file naming. |
| A registered language claiming only a subdirectory. | The build gate's root profile is today's; the analyzer counts its test files under that subdirectory. |
| A file matching both the analyzer's generic rule and a described pattern. | Counted once. |
| A described pattern matching a file outside that language's projects. | Not counted because of that pattern. |
| The package tool run in a directory that is not a registered repository. | The query answers for that directory all the same. |
| Adding a repository whose root a registered language claims. | No typical commands are stored over its description. |

**Invariants to preserve**

- A root with markers of two types gets no guessed type or default commands. [[c1]]
- A repository command setting wins over any default, and an invalid or unreadable one is an error before anything runs. [[c1]]
- The package tool's lockfile precedence and bare-manifest rules are unchanged for files no registered language claims. [[c2]]
- Every file the analyzer counts as a test today is still counted, and ignored files stay left out. [[c3]]
- A project's default commands come from its type or description, never from guessing at a subdirectory. [[c1]]

## 7. Test strategy

**Test framework:** `node:test with node:assert/strict, run through npm test; fixture repositories are built in temporary directories`

**Test levels**

- **unit** — Pin today's behaviour of the three tools before changing them, then prove the described cases.
  - Subjects: `characterization: detectProjectType, command profiles, trivial-route test files, detectManager and the analyzer's test matching for npm, pip-family and cargo fixtures, run with no unit and with an unrelated unit registered`, `contentsOf: empty registry reads nothing, root-only and whole-repository scope, patterns and commands per language and directory, no hook called, order independence`, `profile resolution: setting wins, one claiming language, unclaimed marker, two languages, one command only`, `package detection: claimed manager kinds, several, none, and the failure naming an unsupported language`, `analyzer: described patterns add under that language's projects only`, `repository settings setup and add for a described root`
  - Fixtures: `temporary repositories for each layout`, `stub units built from the s1 draft descriptors plus one that claims package.json`, `the existing indexed-entity fixtures of the analyzer tests`
- **integration** — Prove one described language gets the same answer from all four askers.
  - Subjects: `for a stub language added by description alone: gathering's claim, the build gate profile, the package tool's detection message and the analyzer's test files agree on the project, its commands and its test naming, with no tool-specific code for it`
  - Fixtures: `a stub description of an invented language registered only in the test`, `a fixture repository in that language`
- **contract** — Compile-time proof of the sc10 shapes and that every caller of profile resolution awaits it.
  - Subjects: `RepositoryContents and RepositoryContentsQuery shapes; the asynchronous profile signature at every caller`
  - Fixtures: `a file under src/workflow/language-coverage/__type-tests__`

**Acceptance mapping**

| Criterion | Proving tests |
| :--- | :--- |
| `ac22` | `one-answer.test.ts: a described language gives the same projects to gathering and the contents query, and the same commands and test naming to the build gate and the analyzer`, `contents-query.test.ts: the contents query's projects equal claim's for the same fixture` |
| `ac23` | `legacy-behaviour.test.ts: build gate, package tool and analyzer answers for npm, pip-family and cargo fixtures are unchanged with no unit and with an unrelated unit registered` |
| `ac24` | `one-answer.test.ts: an invented language registered by description alone is answered by all four with no code naming it` |

## 8. Migration

**State before:** The build gate tells a project's type from root markers and gives default commands to Node alone, resolving its profile synchronously; the package tool picks one of eight managers by a fixed lockfile precedence; the analyzer applies one generic test-file pattern to every language; the repository settings suggest typical commands by type (s1 analyze bundles).

**State after:** A contents query over gathering's claim exists, and the build gate, repository settings, package tool and analyzer use it for what registered languages claim. While no language is registered each behaves as before. Profile resolution is asynchronous.

**Zero downtime:** yes — **Data rewrite:** no

**Steps**

1. Add characterization tests that pin the present answers of the build gate, repository settings, package tool and analyzer for npm, pip-family and cargo fixtures. — ↩ rollbackable
2. Add the contents query over gathering's claim with its tests; this needs gathering and the shipped registry in place. — ↩ rollbackable
3. Make profile resolution asynchronous at every caller with no change of behaviour, keeping the characterization tests passing. — ↩ rollbackable
4. Switch the build gate and repository settings, then the package tool, then the analyzer, to the query for claimed cases, each with its tests, and add the one-answer tests. — ↩ rollbackable

**Backward compat:** With no registered language every answer is unchanged. The profile resolution functions change from synchronous to asynchronous inside the daemon. The repository settings payload can carry the source 'language-description', which only appears once a language is registered; the JetBrains settings model treats any source other than 'none' as having commands.

## 9. Alternatives considered

### 9.1 a1: Answer from gathering's claim, and switch a tool only where a described language claims what it asks about — **CHOSEN**

contentsOf is a thin view over sc5's claim, and each tool keeps its present path unless a registered language claims the thing in question.

contentsOf calls the gatherer's claim, which runs no hook, keeps the projects in the asked scope, and adds each claiming language's test naming and commands from its description; with no registered unit it answers empty without walking. The build gate uses a language's description only for a root claimed by exactly one described language with no legacy marker left unclaimed; the package tool uses a described project kind only where it is one of its known managers and otherwise names the described project it cannot operate on; the analyzer additionally counts files matching a described language's test naming under that language's projects.

### 9.2 a2: Give contentsOf its own light scanner

contentsOf reads only the directories it needs and applies the claim rules itself.

contentsOf lists the root, or walks the repository for the whole scope, with its own small scanner that applies each descriptor's claim rules and skip names. The tools switch as in the first shape.

**Rejected because:** A second implementation of claiming can drift from gathering, and the Story is given gathering's claim to consume.

### 9.3 a3: Merge described markers into each tool's existing tables

At start-up each tool's own marker and pattern tables are extended with the descriptors' file names and patterns.

No query is built. The build gate's marker table, the package tool's manager detection and the analyzer's test pattern each read the registered descriptors and add their claimed file names and test naming to their existing tables; the commands come from the descriptor.

**Rejected because:** Each tool would keep claiming its own way, so a described language could get different answers, and the one query the HLD asks for would not exist.

## 10. References

- **[[c1]]** `code` `src/daemon/steps/build-step/validation-checks.ts:353` — "export function commandProfileOf(repoPath: string, configPath?: string): CommandProfile {"
- **[[c2]]** `code` `src/daemon/tools/builtins/pkg/index.ts:58` — "async function detectManager(cwd: string): Promise<Manager | undefined> {"
- **[[c3]]** `code` `src/analyze/explore/test-locate.ts:47` — "const TEST_PATH_RX = /(^|\/)(tests?|__tests__|test|spec|specs)\/|(^|\/)(test_|spec_)/i;"
- **[[c4]]** `prior-artifact` `.insrc/artifacts/HLD-56dbacf7c5b20de4.json`
- **[[c5]]** `prior-artifact` `.insrc/artifacts/DEF-56dbacf7c5b20de4.json`

## 11. Open questions

- s1 design change needed: one shipped registry, built from the repository's list of language units and empty today, must exist for every consumer to read, and a testFileNaming pattern must be stated as matched against a repository-relative path.
- Source files of a language: without declared source file suffixes the analyzer can only add described test files to its general rule, so it can count more test files than the build gate. Adding sourceSuffixes to the language description (an HLD amendment) would close this, and would also let the coverage report and required coverage leave out the source files of described languages. Decide.
- A root-only question walks the whole directory once any language is registered, including a large directory the package tool is run in. Confirm, or give claim a way to limit its depth (an HLD amendment to the gathering contract).
- The package tool has no commands for a newly described language and says so; adding package operations per language is not part of this Epic.
