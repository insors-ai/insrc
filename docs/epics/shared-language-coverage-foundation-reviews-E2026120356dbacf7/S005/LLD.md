<!-- insrc:artifact LLD-56dbacf7c5b20de4-s5 -->

# LLD: STORY-56dbacf7c5b20de4-s5 — Look up advisories for public packages only

## Summary

**Epic:** `shared-language-coverage-foundation-reviews`
**HLD base run:** `wf-1796365658678-tibrqm`
**HLD effective hash:** `a299926f9605...`

This Story builds the advisory lookup. It sends only the names of packages that come from public registries, or from a host the repository declares to be a public mirror, to the public OSV advisory service, and decides on this machine which installed versions are affected. Every dependency gets exactly one answer, and anything that could not be looked up or compared is never reported as clean. Nothing in a review calls it yet.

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
**Owns:** `sc8` (Advisory client and mirror declarations)
**Consumes:** `sc1` (LanguageUnit contract), `sc2` (Coverage ledger vocabulary), `sc3` (Coordinate, provenance, graph and version model)

**Adjacent scope (owned by other stories — do NOT implement here):**
- `s1`: The descriptor schema and its checker, the registry's storage and refusal messages, the schema-version rule, the default tooling session provider that refuses everything, the named version schemes behind VersionComparers, the contents and versioning of the marker catalogue, and the draft Gradle and Go units used in tests to check the schema before it is frozen. — owns `sc1`, `sc2`, `sc3`, `sc4`
- `s2`: How the walk visits the repository (skip directory names, links not followed, depth bound, unreadable folders recorded), how claims are attributed, how a hook is guarded and abandoned at its declared time limit and its session closed, how a changed checkout is recorded as a failure, how files read are tracked, and the sort that makes registration order irrelevant. — owns `sc5`
- `s3`: The rules that put each entry under exactly one heading, heading wording, the explicit all-audited line and the rendered text. It reads only the ledger. — owns `sc6`
- `s4`: The definition of which causes stop and which are limits, the wording of what is missing, how the required-coverage setting is stored in the repository's entry, validated and read, and the refusal to treat an unreadable setting as empty. It only decides: it calls no gatherer or service and is wired into no review. — owns `sc7`
- `s6`: The permission setting and its default, the isolated runner behind a session (private workspace, read-only checkout, environment), the check that the checkout is unchanged on close, and the guidance that tells the user how to enable permission. — owns `sc9`
- `s7`: How the build gate, the package tool and the analyzer are switched to the contents query for described languages while keeping their present paths for npm, pip-family and cargo until each is migrated, characterization tests that pin those paths, and tests that show the contents query and gathering give the same claims for a described language. — owns `sc10`
- `s9`: The order of the audit; how each advisory outcome becomes a ledger entry; how the content identity is computed with the existing content-identity function before and after the audit and over which files; changing the review rounds and report to take a complete audit where they take the previous collector's evidence today (identity re-verification and receipt identity, matched advisories as findings, the coverage section and limits where the unverified list is); the stopped response of the security review step; removing the handler's call to the previous collector, with no flag. The previous collector and its helpers are left in the repository unused by the review, for the TypeScript, Python and Rust epics to reuse or delete. — owns `sc11`
- `s8`: The case list and fixture layout, how a missing real tool makes a case skipped, the rule that a language is not declared complete from skipped cases alone, and the report language epics attach to their approvals. — owns `sc12`

## 3. Contract details

**Surface level:** internal-shared

### 3.1 `AdvisoryClient.lookup`

```typescript
lookup(unit: LanguageUnit, dependencies: readonly ResolvedDependency[], mirrors: readonly MirrorDeclaration[]): Promise<readonly AdvisoryResult[]>
```

**Parameters:**
- `unit: LanguageUnit` — The language whose version ordering decides what is affected.
- `dependencies: readonly ResolvedDependency[]` — The resolved dependencies of one language.
- `mirrors: readonly MirrorDeclaration[]` — The hosts the repository declares to be public mirrors.

