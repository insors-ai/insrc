<!-- insrc:artifact LLD-ceb5eb0d010941f0-s7 -->

# LLD: STORY-ceb5eb0d010941f0-s7 — Look up advisories for public packages only

## Summary

**Epic:** `language-owned-coverage-foundation-reviews`
**HLD base run:** `wf-1796474811055-9c4l91`
**HLD effective hash:** `f5839fc48dbc...`

This Story builds the one path through which advisories are looked up. For each dependency of a language it first decides, from where the package comes from, the repository's declared registry mirrors and its private name patterns, whether anything about it may be sent; only public packages are then named to the OSV advisory service, by ecosystem and name and never with a version, and each advisory the service lists is read and matched against the installed version using that language's own version rules. Every dependency gets exactly one answer: matched, clean, the repository's own code, not checked (with the reason and, where declaring it would help, the registry host), unavailable, or version could not be compared. A failed, partial or unreadable lookup is never reported as clean, and a cancelled review sends nothing more.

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

**Rollout phase:** Phase B: independent services
**Owns:** `sc10` (Advisory client)
**Consumes:** `sc1` (Language unit and handlers), `sc2` (Coverage ledger vocabulary), `sc3` (Coordinate, source, graph and version model), `sc4` (Per-repository review settings)

**Adjacent scope (owned by other stories — do NOT implement here):**
- `s1`: Reworking the existing module and its draft test units to the handler contract, including removal of the shared marker catalogue and any shared file-name rule; the description schema and its checker; the registry's refusal messages; the shipped list of units; the schema-version rule; the semver, Go module and custom orderings; how the review settings record is stored under the repository's own entry in the daemon's settings file, validated on read and written on the existing serialised writer queue with a new typed writer beside the flat key writer. — owns `sc1`, `sc2`, `sc3`, `sc4`
- `s2`: The private copy tooling runs in and its record of copied bytes, the Linux sandbox, the macOS sandbox, the Windows Subsystem for Linux 2 protections, the hiding of home folders, other disks and shares, the recorded list of proven platforms and how each platform is proven on a real machine before it is recorded, cancellation and the guidance for enabling permission. — owns `sc5`
- `s3`: Running machine tools from outside the repository and reading pinned versions; the model service behind PatternModel and which model role it uses; the check that each generated pattern is a valid, bounded pattern; the comparison of default and generated matches and the hold; when new patterns are generated; and the trial of generation against a real model that must succeed before generated patterns are relied on, with the design reworked if it fails. — owns `sc6`
- `s4`: How the walk visits a root; how the .gitignore and committed-file rules, the source-control folders, the per-project never-entered folders and the link rules are applied and recorded; how projects found only by generated patterns are settled before they are checked; how approved not-source patterns are matched; how a handler is guarded, bounded in time, abandoned and cancelled. — owns `sc7`
- `s5`: The rules that put each entry under exactly one heading, heading wording, the per-host tally, the naming of skipped content and generated patterns, the all-covered line, the rendered text and its escaping. — owns `sc8`
- `s6`: Which causes stop and which are declared limits, the wording of what is missing, and the Review settings surface in both IDE clients that shows permission, mirrors, private name patterns, approved not-source patterns and pending pattern approvals together, lets the user change them and ask for regeneration, and is the only way a person records an approval. — owns `sc9`
- `s8`: How the commit's objects are written without a checkout; how links, submodules and large-file pointers are materialised or recorded as unavailable; how named files are checked and copied; how left-out content is listed; where the folder lives and how abandoned ones are removed; keeping the registered repository's path on the copy so that repository's settings apply; keeping the freshness pause for named files; the translation of the analyze tools' paths and the confirmation of findings against the snapshot's files. — owns `sc11`
- `s9`: The order of the audit; how each advisory outcome and each left-out path becomes a ledger entry; changing the review rounds and report to run on the snapshot and take a complete audit; the failed answer and the record kept in the repository; cancellation through the step; and removing the handler's call to the previous collector, with no flag. The previous collector stays in the repository unused by the review. — owns `sc12`
- `s10`: The case list and example layout with its required cases, how a missing tool, model or service makes a case skipped, the rule that completeness needs every case passed, the check that no credential reaches a generation prompt, the stand-in advisory transport and the report language epics attach to their approvals. — owns `sc13`
- `s11`: Switching the build gate, package tool and analyzer to the registry after TypeScript support is fully built: asking the tool's version in the repository and using that version's listed commands, running each language's typecheck and tests where languages share a folder, per-language command settings that override them, keeping explicitly set commands, the package tool's error for an unsupported language, the analyzer's unknown test status, and the tests that pin today's behaviour until the switch.

## 2. Contract details

**Surface level:** internal-shared

### 2.1 `AdvisoryClientFactory.create`

```typescript
create(parts: { readonly transport: AdvisoryTransport; readonly comparers: VersionComparers; readonly now: () => number }): AdvisoryClient
```

**Parameters:**
- `parts: { readonly transport: AdvisoryTransport; readonly comparers: VersionComparers; readonly now: () => number }` — How requests are sent, how versions are ordered for a unit, and the clock the per-request time limit and its retry are measured with.

