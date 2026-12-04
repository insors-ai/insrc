<!-- insrc:artifact LLD-56dbacf7c5b20de4-s9 -->

# LLD: STORY-56dbacf7c5b20de4-s9 — Run a complete audit in one step

## Summary

**Epic:** `shared-language-coverage-foundation-reviews`
**HLD base run:** `wf-1796365658678-tibrqm`
**HLD effective hash:** `a299926f9605...`

This Story joins the earlier pieces into one audit and makes it the security review's only dependency audit. The audit covers the whole repository, looks up advisories for the public packages, records an outcome for every dependency and either completes or stops with named reasons. A stopped review gives no findings and no verdict; until language units exist, every repository with a recognised ecosystem stops.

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

**Does not apply**: No other Story of this Epic has an approved BUILD, so there is nothing built to analyse. The drafted, unapproved designs of s1 to s7 are read as design inputs.

## 2. HLD context

> See **HLD-56dbacf7c5b20de4** § 2. Framework summary

**Rollout phase:** Phase E — the security review's one audit
**Owns:** `sc11` (Audit runner)
**Consumes:** `sc1` (LanguageUnit contract), `sc2` (Coverage ledger vocabulary), `sc3` (Coordinate, provenance, graph and version model), `sc4` (Known-ecosystem marker catalogue), `sc5` (Gathering contract), `sc6` (Coverage report), `sc7` (Stop decision and required coverage), `sc8` (Advisory client and mirror declarations), `sc9` (Tooling permission gate)

**Adjacent scope (owned by other stories — do NOT implement here):**
- `s1`: The descriptor schema and its checker, the registry's storage and refusal messages, the schema-version rule, the default tooling session provider that refuses everything, the named version schemes behind VersionComparers, the contents and versioning of the marker catalogue, and the draft Gradle and Go units used in tests to check the schema before it is frozen. — owns `sc1`, `sc2`, `sc3`, `sc4`
- `s2`: How the walk visits the repository (skip directory names, links not followed, depth bound, unreadable folders recorded), how claims are attributed, how a hook is guarded and abandoned at its declared time limit and its session closed, how a changed checkout is recorded as a failure, how files read are tracked, and the sort that makes registration order irrelevant. — owns `sc5`
- `s3`: The rules that put each entry under exactly one heading, heading wording, the explicit all-audited line and the rendered text. It reads only the ledger. — owns `sc6`
- `s4`: The definition of which causes stop and which are limits, the wording of what is missing, how the required-coverage setting is stored in the repository's entry, validated and read, and the refusal to treat an unreadable setting as empty. It only decides: it calls no gatherer or service and is wired into no review. — owns `sc7`
- `s5`: The advisory service choice and batching, the provenance-to-outcome rules, how mirror declarations are stored and read, matching a version against an affected range with the unit's comparer, and the retry and timeout behaviour that makes a lookup unavailable. — owns `sc8`
- `s6`: The permission setting and its default, the isolated runner behind a session (private workspace, read-only checkout, environment), the check that the checkout is unchanged on close, and the guidance that tells the user how to enable permission. — owns `sc9`
- `s7`: How the build gate, the package tool and the analyzer are switched to the contents query for described languages while keeping their present paths for npm, pip-family and cargo until each is migrated, characterization tests that pin those paths, and tests that show the contents query and gathering give the same claims for a described language. — owns `sc10`
- `s8`: The case list and fixture layout, how a missing real tool makes a case skipped, the rule that a language is not declared complete from skipped cases alone, and the report language epics attach to their approvals. — owns `sc12`

## 3. Contract details

**Surface level:** public

### 3.1 `AuditRunnerFactory.create`

```typescript
create(parts: AuditRunnerParts): AuditRunner
```

**Parameters:**
- `parts: AuditRunnerParts` — The registry, marker catalogue, gathering, permission gate, advisory client, mirror reader, required-coverage reader, stop rule and reporter the audit joins.