**Returns:** `Promise<readonly AdvisoryResult[]>` — One result per dependency, in the order given.

**Errors:**
- `none thrown` when Every failure of the service, of its answers or of a comparison is an outcome of kind 'unavailable' or 'version-uncomparable'.

**Postconditions:**
- Only dependencies from a public registry, or from a declared mirror host, cause anything to be sent, and what is sent is the ecosystem and name of each distinct package.
- Local-path and workspace dependencies are 'in-repository'; git-URL, tarball and undetermined sources are 'not-checked' with that reason; another registry not declared a mirror is 'not-checked' with 'source-not-accessible'; a source a unit reports as a mirror that the repository has not declared is 'not-checked' with 'undeclared-proxy'.
- Nothing is fetched from a dependency's own source.
- A dependency is 'clean' only when its installed version can be ordered and every advisory the service lists for its package was read and found not to affect it.
- When several apply, the outcome is 'unavailable' before 'version-uncomparable' before 'matched' before 'clean', and the detail of the first two names any advisory already found to match.
- Requests are made one at a time, with at most 100 packages in a batch.

### 3.2 `MirrorDeclarationReader.read`

```typescript
read(repoPath: string): readonly MirrorDeclaration[] | SettingUnreadable
```

**Parameters:**
- `repoPath: string` — The registered repository's path, as the key of its entry.

**Returns:** `readonly MirrorDeclaration[] | SettingUnreadable` — One declaration per declared host; an empty list when the file, entry or key is absent; the unreadable marker otherwise.

**Postconditions:**
- A file or value that cannot be read, or a value holding an invalid host, gives the unreadable marker, never an empty list.
- Hosts are lower-cased.

### 3.3 `validateRepoSetting`

```typescript
validateRepoSetting(key: string, value: unknown, table?: readonly RepoFieldDef[]): RepoSettingCheck
```

**Parameters:**
- `key: string` — 'publicMirrors' gains its own rule.
- `value: unknown` — The raw value received over the daemon protocol, unknown until checked here; null clears the key.
- `table: readonly RepoFieldDef[]` _(optional)_ — The row table, as today.

**Returns:** `RepoSettingCheck` — Accepted, or refused with 'invalid-value' naming the host and the rule.

**Postconditions:**
- A publicMirrors value is hosts separated by semicolons, each a host name of letters, digits, dots and hyphens with an optional port, with no scheme, path or credentials, and at least one host.
- Every other key is checked as today.

## 4. Data model changes

### 4.1 `AdvisoryMatch, AdvisoryOutcome, AdvisoryResult, MirrorDeclaration, MirrorDeclarationReader, AdvisoryClient` — new

The sc8 types exactly as sketched, in the language-coverage module. The client is constructed with the HTTP function, the version comparers and a clock, so tests can stand in for the service; the service address is fixed in the code and no setting or environment variable changes it.

**Call sites:**
- `src/workflow/security-review/collect-dependency-advisories.ts:40-70`
- `src/daemon/tools/builtins/http/index.ts:13`

### 4.2 `provenance rule` — new

A mirror declaration applies only to the sources 'other-registry' and 'declared-mirror', by comparing registryHost without case with a declared host. A hook reports 'declared-mirror' when the project's own files put a host in place of the public registry, and 'other-registry' for any other registry. Any source value outside the sc3 list is treated as undetermined. The same name and version can appear from different sources; each dependency is judged by its own source.

**Call sites:**
- `src/workflow/security-review/npmrc-registry.ts:20-60`

### 4.3 `lookup protocol` — new