**Returns:** `AdvisoryClient` — A client that holds the parts and nothing between lookups.

**Postconditions:**
- The service address is fixed in the client; no setting, parameter or environment variable changes it.
- Two lookups on one client share nothing, so they may run in any order.

### 2.2 `AdvisoryClient.lookup`

```typescript
lookup(unit: LanguageUnit, dependencies: readonly ResolvedDependency[], provenance: ProvenanceSetting, signal?: AbortSignal): Promise<readonly AdvisoryResult[]>
```

**Parameters:**
- `unit: LanguageUnit` — The language whose version rules decide what an advisory affects.
- `dependencies: readonly ResolvedDependency[]` — The resolved dependencies of one language, as its graph handler returned them.
- `provenance: ProvenanceSetting` — The repository's declared registry mirrors and private name patterns, read by the caller from the review settings.
- `signal: AbortSignal` _(optional)_ — Cancels the lookup.

**Returns:** `Promise<readonly AdvisoryResult[]>` — One result per dependency, in the order given, each carrying exactly one outcome.

**Errors:**
- `the signal's abort reason` when The signal is aborted before or during the lookup; the promise rejects, the request in flight is ended and nothing further is sent.

**Preconditions:**
- The provenance is the readable ReviewSettings.provenance; an unreadable settings record is the caller's failure, not an input here.

**Postconditions:**
- Every failure of the service, of its answers, of a version comparison or of a stored pattern or host is an outcome of kind 'unavailable' or 'version-uncomparable'; nothing else is thrown.
- A dependency is judged in this order. local-path and workspace are 'in-repository'. git-url and tarball-url are 'not-checked' with reasons 'git-url' and 'tarball-url'. undetermined is 'not-checked' with 'source-undetermined'. A name matching a private name pattern is 'not-checked' with 'source-not-accessible', whatever its source. A public-registry source is looked up. A declared-mirror or other-registry source whose host is declared as a mirror is looked up. A declared-mirror source whose host is not declared, or has no host, is 'not-checked' with 'undeclared-proxy'. Any other registry is 'not-checked' with 'source-not-accessible'.
- Only a dependency that is looked up causes anything to be sent, and what is sent about it is its ecosystem and name, never its version, its source, its host or anything about the repository.
- A not-checked result carries the dependency's registry host exactly when declaring that host as a mirror would let the package be looked up, that is when no private pattern matches the name and the source is a registry; otherwise the returned dependency leaves the host out.
- A stored private name pattern the client cannot match safely (empty, blank, containing a space or control character, longer than 256 characters, or holding no character other than '*') makes every dependency that would otherwise be looked up 'unavailable' with a detail naming the pattern; nothing is sent. Dependencies that are not looked up keep their own outcome.
- A dependency is 'clean' only when its installed version can be ordered by the unit's comparer and every advisory the service listed for its package was read and found not to affect it. When several apply to one dependency the outcome is 'unavailable' before 'version-uncomparable' before 'matched' before 'clean'; the detail of the first two names any advisory already found to match.
- Nothing is fetched from a dependency's own source or location.
- The lookup writes no ledger entry and no setting.

### 2.3 `AdvisoryTransport.send`

```typescript
send(url: string, init: { readonly method: 'GET' | 'POST'; readonly body?: string }, signal: AbortSignal): Promise<{ readonly status: number; readonly body: string }>
```

**Parameters:**
- `url: string` — A service address the client built.
- `init: { readonly method: 'GET' | 'POST'; readonly body?: string }` — The method and, for a batch, its JSON body.
- `signal: AbortSignal` — Ends the request on cancellation or when its time is up.

**Returns:** `Promise<{ readonly status: number; readonly body: string }>` — The status and the whole body of the answer.

**Errors:**
- `Error` when No answer was received: a network failure, an abort, or a body over the size limit.

**Postconditions:**
- Any status is returned as an answer; whether it is acceptable is the client's decision.
- A stand-in transport needs no network, so the client is exercised end to end without one.

### 2.4 `httpAdvisoryTransport`

```typescript
const httpAdvisoryTransport: AdvisoryTransport
```

**Returns:** `AdvisoryTransport` — The transport the audit uses.

**Postconditions:**
- It uses undici, follows no redirect (a redirect status is returned as the answer), stops reading and rejects when the body passes 32 MiB, and sends a fixed generic client name, a JSON content type and nothing else: no cookie, no credential and nothing about the repository.
- It honours the signal during connection and while reading the body.
- It reads no environment variable and no setting.

### 2.5 `compilePrivateNames`

```typescript
compilePrivateNames(patterns: readonly string[]): PrivateNameMatcher | PatternProblem
```

**Parameters:**
- `patterns: readonly string[]` — The repository's stored private name patterns, any strings.

**Returns:** `PrivateNameMatcher | PatternProblem` — A matcher over every pattern, or the first pattern that cannot be matched safely with the reason.

