<!-- insrc:artifact LLD-e2b0c8b9b30b6a93-s3 -->

# LLD: STORY-e2b0c8b9b30b6a93-s3 — Reviews say what was and was not covered

## Summary

**Epic:** `shared-language-coverage-foundation-reviews`
**HLD base run:** `wf-1796377855989-yy439x`
**HLD effective hash:** `e32310a47b37...`
**Tracker:** [insors-ai/insrc#509](https://github.com/insors-ai/insrc/issues/509)

This Story builds the coverage section a review shows: every project, dependency, unrecognised ecosystem and left-out folder or link under exactly one heading, each thing not audited with why and what would resolve it, a count of unchecked packages for each registry the repository has not declared, and a plain statement when every ecosystem found was audited. It reads only the coverage ledger. Nothing in a review shows it yet.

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

## 1. Epic impact analysis

**Does not apply**: No Story of this Epic is built.

## 2. HLD context

> See **HLD-e2b0c8b9b30b6a93** § 2. Framework summary

**Rollout phase:** Phase B — gathering, report and stop rule
**Owns:** `sc6` (Coverage report)
**Consumes:** `sc2` (Coverage ledger vocabulary)

**Adjacent scope (owned by other stories — do NOT implement here):**
- `s1`: The description schema and its checker, the registry's storage and refusal messages, the shipped list of units, the schema-version rule, the default tooling provider that refuses everything, the semver, Go module and custom orderings, the contents and versioning of the marker catalogue, and the draft Gradle and Go units used in tests. — owns `sc1`, `sc2`, `sc3`, `sc4`
- `s2`: How the walk visits a root, how the .gitignore and committed-file rules and the link rules are applied and recorded, how claims are attributed and source files left out of the unclaimed list, how a hook is guarded, abandoned and cancelled, and whether the indexer's existing file filter can be reused for the ignore rule without its extra sources and exclusions. — owns `sc5`
- `s4`: Which causes stop and which are limits, the wording of what is missing, how the required-coverage setting is stored, validated and read, and the Review settings group with its rows in the terminal interface, the VS Code panel and the JetBrains section. — owns `sc7`
- `s5`: The advisory service and batching, the provenance-to-outcome rules including private name patterns and how an undeclared registry is explained, how the mirror and pattern settings are stored and read, matching a version against a range with the unit's comparer, retry, timeout and cancellation. — owns `sc8`
- `s6`: The permission setting and its default, the private copy and its record of copied bytes, the Linux sandbox, the macOS sandbox, the Windows Subsystem for Linux 2 protections, the hiding of home folders, other disks and shares, the recorded list of proven platforms, cancellation and the guidance for enabling permission. — owns `sc9`
- `s7`: How the build gate, the package tool and the analyzer are switched to the contents query for described languages while keeping their present paths for npm, pip-family and cargo, and the tests that pin those paths. — owns `sc10`
- `s10`: How the commit's objects are written without a checkout, how links, submodules and large-file pointers are materialised or recorded as unavailable, how the named files are checked and copied, how left-out content is listed, where the folder lives and how abandoned ones are removed; changing the review rounds and report to run on the snapshot, state its scope and take receipt identity from it; the translation of the analyze tools' paths in the read-only session and the confirmation of findings against snapshot files; keeping the freshness pause for the named files; and removing the live-checkout identity re-verification from the rounds. — owns `sc13`
- `s9`: The order of the audit; how each advisory outcome and each left-out path becomes a ledger entry; changing the review rounds and report to take a complete audit where they take the previous collector's evidence; the stopped response and its record; cancellation through the step; and removing the handler's call to the previous collector, with no flag. The previous collector stays in the repository unused by the review. — owns `sc11`
- `s8`: The case list and fixture layout with its required cases, how a missing tool or service makes a case skipped, the rule that completeness needs every case passed, the stand-in advisory transport, and the report language epics attach to their approvals. — owns `sc12`

## 3. Contract details

**Surface level:** internal-shared

### 3.1 `CoverageReporterFactory.create`

```typescript
create(): CoverageReporter
```

**Returns:** `CoverageReporter` — A reporter that holds no state between calls.

**Postconditions:**
- Two reporters give the same answers for the same input.

### 3.2 `CoverageReporter.build`

```typescript
build(ledger: CoverageLedger): CoverageSection
```

**Parameters:**
- `ledger: CoverageLedger` — Every coverage outcome of one audit.

**Returns:** `CoverageSection` — Non-empty groups in the order failed, refused, unavailable, not-recognised, recognised-not-audited, not-checked, in-repository, audited; the tally per undeclared registry host; the sorted unclaimed files without repeats; and allAudited.

**Preconditions:**
- A not-checked entry for a package carries one of the package reasons, and carries a registry host only when the repository has not declared that registry, so that declaring it would let the package be checked.

**Postconditions:**
- Entries with the same languageId, path and subject appear in exactly one group: the earliest group in the order that any of their states names.
- Every distinct entry whose state is neither audited nor in-repository appears in the section with its own state and cause.
- An audited or in-repository entry is left out when the same languageId, path and subject has an entry that was not audited; in-repository is kept over audited.
- Identical entries appear once.
- A left-out part is an entry that is not-checked with cause declared-limit and whose not-checked reason is 'ignored' or absent. allAudited is true only when at least one entry is not a left-out part and every entry that is not a left-out part is audited or in-repository.
- registries has one item per host, compared without case and sorted, for not-checked entries that carry a registry host and the reason 'source-not-accessible' or 'undeclared-proxy'; notChecked counts the distinct packages for that host, and howToDeclare says to declare the host as a mirror of the public registry in the repository's Review settings, only if it is one.
- The ledger is not changed, and the same entries in any order give the same section.

### 3.3 `CoverageReporter.render`

```typescript
render(section: CoverageSection): string
```

**Parameters:**
- `section: CoverageSection` — A built section.

**Returns:** `string` — Markdown headed 'Coverage': a status sentence, one part per non-empty group, a part for undeclared registries when there are any and a part for unclaimed files when there are any.

**Postconditions:**
- The text is never empty. With allAudited it states that every ecosystem and dependency found was audited or is part of the repository, and how many parts were left out when there are any. Without any entry that is not a left-out part it states that no ecosystem or dependency was found to audit. Otherwise it states that not everything was audited and counts each group.
- Every entry that was not audited, every left-out folder and link among them, is written individually with its path, subject, reason, detail and what would resolve it, and its own state when it differs from the heading.
- Audited and in-repository entries are written as one line per language and directory with a count.
- Each undeclared registry host is written with its count and how to declare it.
- Every value taken from the ledger is made safe by the rule of plainText.
- At most 200 unclaimed paths are written, with the total and the number left out stated, preceded by counts for the ten most common file extensions.

### 3.4 `CoverageReporter.plainText`

```typescript
plainText(value: string): string
```

**Parameters:**
- `value: string` — Text from a repository, a tool or a service that a report is about to show.

**Returns:** `string` — The value as one line of inert markdown.

**Postconditions:**
- Line breaks, control characters and text-direction control characters become spaces.
- Characters that could form markdown or HTML are escaped, so the result renders as the value's own characters and forms no heading, table cell, link, emphasis or element.
- A value longer than 500 characters is cut there and marked as shortened.
- The same value always gives the same result.

## 4. Data model changes

### 4.1 `CoverageHeading, RegistryTally, CoverageSection, CoverageReporter, CoverageReporterFactory` — new

The sc6 types exactly as sketched, in the language-coverage module, with the factory exported as coverageReporterFactory. A group's entries are the ledger's own entry values, so a group may hold an entry whose state is later in the order than the heading.

**Call sites:**
- `src/workflow/security-review/run-security-review.ts:120-165`

### 4.2 `heading and reason wording` — new

Headings: Failed; Refused; Unavailable; Not recognised; Recognised but not audited; Not checked; In the repository; Audited. Each cause has one fixed phrase: no language recognises this ecosystem; recognised but not audited; the dependency graph was not established; the language handling failed; part of the repository was not walked; project tooling was refused; the advisory lookup was unavailable; the version could not be compared; a declared limit. The six not-checked reasons read: source not accessible; git URL, never fetched; tarball URL, never fetched; proxy not declared a mirror; source could not be determined; ignored by .gitignore.

**Call sites:**
- `src/workflow/security-review/run-security-review.ts:120-165`

### 4.3 `rendered layout` — new

The shape of the rendered section.

```
## Coverage

Not everything was audited: 1 failed, 1 not recognised, 2 not checked, 2 audited.

### Failed (1)
- `web` — `npm` (language `typescript`)
  - Reason: the language handling failed — <detail>
  - To resolve: <toResolve>

### Not recognised (1)
- `tools/Gemfile` — `bundler`
  - Reason: no language recognises this ecosystem — <detail>
  - To resolve: <toResolve>

### Not checked (2)
- `.` — `npm:@acme/internal@1.2.0` (language `typescript`)
  - Reason: source not accessible — <detail>
  - To resolve: <toResolve>
- `dist` — `directory`
  - Reason: ignored by .gitignore — <detail>
  - To resolve: <toResolve>

### Audited (2)
- `.` (language `typescript`): 2 entries

### Registries not declared
- `npm.acme.example`: 1 package not checked. <howToDeclare>

### Files no language claims (240)
By extension: .md 120, .json 80, .yml 40.
- `README.md`
- ... 200 shown, 40 more not listed here
```

**Call sites:**
- `src/workflow/security-review/run-security-review.ts:120-165`

### 4.4 `safe values in markdown (internal)` — new

Paths, subjects, language ids and hosts are written as code spans after line breaks, control and direction characters are removed and backticks replaced; detail and remedy text goes through plainText. Both apply the 500-character cut.

**Call sites:**
- `src/workflow/artifacts/lld.ts:482`
- `src/workflow/artifacts/hld.ts:243`

## 5. Interaction with shared contracts

| Contract | Role | How |
| :--- | :--- | :--- |
| `sc6` | implements | Implements CoverageReporter and its factory with the grouping, tally, wording, rendering and escaping rules above. |
| `sc2` | consumes | Reads entries and unclaimed files only. It relies on the sc2 subject convention to group, and on writers setting a registry host only for a registry that is not declared. |

## 6. Error paths

**Error cases**

- **The ledger contradicts itself: one subject is recorded both as audited and as not audited.** (recoverable)
  - Detection: build gathers entries by languageId, path and subject and compares the states within each set.
  - Response: The subject is shown under the earliest heading its states name, with every entry that was not audited, and the audited claim is left out; allAudited is false unless everything that remains is a left-out part.
  - User impact: A reader is never told something was audited when the same record says it was not.
- **Several entries for one subject carry different gaps, such as an unavailable lookup and a version that cannot be compared.** (recoverable)
  - Detection: The set for the subject holds more than one distinct entry that was not audited.
  - Response: All of them are written together under one heading, each with its own reason and remedy.
  - User impact: No cause is hidden behind another.
- **A path, subject, host, detail or remedy from a hostile repository or service contains markdown, HTML, backticks, line breaks or text-direction characters.** (recoverable)
  - Detection: Every value is passed through the same neutralising step before it is written, whatever it contains.
  - Response: Backticks are replaced inside code spans, markdown and HTML characters are escaped in text, and line breaks, control and direction characters become spaces.
  - User impact: Repository content cannot forge a heading, a clean statement or a link, or visually reorder a line, in the report.
- **A value is extremely long, such as a tool's whole output placed in a detail.** (recoverable)
  - Detection: Its length is compared with the 500-character limit before writing.
  - Response: It is cut at the limit and marked as shortened; the section object keeps the full value.
  - User impact: One entry cannot swamp the report.
- **A not-checked entry carries a registry host but a reason that declaring a mirror would not change, such as a git URL.** (recoverable)
  - Detection: The tally filters on the two registry reasons before counting.
  - Response: The entry is listed with its own reason and is not counted for the host.
  - User impact: The reader is not told that declaring a registry would check something it would not.

**Edge cases**

| Input | Expected |
| :--- | :--- |
| A ledger with no entries and no unclaimed files. | No groups, no registries, allAudited false and a statement that no ecosystem or dependency was found to audit. |
| A ledger whose entries are all audited or in-repository. | allAudited true and the explicit statement that everything found was audited or is part of the repository. |
| Everything audited, plus a skipped ignored folder and a skipped link. | allAudited true; the statement says two parts were left out, and both are named under Not checked. |
| A ledger holding only left-out parts. | allAudited false and a statement that no ecosystem or dependency was found to audit, with the parts named. |
| A folder or link recorded as a walk gap. | It is listed under Unavailable and allAudited is false. |
| Only declared limits about packages are not audited, such as private packages. | allAudited false; they are listed under Not checked with their reason, 'source not accessible' for a private package. |
| The same package not checked in three projects from one undeclared host, and one more package from that host written with another letter case. | One registry item with a count of two packages. |
| A private package withheld by a name pattern, recorded without a registry host. | Listed under Not checked and counted for no host. |
| An unrecognised ecosystem marker entry. | Listed under Not recognised with the marker's path and the ecosystem. |
| Several thousand audited dependencies in two directories. | Two audited lines with counts in the text; every entry stays in the section object. |
| Fifty thousand unclaimed files. | The section keeps them all; the text gives the total, the ten most common extensions and the first 200 paths, and says how many are not listed. |
| Hundreds of skipped folders. | Each is named; the list is not capped. |
| The same entries in another order, or an entry repeated exactly. | The same section and the same text; the repeat appears once. |
| Two languages with entries for the same path and subject. | They are different subjects and are listed separately. |
| plainText of an empty string, and of ordinary words. | An empty string, and the words unchanged in how they render. |

**Invariants to preserve**

- The existing security report and its 'Unverified coverage' text are not edited here; replacing them with the coverage section is the audit Story's work. [[c1]]
- When nothing is wrong the report still says so in words rather than leaving the part out, as the existing report prints 'None.'. [[c1]]
- The artifact renderers' own escaping helpers are not changed. [[c2]]

## 7. Test strategy

**Test framework:** `node:test with node:assert/strict, run through npm test`

**Test levels**

- **unit** — Prove grouping, the tally, rendering and escaping rule by rule on ledgers built in the tests.
  - Subjects: `build: one group per subject, heading order, contradicted audited claims, several gaps for one subject, identical repeats, order independence, ledger left unchanged`, `allAudited for empty, all-audited, left-out-parts-only, mixed, walk-gap and package-limit ledgers`, `the registry tally: counted reasons only, distinct packages, hosts compared without case, sorted, no host without an entry`, `render: status sentences, every entry not audited with path, subject, reason, detail and remedy, own state when it differs, audited lines with counts, the registries part, unclaimed cap and extension counts, every cause and not-checked reason phrase`, `plainText and code spans: backticks, markdown and HTML characters, links, table pipes, line breaks, control and text-direction characters, over-long values`
  - Fixtures: `small ledgers built in the test files`, `hostile strings for paths, subjects, hosts and details`, `a generated list of many unclaimed paths`
- **contract** — Compile-time proof that the sc6 types keep the sketched shapes and that every cause, reason and heading has a phrase.
  - Subjects: `CoverageHeading, RegistryTally, CoverageSection, CoverageReporter and CoverageReporterFactory shapes; the phrase tables are exhaustive over CoverageCause, NotCheckedReason and CoverageHeading`
  - Fixtures: `a file under src/workflow/language-coverage/__type-tests__ whose @ts-expect-error lines must each be a real error`

**Acceptance mapping**

| Criterion | Proving tests |
| :--- | :--- |
| `ac8` | `coverage-report.test.ts: audited, recognised-but-unaudited and unrecognised ecosystems each appear under exactly one heading`, `coverage-report.test.ts: a subject recorded as both audited and failed appears only under Failed` |
| `ac9` | `coverage-report.test.ts: an unrecognised ecosystem is listed under Not recognised with its marker path` |
| `ac10` | `coverage-report.test.ts: an all-audited ledger renders the explicit statement, with and without left-out parts`, `coverage-report.test.ts: an empty ledger says nothing was found to audit` |
| `ac43` | `coverage-report.test.ts: every entry that was not audited is written with its reason and remedy`, `coverage-report.test.ts: several gaps for one subject are all written with their own reasons` |
| `ac48` | `coverage-report.test.ts: every skipped folder and link is named individually`, `registry-tally.test.ts: packages not checked are counted once each per undeclared host with how to declare it` |

## 8. Migration

**State before:** The security review reports what it could not verify as two lists of bare strings, rendered under 'Unverified coverage' by renderSupplementalMarkdown in src/workflow/security-review/run-security-review.ts, with no cause or location fields and no escaping. There is no single statement of what was and was not covered, and no shared way to show repository or service text safely (s1 analyze bundles).

**State after:** The language-coverage module also holds a coverage reporter that turns a ledger into one grouped section with a per-registry tally and into safe markdown, and exports the same neutralising rule for other report writers. The existing security report is unchanged and nothing shows the new section yet.

**Zero downtime:** yes — **Data rewrite:** no

**Steps**

1. Add the sc6 types, the section building and tally rules with their tests; this needs the s1 vocabulary types in place. — ↩ rollbackable
2. Add the wording tables, the neutralising rule and rendering with their tests and compile-time checks. — ↩ rollbackable

**Backward compat:** No existing public API, report or behaviour changes: everything is new code in the language-coverage module.

## 9. Alternatives considered

### 9.1 a1: Group by subject, then place the whole subject under its most serious heading — **CHOSEN**

Entries about the same language, path and subject are kept together under one heading, the most serious state among them, and each keeps its own state and cause in the text.

build gathers the ledger's entries by language, path and subject, drops identical repeats, and files each set under the most serious state in it, in a fixed order from failed down to audited. Every entry of the set that is not audited stays in that group with its own cause; an audited or in-repository claim for a subject that also has such an entry is not shown. Packages carrying a registry host that were not checked are counted per host. render writes one heading per non-empty group, the reason and what would resolve each entry, a part for undeclared registries, an explicit all-audited line and the unclaimed files, with every value from a repository or a service made safe by the same exported function.

### 9.2 a2: Group strictly by each entry's state

Each entry goes under the heading of its own state with no comparison between entries.

build sorts the entries into one group per state in a fixed heading order and counts the per-host tally from them; render writes them as in the first shape, with the same all-audited line, unclaimed part and escaping. No entry is compared with another, so whatever the ledger holds is what is shown.

**Rejected because:** A subject with two entries of different states would appear under two headings, including audited beside unavailable, violating ac8 and k2.

### 9.3 a3: Merge each subject into one combined entry

Entries about one subject are combined into a single new entry carrying the most serious state and the combined reasons.

build combines the entries of one language, path and subject into one entry whose state and cause come from the most serious of them and whose detail and remedy join all of them; groups hold only combined or untouched entries. The tally, render and escaping are as in the first shape.

**Rejected because:** Replaces the ledger's own entries with combined ones that can name only one cause, so it only partly meets ac43, ac48 and sc6.

## 10. References

- **[[c1]]** `code` `src/workflow/security-review/run-security-review.ts:124` — "function renderSupplementalMarkdown(advisoryEvidence: SecurityAdvisoryEvidence): string {"
- **[[c2]]** `code` `src/workflow/artifacts/lld.ts:482` — "function escapePipes(s: string): string { return s.replace(/\|/g, '\\|'); }"
- **[[c3]]** `prior-artifact` `.insrc/artifacts/HLD-e2b0c8b9b30b6a93.json`
- **[[c4]]** `prior-artifact` `.insrc/artifacts/DEF-e2b0c8b9b30b6a93.json`
- **[[c5]]** `doc` `docs/plans/language-coverage-decisions.md:65` — "15. **Undeclared registries** keep the two not-checked reasons. Each such entry names the"

## Citations

- **[[c1]]** `code` `src/workflow/security-review/run-security-review.ts:124` — "function renderSupplementalMarkdown(advisoryEvidence: SecurityAdvisoryEvidence): string {"
- **[[c2]]** `code` `src/workflow/artifacts/lld.ts:482` — "function escapePipes(s: string): string { return s.replace(/\|/g, '\\|'); }"
- **[[c3]]** `prior-artifact` `.insrc/artifacts/HLD-e2b0c8b9b30b6a93.json`
- **[[c4]]** `prior-artifact` `.insrc/artifacts/DEF-e2b0c8b9b30b6a93.json`
- **[[c5]]** `doc` `docs/plans/language-coverage-decisions.md:65` — "15. **Undeclared registries** keep the two not-checked reasons. Each such entry names the"
