<!-- insrc:artifact LLD-e2b0c8b9b30b6a93-s2 -->

# LLD: STORY-e2b0c8b9b30b6a93-s2 — Review every language a repository contains

## Summary

**Epic:** `shared-language-coverage-foundation-reviews`
**HLD base run:** `wf-1796377855989-yy439x`
**HLD effective hash:** `e32310a47b37...`
**Tracker:** [insors-ai/insrc#508](https://github.com/insors-ai/insrc/issues/508)

This Story builds gathering: one walk over a whole root that finds every project any registered language claims, runs each language's graph reading one project at a time under its declared time limit, with separate limits for setting up and closing a tooling session, and records every gap and every part left out in the coverage ledger. It can walk with the repository's .gitignore rules applied or, as for a review snapshot, with none; it can answer who claims what without running anything; and it can be cancelled. Nothing in a review calls it yet.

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

**Rollout phase:** Phase B — gathering, report and stop rule
**Owns:** `sc5` (Gathering contract)
**Consumes:** `sc1` (LanguageUnit contract), `sc2` (Coverage ledger vocabulary), `sc3` (Coordinate, provenance, graph and version model), `sc4` (Known-ecosystem marker catalogue)

**Adjacent scope (owned by other stories — do NOT implement here):**
- `s1`: The description schema and its checker, the registry's storage and refusal messages, the shipped list of units, the schema-version rule, the default tooling provider that refuses everything, the semver, Go module and custom orderings, the contents and versioning of the marker catalogue, and the draft Gradle and Go units used in tests. — owns `sc1`, `sc2`, `sc3`, `sc4`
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

### 3.1 `GathererFactory.create`

```typescript
create(parts: { readonly registry: LanguageRegistry; readonly catalogue: MarkerCatalogue; readonly tooling: ToolingSessionProvider }): Gatherer
```

**Parameters:**
- `parts: { readonly registry: LanguageRegistry; readonly catalogue: MarkerCatalogue; readonly tooling: ToolingSessionProvider }` — The registered units, the ecosystem marker catalogue and the provider of tooling sessions.

**Returns:** `Gatherer` — A gatherer that holds the three parts and no state between calls.

**Postconditions:**
- The registry is read at each call of the gatherer, so a unit registered after creation is included.

### 3.2 `Gatherer.claim`

```typescript
claim(root: string, options: GatherOptions): Promise<ClaimResult>
```

**Parameters:**
- `root: string` — Absolute path of the folder to walk: a repository's checkout or a review snapshot.
- `options: GatherOptions` — Whether .gitignore rules apply, and an optional cancellation signal.

**Returns:** `Promise<ClaimResult>` — Every project claimed by any registered unit, sorted by directory, languageId and projectKind, and a ledger holding what was left out, the walk gaps, the unrecognised ecosystem markers, the recognised but not audited projects and the list of unclaimed files.

**Errors:**
- `the signal's abort reason` when The signal is aborted before or during the call; the promise rejects and no partial result is returned.
- `none thrown otherwise` when A root that is missing, not a folder or unreadable is answered with no projects and one walk-incomplete entry for the path '.'.

**Preconditions:**
- With ignoreRules 'gitignore' the root lies in a git working tree.

**Postconditions:**
- No hook is called and no tooling session is asked for.
- No link is followed.
- With ignoreRules 'none' git is not called and nothing is skipped by any ignore rule or any language's skip names.
- The result does not depend on the order in which units were registered.

### 3.3 `Gatherer.gather`

```typescript
gather(root: string, options: GatherOptions): Promise<GatherResult>
```

**Parameters:**
- `root: string` — Absolute path of the folder to walk.
- `options: GatherOptions` — Whether .gitignore rules apply, and an optional cancellation signal.

**Returns:** `Promise<GatherResult>` — One UnitRun per unit that claimed at least one project, sorted by languageId, with the graph of every project whose graph was established, and the ledger of claim plus an entry for every project whose graph was not established, was refused or failed.

**Errors:**
- `the signal's abort reason` when The signal is aborted before or during the call. A running hook's view stops answering and a session already held is closed, within the close limit, before the promise rejects; a session still being set up is told to stop through its signal and is closed if it arrives. On macOS a program the tooling run deliberately detached may outlive its session, as the permission design states.
- `none thrown otherwise` when A hook that throws, overruns its limit or returns a malformed outcome, a refused tooling session, a session that is not set up within its limit, a session that cannot be closed and a changed checkout are all recorded in the UnitRun and the ledger.

**Preconditions:**
- With ignoreRules 'gitignore' the root lies in a git working tree.

**Postconditions:**
- It takes no review targets; everything under the root that is not recorded as left out is covered.
- Projects and ledger entries other than run results are exactly those claim would report for the same root and options.
- Hooks run one at a time, ordered by languageId, directory and projectKind.
- Each auditable project is run exactly once; a project kind that is not auditable is never run.
- A project kind's graphTimeoutMs limits only the running of its hook; setting up a tooling session and closing it each have their own fixed limit of five minutes.
- A UnitRun outcome is 'failed' if any of its projects failed, otherwise 'could-not-run' if any was refused a tooling session, otherwise 'completed'.
- A successful project adds no ledger entry; the audit records what became of its dependencies.

## 4. Data model changes

### 4.1 `GatherOptions, ProjectGraph, UnitRun, ClaimResult, GatherResult, Gatherer, GathererFactory` — new

The sc5 types exactly as sketched, in the language-coverage module, with the factory exported as gathererFactory. ProjectGraph exists only for a project whose hook answered established with well-formed dependencies. UnitRun.failure is present when the outcome is not 'completed' and names each affected project and why. Ledger entries are sorted by path, subject, languageId and state, so equal roots give equal results.

**Call sites:**
- `src/workflow/security-review/dependency-advisories.ts:57-148`

### 4.2 `walked tree (internal)` — new

One asynchronous walk per call, one level at a time, lists every regular file, folder and link without following any link. Folders named .git, .hg and .svn are never entered and not recorded, and a file named .git is disregarded. Folders named node_modules, .venv and __pycache__ are never entered, even when they hold committed files, and each is recorded as state 'not-checked', cause 'declared-limit', subject 'directory'; this is the settled exception to walking committed folders. A folder deeper than 64 levels is not entered, and it and any folder that cannot be read are recorded as state 'unavailable', cause 'walk-incomplete', subject 'directory'. A nested checkout is walked like any other folder.

**Call sites:**
- `src/workflow/security-review/dependency-advisories.ts:57-148`

### 4.3 `ignore judgement (internal)` — new

Only with ignoreRules 'gitignore'. Committed files are those git ls-files --cached lists for the tree, a staged file included. The folders and links of each level are put in one batch to git check-ignore --no-index --stdin -z -v, each name written from the tree's root with a leading './' and a folder with a trailing '/'. git runs with the isolated environment and read-only arguments of src/daemon/tools/git-isolation.ts, without the literal-pathspecs switch that check-ignore refuses, and with core.excludesFile pointed at nothing. A match counts only when the file git names as its source is called .gitignore and the pattern does not start with '!', so the clone's exclude file and the machine's global file never skip anything. A matched folder holding no committed file is not entered and is recorded as state 'not-checked', cause 'declared-limit', reason 'ignored', subject 'directory'; a matched folder holding a committed file is entered. Files in an entered folder are walked whether or not they match. Inside a folder holding its own .git, both queries run from that folder, so a nested checkout is judged by its own rules and committed files. If a query fails for a tree, nothing in it is skipped by ignore rules and one walk-incomplete entry for its root gives the reason.

**Call sites:**
- `src/indexer/file-filter.ts:140-170`
- `src/indexer/file-filter.ts:324-367`

### 4.4 `link rules (internal)` — new

With ignoreRules 'gitignore', a link that is not committed and that a .gitignore rule matches is skipped and recorded as state 'not-checked', cause 'declared-limit', reason 'ignored', subject 'link'. Every other link is judged after the walk, with its target resolved only to compare it with what was walked. It is a gap, state 'unavailable', cause 'walk-incomplete', subject 'link', when the target cannot be resolved, lies outside the root or is not a walked folder or walked file, or when the link's name matches a claim rule of any registered unit or a catalogue marker. A link that meets none of these is not recorded; nothing is read through it.

**Call sites:**
- `src/workflow/security-review/content-identity.ts:100-156`

### 4.5 `claim attribution (internal)` — new

Projects are formed per unit and directory from the walked files. Each matching lockfile rule makes its project kind a candidate and puts the lockfile in that project. A matching manifest joins every candidate kind that also lists it as a manifest; if it lists none of them it forms the project of the first manifest rule, in the descriptor's order, that matches it. Units are never compared with one another. A unit's skip directory names hide its claim files only with ignoreRules 'gitignore' and only below a folder of that name that holds no committed file; each folder where that hid a file is recorded for that language as state 'not-checked', cause 'declared-limit', subject 'directory'. ClaimedProject.directory is relative to the root with '.' for the root; its manifests and lockfiles are relative paths written with '/'. A project of a kind that is not auditable gets an entry, state 'recognised-not-audited', cause 'ecosystem-not-audited'.

**Call sites:**
- `src/workflow/security-review/dependency-advisories.ts:57-148`

### 4.6 `unrecognised markers and unclaimed files (internal)` — new

A walked file whose name the catalogue marks gets one entry per marker, state 'not-recognised', cause 'ecosystem-unrecognised', languageId null, subject the marker's ecosystem id, only when no registered unit has a claim rule matching that name. unclaimedFiles lists, sorted, every walked file and every harmless link to a file that matches no unit's claim rule and no marker and does not end with any registered unit's source suffix.

**Call sites:**
- `src/workflow/security-review/dependency-advisories.ts:57-148`

### 4.7 `guarded hook run (internal)` — new

A 'files' project calls readGraph with a file view. A 'tooling' project first asks the provider for a session, then calls resolveWithTooling and always closes the session it got. Three limits apply separately. Setting up the session has its own fixed limit of five minutes, because a provider may have to prepare a copy of the project. The project kind's graphTimeoutMs covers only running the hook, readGraph or resolveWithTooling. Closing a session has its own fixed limit of five minutes. The signal passed to sessionFor is aborted when the caller cancels, when setting up overruns or when the hook overruns. A step that finishes after its limit counts as over time even if it blocked the process. On expiry or cancellation the view stops answering, any session held is closed, a session that arrives later is closed at once and any later result or rejection is discarded. Entries: a refusal is state 'refused', cause 'tooling-refused'; setting up that overruns is state 'failed', cause 'unit-failed', saying that setting up the session exceeded its limit, and the hook is not called; a throw, a hook overrun, a malformed outcome, a failed or over-time close or a changed checkout is state 'failed', cause 'unit-failed', and discards the graph; established false is state 'unavailable', cause 'graph-not-established' with the hook's reason. A project entry's subject is the project kind.

**Call sites:**
- `src/daemon/db/drivers/rdbms-common.ts:2278`
- `src/indexer/embedder.ts:78`

### 4.8 `file view over the walked tree (internal)` — new

The RepositoryFiles given to a files hook. list answers the immediate files and folders of a walked folder, sorted, with a trailing '/' on folder names, and an empty list for any other path. read answers only a walked regular file, resolves it and refuses it if it no longer resolves to that same path inside the root, and reads it as text in the same operation.

**Call sites:**
- `src/workflow/security-review/content-identity.ts:100-156`

## 5. Diagrams

- [ER model](./er-model.html)
- [Sequence diagram](./sequence-diagram.html)

## 6. Interaction with shared contracts

| Contract | Role | How |
| :--- | :--- | :--- |
| `sc5` | implements | Implements Gatherer and GathererFactory in the language-coverage module with the walk, ignore judgement, link rules, attribution, guarded runs and file view described above. |
| `sc1` | consumes | Reads descriptors and hooks through the registry, matches claim rules by the sc1 grammar with the first rule giving the default kind, honours sourceSuffixes and skipDirectoryNames, serves RepositoryFiles with '/' on folder names, applies graphTimeoutMs to the hook run and calls the tooling provider with a signal. |
| `sc2` | consumes | Builds entries with the sc2 states, causes, the 'ignored' reason and the subject convention. It produces no 'audited', 'in-repository', advisory or version entries; those follow from the graphs it returns. |
| `sc3` | consumes | Checks each GraphOutcome against the sc3 shape and passes established dependencies through unchanged. |
| `sc4` | consumes | Calls match for each walked file and link name and uses each marker's ecosystem and toSupport in the entry. |

## 7. Error paths

**Error cases**

- **The root is missing, is not a folder or cannot be read.** (recoverable)
  - Detection: The walk's first directory read fails or the root's type check says it is not a folder.
  - Response: claim and gather answer with no projects, no unit runs, an empty unclaimed list and one entry for path '.', state 'unavailable', cause 'walk-incomplete'.
  - User impact: The root is never reported as covered; the entry names it and the system's reason.
- **A folder below the root cannot be read.** (recoverable)
  - Detection: The asynchronous directory read rejects.
  - Response: One walk-incomplete entry for that folder with the reason; the walk continues elsewhere.
  - User impact: The reviewer sees which folder was not looked at.
- **A folder lies more than 64 levels below the root.** (recoverable)
  - Detection: The walk carries each folder's depth and compares it before reading.
  - Response: That folder is not entered and gets one walk-incomplete entry.
  - User impact: An extreme or hostile tree cannot run without bound, and what was left out is named.
- **With ignore rules asked for, a git query fails: the root is not in a git working tree, git is missing or refuses the folder, or its answer cannot be parsed.** (recoverable)
  - Detection: The exit status is read, with the 'nothing matched' status of the ignore query counted as success, and each answer record is checked to have all four fields.
  - Response: No folder or link of that tree is skipped by an ignore rule; one walk-incomplete entry for the tree's root gives git's message.
  - User impact: The walk covers more than asked and says the rules could not be applied, instead of skipping on a guess.
- **A link leads outside the root, cannot be resolved, leads to something not walked, or is named like a claimed file or marker, and is not an ignored uncommitted link.** (recoverable)
  - Detection: After the walk each link's target is resolved and looked up among the walked folders and files, and the link's name is matched against every unit's claim rules and the catalogue.
  - Response: Nothing is read through it; one entry, state 'unavailable', cause 'walk-incomplete', subject 'link', names the link and which condition it met.
  - User impact: Content behind the link is visibly uncovered, and the entry says to remove the link or bring its target into the repository.
- **The call is cancelled.** (recoverable)
  - Detection: The signal is checked before each level of the walk, each git query and each project, and its abort event is listened for during them, during session set-up and during a hook run.
  - Response: A running git query is ended, a running hook's view stops answering, a session already held is closed within the close limit, a session still being set up is told to stop through its signal and closed if it arrives, and the call rejects with the signal's reason; nothing partial is returned.
  - User impact: A cancelled review stops and leaves no tool running, apart from a program that a tool run deliberately detached on macOS, which the permission design records as an accepted exception on that platform.
- **A hook or the tooling provider throws or rejects.** (recoverable)
  - Detection: The guarded run awaits the call inside a handler that catches both a synchronous throw and a rejection.
  - Response: The project gets an entry, state 'failed', cause 'unit-failed', with the message; its UnitRun is 'failed'; any session held is closed and the next project runs.
  - User impact: One broken language cannot stop the others, and the repository is not reported as covered.
- **Setting up a tooling session takes longer than five minutes.** (recoverable)
  - Detection: A timer for the fixed set-up limit is raced against sessionFor, and the elapsed time is compared with the limit when it answers.
  - Response: The signal given to sessionFor is aborted, the hook is not called, a session that arrives later is closed at once, and the project is recorded as state 'failed', cause 'unit-failed', saying that setting up the session exceeded its limit.
  - User impact: A provider stuck while preparing a project is abandoned and named as a set-up problem, not mistaken for a slow language; the other projects complete.
- **Running a hook takes longer than the project kind's graphTimeoutMs.** (recoverable)
  - Detection: A timer is raced against the hook run, which starts after any session has been set up, and the elapsed time is compared with the limit when the run finishes.
  - Response: The project's signal is aborted, the view stops answering, any session is closed, later results and rejections are discarded, and the project is recorded as failed with the limit named.
  - User impact: A stuck language is abandoned and named; the other languages complete. A hook that blocks the process is only recorded once it returns, because it cannot be interrupted.
- **A hook returns something that is not a well-formed GraphOutcome.** (recoverable)
  - Detection: The outcome is checked field by field: established is a boolean, dependencies is an array whose items have a full coordinate, a boolean direct, a known source and a registry host that is text when present, and a false established carries a non-empty reason.
  - Response: Recorded as failed with cause 'unit-failed' naming the first bad field; nothing from the outcome is passed on.
  - User impact: A faulty unit cannot feed half-formed coordinates into the advisory lookup.
- **A hook answers that the graph was not established.** (recoverable)
  - Detection: The outcome's established field is false.
  - Response: An entry with state 'unavailable', cause 'graph-not-established', carries the hook's reason; the unit's outcome is not changed by it.
  - User impact: The reviewer sees which project could not be resolved and why.
- **The tooling provider refuses a session.** (recoverable)
  - Detection: The answer of sessionFor carries a reason and no run method.
  - Response: The hook is not called; an entry with state 'refused', cause 'tooling-refused', carries the provider's detail; the UnitRun is 'could-not-run' unless another project failed.
  - User impact: The reviewer learns that permission or the tool is missing rather than seeing an empty result.
- **Closing a session fails, does not finish within five minutes, or reports that the checkout changed.** (terminal)
  - Detection: close is awaited with its own fixed limit inside a handler, and its checkoutUnchanged field is read.
  - Response: The project is recorded as failed with cause 'unit-failed', saying what happened, and any graph the run produced is discarded.
  - User impact: Results from a run that may have altered the files are never used, and the user is told they need checking.
- **A hook reads a path that is outside the root, was not walked, is a link, or no longer resolves to the walked file.** (recoverable)
  - Detection: The view looks the normalised path up among the walked files and compares the resolved path with the expected one immediately before reading.
  - Response: The read rejects with a message naming the path; if the hook lets it pass, the project is recorded as failed.
  - User impact: A hostile repository or a faulty hook cannot read files outside what was walked.

**Edge cases**

| Input | Expected |
| :--- | :--- |
| No unit is registered. | No projects; every catalogue marker found in a walked folder is 'not-recognised'; all other walked files are unclaimed. |
| A folder matched by a .gitignore rule holds one committed file, an uncommitted file and a subfolder with nothing committed. | The folder is entered and both its files are walked; the subfolder is skipped and recorded as ignored. |
| A folder is matched only by the clone's exclude file or the machine's global ignore file, including a global file itself named .gitignore. | It is walked; nothing is recorded. |
| A folder that no rule matches holds only ignored files. | It is entered and its files are walked, because only folders are skipped. |
| The root is registered below its git working tree's top, and a .gitignore above it matches a folder inside. | The folder is skipped and recorded, as git judges it. |
| A submodule folder, and a folder inside it that a rule of the enclosing repository would match but that holds files committed in the submodule. | The submodule is entered; inside it the submodule's own rules and committed files decide, so the folder is walked. |
| A folder name that starts with ':' or holds '[' or a newline. | It is judged as that literal name, because names are passed NUL-separated with a leading './'. |
| With ignore rules 'none', a snapshot whose folders would be matched by its own .gitignore, or lie under a unit's skip name. | Everything except the fixed skipped folders is walked and claimed, and git is not called. |
| A node_modules folder that holds committed files, with either setting of the ignore rules. | It is not entered and is recorded by name as left out, as the user settled; it does not by itself stop a review. |
| An uncommitted link in an ignored position that leads outside the root, with ignore rules 'gitignore'. | Skipped and recorded as ignored; it is not a gap. |
| A committed link to a file in a walked folder, with an ordinary name. | No entry; it is listed as unclaimed unless its name ends with a declared source suffix. |
| A link into a folder that was skipped as ignored. | A walk-incomplete gap for the link. |
| A file ending in a registered language's source suffix, and one ending in no declared suffix, neither claimed nor a marker. | Only the second is listed as unclaimed. |
| A directory holds package.json and pnpm-lock.yaml, claimed by one unit whose rules list package.json for the npm kind first and also for the pnpm kind. | One pnpm project holding both files; no npm project. |
| A directory holds package-lock.json, pnpm-lock.yaml and package.json. | Two projects, npm and pnpm, each holding package.json and its own lockfile; neither is preferred. |
| TypeScript at the root, a second npm project in a subdirectory and a Gradle project, with units for both languages. | Three projects reported by directory and kind, two UnitRuns. |
| Two units claim the same files in one directory, registered in either order. | Both run, and the results are identical for both orders. |
| A unit skips 'vendor', and with ignore rules 'gitignore' an uncommitted vendor folder that no rule matches holds a file the unit claims. | The unit claims nothing there, and the folder is recorded for that language as left out. |
| An established graph with no dependencies. | A ProjectGraph with an empty list and no ledger entry. |
| A directory is named like a claimed file, or a file name differs only in case. | Neither is claimed: only files are claimed and matching is case-sensitive. |
| A hook keeps reading through the view after its run was abandoned. | The reads reject. |
| A session takes four minutes to set up and the hook then finishes within its graphTimeoutMs. | The project succeeds: set-up time does not count against the hook's limit. |

**Invariants to preserve**

- The existing dependency audit and its walk are not edited; gathering is new code that no production path calls in this Story. [[c1]]
- The indexer's file filter is not changed, so what the index includes stays as it is. [[c2]]
- A path is checked against the root and read in one operation, as content identity does, so a swapped link cannot be read between check and use. [[c4]]
- Two ecosystems found in one directory are never settled by preferring one, as the existing walk already refuses to do for one family. [[c1]]
- Tests build their repositories in temporary directories with node:test, as the existing walk's tests do. [[c1]]

## 8. Test strategy

**Test framework:** `node:test with node:assert/strict, run through npm test; fixture repositories are built in temporary directories`

**Test levels**

- **unit** — Prove the walk, the attribution rules, the guarded hook run and the file view one rule at a time.
  - Subjects: `the walk: fixed skipped folders and their entries, including one that holds committed files, unreadable folder, depth limit, unusable root, nothing else skipped with ignore rules off`, `link rules: unresolvable, outside, into a skipped folder, claimed name, marker name, harmless link, and the ignored uncommitted link`, `claim attribution: each claimed path attributed to the language whose description names it and unclaimed paths to none (the part of the first Story's ac1 it leaves to gathering), lockfile candidates, shared manifest, default kind by rule order, unlisted manifest forming its own project, suffix claims, case sensitivity, not auditable kinds, skip names with ignore rules on and off`, `unrecognised markers and unclaimed files, including that source files of a registered language are not listed (the part of the first Story's ac45 it leaves to gathering)`, `the guarded run: throw, rejection, hook overrun including a blocking hook, malformed outcome, not established, refusal, close failure, changed checkout, late result and late session discarded, signal passed to the provider`, `the three limits kept apart: a long set-up within its own limit does not count against the hook's declared limit; a set-up that overruns five minutes is recorded as failed saying set-up exceeded, with the hook not called, the signal aborted and a late session closed; a close that does not finish within five minutes records a failure`, `cancellation before the walk, during it, between projects, during session set-up and during a hook run, with a held session closed before the rejection`, `the file view: list entries with '/' on folders, refusal of outside, unwalked and linked paths, no answers after abandonment`
  - Fixtures: `temporary directory trees with nested folders, links and an unreadable folder`, `stub units whose hooks resolve, throw, hang or block on demand, with short declared limits`, `a stub tooling provider returning sessions and refusals, able to answer or close late or never`, `node:test's mocked timers to drive the two fixed five-minute limits without waiting`
- **integration** — Prove gathering over real git repositories and a mixed repository with several units registered together.
  - Subjects: `real temporary git repositories: ignored folders with and without committed files, nested .gitignore files, negated patterns, a match only from the exclude file or a global file, a root registered below the tree's top, a submodule, an untracked ignored nested checkout, odd folder names, a root that is not a git tree`, `a repository with a root npm project, a second npm project in a subdirectory and a Gradle project, gathered with stub npm and Gradle units in both registration orders`, `two units claiming one directory, both run in either registration order (also the part of the first Story's ac4 it leaves to gathering)`, `claim and gather on the same repository agreeing on projects and non-run entries, with claim calling no hook`
  - Fixtures: `a fixture repository builder that commits chosen files`, `stub units carrying the s1 draft descriptors' claim rules`
- **smoke** — Measure gathering against the performance target on a large generated tree; gated behind INSRC_LIVE_TESTS=1 and reported as skipped otherwise.
  - Subjects: `gather with ignore rules off over a generated tree of 50,000 files completing within 60 seconds, with the measured time recorded`, `claim with ignore rules on over a generated repository of 50,000 files, with the measured time recorded`
  - Fixtures: `a generator that writes 50,000 small files into a temporary directory`
- **contract** — Compile-time proof that the sc5 types keep the sketched shapes for the Stories that consume them.
  - Subjects: `GatherOptions, ProjectGraph, UnitRun, ClaimResult, GatherResult, Gatherer and GathererFactory field shapes, and that Gatherer.gather accepts no review targets`
  - Fixtures: `a file under src/workflow/language-coverage/__type-tests__ whose @ts-expect-error lines must each be a real error`

**Acceptance mapping**

| Criterion | Proving tests |
| :--- | :--- |
| `ac5` | `gather-mixed.test.ts: every claiming unit runs over the root, subdirectory and Gradle projects and each is reported by directory and kind`, `claim-attribution.test.ts: projects in separate directories are claimed separately`, `claim-attribution.test.ts: each claimed path is attributed to the language whose description names it, and unclaimed paths to none` |
| `ac6` | `gather-mixed.test.ts: two units claiming one directory both run with identical results in either registration order` |
| `ac7` | `guarded-run.test.ts: a throwing hook records a failed entry against its language and the other languages complete`, `guarded-run.test.ts: a refused session records a refused entry and the run is could-not-run`, `guarded-run.test.ts: a malformed outcome and a changed checkout discard the graph (that the repository is then not reported as covered is proven by the stop decision and audit Stories)` |
| `ac40` | `guarded-run.test.ts: a hook that never resolves is abandoned at its declared limit, its signal is aborted, its session is closed and the next project runs`, `guarded-run.test.ts: a hook that blocks past its limit is recorded as failed`, `guarded-run.test.ts: setting up a session does not count against the project's declared limit, and a set-up that overruns its own five-minute limit is recorded as failed and the next project runs`, `guarded-run.test.ts: a close that does not finish within five minutes records the project as failed`, `file-view.test.ts: reads after abandonment are refused` |
| `ac41` | `gather-mixed.test.ts: gathering reports projects in every directory of the root`, `a compile-time check that gather takes only the root and its options (that a narrowed review still covers the repository is proven by the audit Story)` |
| `ac42` | `claim-attribution.test.ts: a marker no unit claims is not-recognised with its path, and other unclaimed files are listed without an ecosystem entry`, `claim-attribution.test.ts: a source file of a registered language is not listed as unclaimed`, `link-rules.test.ts: a linked marker is recorded as walk-incomplete` |
| `ac46` | `ignore-rules.test.ts: an ignored folder with no committed file is skipped and recorded by name, and one with a committed file is walked`, `ignore-rules.test.ts: a folder matched only by the exclude file or a global file is walked`, `ignore-rules.test.ts: a submodule is judged by its own rules and committed files`, `walk.test.ts: a fixed skipped folder holding committed files is not entered and is recorded by name` |
| `ac47` | `link-rules.test.ts: each of the four conditions records a walk-incomplete gap`, `ignore-rules.test.ts: an uncommitted ignored link is skipped and recorded, and the same link committed is a gap` |

## 9. Migration

**State before:** The only repository walk used for dependency auditing is enumerateManagers in src/workflow/security-review/dependency-advisories.ts: synchronous, with one fixed skip list, passing over links and unreadable directories without a record, and treating two managers of one family in a directory as an ambiguity. The indexer's file filter in src/indexer/file-filter.ts applies per-machine ignore files and built-in exclusions of its own. Reading a repository file with a containment check exists in src/workflow/security-review/content-identity.ts for review targets only. Nothing bounds a language handler's run, and the shared language types exist only in the s1 design (s1 analyze bundles).

**State after:** The language-coverage module also holds gathering: one asynchronous walk with its own record of everything it left out, an ignore judgement that git makes against .gitignore files only, link rules, claim attribution per registered unit, guarded hook runs with declared time limits, separate fixed limits for setting up and closing a tooling session and cancellation, a read-only file view, and claiming that can be asked for without running anything. The existing audit walk and the indexer's file filter are unchanged and no production path calls gathering.

**Zero downtime:** yes — **Data rewrite:** no

**Steps**

1. Add the sc5 types, the walk, link rules and claim attribution with claim and ignore rules off, and their tests; this needs the s1 module in place. — ↩ rollbackable
2. Add the ignore judgement through git and its tests on real temporary repositories. — ↩ rollbackable
3. Add the file view, the guarded hook run with its three limits, cancellation and gather, with their tests and the mixed-repository tests. — ↩ rollbackable
4. Add the gated measurements on a generated tree and record the measured times; if the target does not hold, adjust it in this design and the high-level design. — ↩ rollbackable

**Backward compat:** No existing public API, setting or behaviour changes: everything is new code in the language-coverage module. The git environment and read arguments it reuses are read, not changed.

## 10. Alternatives considered

### 10.1 a1: Own walk over every file, with git judging folders and links against .gitignore files only — **CHOSEN**

The gatherer walks the root itself, one level at a time, and asks git which of the folders and links it meets are matched by a .gitignore rule and which files are committed.

claim and gather share one asynchronous walk that follows no link. When ignore rules are asked for, the folders and links of each level are put to git check-ignore with the per-machine global file switched off, and only a match from a .gitignore file counts; the committed files come from git ls-files. A nested checkout is judged from its own root. A matched folder that holds no committed file is not entered and is recorded. When ignore rules are not asked for, git is not called at all. Claims are attributed per unit and directory from the walked files, links are judged after the walk, and hooks run one at a time, each under its limits and the caller's cancellation signal, over a read-only view of what was walked.

### 10.2 a2: List files with the indexer's existing file filter, given options to drop its extra sources and exclusions

The filter gains switches that leave out the global and exclude files and its built-in exclusions, and the gatherer attributes claims over its file list.

createFileFilter is extended with options so only .gitignore files and the tracked list apply. The gatherer takes the filter's included files and its pruned folders, and attributes claims and runs hooks over them. What else the walk would need, such as recording links, unreadable folders and nested checkouts, is added to the filter or worked out in a second pass over the tree.

**Rejected because:** The filter's own walk leaves out nested checkouts and unreadable folders without a record and treats a link to a file as a file, violating ac47, k1, k13 and k21, so most of it would have to change under the index that depends on it.

### 10.3 a3: Own walk with its own matcher composed from .gitignore files

The gatherer reads each .gitignore it walks past, composes the patterns into a matcher from the ignore package and takes committed files from git.

As the first shape, but instead of asking git about folders the walk collects .gitignore files top down, prefixes their patterns with their directory as the filter does, matches case-sensitively with the ignore package and decides skips itself. Only the committed file list comes from git.

**Rejected because:** A second implementation of git's ignore rules; where it differs from git a folder is skipped or walked wrongly.

## 11. References

- **[[c1]]** `code` `src/workflow/security-review/dependency-advisories.ts:113` — "export function enumerateManagers(repoPath: string, _targets: ReviewTargets): ManagerEnumeration {"
- **[[c2]]** `code` `src/indexer/file-filter.ts:345` — "const ig = ignore();"
- **[[c3]]** `code` `src/daemon/tools/git-isolation.ts:21` — "export const GIT_READ_ARGS = ["
- **[[c4]]** `code` `src/workflow/security-review/content-identity.ts:100` — "export async function computeContentIdentity(repoPath: string, targets: ReviewTargets): Promise<string> {"
- **[[c5]]** `prior-artifact` `.insrc/artifacts/HLD-e2b0c8b9b30b6a93.json`
- **[[c6]]** `code` `src/workflow/security-review/__tests__/dependency-advisories.test.ts:11` — "import test from 'node:test';"
- **[[c7]]** `code` `src/daemon/db/drivers/rdbms-common.ts:2278` — "export async function withTimeout<T>("
- **[[c8]]** `code` `src/indexer/embedder.ts:78` — "async function withTimeout<T>(work: Promise<T>, ms: number, label: string): Promise<T> {"
- **[[c9]]** `prior-artifact` `.insrc/artifacts/DEF-e2b0c8b9b30b6a93.json`
- **[[c10]]** `doc` `docs/plans/language-coverage-decisions.md:34` — "The fixed skips (`.git`, `.hg`, `.svn`, `node_modules`, `.venv`, `__pycache__`) stay. The"
- **[[c11]]** `doc` `docs/plans/language-coverage-decisions.md:143` — "22. **Fixed skipped folders:** `node_modules`, `.venv` and `__pycache__` are never entered, even"
- **[[c12]]** `doc` `docs/plans/language-coverage-decisions.md:148` — "24. **macOS leftover programs:** macOS is switched on once its other protections are proven, even"

## Citations

- **[[c1]]** `code` `src/workflow/security-review/dependency-advisories.ts:113` — "export function enumerateManagers(repoPath: string, _targets: ReviewTargets): ManagerEnumeration {"
- **[[c2]]** `code` `src/indexer/file-filter.ts:345` — "const ig = ignore();"
- **[[c3]]** `code` `src/daemon/tools/git-isolation.ts:21` — "export const GIT_READ_ARGS = ["
- **[[c4]]** `code` `src/workflow/security-review/content-identity.ts:100` — "export async function computeContentIdentity(repoPath: string, targets: ReviewTargets): Promise<string> {"
- **[[c5]]** `prior-artifact` `.insrc/artifacts/HLD-e2b0c8b9b30b6a93.json`
- **[[c6]]** `code` `src/workflow/security-review/__tests__/dependency-advisories.test.ts:11` — "import test from 'node:test';"
- **[[c7]]** `code` `src/daemon/db/drivers/rdbms-common.ts:2278` — "export async function withTimeout<T>("
- **[[c8]]** `code` `src/indexer/embedder.ts:78` — "async function withTimeout<T>(work: Promise<T>, ms: number, label: string): Promise<T> {"
- **[[c9]]** `prior-artifact` `.insrc/artifacts/DEF-e2b0c8b9b30b6a93.json`
- **[[c10]]** `doc` `docs/plans/language-coverage-decisions.md:34` — "The fixed skips (`.git`, `.hg`, `.svn`, `node_modules`, `.venv`, `__pycache__`) stay. The"
- **[[c11]]** `doc` `docs/plans/language-coverage-decisions.md:143` — "22. **Fixed skipped folders:** `node_modules`, `.venv` and `__pycache__` are never entered, even"
- **[[c12]]** `doc` `docs/plans/language-coverage-decisions.md:148` — "24. **macOS leftover programs:** macOS is switched on once its other protections are proven, even"