**Postconditions:**
- Never throws and never builds a regular expression from a pattern: '*' matches any run of characters, '/' and ':' included, and every other character is itself.
- A name and a pattern are compared whole and without regard to case, after the ecosystem's own name folding (PyPI: runs of '-', '_' and '.' become one '-'; crates.io: '_' and '-' are the same; NuGet: case only).
- Matching time is bounded by the lengths of the pattern and the name, whatever the pattern holds.

### 2.6 `classifyDependency`

```typescript
classifyDependency(dependency: ResolvedDependency, mirrors: readonly MirrorDeclaration[], matcher: PrivateNameMatcher): ProvenanceVerdict
```

**Parameters:**
- `dependency: ResolvedDependency` — One resolved dependency.
- `mirrors: readonly MirrorDeclaration[]` — The declared registry mirrors.
- `matcher: PrivateNameMatcher` — The compiled private name patterns.

**Returns:** `ProvenanceVerdict` — Whether the dependency is looked up, or its outcome and the host to keep.

**Postconditions:**
- Applies the judging order of lookup exactly; a host is compared without case with the port included, and a declared value that is not a plain host and optional port never equals any host.
- Pure: it reads no setting, sends nothing and has no side effect.

### 2.7 `evaluateAdvisory`

```typescript
evaluateAdvisory(record: AdvisoryRecord, coordinate: Coordinate, compare: (a: string, b: string) => VersionOrder): AdvisoryJudgement
```

**Parameters:**
- `record: AdvisoryRecord` — One advisory as the service returned it and the shape check accepted it.
- `coordinate: Coordinate` — The installed package.
- `compare: (a: string, b: string) => VersionOrder` — The unit's comparer from sc3.

**Returns:** `AdvisoryJudgement` — 'not-affected', 'affected' with the matching range text, or 'uncomparable' with the value or reason.

**Postconditions:**
- A withdrawn advisory is not-affected.
- An affected entry applies when its ecosystem is the coordinate's ecosystem name and its package name matches by the ecosystem's naming rule (PyPI normalisation, NuGet without case, crates.io without case and with '-' and '_' equal, exactly otherwise; a Maven entry naming the central repository counts as Maven).
- A version is affected when it is listed or lies in a SEMVER or ECOSYSTEM range whose events are ordered with the comparer: introduced '0' first, fixed and last_affected limits, '*' unbounded, a reintroduced version starting a new interval.
- An installed version the comparer cannot order, an event value it cannot order against the installed version, and an entry stating only commit ranges that does not list the version give 'uncomparable'.
- An advisory with no affected entry for the package is a malformed record and is rejected by the shape check, not judged here.
- Pure: no request, no clock, no setting.

## 3. Data model changes

### 3.1 `AdvisoryMatch, AdvisoryOutcome, AdvisoryResult, AdvisoryClient, AdvisoryTransport, AdvisoryClientFactory (sc10)` — new

The sc10 types exactly as the HLD sketches them, declared in a new types section of advisory-client.ts in the language-coverage folder; the factory is exported as advisoryClientFactory and the default transport as httpAdvisoryTransport, so the audit uses the real one and tests and the shared suite stand in their own. A match's severity is the service's own severity text when present, else the first score, else 'unknown'; its affectedRange is the text of the range or the listed version that matched; its advisoryDestination is the address the advisory was read from.

```
export const advisoryClientFactory: AdvisoryClientFactory; export const httpAdvisoryTransport: AdvisoryTransport
```

**Call sites:**
- `src/workflow/language-coverage/coverage.ts`
- `src/workflow/language-coverage/graph.ts`
- `src/workflow/language-coverage/version-comparers.ts`

### 3.2 `ProvenanceVerdict, PrivateNameMatcher, PatternProblem` — new

ProvenanceVerdict is { kind: 'look-up' } or { kind: 'settled', outcome: AdvisoryOutcome, keepHost: boolean }. PrivateNameMatcher has one function, matches(ecosystem, name), true when a private pattern covers the name. PatternProblem is { problem: string, pattern: string } for a stored pattern that cannot be matched safely. All three are internal to the module.

```
type ProvenanceVerdict = { readonly kind: 'look-up' } | { readonly kind: 'settled'; readonly outcome: AdvisoryOutcome; readonly keepHost: boolean }; interface PrivateNameMatcher { matches(ecosystem: string, name: string): boolean }; interface PatternProblem { readonly problem: string; readonly pattern: string }
```

**Call sites:**
- `src/workflow/language-coverage/graph.ts`

### 3.3 `AdvisoryRecord and AdvisoryJudgement` — new

AdvisoryRecord is the parsed subset of an OSV advisory this Story reads: id, withdrawn flag, severity text, and affected entries each with an ecosystem, a package name, listed versions and ranges (type, events). AdvisoryJudgement is { kind: 'not-affected' } | { kind: 'affected', range: string } | { kind: 'uncomparable', detail: string }. Both are internal to the module.

```
interface AdvisoryRecord { readonly id: string; readonly withdrawn: boolean; readonly severity: string; readonly affected: readonly AdvisoryAffected[] }; type AdvisoryJudgement = { readonly kind: 'not-affected' } | { readonly kind: 'affected'; readonly range: string } | { readonly kind: 'uncomparable'; readonly detail: string }
```