Distinct packages go to POST /v1/querybatch of https://api.osv.dev, without versions, in serial batches of at most 100, following each query's next_page_token for at most 20 pages. Each listed advisory is read once per lookup from GET /v1/vulns/{id}. Every request has 60 seconds in all, including one retry after no answer, status 429 or a server error; redirects are refused; an answer over 32 MiB or not of the documented shape is unreadable. Once a request ends with no answer at all after its retry, no further request is sent in that lookup and what remains is unavailable. Requests carry a generic client name and nothing about the repository, and logs record counts only.

**Call sites:**
- `https://google.github.io/osv.dev/post-v1-querybatch/`
- `https://google.github.io/osv.dev/get-v1-vulns/`

### 4.4 `advisory evaluation` — new

A withdrawn advisory is ignored. The coordinate's ecosystem must be the service's ecosystem name. An affected entry applies when its ecosystem is that name and its package name matches: by PEP 503 normalisation for PyPI, without case for NuGet, without case and with '-' and '_' equal for crates.io, exactly otherwise; a Maven entry naming the central repository counts as Maven. A version is affected when it is listed or lies in a SEMVER or ECOSYSTEM range, with events ordered by the unit's comparer, introduced '0' first and a limit of '*' unbounded. An installed version the comparer cannot order, a comparison that is needed and cannot be made, and an entry stating only commit ranges that does not list the version give 'version-uncomparable'. An advisory that names no entry for the package is unreadable. Severity is the database's own severity text when present, else the first score, else 'unknown'.

**Call sites:**
- `src/workflow/security-review/collect-dependency-advisories.ts:130-160`
- `https://ossf.github.io/osv-schema/`

### 4.5 `RepoConfigEntry.publicMirrors and its settings row` — field-add

An optional string on the repository's entry holding hosts separated by semicolons, with a local string row in the Review settings group that the stop-decision design adds. The row's description says that every package resolved from a declared host is named to the public advisory service, so only a host serving nothing but copies of public packages should be declared.

**Call sites:**
- `src/config/repo-fields.ts:42-108`
- `src/workflow/config/repo-config-store.ts:84-118`

## 5. Diagrams

- [Sequence diagram](./sequence-diagram.html)

## 6. Interaction with shared contracts

| Contract | Role | How |
| :--- | :--- | :--- |
| `sc8` | implements | Implements AdvisoryClient and MirrorDeclarationReader, the publicMirrors setting and its validation. |
| `sc1` | consumes | Takes the unit for its version ordering and returns SettingUnreadable for an unreadable mirror setting. |
| `sc2` | consumes | Uses the NotCheckedReason values; it writes no ledger entry. |
| `sc3` | consumes | Orders versions through VersionComparers. It relies on two readings the s1 design must state: Coordinate.ecosystem carries the advisory service's ecosystem name, and a hook uses 'declared-mirror' only for a host the project's own files put in place of the public registry. |

## 7. Error paths

**Error cases**

- **The service does not answer: the connection fails or no response arrives within the request's time limit.** (recoverable)
  - Detection: The request is bounded by an abort signal and its rejection is caught; the one retry is spent within the same limit.
  - Response: Every dependency waiting on that request is 'unavailable' with the reason, no further request is sent in the lookup, and the rest are 'unavailable' too.
  - User impact: An outage ends quickly with the affected packages named, never as clean.
- **The service answers with status 429, a server error or another unexpected status, or redirects.** (recoverable)
  - Detection: The response status is checked before the body is read, and redirects are refused by the request.
  - Response: 429 and server errors are retried once within the limit; anything still not a success makes the dependencies of that request 'unavailable' with the status.
  - User impact: A throttled or broken service is visible and the lookup can be run again.
- **An answer is not readable: not JSON, not the documented shape, larger than the size limit, or a batch answer whose results do not match the queries sent.** (recoverable)
  - Detection: The body's size is counted while it is read, it is parsed inside a guard, and each field used is checked, including that there is exactly one result per query.
  - Response: The dependencies the answer concerns are 'unavailable' naming what was wrong.
  - User impact: A malformed answer cannot turn into a clean result.
