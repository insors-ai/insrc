<!-- insrc:artifact LLD-e2b0c8b9b30b6a93-s8 -->

# LLD: STORY-e2b0c8b9b30b6a93-s8 — Prove a language's support is complete with one shared suite

## Summary

**Epic:** `shared-language-coverage-foundation-reviews`
**HLD base run:** `wf-1796377855989-yy439x`
**HLD effective hash:** `e32310a47b37...`
**Tracker:** [insors-ai/insrc#516](https://github.com/insors-ai/insrc/issues/516)

This Story builds the one set of checks every language must pass to be called supported. A language brings only example repositories and a statement of what an audit of each should find; the suite checks claiming, the contents query, direct and transitive dependencies, a real audit over a snapshot, what is sent to the advisory service and that gaps stop. A check that needs a missing tool, an unproven platform or the live service is reported as skipped, and a language with any failed or skipped check is not declared complete.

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

**Rollout phase:** Phase G — the shared acceptance suite
**Owns:** `sc12` (Shared acceptance suite)
**Consumes:** `sc1` (LanguageUnit contract), `sc2` (Coverage ledger vocabulary), `sc3` (Coordinate, provenance, graph and version model), `sc4` (Known-ecosystem marker catalogue), `sc5` (Gathering contract), `sc6` (Coverage report), `sc7` (Stop decision and required coverage), `sc8` (Advisory client and provenance settings), `sc9` (Tooling permission gate), `sc10` (Repository contents query), `sc13` (Review snapshot), `sc11` (Audit runner)

**Adjacent scope (owned by other stories — do NOT implement here):**
- `s1`: The description schema and its checker, the registry's storage and refusal messages, the shipped list of units, the schema-version rule, the default tooling provider that refuses everything, the semver, Go module and custom orderings, the contents and versioning of the marker catalogue, and the draft Gradle and Go units used in tests. — owns `sc1`, `sc2`, `sc3`, `sc4`
- `s2`: How the walk visits a root, how the .gitignore and committed-file rules and the link rules are applied and recorded, how claims are attributed and source files left out of the unclaimed list, how a hook is guarded, abandoned and cancelled, and whether the indexer's existing file filter can be reused for the ignore rule without its extra sources and exclusions. — owns `sc5`
- `s3`: The rules that put each entry under exactly one heading, heading wording, the per-host tally, the naming of skipped content, the all-audited line, the rendered text and its escaping. — owns `sc6`
- `s4`: Which causes stop and which are limits, the wording of what is missing, how the required-coverage setting is stored, validated and read, and the Review settings group with its rows in the terminal interface, the VS Code panel and the JetBrains section. — owns `sc7`
- `s5`: The advisory service and batching, the provenance-to-outcome rules including private name patterns and how an undeclared registry is explained, how the mirror and pattern settings are stored and read, matching a version against a range with the unit's comparer, retry, timeout and cancellation. — owns `sc8`
- `s6`: The permission setting and its default, the private copy and its record of copied bytes, the Linux sandbox, the macOS sandbox, the Windows Subsystem for Linux 2 protections, the hiding of home folders, other disks and shares, the recorded list of proven platforms, cancellation and the guidance for enabling permission. — owns `sc9`
- `s7`: How the build gate, the package tool and the analyzer are switched to the contents query for described languages while keeping their present paths for npm, pip-family and cargo, and the tests that pin those paths. — owns `sc10`
- `s10`: How the commit's objects are written without a checkout, how links, submodules and large-file pointers are materialised or recorded as unavailable, how the named files are checked and copied, how left-out content is listed, where the folder lives and how abandoned ones are removed; changing the review rounds and report to run on the snapshot, state its scope and take receipt identity from it; the translation of the analyze tools' paths in the read-only session and the confirmation of findings against snapshot files; keeping the freshness pause for the named files; and removing the live-checkout identity re-verification from the rounds. — owns `sc13`
- `s9`: The order of the audit; how each advisory outcome and each left-out path becomes a ledger entry; changing the review rounds and report to take a complete audit where they take the previous collector's evidence; the stopped response and its record; cancellation through the step; and removing the handler's call to the previous collector, with no flag. The previous collector stays in the repository unused by the review. — owns `sc11`

## 3. Contract details

**Surface level:** internal-shared

### 3.1 `AcceptanceSuite.run`

```typescript
run(unit: LanguageUnit, fixtures: readonly AcceptanceFixture[], parts: AuditRunnerParts): Promise<AcceptanceReport>
```

**Parameters:**
- `unit: LanguageUnit` — The language being proven.
- `fixtures: readonly AcceptanceFixture[]` — At least one example for each ecosystem of the language's pinned roster, each naming the tool it needs when it needs one.
- `parts: AuditRunnerParts` — The shared parts under test: catalogue, gathering, stop rule and reporter are used as given, the permission gate for examples that need a tool, and the advisory client for the live case.

**Returns:** `Promise<AcceptanceReport>` — One result for every applicable case and whether the language may be declared complete.

**Preconditions:**
- parts.gates permits tooling for the temporary repositories the suite makes when an example needs a tool.

**Postconditions:**
- Exported as acceptanceSuite from an acceptance module that only tests import.
- The registry, provenance and required-coverage parts given are not used: the suite audits with a registry holding only the unit, the mirrors and private patterns the example declares and no required coverage.
- Each example's repository is copied, links as links, into a temporary repository committed with an isolated git environment and a fixed identity; the audit runs over a snapshot of it made under a temporary folder outside it; the example is never written and everything temporary is removed.
- The temporary repository is never registered and nothing asks for it: neither the snapshot builder nor the audit runner checks registration. The suite supplies the provenance and required-coverage readers itself and the caller's gate carries a permission reader of its own, so nothing reads or writes the daemon's settings.
- An example's broken variant is its repository with the files of its broken folder laid over it and then the paths its expectation file lists as removed removed. The broken variant, and an added marker file, are each made in a temporary repository of their own and committed there before its snapshot, so the copy holds the change and none of it is left out as uncommitted.
- An expected stop is compared by its cause, path and subject only; what a stop says in words is not compared.
- The added marker file has one of the suite's own sample names: the first sample whose ecosystem the catalogue answers for that name and which none of the unit's claim rules matches. The audit is expected to stop naming that ecosystem at that file.
- Every case but the live one uses a stand-in advisory service, those that run a real tool among them: the tool only produces the graph. No case but the live one sends anything to the advisory service; a tool may itself download.
- A case that runs a real tool is skipped, never passed, only when INSRC_LIVE_TESTS=1 is not set, the needed tool is not found on the search path, the operating system is neither Linux nor macOS, the running platform is not among the gate factory's proven platforms, or the platform's sandbox program is not found. When none of these holds, every refusal of the gate fails the case with the gate's text.
- The live case is skipped, with the reason, when INSRC_LIVE_TESTS=1 is not set or the real service does not answer.
- An example lacking anything required fails its fixture case naming each missing item, and every case that depends on a missing item is failed as not run.
- Every applicable case gives exactly one result in a fixed order; a case that throws is failed with the message and the others still run.
- declaredComplete is true only when there is at least one result and every result is passed.
- Examples and cases run one at a time; run does not reject for anything a language or an example does.

## 4. Data model changes

### 4.1 `AcceptanceFixture, AcceptanceCaseResult, AcceptanceReport, AcceptanceSuite` — new

The sc12 types exactly as sketched. A case id is the language-wide case's name, or the ecosystem, the example's folder name and the case name.

**Call sites:**
- `docs/testing.md:30-47`

### 4.2 `example folder` — new

repositoryRoot is a folder named repository; beside it are expected.json and a folder broken. expected.json states the projects (directory, project kind, lockfiles), each project's dependencies (ecosystem, name, version, direct, source, registry host), advisories (id, package, introduced, fixed, whether the installed version is affected), declared mirrors and private patterns, the paths the broken variant removes, and the stop it expects as a cause, a path and a subject. broken holds files laid over a copy of the repository to make the broken variant, after which the listed paths are removed; at least one of the two is non-empty. Required in every example, with no declared exceptions: a direct and a transitive public dependency of the example's ecosystem, a dependency that is not public, an advisory that affects a transitive dependency, one that does not affect an installed version, and a broken variant that makes a project's graph impossible to establish. The tool an example needs is named on its AcceptanceFixture, not in expected.json, and is required when a project kind of the example takes its graph from tooling.

**Call sites:**
- `docs/testing.md:30-47`
- `.insrc/artifacts/LLD-56dbacf7c5b20de4-s8.json`

### 4.3 `case list` — new

Once per language: the description is accepted by the registry; every auditable project kind appears in some example. Per example: the example holds what is required; claiming finds exactly the expected projects; the contents query gives the same projects with the described test naming and commands; gathering establishes every expected project with exactly the expected dependencies and direct marks; an audit over the snapshot naming no file completes with every expected dependency in the coverage, affected ones matched in its advisory results, unaffected ones clean and non-public ones not checked or in the repository, where expected dependencies that share a directory and coordinate are expected as the audit's one entry with the most serious of their states; the package names asked are exactly the public ones not matching a private pattern; a stand-in service that does not answer stops it naming every such dependency; an advisory stating only commit ranges stops it as uncomparable; the committed broken variant stops it with the cause, path and subject the example expects; a committed sample marker of a catalogued ecosystem the unit does not claim stops it naming that ecosystem; for a tooling project kind a gate that refuses stops it as refused; and, live, the real service answers every public dependency with none uncomparable, recording the count and the time.

**Call sites:**
- `docs/testing.md:30-47`
- `docs/epics/shared-language-coverage-foundation-reviews-E20261204e2b0c8b9/S009/LLD.md`

### 4.4 `sample marker names` — new

A list in the suite of at least one concrete file name for every ecosystem of the catalogue, since the catalogue gives expressions no file can be made from. A test of the suite checks that every catalogued ecosystem has a sample the catalogue matches to it, so a catalogue addition without a sample fails the repository's tests.

**Call sites:**
- `docs/epics/shared-language-coverage-foundation-reviews-E20261204e2b0c8b9/S001/LLD.md`

### 4.5 `skip and completeness rule` — new

Which cases apply follows only from the description and the fixture's needsTool. The cases that run the tool are the gathering, audit and later cases of an example that needs one; claiming, contents and refusing-gate cases still run. needsTool is looked for as a program on the search path outside the example. The running platform is recognised as the permission design recognises it, from the system name and on Linux the kernel's release text, and the sandbox program is bubblewrap on Linux and the Windows Subsystem for Linux and the macOS sandbox tool on macOS. A gate that answers permission off or setting unreadable, or unavailable when no skip reason holds, such as a sandbox that cannot start or a copy that fails, fails the case. Any skipped result keeps declaredComplete false, so completeness needs one run, on one proven platform, with live tests on and every tool present.

**Call sites:**
- `src/workflow/security-review/__tests__/hostile-repository.live.test.ts:37`
- `src/workflow/security-review/__tests__/collect-dependency-advisories.live.test.ts:20-45`
- `docs/epics/shared-language-coverage-foundation-reviews-E20261204e2b0c8b9/S006/LLD.md`

### 4.6 `stand-in advisory service` — new

A transport given to the advisory client that answers the batch query and each advisory read from the example's advisories, records every package name asked, answers any other request as unreadable and can be told not to answer, in which case it rejects every request at once instead of waiting for a time limit.

**Call sites:**
- `docs/epics/shared-language-coverage-foundation-reviews-E20261204e2b0c8b9/S005/LLD.md`

### 4.7 `acceptance report text` — new

An exported rendering of AcceptanceReport as markdown: the language, whether it is declared complete with counts of passed, failed and skipped, the platform, whether live tests were on, and each case with its status and detail, all text passed through the reporter's plain-text escaping. A language epic writes it from its run and attaches it as evidence to its build record.

**Call sites:**
- `docs/testing.md:30-47`

### 4.8 `language proof guidance` — new

docs/testing.md gains a section on the example folder, running the suite with and without live tests, building the parts with tooling permitted for temporary repositories without registering them, and attaching the report.

**Call sites:**
- `docs/testing.md:30-47`

## 5. Interaction with shared contracts

| Contract | Role | How |
| :--- | :--- | :--- |
| `sc12` | implements | Implements the suite, its case list, example format, sample marker names, stand-in service and report. |
| `sc1` | consumes | Registers the unit alone and reads its description to decide which cases apply. |
| `sc2` | consumes | Checks coverage entries and causes. |
| `sc3` | consumes | Compares expected and gathered dependencies. |
| `sc4` | consumes | Matches its sample marker names against the catalogue and picks one the unit does not claim. |
| `sc5` | consumes | Claims and gathers the temporary repository. |
| `sc6` | consumes | Reads the coverage section and escapes report text. |
| `sc7` | consumes | Reads the stop reasons of a stopped audit. |
| `sc8` | consumes | Builds the client over the stand-in transport for every case but the live one and uses the given client for that one. |
| `sc9` | consumes | Uses the given gate factory, with its proven platforms, for tooling examples and a refusing stand-in for the refusal case. |
| `sc10` | consumes | Checks the contents query against claiming and the description. |
| `sc11` | consumes | Runs the real audit runner built from the parts, on snapshots of repositories that are never registered. |
| `sc13` | consumes | Makes the snapshot each audit runs on. |

## 6. Error paths

**Error cases**

- **The description is refused by the registry.** (recoverable)
  - Detection: Registration returns a refusal.
  - Response: The description case fails with the missing and inconsistent items, and every example case is failed as not run.
  - User impact: The language fixes its description first.
- **An example's statement of expectations is missing, unreadable or not of the documented shape.** (recoverable)
  - Detection: It is read and checked against the format before anything runs.
  - Response: That example's fixture case fails naming the problem; its other cases are failed as not run.
  - User impact: The language repairs the example.
- **A temporary repository cannot be made, its change committed, or snapshotted.** (recoverable)
  - Detection: git or the builder rejects.
  - Response: The cases needing it fail with the message; what was made is removed.
  - User impact: The run shows an environment fault as failures, never as passes.
- **A shared part or a language hook throws during a case.** (recoverable)
  - Detection: Each case runs inside a guard.
  - Response: That case is failed with the message and the others continue.
  - User impact: One fault does not hide the rest of the results.
- **The given gate refuses a tooling example although no skip reason holds: permission off or unreadable, a sandbox that cannot start, a copy that fails or exceeds its limits.** (recoverable)
  - Detection: The suite has checked the tool, the system, the proven platforms and the sandbox program before the case, and the gathering ledger shows a tooling refusal with the gate's text.
  - Response: The affected cases fail with that text, saying for a missing permission that the harness must be given a gate that permits tooling.
  - User impact: A wrongly built harness or a broken sandbox is not mistaken for a missing tool.
- **The needed tool is absent, the system is neither Linux nor macOS, the platform is not proven, or its sandbox program is absent.** (recoverable)
  - Detection: The program and the sandbox program are looked up on the search path, and the system and recognised platform are compared with the gate factory's proven platforms.
  - Response: The cases that run the tool are skipped with the reason.
  - User impact: The language is not declared complete until a run where they can pass.
- **The real advisory service does not answer.** (recoverable)
  - Detection: The live lookup returns unavailable results.
  - Response: The live case is skipped with the detail.
  - User impact: Run again when the service is reachable.
- **The language cannot order a real advisory version in the live case.** (recoverable)
  - Detection: The live lookup returns version-uncomparable results.
  - Response: The live case fails naming the packages and versions.
  - User impact: The language fixes its version ordering.
- **A temporary folder cannot be removed.** (recoverable)
  - Detection: Removal rejects.
  - Response: Logged with the folder; results are unchanged.
  - User impact: A test folder may remain.

**Edge cases**

| Input | Expected |
| :--- | :--- |
| No examples. | The roster case fails and the language is not declared complete. |
| A description with an auditable project kind that no example holds. | The roster case fails naming the kind. |
| Two examples of the same ecosystem. | Each has its own case ids by its folder name. |
| An example with no transitive dependency, no non-public dependency, or a broken variant with neither files nor removals. | Its fixture case fails naming each missing item and dependent cases are failed as not run. |
| An example that needs a tool, run without live tests. | Claiming, contents and refusing-gate cases run; the rest are skipped; not declared complete. |
| An example that needs no tool, run without live tests. | Every offline case runs; only the live case is skipped; not declared complete. |
| An example that needs a tool, run with live tests on a proven platform with the tool present. | The real tool produces the graph and the stand-in service answers the advisories, so the expected matches and stops can be checked. |
| A run with live tests on a platform not yet on the proven list. | The tool cases are skipped saying the platform is not proven. |
| An example with a tooling project kind whose fixture names no needed tool. | Its fixture case fails saying needsTool is required. |
| An example with a declared mirror and a private name pattern. | The mirrored public packages are asked for and the patterned ones never are. |
| One package expected twice in a directory, from a public and from another registry. | One entry is expected there, with the more serious of the two states. |
| A broken variant that only removes the lockfile, and one that only replaces it with an unreadable one. | Each change is committed in its own temporary repository before the snapshot, and the expected cause, path and subject are required. |
| A broken variant whose stop says its reason in other words than before. | It still passes, because only the cause, path and subject are compared. |
| A unit whose claim rules match every one of the suite's sample marker names. | The foreign-marker case fails saying no sample is left that the unit does not claim. |
| A marker added to the catalogue without a sample in the suite. | The suite's own test fails naming the ecosystem. |

**Invariants to preserve**

- Offline test runs send nothing off the machine and live behaviour is opted into with INSRC_LIVE_TESTS=1. [[c1]]
- A suite that needs a missing tool or service reports skipped rather than passing or breaking the run. [[c2]]
- git in a harness runs with the isolated environment, free of the user's global configuration. [[c4]]

## 7. Test strategy

**Test framework:** `node:test`

**Test levels**

- **integration** — The suite run over the real shared parts with a small example language.
  - Subjects: `A correct example language and examples pass every offline case, with the live case skipped without live tests and the language not declared complete`, `Each way of being wrong names its case: a missed project, a wrong direct mark, a missed transitive dependency, a comparer that calls an affected version clean, a package name sent that should not be, a broken variant that still completes or stops for another cause, path or subject`, `An example missing each required item in turn fails naming it`, `The committed broken variant, made by overlaying files and by removing paths, and the committed sample marker reach the snapshot and stop the audit as expected`, `A tool case with live tests on uses the stand-in service for its advisories and the stand-in tool for its graph`, `Each skip reason alone skips the tool cases and none passes them: no live flag, a missing tool, another system, an unproven platform, a missing sandbox program`, `A refusal when no skip reason holds fails the cases: permission off, an unreadable setting, a sandbox that cannot start, a copy that fails`, `The suite runs with no registered repository and leaves the repository registry and the daemon's settings untouched`, `A case that throws fails alone and the rest run`, `A second example language runs through the same suite with only its own examples`, `With a stand-in live client and live tests on, every case passes and the language is declared complete; an unanswering one skips the live case; an uncomparable answer fails it`
  - Fixtures: `A fake language that reads its dependencies from files, and a fake tooling language`, `Example folders for each, with variants missing one required item`, `A stand-in client for the live case`, `A stand-in gate factory, and an injected search path, system, platform and kernel text`
- **unit** — The pieces of the harness.
  - Subjects: `The stand-in advisory service answers the client's batch query and advisory reads, records names, refuses other requests and, told not to answer, rejects at once`, `Every ecosystem of the shipped catalogue has a sample marker name the catalogue matches to it, and the marker case picks the first the unit does not claim`, `The expectation file's checks, the broken variant's overlay then removals, and the one expected entry for dependencies sharing a directory and coordinate`, `The platform recognition agrees with the permission design's rule over the same kernel texts`, `The report text, including escaping and the counts`
- **contract** — The exports match sc12.
  - Subjects: `The exported types match the sc12 sketch`, `Without live tests the suite sends nothing off the machine`

**Acceptance mapping**

| Criterion | Proving tests |
| :--- | :--- |
| `ac25` | `A correct example language and examples pass every offline case, with the live case skipped without live tests and the language not declared complete`, `Each way of being wrong names its case: a missed project, a wrong direct mark, a missed transitive dependency, a comparer that calls an affected version clean, a package name sent that should not be, a broken variant that still completes or stops for another cause, path or subject`, `The committed broken variant, made by overlaying files and by removing paths, and the committed sample marker reach the snapshot and stop the audit as expected`, `A tool case with live tests on uses the stand-in service for its advisories and the stand-in tool for its graph`, `Every ecosystem of the shipped catalogue has a sample marker name the catalogue matches to it, and the marker case picks the first the unit does not claim` |
| `ac26` | `Each skip reason alone skips the tool cases and none passes them: no live flag, a missing tool, another system, an unproven platform, a missing sandbox program`, `A refusal when no skip reason holds fails the cases: permission off, an unreadable setting, a sandbox that cannot start, a copy that fails`, `With a stand-in live client and live tests on, every case passes and the language is declared complete; an unanswering one skips the live case; an uncomparable answer fails it` |
| `ac27` | `A second example language runs through the same suite with only its own examples`, `The suite runs with no registered repository and leaves the repository registry and the daemon's settings untouched` |
| `ac63` | `An example missing each required item in turn fails naming it` |

## 8. Migration

**State before:** No shared check exists that a language's support must pass: tests of the security review are written per behaviour, with live suites that skip when a flag or a tool is missing.

**State after:** A language proves its support by supplying examples to one suite, which runs the real shared parts over temporary repositories that are never registered and reports every case as passed, failed or skipped, declaring the language complete only when all passed. No product behaviour changes: only tests import the suite.

**Zero downtime:** yes — **Data rewrite:** no

**Steps**

1. Add the acceptance module with the suite, the example format and its checks, the sample marker names, the stand-in advisory service, the skip rule and the report text. — ↩ rollbackable
2. Add a small example language with its examples and the suite's own tests, the check that every catalogued ecosystem has a sample among them. — ↩ rollbackable
3. Describe the example folder, how to run the suite and what to attach in docs/testing.md. — ↩ rollbackable

**Backward compat:** The suite is new and imported only by tests; no existing interface, setting, record or behaviour changes. A later addition to the marker catalogue needs a sample name in the suite, or the suite's own test fails.

## 9. Alternatives considered

### 9.1 a1: A fixed case list over fixture folders that state their expectations — **CHOSEN**

A language brings folders of examples with a statement of what an audit should find; the suite owns every check.

Each fixture is a folder holding an example repository, a file stating the expected projects, dependencies, advisory answers and a live setting, and the changes that break it. The suite owns a fixed list of cases run per fixture and once per language, builds committed temporary repositories, runs the real gathering, contents query, snapshot and audit with a stand-in advisory service, marks cases skipped when a tool or live service is missing, and renders a report.

### 9.2 a2: Shared assertion helpers, with each language writing its own cases

The suite offers functions to build a temporary repository and assert outcomes, and each language writes tests with them.

The shared module exports helpers that prepare a repository, run an audit with a stand-in service and assert projects, dependencies and stops, and each language's tests call the ones it needs and assemble a report from their results.

**Rejected because:** Helpers leave each language to choose and rewrite its checks, so a missing kind of case is invisible: violates ac27, ac63, sc12, k8 and k25.

### 9.3 a3: Compare one golden audit report per fixture

Each fixture stores the expected coverage report and the suite compares the audit's output with it.

Each fixture holds a repository and the audit's expected rendered report for it and for a broken variant; the suite runs the audit and compares the two texts.

**Rejected because:** Comparing a stored report accepts whatever was generated, cannot see a missing kind of case and fails every language on a wording change: violates ac63 and k25.

## 10. References

- **[[c1]]** `doc` `docs/testing.md:41` — "Explicit `INSRC_LIVE_TESTS=1` uses serial file admission to preserve the"
- **[[c2]]** `code` `src/workflow/security-review/__tests__/hostile-repository.live.test.ts:37` — "const live = process.env['INSRC_LIVE_TESTS'] === '1' && process.platform !== 'win32';"
- **[[c3]]** `doc` `docs/epics/shared-language-coverage-foundation-reviews-E20261204e2b0c8b9/S009/LLD.md`
- **[[c4]]** `code` `src/daemon/tools/git-isolation.ts:11` — "export function gitEnvironment(): NodeJS.ProcessEnv {"
- **[[c5]]** `prior-artifact` `.insrc/artifacts/LLD-56dbacf7c5b20de4-s8.json`
- **[[c6]]** `doc` `docs/plans/language-coverage-decisions.md:77` — "18. A language is declared complete only when every acceptance case passed and none was"

## Citations

- **[[c1]]** `doc` `docs/testing.md:41` — "Explicit `INSRC_LIVE_TESTS=1` uses serial file admission to preserve the"
- **[[c2]]** `code` `src/workflow/security-review/__tests__/hostile-repository.live.test.ts:37` — "const live = process.env['INSRC_LIVE_TESTS'] === '1' && process.platform !== 'win32';"
- **[[c3]]** `doc` `docs/epics/shared-language-coverage-foundation-reviews-E20261204e2b0c8b9/S009/LLD.md`
- **[[c4]]** `code` `src/daemon/tools/git-isolation.ts:11` — "export function gitEnvironment(): NodeJS.ProcessEnv {"
- **[[c5]]** `prior-artifact` `.insrc/artifacts/LLD-56dbacf7c5b20de4-s8.json`
- **[[c6]]** `doc` `docs/plans/language-coverage-decisions.md:77` — "18. A language is declared complete only when every acceptance case passed and none was"
