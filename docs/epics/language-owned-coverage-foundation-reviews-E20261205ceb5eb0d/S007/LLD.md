<!-- insrc:artifact LLD-ceb5eb0d010941f0-s7 -->

# LLD: STORY-ceb5eb0d010941f0-s7 — Look up advisories for public packages only

## Summary

**Epic:** `language-owned-coverage-foundation-reviews`
**HLD base run:** `wf-1796474811055-9c4l91`
**HLD effective hash:** `71d88bcb48bb...`
**Tracker:** [insors-ai/insrc#539](https://github.com/insors-ai/insrc/issues/539)

This Story builds the one path through which advisories are looked up. It first decides, from where a package comes from, the repository's declared mirrors and its private name patterns (written like .gitignore lines), whether anything about it may be sent. Only public packages are then named, by ecosystem and name and never with a version, to every advisory source that is switched on; OSV is the first source and later releases can add others. The installed version is matched with the language's own version rules, and a dependency is clean only when every source that was asked answered and nothing any of them listed affects it.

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
- `s12`: Private implementation of s12: Security bootstrap on repository registration

## 3. Contract details

**Surface level:** internal-shared

### 3.1 `AdvisoryClientFactory.create`

```typescript
create(parts: { readonly sources: AdvisorySourceRegistry; readonly settings: () => AdvisorySettings | AdvisorySettingsProblem; readonly transport: AdvisoryTransport; readonly comparers: VersionComparers; readonly now: () => number }): AdvisoryClient
```

**Parameters:**
- `parts: { readonly sources: AdvisorySourceRegistry; readonly settings: () => AdvisorySettings | AdvisorySettingsProblem; readonly transport: AdvisoryTransport; readonly comparers: VersionComparers; readonly now: () => number }` — Which sources exist, how the daemon-wide settings are read, how requests are sent, how versions are ordered and the clock for time limits.

**Returns:** `AdvisoryClient` — A client that holds the parts and nothing between lookups.

**Postconditions:**
- The settings are read once at the start of each lookup, so a change applies to the next lookup without a restart.
- No environment variable or per-repository setting changes which sources are asked or where.

### 3.2 `AdvisoryClient.lookup`

```typescript
lookup(unit: LanguageUnit, dependencies: readonly ResolvedDependency[], provenance: ProvenanceSetting, signal?: AbortSignal): Promise<readonly AdvisoryResult[]>
```

**Parameters:**
- `unit: LanguageUnit` — The language whose version rules decide what an advisory affects.
- `dependencies: readonly ResolvedDependency[]` — The resolved dependencies of one language, as its graph handler returned them.
- `provenance: ProvenanceSetting` — The repository's declared registry mirrors and private name patterns, read by the caller from the review settings.
- `signal: AbortSignal` _(optional)_ — Cancels the lookup.

**Returns:** `Promise<readonly AdvisoryResult[]>` — One result per dependency, in the order given, each carrying exactly one outcome and, for a dependency that was looked up, the sources asked with their addresses.

**Errors:**
- `the signal's abort reason` when The signal is aborted before or during the lookup; the promise rejects, the request in flight is ended and nothing further is sent.

**Preconditions:**
- The provenance is the readable ReviewSettings.provenance; an unreadable settings record is the caller's failure, not an input here.

**Postconditions:**
- Every failure of a source, of its answers, of a version comparison, of a setting or of a stored pattern is an outcome of kind 'unavailable' or 'version-uncomparable'; nothing else is thrown.
- A dependency is judged in this order. local-path and workspace are 'in-repository'. git-url and tarball-url are 'not-checked' with reasons 'git-url' and 'tarball-url'. undetermined is 'not-checked' with 'source-undetermined'. A name matching a private name pattern (gitignore-style, decision 70) is 'not-checked' with 'source-not-accessible', whatever its source. A public-registry source is looked up. A declared-mirror or other-registry source whose host is declared as a mirror is looked up. A declared-mirror source whose host is not declared, or has no host, is 'not-checked' with 'undeclared-proxy'. Any other registry is 'not-checked' with 'source-not-accessible'.
- Only a dependency that is looked up causes anything to be sent, and a source is handed its ecosystem and name only, never its version, its source kind, its host or anything about the repository.
- A not-checked result carries the dependency's registry host exactly when declaring that host as a mirror would let the package be looked up, that is when no private pattern matches the name and the source is a registry; otherwise the returned dependency leaves the host out.
- Every enabled source that covers the dependency's ecosystem is asked, one source at a time, in registry order; a source that does not declare the ecosystem is not asked for it.
- A dependency to be looked up is 'unavailable', with the reason, and is never clean, when no source is enabled, when no enabled source covers its ecosystem, or when an enabled source is not in the registry.
- A dependency is 'clean' only when every source asked for it answered and every advisory any of them listed was read and found not to affect the installed version. A package no source lists anything for is clean, whether or not its version could be ordered.
- When several apply to one dependency the outcome is 'unavailable' before 'version-uncomparable' before 'matched' before 'clean'. The first two name the sources concerned in their detail and carry every match already found.
- A match is reported once for each source and advisory id, with the source that listed it; matches from different sources are all kept.
- An invalid advisory setting, or a stored private name pattern that Story s1's checkPrivateNamePattern refuses, makes every dependency that would otherwise be looked up 'unavailable' naming it, and nothing is sent.
- Nothing is fetched from a dependency's own source or location, and the lookup writes no ledger entry and no setting.

### 3.3 `AdvisoryTransport.send`

```typescript
send(url: string, init: { readonly method: 'GET' | 'POST'; readonly body?: string; readonly maxAnswerBytes: number }, signal: AbortSignal): Promise<{ readonly status: number; readonly body: string }>
```

**Parameters:**
- `url: string` — A source's configured address joined with a path the source gave.
- `init: { readonly method: 'GET' | 'POST'; readonly body?: string; readonly maxAnswerBytes: number }` — The method, a JSON body where the request has one, and the largest answer to read.
- `signal: AbortSignal` — Ends the request on cancellation or when its time is up.

**Returns:** `Promise<{ readonly status: number; readonly body: string }>` — The status and the whole body of the answer.

**Errors:**
- `Error` when No answer was received: a network failure, an abort, or a body over maxAnswerBytes.

**Postconditions:**
- Any status is returned as an answer; whether it is acceptable is the source's decision.

### 3.4 `httpAdvisoryTransport`

```typescript
const httpAdvisoryTransport: AdvisoryTransport
```

**Returns:** `AdvisoryTransport` — The transport the audit uses.

**Postconditions:**
- It uses undici, follows no redirect (a redirect status is returned as the answer), stops reading and rejects when the body passes maxAnswerBytes, and sends a fixed generic client name, a JSON content type and nothing else: no cookie, no credential and nothing about the repository.
- It honours the signal during connection and while reading the body, and reads no environment variable and no setting.

### 3.5 `AdvisorySourceRegistry.register`

```typescript
register(source: AdvisorySource): SourceRegistrationOutcome
```

**Parameters:**
- `source: AdvisorySource` — A source's description and its handler.

**Returns:** `SourceRegistrationOutcome` — Registered, or refused naming what is missing or inconsistent.

**Postconditions:**
- A source is refused when its id is not lower-case letters, digits and '-' starting with a letter or is already registered, its name is empty, its ecosystems are neither 'all' nor a non-empty list of names, its built-in address fails the address rule, or its lookup handler is missing.
- A refused source is never asked and is listed by refusals().
- The registry offers sources() in registration order, and a factory gives an empty registry and the shipped one, which holds OSV.

### 3.6 `AdvisorySource.handlers.lookup`

```typescript
lookup(packages: readonly AdvisoryPackage[], context: AdvisorySourceContext): Promise<readonly SourceAnswer[]>
```

**Parameters:**
- `packages: readonly AdvisoryPackage[]` — Distinct public packages of ecosystems this source covers, as ecosystem and name.
- `context: AdvisorySourceContext` — The configured limits, the cancel signal and send(path, init), the only way to reach the source's service.

**Returns:** `Promise<readonly SourceAnswer[]>` — One answer per package, in order: 'listed' with its advisory records (none meaning the source lists nothing), or 'unavailable' with why and the records it did read.

**Postconditions:**
- context.send joins the path to the source's configured address, applies the time limit with one retry for no answer, 429 and 5xx, applies the answer limit and honours cancellation; it refuses a path that does not start with a single '/'.
- Once a request has had no usable answer after its retry, every later send of that source in the same lookup rejects at once without sending.
- A handler that throws, or returns a different number of answers than packages, makes that source's packages unavailable.

### 3.7 `osvAdvisorySource`

```typescript
const osvAdvisorySource: AdvisorySource
```

**Returns:** `AdvisorySource` — The first shipped source: sourceId 'osv', ecosystems 'all', built-in address https://api.osv.dev.

**Postconditions:**
- It posts /v1/querybatch with at most batchSize ecosystem and name pairs, follows at most maxPages pages per query, and reads each listed advisory once with /v1/vulns/{id}, one request at a time.
- A redirect or other unexpected status, an unreadable or misshapen body, a result count that differs from the query count, a page chain over the limit or an advisory it cannot read makes the packages concerned unavailable, never listed as empty.

### 3.8 `readAdvisorySettings`

```typescript
readAdvisorySettings(): AdvisorySettings | AdvisorySettingsProblem
```

**Returns:** `AdvisorySettings | AdvisorySettingsProblem` — The ids of the enabled sources, each one's address and the four limits, or the first invalid setting with its key and the reason.

**Postconditions:**
- Reads the daemon's settings file at each call; an unset value takes its default and an empty address takes the source's built-in one.
- An address is valid when it is an https URL, or an http URL whose host is loopback, with no user information, query or fragment.
- A limit that is not a positive whole number within its allowed range is a problem, never clamped.

### 3.9 `compilePrivateNames`

```typescript
compilePrivateNames(patterns: readonly string[]): PrivateNameMatcher | PatternProblem
```

**Parameters:**
- `patterns: readonly string[]` — The repository's stored private name patterns, any strings.

**Returns:** `PrivateNameMatcher | PatternProblem` — A matcher over every pattern, or the first pattern Story s1's check refuses, with its reason words.

**Postconditions:**
- Checks every pattern first with Story s1's checkPrivateNamePattern and returns the first one it refuses as a PatternProblem carrying s1's reason words.
- Patterns are gitignore-style (decision 70) and are matched with Story s1's createPatternMatcher with ignoreCase; this Story builds no matcher and no regular expression of its own. So 'core' covers '@angular/core', '*' stays within one part of a name, '**' crosses parts, and a trailing '/' names a folder and not a package.
- The name and each pattern are folded by the ecosystem's own rule before matching (PyPI: runs of '-', '_' and '.' become one '-'; crates.io: '_' and '-' are the same; NuGet: case only), with one matcher per ecosystem.
- A name the matcher cannot take (empty, starting with '/', or holding a '.' or '..' part) counts as matching, so it is not sent.
- Never throws; matching time is bounded by the 256-character pattern limit and the length of the name.

### 3.10 `classifyDependency`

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

### 3.11 `evaluateAdvisory`

```typescript
evaluateAdvisory(record: AdvisoryRecord, coordinate: Coordinate, compare: (a: string, b: string) => VersionOrder): AdvisoryJudgement
```

**Parameters:**
- `record: AdvisoryRecord` — One advisory in the common record form, whichever source listed it.
- `coordinate: Coordinate` — The installed package.
- `compare: (a: string, b: string) => VersionOrder` — The unit's comparer from sc3.

**Returns:** `AdvisoryJudgement` — 'not-affected', 'affected' with the matching range text, 'uncomparable' with the value or reason, or 'malformed' when no affected entry names the package.

**Postconditions:**
- A withdrawn advisory is not-affected.
- An affected entry applies when its ecosystem is the coordinate's ecosystem name and its package name matches by the ecosystem's naming rule (PyPI normalisation, NuGet without case, crates.io without case and with '-' and '_' equal, exactly otherwise; a Maven entry naming the central repository counts as Maven).
- A version is affected when it is listed or lies in a SEMVER or ECOSYSTEM range whose events are ordered with the comparer: introduced '0' first, fixed and last_affected limits, '*' unbounded, a reintroduced version starting a new interval.
- An installed version the comparer cannot order, an event value it cannot order against the installed version, and an entry stating only commit ranges that does not list the version give 'uncomparable'.
- Pure: no request, no clock, no setting.

## 4. Data model changes

### 4.1 `AdvisoryMatch, AdvisoryOutcome, AdvisoryResult, AdvisoryClient, AdvisoryTransport, AdvisoryClientFactory (sc10)` — new

The sc10 types with the amendment: AdvisoryMatch carries sourceId; 'unavailable' and 'version-uncomparable' carry the matches already found; AdvisoryResult carries askedSources (source id and address) for a looked-up dependency; the transport's init carries the answer limit. A match's severity is the source's own severity text when present, else the first score, else 'unknown'; its advisoryDestination is the configured address joined with the path the advisory was read from.

```
AdvisoryMatch { advisoryId; affectedRange; severity; advisoryDestination; sourceId }; { kind: 'unavailable' | 'version-uncomparable'; detail; matches: readonly AdvisoryMatch[] }; AdvisoryResult { dependency; outcome; askedSources?: readonly { sourceId; address }[] }
```

**Call sites:**
- `src/workflow/language-coverage/coverage.ts`
- `src/workflow/language-coverage/graph.ts`
- `src/workflow/language-coverage/version-comparers.ts`

### 4.2 `AdvisorySource, its description, handler, context and registry` — new

A source is a description plus a required handler, held in a registry with the same refuse-and-record behaviour as the language registry. The shipped list is written in one place; adding, replacing or removing a source in a release changes that list and its two settings rows, not the client.

```
AdvisorySourceDescriptor { sourceId; name; ecosystems: readonly string[] | 'all'; defaultAddress }; AdvisorySource { descriptor; handlers: { lookup } }; AdvisoryPackage { ecosystem; name }; SourceAnswer = { kind: 'listed'; records } | { kind: 'unavailable'; detail; records }; AdvisorySourceContext { limits; signal?; send(path, init) }; AdvisorySourceRegistry { register; sources; refusals }
```

**Call sites:**
- `src/workflow/language-coverage/unit.ts`

### 4.3 `AdvisoryRecord and AdvisoryJudgement` — new

AdvisoryRecord is the common form every source converts to, the parsed subset of the OSV advisory format: id, path read from, withdrawn flag, severity text, and affected entries each with an ecosystem, a package name, listed versions and ranges.

```
interface AdvisoryRecord { readonly id: string; readonly path: string; readonly withdrawn: boolean; readonly severity: string; readonly affected: readonly AdvisoryAffected[] }; type AdvisoryJudgement = { kind: 'not-affected' } | { kind: 'affected'; range } | { kind: 'uncomparable'; detail } | { kind: 'malformed'; detail }
```

**Call sites:**
- `src/workflow/language-coverage/version-comparers.ts`

### 4.4 `ProvenanceVerdict, PrivateNameMatcher, PatternProblem` — new

Internal to the client: whether a dependency is looked up or what it is settled as, the private names compiled from gitignore-style patterns through Story s1's pattern functions, and a stored pattern that Story s1's check refuses, carrying s1's reason words.

```
type ProvenanceVerdict = { readonly kind: 'look-up' } | { readonly kind: 'settled'; readonly outcome: AdvisoryOutcome; readonly keepHost: boolean }; interface PrivateNameMatcher { matches(ecosystem: string, name: string): boolean }; interface PatternProblem { readonly problem: string; readonly pattern: string }
```

**Call sites:**
- `src/workflow/language-coverage/graph.ts`

### 4.5 `Daemon-wide advisory settings in the settings catalog` — field-add

Rows in the existing catalog, so the settings screens show and change them with no new screen. The list of enabled sources is one on/off row per shipped source, because the catalog has no list type; OSV is on by default. The address default is empty, meaning the source's built-in address, so a later release can change it. The four limits replace the earlier constants. A test keeps exactly one on/off and one address row for every shipped source.

```
+ review.advisory.sources.osv.enabled (boolean, true); review.advisory.sources.osv.address (string, ''); review.advisory.requestTimeoutSeconds (number, 60); review.advisory.batchSize (number, 100, at most 1000); review.advisory.maxPages (number, 20); review.advisory.maxAnswerBytes (number, 33554432)
```

**Call sites:**
- `src/config/config-catalog.ts`
- `src/config/review.ts`
- `src/config/settings-catalog.ts`

### 4.6 `Shared types file of the module` — field-add

The module's exports gain the client, the registry factory, the OSV source, the default transport and their types, for Story s9 and the acceptance suite; no existing export changes.

```
+ export { advisoryClientFactory, advisorySourceRegistryFactory, osvAdvisorySource, httpAdvisoryTransport, readAdvisorySettings }
```

**Call sites:**
- `src/workflow/language-coverage/unit.ts`

## 5. Diagrams

- [Sequence diagram](./sequence-diagram.html)

## 6. Interaction with shared contracts

| Contract | Role | How |
| :--- | :--- | :--- |
| `sc10` | implements | Implements the client, the source registry, the OSV source, the default transport and the factory as sketched in the HLD with the amendment above, plus the pure provenance, private-name and advisory-evaluation functions. It owns what may be sent, how sources are combined, version matching, retry, time limits and cancellation; it writes no ledger entry. |
| `sc1` | consumes | Takes the LanguageUnit only to ask the comparer for it; it calls no handler and makes no language decision. It also uses Story s1's shared pattern functions, checkPrivateNamePattern and createPatternMatcher (AMD-ceb5eb0d010941f0-19), for the private name patterns, and builds no matcher of its own. |
| `sc2` | consumes | Answers with the sc2 NotCheckedReason values and keeps a registry host on a not-checked result exactly where the report's per-host count should include it. Story s9 turns outcomes into ledger entries. |
| `sc3` | consumes | Reads each dependency's coordinate, source and registry host and orders every version with the comparer for the unit; the coordinate's ecosystem name is the common one a source converts from. |
| `sc4` | consumes | Receives ProvenanceSetting as a parameter of lookup and never reads or writes the per-repository review settings; the advisory settings it reads are daemon-wide and are not part of that record. The patterns in it are checked on save by Story s1's writer, and this Story checks a stored one again before use. |

## 7. Error paths

**Error cases**

- **A source gives no answer to a request: connection refused, DNS failure, reset, or the request time limit passes.** (recoverable)
  - Detection: AdvisoryTransport.send rejects, or the client's per-request timer aborts the signal it passed, and the single retry also gets no answer.
  - Response: The client retries once inside the same time limit. If that also fails, every later send of that source in this lookup rejects without sending, and its packages with no answer become unavailable naming the source. Other sources are still asked.
  - User impact: The report says which source could not be reached; findings from the other sources are still shown and no affected package is shown as clean.
- **A source answers 429 or a 5xx status.** (recoverable)
  - Detection: send resolves with that status; the client checks it before the source reads the body.
  - Response: Retried once inside the time limit, as for no answer; a second such status is treated as no answer, with the status in the detail.
  - User impact: Same as no answer, with the status.
- **A source's service answers a redirect or another unexpected status such as 400, 401, 403 or 404 for a batch.** (terminal)
  - Detection: The status is not 200; the transport never follows a redirect.
  - Response: No retry. The source answers unavailable for the packages concerned; a 404 for one advisory read affects only the packages that advisory was listed for.
  - User impact: Those packages are listed as not checked with the source and status; nothing is sent to the address redirected to.
- **An answer is not JSON, not the expected shape, or larger than the configured limit.** (terminal)
  - Detection: The transport rejects past maxAnswerBytes; the source parses with a shape check and catches its failures.
  - Response: The packages concerned are unavailable with 'unreadable answer' and nothing in the body is used.
  - User impact: No partial reading is reported as clean.
- **A batch answer has a different number of results than queries sent.** (terminal)
  - Detection: The source compares the count of results with the count of queries.
  - Response: The whole batch is unavailable with 'answer did not match the question'; nothing is matched by position.
  - User impact: Those packages are listed as not checked.
- **A source keeps returning a next page token for one query.** (terminal)
  - Detection: The source counts pages per query against maxPages.
  - Response: It stops and answers unavailable with 'too many pages' for that package, keeping the records already read.
  - User impact: The package is not shown as clean on a partial list, and a match already read is still reported.
- **One listed advisory cannot be read, or has no affected entry for the package.** (recoverable)
  - Detection: The read fails after its retry or fails the shape check, or evaluateAdvisory answers 'malformed'.
  - Response: Every package that advisory was listed for by that source becomes unavailable naming the source and the advisory id; other records are still judged and their matches kept.
  - User impact: The package is shown as not checked, with any advisory that did match, never as clean.
- **A source's handler throws, or returns a different number of answers than packages.** (terminal)
  - Detection: The client catches around the handler and compares the lengths.
  - Response: All of that source's packages are unavailable naming the source; the failure is logged; other sources are still asked.
  - User impact: A defect in one source shows as that source not answering, not as a failed review step or a clean result.
- **An advisory setting is invalid: an address that fails the address rule, or a limit that is not a positive whole number in range.** (recoverable)
  - Detection: readAdvisorySettings returns a problem with the key and reason.
  - Response: Every dependency that would be looked up is unavailable naming the setting; nothing is sent.
  - User impact: The report names the setting to correct.
- **No source is enabled, an enabled source is not in the registry (refused at registration), or no enabled source covers a dependency's ecosystem.** (recoverable)
  - Detection: The client compares the enabled ids with registry.sources() and each source's ecosystems.
  - Response: The dependencies concerned are unavailable with that reason; nothing is sent for them.
  - User impact: Switching every source off cannot make a review pass as clean.
- **The installed version cannot be ordered, or an advisory's event value cannot be ordered against it.** (terminal)
  - Detection: evaluateAdvisory receives 'uncomparable' from the comparer, or finds only commit ranges without the version listed.
  - Response: The outcome is 'version-uncomparable' with the value and source, unless an answer was missing, which ranks higher; matches already found are carried.
  - User impact: The report says the version could not be compared.
- **The caller cancels the lookup, or the signal is aborted before it starts.** (recoverable)
  - Detection: The client checks signal.aborted before every send and passes an abort to the request in flight.
  - Response: The request is ended, nothing further is sent to any source, and lookup rejects with the abort reason with no partial list.
  - User impact: The cancelled review stops at once.
- **A stored private name pattern is one Story s1's shared check refuses (empty, a character outside letters, digits and @ / . _ - : ~ + *, only '*', or over 256 characters), or a mirror host value is not usable.** (recoverable)
  - Detection: compilePrivateNames runs checkPrivateNamePattern on every pattern and returns a PatternProblem with its reason words; a mirror value is compared only if it is a plain host and optional port.
  - Response: A refused pattern makes every dependency that would be looked up unavailable naming the pattern, and nothing is sent. An unusable mirror value equals no host, so the dependency is 'not-checked' with 'undeclared-proxy'.
  - User impact: No name leaves the machine while the privacy rules cannot be applied; the report names the pattern to correct on the Review settings screen.
- **A package name that the pattern matcher cannot take (empty, starting with '/', or holding a '.' or '..' part).** (recoverable)
  - Detection: The private-name matcher guards its call to the shared matcher and catches the matcher's refusal of the name.
  - Response: The name counts as matching a private pattern: it is 'not-checked' with 'source-not-accessible' and is not sent.
  - User impact: A malformed name never leaves the machine; the report shows it as not checked.

**Edge cases**

| Input | Expected |
| :--- | :--- |
| An empty list of dependencies, or one with nothing to look up. | Results in input order with no request sent, whatever the sources' settings. |
| More dependencies to look up than batchSize. | Sent in serial batches of at most batchSize; results in input order. |
| The same coordinate appears twice. | Each entry gets its own result; each source is asked once per distinct ecosystem and name. |
| A package that two sources both list the same advisory id for. | Two matches, one per source; merging them is the report's choice, not the client's. |
| One source lists a matching advisory and another is unreachable. | 'unavailable' naming the unreachable source, carrying the match. |
| A source that declares only some ecosystems, beside OSV. | It is asked only for those; a dependency of another ecosystem is judged from the sources that cover it. |
| A local-path, workspace, git or tarball dependency whose name matches a private pattern. | Source decides first; a private match decides for registry sources, giving 'source-not-accessible' with no host kept. |
| A mirror declared as 'Registry.Example.com:8443' and a dependency host 'registry.example.com:8443'. | Equal (case ignored, port included); the same host without the port is not equal. |
| A PyPI package 'My_Package' with a private pattern 'my_package' or 'my-package'. | Name and pattern both fold to 'my-package' and match, so it is not sent. |
| A pattern 'core' and a package '@angular/core'. | It matches, because a pattern without '/' matches any part of a name. |
| A pattern '@acme/*' with packages '@acme/utils' and '@acme/utils/deep'. | The first matches; '*' stays within one part, so the second matches only through '**'. |
| A pattern 'Internal-Lib' and a package 'internal-lib'. | It matches; case is ignored. |
| A pattern 'core/' and a package named 'core'. | It does not match, as in a .gitignore file a trailing '/' names a folder. |
| A package named '../x'. | The matcher cannot take it, so it counts as private and is not sent. |
| A range introduced '0' with no fix; an exact version listed with no range; a withdrawn advisory. | Every version affected; affected with the version as the range text; not affected and not mentioned. |
| A package no source lists anything for, whose installed version cannot be ordered. | 'clean': there is nothing to compare. |
| An address setting with a path, for a mirror served under a prefix. | The source's paths are appended to it, without a doubled '/'. |
| A setting changed while a lookup is running. | The running lookup keeps the values it read at its start; the next one uses the new ones. |

**Invariants to preserve**

- A failed, partial or unreadable lookup is never reported as clean. [[c7]]
- Only a public package's ecosystem and name leave the machine; no version, private name or repository detail does. [[c10]]
- A dependency whose source cannot be determined is never assumed public. [[c11]]
- A name matching the repository's private patterns is never sent, even from a declared mirror. [[c18]]
- A private name pattern is never read as a regular expression; a pattern that is refused makes nothing leave the machine. [[c69]]

## 8. Test strategy

**Test framework:** `node:test with node:assert/strict (the daemon's convention); type-level checks in the language-coverage __type-tests__ folder with @ts-expect-error lines; live-service tests gated by INSRC_LIVE_TESTS=1`

**Test levels**

- **unit** — Prove the pure rules in isolation: provenance, private names, advisory evaluation, source registration and settings reading.
  - Subjects: `classifyDependency: every source kind, declared and undeclared hosts, host compared without case with the port included, an unusable mirror value`, `compilePrivateNames: patterns Story s1's check refuses come back with its words; gitignore forms ('core' covers '@angular/core', '@acme/*', '**'); case ignored; 'core/' does not match the name 'core'; a name the matcher cannot take counts as matching; PyPI and crates.io folding of both name and pattern; many '*' against a long name finishing quickly; no regular expression built by this code`, `evaluateAdvisory: listed versions, SEMVER and ECOSYSTEM ranges, introduced '0', fixed and last_affected, reintroduced interval, withdrawn, malformed, commit-only ranges, a version or event value the comparer cannot order`, `AdvisorySourceRegistry: each refusal reason, duplicate id, registration order, the shipped registry holds OSV with no refusal`, `readAdvisorySettings: defaults, empty address takes the built-in one, https and loopback http accepted, other addresses and out-of-range limits are problems`, `the settings catalog has exactly one on/off and one address row for every shipped source, and none for a source that is not shipped`
  - Fixtures: `a builder for ResolvedDependency of every source kind in fixtures.ts`, `advisory records as plain objects`, `comparers stand-in for semver, custom and 'uncomparable'`, `a temporary settings file`
- **integration** — Run the whole client with stand-in sources and a recording stand-in transport, so what is sent, how sources combine and what each dependency finally gets are checked without a network.
  - Subjects: `a stand-in source receives only ecosystem and name of public packages, never a version, source kind, host or private name`, `two sources: clean only when both list nothing affecting; a finding from either is reported; one unreachable gives 'unavailable' carrying the other's match`, `no source enabled, no covering source, an enabled source not registered, a handler that throws or miscounts: all unavailable, none clean`, `a source covering one ecosystem is asked only for it`, `context.send: joins the configured address, one retry for no answer, 429 and 5xx inside the time limit on a controlled clock, later sends of that source refused, other sources still asked, a path not starting with one '/' refused`, `OSV source: serial batches of at most batchSize, pages followed to maxPages, each advisory read once, unreadable advisory, redirect, 4xx, non-JSON, wrong shape and count mismatch`, `an invalid setting or a stored private pattern Story s1's check refuses sends nothing`, `a malformed package name such as '../x' is not sent`, `abort before and during a lookup rejects with the abort reason, nothing sent afterwards`, `a changed setting applies to the next lookup`
  - Fixtures: `recording stand-in AdvisoryTransport that scripts answers per request`, `stand-in advisory sources`, `a fake clock`, `a scripted comparers part`
- **integration** — Run the default transport against a real local HTTP server.
  - Subjects: `a 302 is returned as the answer with no second request`, `a body over maxAnswerBytes rejects and reading stops`, `an abort ends the request during connection and while reading`, `a fixed generic client name and JSON content type, no cookie, credential or repository detail`, `a 500 is returned as an answer`
  - Fixtures: `a node:http server on 127.0.0.1, started and closed per test`
- **contract** — Pin the sc10 shapes so a later change cannot loosen them.
  - Subjects: `type tests: an unknown outcome kind, a result without a dependency, a match without sourceId, a factory part missing, a source without lookup each fail to compile`, `an exhaustiveness check over AdvisoryOutcome kinds`
  - Fixtures: `builders in fixtures.ts`
- **live** — Confirm against the real OSV service that a batch query by name without a version is accepted and a known advisory is matched; skipped unless INSRC_LIVE_TESTS=1.
  - Subjects: `a well-known public npm package with a known advisory is matched for an affected version and clean for a fixed one`, `a package name that does not exist is answered as clean, not as an error`
  - Fixtures: `INSRC_LIVE_TESTS=1 and network access`

**Acceptance mapping**

| Criterion | Proving tests |
| :--- | :--- |
| `ac37` | `advisory-client.test.ts: a source receives only the ecosystem and name of public-registry dependencies from a mixed list`, `advisory-source-osv.test.ts: a recorded request never holds a version, a source kind, a host or a private name`, `advisory-transport.test.ts: httpAdvisoryTransport sends a fixed generic client name and no cookie, credential or repository detail` |
| `ac38` | `advisory-client.test.ts: an other-registry source whose host is not declared is source-not-accessible and nothing about it is sent`, `provenance.test.ts: classifyDependency settles it with no host kept` |
| `ac39` | `advisory-client.test.ts: no answer is retried once and the source's remaining packages are unavailable while other sources are still asked`, `advisory-client.test.ts: one unreachable source gives unavailable carrying another source's match`, `advisory-source-osv.test.ts: a redirect, a 4xx, a non-JSON body, a wrong shape, a count mismatch, too many pages and an unreadable advisory are each unavailable and never clean`, `advisory-client.test.ts: no source enabled, no covering source and a handler that throws are unavailable` |
| `ac40` | `advisory-evaluate.test.ts: a SEMVER range decides with the comparer, including fixed, last_affected and a reintroduced interval`, `advisory-evaluate.test.ts: an installed version or event value the comparer cannot order gives uncomparable with that value`, `advisory-client.test.ts: that dependency's outcome is version-uncomparable naming the source` |
| `ac41` | `provenance.test.ts: git-url and tarball-url are not-checked with their reasons`, `provenance.test.ts: local-path and workspace are in-repository and undetermined is source-undetermined`, `advisory-client.test.ts: none of those reaches a source` |
| `ac42` | `advisory-client.test.ts: a declared mirror's package is looked up`, `provenance.test.ts: an undeclared proxy is undeclared-proxy and keeps its host` |
| `ac43` | `advisory-client.test.ts: a private-pattern name from a declared mirror is source-not-accessible and nothing about it is sent`, `private-names.test.ts: gitignore-style patterns match as .gitignore does (any part, '*', ignoring case), and PyPI and crates.io folding make the pattern match` |

## 9. Migration

**State before:** The security review gets advisories through its own collector under the security-review folder (src/workflow/security-review/collect-dependency-advisories.ts and src/workflow/security-review/dependency-advisories.ts). Nothing knows a declared mirror or a private name pattern. The language-coverage module holds the graph types and version comparers (src/workflow/language-coverage/graph.ts, src/workflow/language-coverage/version-comparers.ts) and no advisory client. The settings catalog has no advisory settings.

**State after:** The language-coverage module has one advisory client over a shipped registry of sources holding OSV, a default transport and the pure provenance, private-name and evaluation functions, and the settings catalog has the advisory rows. Private name patterns are matched with Story s1's shared gitignore-style functions, not a matcher of this Story. Nothing calls the client yet; Story s9 makes the review call it. The old collector is untouched here.

**Zero downtime:** yes — **Data rewrite:** no

**Steps**

1. Add the advisory settings rows to the catalog and the reader for them. — ↩ rollbackable
2. Add the source types, the registry and the common advisory record form. — ↩ rollbackable
3. Add the pure provenance, private-name and evaluation functions with their tests; the private-name functions are built over Story s1's checkPrivateNamePattern and createPatternMatcher. — ↩ rollbackable _(needs: `s1's checkPrivateNamePattern and createPatternMatcher are built`)_
4. Add the OSV source, the default transport and the client, with the type tests, and export them from the module. — ↩ rollbackable
5. Add the live test file, skipped unless INSRC_LIVE_TESTS=1, and run the full sweep once after the whole plan. — ↩ rollbackable

**Backward compat:** Additive only. No existing export changes and no daemon method is added. The new settings take their defaults on the next daemon start and appear on the existing settings screens. A later release that removes a source leaves its two rows in a user's settings file unread, unless the release lists them as retired. A source whose service needs a credential cannot be added without a change to the client, which sends none. A private name pattern stored before decision 70 that the shared check refuses makes lookups for that repository unavailable until it is corrected; nothing is sent meanwhile. Language epics whose version scheme is pep440, maven, nuget or gem must give their own compareVersions before their dependencies can be judged; until then a package with advisories is reported as version-uncomparable, never clean.

## 10. Alternatives considered

### 10.1 a1: A source returns the advisories for a package name; the framework matches versions and combines — **CHOSEN**

Each source is a delegate with one handler that, given ecosystem and name only, answers each package with advisory records in one common form or with why it could not.

A shipped registry holds advisory sources, each a validated description (id, name, ecosystems covered, built-in address) plus one required handler. The handler receives only ecosystem and name, the address, the configured limits and a send function over the framework's transport, and returns for every package either its advisories in one common record form or an unavailable reason. The framework keeps the provenance rules, asks each enabled source that covers the ecosystem, matches every record with the language's comparer and combines strictly. Enabled sources, addresses and limits are settings-catalog entries read at each lookup.

### 10.2 a2: A source returns verdicts for coordinates

Each source is given ecosystem, name and version and answers which advisories affect it; the framework only combines the verdicts.

The registry and settings are as in the first shape, but the handler receives full coordinates and returns for each either the advisories that affect it, none, or an unavailable reason. Each service applies its own version matching, and the framework combines the verdicts strictly.

**Rejected because:** It hands the decision about affected versions to each service, which ac40 forbids, and sends installed versions out of the machine.

### 10.3 a3: A source is only a description read by one generic client

A source is data: address, request shape and a mapping from its answer to the common record, run by one client with no per-source code.

Each registered source declares its endpoints, batching and paging fields and a field mapping from its answer to the common advisory record. One client in the framework executes every description. A new source is a new description with no code.

**Rejected because:** A field mapping cannot express how advisory services differ, so partial answers would be judged badly (ac39), and decision 61 asks for a description plus required handlers.

## 11. References

- **[[c1]]** `doc` `docs/plans/language-coverage-decisions.md:326` — "**Advisory sources are delegates, and fixed inputs are configurable**"
- **[[c7]]** `stakeholder` `user confirmation in chat of the converged spec` — "Advisory source: online lookups; only public-registry coordinates are sent"
- **[[c10]]** `stakeholder` `user statement in chat while defining 'private package'` — "private packages by this definition doesn't allow access to source, so there's nothing that can be scanned"
- **[[c11]]** `stakeholder` `user decision in chat on git-URL dependencies and private proxies` — "I'd treat them as not checked, because the review shouldn't fetch arbitrary remote code"
- **[[c18]]** `doc` `docs/plans/language-coverage-decisions.md:62` — "**Private name patterns.**"
- **[[c60]]** `code` `src/workflow/language-coverage/graph.ts:27` — "export interface ResolvedDependency {"
- **[[c61]]** `code` `src/workflow/language-coverage/version-comparers.ts:8` — "A comparison never throws and never guesses; what it cannot order is 'uncomparable'."
- **[[c63]]** `code` `src/workflow/security-review/handle-security-review-step.ts:353` — "const advisoryEvidence = await collectAdvisories(repoPath, targets);"
- **[[c67]]** `code` `src/config/config-catalog.ts:37` — "readonly type:    'string' | 'number' | 'boolean' | 'enum';"
- **[[c68]]** `code` `src/config/review.ts:9` — "Invalid configured values fail explicitly instead of silently reducing a limit."
- **[[c69]]** `doc` `docs/plans/language-coverage-decisions.md:335` — "70. **Private name patterns are gitignore-style and checked on save**"

## 12. Open questions

- Should the review report name the sources asked and their addresses? Each result now carries them; printing them belongs to Stories s9 and s5. Recommended: yes, since an address setting pointed somewhere else would otherwise be invisible.
- A source that declares it does not cover an ecosystem is not asked for it, and only when no enabled source covers it is the dependency unavailable. This reads 'a source that cannot answer' as one that failed, not one that does not serve that ecosystem.
- Settled by decision 70: private name patterns are gitignore-style and checked on save by Story s1's writer, and Story s6 shows the refusal. This Story still refuses a stored pattern that fails the check, so nothing is sent if one gets through.
- A language whose version scheme is pep440, maven, nuget or gem must give its own compareVersions with scheme 'custom'; the language epics need to know.
- Reading each listed advisory one at a time has an unmeasured cost; the live test measures it for a well-known package.
- My reading of decision 70, which states only that the name is folded by the ecosystem's rule: the patterns are folded the same way, so a PyPI pattern 'my_package' covers 'My-Package'. Please confirm.
- My reading: a package name the shared matcher cannot take (empty, starting with '/', or a '.' or '..' part) is treated as private and not sent, which fails safe.
- If the test with many '*' against a long name shows the `ignore` package slows badly, Story s1's check must cap the number of stars; that is owed to Story s1, not built here.