**Call sites:**
- `src/workflow/language-coverage/version-comparers.ts`

### 3.4 `Lookup protocol constants` — new

Fixed in the module and not configurable: the service address https://api.osv.dev, at most 100 queries per batch, at most 20 pages followed per query, 60 seconds per request in all with one retry, a 32 MiB answer limit. Requests are made one at a time, and logs record counts only.

```
BATCH_SIZE = 100; MAX_PAGES = 20; REQUEST_LIMIT_MS = 60000; MAX_BODY_BYTES = 33554432
```

**Call sites:**
- `src/daemon/tools/builtins/http/index.ts`

### 3.5 `Shared types file of the module` — field-add

The module's index of exports gains the sc10 names so Story s9 and the acceptance suite can import the client, the factory and the default transport from one place; no existing export changes.

```
+ export { advisoryClientFactory, httpAdvisoryTransport } and the sc10 types
```

**Call sites:**
- `src/workflow/language-coverage/unit.ts`

## 4. Diagrams

- [Sequence diagram](./sequence-diagram.html)

## 5. Interaction with shared contracts

| Contract | Role | How |
| :--- | :--- | :--- |
| `sc10` | implements | Implements the client, the default transport and the factory exactly as sketched in the HLD, plus the pure provenance, private-name and advisory-evaluation functions behind them. It owns the source-to-outcome rules, how an undeclared registry is explained, version matching with the language's comparer, retry, timeout and cancellation; it writes no ledger entry. |
| `sc1` | consumes | Takes the LanguageUnit only to ask the comparer for it; it calls no handler and makes no language decision. |
| `sc2` | consumes | Answers with the sc2 NotCheckedReason values (source-not-accessible, git-url, tarball-url, undeclared-proxy, source-undetermined) and keeps a registry host on a not-checked result exactly where the report's per-host count should include it. Story s9 turns outcomes into ledger entries. |
| `sc3` | consumes | Reads each dependency's coordinate, source and registry host, and orders every version with the comparer for the unit; a scheme the framework does not provide gives 'uncomparable' there, which this Story reports as version-uncomparable. |
| `sc4` | consumes | Receives ProvenanceSetting as a parameter of lookup and never reads or writes the review settings; because Story s1 stores each mirror host and private name pattern as a non-empty string only, this Story treats every stored string safely. |

## 6. Error paths

**Error cases**

- **The advisory service gives no answer to a request: connection refused, DNS failure, reset, or the 60 second limit passes.** (recoverable)
  - Detection: AdvisoryTransport.send rejects, or the client's own per-request timer aborts the signal it passed to send, and a single retry also gets no answer.
  - Response: The client retries once inside the same 60 seconds in all. If that also fails it sends nothing more for this lookup and returns 'unavailable' with the failure named for every dependency that was to be looked up and has no answer yet; answers already read stay as they are.
  - User impact: The report says these packages could not be checked and why; none is shown as clean.
- **The service answers 429 or a 5xx status.** (recoverable)
  - Detection: send resolves with that status; the client checks the status before reading the body.
  - Response: Retried once inside the time limit, as for no answer. A second 429 or 5xx is treated as no answer: the rest of the lookup becomes 'unavailable' with the status in the detail.
  - User impact: Same as no answer: the package is listed as not checked for lack of an answer, with the status.
- **The service answers a redirect (3xx) or another unexpected status such as 400, 401, 403 or 404 for a batch.** (terminal)
  - Detection: send returns the status, which is not 200; the transport never follows a redirect.
  - Response: No retry for 3xx or 4xx other than 429. The batch's dependencies become 'unavailable' with the status. A 404 for one advisory read makes only the dependencies that advisory was listed for 'unavailable'.
  - User impact: Those packages are listed as not checked with the status; nothing is sent to any address the service redirected to.
- **The body of an answer is not JSON, not the expected shape, or is larger than 32 MiB.** (terminal)
  - Detection: The transport rejects when the body passes the limit; the client parses with a shape check and any failure of parsing or of the shape check is caught at that boundary.
  - Response: Treated as an answer that cannot be used: the dependencies concerned are 'unavailable' with 'unreadable answer' and nothing in the body is used.
  - User impact: Those packages are listed as not checked; no partial reading is reported as clean.
- **A batch answer lists a different number of results than queries sent, or a result is missing its list of advisories.** (terminal)
  - Detection: After the shape check the client compares the count of results to the count of queries in that batch.
  - Response: The whole batch is 'unavailable' with 'answer did not match the question'; no result is matched to a query by position.
  - User impact: Those packages are listed as not checked; a mismatched answer is never read as clean for any of them.
- **The service keeps returning a next page token for one query.** (terminal)
  - Detection: The client counts pages followed per query against the limit of 20.
  - Response: After 20 pages it stops following that query and marks its dependencies 'unavailable' with 'too many pages', since the list of advisories is incomplete.
  - User impact: The package is listed as not checked with the reason; it is not shown as clean on a partial list.