**Returns:** `AuditRunner` — A runner that holds the parts and no state between runs.

**Postconditions:**
- Nothing is read, run or sent until run is called.

### 3.2 `AuditRunner.run`

```typescript
run(request: AuditRequest): Promise<AuditOutcome>
```

**Parameters:**
- `request: AuditRequest` — The repository's root and the review's targets.

**Returns:** `Promise<AuditOutcome>` — Either a complete audit with the content identity, coverage, advisory results and declared limits, or a stopped audit with the coverage and the named reasons.

**Errors:**
- `Error` when The content identity over the targets cannot be computed before gathering: the repository is not registered, has no resolvable HEAD, or a target is missing or outside it.

**Preconditions:**
- repoPath is a registered repository and the targets have been checked to lie inside it.

**Postconditions:**
- The repository is gathered exactly once and the targets never narrow what is covered.
- Each unit with at least one dependency is looked up once, over its distinct dependencies, one unit at a time.
- Every dependency of every established graph has a ledger entry under its project's directory with subject '<ecosystem>:<name>@<version>'; an established graph with no dependencies has one audited entry whose subject is the project kind.
- A matched or clean result gives 'audited'; in-repository gives 'in-repository'; not-checked gives 'not-checked' with cause 'declared-limit' and its reason; unavailable gives 'unavailable' with cause 'advisory-unavailable'; an uncomparable version gives 'unavailable' with cause 'version-uncomparable'. Each non-audited entry says what would resolve it.
- A claimed project of an auditable kind that has neither a graph nor an entry saying why is recorded as failed with cause 'unit-failed', so no project disappears.
- The outcome is stopped when the stop rule stops or when the required-coverage, declared-mirror or tooling-permission setting cannot be read; nothing is looked up while the declared mirrors cannot be read.
- A stopped outcome carries no identity, advisories or limits.
- In a complete outcome identity.over is the targets followed by every other file in filesRead, and identity.stable is true only when the identity over the targets is the same before gathering and at the end, the identity over identity.over is the same after gathering and at the end, and every text a hook was given still equals the file's content.
- No program, request or file write happens except through gathering, the permission gate and the advisory client; the previous collector is not called.

### 3.3 `runSecurityReview`

```typescript
runSecurityReview(repoPath: string, targets: ReviewTargets, opts: { reviewId: string; modelSelection: SecurityModelSelection; audit: Extract<AuditOutcome, { kind: 'complete' }>; now: string; epicHash?: string; storyId?: string; degraded?: boolean }): Promise<SecurityReviewReport>
```

**Parameters:**
- `repoPath: string` — The reviewed repository.
- `targets: ReviewTargets` — What the code pass reviews.
- `opts: { reviewId; modelSelection; audit; now; epicHash?; storyId?; degraded? }` — As today, with the complete audit in place of the previous collector's evidence.

**Returns:** `Promise<SecurityReviewReport>` — The report of the two rounds with the audit's findings, coverage and limits.

**Errors:**
- `SecurityModelUnavailableError` when The selected model is unavailable.
- `ContentIdentityMismatchError` when The audit's identity is unstable, differs when recomputed, or can no longer be computed before round 1, before round 2 or before persistence.

**Preconditions:**
- audit is the complete outcome for the same repository and targets.

**Postconditions:**
- Only a complete audit can be passed; a stopped audit starts no round and writes no receipt.
- The receipt identity, when none is named, is derived from the audit's identity value.

### 3.4 `verifyContentIdentityMatch`

```typescript
verifyContentIdentityMatch(repoPath: string, identity: AuditIdentity): Promise<void>
```

**Parameters:**
- `repoPath: string` — The reviewed repository.
- `identity: AuditIdentity` — The identity the audit pinned and the files it covers.

**Returns:** `Promise<void>` — Resolves only when the identity recomputed over identity.over equals identity.value and the audit found it stable.

**Errors:**
- `ContentIdentityMismatchError` when Unstable, different, or not computable because a covered file is gone.

