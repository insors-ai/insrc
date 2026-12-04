<!-- insrc:artifact LLD-56dbacf7c5b20de4-s8 -->

# LLD: STORY-56dbacf7c5b20de4-s8 — Prove a language's support is complete with one shared suite

## Summary

**Epic:** `shared-language-coverage-foundation-reviews`
**HLD base run:** `wf-1796365658678-tibrqm`
**HLD effective hash:** `a299926f9605...`

This Story builds the one set of checks every language must pass to be called supported. A language brings only example repositories and a statement of what an audit of each should find; the suite checks detection, direct and transitive dependencies, what gets sent to the advisory service and that gaps stop the review. A check that needs a missing tool is reported as skipped, and a language with any skipped or failed check is not declared complete.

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

**Does not apply**: No other Story of this Epic has an approved BUILD, so there is nothing built to analyse. The drafted, unapproved designs of s1 to s7 and s9 are read as design inputs.

## 2. HLD context

> See **HLD-56dbacf7c5b20de4** § 2. Framework summary

**Rollout phase:** Phase F — the shared acceptance suite
**Owns:** `sc12` (Shared acceptance suite)
**Consumes:** `sc1` (LanguageUnit contract), `sc2` (Coverage ledger vocabulary), `sc3` (Coordinate, provenance, graph and version model), `sc4` (Known-ecosystem marker catalogue), `sc5` (Gathering contract), `sc6` (Coverage report), `sc7` (Stop decision and required coverage), `sc8` (Advisory client and mirror declarations), `sc9` (Tooling permission gate), `sc10` (Repository contents query), `sc11` (Audit runner)

**Adjacent scope (owned by other stories — do NOT implement here):**
- `s1`: The descriptor schema and its checker, the registry's storage and refusal messages, the schema-version rule, the default tooling session provider that refuses everything, the named version schemes behind VersionComparers, the contents and versioning of the marker catalogue, and the draft Gradle and Go units used in tests to check the schema before it is frozen. — owns `sc1`, `sc2`, `sc3`, `sc4`
- `s2`: How the walk visits the repository (skip directory names, links not followed, depth bound, unreadable folders recorded), how claims are attributed, how a hook is guarded and abandoned at its declared time limit and its session closed, how a changed checkout is recorded as a failure, how files read are tracked, and the sort that makes registration order irrelevant. — owns `sc5`
- `s3`: The rules that put each entry under exactly one heading, heading wording, the explicit all-audited line and the rendered text. It reads only the ledger. — owns `sc6`
- `s4`: The definition of which causes stop and which are limits, the wording of what is missing, how the required-coverage setting is stored in the repository's entry, validated and read, and the refusal to treat an unreadable setting as empty. It only decides: it calls no gatherer or service and is wired into no review. — owns `sc7`
- `s5`: The advisory service choice and batching, the provenance-to-outcome rules, how mirror declarations are stored and read, matching a version against an affected range with the unit's comparer, and the retry and timeout behaviour that makes a lookup unavailable. — owns `sc8`
- `s6`: The permission setting and its default, the isolated runner behind a session (private workspace, read-only checkout, environment), the check that the checkout is unchanged on close, and the guidance that tells the user how to enable permission. — owns `sc9`
- `s7`: How the build gate, the package tool and the analyzer are switched to the contents query for described languages while keeping their present paths for npm, pip-family and cargo until each is migrated, characterization tests that pin those paths, and tests that show the contents query and gathering give the same claims for a described language. — owns `sc10`
- `s9`: The order of the audit; how each advisory outcome becomes a ledger entry; how the content identity is computed with the existing content-identity function before and after the audit and over which files; changing the review rounds and report to take a complete audit where they take the previous collector's evidence today (identity re-verification and receipt identity, matched advisories as findings, the coverage section and limits where the unverified list is); the stopped response of the security review step; removing the handler's call to the previous collector, with no flag. The previous collector and its helpers are left in the repository unused by the review, for the TypeScript, Python and Rust epics to reuse or delete. — owns `sc11`

## 3. Contract details

