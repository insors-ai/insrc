<!-- insrc:artifact LLD-ceb5eb0d010941f0-s5 -->

# LLD: STORY-ceb5eb0d010941f0-s5 — Reviews say what was and was not covered

## Summary

**Epic:** `language-owned-coverage-foundation-reviews`
**HLD base run:** `wf-1796474811055-9c4l91`
**HLD effective hash:** `f5839fc48dbc...`

This Story builds the one coverage section of a review and the one way repository and service text is shown. A reporter turns a coverage ledger into a section that puts every entry under exactly one heading, names everything skipped, counts the packages not checked for each undeclared registry host with how to declare it, lists the generated patterns used, and says in its first line either that everything is covered or what is not. It renders that section as markdown, and every piece of repository or service text in it goes through one escaping function that the reporter also exports for other Stories. It reads nothing and writes nothing: Story s9 puts the text into the review report and Story s6 shows the same section in the settings screen.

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

## 1. HLD context

> See **HLD-ceb5eb0d010941f0** § 2. Framework summary

**Rollout phase:** Phase D: report, failure and settings surface
**Owns:** `sc8` (Coverage report)
**Consumes:** `sc2` (Coverage ledger vocabulary)

**Adjacent scope (owned by other stories — do NOT implement here):**
- `s1`: Reworking the existing module and its draft test units to the handler contract, including removal of the shared marker catalogue and any shared file-name rule; the description schema and its checker; the registry's refusal messages; the shipped list of units; the schema-version rule; the semver, Go module and custom orderings; how the review settings record is stored under the repository's own entry in the daemon's settings file, validated on read and written on the existing serialised writer queue with a new typed writer beside the flat key writer. — owns `sc1`, `sc2`, `sc3`, `sc4`
- `s2`: The private copy tooling runs in and its record of copied bytes, the Linux sandbox, the macOS sandbox, the Windows Subsystem for Linux 2 protections, the hiding of home folders, other disks and shares, the recorded list of proven platforms and how each platform is proven on a real machine before it is recorded, cancellation and the guidance for enabling permission. — owns `sc5`
- `s3`: Running machine tools from outside the repository and reading pinned versions; the model service behind PatternModel and which model role it uses; the check that each generated pattern is a valid, bounded pattern; the comparison of default and generated matches and the hold; when new patterns are generated; and the trial of generation against a real model that must succeed before generated patterns are relied on, with the design reworked if it fails. — owns `sc6`
- `s4`: How the walk visits a root; how the .gitignore and committed-file rules, the source-control folders, the per-project never-entered folders and the link rules are applied and recorded; how projects found only by generated patterns are settled before they are checked; how approved not-source patterns are matched; how a handler is guarded, bounded in time, abandoned and cancelled. — owns `sc7`
- `s6`: Which causes stop and which are declared limits, the wording of what is missing, and the Review settings surface in both IDE clients that shows permission, mirrors, private name patterns, approved not-source patterns and pending pattern approvals together, lets the user change them and ask for regeneration, and is the only way a person records an approval. — owns `sc9`
- `s7`: The advisory service and batching, the source-to-outcome rules including private name patterns and how an undeclared registry is explained, matching a version against a range with the language's comparer, retry, timeout and cancellation. — owns `sc10`
- `s8`: How the commit's objects are written without a checkout; how links, submodules and large-file pointers are materialised or recorded as unavailable; how named files are checked and copied; how left-out content is listed; where the folder lives and how abandoned ones are removed; keeping the registered repository's path on the copy so that repository's settings apply; keeping the freshness pause for named files; the translation of the analyze tools' paths and the confirmation of findings against the snapshot's files. — owns `sc11`
- `s9`: The order of the audit; how each advisory outcome and each left-out path becomes a ledger entry; changing the review rounds and report to run on the snapshot and take a complete audit; the failed answer and the record kept in the repository; cancellation through the step; and removing the handler's call to the previous collector, with no flag. The previous collector stays in the repository unused by the review. — owns `sc12`
- `s10`: The case list and example layout with its required cases, how a missing tool, model or service makes a case skipped, the rule that completeness needs every case passed, the check that no credential reaches a generation prompt, the stand-in advisory transport and the report language epics attach to their approvals. — owns `sc13`
- `s11`: Switching the build gate, package tool and analyzer to the registry after TypeScript support is fully built: asking the tool's version in the repository and using that version's listed commands, running each language's typecheck and tests where languages share a folder, per-language command settings that override them, keeping explicitly set commands, the package tool's error for an unsupported language, the analyzer's unknown test status, and the tests that pin today's behaviour until the switch.

