<!-- insrc:artifact LLD-56dbacf7c5b20de4-s2 -->

# LLD: STORY-56dbacf7c5b20de4-s2 — Review every language a repository contains

## Summary

**Epic:** `shared-language-coverage-foundation-reviews`
**HLD base run:** `wf-1796365658678-tibrqm`
**HLD effective hash:** `a299926f9605...`

This Story builds gathering: one pass over the whole repository that finds every project any registered language claims, runs each language's graph reading one project at a time under its declared time limit, and records every gap in the coverage ledger. It can also answer who claims what without running anything. Nothing in a review calls it yet.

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

**Does not apply**: No Story of this Epic has an approved BUILD yet, so there is nothing already built to analyse.

## 2. HLD context

> See **HLD-56dbacf7c5b20de4** § 2. Framework summary

**Rollout phase:** Phase B — gathering, advisories and the permission gate
**Owns:** `sc5` (Gathering contract)
**Consumes:** `sc1` (LanguageUnit contract), `sc2` (Coverage ledger vocabulary), `sc3` (Coordinate, provenance, graph and version model), `sc4` (Known-ecosystem marker catalogue)

**Adjacent scope (owned by other stories — do NOT implement here):**
- `s1`: The descriptor schema and its checker, the registry's storage and refusal messages, the schema-version rule, the default tooling session provider that refuses everything, the named version schemes behind VersionComparers, the contents and versioning of the marker catalogue, and the draft Gradle and Go units used in tests to check the schema before it is frozen. — owns `sc1`, `sc2`, `sc3`, `sc4`
- `s3`: The rules that put each entry under exactly one heading, heading wording, the explicit all-audited line and the rendered text. It reads only the ledger. — owns `sc6`
- `s4`: The definition of which causes stop and which are limits, the wording of what is missing, how the required-coverage setting is stored in the repository's entry, validated and read, and the refusal to treat an unreadable setting as empty. It only decides: it calls no gatherer or service and is wired into no review. — owns `sc7`
- `s5`: The advisory service choice and batching, the provenance-to-outcome rules, how mirror declarations are stored and read, matching a version against an affected range with the unit's comparer, and the retry and timeout behaviour that makes a lookup unavailable. — owns `sc8`
- `s6`: The permission setting and its default, the isolated runner behind a session (private workspace, read-only checkout, environment), the check that the checkout is unchanged on close, and the guidance that tells the user how to enable permission. — owns `sc9`
- `s7`: How the build gate, the package tool and the analyzer are switched to the contents query for described languages while keeping their present paths for npm, pip-family and cargo until each is migrated, characterization tests that pin those paths, and tests that show the contents query and gathering give the same claims for a described language. — owns `sc10`
- `s9`: The order of the audit; how each advisory outcome becomes a ledger entry; how the content identity is computed with the existing content-identity function before and after the audit and over which files; changing the review rounds and report to take a complete audit where they take the previous collector's evidence today (identity re-verification and receipt identity, matched advisories as findings, the coverage section and limits where the unverified list is); the stopped response of the security review step; removing the handler's call to the previous collector, with no flag. The previous collector and its helpers are left in the repository unused by the review, for the TypeScript, Python and Rust epics to reuse or delete. — owns `sc11`
- `s8`: The case list and fixture layout, how a missing real tool makes a case skipped, the rule that a language is not declared complete from skipped cases alone, and the report language epics attach to their approvals. — owns `sc12`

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
claim(repoPath: string): Promise<ClaimResult>
```

**Parameters:**
- `repoPath: string` — Absolute path of the repository's root.

**Returns:** `Promise<ClaimResult>` — Every project claimed by any registered unit, sorted by directory, languageId and projectKind, and a ledger holding the walk gaps, the unrecognised ecosystem markers, the recognised but not audited projects and the list of unclaimed files.

**Errors:**
- `none thrown` when A root that is missing, not a directory or unreadable is answered with no projects and one walk-incomplete entry for the path '.'.

**Postconditions:**
- No hook is called and no tooling session is asked for.
- No link is followed.
- The result does not depend on the order in which units were registered.

### 3.3 `Gatherer.gather`

```typescript
gather(repoPath: string): Promise<GatherResult>
```

**Parameters:**
- `repoPath: string` — Absolute path of the repository's root.

**Returns:** `Promise<GatherResult>` — One UnitRun per unit that claimed at least one project, sorted by languageId, with the graph of every project whose graph was established; the ledger of claim plus an entry for every project whose graph was not established, was refused or failed; and filesRead: the repository-relative paths of every claimed manifest and lockfile and every file a hook read, sorted and without repeats.

**Errors:**
- `none thrown` when A hook that throws, overruns its limit or returns a malformed outcome, a refused tooling session, a session that cannot be closed and a changed checkout are all recorded in the UnitRun and the ledger.

**Postconditions:**
- It takes no review targets; the whole repository is covered.
- Projects and ledger entries other than run results are exactly those claim would report for the same repository state.
- Hooks run one at a time, ordered by languageId, directory and projectKind.
- Each auditable project is run exactly once; a project kind that is not auditable is never run.
- A UnitRun outcome is 'failed' if any of its projects failed, otherwise 'could-not-run' if any was refused a tooling session, otherwise 'completed'.
- A successful project adds no ledger entry; the audit records what became of its dependencies.

## 4. Data model changes

### 4.1 `ProjectGraph, UnitRun, ClaimResult, GatherResult, Gatherer, GathererFactory` — new

The sc5 types exactly as sketched, in the language-coverage module. ProjectGraph exists only for a project whose hook answered established with well-formed dependencies. UnitRun.failure is present when the outcome is not 'completed' and names each affected project and why.

**Call sites:**
- `src/workflow/security-review/dependency-advisories.ts:57-148`

### 4.2 `repository snapshot (internal)` — new

One walk per call lists every regular file and link without following any link, using asynchronous directory reads so the process stays responsive. A directory is not entered when its name is .git, .hg, .svn, node_modules, .venv or __pycache__, or when at least one unit is registered and every registered unit lists the name in skipDirectoryNames. Directories nested deeper than 64 levels are not entered. Nested checkouts are walked like any other directory. A walk-incomplete entry with state 'unavailable' is recorded for each directory that cannot be read, for the depth limit, for a linked directory whose target is outside the repository, unresolvable or not itself walked, and for any link whose name a unit claims or the catalogue names.

**Call sites:**
- `src/workflow/security-review/dependency-advisories.ts:57-148`
- `src/workflow/security-review/content-identity.ts:61-156`

### 4.3 `claim attribution (internal)` — new

A unit sees a file only when no directory above it, inside the repository, has one of that unit's skipDirectoryNames. Projects are formed per unit and directory. Each matching lockfile rule makes its project kind a candidate and puts the lockfile in that project. A matching manifest joins every candidate kind that also lists it as a manifest; if it lists none of them it forms the project of the first manifest rule, in the descriptor's order, that matches it. Units are never compared with one another, so two units claiming one directory each get their projects. ClaimedProject.directory is repository-relative with '.' for the root; its manifests and lockfiles are repository-relative paths.

**Call sites:**
- `src/workflow/security-review/dependency-advisories.ts:57-148`

### 4.4 `unrecognised markers and unclaimed files` — new

A file whose name the catalogue marks gets one entry per marker, state 'not-recognised', cause 'ecosystem-unrecognised', languageId null, only when no registered unit has a claim rule matching that name; a name some unit claims but ignores under its own skip names is not reported. unclaimedFiles lists, sorted, every walked file and file link that matches no unit's claim rule and no marker, including ordinary source files.

**Call sites:**
- `src/workflow/security-review/dependency-advisories.ts:57-148`

### 4.5 `guarded hook run (internal)` — new

A 'files' project calls readGraph with a file view; a 'tooling' project asks the provider for a session, calls resolveWithTooling and always closes the session. The project's graphTimeoutMs covers obtaining the session and running the hook; a run that finishes after the limit counts as over time even if it blocked the process. On expiry the view stops answering, the session is closed and any later result or rejection is discarded. Closing a session is itself limited to 30 seconds. Entries: a refusal is state 'refused', cause 'tooling-refused'; a throw, overrun, malformed outcome, failed or over-time close or changed checkout is state 'failed', cause 'unit-failed', and discards the graph; established false is state 'unavailable', cause 'graph-not-established' with the hook's reason.

**Call sites:**
- `src/daemon/db/drivers/rdbms-common.ts:2278`
- `src/indexer/embedder.ts:78`

### 4.6 `file view over the snapshot` — new

The RepositoryFiles given to a files hook. list answers the immediate entries of a walked directory, sorted, with a trailing '/' on directory names, and an empty list for any other path. read answers only a walked regular file, resolves it and refuses it if it no longer resolves to that same path inside the repository, reads it as text in the same operation, and records the path in filesRead.

**Call sites:**
- `src/workflow/security-review/content-identity.ts:61-156`

## 5. Diagrams

- [ER model](./er-model.html)
- [Sequence diagram](./sequence-diagram.html)

## 6. Interaction with shared contracts

| Contract | Role | How |
| :--- | :--- | :--- |
| `sc5` | implements | Implements Gatherer and GathererFactory in the language-coverage module with the walk, attribution, guarded runs and file view described above. Ledger entries and lists are sorted so equal repositories give equal results. |
| `sc1` | consumes | Reads descriptors and hooks through the registry and the tooling provider. It relies on two readings of sc1 that the s1 design must state: a descriptor may list one fileName in several claim rules and their order decides the default kind, and RepositoryFiles.list marks directory names with a trailing '/'. |
| `sc2` | consumes | Builds entries with the sc2 states and causes. It produces no 'audited', 'in-repository', 'not-checked', advisory or version entries; those follow from the graphs it returns. |
| `sc3` | consumes | Checks each GraphOutcome against the sc3 shape and passes established dependencies through unchanged. |
| `sc4` | consumes | Calls match for each walked file name and uses each marker's ecosystem and toSupport in the entry. |

## 7. Error paths

**Error cases**

- **The repository root is missing, is not a directory or cannot be read.** (recoverable)
  - Detection: The walk's first directory read fails or the root's type check says it is not a directory.
  - Response: claim and gather answer with no projects, no unit runs, an empty unclaimed list and one entry for path '.', state 'unavailable', cause 'walk-incomplete'.
  - User impact: The repository is never reported as covered; the entry names the root and the system's reason.
- **A directory below the root cannot be read.** (recoverable)
  - Detection: The asynchronous directory read rejects.
  - Response: One walk-incomplete entry for that directory with the reason; the walk continues elsewhere.
  - User impact: The reviewer sees which directory was not looked at instead of losing it silently, as the existing walk does.
- **A link is met that coverage depends on: a linked directory leading outside the repository, nowhere or into a directory that is not walked, or a link named like a claimed file or marker.** (recoverable)
  - Detection: The directory entry's type says it is a link; its target is resolved only to compare it with the root and the walked directories, and its name is matched against claim rules and the catalogue.
  - Response: Nothing behind it is read or descended into; one walk-incomplete entry names the link.
  - User impact: Linked content is visibly uncovered, and the entry says to replace the link or bring the target into the repository.
- **The walk reaches a directory more than 64 levels below the root.** (recoverable)
  - Detection: The walk carries each directory's depth and compares it before reading.
  - Response: That directory is not entered and gets one walk-incomplete entry.
  - User impact: An extreme or hostile tree cannot run without bound, and what was left out is named.
- **A hook or the tooling provider throws or rejects.** (recoverable)
  - Detection: The guarded run awaits the call inside a handler that catches both a synchronous throw and a rejection.
  - Response: The project gets an entry, state 'failed', cause 'unit-failed', with the message; its UnitRun is 'failed'; the next project runs.
  - User impact: One broken language cannot stop the others, and the repository is not reported as covered.
- **A run takes longer than the project kind's graphTimeoutMs.** (recoverable)
  - Detection: A timer is raced against the run, and the elapsed time is compared with the limit when the run finishes.
  - Response: The view stops answering, any session is closed, later results and rejections are discarded, and the project is recorded as failed with the limit named.
  - User impact: A stuck language is abandoned and named; the other languages complete. A hook that blocks the process synchronously is only recorded once it returns, because it cannot be interrupted.
- **A hook returns something that is not a well-formed GraphOutcome.** (recoverable)
  - Detection: The outcome is checked field by field: established is a boolean, dependencies is an array whose items have a full coordinate, a boolean direct and a known source, and a false established carries a non-empty reason.
  - Response: Recorded as failed with cause 'unit-failed' naming the first bad field; nothing from the outcome is passed on.
  - User impact: A faulty unit cannot feed half-formed coordinates into the advisory lookup.
- **A hook answers that the graph was not established.** (recoverable)
  - Detection: The outcome's established field is false.
  - Response: An entry with state 'unavailable', cause 'graph-not-established', carrying the hook's reason; the unit's outcome is not changed by it.
  - User impact: The reviewer sees which project could not be resolved and why.
- **The tooling provider refuses a session.** (recoverable)
  - Detection: The answer of sessionFor carries a reason and no run method.
  - Response: The hook is not called; an entry with state 'refused', cause 'tooling-refused', carries the provider's detail; the UnitRun is 'could-not-run' unless another project failed.
  - User impact: The reviewer learns that permission or the tool is missing rather than seeing an empty result.
- **Closing a session fails, does not finish within 30 seconds, or reports that the checkout changed.** (terminal)
  - Detection: close is awaited with its own limit inside a handler, and its checkoutUnchanged field is read.
  - Response: The project is recorded as failed with cause 'unit-failed', saying what happened, and any graph the run produced is discarded.
  - User impact: Results from a run that may have altered the user's files are never used, and the user is told the checkout needs checking.
- **A hook reads a path that is outside the repository, was not walked, is a link, or no longer resolves to the walked file.** (recoverable)
  - Detection: The view looks the normalised path up in the snapshot and compares the resolved path with the expected one immediately before reading.
  - Response: The read rejects with a message naming the path and nothing is added to filesRead; if the hook lets it pass, the project is recorded as failed.
  - User impact: A hostile repository or a faulty hook cannot read files outside what was walked.

**Edge cases**

| Input | Expected |
| :--- | :--- |
| No unit is registered. | No projects; every catalogue marker found outside the fixed skipped directories is 'not-recognised'; all other walked files are unclaimed. |
| A directory holds package.json and pnpm-lock.yaml, claimed by one unit whose rules list package.json for the npm kind first and also for the pnpm kind. | One pnpm project holding both files; no npm project. |
| A directory holds package-lock.json, pnpm-lock.yaml and package.json. | Two projects, npm and pnpm, each holding package.json and its own lockfile; neither is preferred. |
| A directory holds pom.xml and a Gradle lockfile claimed by one unit, where pom.xml is listed only for the maven kind. | A Gradle project from the lockfile and a separate maven project from pom.xml. |
| TypeScript at the root, a second npm project in a subdirectory and a Gradle project, with units for both languages. | Three projects reported by directory and kind, two UnitRuns. |
| Two units claim the same files in one directory, registered in either order. | Both run, and the results are identical for both orders. |
| A unit skips 'build' and another unit's project lives under a directory of that name. | The second unit claims and runs it; the first does not see anything there. |
| A file a unit claims lies only under a directory that unit skips, and no other unit claims its name. | No project, no unrecognised entry and not listed as unclaimed. |
| A claimed project kind is not auditable. | It is listed as claimed, gets a 'recognised-not-audited' entry with cause 'ecosystem-not-audited', and no hook runs for it. |
| An established graph with no dependencies. | A ProjectGraph with an empty list and no ledger entry. |
| A directory is named like a claimed file, or a file name differs only in case. | Neither is claimed: only files are claimed and matching is case-sensitive. |
| A nested checkout or worktree lies inside the repository. | It is walked and its projects are claimed under its own directories. |
| A hook keeps reading through the view after its run was abandoned. | The reads reject and filesRead does not change. |

**Invariants to preserve**

- The existing dependency audit and its walk are not edited; gathering is new code that no production path calls in this Story. [[c1]]
- A path is checked against the repository and read in one operation, as content identity does, so a swapped link cannot be read between check and use. [[c2]]
- Two ecosystems found in one directory are never settled by preferring one, as the existing walk already refuses to do for one family. [[c1]]
- Tests build their repositories in temporary directories with node:test, as the existing walk's tests do. [[c3]]

## 8. Test strategy

**Test framework:** `node:test with node:assert/strict, run through npm test; fixture repositories are built in temporary directories`

**Test levels**

- **unit** — Prove the walk, the attribution rules, the guarded hook run and the file view one rule at a time.
  - Subjects: `the repository snapshot: fixed and unanimous skipped directories, unreadable directory, links of each kind, depth limit, unusable root`, `claim attribution: lockfile candidates, shared manifest, default kind by rule order, unlisted manifest forming its own project, per-unit skip names, suffix claims, case sensitivity`, `unrecognised markers and unclaimed files`, `the guarded run: throw, rejection, overrun including a blocking hook, malformed outcome, not established, refusal, close failure, close overrun, changed checkout, late result discarded`, `the file view: list entries with '/' on directories, refusal of outside, unwalked and linked paths, no answers after abandonment, filesRead recording`
  - Fixtures: `temporary directory repositories with nested directories, links and an unreadable directory`, `stub units whose hooks resolve, throw, hang or block on demand, with short declared limits`, `a stub tooling provider returning sessions and refusals`
- **integration** — Prove gathering over a mixed repository with several units registered together.
  - Subjects: `a repository with a root npm project, a second npm project in a subdirectory and a Gradle project, gathered with stub npm and Gradle units in both registration orders`, `claim and gather on the same repository agreeing on projects and non-run entries, with claim calling no hook`
  - Fixtures: `a fixture repository builder for the mixed layout`, `stub units carrying the s1 draft descriptors' claim rules`