- **Paging does not end.** (recoverable)
  - Detection: Pages followed for one query are counted against the limit of 20.
  - Response: That package's dependencies are 'unavailable'.
  - User impact: A faulty or hostile answer cannot loop the review.
- **One advisory cannot be read, or names no entry for the package it was listed for.** (recoverable)
  - Detection: Its fetch or shape check fails, or no affected entry matches the package by the naming rule.
  - Response: Every dependency of that package is 'unavailable' naming the advisory and any advisory already found to match.
  - User impact: A package is never called clean while an advisory about it is unread.
- **A version cannot be ordered: the installed one, or an event value needed to decide a range, or the advisory states only commit ranges.** (recoverable)
  - Detection: The installed version is first compared with itself, and every comparison used in a range is checked for 'uncomparable'; the range types of each entry are inspected.
  - Response: The dependency is 'version-uncomparable' with the value or advisory named.
  - User impact: The review stops and says which version could not be judged.
- **The unit's comparer, or an unexpected fault in evaluation, throws.** (recoverable)
  - Detection: Evaluation of each dependency runs inside a guard; the comparer itself never throws.
  - Response: That dependency is 'unavailable' with the message; the others are evaluated.
  - User impact: One bad record cannot lose every result.
- **The mirror setting cannot be read or holds an invalid host.** (recoverable)
  - Detection: readRepoEntry's failure, the value's type and the host rule are checked in turn.
  - Response: read gives the unreadable marker with the reason; setting an invalid value is refused by validateRepoSetting.
  - User impact: No lookup can proceed on a guessed set of mirrors.

**Edge cases**

| Input | Expected |
| :--- | :--- |
| A graph with public, private, git, tarball, local-path, workspace and undetermined dependencies. | Only the public packages are named in requests; each other dependency gets its own outcome and nothing is fetched for it. |
| A private registry package with the same name as a public package. | It is 'not-checked' and does not cause its name to be sent; a separate dependency of that name from the public registry is looked up on its own. |
| A host declared as a mirror, written in another case or with a port. | It matches without case, and the port must match. |
| A declared mirror host on a git-URL or tarball dependency. | Still 'not-checked' for its source; a declaration never makes those public. |
| A source reported as a mirror that the repository has not declared. | 'not-checked' with 'undeclared-proxy'. |
| A package with no advisories and a version that can be ordered. | 'clean'. |
| A package with no advisories and a version that cannot be ordered. | 'version-uncomparable', and the package is not sent. |
| A withdrawn advisory. | Ignored. |
| An advisory with several ranges, a reintroduced version, a last_affected bound or a listed version outside any range. | Evaluated by the schema's rule: affected if listed or within any range. |
| A PyPI, NuGet or crates.io name written differently from the advisory's. | Matched by that ecosystem's naming rule. |
| The same package at several versions. | One query and one read per advisory; each version evaluated on its own. |
| No dependencies, or none that may be looked up. | Results as above and no request at all. |
| More than 100 public packages. | Several batches, one after another. |

**Invariants to preserve**

- A package that was not actually checked is never reported as clean, as the current mapping of pip-audit output already holds. [[c1]]
- A version that cannot be evaluated is never silently treated as either a match or not, as the current range check answers 'unknown'. [[c2]]
- A form of a project's registry settings that cannot be decoded is never treated as unrelated. [[c3]]
- An unreadable per-repository setting is never treated as empty. [[c4]]

## 8. Test strategy

**Test framework:** `node:test with node:assert/strict, run through npm test; the service is stood in for by an injected HTTP function, and live tests are gated behind INSRC_LIVE_TESTS=1`

**Test levels**