## 2. Contract details

**Surface level:** internal-shared

### 2.1 `CoverageReporterFactory.create`

```typescript
create(): CoverageReporter
```

**Returns:** `CoverageReporter` — A reporter. It holds no state, so any two reporters answer alike.

**Postconditions:**
- Never throws.
- The reporter performs no I/O, reads no clock, reads no settings and calls no model.

### 2.2 `CoverageReporter.build`

```typescript
build(ledger: CoverageLedger): CoverageSection
```

**Parameters:**
- `ledger: CoverageLedger` — The ledger the audit recorded, in the sc2 shape.

**Returns:** `CoverageSection` — The section: whether everything is covered, the entries grouped by heading, the per-host tally and the generated patterns used.

**Errors:**
- `CoverageLedgerError` when The entries are not a list, an entry is not an object, or an entry's state is none of the nine sc2 states. The error names the entry's position and its state; nothing is dropped or relabelled to avoid it.

**Preconditions:**
- The ledger has the sc2 shape. Only the entry list and each entry's state are checked at run time, because every entry must land under exactly one heading; any other field is taken as typed.

**Postconditions:**
- Every entry appears in exactly one group, the group of its state, and the entries of all groups add up to the entries of the ledger. Nothing is merged, dropped or capped.
- Only headings that hold an entry have a group. The groups come in one fixed order: unaccounted, held, unavailable, refused, failed, not-checked, skipped, in-repository, audited, so what stops a review comes first.
- Within a group, entries are ordered by path, then subject, then language id (none first), compared by UTF-16 code unit, with ties kept in ledger order, so the same ledger always gives the same section.
- registries holds one tally for each registry host among the not-checked entries whose notCheckedReason is undeclared-proxy; notChecked is the number of such entries for that host. Such an entry with no registryHost is counted under the host '(not recorded)'. Tallies are ordered by host; howToDeclare is one fixed sentence pointing to the mirrors setting of the repository's Review settings. Not-checked entries of any other reason are listed under not-checked but are not counted per host.
- generatedPatterns is the ledger's list, in the ledger's order, unchanged.
- allCovered is true only when the ledger has at least one entry and no entry is unaccounted, held, unavailable, refused, failed or not-checked. Skipped entries are accounted for and do not clear it; an empty ledger is never reported as covered.
- The ledger is not changed. Pure and deterministic.

### 2.3 `CoverageReporter.render`

```typescript
render(section: CoverageSection): string
```

**Parameters:**
- `section: CoverageSection` — A section from build.

**Returns:** `string` — The coverage section as markdown, ending in one line break.

**Preconditions:**
- None beyond the type: a section built by hand is rendered as given.

**Postconditions:**
- Never throws and never returns an empty string: the first line is the heading '## Coverage' and the line after it is always a statement, so the section is never absent.
- The statement is derived from the groups, not from allCovered. With no entries it says that no coverage was recorded. With only audited, in-repository and skipped entries it says all projects were audited and every file is accounted for. Otherwise it says not everything is covered and gives the count under each heading that is not covered, so a section whose flag says covered but which lists a failure never prints the all-covered line.
- Each non-empty heading is written with its count, one bullet per entry, none collapsed. A bullet names the path and the subject; for anything not audited it adds the cause detail and what would resolve it; for a skipped entry it adds the skip reason in words, so each skipped folder and link is named, including an ignored uncommitted link.
- After the groups it writes each registry tally (host, count, how to declare it) and the generated patterns used (language, folder, tool version key, group and each pattern), or states that none were used.
- Every piece of repository, language or service text in the output goes through plainText, and each use follows authored text on its line, never starts a line.
- The same section always gives the same text.

### 2.4 `CoverageReporter.plainText`

```typescript
plainText(value: string): string
```

**Parameters:**
- `value: string` — Text from a repository, a language handler or a service.

**Returns:** `string` — One line of text that a markdown viewer shows as the characters given and does not act on.