**Postconditions:**
- A file the audit read that changes during the review is refused like a changed target.

### 3.5 `assembleSecurityReport`

```typescript
assembleSecurityReport(audit: Extract<AuditOutcome, { kind: 'complete' }>, codeFindings: readonly SecurityFinding[], reconciliation: readonly ReconciliationResult[], receipts: { round1: VerificationReceipt; round2: VerificationReceipt }, modelSelection: SecurityModelSelection & { status: 'configured' }, baseReport: { path: string; markdown: string }, degraded?: boolean): SecurityReviewReport
```

**Parameters:**
- `audit: Extract<AuditOutcome, { kind: 'complete' }>` — The advisory results, coverage and limits.
- `codeFindings: readonly SecurityFinding[]` — The rounds' findings with their receipt ids.
- `reconciliation: readonly ReconciliationResult[]` — As today.
- `receipts: { round1; round2 }` — As today.
- `modelSelection: SecurityModelSelection & { status: 'configured' }` — As today.
- `baseReport: { path: string; markdown: string }` — As today.
- `degraded: boolean` _(optional)_ — As today.

**Returns:** `SecurityReviewReport` — The in-memory report.

**Postconditions:**
- There is one finding per matched package version and advisory, with checkId 'dependency-advisory' and no receipt id.
- The supplemental markdown is the reporter's coverage text, the table of confirmed affected dependencies with the advisory destination, and the catalogue's stated limit, with all repository and service text neutralised.

### 3.6 `handleSecurityReviewStep`

```typescript
handleSecurityReviewStep(request: SecurityReviewStepRequest, signal?: AbortSignal): Promise<SecurityReviewStepResponse>
```

**Parameters:**
- `request: SecurityReviewStepRequest` — A fresh or resumed request, unchanged.
- `signal: AbortSignal` _(optional)_ — Cancellation.

**Returns:** `Promise<SecurityReviewStepResponse>` — confirm_wait as today, done, or the new stopped reply.

**Errors:**
- `SecurityReviewCancelledError` when Cancellation seen before the audit, after it or before the rounds.

**Postconditions:**
- The audit runs after the freshness decision and before any model is resolved.
- A stopped audit returns {next:'stopped'} with no report, findings or verdict, resolves no model and starts no round; there is no input that skips the stop.
- A done reply holds the report with long lists shortened, the totals and the path of the full report.

## 4. Data model changes

### 4.1 `AuditRequest, AuditIdentity, AuditOutcome, AuditRunner, AuditRunnerParts, AuditRunnerFactory` — new

The sc11 types exactly as sketched, in the language-coverage module with the runner.

**Call sites:**
- `src/workflow/security-review/handle-security-review-step.ts:342-373`

### 4.2 `read record (internal)` — new

For one run the runner hands gathering a view of the registry whose readGraph hooks receive a file view that notes a digest of every text returned, and a view of the permission gate whose sessionFor first notes the project's manifests and lockfiles as read from disk after the containment check, before the gate makes its copy. Descriptors, hooks' results and refusals pass through unchanged; the view of the registry refuses registration. A path noted with two different digests, or one that cannot be read back, makes the identity unstable.

**Call sites:**
- `src/workflow/security-review/content-identity.ts:100-156`

### 4.3 `advisory outcomes into the ledger (internal)` — new

A unit's dependencies are made distinct by ecosystem, name, version, source and registry host, looked up once, and each result applied to every project holding that dependency. A missing or mismatched result, or a lookup that throws, is 'unavailable'. While the declared mirrors cannot be read each project with dependencies gets one 'unavailable' entry, cause 'advisory-unavailable', saying how many were not looked up. Each unreadable setting adds a 'setting-unreadable' stop naming its key.

**Call sites:**
- `src/workflow/security-review/collect-dependency-advisories.ts:664-812`

### 4.4 `default audit composition (internal)` — new