- **One advisory listed for a package cannot be read: no answer, 404, or an unreadable body.** (recoverable)
  - Detection: The GET for that advisory fails after its retry, or fails the shape check.
  - Response: Every dependency that advisory was listed for becomes 'unavailable' naming the advisory id; a match already found for the same dependency is kept in the detail. Other advisories of the batch are still read.
  - User impact: The package is shown as not checked, with any advisory that did match named, never as clean.
- **The installed version cannot be ordered: the unit's comparer answers 'uncomparable' (for pep440, maven, nuget and gem until a language provides a custom comparer), or an event value in an advisory cannot be ordered against it.** (terminal)
  - Detection: evaluateAdvisory receives 'uncomparable' from the comparer function, or finds an affected entry that states only commit ranges and does not list the version.
  - Response: The judgement is 'uncomparable' with the value or reason; the dependency's outcome is 'version-uncomparable' unless an advisory matched or an answer was missing, which rank higher.
  - User impact: The report says the version could not be compared, so the user knows the check was not made rather than being told the package is clean.
- **The caller cancels the lookup, or the signal is aborted before it starts.** (recoverable)
  - Detection: The client checks signal.aborted before every send and passes a signal that is aborted by the caller's signal to the transport.
  - Response: The request in flight is ended, nothing further is sent, and lookup rejects with the signal's abort reason. No partial result list is returned.
  - User impact: The cancelled review stops at once; no half-finished advisory result reaches the report.
- **A stored private name pattern, or a stored mirror host, is not usable: empty, blank, a space or control character, over 256 characters, only '*', or a host that is not a plain host and optional port.** (recoverable)
  - Detection: compilePrivateNames returns a PatternProblem for an unusable pattern; classifyDependency compares a mirror value only if it is a plain host and optional port.
  - Response: An unusable pattern makes every dependency that would be looked up 'unavailable' naming the pattern, and nothing is sent. An unusable mirror value equals no host, so the dependency is 'not-checked' with 'undeclared-proxy', the safe side.
  - User impact: The report names the bad pattern so the owner can correct it in the review settings; no name is sent to the service while the privacy rules cannot be applied.
- **A pattern is chosen to make matching slow, such as many '*' in a row against a long name.** (recoverable)
  - Detection: The matcher is a bounded two-pointer match over the pattern and the name, with the pattern length limited to 256 characters.
  - Response: The match finishes in time bounded by the two lengths; no regular expression is built.
  - User impact: A hostile or careless pattern cannot stall the review.

**Edge cases**

| Input | Expected |
| :--- | :--- |
| An empty list of dependencies. | An empty list of results, with no request sent. |
| More than 100 dependencies to look up. | Sent in serial batches of at most 100, in order; results are returned in the order of the input. |
| The same coordinate appears twice in the list (for example two paths of the graph). | Each entry gets its own result; the service is asked once per distinct ecosystem and name. |
| A dependency is in-repository, git or tarball but its name matches a private pattern. | Source decides first for local-path, workspace, git and tarball; a private match decides for registry sources. A private match on a registry source is 'source-not-accessible' and its host is not kept. |
| A mirror host written as 'Registry.Example.com:8443' declared, and a dependency host 'registry.example.com:8443'. | They are equal (case ignored, port included); 'registry.example.com' without the port is not equal. |
| A PyPI package named 'My_Package' with a private pattern 'my-package'. | Both fold to 'my-package' and match, so it is not sent. |
| An advisory with the range introduced '0' and no fix. | Every version at or above zero is affected. |
| An advisory listing the exact version in its versions list but no ranges. | Affected, with the version as the range text. |
| An advisory that is withdrawn. | Not affected and not mentioned in the outcome. |
| An advisory whose affected entry names another package or ecosystem than the one asked. | Ignored for this dependency; if no affected entry names the package the record is rejected as malformed and its dependency becomes 'unavailable' naming the advisory. |
| A package with no advisories listed at all. | 'clean' only if the installed version was orderable for the comparer; with an unorderable version there is nothing to compare and it stays 'clean' because no advisory exists to compare against. |
| Two dependencies where one matched and the other was unavailable. | Each has its own outcome; ranking applies within one dependency only. |

**Invariants to preserve**

- Only the ecosystem and the name of a public package are ever sent to the service: never a version, a source, a host, a private name or anything about the repository. [[c10]]
- A failed, partial or unreadable lookup is never reported as clean; clean means every listed advisory was read and found not to affect an orderable installed version. [[c11]]
- Every dependency in the input has exactly one result, in the input's order, and nothing but cancellation makes lookup reject. [[c7]]
- The client reads no setting and writes no ledger entry; outcomes are turned into entries by the caller, and the provenance arrives only as a parameter. [[c18]]

## 7. Test strategy

**Test framework:** `node:test with node:assert/strict (the daemon's convention); type-level checks in the language-coverage __type-tests__ folder with @ts-expect-error lines; live-service tests gated by INSRC_LIVE_TESTS=1`

**Test levels**