**Postconditions:**
- Never throws. A value that is not a string comes back as '[not text]'.
- Every line break (CR, LF, CR LF, U+0085, U+2028, U+2029) and tab becomes one space, so the result is one line.
- Every other control character, every bidirectional control (U+200E, U+200F, U+202A to U+202E, U+2066 to U+2069), every zero-width character (U+200B to U+200D, U+2060, U+FEFF) and every unpaired surrogate is written visibly as \u{HEX}, so it cannot hide or reorder text.
- A backslash, backtick, asterisk, underscore, square bracket, angle bracket, ampersand, vertical bar and tilde is preceded by a backslash, so no link, image, emphasis, code span, raw HTML, entity, table cell or strikethrough is formed from it.
- The result is meant to follow authored text on its line; a caller that puts it at the start of a line adds its own prefix. A viewer that turns bare web addresses into links may still do so; no markdown link syntax is formed.
- No length limit is applied: the text is shown whole.

## 3. Data model changes

### 3.1 `CoverageHeading` — new

The nine headings, one for each ledger state of sc2 and spelled the same, so a state decides its heading and an entry cannot sit under two. Declared in a new coverage-report.ts in src/workflow/language-coverage.


### 3.2 `CoverageSection` — new

allCovered, the groups (a heading with its entries, declared as CoverageGroup, structurally the inline shape the HLD sketches), the registry tallies and the generated patterns used. Its groups refer to the ledger's own entry objects; they are not copied and not changed.


### 3.3 `RegistryTally` — new

A registry host, the number of packages not checked that came from it, and how to declare it.


### 3.4 `CoverageLedgerError` — new

The one error build raises, for a ledger whose entries are not a list or hold an entry with no valid state. It carries the entry's position and the state found. It is declared in the same file.


## 4. Diagrams

- [ER model](./er-model.html)

## 5. Interaction with shared contracts

| Contract | Role | How |
| :--- | :--- | :--- |
| `sc8` | implements | Declares the heading, tally and section types and the reporter and its factory as sketched, in one new file of the language-coverage module, with the section builder, the markdown rendering and the exported text escaping. Adds the wording of the headings and statements, the fixed order and the empty-ledger rule inside the boundary the HLD gives this Story. |
| `sc2` | consumes | Reads the ledger, its entries, their states, skip reasons, not-checked reasons, registry hosts, details and what would resolve them, and the generated pattern uses, exactly as Story s1 declares them. Adds no field, state or cause and decides none: which causes stop a review and which are declared limits is Story s6's, and the section only shows what the ledger holds. |

## 6. Error paths

**Error cases**

- **The ledger given to build is not what sc2 declares: its entries are not a list, an entry is not an object, or an entry's state is none of the nine states.** (terminal)
  - Detection: build checks that the entries are an array and, for each entry, that it is an object whose state is one of the nine headings, before it groups anything.
  - Response: build throws a CoverageLedgerError that names the position and the state it found. It drops, relabels and defaults nothing, because that would break the rule that every entry is under exactly one heading.
  - User impact: The step that called build fails with a message naming the broken entry; no report with a hidden or mislabelled outcome is written.
- **A field that is meant to hold text does not: a detail, a what-would-resolve-it, a path, a subject, a host or a pattern is missing or is another type, as can happen for a record read back from disk or built by hand.** (recoverable)
  - Detection: plainText checks the type of what it is given before it escapes anything, and every piece of text in a rendered line goes through plainText.
  - Response: The place shows '[not text]' instead of failing, and the entry stays under its heading.
  - User impact: The reader sees that a reason is missing rather than a gap that looks complete.
- **A section built by hand says allCovered but lists an entry that is not covered, or says it is not covered while listing only covered entries.** (recoverable)
  - Detection: render does not read allCovered: it derives its statement from the headings of the groups it is given.
  - Response: The statement follows the groups, so the all-covered line is never printed over a listed failure.
  - User impact: A reader cannot be told that everything is covered while the same section lists what is not.
- **A hand-built section holds a group heading outside the nine, or an entry holds a skip reason or a not-checked reason outside the sc2 vocabulary, so render has no wording for it.** (recoverable)
  - Detection: render looks each heading and reason up in its wording tables and finds no match.
  - Response: The value is shown as given through plainText, marked as unrecognised, and a heading outside the nine counts as not covered. Nothing is left out of the output.
  - User impact: An unexpected value is visible in the report instead of being hidden or guessed at.

**Edge cases**