The runner the daemon uses is created from the shipped unit registry and the implementations each owning Story exports; it takes no settings or switch of its own.

**Call sites:**
- `src/workflow/security-review/handle-security-review-step.ts:342-353`

### 4.5 `SecurityReviewReport` — field-modify

unresolvedDependencies and unavailableSources are removed; coverage: CoverageSection and limits: readonly CoverageEntry[] are added. The durable REVIEW copy holds the whole report.

```
- unresolvedDependencies
- unavailableSources
+ coverage: CoverageSection
+ limits: readonly CoverageEntry[]
```

**Call sites:**
- `src/workflow/security-review/run-security-review.ts:56-73`

### 4.6 `SecurityReviewStepResponse` — field-add

A third member, stopped: next 'stopped', stops (at most 200), stopCount, markdown, degraded and recordPath. The done member gains reportPath and totals, and its report holds at most 200 entries per coverage group, 200 unclaimed files and 200 limits. The stopped markdown says no findings and no verdict are given, groups the reasons by cause with at most 20 lines each and a count of the rest, then the coverage text and the catalogue's stated limit.

```
+ | { next: 'stopped'; stops: readonly StopReason[]; stopCount: number; markdown: string; degraded: boolean; recordPath?: string }
  done: + reportPath: string; + totals: { entriesByHeading; unclaimedFiles; limits }
```

**Call sites:**
- `src/workflow/security-review/handle-security-review-step.ts:68-83`
- `src/daemon/steps/security-review-step.ts:79-94`

### 4.7 `stopped audit record (internal)` — new

A stopped audit's whole coverage and every reason are written once through the existing durable-copy function as REVIEW-<reviewId>.json with kind 'stopped'. It holds no findings, receipts or verdict. If it cannot be written the stop is still returned, without recordPath and saying so.

**Call sites:**
- `src/workflow/review-round/checkpoint.ts:599-646`

### 4.8 `SecurityReviewStepDeps` — field-modify

collectDependencyAdvisories is replaced by auditRunner for tests. There is no production setting that selects another audit.

**Call sites:**
- `src/workflow/security-review/handle-security-review-step.ts:259-268`

### 4.9 `insrc_security_review_step description` — invariant-change

The tool description names the stopped reply and says it carries no findings or verdict. Its inputs are unchanged.

**Call sites:**
- `src/mcp/server.ts:781-808`

## 5. Diagrams

- [Sequence diagram](./sequence-diagram.html)

## 6. Interaction with shared contracts

| Contract | Role | How |
| :--- | :--- | :--- |
| `sc11` | implements | Implements AuditRunnerFactory and AuditRunner and makes the security review use them. |
| `sc1` | consumes | Reads the shipped registry's units, hands gathering a view with the same descriptors, and uses SettingUnreadable. It relies on s1 exporting one shipped registry, which the s1 design does not yet include. |
| `sc2` | consumes | Adds entries for advisory outcomes, empty graphs and unaccounted projects with the sc2 states and causes; declared limits use 'declared-limit'. |
| `sc3` | consumes | Reads each graph's dependencies and names them by coordinate. |
| `sc4` | consumes | Passes the catalogue to gathering and shows its stated limit in the report and the stop. |
| `sc5` | consumes | Calls gather once; uses the units, graphs, ledger and filesRead as they are. |
| `sc6` | consumes | Builds the section from the merged ledger and renders it. It relies on s3 also exporting its text neutraliser for the reason and advisory lines. |
| `sc7` | consumes | Evaluates the merged ledger with the required-coverage setting and adds only the two other unreadable-setting reasons. |
| `sc8` | consumes | Reads the declared mirrors and looks up each unit's dependencies; takes one result per dependency in order. |
| `sc9` | consumes | Takes the gate for the repository as the tooling provider and reads its setting for the unreadable case. |

## 7. Error paths

**Error cases**

