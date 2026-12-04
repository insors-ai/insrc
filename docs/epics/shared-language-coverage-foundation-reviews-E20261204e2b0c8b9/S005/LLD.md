<!-- insrc:artifact LLD-e2b0c8b9b30b6a93-s5 -->

# LLD: STORY-e2b0c8b9b30b6a93-s5 — Look up advisories for public packages only

## Summary

**Epic:** `shared-language-coverage-foundation-reviews`
**HLD base run:** `wf-1796377855989-yy439x`
**HLD effective hash:** `e32310a47b37...`
**Tracker:** [insors-ai/insrc#511](https://github.com/insors-ai/insrc/issues/511)

This Story builds the advisory lookup. It sends only the names of packages that come from public registries, or from a host the repository declares to be a public mirror, to the public OSV advisory service, never a name matching the repository's private patterns, and decides on this machine which installed versions are affected. Every dependency gets exactly one answer, nothing that could not be looked up or compared is reported as clean, and the lookup can be cancelled. Nothing in a review calls it yet.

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

**Rollout phase:** Phase C — advisories and project tooling
**Owns:** `sc8` (Advisory client and provenance settings)
**Consumes:** `sc1` (LanguageUnit contract), `sc2` (Coverage ledger vocabulary), `sc3` (Coordinate, provenance, graph and version model)

**Adjacent scope (owned by other stories — do NOT implement here):**
- `s1`: The description schema and its checker, the registry's storage and refusal messages, the shipped list of units, the schema-version rule, the default tooling provider that refuses everything, the semver, Go module and custom orderings, the contents and versioning of the marker catalogue, and the draft Gradle and Go units used in tests. — owns `sc1`, `sc2`, `sc3`, `sc4`
- `s2`: How the walk visits a root, how the .gitignore and committed-file rules and the link rules are applied and recorded, how claims are attributed and source files left out of the unclaimed list, how a hook is guarded, abandoned and cancelled, and whether the indexer's existing file filter can be reused for the ignore rule without its extra sources and exclusions. — owns `sc5`
- `s3`: The rules that put each entry under exactly one heading, heading wording, the per-host tally, the naming of skipped content, the all-audited line, the rendered text and its escaping. — owns `sc6`
- `s4`: Which causes stop and which are limits, the wording of what is missing, how the required-coverage setting is stored, validated and read, and the Review settings group with its rows in the terminal interface, the VS Code panel and the JetBrains section. — owns `sc7`
- `s6`: The permission setting and its default, the private copy and its record of copied bytes, the Linux sandbox, the macOS sandbox, the Windows Subsystem for Linux 2 protections, the hiding of home folders, other disks and shares, the recorded list of proven platforms, cancellation and the guidance for enabling permission. — owns `sc9`
- `s7`: How the build gate, the package tool and the analyzer are switched to the contents query for described languages while keeping their present paths for npm, pip-family and cargo, and the tests that pin those paths. — owns `sc10`
- `s10`: How the commit's objects are written without a checkout, how links, submodules and large-file pointers are materialised or recorded as unavailable, how the named files are checked and copied, how left-out content is listed, where the folder lives and how abandoned ones are removed; changing the review rounds and report to run on the snapshot, state its scope and take receipt identity from it; the translation of the analyze tools' paths in the read-only session and the confirmation of findings against snapshot files; keeping the freshness pause for the named files; and removing the live-checkout identity re-verification from the rounds. — owns `sc13`
- `s9`: The order of the audit; how each advisory outcome and each left-out path becomes a ledger entry; changing the review rounds and report to take a complete audit where they take the previous collector's evidence; the stopped response and its record; cancellation through the step; and removing the handler's call to the previous collector, with no flag. The previous collector stays in the repository unused by the review. — owns `sc11`
- `s8`: The case list and fixture layout with its required cases, how a missing tool or service makes a case skipped, the rule that completeness needs every case passed, the stand-in advisory transport, and the report language epics attach to their approvals. — owns `sc12`

## 3. Contract details

**Surface level:** internal-shared

### 3.1 `AdvisoryClientFactory.create`

```typescript
create(parts: { readonly transport: AdvisoryTransport; readonly comparers: VersionComparers; readonly now: () => number }): AdvisoryClient
```

**Parameters:**
- `parts: { readonly transport: AdvisoryTransport; readonly comparers: VersionComparers; readonly now: () => number }` — How requests are sent, how versions are ordered and the clock the time limits use.

**Returns:** `AdvisoryClient` — A client that holds the parts and nothing between lookups.

**Postconditions:**
- The service address is fixed in the client; no setting or environment variable changes it.

### 3.2 `AdvisoryClientFactory.settingReader`

```typescript
settingReader(): ProvenanceSettingReader
```

**Returns:** `ProvenanceSettingReader` — A reader of the mirror and private-name settings from the repository settings file.

**Postconditions:**
- The reader reads the file afresh on every call.

### 3.3 `AdvisoryClient.lookup`

```typescript
lookup(unit: LanguageUnit, dependencies: readonly ResolvedDependency[], provenance: ProvenanceSetting, signal?: AbortSignal): Promise<readonly AdvisoryResult[]>
```

**Parameters:**
- `unit: LanguageUnit` — The language whose version ordering decides what is affected.
- `dependencies: readonly ResolvedDependency[]` — The resolved dependencies of one language.
- `provenance: ProvenanceSetting` — The repository's declared mirrors and private name patterns.
- `signal: AbortSignal` _(optional)_ — Cancels the lookup.

**Returns:** `Promise<readonly AdvisoryResult[]>` — One result per dependency, in the order given.

**Errors:**
- `the signal's abort reason` when The signal is aborted before or during the lookup; the promise rejects and no further request is sent.
- `none thrown otherwise` when Every failure of the service, of its answers or of a comparison is an outcome of kind 'unavailable' or 'version-uncomparable'.

**Postconditions:**
- Only dependencies from a public registry, or from a declared mirror host, whose names match no private pattern, cause anything to be sent, and what is sent is the ecosystem and name of each distinct package.
- Each dependency is judged in this order: local-path and workspace are 'in-repository'; git-URL, tarball-URL and undetermined or unknown sources are 'not-checked' with that reason; a name matching a private pattern is 'not-checked' with 'source-not-accessible'; a public registry or a declared mirror host is looked up; any other registry is 'not-checked' with 'source-not-accessible', and a source a language reports as a mirror that the repository has not declared is 'not-checked' with 'undeclared-proxy'.
- In a not-checked result the returned dependency carries a registry host exactly when declaring that host as a mirror would let the package be looked up; otherwise the returned copy leaves the host out.
- Nothing is fetched from a dependency's own source.
- A dependency is 'clean' only when its installed version can be ordered and every advisory the service lists for its package was read and found not to affect it.
- When several apply, the outcome is 'unavailable' before 'version-uncomparable' before 'matched' before 'clean', and the detail of the first two names any advisory already found to match.

### 3.4 `AdvisoryTransport.send`

```typescript
send(url: string, init: { readonly method: 'GET' | 'POST'; readonly body?: string }, signal: AbortSignal): Promise<{ readonly status: number; readonly body: string }>
```

**Parameters:**
- `url: string` — A service address the client built.
- `init: { readonly method: 'GET' | 'POST'; readonly body?: string }` — The method and, for a batch, its body.
- `signal: AbortSignal` — Ends the request on cancellation or when its time is up.

**Returns:** `Promise<{ readonly status: number; readonly body: string }>` — The status and the whole body of the answer.

**Errors:**
- `Error` when No answer was received: a network failure, an abort, or a body over the size limit.

**Postconditions:**
- The default transport, exported as httpAdvisoryTransport, uses the repository's HTTP library, follows no redirect, stops reading past 32 MiB, sends a generic client name and no cookies, credentials or anything about the repository.

### 3.5 `ProvenanceSettingReader.read`

```typescript
read(repoPath: string): ProvenanceSetting | SettingUnreadable
```

**Parameters:**
- `repoPath: string` — The registered repository's path, as the key of its entry.

**Returns:** `ProvenanceSetting | SettingUnreadable` — The declared mirrors and private name patterns; empty lists when the file, the entry or a key is absent; the unreadable marker otherwise.

**Postconditions:**
- A file or value that cannot be read, or a value holding an invalid host or pattern, gives the unreadable marker, never an empty list.
- Both keys come from one read of the entry.
- Hosts are lower-cased.

### 3.6 `validateRepoSetting`

```typescript
validateRepoSetting(key: string, value: unknown, table?: readonly RepoFieldDef[]): RepoSettingCheck
```

**Parameters:**
- `key: string` — 'publicMirrors' and 'privatePackagePatterns' gain their own rules.
- `value: unknown` — The raw value received over the daemon protocol, unknown until checked here; null clears the key.
- `table: readonly RepoFieldDef[]` _(optional)_ — The row table, as today.

**Returns:** `RepoSettingCheck` — Accepted, or refused with 'invalid-value' naming the item and the rule it breaks.

**Postconditions:**
- A publicMirrors value is hosts separated by semicolons, each a host name of letters, digits, dots and hyphens with an optional port and no scheme, path or credentials, with at least one host.
- A privatePackagePatterns value is patterns separated by semicolons, each holding no space or control character and at least one character other than '*', with at least one pattern.
- Every other key is checked as before.

## 4. Data model changes

### 4.1 `AdvisoryMatch, AdvisoryOutcome, AdvisoryResult, MirrorDeclaration, ProvenanceSetting, ProvenanceSettingReader, AdvisoryClient, AdvisoryTransport, AdvisoryClientFactory` — new

The sc8 types exactly as sketched, in the language-coverage module, with the factory exported as advisoryClientFactory and the default transport as httpAdvisoryTransport, so the audit uses the real one and tests and the shared suite stand in their own.

**Call sites:**
- `src/workflow/security-review/collect-dependency-advisories.ts:39-70`
- `src/daemon/tools/builtins/http/index.ts:13`

### 4.2 `provenance rule` — new

A mirror declaration applies only to the sources 'other-registry' and 'declared-mirror', by comparing registryHost without case with a declared host. A private pattern applies to every source that would otherwise be looked up or counted for a host, public registry and declared mirror included. The same name and version can appear from different sources; each dependency is judged by its own source.

**Call sites:**
- `src/workflow/security-review/npmrc-registry.ts:17-58`

### 4.3 `private name patterns` — new

A pattern is matched against the whole package name; '*' matches any run of characters, '/' and ':' included, and every other character is itself. Name and pattern are compared without regard to case after the ecosystem's own name folding, which for PyPI makes runs of '-', '_' and '.' one '-' and for crates.io makes '_' and '-' equal, so a name written another way is still withheld.

**Call sites:**
- `src/config/repo-fields.ts:42-101`

### 4.4 `lookup protocol` — new

Distinct packages go to POST /v1/querybatch of https://api.osv.dev as ecosystem and name without versions, which the service was observed to accept, in serial batches of at most 100, following each query's next_page_token for at most 20 pages. Each listed advisory is read once per lookup from GET /v1/vulns/{id}. Every request has 60 seconds in all, including one retry after no answer, status 429 or a server error. A status that is neither success nor one of those, a redirect included, and a body not of the documented shape are unreadable. Once a request ends with no answer at all after its retry, no further request is sent in that lookup and what remains is unavailable. Logs record counts only.

**Call sites:**
- `https://google.github.io/osv.dev/post-v1-querybatch/`
- `https://google.github.io/osv.dev/get-v1-vulns/`

### 4.5 `advisory evaluation` — new

A withdrawn advisory is ignored. The coordinate's ecosystem is the service's ecosystem name. An affected entry applies when its ecosystem is that name and its package name matches: by PEP 503 normalisation for PyPI, without case for NuGet, without case and with '-' and '_' equal for crates.io, exactly otherwise; a Maven entry naming the central repository counts as Maven. A version is affected when it is listed or lies in a SEMVER or ECOSYSTEM range, with events ordered by the language's comparer, introduced '0' first and a limit of '*' unbounded. An installed version the comparer cannot order, a comparison that is needed and cannot be made, and an entry stating only commit ranges that does not list the version give 'version-uncomparable'. An advisory naming no entry for the package is unreadable. A match's severity is the database's own severity text when present, else the first score, else 'unknown', and its advisoryDestination is the service address asked.

**Call sites:**
- `src/workflow/security-review/collect-dependency-advisories.ts:130-140`
- `https://ossf.github.io/osv-schema/`

### 4.6 `RepoConfigEntry.publicMirrors and privatePackagePatterns with their settings rows` — field-add

Two optional strings on the repository's entry, each with a local string row in the Review group after requiredCoverage, labelled 'Public mirrors' and 'Private package names'. The mirror row's description says that every package resolved from a listed host is named to the public advisory service unless its name matches a private pattern, so only hosts that serve copies of public packages belong there. The pattern row's description says matching packages are never sent. The shared catalogue fixture and row tests gain both rows; the screens show them through the Review section the stop-decision design adds.

**Call sites:**
- `src/config/repo-fields.ts:42-101`
- `src/config/__tests__/fixtures/repo-fields-catalog.json`
- `src/workflow/config/repo-config-store.ts:109`

## 5. Diagrams

- [Sequence diagram](./sequence-diagram.html)

## 6. Interaction with shared contracts

| Contract | Role | How |
| :--- | :--- | :--- |
| `sc8` | implements | Implements the client, the default transport, the setting reader and the factory, and adds the two settings and their validation. |
| `sc1` | consumes | Uses the unit passed to lookup for version ordering and SettingUnreadable for a setting that cannot be read. |
| `sc2` | consumes | Answers with the sc2 not-checked reasons and keeps a registry host on a result only where the report's per-host count should include it. |
| `sc3` | consumes | Reads each dependency's coordinate, source and host and orders versions with the comparer for the unit. |

## 7. Error paths

**Error cases**

- **The service does not answer: the connection fails or no response arrives within the request's time limit.** (recoverable)
  - Detection: The transport rejects, either on its own or because the signal carrying the time limit aborts; the one retry is spent within the same limit.
  - Response: Every dependency waiting on that request is 'unavailable' with the reason, no further request is sent in the lookup, and the rest are 'unavailable' too.
  - User impact: An outage ends quickly with the affected packages named, never as clean.
- **The lookup is cancelled.** (recoverable)
  - Detection: The caller's signal is checked before each request and before a retry, and is combined with the time limit in the signal the transport receives.
  - Response: The request in flight is ended, nothing further is sent and the call rejects with the signal's reason.
  - User impact: A cancelled review sends nothing more and returns no partial answers.
- **The service answers with status 429, a server error or another unexpected status, or redirects.** (recoverable)
  - Detection: The status is read before the body is parsed; the default transport does not follow redirects.
  - Response: 429 and server errors are retried once within the limit; anything still not a success makes the dependencies of that request 'unavailable' with the status.
  - User impact: A throttled or broken service is visible and the lookup can be run again.
- **An answer is not readable: over the size limit, not JSON, not the documented shape, or a batch answer whose results do not match the queries sent.** (recoverable)
  - Detection: The default transport counts bytes while reading and rejects over the limit; the client parses inside a guard and checks each field it uses, including one result per query.
  - Response: The dependencies the answer concerns are 'unavailable' naming what was wrong.
  - User impact: A malformed answer cannot turn into a clean result.
- **Paging does not end.** (recoverable)
  - Detection: Pages followed for one query are counted against the limit of 20.
  - Response: That package's dependencies are 'unavailable'.
  - User impact: A faulty or hostile answer cannot loop the review.
- **One advisory cannot be read, or names no entry for the package it was listed for.** (recoverable)
  - Detection: Its request or shape check fails, or no affected entry matches the package by the naming rule.
  - Response: Every dependency of that package is 'unavailable' naming the advisory and any advisory already found to match.
  - User impact: A package is never called clean while an advisory about it is unread.
- **A version cannot be ordered: the installed one, or an event value needed to decide a range, or the advisory states only commit ranges.** (recoverable)
  - Detection: The installed version is first compared with itself, every comparison used in a range is checked for 'uncomparable', and each entry's range types are inspected.
  - Response: The dependency is 'version-uncomparable' with the value or advisory named.
  - User impact: The review stops and says which version could not be judged.
- **An unexpected fault in evaluating one dependency throws.** (recoverable)
  - Detection: Evaluation of each dependency runs inside a guard.
  - Response: That dependency is 'unavailable' with the message; the others are evaluated.
  - User impact: One bad record cannot lose every result.
- **The mirror or private-name setting cannot be read, or holds an invalid host or pattern.** (recoverable)
  - Detection: The strict entry read's failure, each value's type and the same rules the validator applies are checked in turn.
  - Response: read gives the unreadable marker with the reason; setting an invalid value is refused by validateRepoSetting.
  - User impact: No lookup can proceed on guessed mirrors or without the names that must not be sent.

**Edge cases**

| Input | Expected |
| :--- | :--- |
| A graph with public, private, git, tarball, local-path, workspace and undetermined dependencies. | Only the public packages are named in requests; each other dependency gets its own outcome and nothing is fetched for it. |
| A private registry package with the same name as a public package. | It is 'not-checked' and does not cause its name to be sent; a separate dependency of that name from the public registry is looked up on its own. |
| A package from a declared mirror whose name matches a private pattern. | 'not-checked' with 'source-not-accessible', nothing sent, and no registry host on the returned dependency. |
| A package from the public registry whose name matches a private pattern. | Withheld in the same way. |
| A package from an undeclared registry whose name matches a private pattern. | 'not-checked' with 'source-not-accessible' and no registry host, because declaring the host would not let it be looked up. |
| A local-path dependency whose name matches a private pattern. | 'in-repository'. |
| A pattern '@acme/*' and a name '@ACME/tools'; a pattern 'acme_*' and the PyPI name 'Acme.Core'. | Both withheld. |
| A host declared as a mirror, written in another case or with a port. | It matches without case, and the port must match. |
| A declared mirror host on a git-URL or tarball dependency. | Still 'not-checked' for its source; a declaration never makes those public. |
| A source reported as a mirror that the repository has not declared. | 'not-checked' with 'undeclared-proxy', keeping its host. |
| Another registry that gives no host. | 'not-checked' with 'source-not-accessible' and no host. |
| A package with no advisories and a version that can be ordered. | 'clean'. |
| A public package whose installed version cannot be ordered. | 'version-uncomparable'; the package is still looked up, so an advisory listing that exact version is named in the detail. |
| A withdrawn advisory. | Ignored. |
| An advisory with several ranges, a reintroduced version, a last_affected bound or a listed version outside any range. | Evaluated by the schema's rule: affected if listed or within any range. |
| The same package at several versions. | One query and one read per advisory; each version evaluated on its own. |
| No dependencies, or none that may be looked up. | Results as above and no request at all. |
| More than 100 public packages. | Several batches, one after another. |

**Invariants to preserve**

- The existing dependency audit is not edited; the new client is new code that no production path calls in this Story. [[c1]]
- Registry credentials are never read or sent, as the existing audit folder carries registry settings without them. [[c2]]
- An unreadable per-repository setting is never treated as empty, as the strict entry read reports it. [[c3]]
- Every other setting is validated, stored and shown as before. [[c3]]

## 8. Test strategy

**Test framework:** `node:test with node:assert/strict, run through npm test; the service is stood in for by an injected transport, and live tests are gated behind INSRC_LIVE_TESTS=1`

**Test levels**

- **unit** — Prove provenance, private patterns, evaluation, cancellation and failure handling case by case against a stand-in transport that records every request.
  - Subjects: `provenance: each source kind, declared and undeclared mirrors, unknown source values, same name from several sources, the registry host kept or left out of each not-checked result`, `private patterns: case and ecosystem name folding, '*' across separators, public registry and mirror alike, in-repository untouched`, `requests: only ecosystem and name of lookable packages, batches of at most 100, serial order, paging, one read per advisory`, `evaluation: listed versions, SEMVER and ECOSYSTEM ranges with introduced, fixed, last_affected and limit, withdrawn, naming rules per ecosystem, commit-only entries, uncomparable installed and event versions with matches named, severity`, `failures: no answer, retry, stop after no answer, statuses, redirect, unreadable and oversized bodies, result count mismatch, endless paging, unreadable advisory, throwing evaluation`, `cancellation before the first request, during one and before a retry`, `the settings: validation of both keys and the strict reader`
  - Fixtures: `a recording stand-in transport with scripted answers`, `advisory records written in the test files following the published schema`, `a controllable clock`, `temporary repo settings files`
- **integration** — Prove the default transport and the settings path against local stand-ins.
  - Subjects: `httpAdvisoryTransport against a local test server: redirect not followed, size limit, abort, request headers carry nothing about a repository`, `repo.settings.set and get write, refuse, read and clear both keys, and the shared catalogue holds both rows`
  - Fixtures: `a local HTTP server started by the test`, `the updated shared catalogue fixture`
- **live** — Confirm against the real service; gated behind INSRC_LIVE_TESTS=1 and reported as skipped otherwise.
  - Subjects: `querybatch lists advisories for a long-known vulnerable public package named without a version`, `reading one of those advisories yields a record the shape check accepts, and a known affected and a known fixed version are judged correctly`, `the time to read the advisories of a few hundred public packages, recorded`
  - Fixtures: `well-known public packages with long-known advisories, and a list of a few hundred popular public package names`
- **contract** — Compile-time proof of the sc8 shapes.
  - Subjects: `AdvisoryOutcome is a closed union, lookup takes an optional signal, the factory and transport shapes, and both settings keys are RepoConfigEntry keys`
  - Fixtures: `a file under src/workflow/language-coverage/__type-tests__ whose @ts-expect-error lines must each be a real error`

**Acceptance mapping**

| Criterion | Proving tests |
| :--- | :--- |
| `ac14` | `advisory-client.test.ts: from a mixed graph only public ecosystem and names appear in any request` |
| `ac15` | `advisory-client.test.ts: a private registry dependency is not-checked with source-not-accessible, never clean, and nothing about it is requested` |
| `ac16` | `advisory-client.test.ts: no answer, bad status, unreadable body and an unreadable advisory each give unavailable, never clean` |
| `ac17` | `advisory-evaluation.test.ts: the unit's comparer decides ranges, including a custom scheme`, `advisory-evaluation.test.ts: an uncomparable version is version-uncomparable with the reason` |
| `ac30` | `advisory-client.test.ts: git and tarball sources are not-checked with their reason and no request touches their location` |
| `ac31` | `advisory-client.test.ts: workspace and local-path sources are in-repository` |
| `ac32` | `advisory-client.test.ts: a private proxy is looked up when declared and not-checked with its host when not`, `provenance-settings.test.ts: a declared host is read back and an invalid one refused` |
| `ac33` | `advisory-client.test.ts: an undetermined source, and a source value outside the list, are not-checked and never requested` |
| `ac50` | `private-patterns.test.ts: a matching package from a declared mirror is not-checked with source-not-accessible, carries no registry host and is never requested` |

## 9. Migration

**State before:** The security review gets advisories by running each package manager's own audit through collectDependencyAdvisories in src/workflow/security-review/collect-dependency-advisories.ts; nothing asks a public advisory service directly, there is no notion of a declared mirror or a private name pattern, and the settings table has no such rows (s1 analyze bundles).

**State after:** The language-coverage module also holds the advisory client, its default transport, the provenance setting reader and the factory. The settings table has publicMirrors and privatePackagePatterns rows in the Review group, validated when set and when read. The existing audit is unchanged and nothing in a review calls the client yet.

**Zero downtime:** yes — **Data rewrite:** no

**Steps**

1. Add the sc8 types, the provenance and private-pattern rules and the client against a stand-in transport, with their tests; this needs the s1 module in place. — ↩ rollbackable
2. Add the two settings rows and entry fields, their validation and the strict reader, and update the shared catalogue fixture and row tests; this needs the Review group the stop-decision design adds. — ↩ rollbackable
3. Add the default transport with its local-server tests and the gated live tests, and record the measured advisory reading time. — ↩ rollbackable

**Backward compat:** The settings protocol gains two keys in the Review group and keeps its shape; existing entries need no change. The existing audit, its output and its settings are untouched.

## 10. Alternatives considered

### 10.1 a1: Ask the OSV service which advisories name a public package, read each, and match versions locally — **CHOSEN**

Only ecosystem and name of public packages are sent in batches; every listed advisory is read and its versions and ranges are evaluated with the language's comparer.

The client first judges every dependency from its source, the repository's declared mirrors and its private name patterns. The distinct packages that may be sent go to the service in batches of at most 100, one request at a time, without versions, following page tokens; each listed advisory is read once, and each installed version is decided from the advisory's listed versions and ranges using the language's comparer. Anything that cannot be fetched, read or compared makes the dependencies it concerns unavailable or uncomparable, never clean. Mirrors and patterns are two rows of the Review settings group, read together and strictly.

### 10.2 a2: Send name and version and let the service decide which advisories apply

Each public coordinate is queried with its version and every returned advisory is taken as a match.

The client sends the distinct public coordinates with their versions in batches, takes the returned advisory ids as the matches, and reads each advisory only for its severity and range text. No version is compared locally. Provenance rules, private patterns, unavailability and settings are as in the first shape.

**Rejected because:** A version the service cannot order can return nothing and read as clean, violating ac17, k2 and k15, and installed versions would leave the machine.

### 10.3 a3: Download each ecosystem's advisory dump and match entirely offline

No dependency name leaves the machine: the client downloads and caches whole advisory archives and matches against them.

For each ecosystem present, the client downloads the service's full advisory archive, caches it with its date and evaluates the installed packages locally with the language's comparer. Provenance rules, private patterns and settings are as in the first shape, deciding only which dependencies are evaluated.

**Rejected because:** It is not the online lookup the HLD specifies and adds a cache that can report clean from stale data, so it is only partial on ac16, sc8 and k2.

## 11. References

- **[[c1]]** `code` `src/workflow/security-review/collect-dependency-advisories.ts:664` — "export async function collectDependencyAdvisories(repoPath: string, targets: ReviewTargets): Promise<SecurityAdvisoryEvidence> {"
- **[[c2]]** `code` `src/workflow/security-review/npmrc-registry.ts:20` — "export function isRegistrySettingName(name: string): boolean {"
- **[[c3]]** `code` `src/workflow/config/repo-config-store.ts:109` — "export function readRepoEntry(repoPath: string, configPath: string = repoConfigPath()): ReadResult {"
- **[[c4]]** `doc` `https://google.github.io/osv.dev/post-v1-querybatch/`
- **[[c5]]** `code` `src/daemon/tools/builtins/http/index.ts:13` — "import { fetch as undiciFetch, FormData, WebSocket } from 'undici';"
- **[[c6]]** `prior-artifact` `.insrc/artifacts/HLD-e2b0c8b9b30b6a93.json`
- **[[c7]]** `prior-artifact` `.insrc/artifacts/DEF-e2b0c8b9b30b6a93.json`
- **[[c8]]** `doc` `docs/plans/language-coverage-decisions.md:62` — "14. **Private name patterns.** Each repository may list name patterns (for example"

## Citations

- **[[c1]]** `code` `src/workflow/security-review/collect-dependency-advisories.ts:664` — "export async function collectDependencyAdvisories(repoPath: string, targets: ReviewTargets): Promise<SecurityAdvisoryEvidence> {"
- **[[c2]]** `code` `src/workflow/security-review/npmrc-registry.ts:20` — "export function isRegistrySettingName(name: string): boolean {"
- **[[c3]]** `code` `src/workflow/config/repo-config-store.ts:109` — "export function readRepoEntry(repoPath: string, configPath: string = repoConfigPath()): ReadResult {"
- **[[c4]]** `doc` `https://google.github.io/osv.dev/post-v1-querybatch/`
- **[[c5]]** `code` `src/daemon/tools/builtins/http/index.ts:13` — "import { fetch as undiciFetch, FormData, WebSocket } from 'undici';"
- **[[c6]]** `prior-artifact` `.insrc/artifacts/HLD-e2b0c8b9b30b6a93.json`
- **[[c7]]** `prior-artifact` `.insrc/artifacts/DEF-e2b0c8b9b30b6a93.json`
- **[[c8]]** `doc` `docs/plans/language-coverage-decisions.md:62` — "14. **Private name patterns.** Each repository may list name patterns (for example"