- **unit** — Prove provenance, evaluation and failure handling case by case against a stand-in service that records every request.
  - Subjects: `provenance: each source kind, declared and undeclared mirrors, unknown source values, same name from several sources`, `requests: only ecosystem and name of lookable packages, batches of at most 100, serial order, paging, one read per advisory`, `evaluation: listed versions, SEMVER and ECOSYSTEM ranges with introduced, fixed, last_affected and limit, withdrawn, naming rules per ecosystem, commit-only entries, uncomparable installed and event versions, severity`, `failures: no answer, retry, stop after no answer, statuses, redirect, unreadable and oversized bodies, result count mismatch, endless paging, unreadable advisory, throwing evaluation`, `the mirror setting: validation and the strict reader`
  - Fixtures: `a recording stand-in for the HTTP function with scripted answers`, `advisory records written in the test files following the published schema`, `a controllable clock`, `temporary repo-config.json files`
- **live** — Confirm against the real service what the documentation does not state outright; gated behind INSRC_LIVE_TESTS=1 and reported as skipped otherwise.
  - Subjects: `querybatch accepts packages named without a version and lists advisories for a long-known vulnerable public package`, `reading one of those advisories yields a record the shape check accepts, and a known affected and a known fixed version are judged correctly`
  - Fixtures: `a long-known vulnerable public package and its affected and fixed versions`
- **contract** — Compile-time proof of the sc8 shapes and the shared settings catalogue agreeing with the row table.
  - Subjects: `AdvisoryOutcome is a closed union and publicMirrors is a RepoConfigEntry key`, `the shared catalogue fixture equals the row table`
  - Fixtures: `a file under src/workflow/language-coverage/__type-tests__`, `the updated repo-fields-catalog.json`

**Acceptance mapping**

| Criterion | Proving tests |
| :--- | :--- |
| `ac14` | `advisory-client.test.ts: from a mixed graph only public ecosystem and names appear in any request` |
| `ac15` | `advisory-client.test.ts: a private registry dependency is not-checked with source-not-accessible, never clean, and nothing about it is requested` |
| `ac16` | `advisory-client.test.ts: no answer, bad status, unreadable body and an unreadable advisory each give unavailable, never clean` |
| `ac17` | `advisory-evaluation.test.ts: the unit's comparer decides ranges, including a custom scheme`, `advisory-evaluation.test.ts: an uncomparable version is version-uncomparable with the reason` |
| `ac30` | `advisory-client.test.ts: git and tarball sources are not-checked with their reason and no request touches their location` |
| `ac31` | `advisory-client.test.ts: workspace and local-path sources are in-repository` |
| `ac32` | `advisory-client.test.ts: a private proxy is looked up when declared and not-checked when not`, `public-mirrors.test.ts: a declared host is read back and an invalid one refused` |
| `ac33` | `advisory-client.test.ts: an undetermined source, and a source value outside the list, are not-checked and never requested` |

## 9. Migration

**State before:** Advisories come from each package manager's own audit tool, run from a private folder, with results mapped into match records and anything not actually checked recorded as unresolved; no client for an online advisory service exists, and no repository setting declares public mirrors (s1 analyze bundles).

**State after:** The language-coverage module holds an advisory client that names only public packages to the OSV service and judges versions locally with the language's ordering, and a strictly read publicMirrors setting in the Review settings group. The existing audit is unchanged and no review calls the new client yet.

**Zero downtime:** yes — **Data rewrite:** no

**Steps**

1. Add the sc8 types, the provenance rule and the advisory evaluation with their tests; this needs the s1 types and version ordering in place. — ↩ rollbackable
2. Add the lookup protocol with its failure handling against a stand-in service, and the gated live test; run the live test once and, if the batch endpoint refuses packages without a version, return to this design before building further. — ↩ rollbackable
3. Add the optional publicMirrors key, its validation, strict reader and settings row, and update the shared catalogue fixture and client contract tests; this needs the Review settings group. — ↩ rollbackable

**Backward compat:** The setting is additive and absent by default and no existing audit behaviour changes. The settings catalogue gains one row. Nothing is sent to any service until a later Story wires the client into a review.