- **The content identity over the targets cannot be computed before gathering: the repository is not registered, HEAD cannot be resolved, or a target is missing or leads outside.** (recoverable)
  - Detection: computeContentIdentity throws on the first call, which is not guarded.
  - Response: run rejects with that message; nothing is gathered, run or sent.
  - User impact: The review fails with the reason, as it does today.
- **A file gathering read is gone or unreadable when the identity over the files read, or the final check, is computed.** (recoverable)
  - Detection: The identity call or the read-back is inside a guard that catches the failure.
  - Response: A complete outcome carries identity.stable false, with the first identity over the targets when the wider one could not be formed; a stopped outcome is unaffected.
  - User impact: The review refuses with a content identity mismatch before round 1 and can be run again.
- **A target, a file a hook read or a tooling project's manifest or lockfile changes while the audit runs.** (recoverable)
  - Detection: The identity over the same files differs between two computations, or the read-back of a noted file gives a different digest, or one path was noted with two digests.
  - Response: identity.stable is false.
  - User impact: The review refuses rather than report advisories for content that is no longer there.
- **The advisory client throws, returns a different number of results or results for other dependencies.** (recoverable)
  - Detection: The call is guarded, and the count and each result's dependency are compared with what was asked.
  - Response: Every dependency without a matching result is recorded 'unavailable' with cause 'advisory-unavailable', which stops the review.
  - User impact: A faulty lookup is never read as clean.
- **The advisory service is unreachable or answers unreadably, or a version cannot be compared.** (recoverable)
  - Detection: The client returns 'unavailable' or 'version-uncomparable' for the dependency.
  - Response: Entries in the unavailable state with the matching cause; the stop rule stops.
  - User impact: The stop names each package and what would resolve it.
- **The declared-mirror setting cannot be read.** (recoverable)
  - Detection: The mirror reader returns the unreadable marker.
  - Response: Nothing is looked up; each project with dependencies gets one unavailable entry and a 'setting-unreadable' stop names the setting.
  - User impact: The user repairs the setting and runs the review again; nothing was sent on a guess.
- **The required-coverage setting or the tooling-permission setting cannot be read.** (recoverable)
  - Detection: The stop rule receives the unreadable marker for the first; the gate's setting carries it for the second.
  - Response: A stopped outcome with a 'setting-unreadable' reason for each.
  - User impact: The review stops even when no project needed that setting.
- **Gathering or the reporter fails in a way their contracts do not allow.** (terminal)
  - Detection: The call rejects.
  - Response: The error propagates out of run and the handler; no round starts.
  - User impact: The review fails with an error and gives no verdict.
- **The record of a stopped audit cannot be written.** (recoverable)
  - Detection: The durable-copy call rejects inside a guard.
  - Response: The stopped reply is returned without recordPath, its markdown says the full list was not saved, and the failure is logged.
  - User impact: The stop is still given; only reasons past the shown limit need another run to see.
- **The caller cancels while the audit is running.** (recoverable)
  - Detection: The signal is checked when the audit returns; the audit itself takes no signal.
  - Response: SecurityReviewCancelledError after the audit ends; no record, model or round.
  - User impact: Cancellation takes effect only when the audit finishes; each hook and request has its own time limit.

**Edge cases**

| Input | Expected |
| :--- | :--- |
| A repository with a package.json and no registered unit. | Stopped, naming the ecosystem, the file's location and what would make it supported; the previous collector is not called and nothing is sent. |
| A repository with no manifest, lockfile or marker and no declared required files. | Complete with no advisories; the coverage lists the files as not recognised and does not claim everything was audited. |
| An established graph with no dependencies. | One audited entry for the project. |
| Every dependency is private, git, tarball, behind an undeclared proxy or from an unknown source. | Complete; each is listed as not checked with its reason and appears in limits. |
| One package version used by two projects of a unit. | Looked up once, recorded under both projects, one finding per advisory. |
| One package version resolved from the public registry in one entry and from a private source in another, in one project. | Both are answered separately; the coverage shows the subject as not checked and a public match still becomes a finding. |
| One unit fails while another succeeds. | Stopped; the successful unit's dependencies are still looked up and recorded, so every gap is named at once. |
| Targets narrowed to one file in a repository with several projects. | Coverage and the stop decision span the whole repository. |
| A required-coverage pattern matching thousands of files. | The reply holds 200 reasons and the count of all of them; the record holds every one. |
| A degraded run whose audit stops. | Stopped with degraded true. |
| A lockfile that is not a target changes between round 1 and round 2. | ContentIdentityMismatchError before round 2. |
| A package name or advisory id containing table or link characters. | Shown as plain text. |