- **unit** — Prove the pure rules in isolation: where a dependency comes from decides whether it is looked up, private name patterns match safely whatever the stored string, and an advisory's version rules are decided with the unit's comparer.
  - Subjects: `classifyDependency: every source kind, declared and undeclared hosts, host compared without case with the port included, an unusable mirror value`, `compilePrivateNames: '*' wildcard over the whole name, ecosystem name folding (PyPI, crates.io, NuGet), unusable patterns (empty, blank, space, control character, over 256 characters, only '*'), many '*' against a long name finishing quickly, no regular expression ever built`, `evaluateAdvisory: listed versions, SEMVER and ECOSYSTEM ranges, introduced '0', fixed and last_affected, reintroduced interval, withdrawn advisory, another package or ecosystem, commit-only ranges, an installed version or event value the comparer cannot order`, `outcome ranking within one dependency: unavailable over version-uncomparable over matched over clean`
  - Fixtures: `a builder for ResolvedDependency of every source kind in fixtures.ts`, `a set of OSV advisory records as plain objects, including withdrawn, commit-only and malformed ones`, `comparers stand-in that answers semver, custom and 'uncomparable' by scheme`
- **integration** — Run the whole client against a recording stand-in transport, so what is sent, in what order and what each dependency finally gets are checked without a network.
  - Subjects: `lookup with public, mirrored, private-pattern, git, tarball, local and undetermined dependencies: the recorded requests hold only ecosystem and name of the public ones, never a version, source, host or private name`, `serial batches of at most 100 in input order; one query per distinct ecosystem and name; results in input order, one per dependency`, `page following with next_page_token, stopped at 20 pages as unavailable`, `each listed advisory read once; one unreadable advisory makes only its dependencies unavailable and keeps an already found match in the detail`, `no answer, 429 or 5xx retried once inside 60 seconds on a controlled clock, then everything not yet answered unavailable and nothing more sent`, `redirect, 4xx, non-JSON, wrong shape and count-mismatch answers all unavailable, none clean`, `an unusable stored private pattern makes every would-be lookup unavailable and sends nothing`, `abort before and during a lookup: rejects with the abort reason, nothing sent afterwards, no partial list`, `a clean result only after every listed advisory was read and found not to affect the version`
  - Fixtures: `recording stand-in AdvisoryTransport that scripts answers per request and records every url, method and body`, `a fake clock for now()`, `a scripted comparers part`
- **integration** — Run the default transport against a real local HTTP server to prove it is a safe transport: no redirect followed, body limit, signal honoured, nothing extra sent.
  - Subjects: `httpAdvisoryTransport returns a 302 as the answer and makes no second request to the redirect target`, `httpAdvisoryTransport rejects once the body passes the 32 MiB limit and stops reading`, `httpAdvisoryTransport ends the request when the signal aborts during connection and while reading the body`, `httpAdvisoryTransport sends a fixed generic client name and JSON content type and no cookie, credential or repository detail`, `any status, including 500, is returned as an answer rather than thrown`
  - Fixtures: `a node:http server on 127.0.0.1 in the style of the http transport test, started and closed per test`
- **contract** — Pin the sc10 shapes so a later change cannot loosen them: outcome kinds are exhaustive, the result carries its dependency, the factory takes exactly its three parts.
  - Subjects: `type-tests file advisory-client.typecheck.ts: an outcome kind that does not exist, a result without a dependency, a factory part missing, a lookup without provenance each fail to compile with @ts-expect-error`, `an exhaustiveness check over AdvisoryOutcome kinds`
  - Fixtures: `builders in fixtures.ts`
- **live** — Confirm against the real advisory service that a batch query by name without a version is accepted and that a known advisory is matched; skipped unless INSRC_LIVE_TESTS=1.
  - Subjects: `a batch for a well-known public npm package with a known advisory is answered and the client reports a match for an affected version and clean for a fixed one`, `a package name that does not exist is answered as clean, not as an error`
  - Fixtures: `INSRC_LIVE_TESTS=1 and network access`

**Acceptance mapping**