- **smoke** — Measure the walk against the performance target on a large generated repository; gated behind INSRC_LIVE_TESTS=1 and reported as skipped otherwise.
  - Subjects: `claim over a generated repository of 50,000 files completing within 10 seconds, with the measured time recorded`
  - Fixtures: `a generator that writes 50,000 small files into a temporary directory`
- **contract** — Compile-time proof that the sc5 types keep the sketched shapes for the Stories that consume them.
  - Subjects: `ProjectGraph, UnitRun, ClaimResult, GatherResult, Gatherer and GathererFactory field shapes, and that Gatherer.gather accepts no review targets`
  - Fixtures: `a file under src/workflow/language-coverage/__type-tests__ whose @ts-expect-error lines must each be a real error`

**Acceptance mapping**

| Criterion | Proving tests |
| :--- | :--- |
| `ac5` | `gather-mixed.test.ts: every claiming unit runs over the root, subdirectory and Gradle projects and each is reported by directory and kind`, `claim-attribution.test.ts: projects in separate directories are claimed separately` |
| `ac6` | `gather-mixed.test.ts: two units claiming one directory both run with identical results in either registration order`, `claim-attribution.test.ts: one unit's skip names do not hide another unit's project` |
| `ac7` | `guarded-run.test.ts: a throwing hook records a failed entry against its language and the other languages complete`, `guarded-run.test.ts: a refused session records a refused entry and the run is could-not-run`, `guarded-run.test.ts: a malformed outcome and a changed checkout discard the graph (that the repository is then not reported as covered is proven by the stop decision and audit Stories)` |
| `ac40` | `guarded-run.test.ts: a hook that never resolves is abandoned at its declared limit, its session is closed and the next project runs`, `guarded-run.test.ts: a hook that blocks past its limit is recorded as failed`, `file-view.test.ts: reads after abandonment are refused` |
| `ac41` | `gather-mixed.test.ts: gathering reports projects in every directory of the repository`, `a compile-time check that gather takes only the repository path (that a narrowed review still covers the repository is proven by the audit Story)` |
| `ac42` | `claim-attribution.test.ts: a marker no unit claims is not-recognised with its path, and other unclaimed files are listed without an ecosystem entry`, `claim-attribution.test.ts: a marker a unit claims but skips is not reported as unrecognised`, `snapshot.test.ts: a linked marker is recorded as walk-incomplete` |