**Invariants to preserve**

- The repository is authorised on a fresh and on a resumed request, a stale index pauses with a single-use confirm_wait token before any audit, and the degraded flag reaches the report. [[c1]]
- A refusal before the first round writes no receipt and no checkpoint. [[c2]]
- The identity is verified again before round 1, before round 2 and before persistence, and a receipt identity named on the request is used unchanged, otherwise derived from the identity. [[c2]]
- computeContentIdentity is used as it is. [[c3]]
- The previous collector, its helpers, its other caller and its tests are left unchanged. [[c4]]

## 8. Test strategy

**Test framework:** `node:test with node:assert/strict, run through npm test`

**Test levels**

- **unit** — Prove the runner's joining rules with each consumed part stood in.
  - Subjects: `AuditRunner.run: order of calls, one gather, one lookup per unit over distinct dependencies, serial`, `the outcome-to-ledger mapping for every advisory outcome, empty graphs and unaccounted projects`, `faulty lookups: throw, wrong count, wrong dependency`, `each unreadable setting stops; nothing looked up while mirrors are unreadable`, `identity: unchanged, changed target, changed hook-read file, changed and restored hook read, tooling manifest changed after the session was asked, vanished file, two digests for one path`, `the registry and gate views pass descriptors, results and refusals through unchanged`
  - Fixtures: `stand-in gatherer, advisory client, readers and gate`, `a temporary git repository with the registration seam`
- **unit** — Prove the report assembly and the step's replies.
  - Subjects: `assembleSecurityReport: findings per version and advisory, no receipt id, coverage and limits carried, supplemental text neutralised`, `verifyContentIdentityMatch over identity.over: match, mismatch, unstable, covered file gone`, `handleSecurityReviewStep: audit before model, stopped reply shape and bounds, no model or round after a stop, record written and record failure, shortened done reply with totals, cancellation after the audit, degraded stop`, `the earlier admission, freshness, token and containment behaviour with the audit runner stood in`
  - Fixtures: `stand-in audit runner`
- **integration** — Prove the whole review with the real gatherer, reporter, stop rule and advisory client over test-only language units and a stand-in advisory service.
  - Subjects: `a repository audited completely by two test units, end to end to a persisted report`, `not-checked dependencies of every reason complete the review`, `an unreachable and an unreadable service and an uncomparable version stop it`, `a failing unit, an unestablished graph, a refused tooling run and an unrecognised marker stop it`, `the daemon's own composition with no unit stops a repository holding package.json, requirements.txt and Cargo.toml, with the previous collector's tool never called`, `a non-target lockfile changed between rounds refuses the review`, `the step wrapper returns the stopped reply as a non-error envelope`
  - Fixtures: `test-only language units`, `stand-in advisory service`, `temporary git repositories`, `the code-pass seam`
- **contract** — Pin the sc11 shapes, the report fields and the tool description.
  - Subjects: `AuditOutcome is a two-member union and a stopped outcome has no advisories or identity`, `runSecurityReview accepts only a complete audit`, `the security review module no longer imports the previous collector in the handler, rounds or report beyond its retained other caller`, `the insrc_security_review_step description names the stopped reply`
- **smoke** — See the released behaviour on a real repository.
  - Subjects: `a security review of this repository through the daemon returns stopped with its npm and Gradle locations and writes the record`

