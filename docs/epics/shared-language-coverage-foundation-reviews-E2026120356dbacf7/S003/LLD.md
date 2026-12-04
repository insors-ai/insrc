<!-- insrc:artifact LLD-56dbacf7c5b20de4-s3 -->

# LLD: STORY-56dbacf7c5b20de4-s3 — Reviews say what was and was not covered

## Summary

**Epic:** `shared-language-coverage-foundation-reviews`
**HLD base run:** `wf-1796365658678-tibrqm`
**HLD effective hash:** `a299926f9605...`

This Story builds the coverage section a review shows: every project, dependency and unrecognised ecosystem under exactly one heading, each thing that was not audited with why and what would resolve it, a plain statement when everything was audited, and the files no language claims. It reads only the coverage ledger. Nothing in a review shows it yet.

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
11. [Open questions](#11-open-questions)

## 1. Epic impact analysis

**Does not apply**: No Story of this Epic has an approved BUILD yet, so there is nothing already built to analyse.

## 2. HLD context

> See **HLD-56dbacf7c5b20de4** § 2. Framework summary

**Rollout phase:** Phase C — the report and one answer about a repository
**Owns:** `sc6` (Coverage report)
**Consumes:** `sc2` (Coverage ledger vocabulary)

**Adjacent scope (owned by other stories — do NOT implement here):**
- `s1`: The descriptor schema and its checker, the registry's storage and refusal messages, the schema-version rule, the default tooling session provider that refuses everything, the named version schemes behind VersionComparers, the contents and versioning of the marker catalogue, and the draft Gradle and Go units used in tests to check the schema before it is frozen. — owns `sc1`, `sc2`, `sc3`, `sc4`
- `s2`: How the walk visits the repository (skip directory names, links not followed, depth bound, unreadable folders recorded), how claims are attributed, how a hook is guarded and abandoned at its declared time limit and its session closed, how a changed checkout is recorded as a failure, how files read are tracked, and the sort that makes registration order irrelevant. — owns `sc5`
- `s4`: The definition of which causes stop and which are limits, the wording of what is missing, how the required-coverage setting is stored in the repository's entry, validated and read, and the refusal to treat an unreadable setting as empty. It only decides: it calls no gatherer or service and is wired into no review. — owns `sc7`
- `s5`: The advisory service choice and batching, the provenance-to-outcome rules, how mirror declarations are stored and read, matching a version against an affected range with the unit's comparer, and the retry and timeout behaviour that makes a lookup unavailable. — owns `sc8`
- `s6`: The permission setting and its default, the isolated runner behind a session (private workspace, read-only checkout, environment), the check that the checkout is unchanged on close, and the guidance that tells the user how to enable permission. — owns `sc9`
- `s7`: How the build gate, the package tool and the analyzer are switched to the contents query for described languages while keeping their present paths for npm, pip-family and cargo until each is migrated, characterization tests that pin those paths, and tests that show the contents query and gathering give the same claims for a described language. — owns `sc10`
- `s9`: The order of the audit; how each advisory outcome becomes a ledger entry; how the content identity is computed with the existing content-identity function before and after the audit and over which files; changing the review rounds and report to take a complete audit where they take the previous collector's evidence today (identity re-verification and receipt identity, matched advisories as findings, the coverage section and limits where the unverified list is); the stopped response of the security review step; removing the handler's call to the previous collector, with no flag. The previous collector and its helpers are left in the repository unused by the review, for the TypeScript, Python and Rust epics to reuse or delete. — owns `sc11`
- `s8`: The case list and fixture layout, how a missing real tool makes a case skipped, the rule that a language is not declared complete from skipped cases alone, and the report language epics attach to their approvals. — owns `sc12`

## 3. Contract details

**Surface level:** internal-shared

### 3.1 `CoverageReporter.build`

```typescript
build(ledger: CoverageLedger): CoverageSection
```

**Parameters:**
- `ledger: CoverageLedger` — Every coverage outcome of one audit.

**Returns:** `CoverageSection` — Non-empty groups in the order failed, refused, unavailable, not-recognised, recognised-not-audited, not-checked, in-repository, audited; the sorted unclaimed files without repeats; and allAudited, true only when the ledger has at least one entry and every entry is audited or in-repository.

**Postconditions:**
- Entries with the same languageId, path and subject appear in exactly one group: the earliest group in the order that any of their states names.
- Every distinct entry whose state is neither audited nor in-repository appears in the section with its own state and cause.
- An audited or in-repository entry is left out when the same subject has an entry that was not audited; in-repository is kept over audited.
- Identical entries appear once.
- The ledger is not changed, and the same entries in any order give the same section.

### 3.2 `CoverageReporter.render`

```typescript
render(section: CoverageSection): string
```

**Parameters:**
- `section: CoverageSection` — A built section.

**Returns:** `string` — Markdown headed 'Coverage': one status sentence, one part per non-empty group and a part for unclaimed files when there are any.

**Postconditions:**
- The text is never empty: with no entries it says that no ecosystem or dependency was found to audit; with allAudited it says that everything found was audited or is part of the repository; otherwise it says that not everything was audited and counts each group.
- Every entry that was not audited is written individually with its path, subject, reason, detail and what would resolve it, and its own state when it differs from the heading.
- Audited and in-repository entries are written as one line per language and directory with a count.
- Every value taken from the ledger is put on one line, shortened beyond 500 characters, and made unable to form markdown or HTML.
- At most 200 unclaimed paths are written, with the total and the number left out stated, preceded by counts for the ten most common file extensions.

## 4. Data model changes

### 4.1 `CoverageHeading, CoverageSection, CoverageReporter` — new

The sc6 types exactly as sketched, in the language-coverage module. A group's entries are the ledger's own entry values, so a group may hold an entry whose state is later in the order than the heading.

**Call sites:**
- `src/workflow/security-review/run-security-review.ts:120-165`

### 4.2 `heading and reason wording` — new

Headings: Failed; Refused; Unavailable; Not recognised; Recognised but not audited; Not checked; In the repository; Audited. Each cause has one fixed phrase: no language recognises this ecosystem; recognised but not audited; the dependency graph was not established; the language handling failed; part of the repository was not walked; project tooling was refused; the advisory lookup was unavailable; the version could not be compared; a declared limit. The five not-checked reasons read: source not accessible; git URL, never fetched; tarball URL, never fetched; proxy not declared a mirror; source could not be determined.

**Call sites:**
- `src/workflow/security-review/run-security-review.ts:120-165`

### 4.3 `rendered layout` — new

The shape of the rendered section.

```
## Coverage

Not everything was audited: 1 failed, 1 not recognised, 1 not checked, 2 audited.

### Failed (1)
- `web` — `npm` (language `typescript`)
  - Reason: the language handling failed — <detail>
  - To resolve: <toResolve>

### Not recognised (1)
- `tools/Gemfile` — `bundler`
  - Reason: no language recognises this ecosystem — <detail>
  - To resolve: <toResolve>

### Not checked (1)
- `.` — `npm:@acme/internal@1.2.0` (language `typescript`)
  - Reason: source not accessible — <detail>
  - To resolve: <toResolve>

### Audited (2)
- `.` (language `typescript`): 2 entries

### Files no language claims (1240)
By extension: .ts 900, .md 120, .json 80.
- `README.md`
- ... 200 shown, 1040 more not listed here
```

**Call sites:**
- `src/workflow/security-review/run-security-review.ts:120-165`

### 4.4 `safe values in markdown` — new

Paths, subjects and language ids are written as code spans with backticks replaced; detail and remedy text has markdown and HTML characters escaped. Line breaks and control characters become spaces.

**Call sites:**
- `src/workflow/artifacts/lld.ts:482`
- `src/workflow/artifacts/hld.ts:243`

## 5. Interaction with shared contracts

| Contract | Role | How |
| :--- | :--- | :--- |
| `sc6` | implements | Implements CoverageReporter with the grouping and rendering rules above. |
| `sc2` | consumes | Reads entries and unclaimed files only. Grouping relies on every writer of the ledger giving one thing the same subject text: the project kind for a project, '<ecosystem>:<name>@<version>' for a dependency, the ecosystem id for an unrecognised marker, and 'directory' or 'link' for a part of the repository that was not walked. |

## 6. Error paths

**Error cases**

- **The ledger contradicts itself: one subject is recorded both as audited and as not audited.** (recoverable)
  - Detection: build gathers entries by languageId, path and subject and compares the states within each set.
  - Response: The subject is shown under the earliest heading its states name, with every non-audited entry, and the audited claim is left out; allAudited is false.
  - User impact: A reader is never told something was audited when the same record says it was not.
- **Several entries for one subject carry different gaps, such as an unavailable lookup and a version that cannot be compared.** (recoverable)
  - Detection: The set for the subject holds more than one distinct non-audited entry.
  - Response: All of them are written together under one heading, each with its own reason and remedy.
  - User impact: No cause is hidden behind another.
- **A path, subject, detail or remedy from a hostile repository contains markdown, HTML, backticks or line breaks.** (recoverable)
  - Detection: Every value is passed through the same neutralising step before it is written, whatever it contains.
  - Response: Backticks are replaced inside code spans, markdown and HTML characters are escaped in text, and line breaks and control characters become spaces.
  - User impact: Repository content cannot forge a heading, a clean statement or a link in the report.
- **A value is extremely long, such as a tool's whole output placed in a detail.** (recoverable)
  - Detection: Its length is compared with the 500-character limit before writing.
  - Response: It is cut at the limit and marked as shortened; the section object keeps the full value.
  - User impact: One entry cannot swamp the report.

**Edge cases**

| Input | Expected |
| :--- | :--- |
| A ledger with no entries and no unclaimed files. | No groups, allAudited false, and a statement that no ecosystem or dependency was found to audit. |
| A ledger whose entries are all audited or in-repository. | allAudited true and the explicit statement that everything found was audited or is part of the repository. |
| Only declared limits are not audited, such as private packages. | allAudited false; they are listed under Not checked with their reason, 'source not accessible' for a private package. |
| An unrecognised ecosystem marker entry. | Listed under Not recognised with the marker's path and the ecosystem. |
| Several thousand audited dependencies in two directories. | Two audited lines with counts in the text; every entry stays in the section object. |
| Fifty thousand unclaimed files. | The section keeps them all; the text gives the total, the ten most common extensions and the first 200 paths, and says how many are not listed. |
| The same entries in another order, or an entry repeated exactly. | The same section and the same text; the repeat appears once. |
| Two languages with entries for the same path and subject. | They are different subjects and are listed separately. |

**Invariants to preserve**

- The existing security report and its 'Unverified coverage' text are not edited here; replacing them with the coverage section is the audit Story's work. [[c1]]
- When nothing is wrong the report still says so in words rather than leaving the part out, as the existing report prints 'None.'. [[c1]]
- Values are made safe where the markdown is written, as the artifact renderers escape their own table cells. [[c2]]

## 7. Test strategy

**Test framework:** `node:test with node:assert/strict, run through npm test`

**Test levels**

- **unit** — Prove grouping and rendering rule by rule on ledgers built in the tests.
  - Subjects: `build: one group per subject, heading order, contradicted audited claims, several gaps for one subject, identical repeats, order independence, allAudited for empty, all-audited and limit-only ledgers, ledger left unchanged`, `render: status sentences, every non-audited entry with path, subject, reason, detail and remedy, own state when it differs, audited lines with counts, unclaimed cap and extension counts, every cause and not-checked reason phrase`, `safe values: backticks, markdown and HTML characters, line breaks, control characters and over-long values`
  - Fixtures: `small ledgers built in the test files`, `hostile strings for paths, subjects and details`, `a generated list of many unclaimed paths`
- **contract** — Compile-time proof that the sc6 types keep the sketched shapes and that every cause and reason has a phrase.
  - Subjects: `CoverageHeading, CoverageSection and CoverageReporter shapes; the phrase tables are exhaustive over CoverageCause, NotCheckedReason and CoverageHeading`
  - Fixtures: `a file under src/workflow/language-coverage/__type-tests__ whose @ts-expect-error lines must each be a real error`

**Acceptance mapping**

| Criterion | Proving tests |
| :--- | :--- |
| `ac8` | `coverage-report.test.ts: audited, recognised-but-unaudited and unrecognised ecosystems each appear under exactly one heading`, `coverage-report.test.ts: a subject recorded as both audited and failed appears only under Failed` |
| `ac9` | `coverage-report.test.ts: an unrecognised ecosystem is listed under Not recognised with its marker path` |
| `ac10` | `coverage-report.test.ts: an all-audited ledger renders the explicit statement`, `coverage-report.test.ts: an empty ledger says nothing was found to audit` |
| `ac43` | `coverage-report.test.ts: every entry that was not audited is written with its reason and remedy`, `coverage-report.test.ts: several gaps for one subject are all written with their own reasons` |

## 8. Migration

**State before:** The security review reports what it could not verify as two lists of bare strings, rendered under 'Unverified coverage' by renderSupplementalMarkdown, with no cause or location fields and no escaping (s1 analyze bundles). There is no single statement of what was and was not covered.

**State after:** The language-coverage module also holds a coverage reporter that turns a ledger into one grouped section and into safe markdown. The existing security report is unchanged and nothing shows the new section yet.

**Zero downtime:** yes — **Data rewrite:** no

**Steps**

1. Add the sc6 types and the section building rules with their tests; this needs the s1 vocabulary types in place. — ↩ rollbackable
2. Add the wording tables, the safe-value rule and rendering with their tests and compile-time checks. — ↩ rollbackable

**Backward compat:** No existing public API, report or behaviour changes: everything is new code in the language-coverage module.

## 9. Alternatives considered

### 9.1 a1: Group by subject, then place the whole subject under its most serious heading — **CHOSEN**

Entries about the same language, path and subject are kept together under one heading, the most serious state among them, and each keeps its own state and cause in the text.

build gathers the ledger's entries by language, path and subject, drops identical repeats, and files each set under the most serious state in it, in a fixed order from failed down to audited. Every non-audited entry of the set stays in that group with its own cause; an audited or in-repository claim for a subject that also has a non-audited entry is not shown. render writes one heading per non-empty group, the reason and what would resolve each entry, an explicit all-audited line, and the unclaimed files in their own part, with every repository-derived value made safe for markdown.

### 9.2 a2: Group strictly by each entry's state

Each entry goes under the heading of its own state with no comparison between entries.

build sorts the entries into one group per state in a fixed heading order and render writes them as in the first shape, with the same all-audited line, unclaimed part and escaping. No entry is compared with another, so whatever the ledger holds is what is shown.

**Rejected because:** A subject with two entries of different states would appear under two headings, which violates ac8.

### 9.3 a3: Merge each subject into one synthetic entry

Entries about one subject are combined into a single new entry carrying the most serious state and the combined reasons.

build combines the entries of one language, path and subject into one entry whose state and cause come from the most serious of them and whose detail and remedy concatenate all of them; groups then hold only synthetic or untouched entries. render writes them as in the first shape.

**Rejected because:** It replaces the ledger's own entries with combined ones that can name only one cause, so it only partly meets ac43 and sc6.

## 10. References

- **[[c1]]** `code` `src/workflow/security-review/run-security-review.ts:124` — "function renderSupplementalMarkdown(advisoryEvidence: SecurityAdvisoryEvidence): string {"
- **[[c2]]** `code` `src/workflow/artifacts/lld.ts:482` — "function escapePipes(s: string): string { return s.replace(/\|/g, '\\|'); }"
- **[[c3]]** `prior-artifact` `.insrc/artifacts/HLD-56dbacf7c5b20de4.json`
- **[[c4]]** `prior-artifact` `.insrc/artifacts/DEF-56dbacf7c5b20de4.json`

## 11. Open questions

- Subject text (shared vocabulary): the report needs every writer of the ledger to name one thing the same way: the project kind for a project, '<ecosystem>:<name>@<version>' for a dependency, the ecosystem id for an unrecognised marker, and 'directory' or 'link' for a part not walked. The s1 design should fix this in sc2, and the gathering, advisory and audit designs follow it.
- Files no language claims: because languages claim only manifests and lockfiles, this list includes ordinary source files, so the text shows counts by extension and the first 200 paths. Confirm the cap, or ask for language descriptions to declare their source file suffixes (an HLD amendment) so those files are left out.
- Audited dependencies are written as a count per language and directory, not one line each; the full entries stay in the section object, and the audit design has to decide whether that object is kept with the report.