| Criterion | Proving tests |
| :--- | :--- |
| `ac37` | `advisory-client.test.ts: only the ecosystem and name of public-registry dependencies are sent, in the recorded requests of a mixed list`, `advisory-client.test.ts: a recorded request never holds a version, a source, a host or a private name`, `advisory-client.test.ts: the service is asked once per distinct ecosystem and name`, `advisory-transport.test.ts: httpAdvisoryTransport sends a fixed generic client name and no cookie, credential or repository detail` |
| `ac38` | `advisory-client.test.ts: an other-registry source whose host is not declared is not-checked with source-not-accessible and nothing about it is sent`, `provenance.test.ts: classifyDependency settles an other-registry source as source-not-accessible with no host kept`, `advisory-client.test.ts: an unusable stored private pattern sends nothing and every would-be lookup is unavailable naming the pattern` |
| `ac39` | `advisory-client.test.ts: no answer is retried once and then every dependency not yet answered is unavailable and nothing more is sent`, `advisory-client.test.ts: 429 and 5xx are retried once and then unavailable with the status`, `advisory-client.test.ts: a redirect, a 4xx, a non-JSON body, a wrong shape and a count mismatch are each unavailable and never clean`, `advisory-client.test.ts: a stopped page chain at 20 pages is unavailable`, `advisory-client.test.ts: an unreadable advisory makes only its dependencies unavailable and keeps an already found match in the detail`, `advisory-client.live.test.ts: a package name that does not exist is answered as clean and not as an error` |
| `ac40` | `advisory-evaluate.test.ts: a SEMVER range decides with the comparer, including fixed, last_affected and a reintroduced interval`, `advisory-evaluate.test.ts: an installed version or event value the comparer cannot order gives uncomparable with that value`, `advisory-client.test.ts: a unit whose scheme the framework cannot order gets version-uncomparable and never clean`, `advisory-client.test.ts: outcome ranking is unavailable over version-uncomparable over matched over clean`, `advisory-client.live.test.ts: a known advisory matches an affected version and not a fixed one` |
| `ac41` | `provenance.test.ts: git-url and tarball-url are not-checked with their own reasons and are never looked up`, `provenance.test.ts: local-path and workspace are in-repository`, `provenance.test.ts: undetermined is not-checked with source-undetermined and is never assumed public`, `advisory-client.test.ts: git, tarball, local and undetermined dependencies cause no request and fetch nothing from their locations` |
| `ac42` | `provenance.test.ts: a declared-mirror source whose host is declared is looked up, with the host compared without case and with the port`, `provenance.test.ts: a declared-mirror source with an undeclared or missing host is not-checked with undeclared-proxy and keeps its host`, `provenance.test.ts: an unusable stored mirror value equals no host`, `advisory-client.test.ts: a package through a declared mirror is sent and one through an undeclared proxy is not` |
| `ac43` | `private-names.test.ts: a name matching a pattern from a declared mirror is not-checked with source-not-accessible and its host is not kept`, `private-names.test.ts: the wildcard matches whole names only, after PyPI, crates.io and NuGet name folding`, `private-names.test.ts: unusable patterns and many '*' against a long name give a defined answer quickly and never build a regular expression`, `advisory-client.test.ts: a private-pattern package from a declared mirror causes no request` |

## 8. Migration

**State before:** No code asks a public advisory service directly. The security review gets advisories by running each package manager's own audit in an isolated folder (src/workflow/security-review/collect-dependency-advisories.ts, called at handle-security-review-step.ts:353), nothing knows a declared mirror or a private name pattern, and no code reports 'not checked'. The language-coverage module holds the sc3 types and the version comparers (graph.ts, version-comparers.ts), and nothing outside the module imports them yet.

**State after:** The language-coverage module has one advisory client: a factory, a default undici transport, and the pure functions that decide where a dependency comes from, which names are private and which advisories affect an installed version. It is exported from the module index. Nothing calls it yet; Story s9 makes the review call it and removes the handler's call to the old collector. The old collector files are untouched here.

**Zero downtime:** yes — **Data rewrite:** no

**Steps**

1. Add the advisory-client file to the language-coverage folder with the sc10 types, the fixed protocol constants, the factory and the default transport. — ↩ rollbackable
2. Add the pure provenance, private name and advisory evaluation functions beside it, each with its own tests, and the type-test file for the sc10 shapes. — ↩ rollbackable
3. Add the new names to the module's index of exports; no existing export changes. — ↩ rollbackable
4. Add the live test file, skipped unless INSRC_LIVE_TESTS=1, and run the full sweep once after the whole plan. — ↩ rollbackable

**Backward compat:** Additive only. No existing file in the security review is edited, no existing export changes, no setting is read or written and no daemon method is added, so every existing caller behaves exactly as before. Until Story s9 calls the client the old per-manager collector remains the only source of advisories; s9 owns switching over. Language epics whose version scheme is pep440, maven, nuget or gem must give their own compareVersions with scheme 'custom' before their dependencies can be judged; until then those dependencies are reported as version-uncomparable, never clean.

## 9. Alternatives considered

### 9.1 a1: Ask OSV by package name, read each advisory, decide versions locally — **CHOSEN**

Judge each dependency's source first, send only the ecosystem and name of public packages in serial batches, read each listed advisory once and match versions with the language's own comparer.

One new module, advisory-client.ts, in the language-coverage folder holds the client (sc10), its factory and a default transport built on undici. lookup first gives every dependency a provenance verdict from its source kind, the repository's declared mirrors (host compared without case, port included) and its private name patterns (a plain '*' wildcard matched against the whole name after the ecosystem's own name folding, never compiled into a regular expression). Only dependencies from a public registry or a declared mirror, whose names match no pattern, are looked up. Their distinct ecosystem and name pairs, without versions, go to the OSV batch query in serial batches of at most 100, following each query's page token for at most 20 pages; each listed advisory is read once from the advisory endpoint. Every request has a 60 second limit, with one retry after no answer, status 429 or a server error inside that limit; once a request ends with no answer after its retry nothing more is sent and the rest are unavailable. Each installed version is decided from the advisory's listed versions and ranges using the comparer for the unit, an uncomparable version giving version-uncomparable, and a dependency is clean only when every advisory listed for its package was read and found not to affect it. Unavailable ranks over version-uncomparable over matched over clean. Every dependency gets one outcome in input order. The caller's signal ends the request in flight and rejects the call. The earlier design of this Story for the replaced Epic took the same shape and kept two settings rows and a reader that are now owned by Stories s1 and s6, so they are dropped.