**Surface level:** internal-shared

### 3.1 `AcceptanceSuite.run`

```typescript
run(unit: LanguageUnit, fixtures: readonly AcceptanceFixture[], parts: AuditRunnerParts): Promise<AcceptanceReport>
```

**Parameters:**
- `unit: LanguageUnit` — The language being proven.
- `fixtures: readonly AcceptanceFixture[]` — At least one example repository for each ecosystem of the language's pinned roster, each naming the tool it needs when it needs one.
- `parts: AuditRunnerParts` — The shared parts under test: catalogue, gathering, stop rule and reporter are used as given, the gate for fixtures that need a tool, and the advisory client for the live case.

**Returns:** `Promise<AcceptanceReport>` — One result for every applicable case and whether the language may be declared complete.

**Preconditions:**
- It runs in a test process with the git tools registered, one run at a time.
- parts.gates permits tooling for the temporary copies the suite makes when a fixture needs a tool.

**Postconditions:**
- A refused registration gives a failed description case and every fixture case failed as not run.
- Each fixture's repository is copied to a temporary committed repository that is removed afterwards; the fixture is never written.
- Offline cases use a registry holding only the unit, the advisory client over a stand-in service and the mirrors the fixture declares; no request leaves the machine except in the live case.
- Every applicable case gives exactly one result, in a fixed order; a case that throws is 'failed' with the message and the others still run.
- A case that needs a tool that is not found, or a sandbox that cannot run here, is 'skipped' with the reason, never 'passed'.
- declaredComplete is true only when there is at least one result and every result is 'passed'.
- The repository registration seam the suite sets is reset before it returns.

## 4. Data model changes

### 4.1 `AcceptanceFixture, AcceptanceCaseResult, AcceptanceReport, AcceptanceSuite` — new

The sc12 types exactly as sketched, in an acceptance module of language-coverage that only tests import.

**Call sites:**
- `src/workflow/security-review/__tests__/run-security-review-orchestrator.test.ts:41-57`

### 4.2 `fixture folder (internal)` — new

repositoryRoot is a folder named repository; beside it are expected.json and a folder broken whose files, laid over a copy, make a graph impossible to establish. expected.json states the projects (directory, project kind), each project's dependencies (ecosystem, name, version, direct, source, registry host), advisories (id, ecosystem, name, introduced, fixed, whether the installed version is affected) and any declared mirrors. A fixture is valid only with at least one direct and one transitive public dependency, one dependency that is not public, an advisory that affects a transitive dependency, one that does not affect an installed version, a non-empty broken folder, and needsTool when a project's graph needs tooling.

**Call sites:**
- `docs/testing.md`

### 4.3 `case list (internal)` — new

Once per run: description accepted by the registry; every auditable project kind has a fixture. Per fixture: fixture valid; claiming finds exactly the expected projects; the contents query gives the same projects with the described test naming and commands; gathering establishes every expected project with exactly the expected dependencies; an audit with one narrow target completes with a stable, re-verifiable identity, every expected dependency in the coverage, affected ones matched, unaffected ones clean and non-public ones not checked or in the repository; the package names sent are exactly the public ones; an unreachable service stops it naming every public dependency; an advisory whose range the unit cannot order stops it as uncomparable; the broken overlay stops it as not established or failed in that project; an added marker of an ecosystem the unit does not claim stops it as unrecognised; for tooling projects a refusing gate stops it as refused; and a live case against the real service finds every public dependency answered, recording the count and time taken. Which cases apply follows only from the description and needsTool.

**Call sites:**
- `src/workflow/security-review/__tests__/collect-dependency-advisories.live.test.ts:20-45`

### 4.4 `skip and completeness rule (internal)` — new

needsTool is looked for as a program on the search path outside the fixture. Without it, or when the gate answers 'unavailable', every case that runs the tool is skipped; claiming, contents, foreign-marker and refused-tooling cases still run. 'permission-off' or 'setting-unreadable' from the given gate is a failure of the harness. The live case runs only with INSRC_LIVE_TESTS=1 and is otherwise skipped. Any skipped result keeps declaredComplete false.

