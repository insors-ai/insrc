<!-- insrc:artifact LLD-e2b0c8b9b30b6a93-s9 -->

# LLD: STORY-e2b0c8b9b30b6a93-s9 — Run a complete audit in one step

## Summary

**Epic:** `shared-language-coverage-foundation-reviews`
**HLD base run:** `wf-1796377855989-yy439x`
**HLD effective hash:** `e32310a47b37...`
**Tracker:** [insors-ai/insrc#515](https://github.com/insors-ai/insrc/issues/515)

This Story joins the shared pieces into one audit over the review's copy and makes it the security review's only dependency audit. It gathers the copy once, looks up each language's dependencies, records an outcome for every dependency and for everything the copy left out, and either completes or stops with named reasons. A stopped review gives no findings and no verdict and keeps its own record; a complete one runs the rounds and reports its coverage. Until language units exist, every repository with a recognised ecosystem stops.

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
11. [UX](#11-ux)
12. [References](#12-references)

## 1. Epic impact analysis

**Does not apply**: No Story of this Epic is built.

## 2. HLD context

> See **HLD-e2b0c8b9b30b6a93** § 2. Framework summary

**Rollout phase:** Phase F — the security review's one audit
**Owns:** `sc11` (Audit runner)
**Consumes:** `sc1` (LanguageUnit contract), `sc2` (Coverage ledger vocabulary), `sc3` (Coordinate, provenance, graph and version model), `sc4` (Known-ecosystem marker catalogue), `sc5` (Gathering contract), `sc6` (Coverage report), `sc7` (Stop decision and required coverage), `sc8` (Advisory client and provenance settings), `sc9` (Tooling permission gate), `sc13` (Review snapshot)

**Adjacent scope (owned by other stories — do NOT implement here):**
- `s1`: The description schema and its checker, the registry's storage and refusal messages, the shipped list of units, the schema-version rule, the default tooling provider that refuses everything, the semver, Go module and custom orderings, the contents and versioning of the marker catalogue, and the draft Gradle and Go units used in tests. — owns `sc1`, `sc2`, `sc3`, `sc4`
- `s2`: How the walk visits a root, how the .gitignore and committed-file rules and the link rules are applied and recorded, how claims are attributed and source files left out of the unclaimed list, how a hook is guarded, abandoned and cancelled, and whether the indexer's existing file filter can be reused for the ignore rule without its extra sources and exclusions. — owns `sc5`
- `s3`: The rules that put each entry under exactly one heading, heading wording, the per-host tally, the naming of skipped content, the all-audited line, the rendered text and its escaping. — owns `sc6`
- `s4`: Which causes stop and which are limits, the wording of what is missing, how the required-coverage setting is stored, validated and read, and the Review settings group with its rows in the terminal interface, the VS Code panel and the JetBrains section. — owns `sc7`
- `s5`: The advisory service and batching, the provenance-to-outcome rules including private name patterns and how an undeclared registry is explained, how the mirror and pattern settings are stored and read, matching a version against a range with the unit's comparer, retry, timeout and cancellation. — owns `sc8`
- `s6`: The permission setting and its default, the private copy and its record of copied bytes, the Linux sandbox, the macOS sandbox, the Windows Subsystem for Linux 2 protections, the hiding of home folders, other disks and shares, the recorded list of proven platforms, cancellation and the guidance for enabling permission. — owns `sc9`
- `s7`: How the build gate, the package tool and the analyzer are switched to the contents query for described languages while keeping their present paths for npm, pip-family and cargo, and the tests that pin those paths. — owns `sc10`
- `s10`: How the commit's objects are written without a checkout, how links, submodules and large-file pointers are materialised or recorded as unavailable, how the named files are checked and copied, how left-out content is listed, where the folder lives and how abandoned ones are removed; changing the review rounds and report to run on the snapshot, state its scope and take receipt identity from it; the translation of the analyze tools' paths in the read-only session and the confirmation of findings against snapshot files; keeping the freshness pause for the named files; and removing the live-checkout identity re-verification from the rounds. — owns `sc13`
- `s8`: The case list and fixture layout with its required cases, how a missing tool or service makes a case skipped, the rule that completeness needs every case passed, the stand-in advisory transport, and the report language epics attach to their approvals. — owns `sc12`

## 3. Contract details

**Surface level:** public

### 3.1 `AuditRunnerFactory.create`

```typescript
create(parts: AuditRunnerParts): AuditRunner
```

**Parameters:**
- `parts: AuditRunnerParts` — The registry, catalogue, gathering, permission gate, advisory client, the two setting readers, the stop rule and the reporter the audit joins.

**Returns:** `AuditRunner` — A runner that holds the parts and nothing between runs.

**Postconditions:**
- Exported as auditRunnerFactory, together with shippedAuditRunner, a function that builds the runner from the shipped registry and catalogue and the implementations each owning Story exports; neither takes a setting or switch of its own.
- Nothing is read, run or sent until run is called.

### 3.2 `AuditRunner.run`

```typescript
run(request: AuditRequest, signal?: AbortSignal): Promise<AuditOutcome>
```

**Parameters:**
- `request: AuditRequest` — The review's snapshot.
- `signal: AbortSignal` _(optional)_ — Cancels the audit.

**Returns:** `Promise<AuditOutcome>` — A complete audit with coverage, advisory results and declared limits, or a stopped one with coverage and every reason.

**Errors:**
- `the signal's abort reason` when The audit is cancelled.
- `Error` when Gathering or the reporter fails in a way their contracts do not allow.

**Preconditions:**
- The snapshot exists. The runner asks and checks no registration: the review step has admitted its repository, and a repository without a settings entry is read as having the defaults.

**Postconditions:**
- The provenance and required-coverage settings and the permission gate for the repository and the copy's root are read for snapshot.repoPath; content is read only from the copy.
- The copy is gathered exactly once, with no ignore rules, and the named files never narrow what is covered.
- Each language with at least one dependency is looked up once over its dependencies made distinct by ecosystem, name, version, source and registry host, one language at a time in language order.
- Results are matched by position: the result at each place answers the dependency asked at that place and is accepted when its coordinate and source equal that dependency's. The registry host is taken from the result, which leaves it out when declaring it would not help. A different count of results makes every dependency of that lookup unavailable, and a result that does not answer its place makes that dependency unavailable.
- While the provenance setting cannot be read nothing is looked up: local-path and workspace dependencies are still recorded in-repository, and every other dependency is unavailable with cause advisory-unavailable as not looked up.
- Every dependency of every established graph is covered by an entry under its project's directory with subject '<ecosystem>:<name>@<version>': matched or clean is audited; in-repository is in-repository; not-checked is not-checked as a declared limit with its reason and the result's registry host; unavailable is unavailable with cause advisory-unavailable; an uncomparable version is unavailable with cause version-uncomparable. Every entry that is not audited says what would resolve it.
- There is one entry for each directory, language and subject. When the same coordinate occurs there more than once, from different sources or hosts or in two project kinds, the entry takes the most serious state in the order unavailable, not-checked, in-repository, audited, and its detail names the outcome of each source. Among unavailable ones the cause advisory-unavailable comes before version-uncomparable; among not-checked ones the reason and host are those of a result that carries a registry host, the first in host order.
- An established graph with no dependencies has one audited entry whose subject is the project kind, and a claimed auditable project with neither a graph nor an entry saying why is failed with cause unit-failed.
- For a claimed project whose entry says its graph was not established, its tooling was refused or its language failed, which holds no lockfile although its description claims lockfile names for its kind, the runner rewrites that entry's detail and remedy, keeping its state, cause and the original reason. The entry names what is missing in the project's directory, wording a claimed name as that file and a claimed name that begins with '*' as a file ending in that suffix. A file of a claimed name, or ending in a claimed suffix, that the snapshot lists there as an uncommitted change is named and said to be uncommitted and not named in the request, to be committed or named; one the request named that is deleted from the working tree is said to be so, to be restored; otherwise a file of a claimed name or suffix is to be committed or named.
- Left-out content: an ignored folder or link is a not-checked declared limit with reason ignored and subject directory or link. Uncommitted changes are one entry per containing folder, state not-checked, cause declared-limit, subject directory and no reason, whose detail says that files in that folder were left out and names them. Unavailable content is one unavailable entry per containing folder with cause walk-incomplete, naming what is missing and how to fetch it. A folder's entry names at most 20 paths and counts the rest.
- Paths into the copy found in any entry text are rewritten as repository-relative paths.
- The outcome is stopped when the stop rule stops, or when the provenance or the tooling-permission setting cannot be read. Each of those two adds one reason with cause setting-unreadable and path '.', with subject 'publicMirrors, privatePackagePatterns' for the first and 'allowProjectTooling' for the second, saying what could not be read and to repair the setting; the stop rule itself reports requiredCoverage. Otherwise the outcome is complete with the stop rule's declared limits.
- A stopped outcome carries no advisories or limits.
- No program, request or write happens except through gathering, the permission gate and the advisory client; the previous collector is not called.
- A cancelled run rejects after gathering and any running tool session have ended and sends no further request; on macOS a program that a tool run deliberately detached may outlive its session, the recorded exception.

### 3.3 `handleSecurityReviewStep`

```typescript
handleSecurityReviewStep(request: SecurityReviewStepRequest, signal?: AbortSignal): Promise<SecurityReviewStepResponse>
```

**Parameters:**
- `request: SecurityReviewStepRequest` — A fresh or resumed request, unchanged in shape.
- `signal: AbortSignal` _(optional)_ — Cancellation, passed to the copy and the audit.

**Returns:** `Promise<SecurityReviewStepResponse>` — confirm_wait as today, done, or stopped.

**Errors:**
- `SecurityReviewCancelledError` when Cancellation seen while the copy is made, while the audit runs or before the rounds.

**Postconditions:**
- After the freshness decision the copy is made, the audit runs on it, and only a complete audit leads to resolving the model and running the rounds. This replaces the snapshot Story's rule that the copy is made after the model is resolved: an unavailable model is now reported only after the audit has run, with whatever tool runs and lookups it made.
- A stopped audit writes one REVIEW record under a new review id in the registered repository, holding the scope, the whole coverage, every reason and the catalogue's stated limit, with no findings, receipts or verdict, and answers stopped.
- The stopped markdown says no findings and no verdict are given, states the scope, lists reasons grouped by cause with at most 20 lines each and a count of the rest, then the coverage and the catalogue's limit.
- Everything shown in a reply is cut: at most 200 reasons; at most 200 entries per coverage group, left-out folders and links among them; 200 unclaimed files, 200 limits and 200 left-out paths of the scope, each with its full total. The coverage text in a reply is rendered from the section cut this way and is preceded by a line saying that its counts are of the entries shown, with the full totals and the path of the record. The record holds everything whole.
- The copy is removed in every ending; a cancelled review writes no stop record.
- There is no flag or setting that skips the audit or ignores a stop.

### 3.4 `runSecurityReview`

```typescript
runSecurityReview(repoPath: string, targets: ReviewTargets, opts: { readonly reviewId: string; readonly modelSelection: SecurityModelSelection; readonly audit: Extract<AuditOutcome, { kind: 'complete' }>; readonly snapshot: ReviewSnapshot; readonly now: string; readonly epicHash?: string; readonly storyId?: string; readonly degraded?: boolean }): Promise<SecurityReviewReport>
```

**Parameters:**
- `repoPath: string` — The registered repository.
- `targets: ReviewTargets` — The named files.
- `opts: { reviewId: string; modelSelection: SecurityModelSelection; audit: Extract<AuditOutcome, { kind: 'complete' }>; snapshot: ReviewSnapshot; now: string; epicHash?: string; storyId?: string; degraded?: boolean }` — As after the snapshot change, with the complete audit in place of the previous collector's evidence.

**Returns:** `Promise<SecurityReviewReport>` — The report of the two rounds with the audit's findings, coverage and limits.

**Errors:**
- `SecurityModelUnavailableError` when As today.

**Preconditions:**
- audit is the complete outcome for this snapshot.

**Postconditions:**
- Only a complete audit can be passed, so a stopped audit starts no round and writes no receipt.
- No content identity is computed or compared; the previous collector's instability refusal goes with it.
- The report no longer says that the dependency section was read from the live checkout.

### 3.5 `assembleSecurityReport`

```typescript
assembleSecurityReport(audit: Extract<AuditOutcome, { kind: 'complete' }>, codeFindings: readonly SecurityFinding[], reconciliation: readonly ReconciliationResult[], receipts: { readonly round1: VerificationReceipt; readonly round2: VerificationReceipt }, modelSelection: SecurityModelSelection & { readonly status: 'configured' }, baseReport: { readonly path: string; readonly markdown: string }, scope: Pick<SecurityReviewReport, 'scope' | 'outOfScopeFindings' | 'unconfirmedFindingIds'>, degraded?: boolean): SecurityReviewReport
```

**Parameters:**
- `audit: Extract<AuditOutcome, { kind: 'complete' }>` — The advisory results, coverage and limits.
- `codeFindings: readonly SecurityFinding[]` — The rounds' confirmed findings.
- `reconciliation: readonly ReconciliationResult[]` — As today.
- `receipts: { readonly round1: VerificationReceipt; readonly round2: VerificationReceipt }` — As today.
- `modelSelection: SecurityModelSelection & { readonly status: 'configured' }` — As today.
- `baseReport: { readonly path: string; readonly markdown: string }` — As today.
- `scope: Pick<SecurityReviewReport, 'scope' | 'outOfScopeFindings' | 'unconfirmedFindingIds'>` — The scope and confirmation results of the snapshot change.
- `degraded: boolean` _(optional)_ — As today.

**Returns:** `SecurityReviewReport` — The whole report.

**Postconditions:**
- There is one finding per affected package version and advisory across all languages and projects, with checkId dependency-advisory, evidence naming the coordinate, enforcement advisory and no receipt id.
- The supplemental markdown is the reporter's coverage text, the table of affected dependencies with the advisory destination and the catalogue's stated limit, with all repository and service text passed through the reporter's plain-text escaping.

## 4. Data model changes

### 4.1 `AuditRequest, AuditOutcome, AuditRunner, AuditRunnerParts, AuditRunnerFactory` — new

The sc11 types exactly as sketched, in the language-coverage module with the runner and the shipped composition.

**Call sites:**
- `src/workflow/security-review/handle-security-review-step.ts:342-406`

### 4.2 `ledger composition` — new

The runner's one mapping of gathering entries, advisory results, empty and unaccounted projects, lockfile wording, unreadable settings and left-out content into the final ledger and its stops, with one dependency entry per directory, language and subject.

**Call sites:**
- `src/workflow/security-review/collect-dependency-advisories.ts:39-70`
- `src/workflow/security-review/run-security-review.ts:89-165`

### 4.3 `stopped audit record` — new

A REVIEW-<reviewId>.json of kind stopped written through the existing durable-copy function inside a step context bound to the repository. If it cannot be written the stop is still answered, without its path and saying so.

**Call sites:**
- `src/workflow/review-round/checkpoint.ts:56-62`
- `src/workflow/review-round/checkpoint.ts:599-646`

### 4.4 `SecurityReviewReport` — field-modify

unresolvedDependencies and unavailableSources are removed; coverage and limits are added beside the scope fields. The durable record holds the whole report.

```
- unresolvedDependencies
- unavailableSources
+ coverage: CoverageSection
+ limits: readonly CoverageEntry[]
```

**Call sites:**
- `src/workflow/security-review/run-security-review.ts:56-73`

### 4.5 `SecurityReviewStepResponse` — field-add

A third member, stopped, and on done the record's path and totals. Both replies are cut to the stated limits and carry full totals. The tool's description names the third reply.

```
+ | { next: 'stopped'; stops: readonly StopReason[]; stopCount: number; markdown: string; degraded: boolean; recordPath?: string }
  done: + recordPath: string; + totals: { entriesByHeading; unclaimedFiles; limits; leftOut }
```

**Call sites:**
- `src/workflow/security-review/handle-security-review-step.ts:68-83`
- `src/daemon/steps/security-review-step.ts:79-94`
- `src/mcp/server.ts:781-810`

### 4.6 `SecurityReviewStepDeps` — field-modify

The collector dependency is replaced by the audit runner, beside the snapshot builder.

**Call sites:**
- `src/workflow/security-review/handle-security-review-step.ts:259-271`

### 4.7 `the review's dependency audit and the order of the step` — invariant-change

Today the model is resolved first, the collector audits the named targets and nothing about dependencies can stop a review; the snapshot Story keeps that order, making the copy after the model. The audit now runs on the copy before the model is resolved, covers the whole copy and can stop the review. The cost is that an unavailable model is learnt only after the audit. The previous collector, its evidence type and the content identity stay in the repository unused by the review.

**Call sites:**
- `src/workflow/security-review/handle-security-review-step.ts:342-406`
- `src/workflow/security-review/collect-dependency-advisories.ts:664`
- `src/workflow/security-review/dependency-advisories.ts:57-76`
- `src/workflow/security-review/run-security-review.ts:205-292`

## 5. Diagrams

- [Sequence diagram](./sequence-diagram.html)

## 6. Interaction with shared contracts

| Contract | Role | How |
| :--- | :--- | :--- |
| `sc11` | implements | Implements the runner, its factory and the shipped composition and makes the review step use it as its only dependency audit. The runner asks no registration, so the acceptance suite can audit a temporary repository. |
| `sc1` | consumes | Reads the shipped registry and each unit's claim rules for the lockfile wording. |
| `sc2` | consumes | Composes the ledger in its states, causes, reasons and subjects. |
| `sc3` | consumes | Reads resolved dependencies and passes each unit to the advisory client. |
| `sc4` | consumes | Gives the catalogue to gathering and shows its stated limit. |
| `sc5` | consumes | Gathers the copy once with no ignore rules and the signal, and rewrites the wording of its project entries where a lockfile is missing. |
| `sc6` | consumes | Builds and renders the coverage section, whole for the record and cut for a reply, and escapes all shown text. |
| `sc7` | consumes | Applies the stop rule with the repository's required coverage and adds its own reasons only for the two settings the rule is not given. |
| `sc8` | consumes | Looks up through the advisory client with the repository's provenance settings and the signal, and matches results by position. |
| `sc9` | consumes | Makes the permission gate for the repository and the copy's root and gives it to gathering. |
| `sc13` | consumes | Audits the copy's root, reads settings for its repository, records its left-out content and named files and states its scope. |

## 7. Error paths

**Error cases**

- **The advisory client throws for a reason other than cancellation, returns a different number of results, or returns a result that does not answer its place.** (recoverable)
  - Detection: The call is guarded, the count is compared with what was asked, and at each place the result's coordinate and source are compared with the dependency's; a difference only in the registry host is expected and accepted.
  - Response: Every dependency left without an accepted result is unavailable with cause advisory-unavailable, which stops the review.
  - User impact: A faulty lookup is never read as clean, and a correct one for a private registry is not mistaken for a faulty one.
- **The advisory service is unreachable or answers unreadably, or a version cannot be compared.** (recoverable)
  - Detection: The client returns unavailable or version-uncomparable for the dependency.
  - Response: Unavailable entries with the matching cause; the stop rule stops.
  - User impact: The stop names each package and what would resolve it.
- **The provenance setting cannot be read.** (recoverable)
  - Detection: Its reader returns the unreadable marker before anything is looked up.
  - Response: Nothing is sent; in-repository dependencies are recorded as such, the others as not looked up, and a setting-unreadable stop names publicMirrors and privatePackagePatterns.
  - User impact: The user repairs the setting; nothing was sent on a guess.
- **The required-coverage or tooling-permission setting cannot be read.** (recoverable)
  - Detection: The stop rule receives the unreadable marker for the first; the gate's setting carries it for the second.
  - Response: A stopped outcome with a setting-unreadable reason naming requiredCoverage or allowProjectTooling.
  - User impact: The review stops even when no project needed that setting.
- **Gathering or the reporter fails in a way their contracts do not allow.** (terminal)
  - Detection: The call rejects.
  - Response: The error leaves run and the step; no round starts, no record is written and the copy is removed.
  - User impact: The review fails with an error and gives no verdict.
- **The record of a stopped audit cannot be written.** (recoverable)
  - Detection: The durable-copy call rejects inside a guard.
  - Response: The stopped reply is returned without recordPath, its markdown says the full list was not saved, and the failure is logged.
  - User impact: The stop is still given; reasons past the shown limit need another run to see.
- **The caller cancels while the copy is made or the audit runs.** (recoverable)
  - Detection: The signal given to the builder and the runner; both reject with its reason.
  - Response: SecurityReviewCancelledError; a running tool session is ended, no further request is sent, no record, model or round follows and the copy is removed.
  - User impact: Cancellation takes effect without waiting for the audit to finish; only a program that a tool run deliberately detached on macOS may still be running.
- **The security model is unavailable.** (recoverable)
  - Detection: Resolving the model fails after the audit has completed.
  - Response: Refused as today, with no fallback; no round starts and the copy is removed.
  - User impact: The user learns of it only after the audit has run and repeats the review once a model is available.
- **A round fails after a complete audit.** (recoverable)
  - Detection: The review rejects, as today.
  - Response: The failing receipt is recorded as today and the copy is removed.
  - User impact: No verdict; the user runs the review again.

**Edge cases**

| Input | Expected |
| :--- | :--- |
| A repository with a package.json, requirements.txt or Cargo.toml and no registered language. | Stopped, naming each ecosystem, its location and what would make it supported; the previous collector is not called and nothing is sent. |
| A repository with no manifest, lockfile or marker and no required files declared. | Complete with no advisories; the coverage lists unclaimed files and does not claim everything was audited. |
| An established graph with no dependencies. | One audited entry for the project; nothing is sent for it. |
| The same dependency in many projects of one language. | Sent once; each project directory gets its own entry; one finding per advisory. |
| The same coordinate in one directory once from the public registry and once from an undeclared one. | Looked up as two dependencies; one entry for the directory, not-checked with the undeclared one's reason and host when the public one is clean, its detail naming both. |
| A dependency from a private registry that declaring would not make public, so that the client returns it without its host. | Accepted at its place and recorded as not checked; the review is not stopped on its account. |
| A declared mirror and a name matching a private pattern, in the registered repository's settings. | Both apply to the audit of the copy. |
| Only private, git, tarball and in-repository dependencies. | Complete; each is not checked or in-repository with its reason. |
| A language that establishes a graph without a lockfile. | No lockfile wording and no stop on its account. |
| An uncommitted lockfile, unnamed, of a language that cannot establish its graph without it. | Stopped, naming the file and saying to commit it or name it. |
| A language that claims lockfiles by a suffix and a project that cannot establish its graph and holds none. | Stopped; the entry asks for a file ending in that suffix to be committed or named, and names an uncommitted or deleted named file with that ending when the snapshot lists one. |
| An ignored lockfile that was never committed, and a project whose tooling was refused or whose language failed and holds no lockfile. | Stopped; the project's entry names the lockfile names the language claims there with the same instruction, beside the original reason. |
| A lockfile the request names that has been deleted from the working tree. | Stopped, saying it was named and is deleted and is to be restored. |
| A request naming two files of a large repository. | The whole copy is audited, not only the named files. |
| Hundreds of untracked files in a few folders. | One declared limit per folder, saying files in it were left out, naming at most 20 and counting the rest; none stops the review. |
| Thousands of ignored folders. | The record holds every one; the reply shows at most 200 entries of the group with the full total and the record's path. |
| A submodule or large file whose content is not on the machine. | Stopped, naming it and how to fetch it. |
| Thousands of stop reasons. | The reply shows at most 20 per cause and holds at most 200 with the count; the record holds all. |
| A temporary git repository with no settings entry, audited directly through the runner. | Audited with the default settings; nothing asks whether it is registered. |
| A resumed review that the user chose to run degraded. | The audit is the same; the degraded flag concerns only the graph. |

**Invariants to preserve**

- confirm_wait, the done reply's existing fields and the request shapes keep their meaning. [[c1]]
- Dependency findings carry the check id dependency-advisory and no receipt id. [[c2]]
- A failed round still records its failing receipt and an unavailable model is refused with no fallback. [[c2]]
- The previous collector and its tests are left working, only unused by the review. [[c3]]
- Review records are written only through the guarded durable copy under the repository's artifacts folder. [[c4]]

## 8. Test strategy

**Test framework:** `node:test`

**Test levels**

- **unit** — The runner's composition with fake languages and stand-in parts.
  - Subjects: `The mapping of every advisory outcome, empty graphs, unaccounted projects and faulty lookups: throw, wrong count, a wrong coordinate or source at a place, and an accepted result that leaves the registry host out`, `Distinct dependencies per language, one lookup per language in order, and one finding per version and advisory`, `One entry per directory, language and subject: two sources and two project kinds, every pair of states, the chosen cause, reason and host, and both sources named`, `Left-out content: ignored folders and links, uncommitted changes grouped per folder with their state, wording and name limit, unavailable content that stops`, `Lockfile wording: not established, refused and failed projects; claims by exact name and by suffix; uncommitted and unnamed, ignored, named and deleted; present in the copy, and a graph established without it`, `Unreadable provenance (nothing sent, in-repository dependencies kept), required-coverage and tooling-permission settings, each with its subject and path`, `Copy paths in entry texts are rewritten`, `The step: confirm_wait unchanged, stopped reply shape and bounds, the cut coverage text with its preceding totals line, thousands of left-out folders whole in the record and cut in the reply, no model or round after a stop, an unavailable model after a complete audit, the record's content, a failed record write, capped done reply`
  - Fixtures: `Fake language units with graph and tooling hooks, one claiming lockfiles by a suffix`, `A stand-in advisory transport and permission reader`, `Snapshot stand-ins with left-out lists`
- **integration** — The whole step over real temporary repositories, a real snapshot, real gathering and a scripted model.
  - Subjects: `A repository audited completely by two fake languages, end to end to a persisted report with every dependency's outcome`, `A review naming two files of a repository with projects elsewhere audits them all`, `A temporary repository with no settings entry is audited directly through the runner`, `A repository's own permission, declared mirror and private pattern apply to the audit of its copy`, `Private, git, tarball, undeclared proxy and unknown sources complete the review as not checked`, `An unreachable and an unreadable service and an uncomparable version stop it, naming the packages`, `A failing language, an unestablished graph, a refused tooling run and an unrecognised marker each stop it with no findings`, `The shipped composition with no language stops a repository holding package.json, requirements.txt and Cargo.toml, with the previous collector's tool never called and nothing sent`, `An uncommitted lockfile stops it unless named`, `Cancelling during a hanging tooling run and during a hanging advisory request ends both, sends nothing more, writes no record and removes the copy`, `A stopped review leaves its REVIEW record in the repository holding every reason, and its copy is removed`
  - Fixtures: `Temporary git repositories`, `A scripted read-only session`, `A sandbox stand-in that records whether a running tool was ended`
- **contract** — The runner matches sc11 and the review has no other audit.
  - Subjects: `The exported types match the sc11 sketch`, `Nothing under the security review step imports the previous collector`
- **smoke** — The daemon's own composition on this repository.
  - Subjects: `A security review of this repository through the daemon returns stopped, naming its ecosystems, and writes the record`

**Acceptance mapping**

| Criterion | Proving tests |
| :--- | :--- |
| `ac35` | `A repository audited completely by two fake languages, end to end to a persisted report with every dependency's outcome`, `A review naming two files of a repository with projects elsewhere audits them all`, `The mapping of every advisory outcome, empty graphs, unaccounted projects and faulty lookups: throw, wrong count, a wrong coordinate or source at a place, and an accepted result that leaves the registry host out`, `One entry per directory, language and subject: two sources and two project kinds, every pair of states, the chosen cause, reason and host, and both sources named` |
| `ac36` | `Private, git, tarball, undeclared proxy and unknown sources complete the review as not checked`, `A repository's own permission, declared mirror and private pattern apply to the audit of its copy` |
| `ac37` | `An unreachable and an unreadable service and an uncomparable version stop it, naming the packages` |
| `ac38` | `A failing language, an unestablished graph, a refused tooling run and an unrecognised marker each stop it with no findings`, `The step: confirm_wait unchanged, stopped reply shape and bounds, the cut coverage text with its preceding totals line, thousands of left-out folders whole in the record and cut in the reply, no model or round after a stop, an unavailable model after a complete audit, the record's content, a failed record write, capped done reply`, `Unreadable provenance (nothing sent, in-repository dependencies kept), required-coverage and tooling-permission settings, each with its subject and path` |
| `ac39` | `The shipped composition with no language stops a repository holding package.json, requirements.txt and Cargo.toml, with the previous collector's tool never called and nothing sent`, `A security review of this repository through the daemon returns stopped, naming its ecosystems, and writes the record` |
| `ac60` | `An uncommitted lockfile stops it unless named`, `Lockfile wording: not established, refused and failed projects; claims by exact name and by suffix; uncommitted and unnamed, ignored, named and deleted; present in the copy, and a graph established without it` |
| `ac61` | `Cancelling during a hanging tooling run and during a hanging advisory request ends both, sends nothing more, writes no record and removes the copy` |
| `ac62` | `A stopped review leaves its REVIEW record in the repository holding every reason, and its copy is removed` |

## 9. Migration

**State before:** With the snapshot in place, the security review pauses on a stale index, resolves the model, makes its copy, calls the previous dependency collector over the named files of the live checkout and runs the rounds on the copy. The collector handles npm, the pip family and cargo by its own rules, lists what it could not resolve, and nothing about dependencies can stop a review. The reply is confirm_wait or done.

**State after:** The review pauses on a stale index, makes its copy and runs one audit over it and the registered languages. It records an outcome for every dependency and every left-out part, and either completes, after which the model is resolved and the rounds run, or stops with named reasons, a stopped reply and a record. With no language registered, every repository with a recognised ecosystem stops. The previous collector remains in the repository, unused.

**Zero downtime:** yes — **Data rewrite:** no

**Steps**

1. Add the audit runner, its factory, the ledger composition and the shipped composition to the language-coverage module, with their tests. Nothing calls it yet. — ↩ rollbackable
2. Change the report and review to take a complete audit: findings from advisory results, coverage and limits in place of the unverified lists, escaped supplemental text, and remove the collector's evidence, its instability refusal and the live-checkout note. — ↩ rollbackable
3. Change the step handler to run the audit on the copy before resolving the model, answer and record a stop, pass cancellation through, cut both replies to their limits and remove the call to the previous collector. — ↩ rollbackable
4. Name the stopped reply in the tool's description. — ↩ rollbackable
5. Run a security review of this repository through the daemon and confirm that it stops and writes its record. — ↩ rollbackable

**Backward compat:** The security review tool gains a third reply, stopped, which a caller must handle; its request shapes are unchanged. The done reply keeps its fields and gains the record path and totals, and its report drops the two unverified lists in favour of coverage and limits, with cut lists. Behaviour changes on purpose and with no flag: until language units exist, a repository with npm, pip-family, cargo or any other recognised ecosystem stops where the review used to complete, and an unavailable model is reported only after the audit. Nothing in this repository other than the review's own tests reads the removed report fields, and no automated flow calls the review yet. Earlier review records stay readable files and are not rewritten.

## 10. Alternatives considered

### 10.1 a1: One runner that gathers once, looks up once per language and hands the review a complete audit or a stop — **CHOSEN**

The runner composes the ledger from gathering, advisory results and left-out content; the review and report take its outcome.

The runner reads the settings, gathers the snapshot once through a gate made for it, looks up each language's distinct dependencies once, builds one ledger from the gathering entries, an entry per dependency per project directory, audited entries for projects without dependencies and entries for the snapshot's left-out content, then reports and applies the stop rule. The step handler calls it in place of the previous collector; a stop is answered with a new stopped reply and its own review record; only a complete audit starts the rounds, and the report carries its coverage section in place of the two unverified lists.

### 10.2 a2: Look up project by project

As the first, but each project's dependencies are looked up as they stand.

The runner is as in the first shape except that it calls the advisory client once per project with that project's dependencies and applies each result to that project alone, without grouping a language's dependencies.

**Rejected because:** Looking up project by project sends the same coordinates repeatedly, one request at a time, so time and traffic grow with the number of projects and an incomplete lookup becomes likelier: partial on ac37, sc8 and k3.

### 10.3 a3: Translate the audit into today's evidence

The runner's results are turned into the collector's evidence type, so the review and report stay as they are.

The runner gathers and looks up as in the first shape, then renders its outcomes as matches, unresolved dependencies and unavailable sources in the existing evidence type that the review already takes, and signals a stop as an error from the step.

**Rejected because:** Translating into today's evidence flattens causes and what would resolve them into lists of text and turns a stop into an error with no record, violating ac62, sc11 and sc6.

## 11. UX

- [UX mock](./ux-mock.html)

## 12. References

- **[[c1]]** `code` `src/workflow/security-review/handle-security-review-step.ts:353` — "const advisoryEvidence = await collectAdvisories(repoPath, targets);"
- **[[c2]]** `code` `src/workflow/security-review/run-security-review.ts:124` — "function renderSupplementalMarkdown(advisoryEvidence: SecurityAdvisoryEvidence): string {"
- **[[c3]]** `code` `src/workflow/security-review/collect-dependency-advisories.ts:664` — "export async function collectDependencyAdvisories(repoPath: string, targets: ReviewTargets): Promise<SecurityAdvisoryEvidence> {"
- **[[c4]]** `code` `src/workflow/review-round/checkpoint.ts:640` — "export async function finalizeAndCleanup(reviewId: string, finalOutput: unknown): Promise<void> {"
- **[[c5]]** `doc` `docs/epics/shared-language-coverage-foundation-reviews-E20261204e2b0c8b9/S010/LLD.md`
- **[[c6]]** `prior-artifact` `.insrc/artifacts/LLD-56dbacf7c5b20de4-s9.json`
- **[[c7]]** `doc` `docs/plans/language-coverage-decisions.md:73` — "**Stopped reviews** each keep their own record under `.insrc/artifacts/`."
- **[[c8]]** `doc` `docs/plans/language-coverage-decisions.md:148` — "24. **macOS leftover programs:** macOS is switched on once its other protections are proven, even"

## Citations

- **[[c1]]** `code` `src/workflow/security-review/handle-security-review-step.ts:353` — "const advisoryEvidence = await collectAdvisories(repoPath, targets);"
- **[[c2]]** `code` `src/workflow/security-review/run-security-review.ts:124` — "function renderSupplementalMarkdown(advisoryEvidence: SecurityAdvisoryEvidence): string {"
- **[[c3]]** `code` `src/workflow/security-review/collect-dependency-advisories.ts:664` — "export async function collectDependencyAdvisories(repoPath: string, targets: ReviewTargets): Promise<SecurityAdvisoryEvidence> {"
- **[[c4]]** `code` `src/workflow/review-round/checkpoint.ts:640` — "export async function finalizeAndCleanup(reviewId: string, finalOutput: unknown): Promise<void> {"
- **[[c5]]** `doc` `docs/epics/shared-language-coverage-foundation-reviews-E20261204e2b0c8b9/S010/LLD.md`
- **[[c6]]** `prior-artifact` `.insrc/artifacts/LLD-56dbacf7c5b20de4-s9.json`
- **[[c7]]** `doc` `docs/plans/language-coverage-decisions.md:73` — "**Stopped reviews** each keep their own record under `.insrc/artifacts/`."
- **[[c8]]** `doc` `docs/plans/language-coverage-decisions.md:148` — "24. **macOS leftover programs:** macOS is switched on once its other protections are proven, even"