**Acceptance mapping**

| Criterion | Proving tests |
| :--- | :--- |
| `ac35` | `integration: a repository audited completely by two test units, end to end to a persisted report`, `unit: the outcome-to-ledger mapping for every advisory outcome, empty graphs and unaccounted projects` |
| `ac36` | `integration: not-checked dependencies of every reason complete the review` |
| `ac37` | `integration: an unreachable and an unreadable service and an uncomparable version stop it`, `unit: faulty lookups: throw, wrong count, wrong dependency` |
| `ac38` | `integration: a failing unit, an unestablished graph, a refused tooling run and an unrecognised marker stop it`, `unit: handleSecurityReviewStep: stopped reply shape and bounds, no model or round after a stop` |
| `ac39` | `integration: the daemon's own composition with no unit stops a repository holding package.json, requirements.txt and Cargo.toml, with the previous collector's tool never called`, `smoke: a security review of this repository through the daemon returns stopped` |

## 9. Migration

**State before:** The security review step resolves the model, calls collectDependencyAdvisories over the review's targets and runs two rounds; the identity covers the targets only; the report lists unresolved dependencies and unavailable sources and the review completes with those gaps. The reply is confirm_wait or done. Bundles: handler, rounds and report, content identity.

**State after:** The step runs one whole-repository audit before anything else that costs a model. A complete audit feeds the rounds, with an identity over the targets and the files read and a report carrying the coverage section and limits; a stopped audit returns the new stopped reply and writes a record. The previous collector stays in the repository, unused by the review. With no language unit shipped, a repository with any recognised ecosystem stops.

**Zero downtime:** yes — **Data rewrite:** no

**Steps**

1. Add the sc11 types, the runner with its registry and gate views, the ledger mapping and the default composition, with their tests; nothing calls it yet. Needs the s1 to s6 pieces built, including a shipped registry from s1 and an exported neutraliser from s3. — ↩ rollbackable
2. In one change, move the rounds, report assembly and identity check to take the complete audit, replace the two unverified lists in the report with coverage and limits, make the step handler call the runner and return the stopped reply with its record, shorten the done reply, update the MCP tool description and the affected tests. — ↩ rollbackable
3. Run the daemon smoke check on this repository and record that the review stops and what it names; state in the daemon usage guide that the security review stops until a language unit covers each recognised ecosystem, and where the full record is. — ↩ rollbackable

**Backward compat:** No compatibility is kept, by decision: the security review has no caller yet. The report loses unresolvedDependencies and unavailableSources and gains coverage and limits, the reply gains a stopped member, and repositories that completed before will stop until their language units exist. The request shape is unchanged. Earlier persisted REVIEW copies are not read by any code and are left as they are. The previous collector's exports and its other caller are unchanged.

## 10. Alternatives considered

### 10.1 a1: Runner that records what the hooks saw — **CHOSEN**

One runner over the consumed contracts as they are, which notes the content each hook was given and checks it again at the end; the rounds and report take its outcome.

A runner module implements sc11. It gathers once, passing the gatherer a view of the registry whose files hooks record a digest of every text they are given, and a view of the permission gate that records a tooling project's manifests and lockfiles before its private copy is made. It computes the existing content identity over the targets before gathering and over the targets plus filesRead after gathering and again after the lookups, and reports stable only when all agree and every recorded digest still matches. It looks up once per unit over that unit's distinct dependencies, turns each outcome into ledger entries per project, reports and decides. The handler calls it in place of the collector and returns a new 'stopped' reply; runSecurityReview takes the complete outcome and the report carries the coverage section and limits instead of the two unverified lists.

### 10.2 a2: Gathering reports a digest per file

The gathering contract returns each file read with a digest of what was read, and the runner only compares digests.

GatherResult.filesRead becomes a list of path and digest pairs, filled by the gatherer's file view and, for tooling projects, by the sandbox copy record. The runner computes the content identity after gathering and compares every digest with the file's current content after the lookups. Everything else is as in a1.