## 9. Migration

**State before:** The only repository walk used for dependency auditing is enumerateManagers in dependency-advisories.ts: synchronous, with one fixed skip list, passing over links and unreadable directories without a record, and treating two managers of one family in a directory as an ambiguity. Reading a repository file with a containment check exists in content-identity.ts for review targets only. Nothing bounds a language handler's run, and the shared language types exist only in the drafted s1 design (s1 analyze bundles).

**State after:** The language-coverage module also holds gathering: a single asynchronous walk with its own record of everything it did not look at, claim attribution per registered unit, guarded hook runs with declared time limits, a read-only file view that records what was read, and claiming that can be asked for without running anything. The existing audit walk is unchanged and no production path calls gathering.

**Zero downtime:** yes — **Data rewrite:** no

**Steps**

1. Add the sc5 types, the repository snapshot walk and claim attribution with claim, and their tests; this needs the s1 module in place. — ↩ rollbackable
2. Add the file view, the guarded hook run and gather, with their tests and the mixed-repository tests. — ↩ rollbackable
3. Add the gated walk measurement on a generated repository and record the measured time; if the target does not hold, adjust it in this design and the HLD. — ↩ rollbackable

**Backward compat:** No existing public API, setting or behaviour changes: everything is new code in the language-coverage module, and neither the existing dependency audit nor any other caller is edited.