### 9.2 a2: Send name and version and take the service's answer as the match

Query each public coordinate with its version and treat every returned advisory id as a match, with no local range evaluation.

Provenance, private patterns, retry, time limit and cancellation are as in the first shape, but each lookable coordinate is sent with its installed version in the batch query, and every advisory id the service returns for it is a match. Advisory records are read only for severity and range text to fill AdvisoryMatch. The language's comparer is used only to check that the installed version can be ordered at all, so a version the comparer cannot order still gives version-uncomparable before anything is sent for it.

**Rejected because:** It hands the decision about affected versions to the service, which ac40 forbids (the language's own rules must decide); it also sends installed versions nothing needs, and is partial on ac39 and sc3 because a version the service cannot order can come back empty and read as clean.

### 9.3 a3: Download each ecosystem's advisory archive and match offline

No name leaves the machine: fetch and cache whole advisory archives and evaluate the installed packages locally.

For each ecosystem present, the client downloads the service's full advisory archive, keeps it with its date and evaluates the installed packages with the language's comparer. Provenance and private patterns decide only which dependencies are evaluated; the transport fetches archives, not per-package queries.

**Rejected because:** It is not the online lookup the spec chose (c7): it needs a cache and a change to the transport contract, so it violates sc10, and it is partial on ac39.

## 10. References

- **[[c7]]** `stakeholder` `user confirmation in chat of the converged spec` — "Advisory source: online lookups; only public-registry coordinates are sent"
- **[[c10]]** `stakeholder` `user statement in chat while defining 'private package'` — "private packages by this definition doesn't allow access to source, so there's nothing that can be scanned"
- **[[c11]]** `stakeholder` `user decision in chat on git-URL dependencies and private proxies` — "I'd treat them as not checked, because the review shouldn't fetch arbitrary remote code"
- **[[c18]]** `doc` `docs/plans/language-coverage-decisions.md:62` — "**Private name patterns.**"
- **[[c60]]** `code` `src/workflow/language-coverage/graph.ts:27` — "export interface ResolvedDependency {"
- **[[c61]]** `code` `src/workflow/language-coverage/version-comparers.ts:8` — "A comparison never throws and never guesses; what it cannot order is 'uncomparable'."
- **[[c62]]** `code` `src/daemon/tools/builtins/http/index.ts:13` — "import { fetch as undiciFetch, FormData, WebSocket } from 'undici';"
- **[[c63]]** `code` `src/workflow/security-review/collect-dependency-advisories.ts:39` — "export interface SecurityAdvisoryMatch {"
- **[[c64]]** `code` `src/workflow/security-review/handle-security-review-step.ts:353` — "const advisoryEvidence = await collectAdvisories(repoPath, targets);"
- **[[c65]]** `doc` `docs/plans/language-coverage-decisions.md:138` — "The advisory service's batch query accepts a package name without a version"
- **[[c66]]** `doc` `docs/epics/shared-language-coverage-foundation-reviews-E20261204e2b0c8b9/S005/LLD.md:185` — "Distinct packages go to POST /v1/querybatch of https://api.osv.dev as ecosystem and name without versions"

## 11. Open questions

- ac40 says a version the language's rules cannot compare is 'unavailable with that reason', while the HLD's sc10 has a separate 'version-uncomparable' outcome. This design returns 'version-uncomparable' (ranked just below unavailable). Confirm that reading, and that Story s9 records it under its own ledger cause.
- The sc3 comparers answer 'uncomparable' for pep440, maven, nuget and gem, so a language with one of those schemes must provide its own compareVersions with scheme 'custom', or all of its dependencies come back version-uncomparable. Flag this to the language epics.
- Nobody checks the syntax of a stored mirror host or private name pattern (Story s1 stores non-empty strings, Story s6 does not check them). This Story treats an unusable pattern as making every would-be lookup of that repository unavailable, which is safe but means one bad pattern turns all of a repository's advisory results into 'unavailable'. Decide whether Story s6 should refuse such a pattern on save.
- The test strategy and the contract differ on one point: the contract says a dependency is 'clean' only when its installed version can be ordered, while the edge case for a package with no advisories says it is clean even if the version cannot be ordered, because there is nothing to compare. The build should follow the edge case (nothing listed means clean); the contract wording needs that exception when the LLD is reviewed.
- The service is pinned in the code as OSV at https://api.osv.dev and cannot be changed by a setting. The decisions file records as unverified the cost of reading each listed advisory one at a time; the live test measures it for a well-known package. Confirm that a fixed service is acceptable.
- The four invariants cite the closest HLD assumptions (c10, c11, c7, c18) rather than an analyzer bundle, because the step schema takes only a cN id; their match is loose for the second to fourth.
- Self-audit gaps (partial): cd1 (httpAdvisoryTransport, compilePrivateNames, classifyDependency and evaluateAdvisory are new internal names that appear in no HLD sketch), dm1 (the listed call sites are the files that hold the neighbouring types, because nothing imports the module yet) and ep3.