**Call sites:**
- `src/workflow/security-review/__tests__/hostile-repository.live.test.ts:37`

### 4.5 `stand-in advisory service (internal)` — new

A transport given to the advisory client that answers from the fixture's advisories, records every package name asked, and can be told not to answer.

**Call sites:**
- `docs/testing.md`

### 4.6 `acceptance report text (internal)` — new

A rendering of AcceptanceReport as markdown: the language, whether it is declared complete with counts of passed, failed and skipped, and each case with its status and detail, including the platform, whether live tests were on and whether each needed tool was found. A language epic writes it from its run and attaches it as evidence to its build record.

**Call sites:**
- `docs/testing.md`

### 4.7 `language proof guidance` — new

docs/testing.md gains a section on the fixture folder, running the suite with and without live tests, and attaching the report to a language epic's approval.

**Call sites:**
- `docs/testing.md`

## 5. Interaction with shared contracts

| Contract | Role | How |
| :--- | :--- | :--- |
| `sc12` | implements | Implements AcceptanceSuite and defines the fixture folder, case list and rules. |
| `sc1` | consumes | Registers the unit alone in a fresh registry and reads its description to decide which cases apply. |
| `sc2` | consumes | Checks entry states and causes. |
| `sc3` | consumes | Compares dependencies, direct flags and sources, and uses the unit's version ordering through the advisory client. |
| `sc4` | consumes | Picks a marker file the catalogue knows and the unit does not claim. |
| `sc5` | consumes | Calls claim and gather on the fixture copy. |
| `sc6` | consumes | Reads the coverage section of each audit outcome. |
| `sc7` | consumes | Uses the given evaluator and an empty required-coverage declaration. |
| `sc8` | consumes | Builds the advisory client over the stand-in transport and uses the given client for the live case; relies on s5 exporting its factory with the transport injectable. |
| `sc9` | consumes | Uses the given gate for tool fixtures and a refusing gate for the refusal case; relies on s6's factory accepting the permission reader so a harness can permit a temporary copy. |
| `sc10` | consumes | Builds the contents query over the same parts through s7's factory. |
| `sc11` | consumes | Creates the audit runner from the adjusted parts and runs it for the review cases. |

## 6. Error paths

**Error cases**

- **The registry refuses the unit.** (recoverable)
  - Detection: register returns a refusal.
  - Response: The description case fails with the missing and inconsistent parts; every fixture case is failed as not run.
  - User impact: The language epic sees exactly what to complete.
- **A fixture folder is missing, expected.json is unreadable or of the wrong shape, or it does not meet the validity rule.** (recoverable)
  - Detection: The folder and file are read inside a guard and each field and rule is checked before any other case.
  - Response: The fixture's validity case fails naming what is wrong; its other cases are failed as not run.
  - User impact: A thin fixture cannot make a language look complete.
- **The temporary repository cannot be made: the copy or git fails.** (recoverable)
  - Detection: Each step is inside a guard and git's exit is checked.
  - Response: The fixture's cases fail with the reason; the temporary folder is removed.
  - User impact: The run names the environment problem.
- **A case's own code, a hook or a shared part throws.** (recoverable)
  - Detection: Each case runs inside a guard.
  - Response: That case is failed with the message and the rest still run.
  - User impact: All failures are seen in one run.
- **A needed tool is not found or no sandbox can run on this platform.** (recoverable)
  - Detection: The search path is searched for needsTool, and the gate's refusal reason is read.
  - Response: The cases that run the tool are skipped with the reason.
  - User impact: The language is not declared complete on this machine.
- **The given gate refuses with permission-off or setting-unreadable for a temporary copy.** (recoverable)
  - Detection: The refusal reason is read before the tool cases.
  - Response: Those cases fail saying the harness must give a gate that permits its temporary copies.
  - User impact: A mis-built harness is not mistaken for a missing tool.
- **The live service does not answer or leaves a public dependency unanswered.** (recoverable)
  - Detection: The live audit stops or has an unavailable or uncomparable entry.
  - Response: The live case fails naming the packages.
  - User impact: The report cannot declare completeness until a live run succeeds.