## 10. Alternatives considered

### 10.1 a1: Own one-pass snapshot; each unit's skip names hide only the files that unit's rules name — **CHOSEN**

The gatherer walks the repository once into a file list, attributes claims from that list, and runs hooks one at a time over it; a unit's skip names never hide another unit's files.

claim walks the repository itself, without following links, into a snapshot of files, then forms projects per unit and directory from that snapshot and records gaps. gather does the same and then runs each project's hook in a fixed order under its declared time limit, reading files through a view over the snapshot. A directory is pruned only when it is in a small fixed set of version-control and installed-dependency directories or every registered unit skips it. A file under a directory a unit skips is not claimed by that unit, and a catalogue marker is reported as unrecognised only when no registered unit has a claim rule for its name.

### 10.2 a2: List files with the indexer's existing file filter

The gatherer asks the indexer's gitignore-aware file filter for the repository's files and attributes claims over that list.

claim and gather build the existing file filter for the repository and take its included files as the snapshot, so ignored output directories drop out without unit skip names doing the work. Attribution and hook running are as in the first shape. The filter's own rules decide what is covered: ignore files, git's tracked list, its built-in exclusions, nested repositories left out, and links to files treated as files.

**Rejected because:** What an ignore file or a nested repository excludes would leave coverage with no entry, and the filter treats links to files as files against the HLD; it violates ac42, k1 and k13.

