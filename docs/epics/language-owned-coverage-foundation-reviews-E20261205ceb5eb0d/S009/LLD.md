<!-- insrc:artifact LLD-ceb5eb0d010941f0-s9 -->

# LLD: STORY-ceb5eb0d010941f0-s9 — Run a complete audit in one step

## Summary

**Epic:** `language-owned-coverage-foundation-reviews`
**HLD base run:** `wf-1796474811055-9c4l91`
**HLD effective hash:** `71d88bcb48bb...`
**Tracker:** [insors-ai/insrc#541](https://github.com/insors-ai/insrc/issues/541)

This Story makes the security review's dependency audit one step that either completes or stops and says why. The review makes the fixed copy, gathers every project in it, asks every enabled advisory source about each language's dependencies once, and writes every outcome, every unread file, every graph a language could not establish, everything the copy left out and the sources asked with their addresses into one list of what was and was not covered. If anything required is missing, including a source that could not answer, the review answers 'stopped', gives no findings and no verdict, and writes the full detail of every reason to a managed temp folder the caller supplied; otherwise the two code rounds run on the copy and the report states the commit, the named files, the coverage and the sources asked. The review has no entry point of its own: the code review framework will call it once that is integrated, and while REVIEW_ENABLED is off it answers that it is not enabled and does nothing.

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

**Does not apply**: No Story of this Epic has been built: there is no BUILD record for epic ceb5eb0d010941f0, only designs.

## 2. HLD context

> See **HLD-ceb5eb0d010941f0** § 2. Framework summary

**Rollout phase:** Phase E: the audit goes live
**Owns:** `sc12` (Audit runner)
**Consumes:** `sc1` (Language unit and handlers), `sc2` (Coverage ledger vocabulary), `sc3` (Coordinate, source, graph and version model), `sc4` (Per-repository review settings), `sc5` (Tooling permission gate), `sc6` (Pattern settlement), `sc7` (Gathering and file accounting), `sc8` (Coverage report), `sc9` (Stop decision), `sc10` (Advisory client), `sc11` (Review snapshot)

**Adjacent scope (owned by other stories — do NOT implement here):**
- `s1`: Reworking the existing module and its draft test units to the handler contract, including removal of the shared marker catalogue and any shared file-name rule; the description schema and its checker; the registry's refusal messages; the shipped list of units; the schema-version rule; the semver, Go module and custom orderings; how the review settings record is stored under the repository's own entry in the daemon's settings file, validated on read and written on the existing serialised writer queue with a new typed writer beside the flat key writer. — owns `sc1`, `sc2`, `sc3`, `sc4`
- `s2`: The private copy tooling runs in and its record of copied bytes, the Linux sandbox, the macOS sandbox, the Windows Subsystem for Linux 2 protections, the hiding of home folders, other disks and shares, the recorded list of proven platforms and how each platform is proven on a real machine before it is recorded, cancellation and the guidance for enabling permission. — owns `sc5`
- `s3`: Running machine tools from outside the repository and reading pinned versions; the model service behind PatternModel and which model role it uses; the check that each generated pattern is a valid, bounded pattern; the comparison of default and generated matches and the hold; when new patterns are generated; and the trial of generation against a real model that must succeed before generated patterns are relied on, with the design reworked if it fails. — owns `sc6`
- `s4`: How the walk visits a root; how the .gitignore and committed-file rules, the source-control folders, the per-project never-entered folders and the link rules are applied and recorded; how projects found only by generated patterns are settled before they are checked; how approved not-source patterns are matched; how a handler is guarded, bounded in time, abandoned and cancelled. — owns `sc7`
- `s5`: The rules that put each entry under exactly one heading, heading wording, the per-host tally, the naming of skipped content and generated patterns, the all-covered line, the rendered text and its escaping. — owns `sc8`
- `s6`: Which causes stop and which are declared limits, the wording of what is missing, and the Review settings surface in both IDE clients that shows permission, mirrors, private name patterns, approved not-source patterns and pending pattern approvals together, lets the user change them and ask for regeneration, and is the only way a person records an approval. — owns `sc9`
- `s7`: The advisory service and batching, the source-to-outcome rules including private name patterns and how an undeclared registry is explained, matching a version against a range with the language's comparer, retry, timeout and cancellation. — owns `sc10`
- `s8`: How the commit's objects are written without a checkout; how links, submodules and large-file pointers are materialised or recorded as unavailable; how named files are checked and copied; how left-out content is listed; where the folder lives and how abandoned ones are removed; keeping the registered repository's path on the copy so that repository's settings apply; keeping the freshness pause for named files; the translation of the analyze tools' paths and the confirmation of findings against the snapshot's files. — owns `sc11`
- `s10`: The case list and example layout with its required cases, how a missing tool, model or service makes a case skipped, the rule that completeness needs every case passed, the check that no credential reaches a generation prompt, the stand-in advisory transport and the report language epics attach to their approvals. — owns `sc13`
- `s11`: Switching the build gate, package tool and analyzer to the registry after TypeScript support is fully built: asking the tool's version in the repository and using that version's listed commands, running each language's typecheck and tests where languages share a folder, per-language command settings that override them, keeping explicitly set commands, the package tool's error for an unsupported language, the analyzer's unknown test status, and the tests that pin today's behaviour until the switch.
- `s12`: Private implementation of s12: Security bootstrap on repository registration

## 3. Contract details

**Surface level:** internal-shared

### 3.1 `AuditRunnerFactory.create`

```typescript
create(parts: AuditRunnerParts): AuditRunner
```

**Parameters:**
- `parts: AuditRunnerParts` — The registry, settings store, gatherer factory, pattern settler, permission gate factory, advisory client, stop evaluator and reporter the audit joins, exactly the sc12 parts.

**Returns:** `AuditRunner` — A runner that holds the parts and nothing between runs.

**Postconditions:**
- Exported as auditRunnerFactory from a new audit-runner module in the language-coverage folder.
- Nothing is read, run or sent until run is called, so the acceptance suite can give it stand-in parts.

### 3.2 `shippedAuditRunner`

```typescript
shippedAuditRunner(): AuditRunner
```

**Returns:** `AuditRunner` — The runner the security review uses, built from the shipped registries and the implementation each owning Story exports.

**Postconditions:**
- Takes no argument, setting or switch of its own: the review cannot be given another language registry, another stop rule or a way to skip the audit.
- Builds the parts from the shipped language registry, the review settings store, the gatherer factory (with no limit passed, so it reads its own daemon settings), the pattern settler (made with the pattern model service), the permission gate factory, the stop evaluator and the reporter, each from the factory its Story exports.
- The advisory client is made by advisoryClientFactory from the shipped source registry, readAdvisorySettings, httpAdvisoryTransport, the version comparers and the clock. Which sources are asked and at which address comes only from the daemon-wide advisory settings, read by the client at each lookup, so a change applies to the next review and no request, repository setting or environment variable changes it.

### 3.3 `AuditRunner.run`

```typescript
run(request: AuditRequest, signal?: AbortSignal): Promise<AuditOutcome>
```

**Parameters:**
- `request: AuditRequest` — The review's snapshot; settings come from snapshot.repoPath and content from snapshot.root.
- `signal: AbortSignal` _(optional)_ — Cancels the audit.

**Returns:** `Promise<AuditOutcome>` — A complete audit with its scope, coverage section, every advisory result and the declared limits, or a stopped one with its scope, coverage section and every stop reason.

**Errors:**
- `the signal's abort reason` when The audit is cancelled; gathering and any running tool session have ended and no further request is sent.
- `Error` when Gathering, the advisory client, the stop evaluator or the reporter fail in a way their contracts do not allow, including a ledger the evaluator refuses.

**Preconditions:**
- The snapshot exists and is not removed while run is working. The runner asks and checks no registration: the review step has admitted the repository, and a repository with no settings entry is read as having the defaults.

**Postconditions:**
- The copy is gathered exactly once, with ignore rules 'none', patterns 'settle' and graphs true, for settings repository snapshot.repoPath and root snapshot.root, and the named files never narrow what is covered.
- Because the root is the copy and not the registered repository, the settlement only adds to what is stored: it takes no file off a left-over list and no tool version off the record of versions in use, and writes no such record where none exists (decisions 102 and 103). A tool version the review is the first to see is added to a recorded list, so the files it drops can be approved while the review waits. The third Story's settler holds these rules.
- Each unit run that completed and holds at least one established graph with a dependency is looked up once, in registry order and one language at a time, over its distinct dependencies (made distinct by ecosystem, name, version, source and registry host), with the provenance setting read for snapshot.repoPath; a unit that failed or could not run is not looked up, because its own failure already stops the review.
- Results are matched by position: a result answers its place only when its coordinate and source equal that dependency's; a different count of results, or a result that does not answer its place, makes every dependency left without an accepted result unavailable with cause advisory-unavailable.
- While the provenance setting cannot be read nothing is looked up: local-path and workspace dependencies are still recorded in-repository, every other dependency is unavailable with cause advisory-unavailable saying it was not looked up, and one unavailable entry with cause settings-unreadable names the setting.
- The ledger is the gatherer's entries and generated patterns plus what composeAuditLedger writes; when the composed ledger holds no entry at all, one unaccounted entry with cause walk-incomplete, path '.' and the detail that the copy holds no file to audit is added, so the stop evaluator is never given an empty ledger.
- The evaluator decides. A stop gives kind 'stopped' with every stop reason and no advisory results or limits, so a stopped review lists no vulnerabilities it found (decision 72); otherwise the outcome is 'complete' with the evaluator's declared limits and every advisory result, flattened in registry order then dependency order.
- scope is { commit: snapshot.commit, named: snapshot.named }; coverage is the reporter's section built from the whole ledger, uncut, so it carries the advisory sources asked whether the audit completed or stopped.
- No program, request or write happens except through the gatherer, its permission gate and the advisory client; the previous collector is not called and no content identity is computed.

### 3.4 `composeAuditLedger`

```typescript
composeAuditLedger(input: AuditLedgerInput): CoverageLedger
```

**Parameters:**
- `input: AuditLedgerInput` — The gatherer's result, one lookup result list per language that was looked up, the provenance readability, and the snapshot's left-out list and named files.

**Returns:** `CoverageLedger` — The gatherer's entries followed by the audit's own, the gatherer's generated patterns and the advisory sources asked.

**Postconditions:**
- Pure: it reads nothing, never throws for a well-typed input, and gives equal ledgers for equal inputs.
- A dependency is covered by one entry under its project's directory with subject '<ecosystem>:<name>@<version>', languageId its language: matched or clean is audited; in-repository is in-repository; not-checked is not-checked as a declared limit with its reason, the result's registry host when it has one and what would resolve it; unavailable is unavailable with cause advisory-unavailable; version-uncomparable is unavailable with cause version-uncomparable. Every entry that is not audited names what would resolve it.
- An unavailable or version-uncomparable entry's detail is the result's own detail (which names the sources concerned) followed, when the result carries matches already found, by each of them as advisory id and source id, so a finding from one source is not lost because another could not answer. For advisory-unavailable, what would resolve it is to check the named source's settings (review.advisory.sources.<id>.enabled and .address) or run the review again.
- There is one entry for each directory, language and subject: when the same coordinate occurs there more than once the entry takes the most serious state in the order unavailable, not-checked, in-repository, audited, and its detail names the outcome of each source.
- advisorySources is every distinct pair of source id and address among the askedSources of all results, sorted by source id then address; it is empty when nothing was looked up.
- An established graph with no dependency has one audited entry whose subject is its project kind.
- A graph with established false gets one unavailable entry with cause graph-not-established whose detail is the graph's own reason, whatever entry the gatherer already wrote for that project; this holds for a refusal or a timeout too, so a project is never silent (the user kept the resulting second entry, 2026-12-06).
- Each unread input gets one unavailable entry for its path: lockfile-lookalike gives cause lockfile-unread; format-not-listed and not-understood give cause format-not-readable, naming any stated version; lockfile-not-in-scope gives cause lockfile-not-in-scope. The detail of a lockfile-not-in-scope entry says, from the snapshot, whether the file is an uncommitted change that was not named (to be committed or named), a named file that is gone (to be restored), a file left out because its path cannot be passed safely (to be renamed) or none of these (to be committed or named).
- Each left-out path of the snapshot is one entry: uncommitted-change, ignored-directory, ignored-link and unsafe-path are skipped with skip 'snapshot-left-out' and the snapshot's detail; content-unavailable is unavailable with cause walk-incomplete and the snapshot's detail as what would resolve it.
- A unit whose run failed or could not run is given no dependency entries.

### 3.5 `cutCoverageForReply`

```typescript
cutCoverageForReply(section: CoverageSection, stops: readonly StopReason[], limits: ReplyLimits): CutCoverage
```

**Parameters:**
- `section: CoverageSection` — The whole coverage section.
- `stops: readonly StopReason[]` — Every stop reason, or an empty list for a complete audit.
- `limits: ReplyLimits` — The caps: entries per heading, stop reasons in all and stop reasons listed in the text per cause.

**Returns:** `CutCoverage` — The section with at most the capped entries per heading, the stops cut the same way, and the full totals.

**Postconditions:**
- Pure and never throws. Nothing is changed in what it is given.
- Only entries and stops are cut; the advisory sources asked are never cut.
- The totals are the counts before the cut, so a reader can see how much was left out; the detail file holds everything whole.

### 3.6 `writeReviewDetail`

```typescript
writeReviewDetail(folder: string | undefined, repoPath: string, detail: ReviewDetail): Promise<{ readonly detailPath: string } | { readonly notSaved: string }>
```

**Parameters:**
- `folder: string | undefined` — The managed temp entry folder the caller allocated and passed in its request; undefined when none was given.
- `repoPath: string` — The registered repository whose managed temp scope the folder must belong to.
- `detail: ReviewDetail` — The review id, the outcome kind (stopped or complete), the scope, the whole coverage section with the sources asked, every stop reason, the limits and the degraded flag.

**Returns:** `Promise<{ detailPath: string } | { notSaved: string }>` — The absolute path of review-detail-<reviewId>.json inside the folder, or why nothing was saved.

**Preconditions:**
- The review id satisfies the review identifier rule used for review records (letters, digits, '_' and '-', at most 128, starting with a letter or digit); the step makes a new id for an answer that has none yet.

**Postconditions:**
- Saves nothing and returns notSaved when folder is undefined, when it is not an existing real folder (a link is refused) that is a direct entry of the managed temp root of repoPath's checkout, or when it is not owned by the current user; the daemon's managed temp resolution decides the root, and the writer allocates, renews, pins and releases nothing.
- Writes one JSON file with owner-only permission, created exclusively and without following a link, and published whole (written under a temporary name inside the folder and renamed), so a reader never sees half a file; a file of the same name already there is replaced only by the same review id's own earlier write.
- Never throws: every failure is returned as notSaved with a reason the reply states, and the review's own answer is unchanged.
- Writes nothing in the repository and nothing outside the given folder.

### 3.7 `handleSecurityReviewStep`

```typescript
handleSecurityReviewStep(request: SecurityReviewStepRequest, signal?: AbortSignal): Promise<SecurityReviewStepResponse>
```

**Parameters:**
- `request: SecurityReviewStepRequest` — A fresh or resumed request; the fresh request gains one optional field, detailFolder (the absolute path of a managed temp entry folder the caller allocated), which the step holds with a paused request's state so a resumed call writes to the same folder.
- `signal: AbortSignal` _(optional)_ — Cancellation, passed to the snapshot builder and the audit.

**Returns:** `Promise<SecurityReviewStepResponse>` — The new not-enabled, confirm_wait as today, done, or the new stopped.

**Errors:**
- `SecurityReviewCancelledError` when Cancellation is seen while the copy is made, while the audit runs or before the rounds.
- `SnapshotRefusedError` when The copy cannot be made for a reason of the request (a named path the builder refuses, not a git repository, a repository folder path holding '?', '{', '}' or a backslash); the error, naming the cause, reaches the function's caller.

**Postconditions:**
- While REVIEW_ENABLED is false the step answers { next: 'not-enabled' } with a message saying the security review is not enabled, before anything else: no registration check, no paused state read or consumed, no copy, audit, model, detail file or write, for a fresh and a resumed request alike (decision 90). That answer is never a completion and carries no findings or verdict.
- The step has no entry point of its own: no MCP tool, daemon method or client calls it (decision 89). The code review framework calls it when that is integrated, and settles then how the request and the detail file's path reach its caller.
- The check the removed daemon wrapper made (a request is either fresh or resumed, never both, and epicHash and storyId are given together) moves into the handler's module, so it does not depend on a future caller.
- The confirm_wait guidance no longer names a tool.
- The freshness decision, the registration check and the target containment checks run as today; a named target that does not exist in the working tree no longer makes the freshness check throw: it is left out of the freshness comparison and the snapshot builder judges it (present, committed, or neither). A path that is neither present nor committed is refused by the builder as an error, with no detail file.
- After the freshness decision the copy is made from the registered repository and the named paths written repository-relative with '/' separators; the audit runs on it; only a complete audit leads to resolving the security model and running the rounds. An unavailable model is therefore reported only after the audit has run (confirmed by the user).
- A file inside the copy whose path holds '?', '{', '}' or a backslash does not fail the review: the builder lists it as left out and it appears in the coverage as skipped. A repository folder path holding one of them is still refused, with an error naming the character and saying to review from a path without it.
- A stopped audit answers { next: 'stopped' } with the cut stop reasons, their full count, markdown, the degraded flag and detailPath (or detailNotSaved with its reason); no model is resolved, no round runs, no receipt or finding is written, and nothing is written to the repository.
- The stopped markdown says that no findings and no verdict are given, states the commit and the named files, lists the reasons grouped by cause with at most 20 lines per cause and a count of the rest, then the coverage rendered from the cut section, which names the advisory sources asked and their addresses, preceded by a line saying its counts are of the entries shown with the full totals and where the detail file is, or that the detail was not saved and why.
- A complete audit that goes on to a finished review answers done as today, with the report's coverage cut for the reply and detailPath (or detailNotSaved) beside it.
- The calling agent reads the detail file and decides what it puts in its own REVIEW record; the step writes no REVIEW file for a stop. A finished review's existing durable REVIEW copy (finalizeAndCleanup) is unchanged.
- Only a stop leads to an answer that is a functional failure; the copy, the disk, the model, the temp folder and cancellation are infrastructure failures: each is handled (the copy removed, a clear error or a not-saved line given) and a review can be run again safely, with no record of the failed attempt.
- The copy is removed in every ending (stopped, done, refused, cancelled or failed); a failure to remove it is logged and never replaces the review's own answer; a cancelled review writes no detail file.
- While REVIEW_ENABLED is true there is no flag, setting or argument that skips the audit or ignores a stop, and the previous dependency collector is not called.

### 3.8 `runSecurityReview`

```typescript
runSecurityReview(repoPath: string, targets: ReviewTargets, opts: { readonly reviewId: string; readonly modelSelection: SecurityModelSelection; readonly audit: Extract<AuditOutcome, { kind: 'complete' }>; readonly snapshot: ReviewSnapshot; readonly now: string; readonly epicHash?: string; readonly storyId?: string; readonly degraded?: boolean }): Promise<SecurityReviewReport>
```

**Parameters:**
- `audit: Extract<AuditOutcome, { kind: 'complete' }>` — The complete audit for this snapshot, in place of the previous collector's evidence.
- `snapshot: ReviewSnapshot` — The copy the rounds read and findings are confirmed against.

**Returns:** `Promise<SecurityReviewReport>` — The report of the two rounds with the audit's findings, scope, coverage and limits.

**Errors:**
- `SecurityModelUnavailableError` when As today.

**Preconditions:**
- audit is the complete outcome for this same snapshot.

**Postconditions:**
- Only a complete audit can be passed, so a stopped audit starts no round and writes no receipt.
- No content identity is computed or compared and no ContentIdentityMismatchError is raised; the copy cannot change under the review.
- After each round, its findings are run through confirmAgainstSnapshot: kept findings carry the round's receipt id as today, those the copy does not hold are returned apart as out-of-scope, and the ids of findings with no file location are listed as unconfirmed.
- Receipts, the checkpoint, reconciliation, the base report and the durable copy are as today; the cancellation signal is not passed to the rounds, which cancel as they do today.

### 3.9 `runSecurityCodePass`

```typescript
runSecurityCodePass(repoPath: string, targets: ReviewTargets, modelSelection: SecurityModelSelection & { readonly status: 'configured' }, round: number, reviewId?: string, snapshot?: ReviewSnapshot): Promise<readonly SecurityFinding[]>
```

**Parameters:**
- `snapshot: ReviewSnapshot` _(optional)_ — When given, the session reads this copy: its working folder is the copy's root and it is given the repository view.

**Returns:** `Promise<readonly SecurityFinding[]>` — As today.

**Errors:**
- `RepositoryViewUnsupportedError` when The selected provider cannot enforce the view; the review is refused and no session is tried instead.

**Postconditions:**
- Without a snapshot the call is exactly today's.
- With a snapshot, the read-only session starts in the copy's root with the view {repoPath, root}, the prompt names the named files by their repository-relative paths and says the copy holds the commit's content, and a finding's file location stays '<path>:<line>' relative to the repository. A named file the copy left out is listed in the prompt as left out, not as a file to read.
- buildSecurityRoundHooks takes the same optional snapshot and passes it through.

### 3.10 `assembleSecurityReport`

```typescript
assembleSecurityReport(audit: Extract<AuditOutcome, { kind: 'complete' }>, codeFindings: readonly SecurityFinding[], reconciliation: readonly ReconciliationResult[], receipts: { readonly round1: VerificationReceipt; readonly round2: VerificationReceipt }, modelSelection: SecurityModelSelection & { readonly status: 'configured' }, baseReport: { readonly path: string; readonly markdown: string }, confirmation: { readonly outOfScopeFindings: readonly SecurityFinding[]; readonly unconfirmedFindingIds: readonly string[] }, degraded?: boolean): SecurityReviewReport
```

**Parameters:**
- `audit: Extract<AuditOutcome, { kind: 'complete' }>` — The advisory results, scope, coverage and limits.
- `confirmation: { outOfScopeFindings; unconfirmedFindingIds }` — What finding confirmation set apart.

**Returns:** `SecurityReviewReport` — The whole report.

**Postconditions:**
- There is one finding per affected package version and advisory across all languages and projects, with checkId dependency-advisory, evidence naming the coordinate and the sources that listed it, enforcement advisory and no receipt id; the same advisory id from two sources is one finding naming both.
- The supplemental markdown is the reporter's coverage text (which names the sources asked and their addresses), the table of affected dependencies with each advisory's destination, and the limits, with all repository and service text passed through the reporter's plain-text escaping; the previous 'Unverified coverage' section is gone.
- The report's scope states the commit and the named files, a named file that is gone being shown as such.

## 4. Data model changes

### 4.1 `AuditRequest, AuditScope, AuditOutcome, AuditRunner, AuditRunnerParts and AuditRunnerFactory (sc12)` — new

The sc12 types exactly as the HLD sketches them, in a new audit-runner module of the language-coverage folder with auditRunnerFactory and shippedAuditRunner as its exports; AuditLedgerInput, ReplyLimits, CutCoverage and ReviewDetail are new types of the same module family.

```
export const auditRunnerFactory: AuditRunnerFactory; export function shippedAuditRunner(): AuditRunner
```

**Call sites:**
- `src/workflow/security-review/handle-security-review-step.ts:342`
- `src/workflow/security-review/run-security-review.ts:205`

### 4.2 `ledger composition` — new

The one pure mapping from the gatherer's result, the advisory results, unread inputs, graphs that could not be established and the snapshot's left-out content to the audit's ledger entries, with one dependency entry per directory, language and subject, and the list of advisory sources asked. It is the only place the audit's own entries are written.

```
composeAuditLedger(input: AuditLedgerInput): CoverageLedger
```

**Call sites:**
- `src/workflow/security-review/collect-dependency-advisories.ts:56`
- `src/workflow/security-review/run-security-review.ts:124`

### 4.3 `CoverageLedger (sc2)` — field-add

One optional field, the advisory sources asked, proposed as an HLD amendment. Story s5's reporter carries it into the report section and prints it; that section field is s5's to add.

```
+ readonly advisorySources?: readonly { readonly sourceId: string; readonly address: string }[]
```

**Call sites:**
- `src/workflow/security-review/run-security-review.ts:124`

### 4.4 `review detail file` — new

review-detail-<reviewId>.json inside the managed temp folder the caller allocated: the review id, the outcome kind ('stopped' or 'complete'), the scope, the whole coverage section with the sources asked, every stop reason, the limits, the degraded flag and the time, with no findings, receipts or verdict. It is written once per answer, only when a folder was given, and nothing is written to the repository. The calling agent reads it and decides what goes into its own review record.

```
{ kind: 'stopped' | 'complete'; reviewId: string; scope: AuditScope; coverage: CoverageSection; stops: readonly StopReason[]; limits: readonly CoverageEntry[]; degraded: boolean; at: string }
```

**Call sites:**
- `src/daemon/managed-temp-rpc.ts:52`
- `src/shared/managed-temp-ipc.ts:10`

### 4.5 `SecurityReviewReport` — field-modify

unresolvedDependencies and unavailableSources are removed; scope, coverage, limits, outOfScopeFindings and unconfirmedFindingIds are added. A finished review's durable REVIEW copy holds the whole report; a reply carries the report with its coverage cut.

```
- unresolvedDependencies
- unavailableSources
+ scope: AuditScope
+ coverage: CoverageSection
+ limits: readonly CoverageEntry[]
+ outOfScopeFindings: readonly SecurityFinding[]
+ unconfirmedFindingIds: readonly string[]
```

**Call sites:**
- `src/workflow/security-review/run-security-review.ts:56`
- `src/workflow/security-review/run-security-review.ts:144`

### 4.6 `SecurityReviewStepResponse` — field-add

Two new members, not-enabled and stopped, and on done the path of the detail file or the reason it was not saved, with the totals of what a cut left out. Stopped and done replies are cut to the stated limits and carry full totals.

```
+ | { next: 'not-enabled'; message: string }
+ | { next: 'stopped'; stops: readonly StopReason[]; stopCount: number; markdown: string; degraded: boolean; detailPath?: string; detailNotSaved?: string }
done: + detailPath?: string; + detailNotSaved?: string; + totals: { entriesByHeading; limits; leftOut }
```

**Call sites:**
- `src/workflow/security-review/handle-security-review-step.ts:74`
- `src/workflow/security-review/handle-security-review-step.ts:83`

### 4.7 `REVIEW_ENABLED (read here)` — invariant-change

The one constant Story s6 builds, false until the review framework is integrated; not a setting. The review step reads it before anything else and answers not-enabled while it is false. Today the step runs whenever it is called; as shipped after this Story it runs nothing until the constant is turned on. The audit runner does not read it, so the acceptance suite can use the runner either way.

**Call sites:**
- `src/workflow/security-review/handle-security-review-step.ts:375`

### 4.8 `SecurityReviewStepDeps` — field-modify

The collectDependencyAdvisories dependency is removed; an audit runner and a snapshot builder are added beside the freshness and model dependencies, so tests give stand-ins and production takes shippedAuditRunner and snapshotBuilderFactory. reviewEnabled is added, taking REVIEW_ENABLED when absent, so a test can run the step with the review on or off.

```
- readonly collectDependencyAdvisories?: typeof collectDependencyAdvisories
+ readonly auditRunner?: AuditRunner
+ readonly snapshotBuilder?: SnapshotBuilder
+ readonly reviewEnabled?: boolean
```

**Call sites:**
- `src/workflow/security-review/handle-security-review-step.ts:259`
- `src/workflow/security-review/handle-security-review-step.ts:271`

### 4.9 `the security review's dependency audit and the order of the step` — invariant-change

Today the model is resolved first, the previous collector audits the named targets only, and nothing about a dependency can stop a review. The audit now runs on the copy before the model is resolved, covers the whole copy and can stop the review. An unavailable model is learnt only after the audit. The previous collector, its evidence type and the content identity stay in the repository, unused by the review.

```
REVIEW_ENABLED false -> not-enabled, nothing else; true -> stale-index decision -> copy -> audit -> (stopped: write the detail file to the caller's folder, answer) | (complete: model -> rounds on the copy -> confirm -> report, detail file written); the copy is removed in every ending
```

**Call sites:**
- `src/workflow/security-review/handle-security-review-step.ts:342`
- `src/workflow/security-review/collect-dependency-advisories.ts:664`
- `src/workflow/security-review/run-security-review.ts:205`

### 4.10 `the code pass prompt and session options` — field-modify

When a snapshot is given, the read-only session's working folder is the copy's root and it carries the repository view; the prompt lists the named files and states the copy's scope. Without a snapshot nothing changes.

```
+ snapshot?: ReviewSnapshot on runSecurityCodePass and buildSecurityRoundHooks
```

**Call sites:**
- `src/workflow/security-review/security-round-hooks.ts:41`
- `src/workflow/security-review/security-round-hooks.ts:69`
- `src/workflow/security-review/security-round-hooks.ts:107`

### 4.11 `the standalone security review entry point` — field-remove

Removed (decision 89): the insrc_security_review_step MCP tool and its phase row, its row in the daemon's step host, its name in the step tool names and in the router's main-thread list, the daemon wrapper module with its test, and its row in the steering block and the project instructions. The tests that list the step tools are updated. The handler function, its request and response types and the 'security.review' model role stay. No VS Code or JetBrains client names the tool.

```
- tool insrc_security_review_step
- STEP_TOOL_NAMES: 'insrc_security_review_step'
- handleSecurityReviewStepCall
```

**Call sites:**
- `src/mcp/server.ts:97`
- `src/mcp/server.ts:785`
- `src/daemon/steps/host.ts:83`
- `src/daemon/steps/security-review-step.ts:79`
- `src/shared/step-context.ts:186`
- `src/daemon/threads/router.ts:248`
- `src/prompts/steering-block.md:115`

### 4.12 `SecurityReviewStepFreshRequest` — field-add

One optional field, detailFolder: the absolute path of a managed temp entry folder the calling agent allocated beforehand with the existing insrc_temp_* tools. The step writes the review detail file there and allocates, renews and releases nothing. The folder is held with a paused request's state. A request without it is unchanged and its reply says the detail was not saved.

```
+ readonly detailFolder?: string | undefined
```

**Call sites:**
- `src/workflow/security-review/handle-security-review-step.ts:52`
- `src/workflow/security-review/handle-security-review-step.ts:66`

## 5. Diagrams

- [Sequence diagram](./sequence-diagram.html)

## 6. Interaction with shared contracts

| Contract | Role | How |
| :--- | :--- | :--- |
| `sc12` | implements | Implements the runner, its factory and the shipped composition exactly as the HLD sketches them, plus the ledger composer, the reply cut, the review detail file and the review step's use of them as its only dependency audit. The runner asks no registration, so the acceptance suite can audit a temporary repository. |
| `sc1` | consumes | Reads the registry's units to find each language's unit and its dependencies; takes no language decision. |
| `sc2` | consumes | Composes the ledger in its states, causes, skip reasons and not-checked reasons, using the existing snapshot-left-out skip reason, and fills the one field added for the advisory sources asked. |
| `sc3` | consumes | Reads resolved dependencies, graph outcomes and unread inputs, and passes each unit to the advisory client. |
| `sc4` | consumes | Reads the provenance setting for the registered repository. |
| `sc5` | consumes | Gives the permission gate factory to the gatherer; the audit holds no gate of its own. |
| `sc6` | consumes | Gives the settler to the gatherer, and relies on it only adding to the stored left-over lists and the record of tool versions in use for a root that is not the registered repository (decisions 102 and 103). |
| `sc7` | consumes | Gathers the copy once, with no ignore rules and the signal, leaving the gathering limits to the factory's own settings. |
| `sc8` | consumes | Builds the whole section for the detail file and cuts it for a reply; passes every shown repository and service text through its plain-text escaping. The section carrying and printing the sources asked is Story s5's. |
| `sc9` | consumes | Asks the stop rule for the decision; it adds no stop rule of its own. |
| `sc10` | consumes | Builds the client from the shipped source registry and settings, looks up each language's distinct dependencies with the repository's provenance setting and the signal, accepts results by position, and reads each result's sources asked and matches already found. Which sources cover an ecosystem is the client's to decide. |
| `sc11` | consumes | Makes the copy through the snapshot builder, audits its root, reads settings for its repository, records its left-out content (including a file left out for its path, which the snapshot's Story adds) and named files, states its scope, runs the code rounds on it with its view and confirmation, and removes it in every ending. |

## 7. Error paths

**Error cases**

- **The step is called while REVIEW_ENABLED is false, fresh or resumed.** (recoverable)
  - Detection: The step reads the constant before anything else.
  - Response: It answers not-enabled with a message; nothing is read, consumed, run or written.
  - User impact: The caller learns the review did not happen and can never read the answer as a clean review.
- **The copy cannot be made: the repository is not a git working tree, a named path is refused by the builder or neither present nor committed, or git or the disk fails.** (recoverable)
  - Detection: The snapshot builder rejects with SnapshotRefusedError or SnapshotFailedError before anything else of the review has run.
  - Response: The step rethrows it to its caller; no audit, model, round, detail file or receipt follows. The builder removes what it made.
  - User impact: The review gives no answer but the error, and the user corrects the request or the repository.
- **Gathering, the advisory client, the stop evaluator or the reporter fails in a way their contracts do not allow, including a ledger the evaluator refuses.** (terminal)
  - Detection: The call inside run rejects with an error that is not the signal's abort reason.
  - Response: The error leaves run and the step; no round starts, no detail file is written and the copy is removed.
  - User impact: The review fails with an error and gives no verdict; a bug in composing the ledger is loud, never read as complete.
- **The advisory client throws for a reason other than cancellation, returns a different number of results, or returns a result that does not answer its place.** (recoverable)
  - Detection: The call is guarded; the count of results is compared with what was asked, and at each place the result's coordinate and source are compared with the dependency's (a difference in the registry host alone is accepted).
  - Response: Every dependency left without an accepted result is unavailable with cause advisory-unavailable, which stops the review.
  - User impact: A faulty lookup is never read as clean, and a correct one for a private registry is not mistaken for a faulty one.
- **An enabled advisory source that covers a package's ecosystem is unreachable or answers unreadably, or a version cannot be compared, whether or not another source listed something.** (recoverable)
  - Detection: The client returns unavailable or version-uncomparable for the dependency, with the sources concerned in its detail and the matches already found.
  - Response: An unavailable entry with the matching cause naming the source and any advisory already found; the stop rule stops.
  - User impact: The stop names each package, the source that could not answer, what was already found and what would resolve it.
- **No advisory source is enabled, an enabled one is not in the registry, no enabled source covers a package's ecosystem, an advisory setting is invalid, or a stored private name pattern cannot be used.** (recoverable)
  - Detection: The client returns every dependency it cannot look up as unavailable with that reason, and sends nothing for it.
  - Response: Unavailable entries with cause advisory-unavailable carrying the reason; the stop rule stops.
  - User impact: A review is never clean because nothing was asked; the user repairs the named setting.
- **The review settings cannot be read when the audit starts.** (recoverable)
  - Detection: The gatherer reads them first and records one failed entry with cause settings-unreadable at path '.', every unit being could-not-run.
  - Response: Nothing is looked up and the stop rule stops with that reason.
  - User impact: The user repairs the settings; nothing was run or sent on a guess.
- **A write of what the review's settlement adds to the stored patterns, the left-over lists or the record of versions in use is refused or fails.** (recoverable)
  - Detection: The settlement answers the affected scopes unavailable with the store's detail.
  - Response: The gatherer records them as unavailable and the stop rule stops.
  - User impact: A review never reports as settled a file or version the person cannot act on.
- **The provenance setting becomes unreadable after gathering, before the lookup.** (recoverable)
  - Detection: The runner's own read of the setting for the registered repository returns the unreadable marker.
  - Response: Nothing is sent; local-path and workspace dependencies are recorded in-repository, every other dependency is unavailable (not looked up) and one unavailable entry with cause settings-unreadable names the setting.
  - User impact: The review stops and names the setting to repair; no coordinate was sent without its mirrors and private name patterns.
- **A language cannot establish a project's graph: it reports established false, or the gatherer recorded a refusal, a timeout or a changed copy for it.** (recoverable)
  - Detection: A ProjectGraph with established false, with or without a gatherer entry for the same project.
  - Response: One unavailable entry with cause graph-not-established carrying the graph's reason is written for the project in every case, beside any entry the gatherer wrote.
  - User impact: A project is never silent: the stop names it, its reason and how to resolve it.
- **A language reports an input it could not read: a lockfile look-alike no reader reads, a format version it does not list, something it does not understand where no version is stated, or a lockfile that is not in the copy.** (recoverable)
  - Detection: An UnreadInput in the graph outcome.
  - Response: One unavailable entry for its path with cause lockfile-unread, format-not-readable (naming any stated version) or lockfile-not-in-scope, never an audited entry for that project's dependencies from that input.
  - User impact: The project is not checked and is never reported as clean; the file is named.
- **A lockfile the language needs is not in scope: uncommitted and not named, named and deleted, left out because its path cannot be passed safely, or absent altogether.** (recoverable)
  - Detection: The unread input's path is looked for in the snapshot's left-out list and named files.
  - Response: The entry says which it is and what to do: commit or name it, restore it, rename it, or commit or name it.
  - User impact: The user is told the exact file and the exact fix.
- **The review detail cannot be saved: the caller gave no detailFolder, the folder is not an existing real folder directly under the managed temp root of the repository's checkout (a link, a folder of another checkout or another owner, an expired or removed entry), or the write fails.** (recoverable)
  - Detection: The detail writer checks the folder against the daemon's managed temp resolution before writing and guards the write; every failure is returned, never thrown.
  - Response: The reply is still given, cut as usual, with a line and a detailNotSaved reason saying the full detail was not saved and what to do (allocate a managed temp entry and pass its folder); the failure is logged; nothing is written outside the folder and nothing in the repository, and the stop is not changed.
  - User impact: The stop is still given and the shown reasons are the cut ones; to see the rest the caller runs the review again with a valid folder. An infrastructure problem never turns a stop into a completion.
- **The caller cancels while the copy is made or the audit runs.** (recoverable)
  - Detection: The signal given to the builder and the runner; both reject with its reason, and the step checks it between its stages.
  - Response: The step throws SecurityReviewCancelledError; a running tool session is ended, no further request is sent, no detail file, model or round follows and the copy is removed.
  - User impact: Cancellation takes effect without waiting for the audit to finish; only a program a tool run deliberately detached on macOS may still be running.
- **The security model is unavailable after the audit completed.** (recoverable)
  - Detection: Resolving the model fails or returns unavailable.
  - Response: Refused as today with no fallback; no round starts and the copy is removed.
  - User impact: The user learns of it only after the audit has run and repeats the review once a model is available.
- **The selected provider cannot enforce the repository view, or a round fails after a complete audit.** (recoverable)
  - Detection: The code pass rejects with RepositoryViewUnsupportedError, or the round rejects as today.
  - Response: The failing receipt is recorded as today, the review rejects and the copy is removed; no session is tried without the view.
  - User impact: No verdict; the user configures a provider that can enforce the view or runs the review again.
- **The copy cannot be removed after the review.** (recoverable)
  - Detection: remove rejects with SnapshotFailedError.
  - Response: The failure is logged and the review's own answer is returned unchanged; a later build removes the abandoned folder.
  - User impact: A private folder may remain on disk until the next review.
- **The composed ledger holds no entry at all, so the stop evaluator would refuse it.** (recoverable)
  - Detection: The runner checks the entry count before evaluating.
  - Response: One unaccounted entry with cause walk-incomplete at path '.' says the copy holds no file to audit and what would resolve it.
  - User impact: An empty scope stops with a reason and is never reported as covered.
- **A language is not fully supported, or none is registered (TypeScript before its support is built).** (recoverable)
  - Detection: The gatherer records a refused entry with cause language-not-supported for the registry's refusal, or every file is unaccounted when no unit exists.
  - Response: The stop rule stops; no model, round or previous collector runs and the detail file is written when a folder was given.
  - User impact: The review fails with an error naming what is missing and no verdict.
- **A named path is neither in the working tree nor committed, or lies outside the repository.** (recoverable)
  - Detection: The snapshot builder refuses it; the freshness check no longer throws for a missing named target but still rejects one outside the repository.
  - Response: SnapshotRefusedError with the path and the reason reaches the caller.
  - User impact: The user corrects the request.
- **The repository folder's own path holds a character the copy or the session view cannot carry ('?', '{', '}' or a backslash).** (recoverable)
  - Detection: The snapshot builder or the view refuses it before anything is written.
  - Response: The call fails with an error naming the character and saying to review from a path without it; no audit, model, round or detail file follows and the builder removes what it made.
  - User impact: Such a repository cannot be reviewed until it is reached by another path; this follows from Story s8's view and is accepted.
- **An infrastructure failure other than the detail file: the copy cannot be made or removed, the disk fails, the security model is unavailable, or the review is cancelled.** (recoverable)
  - Detection: The builder, the model resolution or the signal reports it; none of these is a coverage gap.
  - Response: It is handled where it happens: the copy is removed, the review answers with a clear error (or SecurityReviewCancelledError), no detail file and no repository record is written, and nothing is left that blocks a new run.
  - User impact: The user runs the review again once the cause is fixed; only a functional failure, a stop, produces detail for the caller.

**Edge cases**

| Input | Expected |
| :--- | :--- |
| A resumed call with a paused token while REVIEW_ENABLED is false. | not-enabled; the token is not read or consumed. |
| A repository whose files are all accounted for and whose languages are fully supported. | Complete: every dependency of every project has an advisory entry, the report states the commit, the named files and the sources asked with their addresses, and the rounds run on the copy. |
| A repository with a package.json, requirements.txt or Cargo.toml and no registered language. | Stopped, naming each file as unaccounted and what would make it supported; nothing is sent, no source is listed as asked and the previous collector is not called. |
| A repository with no files in the copy. | Stopped with the one walk-incomplete entry; never complete. |
| An established graph with no dependencies. | One audited entry for the project; nothing is sent for it. |
| The same dependency in many projects of one language. | Sent once to each source; each project directory gets its own entry; one finding per advisory. |
| The same advisory listed by two enabled sources. | One finding naming both sources. |
| One enabled source lists an advisory for a package and another that covers its ecosystem cannot be reached. | Stopped; the package's entry names the source that could not answer and the advisory already found. |
| One enabled source covers only npm and another covers PyPI. | Each package is asked only of the sources covering its ecosystem, and a source that does not cover it is left out, not failed. |
| A source's address changed in the settings between two reviews. | Each report names the address its own audit asked. |
| A subproject that exists only uncommitted, with its own tool version, when a review runs. | The audit does not see it and takes nothing off the stored records, so its version and its listed files stay on record. |
| A review is the first to see a new tool version, and its patterns drop files nobody approved. | The review stops as held, and the version is added to a recorded list, so the files can be approved in Review settings. |
| The same coordinate in one directory once from the public registry and once from an undeclared registry. | Looked up as two dependencies; one entry for the directory, taking the more serious state (not-checked when the public one is clean), its detail naming both. |
| A dependency from a private registry that declaring would not make public, so the client returns it without its host. | Accepted at its place and recorded as not checked; the review is not stopped on its account. |
| Only private, git, tarball and in-repository dependencies. | Complete; each is not checked or in-repository with its reason, and no source is listed as asked. |
| A file in the repository whose path holds '?', '{', '}' or a backslash, named or not. | Listed as skipped with that reason and the review goes on; a finding on it is not confirmed against the copy. |
| A whole project inside a folder whose name holds one of those characters, such as a project template folder named '{{name}}'. | Its files are listed as skipped, its dependencies are not audited and the review can complete (decision 62). |
| A project of a language that establishes its graph without a lockfile. | No lockfile entry and no stop on its account. |
| An uncommitted lockfile that the request does not name, of a language that cannot establish its graph without it. | Stopped, naming the file and saying to commit it or name it. |
| A lockfile the request names that has been deleted from the working tree. | Stopped, saying it was named and is deleted and is to be restored. |
| A lockfile or manifest stating a format version the language does not list. | The project is not checked, naming the file and the stated version; stopped. |
| A handler reports an unread input and also lists dependencies. | The dependencies keep their entries and the unread input has its own; the stop names the unread file. |
| A request naming two files of a large repository. | The whole copy is audited, not only the named files. |
| Hundreds of untracked files in a few folders. | One skipped entry per path, none stopping the review; the reply cuts the group and gives the total. |
| Thousands of ignored folders and links. | The detail file holds every one; the reply shows at most 200 entries of the group with the full total and the detail file's path. |
| A submodule or large file whose content is not on the machine. | Stopped by an unavailable entry with cause walk-incomplete naming it and how to fetch it. |
| Thousands of stop reasons. | The reply lists at most 200, at most 20 per cause in the text, with the count; the detail file holds all. |
| A named file deleted from the working tree but committed. | Admitted: the freshness check does not throw, the copy holds the committed version removed as s8 states, and the report's scope shows it as gone. |
| A temporary git repository with no settings entry, audited directly through the runner. | Audited with the default settings; nothing asks whether it is registered. |
| A review resumed with proceed:false (degraded). | The audit is the same; the degraded flag concerns only the graph and is carried on the report and the detail file. |
| A round finding that names a file the copy does not hold. | Set apart as out of scope in the report, not counted among the findings. |
| A language whose unit failed. | Its dependencies are not looked up; its own failed entry stops the review. |
| Two reviews of the same repository at the same time. | Each has its own copy, review id, detail file and answer; neither removes the other's folder. |
| A stopped review with no detailFolder in the request. | The reply is cut as usual and says the detail was not saved because no folder was given; nothing else changes. |
| A detailFolder that is not a direct entry of the checkout's managed temp root, or is a link, or has expired. | Nothing is written there; the reply says the detail was not saved and why. |
| A detailFolder given on a request that pauses with confirm_wait and is later resumed. | The step holds the folder with the paused request's state, so the resumed call writes to the same folder; the resumed request carries no folder of its own. |
| A complete audit and a finished review with a detailFolder. | The detail file of kind 'complete' holds the whole coverage, the sources asked and limits, the reply carries its path and the cut coverage, and the durable REVIEW copy of the finished review is written as today. |

**Invariants to preserve**

- While REVIEW_ENABLED is true there is no flag, setting or argument that skips the audit or ignores a stop, and no stop is turned into a completion by anything the step does after it. The advisory settings choose where advisories are asked, never whether: with no source that can answer, the review stops. [[c12]]
- While REVIEW_ENABLED is false the step reads, writes and runs nothing, and its answer cannot be read as a clean review. [[c89]]
- Every advisory source an audit asked is named with its address in the report, the stopped reply and the detail file, and no cut removes it. [[c87]]
- The previous dependency collector, its evidence type, the content identity and their tests are left in the repository and working; the review simply no longer calls them. [[c13]]
- A failed round still records its failing receipt, an unavailable model is refused with no fallback, and dependency findings carry the check id dependency-advisory and no receipt id. [[c13]]
- confirm_wait, the stale-index pause and the existing request shapes and done fields keep their meaning (the one new optional request field, detailFolder, changes none of them); a single-use state token still cannot be replayed. [[c12]]
- A cancelled review sends no further advisory request and gives no findings or verdict, and the copy is removed in every ending. [[c19]]
- The step writes no review record to the repository for a stop and writes its detail only into a managed temp folder the caller allocated and that belongs to the checkout; a finished review's REVIEW copy still goes only through the guarded durable copy; and project tooling runs only through the permission gate the gatherer holds. [[c6]]
- A review only adds to the stored left-over lists and to the record of tool versions in use; it takes nothing off either. [[c94]]
- An infrastructure failure never turns a stop into a completion and never leaves a copy behind, and only a stop produces a detail file of kind 'stopped'. [[c12]]

## 8. Test strategy

**Test framework:** `node:test with node:assert/strict (the daemon's convention, as handle-security-review-step.test.ts uses); live-service tests gated by INSRC_LIVE_TESTS=1`

**Test levels**

- **unit** — Prove the ledger composition, the reply cut, the review detail file and the runner's order, over stand-in parts and hand-made inputs.
  - Subjects: `composeAuditLedger dependency entries: matched and clean are audited, in-repository, not-checked with reason and host, unavailable and version-uncomparable, each with what would resolve it`, `composeAuditLedger keeps the advisories already found in an unavailable or version-uncomparable entry's detail, each with its source, beside the source that could not answer`, `composeAuditLedger lists each distinct advisory source and address once, sorted, and none when nothing was looked up`, `composeAuditLedger gives one entry per directory, language and subject and takes the most serious state, its detail naming each source`, `composeAuditLedger: an established graph with no dependency has one audited entry named by the project kind`, `composeAuditLedger required test (the 2026-12-06 decision): a graph with established false and no gatherer entry gets a graph-not-established entry carrying the handler's reason; the same graph with the gatherer's refusal or timeout entry gets both`, `composeAuditLedger unread inputs: lockfile-lookalike gives lockfile-unread naming the file, format-not-listed and not-understood give format-not-readable naming any stated version, lockfile-not-in-scope gives lockfile-not-in-scope, and none is ever audited`, `composeAuditLedger lockfile wording: an uncommitted unnamed file is to be committed or named, a named deleted file is to be restored, a file left out for its path is to be renamed, an absent file is to be committed or named`, `composeAuditLedger left-out content: uncommitted-change, ignored-directory, ignored-link and unsafe-path are skipped as snapshot-left-out and content-unavailable is unavailable with walk-incomplete and its fetch command`, `composeAuditLedger gives a failed or could-not-run unit no dependency entries and never throws for a well-typed input`, `audit runner: gathers once with ignore rules none, patterns settle and graphs true, for the registered repository's settings and the copy's root`, `audit runner: one lookup per language over distinct dependencies in registry order, results accepted by position, a wrong count or a result that does not answer its place makes the dependency unavailable`, `audit runner: an unreadable provenance setting sends nothing, records local-path and workspace as in-repository and the rest as unavailable, and adds a settings-unreadable entry`, `audit runner: an empty composed ledger gets the one walk-incomplete entry and stops`, `audit runner: a stop gives stops, scope and coverage and no advisories; a complete audit gives every advisory result in order and the evaluator's limits`, `audit runner: the signal aborted before gathering, during gathering, between languages and during a lookup rejects with its reason and no later request is sent`, `cutCoverageForReply: at most 200 entries per heading, at most 200 stops and 20 per cause in the text, full totals, advisory sources never cut, input unchanged, never throws`, `writeReviewDetail: writes review-detail-<reviewId>.json into a folder that is a direct entry of the checkout's managed temp root, owner-only, whole and without following a link; returns its path; returns notSaved (never throws) for no folder, a link, a folder of another checkout, another owner, an expired or missing folder or a failed write; writes nothing in the repository or outside the folder`
  - Fixtures: `A stand-in language unit and registry with scripted graph outcomes, unread inputs and refusals`, `A stand-in advisory client, and stand-in advisory sources in a test registry with scripted answers, call counts and an abortable wait`, `A scripted gatherer factory returning a fixed GatherResult`, `A snapshot stand-in with named files and left-out entries of every kind`, `A temporary managed temp root with allocated entry folders (own, another checkout's, a link, expired) standing in for the daemon's managed temp resolution`
- **integration** — Run the real step handler, with the review switched on by the test unless stated, with the real audit runner, the real advisory client, the real snapshot builder and the real ledger over a temporary git repository, with stand-ins only for the model, the advisory sources and the code sessions.
  - Subjects: `With the review switched off the step answers not-enabled for a fresh and a resumed request, reads and writes nothing, and leaves a paused token usable`, `A complete audit resolves the model, runs both rounds on the copy with its root as the session's working folder and the repository view, confirms findings against the copy and reports the commit, the named files, the coverage and the limits`, `A repository with no registered language answers stopped: no model is resolved, no round runs, no receipt is written, the previous collector is never called, nothing is written to the repository, and the detail file in the caller's folder holds every reason`, `A stopped answer carries the cut reasons with their full count and the detail file's path, the text states no findings and no verdict are given, and the copy's folder is gone afterwards`, `A source that cannot answer stops the review, and the stopped text and the detail file name the source, its address and any advisory another source already found`, `With no advisory source enabled, or an invalid advisory setting, the review stops with that reason and nothing is sent`, `The finished report, its supplemental text, the stopped text and the detail file name every advisory source asked with its address, and a changed address shows in the next review`, `A file whose path holds '?', '{', '}' or a backslash is shown as skipped with that reason and the review completes`, `A stopped answer with no detailFolder, or with a folder that is not a managed temp entry of the checkout, still answers and says the detail was not saved and why; the stop is unchanged`, `A named file that is deleted but committed is admitted: the freshness check does not throw and the report's scope shows the file as gone; a path that is neither present nor committed is refused with the builder's message`, `The step order: stale index pause first, then the copy, then the audit, then the model; an unavailable model after a complete audit is refused with no fallback and the copy removed`, `A round that fails after a complete audit records its failing receipt as today and the copy is removed; a provider that cannot enforce the view is refused with no session started`, `Cancelling while the copy is made, while the audit runs and before the rounds throws SecurityReviewCancelledError, writes no detail file, resolves no model, and removes the copy`, `The audit sends no coordinate beyond the advisory client and runs no program beyond the gatherer's permission gate; the previous collector is not called`, `The report holds one finding per affected package version and advisory across projects, languages and sources, with check id dependency-advisory and no receipt id, and its supplemental text escapes repository and service text through the reporter`, `Two reviews of one repository at the same time each answer their own detail file and copy`, `A detailFolder given on a request that pauses with confirm_wait is held with the paused state, so the resumed call writes the detail file to the same folder`, `A finished review with a detailFolder writes a detail file of kind 'complete' beside the unchanged durable REVIEW copy, and the reply carries the cut coverage and its path`, `An infrastructure failure (copy cannot be made, model unavailable, cancellation) writes no detail file, leaves no copy behind, and the same review can be run again at once`, `A repository folder path holding '?', '{', '}' or a backslash is refused with an error naming the character`, `After a review of a repository with an uncommitted subproject, every stored left-over file and recorded tool version is still there, and a version the review was the first to see is added to a recorded list (needs the third Story's rules)`
  - Fixtures: `A temporary git repository with committed, uncommitted, named, deleted and ignored files, a file whose path holds a brace, and a lockfile of each kind`, `A scripted model selection and a scripted read-only session that returns findings naming copy and absent files`, `The step state store test seam for the stale-index pause`, `Two stand-in advisory sources in a test registry with test values for their enabled and address settings`
- **contract** — Pin the exported sc12 shapes and the behaviour existing callers rely on.
  - Subjects: `The exported types match the sc12 sketch, the not-enabled and stopped members of the step response and the optional detailFolder request field`, `The shipped audit runner builds its advisory client from the shipped source registry and the daemon-wide advisory settings, and no request, repository setting or environment variable changes which sources are asked`, `The step reads REVIEW_ENABLED from its one definition and answers not-enabled as shipped`, `No MCP tool, step-host row, daemon method or steering row names a security review step, and the schema registry, step host and MCP process tests no longer list it`, `The handler's module refuses a request that mixes fresh and resumed fields or gives only one of epicHash and storyId`, `The step's request shapes, confirm_wait and the done reply's existing fields are unchanged, and the existing handle-security-review-step tests for registration, containment, the freshness pause and degraded runs pass with only their dependency stand-ins changed and the review switched on`, `The step's deps offer no way to run a review without its audit or to ignore a stop`, `The previous collector and its tests pass unchanged and nothing in the review imports it`, `A read-only session without a snapshot builds exactly today's arguments and prompt`
- **live** — A real daemon, a real repository and a real code session, run only with INSRC_LIVE_TESTS=1, calling the step function directly with the review switched on by the test.
  - Subjects: `A real review of a registered temporary repository holding a package.json and no registered language, given a managed temp folder the test allocated with the insrc_temp_* tools, stops, names the file, writes the detail file there and leaves no folder behind`, `Cancelling a real review while its audit runs ends the audit, sends no further request and returns no findings or verdict`
  - Fixtures: `A running daemon with a registered temporary repository`, `An installed claude CLI for the round check`

**Acceptance mapping**

| Criterion | Proving tests |
| :--- | :--- |
| `ac51` | `audit-ledger.test.ts: composeAuditLedger dependency entries: matched and clean are audited, in-repository, not-checked with reason and host, unavailable and version-uncomparable, each with what would resolve it`, `audit-runner.test.ts: audit runner: a stop gives stops, scope and coverage and no advisories; a complete audit gives every advisory result in order and the evaluator's limits`, `handle-security-review-step-audit.test.ts: A complete audit resolves the model, runs both rounds on the copy with its root as the session's working folder and the repository view, confirms findings against the copy and reports the commit, the named files, the coverage and the limits`, `handle-security-review-step-audit.test.ts: A source that cannot answer stops the review, and the stopped text and the detail file name the source, its address and any advisory another source already found` |
| `ac52` | `handle-security-review-step-audit.test.ts: A repository with no registered language answers stopped: no model is resolved, no round runs, no receipt is written, the previous collector is never called, nothing is written to the repository, and the detail file in the caller's folder holds every reason`, `handle-security-review-step-audit.test.ts: The step's deps offer no way to run a review without its audit or to ignore a stop`, `audit-runner.test.ts: audit runner: an empty composed ledger gets the one walk-incomplete entry and stops` |
| `ac53` | `review-detail.test.ts: writeReviewDetail: writes review-detail-<reviewId>.json into a folder that is a direct entry of the checkout's managed temp root, owner-only, whole and without following a link; returns its path; returns notSaved (never throws) for no folder, a link, a folder of another checkout, another owner, an expired or missing folder or a failed write; writes nothing in the repository or outside the folder`, `handle-security-review-step-audit.test.ts: A stopped answer carries the cut reasons with their full count and the detail file's path, the text states no findings and no verdict are given, and the copy's folder is gone afterwards`, `handle-security-review-step-audit.test.ts: A stopped answer with no detailFolder, or with a folder that is not a managed temp entry of the checkout, still answers and says the detail was not saved and why; the stop is unchanged` |
| `ac54` | `audit-ledger.test.ts: composeAuditLedger lockfile wording: an uncommitted unnamed file is to be committed or named, a named deleted file is to be restored, a file left out for its path is to be renamed, an absent file is to be committed or named` |
| `ac55` | `audit-ledger.test.ts: composeAuditLedger unread inputs: lockfile-lookalike gives lockfile-unread naming the file, format-not-listed and not-understood give format-not-readable naming any stated version, lockfile-not-in-scope gives lockfile-not-in-scope, and none is ever audited` |
| `ac56` | `audit-ledger.test.ts: composeAuditLedger unread inputs: lockfile-lookalike gives lockfile-unread naming the file, format-not-listed and not-understood give format-not-readable naming any stated version, lockfile-not-in-scope gives lockfile-not-in-scope, and none is ever audited`, `audit-ledger.test.ts: composeAuditLedger required test (the 2026-12-06 decision): a graph with established false and no gatherer entry gets a graph-not-established entry carrying the handler's reason; the same graph with the gatherer's refusal or timeout entry gets both` |
| `ac57` | `audit-runner.test.ts: audit runner: the signal aborted before gathering, during gathering, between languages and during a lookup rejects with its reason and no later request is sent`, `handle-security-review-step-audit.test.ts: Cancelling while the copy is made, while the audit runs and before the rounds throws SecurityReviewCancelledError, writes no detail file, resolves no model, and removes the copy`, `audit-runner.live.test.ts: Cancelling a real review while its audit runs ends the audit, sends no further request and returns no findings or verdict` |

## 9. Migration

**State before:** A security review is reached through the insrc_security_review_step MCP tool (src/mcp/server.ts:785), which the daemon runs through a wrapper module. It resolves its model first, then calls the previous dependency collector over the named targets only (handle-security-review-step.ts:353), then runs two code rounds in the live checkout with a content identity it recomputes before each round (run-security-review.ts:205). The collector audits only npm, cargo and the Python managers and nothing about a dependency can stop a review; unresolved and unavailable sources are two string lists on the report. The step answers confirm_wait or done only, and refuses a named file that is deleted but committed. A finished review is copied to REVIEW-<reviewId>.json by finalizeAndCleanup (checkpoint.ts:640); a failed one writes no detail for its caller. The code pass starts its read-only session in the repository (security-round-hooks.ts:69) and findings are not confirmed against any copy.

**State after:** The review is a function with no entry point of its own, waiting for the code review framework to call it, and while REVIEW_ENABLED is false, as shipped, it answers not-enabled and does nothing. With it on, the review makes a private copy after the freshness decision and runs the audit on it before the model is resolved. The audit gathers the whole copy through the registered languages, asks every enabled advisory source about each language's dependencies once, writes every outcome, unread input, graph that could not be established, left-out path and source asked into one ledger, and the stop rule decides. A stop answers { next: 'stopped' } with the cut reasons and the sources asked and gives no findings or verdict; the whole coverage and every reason are written as one detail file into a managed temp folder the caller allocated and passed as the optional detailFolder, the reply carries the file's path (or says it was not saved), and the calling agent writes its own REVIEW file from it; the step writes nothing to the repository for a stop. A complete audit resolves the model and runs both rounds on the copy with the session view and finding confirmation, and the report states the commit, the named files, the coverage, the sources asked and the limits. A named file deleted but committed is admitted, and a file whose path cannot be passed safely is shown as skipped. The copy is removed in every ending, and an infrastructure failure writes no detail and can be run again at once. The previous collector, its evidence type and the content identity stay in the repository, unused by the review. While no language unit is registered, every review of a repository with files stops.

**Zero downtime:** yes — **Data rewrite:** no

**Steps**

1. Add the audit runner, its factory, the shipped composition, the ledger composer and the reply cut as new modules of the language-coverage folder, with their tests over stand-in parts and stand-in advisory sources. Nothing imports them yet. The one ledger field for the sources asked and the unsafe-path left-out kind are built by the Stories that own those types and must be in place first. — ↩ rollbackable
2. Add the review detail writer beside the security review: it checks a caller-supplied folder against the daemon's managed temp resolution and writes one owner-only JSON file there without following a link, with its tests. It allocates, renews and releases no managed temp entry and writes nothing in the repository. — ↩ rollbackable
3. Give the code pass and the round hooks an optional snapshot; with one, the session starts in the copy's root with the repository view and the prompt states the scope. Calls without a snapshot stay exactly as they are. — ↩ rollbackable
4. Change runSecurityReview, assembleSecurityReport and the report type to take the complete audit and the snapshot, drop the content-identity checks and the two old string lists, add scope, coverage, limits and the confirmation results, and update the report and orchestrator tests. — ↩ rollbackable
5. Switch the step handler: answer not-enabled before anything else while REVIEW_ENABLED is false, stop throwing for a missing named target during the freshness check, add the optional detailFolder to the fresh request (held with a paused request's state), take in the request-shape check, make the copy after the freshness decision, run the audit before the model, answer stopped with the detail file's path on a stop, run the rounds on the copy on a complete audit, remove the copy in every ending, and replace the collector dependency with the audit runner and the snapshot builder. Update the existing handler tests. — ↩ rollbackable _(needs: `s6 built REVIEW_ENABLED`, `s3 only adds to left-over lists and the record of tool versions in use for a root that is not the registered repository`)_
6. Remove the standalone entry point: the MCP tool and its phase row, the step host row, the tool name, the router entry, the daemon wrapper and its test, and the steering and project instruction rows; update the tests that list the step tools. — ↩ rollbackable
7. Run the live checks, calling the step directly with the review switched on (a real review that stops with a folder allocated through the insrc_temp_* tools, and a cancelled one) and record the result. — ↩ rollbackable

**Backward compat:** The insrc_security_review_step tool is removed, so an agent that used it no longer finds it; no VS Code or JetBrains client names it. Until the code review framework is integrated nothing can run a security review. For a caller of the function the behaviour changes on purpose: from this release the previous dependency audit is not used; with the review on, a repository with a language that is not fully supported, or with files no language accounts for, fails with a stopped answer, and until language units are registered that is every repository with files; with it off the answer is not-enabled. There are two new reply members, not-enabled and stopped, beside confirm_wait and done, and one new optional request field, detailFolder; the request shapes, confirm_wait and the done reply's existing fields keep their meaning, and the done reply gains the detail file's path (or the reason it was not saved) and totals. A caller that does not pass a folder still gets the stop and the cut reasons but not the full detail. The calling agent, not the step, writes the REVIEW file for a stop. SecurityReviewReport loses unresolvedDependencies and unavailableSources (only the review itself read them) and gains scope, coverage, limits and the confirmation results. The previous collector, its tests and the content identity module are untouched and still pass. Reverting the change restores today's behaviour and tool; detail files already written stay in their temp folders until the caller's lease ends and are read by nothing else.

## 10. Alternatives considered

### 10.1 a1: One runner that gathers the copy once, looks up once per language, composes one ledger and hands the review a complete audit or a stop, with the stop's full detail passed to the caller through a caller-allocated managed temp folder — **CHOSEN**

The sketched sc12 runner, with the step making the copy, running the audit before any model or round, and answering a stop with a cut reply plus a detail file in the caller's managed temp folder.

Add the audit runner and its factory exactly as the HLD sketches them. The shipped runner builds the advisory client from the shipped source registry, the daemon-wide advisory settings, the default transport, the version comparers and the clock, so a source added or removed in a later release changes nothing here. run gathers the snapshot's root once with ignore rules 'none' and the stored patterns settled, then for each language in registry order looks up the distinct dependencies of its established graphs once with the repository's provenance setting, and composes one ledger from the gatherer's entries, every dependency's advisory outcome (with any advisories already found when a source could not answer), each unread input, each established:false graph, the snapshot's left-out content, and the distinct advisory sources asked with their addresses. The stop evaluator decides; the reporter builds the section. The step makes the copy after the freshness decision, runs the audit, and only a complete audit resolves the model and runs the two rounds on the copy with the session view and finding confirmation. A stop is answered with a 'stopped' reply cut to fixed limits with full totals; the whole coverage and every stop reason are written as one JSON detail file into a managed temp folder the caller allocated and passed as one optional field, and the reply carries its path. The step writes no repository record. The copy is removed in every ending. The previous collector is no longer called. The step is a function with no entry point of its own: the standalone tool and its daemon wiring are removed, the code review framework calls the function when it is integrated, and while REVIEW_ENABLED is false the function answers not-enabled and does nothing.

### 10.2 a2: Look up project by project inside the gathering loop

Ask the advisory client for each project's dependencies as its graph is read, instead of once per language.

Keep the sc12 shapes and the same client, ledger, stop rule, step order, detail file and removal, but call the advisory client from inside the per-project loop right after a project's graph is read, so each project is looked up on its own. Distinct coordinates are not shared between projects, so the same package in many projects is asked of every enabled source again for each.

**Rejected because:** It is partial on ac51: a coordinate shared by projects is asked once per project, so two projects could record different outcomes for the same coordinate. It is partial on ac57 because interleaving gathering and lookup sends more requests before a cancel, on sc7 and sc10 because the gathering returns its result whole and the client takes a language's whole list, and on sc12 because per-project calls to every source multiply requests.

### 10.3 a3: Translate the audit into the previous evidence type and keep the review's interface

Run the new audit but hand the rounds the previous advisory evidence built from it, leaving the review's interface and report unchanged.

Build SecurityAdvisoryEvidence from the audit outcome (matches from matched advisories, unresolved dependencies and unavailable sources from the ledger) and pass it to the unchanged runSecurityReview, with the step still resolving the model first and making the copy only for the audit. The report keeps its current fields and the coverage section is appended to the markdown by the step.

**Rejected because:** It violates sc12 and is partial on most criteria: the previous evidence type cannot carry limits, skipped paths, held patterns or the sources asked, so a report could look clean while hiding what was not checked, and the model would still be resolved before the audit decides.

## 11. References

- **[[c6]]** `doc` `docs/standalone/complete-language-coverage-across-reviews-E20261202ce5d9546/SPEC.md` — "Unsupported ecosystems or unresolved coverage gaps stop the review."
- **[[c12]]** `stakeholder` `user decision in chat on when the stop is enforced` — "go with option 1"
- **[[c13]]** `stakeholder` `user decision in chat that the security review needs no legacy support` — "review is disabled, no one calls the security review till the review orchestration is built"
- **[[c19]]** `doc` `docs/plans/language-coverage-decisions.md:71` — "**Cancellable.**"
- **[[c80]]** `code` `src/workflow/security-review/handle-security-review-step.ts:353` — "const advisoryEvidence = await collectAdvisories(repoPath, targets);"
- **[[c81]]** `code` `src/workflow/security-review/run-security-review.ts:205` — "export function runSecurityReview("
- **[[c82]]** `code` `src/workflow/security-review/security-round-hooks.ts:69` — "export async function runSecurityCodePass("
- **[[c83]]** `code` `src/workflow/review-round/checkpoint.ts:640` — "export async function finalizeAndCleanup(reviewId: string, finalOutput: unknown): Promise<void> {"
- **[[c84]]** `code` `src/workflow/security-review/collect-dependency-advisories.ts:664` — "export async function collectDependencyAdvisories(
"
- **[[c85]]** `doc` `docs/plans/language-coverage-decisions.md:326` — "**Advisory sources are delegates, and fixed inputs are configurable**"
- **[[c86]]** `doc` `docs/plans/language-coverage-decisions.md:327` — "**A file whose path cannot be passed safely is named as left out**"
- **[[c87]]** `doc` `docs/plans/language-coverage-decisions.md:334` — "**The review report names the advisory sources asked and their addresses**"
- **[[c88]]** `doc` `docs/plans/language-coverage-decisions.md:424` — "**The security review is exposed only through the code review framework"
- **[[c89]]** `doc` `docs/plans/language-coverage-decisions.md:430` — "**One flag, `REVIEW_ENABLED`, keeps the security review parts dormant**"
- **[[c90]]** `doc` `docs/plans/language-coverage-decisions.md:458` — "**A review on a private copy does not update the record of tool versions in use**"
- **[[c91]]** `doc` `docs/plans/language-coverage-decisions.md:337` — "**A stopped review does not list the vulnerabilities it found**"
- **[[c92]]** `doc` `docs/plans/language-coverage-decisions.md:395` — "**A source that does not cover an ecosystem is not asked for it**"
- **[[c93]]** `doc` `docs/plans/language-coverage-decisions.md:488` — "**A review can add files to the list waiting for approval but never removes any**"
- **[[c94]]** `doc` `docs/plans/language-coverage-decisions.md:494` — "**A review can add a tool version to the record of versions in use but never removes one**"

## 12. Open questions

- Settled by the user: the audit runs before the model, so an unavailable model is learnt only after the audit; only a stop writes detail for the caller, and infrastructure failures (copy, disk, model, temp folder, cancellation) are handled, clean up and can be run again with no detail; a deleted-but-committed named file is admitted and a path neither present nor committed is an error; an empty copy stops with one walk-incomplete entry at '.'; the second graph-not-established entry beside a gatherer refusal or timeout entry stays; no lookups for a failed unit; cancellation covers the copy and the audit only (2026-12-06). A file inside the copy whose path cannot be passed safely is shown as skipped (decision 62). A stopped review lists no vulnerabilities it found (decision 72). No standalone entry point (89) and the REVIEW_ENABLED flag (90). A review only adds to the left-over lists (102) and to the record of versions in use (103, which changes 95).
- A consequence of decision 62: a whole project inside a folder whose name holds one of those characters (a template folder such as '{{name}}') is not audited and the review can still complete; it shows only as skipped.
- Owed by other Stories: the snapshot (s8) adds the unsafe-path left-out kind and lists such files (decision 62); the report section (s5, sc8) carries and prints the advisory sources asked (decision 69); the settlement (s3, revision 5) only adds to the stored records for a root that is not the registered repository; s6 builds REVIEW_ENABLED and is built before this Story. The HLD amendments for the ledger field (sc2) and the left-out kind (sc11) are filed as drafts by this design; the sc8 one is s5's.
- For the integration of the code review framework, outside this Epic: how the request, the managed temp folder and the detail file's path reach the caller, the validation of a request that comes from outside the daemon's own code, the build gate's check for security review evidence, and turning REVIEW_ENABLED on.
- HLD and definition back-flow (not an amendment type the schema offers): ac53 and the HLD's sc12 boundary and observability wording say a stopped review keeps a record in the repository, while by the user's decision the calling agent writes the REVIEW file; ac52 and the rollout phase 'the audit goes live' speak of the first release that includes this audit, while under decisions 89 and 90 it is dormant until the code review framework is integrated. They need rewording at the next revision; this design is written to the decisions.
- The detail writer checks the folder against the daemon's managed temp resolution (a real folder, a direct entry of the checkout's managed root, owned by the current user) before writing. Whether the check can use admitManagedTempProject and daemonTempAuthority from a step, or needs a small new helper in the daemon's managed temp module, is for the build to settle; the behaviour (write only into a valid caller-owned entry, never allocate) is fixed here.
- The reply limits (200 entries per heading, 200 stop reasons, 20 per cause in the text) are starting values carried from the earlier audit design and are not measured; the detail file always holds everything whole. They are to be tuned after real runs.
- The production composition (shippedAuditRunner) uses the factory each neighbouring Story exports; only some designs name their export. The names for the gatherer, reporter, stop evaluator, settings store, registry and version comparers are fixed when those Stories are built and wiring them is a one-line change here.
- The invariants cite assumption and decision ids, not analyze bundles, because the step schema takes only a cN id; several match them loosely.
- Self-audit gaps (partial): cd1 (shippedAuditRunner, composeAuditLedger, cutCoverageForReply, writeReviewDetail and their types are new names that appear in no HLD sketch), dm1 (a few call sites are not listed in an s1 bundle), ep3 (invariants cite ids, not bundles), alt2 (Epic constraints scored through the acceptance criteria), sbdry3 (departures from the HLD's wording by the user's decisions, raised above) and sbdry5 (the step also decides admission of a deleted committed file, which Story s8 left to it).