- **A temporary copy cannot be removed.** (recoverable)
  - Detection: The removal rejects inside a guard.
  - Response: The failure is logged and added to the fixture's validity result detail; results are not changed.
  - User impact: A leftover temporary folder is visible in the report.

**Edge cases**

| Input | Expected |
| :--- | :--- |
| No fixtures. | The roster case fails for every auditable project kind; not declared complete. |
| A unit with a project kind that is not auditable. | No fixture is demanded for it; the kind is listed in the roster case's detail. |
| A unit whose graphs come only from files. | No refused-tooling case; no program other than git runs. |
| Two fixtures for one ecosystem. | Both run; case ids name the fixture folder. |
| A fixture with needsTool on a machine without the tool. | Claiming, contents, foreign-marker and refused-tooling cases run; the others are skipped. |
| Live tests not enabled. | Every live case is skipped and the language is not declared complete. |
| A unit that marks a private dependency as public-registry. | The graph and names-sent cases fail naming the dependency. |
| A unit that claims every marker file the suite might add. | The foreign-marker case fails saying no unclaimed marker was available. |

**Invariants to preserve**

- Live services are used only with INSRC_LIVE_TESTS=1; an ordinary run enables none. [[c1]]
- A test whose real tool is absent is skipped, never passed. [[c2]]
- The repository registration seam is reset to the real registry after use. [[c3]]

## 7. Test strategy

**Test framework:** `node:test with node:assert/strict, run through npm test`

**Test levels**

- **unit** — Prove the suite's own rules with stand-in parts.
  - Subjects: `fixture validity: each rule broken in turn`, `case applicability from the description and needsTool`, `skip rules: tool absent, sandbox unavailable, live off; permission-off is a failure`, `declaredComplete: all passed, one skipped, one failed, no results`, `guarding: a throwing case, a failed copy, a refused registration`, `the registration seam is reset and the temporary copy removed`, `the report text`
  - Fixtures: `stand-in parts and a stand-in tool lookup`
- **integration** — Run the whole suite over a small made-up language with the real shared parts and prove it passes good support and names each kind of bad support.
  - Subjects: `a correct files-only test language with two ecosystems passes every offline case, with only the live case skipped`, `faulty variants each fail the expected case: missed project, missing transitive dependency, wrong direct flag, private marked public, ordering that reads an affected version as clean, broken overlay that still establishes`, `a tooling test language: with a present tool and a permitting gate on a machine with a sandbox it passes; without the tool its tool cases are skipped`, `a second test language reuses the same cases with only new fixtures`
  - Fixtures: `test-only language units and fixture folders`, `temporary git repositories`
- **contract** — Pin the sc12 shapes and where the module may be imported.
  - Subjects: `AcceptanceReport and AcceptanceCaseResult status values`, `no non-test module imports the acceptance module`
- **live** — Prove the live case against the real advisory service.
  - Subjects: `with INSRC_LIVE_TESTS=1 the test language's public packages are all answered and the count and time are recorded`

**Acceptance mapping**

| Criterion | Proving tests |
| :--- | :--- |
| `ac25` | `integration: a correct files-only test language with two ecosystems passes every offline case`, `integration: faulty variants each fail the expected case` |
| `ac26` | `unit: skip rules: tool absent, sandbox unavailable, live off`, `unit: declaredComplete: all passed, one skipped, one failed, no results`, `integration: a tooling test language without the tool has its tool cases skipped` |
| `ac27` | `integration: a second test language reuses the same cases with only new fixtures` |

## 8. Migration

**State before:** There is no shared way to prove a language's support: no acceptance suite or language-coverage module exists, and each real-tool test gates and skips itself. Bundles: test conventions, live-test skipping, fixture repositories, existing harness search.

**State after:** A test-only acceptance module runs one fixed case list over any language's fixture folders and returns a report that declares completeness only when every case passed; docs/testing.md says how a language epic uses it. No production behaviour changes.