## 10. Alternatives considered

### 10.1 a1: Ask the OSV service which advisories name a package, read each, and match versions locally — **CHOSEN**

Only ecosystem and name of public packages are sent in batches; every returned advisory is fetched and its listed versions and ranges are evaluated with the language's comparer.

The client sends the distinct public packages in batches of at most 100, one request at a time, without versions, follows any page tokens, fetches each returned advisory once, and decides for each installed version from the advisory's listed versions and ranges using the unit's comparer. Anything that cannot be fetched, read or compared makes the dependencies it concerns unavailable or uncomparable, never clean. Mirror declarations are a settings row read strictly.

### 10.2 a2: Send name and version and let the service decide which advisories apply

Each public coordinate is queried with its version and every returned advisory is taken as a match.

The client sends the distinct public coordinates with their versions in batches, takes the returned advisory ids as the matches, and fetches each advisory only for its severity and range text. No version is compared locally. Provenance rules, unavailability and mirror declarations are as in the first shape.

**Rejected because:** A version the service cannot order returns nothing and reads as clean, which violates ac17, k2 and k15.

### 10.3 a3: Download each ecosystem's advisory dump and match entirely offline

No dependency name leaves the machine: the client downloads and caches whole advisory archives and matches against them.

For each ecosystem present, the client downloads the service's full advisory archive, caches it with its date, and evaluates the installed packages against it locally with the unit's comparer. Provenance rules and mirror declarations are as in the first shape, deciding only which dependencies are evaluated.

**Rejected because:** It is not the online lookup the HLD specifies and adds a cache that can report clean from stale data.

## 11. References

- **[[c1]]** `code` `src/workflow/security-review/collect-dependency-advisories.ts:183` — "if (!Array.isArray(dep.vulns)) { unresolvedCoordinates.push(coordinate); continue; }"
- **[[c2]]** `code` `src/workflow/security-review/collect-dependency-advisories.ts:145` — "function evaluateSemverRange(version: string, range: string): 'in' | 'out' | 'unknown' {"
- **[[c3]]** `code` `src/workflow/security-review/npmrc-registry.ts:57` — "const REFUSED_FORM = '(a section header or a quoted name that cannot be read: the file is not carried over)';"
- **[[c4]]** `code` `src/workflow/config/repo-config-store.ts:109` — "export function readRepoEntry(repoPath: string, configPath: string = repoConfigPath()): ReadResult {"
- **[[c5]]** `doc` `https://ossf.github.io/osv-schema/` — "A version is considered affected if it lies within any one of the ranges or is listed in the versions list."
- **[[c6]]** `doc` `https://google.github.io/osv.dev/post-v1-querybatch/` — "Returns vulnerability ids and modified field only."
- **[[c7]]** `prior-artifact` `.insrc/artifacts/HLD-56dbacf7c5b20de4.json`
- **[[c8]]** `prior-artifact` `.insrc/artifacts/DEF-56dbacf7c5b20de4.json`

## 12. Open questions

- Unconfirmed service behaviour: the batch endpoint's documentation does not say outright that a package may be named without a version. The gated live test checks it first; if it is refused, this design has to be revised.
- Reason for a private proxy: a hook cannot know whether another registry is a mirror, so an undeclared one is normally reported 'source not accessible'; 'undeclared proxy' is used only where the project's own files put the host in place of the public registry. Confirm.
- s1 design change needed: sc3 must say that Coordinate.ecosystem carries the advisory service's ecosystem name, and what 'declared-mirror' and 'other-registry' mean.
- Declaring a mirror is by host: if that host also serves private packages, their names are sent to the public service. Confirm that a declaration by host, with that warning, is acceptable.
- Obligations on later designs: the audit must stop without looking anything up when the mirror setting is unreadable; the shared suite must check that a language marks a dependency public only when that is proven; and the cost of reading each advisory one at a time has to be measured.