**Rejected because:** It changes sc5, which gives filesRead as plain paths, needing an HLD amendment and redesigns of s2 and s6, for a check a1 reaches with the contracts as they are.

### 10.3 a3: Pin by claiming first

The runner claims the repository without hooks to learn the manifests and lockfiles, pins the identity over them, then gathers and compares.

Before gathering, the runner calls Gatherer.claim, computes the content identity over the targets and every claimed manifest and lockfile, gathers, and compares the identity over the same files after the lookups, then adds the other files hooks read to the identity it hands the rounds. No view is layered over any contract.

**Rejected because:** It walks the repository twice, against one walk per audit, and cannot notice a change during gathering to a file only a hook names, so it could report a stable identity for a graph built from other content.

### 10.4 a4: Present the audit as the previous evidence

The runner's outcome is translated into the previous collector's evidence shape so the rounds and report stay as they are.

The runner builds a SecurityAdvisoryEvidence from the gathered graphs and lookup results, putting not-checked and unavailable dependencies into unresolvedDependencies and unavailableSources, and passes it to the unchanged runSecurityReview. A stop is raised as an error by the handler.

**Rejected because:** It records no coverage section, turns the structured stop into an error string and pins the identity over the targets only.

## 11. References

- **[[c1]]** `code` `src/workflow/security-review/handle-security-review-step.ts:353` — "const advisoryEvidence = await collectAdvisories(repoPath, targets);"
- **[[c2]]** `code` `src/workflow/security-review/run-security-review.ts:96` — "export async function verifyContentIdentityMatch(repoPath: string, targets: ReviewTargets, advisoryEvidence: SecurityAdvisoryEvidence): Promise<void> {"
- **[[c3]]** `code` `src/workflow/security-review/content-identity.ts:100` — "export async function computeContentIdentity(repoPath: string, targets: ReviewTargets): Promise<string> {"
- **[[c4]]** `code` `src/workflow/security-review/collect-dependency-advisories.ts:664` — "export async function collectDependencyAdvisories(repoPath: string, targets: ReviewTargets): Promise<SecurityAdvisoryEvidence> {"
- **[[c5]]** `code` `src/daemon/steps/security-review-step.ts:79` — "export async function handleSecurityReviewStepCall(input: unknown, signal?: AbortSignal): Promise<SecurityReviewStepEnvelope> {"
- **[[c6]]** `prior-artifact` `.insrc/artifacts/HLD-56dbacf7c5b20de4.json`
- **[[c7]]** `prior-artifact` `.insrc/artifacts/DEF-56dbacf7c5b20de4.json`
- **[[c8]]** `doc` `docs/epics/shared-language-coverage-foundation-reviews-E2026120356dbacf7/S002/LLD.md`
- **[[c9]]** `code` `src/workflow/review-round/checkpoint.ts:640` — "export async function finalizeAndCleanup(reviewId: string, finalOutput: unknown): Promise<void> {"

## 12. Open questions

- s1 design change needed: one shipped unit registry, built from the repository's list of language units and empty today, must exist for this Story and s7 to read.
- s3 design change needed: export the reporter's text neutraliser so stop reasons and advisory lines can be shown as plain text.
- s1 to s6 designs do not name the implementations they export; each must export its factory or instance so the daemon's one audit can be composed from them.
- The audit runner takes no cancellation signal, so a cancelled review stops only after the audit ends. Accept, or add a signal to the audit request (an HLD amendment, also reaching gathering and the advisory client).
- Every stopped review writes a REVIEW record under the reviewed repository's .insrc/artifacts, and until language units exist every repository with a recognised ecosystem stops. Confirm the record is wanted.
- A file that is changed and put back between two checks is noticed only where a hook was given its text; a tooling run reading a private copy is checked against the files as they were before the copy and at the end. Confirm this is enough.