**Zero downtime:** yes — **Data rewrite:** no

**Steps**

1. Add the sc12 types, fixture validation, case list, skip and completeness rules, stand-in advisory service and report text in the acceptance module, with their unit tests. Needs the pieces of s1 to s7 and s9 built and their factories exported. — ↩ rollbackable
2. Add the test-only language units and fixture folders and the integration and gated live tests that prove the suite. — ↩ rollbackable
3. Add the language proof section to docs/testing.md. — ↩ rollbackable

**Backward compat:** Additive: no existing interface, data or behaviour changes.

## 9. Alternatives considered

### 9.1 a1: Fixed cases over fixture folders with declared expectations — **CHOSEN**

One module holds the case list; a language supplies fixture folders that state what the audit should find, and run returns the report.

The suite implements sc12. A fixture is a folder holding the repository, a file declaring the expected projects, dependencies, advisories and mirrors, and an overlay that breaks the graph. For each fixture the suite copies the repository into a temporary committed repository and runs a fixed list of cases: detection and the contents query by claiming, direct and transitive dependencies by gathering, review integration, privacy and the stops through the audit runner. It swaps into the given parts a registry holding only the unit under test and the real advisory client over a stand-in service, uses the given parts' gate for fixtures needing a tool, and runs one live case only when live tests are enabled. Which cases apply follows from the description alone. A language is declared complete only when every case passed, none was skipped and every auditable project kind has a fixture; a text rendering of the report is attached to the language epic's build.

### 9.2 a2: Shared assertion helpers, cases written per language

The suite offers checking helpers and each language writes its own test file calling them.

Helpers check a gather result, an audit outcome and a stop against expectations passed in code. Each language epic writes tests that build its repositories, call the audit and use the helpers, and assembles an AcceptanceReport from its own results.

**Rejected because:** Each language would choose its own cases and apply its own skip and completeness rules, so the evidence would not be the same and ac27 and k8 are not met.

### 9.3 a3: Golden coverage report

Each fixture stores the expected coverage text and the suite compares the audit's output with it.

For each fixture the suite runs the audit over a stand-in service and compares the rendered coverage and the stop reasons with stored expected text, plus one broken fixture expecting a stop.

**Rejected because:** Rendered text shows neither direct and transitive flags nor what was sent to the service, and goldens can be regenerated from wrong behaviour, so ac25, k3 and k7 are not proven.

## 10. References

- **[[c1]]** `doc` `docs/testing.md:41` — "Explicit `INSRC_LIVE_TESTS=1` uses serial file admission to preserve the"
- **[[c2]]** `code` `src/workflow/security-review/__tests__/hostile-repository.live.test.ts:37` — "const live = process.env['INSRC_LIVE_TESTS'] === '1' && process.platform !== 'win32';"
- **[[c3]]** `code` `src/workflow/security-review/content-identity.ts:44` — "export function _setContentIdentityDepsForTests(fn?: (repoPath: string) => Promise<boolean>): void {"
- **[[c4]]** `prior-artifact` `.insrc/artifacts/HLD-56dbacf7c5b20de4.json`
- **[[c5]]** `prior-artifact` `.insrc/artifacts/DEF-56dbacf7c5b20de4.json`
- **[[c6]]** `doc` `docs/epics/shared-language-coverage-foundation-reviews-E2026120356dbacf7/S009/LLD.md`

## 11. Open questions

- s1 to s7 and s9 designs must export their factories or instances so a harness can assemble the shared parts.
- s5 design: the advisory client's factory must be exported with the transport injectable.
- s6 design: the permission gate's factory must accept the permission reader, so a harness can permit a temporary fixture copy without writing the daemon's repository settings.
- Any skipped case keeps a language undeclared, including the live advisory case: completeness needs a run with INSRC_LIVE_TESTS=1 on a machine with the language's tools, and for tooling projects a Linux machine with the sandbox. Confirm.
- Every fixture must hold a non-public dependency, a transitive dependency and a broken overlay. Confirm each planned ecosystem can supply them, or name the exceptions.