### 10.3 a3: Own walk that prunes any directory name any unit skips

All registered units' skip names are merged and the walk never enters a directory with one of those names.

The walk merges every unit's skip names with the fixed set into one list and prunes on it while attributing claims and markers as it goes. Hook running is as in the first shape. Every unit and the unrecognised-ecosystem check see exactly the same files.

**Rejected because:** Merged skip names let one language hide another's project or an unrecognised ecosystem with nothing recorded; it violates k1 and k5.

## 11. References

- **[[c1]]** `code` `src/workflow/security-review/dependency-advisories.ts:113` — "export function enumerateManagers(repoPath: string, _targets: ReviewTargets): ManagerEnumeration {"
- **[[c2]]** `code` `src/workflow/security-review/content-identity.ts:100` — "export async function computeContentIdentity(repoPath: string, targets: ReviewTargets): Promise<string> {"
- **[[c3]]** `code` `src/workflow/security-review/__tests__/dependency-advisories.test.ts:11` — "import test from 'node:test';"
- **[[c4]]** `code` `src/daemon/db/drivers/rdbms-common.ts:2278` — "export async function withTimeout<T>("
- **[[c5]]** `code` `src/indexer/embedder.ts:78` — "async function withTimeout<T>(work: Promise<T>, ms: number, label: string): Promise<T> {"
- **[[c6]]** `code` `src/workflow/security-review/dependency-advisories.ts:79` — "const SKIP_DIRS = new Set(['node_modules', '.git', 'dist', 'build', 'target', '__pycache__', '.venv', 'venv']);"
- **[[c7]]** `prior-artifact` `.insrc/artifacts/HLD-56dbacf7c5b20de4.json`
- **[[c8]]** `prior-artifact` `.insrc/artifacts/DEF-56dbacf7c5b20de4.json`

## 12. Open questions

- s1 design change needed: the s1 LLD must state that a descriptor may list one fileName in several claim rules and that their order decides the default project kind, and that RepositoryFiles.list marks directory names with a trailing '/'.
- Links stop the review: a linked directory leading outside the repository, or a link named like a claimed file or marker, is recorded as walk-incomplete, so it stops a review until the link is removed or its target brought inside. Confirm that this is wanted.
- Obligations on later designs: the permission gate's session close must stop anything still running and be safe to call while a run is in progress; the audit must record an 'audited' entry for a project whose graph is established with no dependencies, or it vanishes from the report; and the file view cannot read installed packages under skipped directories.