| Input | Expected |
| :--- | :--- |
| A ledger with no entries. | build gives no groups and allCovered false; render says that no coverage was recorded. It never says everything is covered. |
| A ledger whose entries are all audited, in-repository or skipped. | allCovered is true and the statement says all projects were audited and every file is accounted for, with the counts of audited, in-repository and skipped entries beside it, so a ledger of only skipped entries is visibly one where nothing was audited. |
| A ledger with audited projects, a not-checked package and an unaccounted file. | Each is under its own heading only, the not-checked and unaccounted entries carry their detail and what would resolve them, and the statement counts what is not covered. |
| The same path in two entries of different states, for example from two languages claiming one folder. | Each entry sits under the heading of its own state, once; neither is dropped or merged. |
| Two entries equal in path and subject. | Both are listed, in the order the ledger holds them. |
| An entry with no language id. | It sorts before entries that have one and is shown as having no language. |
| Skipped folders, an ignored uncommitted link and a never-entered folder. | Each is its own bullet naming its path and its skip reason in words; none is collapsed into a count. |
| Not-checked entries of reason undeclared-proxy for two hosts, and one with no registryHost, plus one of reason git-url. | Three tallies ordered by host, the one with no host under '(not recorded)'; the git-url entry is listed under not-checked but is not in any tally. |
| Hosts that differ only in letter case. | They are counted separately, because the host is taken as recorded; making hosts alike is the advisory Story's to do when it records them. |
| A path or detail that holds a line break, a tab, an escape character, a right-to-left override or a zero-width character. | It becomes one line, with the line break and tab as spaces and the others written as visible \u{HEX}, so it cannot hide or reorder text in the report. |
| Text that looks like markdown, such as [x](https://example.invalid), <script>, `code`, a table bar or an entity like &lt;. | It is shown as the characters given. A viewer that makes links of bare web addresses may still do so. |
| A generated pattern that is a regular expression with backslashes and brackets. | Each active character is escaped, so the rendered report shows the pattern as written. |
| A ledger with no generated patterns used. | render says that no generated patterns were used, rather than leaving the part out. |
| A ledger with tens of thousands of entries. | Every entry is listed; nothing is capped, because a cap would hide an outcome. The text is large but built in one pass over the entries. |
| The same ledger given to build twice, or build then render run twice. | The same section and the same text come out each time. |

**Invariants to preserve**

- An outcome that is not audited is never shown as covered: unaccounted, held, unavailable, refused, failed and not-checked entries stay visible with their cause and what would resolve them, and a review does not present a language gap or an unaccounted file as covered. [[c33]]
- Every file in a review's scope is accounted for in the report: claimed by a language, ignored, or approved as not source; anything left over is named, never dropped. [[c34]]
- Skipped and never-entered folders, and ignored uncommitted links, are named in the report; a folder the ignore rules skip is reported, not silently absent. [[c43]]

## 7. Test strategy

**Test framework:** `node:test with node:assert/strict, TypeScript run through tsx by the repository's test coordinator (npm test with file selectors)`

**Test levels**

- **unit** — Prove grouping, the per-host tally, the all-covered rule, the rendered text and the text escaping on in-memory ledgers.
  - Subjects: `build: every entry of a ledger holding all nine states lands under exactly one group, the group of its state, and the entry count of the groups equals the ledger's`, `build: groups appear only for headings that hold an entry, in the fixed order unaccounted, held, unavailable, refused, failed, not-checked, skipped, in-repository, audited`, `build: entries within a group are ordered by path, then subject, then language id with none first, by UTF-16 code unit; entries equal in all three keep ledger order; the ledger is not changed`, `build: allCovered is true for audited, in-repository and skipped entries only, false for an empty ledger and false for each of unaccounted, held, unavailable, refused, failed and not-checked taken alone`, `build: tallies are one per host among undeclared-proxy not-checked entries, counted, ordered by host, with an entry that names no host under '(not recorded)'; a git-url entry is in not-checked but in no tally; hosts differing in case are separate`, `build: generatedPatterns is the ledger's list in the ledger's order, unchanged`, `build: a ledger whose entries are not a list, an entry that is not an object and an entry with a state outside the nine each raise a CoverageLedgerError naming the position and the state`, `render: the first line is '## Coverage' and the second is a statement, for an empty ledger, an all-covered ledger and a ledger with gaps`, `render: the statement follows the groups, so a hand-built section with allCovered true over a failed entry never prints the all-covered line, and an all-skipped ledger shows its counts beside the all-covered wording`, `render: every entry has its own bullet with its path and subject; not-audited entries show the detail and what would resolve them; skipped entries show the skip reason in words, including a link and a never-entered folder; none is collapsed`, `render: each tally shows host, count and how to declare it; generated patterns used are listed with language, folder, tool version key and group, and a ledger with none says so`, `render: a group heading, skip reason or not-checked reason outside the vocabulary is shown through plainText as unrecognised and counted as not covered; the same section renders to the same text twice`, `plainText: line breaks (CR, LF, CR LF, U+0085, U+2028, U+2029) and tab become one space; other control, bidirectional, zero-width and unpaired surrogate characters appear as \u{HEX}; a non-string gives '[not text]'; the empty string stays empty`, `plainText: backslash, backtick, asterisk, underscore, square bracket, angle bracket, ampersand, vertical bar and tilde each get a backslash, and text without them is returned as given`
  - Fixtures: `entry builders for each of the nine states, with skip reasons and not-checked reasons, added to the module's fixtures.ts`, `a ledger holding one entry of every state, an all-covered ledger and a ledger of only skipped entries`
- **integration** — Prove, with a real markdown parser, that hostile repository and service text in a rendered section forms no link, image, HTML, code, emphasis, strikethrough or table, and that the section reads as the headings it was built from.
  - Subjects: `marked parses the rendered section of a ledger whose paths, subjects, details, hosts and patterns hold link syntax, an image, raw HTML, backticks, asterisks, underscores, vertical bars, tildes, entities and line breaks, and the token tree has no link, image, html, codespan, em, strong, del or table token from that text`, `the same ledger without the hostile text parses to one level-two heading, the level-three headings of its non-empty groups, and one list item for each entry`, `the rendered statement line is the first paragraph after the heading in every case, so the section is never absent`
  - Fixtures: `a ledger of hostile text built from the cases above`, `the marked package already used by the repository`
- **contract** — Prove the declared types are the approved sc8 shapes and that code that breaks them does not compile.
  - Subjects: `coverage report type fixture: CoverageHeading is exactly the nine sc2 states; a section group with another heading does not compile`, `CoverageSection requires allCovered, groups, registries and generatedPatterns; a RegistryTally requires host, notChecked and howToDeclare`, `CoverageReporter offers build, render and plainText and nothing else; the factory offers create`, `the fixture file is in __type-tests__ and is compiled by types.test.ts, which already requires every fixture file to be compiled`, `coverage-report.ts imports only the coverage types of the module and no file outside the module, and holds no clock, file, network or settings call`
  - Fixtures: `a new coverage-report.typecheck.ts in src/workflow/language-coverage/__type-tests__`

**Acceptance mapping**

| Criterion | Proving tests |
| :--- | :--- |
| `ac29` | `build: every entry of a ledger holding all nine states lands under exactly one group, the group of its state, and the entry count of the groups equals the ledger's`, `render: not-audited entries show the detail and what would resolve them`, `build: a ledger with audited projects, a not-checked package and an unaccounted file groups each under its own heading only` |
| `ac30` | `build: allCovered is true for audited, in-repository and skipped entries only`, `render: the first line is '## Coverage' and the second is a statement, for an empty ledger, an all-covered ledger and a ledger with gaps`, `render: the statement follows the groups, so a hand-built section with allCovered true over a failed entry never prints the all-covered line`, `integration: the rendered statement line is the first paragraph after the heading in every case` |
| `ac31` | `render: skipped entries show the skip reason in words, including a link and a never-entered folder; none is collapsed`, `build: tallies are one per host among undeclared-proxy not-checked entries, counted, ordered by host, with the unrecorded host and git-url cases`, `render: each tally shows host, count and how to declare it` |

## 8. Migration

**State before:** src/workflow/language-coverage holds a types-only coverage vocabulary (coverage.ts, bundle 'The coverage vocabulary as it stands today') and nothing that groups, counts or renders a ledger. Nothing outside the module imports it (bundle 'What depends on src/workflow/language-coverage'). The report code beside it, the security review's supplemental markdown, writes coordinates, advisory ids and dependency names into table cells and bullets without escaping, and no shared function makes repository or service text safe for markdown (bundle 'How a review report is rendered today').

**State after:** The module also holds one new file, coverage-report.ts, that declares the sc8 types and a reporter which builds a coverage section from a ledger, renders it as markdown and exports the text escaping. It is pure, reads and writes nothing, and nothing calls it yet: Story s9 puts its text into the review report and Story s6 shows its section in the settings screen. coverage.ts and the security review are unchanged by this Story.

**Zero downtime:** yes — **Data rewrite:** no

**Steps**

1. Check that Story s1's build has put the sc2 ledger vocabulary in coverage.ts (nine states, skip reasons, generated pattern uses). This Story only reads it and changes none of it. — ↩ rollbackable _(needs: `Story s1 build of sc2 complete`)_
2. Add coverage-report.ts to the module with the heading, group, tally and section types, the ledger error and the reporter factory, with the one-pass grouping, the fixed heading order and entry order, the per-host tally and the all-covered rule. — ↩ rollbackable
3. Add the markdown rendering to the same file, with the statement line, the wording tables for headings, skip reasons and not-checked reasons, the registry tallies and the generated patterns, and the text escaping that every piece of repository or service text goes through. — ↩ rollbackable
4. Add entry builders for the nine states to the module's test fixtures and write the unit tests, the markdown-parser integration test and the type fixture in the type-test folder, which the existing types test already compiles. — ↩ rollbackable

**Backward compat:** Purely additive. One new file and new tests are added; no existing exported name, type or behaviour changes, and nothing outside the module imports it, so no caller is affected and no shim is written. The security review's own supplemental markdown is left as it is: moving it onto the shared escaping is Story s9's, as it changes the review report. Removing the file again leaves the module as it was.

## 9. Alternatives considered

### 9.1 a1: One pure reporter module in the language-coverage folder — **CHOSEN**

A single new file builds the section from the ledger, renders it as markdown and exports the text escaping, all as pure functions behind the sc8 factory.

Add coverage-report.ts to src/workflow/language-coverage, exporting the CoverageHeading, RegistryTally and CoverageSection types and a reporter factory exactly as sc8 sketches. build() puts every entry under the one heading named by its state, in one fixed heading order and a stable entry order (path, then subject); counts the not-checked entries of reason undeclared-proxy per registry host (entries with no host are counted under a fixed 'unknown host' tally); copies the ledger's generated patterns; and sets allCovered true only when nothing sits under not-checked, unaccounted, held, unavailable, refused or failed. render() returns markdown: a one-line statement first (the all-covered line, or the count of what is not covered), then each non-empty heading with its entries, the reason and what would resolve it for anything not audited, the skipped folders and links by name, the per-host counts with how to declare the host, and the generated patterns used. plainText() turns any repository or service text into one line of inert text and is the only way render() writes such text. Pure: no I/O, no clock, no settings read, no model call.

### 9.2 a2: Escaping in its own file, reporter beside it

The text escaping is a separate small module that the reporter imports, with the same sc8 surface re-exported from the reporter.

Add coverage-text.ts holding only the plain-text function and its rules, and coverage-report.ts holding the section builder and the markdown rendering, which calls the escaping for every piece of repository or service text. The reporter factory still exposes plainText so the sc8 surface is unchanged; a consumer that needs only the escaping may import the smaller file. All other behaviour is as in a1.

**Rejected because:** Behaves as a1 but adds a file and a second export of the same function for no caller that needs it.

### 9.3 a3: Extend the security review's supplemental markdown

Render the coverage section inside run-security-review.ts next to the existing advisory tables, with the grouping done there.

Extend renderSupplementalMarkdown in src/workflow/security-review/run-security-review.ts to take a coverage ledger, group its entries and write the section, and add an escape helper in the same file. The language-coverage module would export only the types, and sc8's CoverageReporter would not be built.

**Rejected because:** Does not provide the contract this Story owns and takes over the review changes that Story s9 owns.

## 10. References

- **[[c33]]** `doc` `docs/plans/language-coverage-decisions.md:241` — "**A language that is not fully supported is an error:**"
- **[[c34]]** `doc` `docs/plans/language-coverage-decisions.md:247` — "**Every file must be accounted for:**"
- **[[c43]]** `doc` `docs/plans/language-coverage-decisions.md:32` — "**`.gitignore` decides what is skipped:**"
- **[[c60]]** `code` `src/workflow/language-coverage/coverage.ts:27` — "export type CoverageEntry ="
- **[[c61]]** `code` `src/workflow/security-review/run-security-review.ts:124` — "function renderSupplementalMarkdown(advisoryEvidence: SecurityAdvisoryEvidence): string {"
