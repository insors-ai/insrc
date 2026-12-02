<!-- insrc:artifact LLD-5324e04f06fc2842-s1 -->

# LLD: STORY-5324e04f06fc2842-s1 — Add a language by describing it once

## Summary

**Epic:** `shared-language-coverage-foundation-reviews`
**HLD base run:** `wf-1796226365523-gyhua2`
**HLD effective hash:** `8a501020ee83...`
**Tracker:** [insors-ai/insrc#486](https://github.com/insors-ai/insrc/issues/486)

This Story adds a new module beside review-round that holds the shared vocabulary every later language Story builds on: the language unit (a data descriptor plus hooks), the coverage vocabulary and the dependency coordinate and provenance types. It adds a registry that accepts a unit only when its descriptor is complete and consistent and otherwise refuses it with the exact parts that are missing or inconsistent, and a default tooling-session provider that refuses every request so nothing can run project code until a later Story supplies the permission gate. It builds no dispatcher, report, stop rule, advisory client or permission gate, and it changes no existing review path.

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

**Does not apply**: s1 is the first Story of the Epic and no other Story has an approved BUILD yet.

## 2. HLD context

> See **HLD-5324e04f06fc2842** § 2. Framework summary

**Rollout phase:** Phase A — shared vocabulary and the language unit contract
**Owns:** `sc1` (LanguageUnit contract), `sc2` (Coverage vocabulary), `sc3` (Coordinate and provenance model)

**Adjacent scope (owned by other stories — do NOT implement here):**
- `s2`: How the repository is walked (skip lists, symbolic links, bounds), how claims are collected and attributed, how a unit's failure is caught and turned into a UnitRun, and the deterministic sort that makes registration order irrelevant. — owns `sc4`
- `s3`: Grouping rules that place each entry under exactly one heading, the wording of the headings and the explicit 'all audited' line, and the rendering used by the review report. — owns `sc5`
- `s4`: The evaluation order for stops, the wording that names what is missing and what would resolve it, how declared limits are kept out of the stop path, how the required-coverage setting is stored, validated and read from the repository's own entry, the refusal to treat an unreadable setting as empty, and wiring the stop into the security review so it applies from the first release. — owns `sc6`
- `s5`: The advisory service choice and its request batching, the provenance-to-outcome mapping, the mirror declaration setting, the per-scheme matching of an installed version to an affected range, and the retry and timeout behaviour that decides when a lookup is 'unavailable'. — owns `sc7`
- `s6`: The permission setting row and its default, the private workspace layout and the way the checkout is made read-only for the run, the environment given to a tooling run, the check that the checkout is unchanged afterwards, and the guidance text that tells the user how to enable permission. — owns `sc8`
- `s7`: How each of the four tools is switched to read the contents query, the legacy markers that keep npm, pip-family and cargo on their present paths until migrated, and the tests that show the four tools agree for a language described once. — owns `sc9`
- `s8`: The case list and its fixture layout, how a missing real tool turns a case into a skipped result, the rule that a language is not declared complete from skipped cases alone, and the report format language epics attach to their approvals. — owns `sc10`

## 3. Contract details

**Surface level:** internal-shared

### 3.1 `LanguageRegistry.register`

```typescript
register(unit: LanguageUnit): RegistrationOutcome
```

**Parameters:**
- `unit: LanguageUnit` — The descriptor and hooks of one language, as the HLD sketches them in sc1.

**Returns:** `RegistrationOutcome` — { registered: true, languageId } when the unit was stored; { registered: false, refusal } otherwise, where refusal.missing names every required part that is absent or empty and refusal.inconsistent names every rule the unit breaks.

**Errors:**
- `none thrown for a refused unit` when A unit that fails any check is returned as a refusal; nothing is stored and the language is not treated as supported.
- `refusal with missing ['descriptor']` when The value passed is not an object with a descriptor and hooks (a trust-boundary check, because units are written by language epics).

**Preconditions:**
- The registry exists; registration order does not matter to any result.

**Postconditions:**
- A refused unit is not stored and not returned by units().
- missing lists any of: languageId, claims (at least one rule), projects (at least one project kind), testFileNaming (at least one pattern), versionScheme, resultFormat, and a typecheckCommand or testCommand key that is absent (null is allowed, an absent key is not).
- inconsistent lists any of: a schemaVersion the registry does not know (the version is named); a claim rule whose projectKind is not among the descriptor's projects; a project kind with graphSource 'tooling' and no resolveWithTooling hook; a project kind that is auditable with graphSource 'files' and no readGraph hook; versionScheme 'custom' with no compareVersions hook; a testFileNaming entry that is not a valid regular expression; a typecheckCommand or testCommand that is an empty list; a languageId that is already registered.
- Two units whose claim rules name the same file name are both accepted; claim rules are not compared across units.

### 3.2 `LanguageRegistry.units`

```typescript
units(): readonly LanguageUnit[]
```

**Returns:** `readonly LanguageUnit[]` — Every registered unit, sorted by languageId, so the result does not depend on registration order.

**Postconditions:**
- The returned list is a copy; changing it does not change the registry.
- Units are returned as registered; the registry does not alter a descriptor.

### 3.3 `ToolingSessionProvider.sessionFor`

```typescript
sessionFor(project: ClaimedProject): ToolingSession | ToolingRefusal
```

**Parameters:**
- `project: ClaimedProject` — The claimed project a tooling run would be for.

**Returns:** `ToolingSession | ToolingRefusal` — The default implementation this Story ships always returns a refusal with reason 'permission-off' and a detail that says project tooling is not permitted, so a unit's tooling hook can never obtain a session until the permission gate (a later Story) replaces it.

**Postconditions:**
- The default implementation never returns a ToolingSession and never starts a process.

## 4. Data model changes

### 4.1 `LanguageDescriptor, ClaimRule, ProjectKindDescriptor` — new

The data half of a language unit, exactly the fields of sc1: language id, schema version, claim rules (file name, manifest or lockfile, project kind), skipped directories, project kinds (graph source 'files' or 'tooling', auditable or not), test-file naming patterns as regular-expression sources, typecheck and test commands as argument lists or null, result format, and version scheme. It replaces the facts held today as MANIFEST_FILES and SKIP_DIRS in the security review, PROJECT_MARKERS, PROJECT_TYPE_GUIDANCE and PROJECT_TEST_FILE in the build gate, and the test-file patterns in the analyzer. Each ClaimRule names a project kind that must exist in the same descriptor; a project kind is claimed by one or more rules.

**Call sites:**
- `src/workflow/security-review/dependency-advisories.ts`
- `src/daemon/steps/build-step/validation-checks.ts`
- `src/analyze/explore/test-locate.ts`

### 4.2 `ClaimedProject, RepositoryFiles` — new

ClaimedProject records one directory a unit claims (language id, project kind, repository-relative directory, manifests, lockfiles). RepositoryFiles is a read-only view of repository files (list a directory, read a file) that a unit's file-reading hook is given. Both are defined here because sc1 uses them, and are consumed by the dispatcher and the other Stories.

**Call sites:**
- `src/workflow/security-review/dependency-advisories.ts`

### 4.3 `LanguageHooks, LanguageUnit, RegistrationRefusal, RegistrationOutcome` — new

LanguageHooks holds three optional hooks (read a graph from files, resolve with tooling, compare versions). LanguageUnit pairs one descriptor with one set of hooks. RegistrationOutcome is a registered result or a refusal that carries two lists of part names. No hook is called by this Story.

**Call sites:**
- `src/workflow/review-round/evidence-provider.ts`

### 4.4 `ToolingRequest, ToolingResult, ToolingSession, ToolingRefusal, ToolingSessionProvider, SettingUnreadable` — new

The tooling-session types a unit's tooling hook is given and the marker for a per-repo setting that could not be read, defined here so every later Story that uses them can depend only on s1. The default provider returns ToolingRefusal with reason 'permission-off'.

**Call sites:**
- `src/daemon/steps/build-step/command-setting.ts`

### 4.5 `CoverageState, NotCheckedReason, CoverageEntry, StopKind, StopReason` — new

The coverage vocabulary of sc2, as sketched: seven states, five not-checked reasons, an entry with language id (or null), path, subject, state, optional reason and a detail that is never empty for a non-audited state, and the stop kinds and reason. Types only; nothing here builds or renders entries.

**Call sites:**
- `src/workflow/security-review/collect-dependency-advisories.ts`

### 4.6 `SourceKind, VersionSchemeId, Coordinate, ResolvedDependency, VersionOrder, GraphOutcome` — new

The coordinate and provenance vocabulary of sc3, as sketched: eight source kinds, seven version-scheme ids (the six named ones and 'custom'), a coordinate, a resolved dependency with its source kind, the four-valued version order, and the graph outcome a hook returns (established or not, with a reason when not). Types only; version matching is the advisory Story's.

**Call sites:**
- `src/workflow/security-review/collect-dependency-advisories.ts`

## 5. Diagrams

- [ER model](./er-model.html)

## 6. Interaction with shared contracts

| Contract | Role | How |
| :--- | :--- | :--- |
| `sc1` | implements | This Story is the owner of sc1 and defines every type in its sketch (descriptor, claim rule, project kind, claimed project, repository files, hooks, unit, refusal, outcome, registry, tooling request, result, session, refusal and provider, and the unreadable-setting marker) plus the registry and the default refusing provider. The sketch is used as written; the only addition is behaviour for the checker's missing and inconsistent lists. |
| `sc2` | implements | Owner of sc2: defines the coverage and stop vocabulary as type declarations exactly as sketched. It adds no behaviour; the ledger, report and stop rule belong to s2, s3 and s4. |
| `sc3` | implements | Owner of sc3: defines the coordinate, source-kind, version-scheme and graph-outcome types as sketched. The named version schemes are ids only; the comparison rules for each are the advisory Story's (s5), and a unit that needs its own rules uses the 'custom' scheme with a compareVersions hook. |

## 7. Error paths

**Error cases**

- **A unit is registered with a missing required part (no claim rules, no project kinds, no test-file naming, no version scheme, no result format, or an absent typecheck or test command key).** (recoverable)
  - Detection: register runs the descriptor check before storing anything and collects every required part that is absent or empty into the missing list; it does not stop at the first.
  - Response: Returns { registered: false, refusal } with the language id (or an empty id when that is what is missing) and every missing part named; nothing is stored.
  - User impact: The language epic's author sees all gaps in one refusal and the language is not treated as supported, so no review claims it.
- **A unit's descriptor contradicts itself or its hooks (a claim rule names a project kind that is not in the descriptor; a 'tooling' project kind with no resolveWithTooling hook; an auditable 'files' project kind with no readGraph hook; version scheme 'custom' with no compareVersions hook; an empty typecheck or test command list).** (recoverable)
  - Detection: The same pass cross-checks descriptor fields against each other and against which hooks are present and appends one named entry per broken rule to the inconsistent list.
  - Response: Refusal with the inconsistent entries named; nothing is stored.
  - User impact: A unit that would claim a project it cannot establish a graph for is never registered, so the stop rule can rely on every registered unit being able to do what its descriptor says.
- **A unit declares a schema version the registry does not know (including a version that is not a positive whole number).** (recoverable)
  - Detection: The schema version is looked up in the registry's set of known versions before any other rule is applied to the unit.
  - Response: Refusal whose inconsistent list names the version that was given and the versions the registry knows; the other rules are still reported so the author sees everything in one pass.
  - User impact: A unit written for a newer schema is not half-understood; it is refused with the version named.
- **A test-file naming entry is not a valid regular expression.** (recoverable)
  - Detection: The checker compiles each entry once as a regular expression inside a guarded block and catches the failure; it never runs a pattern against a file name.
  - Response: The failing pattern is named in the inconsistent list and the unit is refused.
  - User impact: A malformed pattern is found at registration, not later in the build gate or the analyzer when it fails on a project.
- **A language id is registered a second time.** (recoverable)
  - Detection: register looks the id up in the registry's own store before storing.
  - Response: Refusal with the duplicate id named in the inconsistent list; the first unit stays registered and unchanged.
  - User impact: A second unit cannot silently replace the first, which would change what a review covers without anyone noticing.
- **A value that is not a unit is passed (null, a value with no descriptor or hooks), as can happen from code that is not type-checked.** (recoverable)
  - Detection: register checks that it received an object holding a descriptor object and a hooks object before reading any field.
  - Response: Refusal whose missing list is ['descriptor'] (or ['hooks']); register never throws for a bad unit.
  - User impact: A bad registration cannot crash the daemon at start-up; it is refused with a reason.
- **A unit's own object is changed after it was registered.** (terminal)
  - Detection: Not detected afterwards; prevented: the registry stores a frozen copy of the descriptor taken at registration (hooks are kept by reference), so a later change to the caller's object does not change what was validated.
  - Response: units() returns the stored frozen copies; an attempt to change one throws in strict mode.
  - User impact: What the registry validated is what every later reader sees; a unit cannot become inconsistent after the fact.
- **The default tooling-session provider is asked for a session.** (recoverable)
  - Detection: Every call to sessionFor reaches the default implementation, which has no other branch.
  - Response: Returns a ToolingRefusal with reason 'permission-off' and a detail saying project tooling is not permitted; it never throws and never starts a process.
  - User impact: A unit's tooling hook cannot run project code before the permission gate (a later Story) exists, which keeps k4 true from the first release.

**Edge cases**

| Input | Expected |
| :--- | :--- |
| Two units whose claim rules name the same file name (for example both claim build.gradle). | Both register; the registry does not compare claim rules across units, which is what lets a repository with two languages in one directory be run by both. |
| Units registered in different orders. | units() returns the same list sorted by language id, so nothing downstream depends on registration order. |
| A descriptor whose typecheck command or test command is null. | Accepted: null means the language gives no command, and the build gate reports that as 'none'; an empty list is the inconsistent case, not null. |
| A unit that supplies a compareVersions hook while its version scheme is a named one (for example 'semver'). | Accepted; the hook is ignored because only 'custom' uses it, and the registry does not refuse a harmless extra. |
| A unit with an auditable project kind whose graph source is 'files', no readGraph hook, and a second project kind that is not auditable. | Refused for the auditable one only; the non-auditable project kind needs no hook because it is only recognised, never audited. |
| A language id that differs only in case or has surrounding spaces from a registered one. | Treated as a different id (ids compare exactly) except that an empty or all-space id is missing; the checker does not normalise ids. |
| A descriptor with no skipped directories. | Accepted: skipDirectories may be empty. |
| A draft Gradle unit and a draft Go unit registered together in the tests. | Both register without refusal, which is the check that the schema can describe a no-lockfile Gradle build and a lockfile Go module before the schema is frozen. |

**Invariants to preserve**

- No existing review path changes: the security review, the package tool, the build gate and the analyzer keep reading their own tables until a later Story migrates them, and the existing npm, pip-family and cargo audits are untouched (k6). [[c3]]
- The EvidenceProvider contract and its registry type in review-round keep their present shape; the new module sits beside them and does not edit them. [[c1]]
- A per-repo setting that cannot be read is never treated as empty or as a default: SettingUnreadable carries that rule into the new vocabulary the same way BuildSettingUnreadable does for the build commands. [[c3]]
- The new module follows the neighbouring module's conventions: the copyright header block, plain interfaces, node:test tests in a __tests__ folder, and compile-time type tests in a __type-tests__ folder whose @ts-expect-error lines must really be errors. [[c2]]

## 8. Test strategy

**Test framework:** `node:test with node:assert/strict, run with `npx tsx --test` as the repository's build gate does, in __tests__ folders with *.test.ts files; compile-time type tests as *.typecheck.ts files in a __type-tests__ folder checked by tsc, as review-round does (src/workflow/review-round/__tests__/evidence-provider.test.ts and src/workflow/review-round/__type-tests__/finding.typecheck.ts).`

**Test levels**

- **unit** — Prove the descriptor check names every missing and every inconsistent part, and that the registry stores, refuses, sorts and freezes as the contract says.
  - Subjects: `the descriptor check (each missing-part rule and each inconsistent rule, alone and together)`, `LanguageRegistry.register (refused units are not stored, duplicate id, non-object value, frozen stored copy)`, `LanguageRegistry.units (sorted by language id, returned list is a copy)`, `the default ToolingSessionProvider (always a 'permission-off' refusal, never a session)`
  - Fixtures: `a minimal valid descriptor and hooks built in the test file`, `one broken copy of it per rule`
- **integration** — Prove the schema can describe two real, different ecosystems before it is frozen: a Gradle build with no lockfile whose graph needs tooling, and a Go module whose graph is read from files.
  - Subjects: `a draft Gradle unit and a draft Go unit registered together through the registry and read back with claim rules, project kinds, test-file naming and commands intact`
  - Fixtures: `draft Gradle and Go units written in the test file (descriptor data and stub hooks that are never called)`
- **contract** — Compile-time proof that the shared types keep their exact shapes for the six Stories that consume them.
  - Subjects: `LanguageDescriptor, ClaimRule, ProjectKindDescriptor, ClaimedProject, LanguageUnit, RegistrationOutcome, ToolingRefusal, CoverageEntry, ResolvedDependency and GraphOutcome field shapes (readonly, optional and union members)`
  - Fixtures: `a __type-tests__ file whose @ts-expect-error lines must each be a real error`

**Acceptance mapping**

| Criterion | Proving tests |
| :--- | :--- |
| `ac1` | `src/workflow/language-coverage/__tests__/draft-units.test.ts: the draft Gradle and Go units are registered and units() returns each unit's claim rules unchanged`, `src/workflow/language-coverage/__tests__/registry.test.ts: units() returns the claim rules exactly as registered` |
| `ac2` | `src/workflow/language-coverage/__tests__/draft-units.test.ts: the draft Gradle project kind states graph source 'tooling' and the draft Go project kind states 'files'`, `src/workflow/language-coverage/__tests__/descriptor-check.test.ts: a project kind with graph source 'tooling' and no resolveWithTooling hook is refused as inconsistent`, `src/workflow/language-coverage/__tests__/descriptor-check.test.ts: an auditable project kind with graph source 'files' and no readGraph hook is refused as inconsistent` |
| `ac3` | `src/workflow/language-coverage/__tests__/descriptor-check.test.ts: every missing required part is named in one refusal`, `src/workflow/language-coverage/__tests__/descriptor-check.test.ts: every inconsistent rule is named in one refusal, with the unknown schema version named`, `src/workflow/language-coverage/__tests__/registry.test.ts: a refused unit is not stored and is not returned by units()`, `src/workflow/language-coverage/__tests__/registry.test.ts: a duplicate language id is refused and the first unit stays registered`, `src/workflow/language-coverage/__tests__/registry.test.ts: a value that is not a unit is refused with 'descriptor' missing and does not throw` |
| `ac4` | `src/workflow/language-coverage/__tests__/registry.test.ts: two units that both claim build.gradle both register and both are returned` |
| `ac28` | `src/workflow/language-coverage/__tests__/descriptor-check.test.ts: version scheme 'custom' with no compareVersions hook is refused as inconsistent`, `src/workflow/language-coverage/__tests__/descriptor-check.test.ts: a named version scheme is accepted with no compareVersions hook`, `src/workflow/language-coverage/__tests__/draft-units.test.ts: the draft Gradle unit names the 'maven' scheme and the draft Go unit names 'go-module'` |
| `ac29` | `src/workflow/language-coverage/__tests__/draft-units.test.ts: the draft Go unit's test-file naming, typecheck command, test command and result format are returned unchanged`, `src/workflow/language-coverage/__tests__/descriptor-check.test.ts: a null typecheck or test command is accepted and an empty list is refused`, `src/workflow/language-coverage/__tests__/descriptor-check.test.ts: a test-file naming entry that is not a valid regular expression is refused and named` |

## 9. Migration

**State before:** Language and ecosystem knowledge is written separately in the security review (manifest and lockfile tables and a skip list in dependency-advisories.ts), the package tool, the build gate (project markers, per-type typecheck and test text and test-file patterns in validation-checks.ts) and the analyzer (test-file patterns in test-locate.ts), and the build commands are read from the repository's own entry in repo-config by command-setting.ts. There is no module in src/workflow that describes a language, no shared coverage vocabulary and no tooling-session type; review-round holds only the EvidenceProvider contract and the security-finding types, and nothing in it is about languages.

**State after:** A new language-coverage module sits beside review-round and holds the shared vocabulary (language unit contract, coverage vocabulary, coordinate and provenance types), a registry that accepts only complete and consistent units and refuses the rest with the missing and inconsistent parts named, and a default tooling-session provider that refuses every request. Nothing in the existing review paths calls the new module yet, and no existing table is changed or removed.

**Zero downtime:** yes — **Data rewrite:** no

**Steps**

1. Add the new module as a sibling of review-round with the type declarations for sc1, sc2 and sc3 and a version-scheme id table; no other file changes. — ↩ rollbackable
2. Add the registry with its descriptor check and the default refusing tooling-session provider; register nothing in it. — ↩ rollbackable
3. Add the unit tests, the draft Gradle and Go unit tests and the compile-time type tests, and run them with the build gate's own command. — ↩ rollbackable

**Backward compat:** No existing behaviour changes. The security review, the package tool, the build gate and the analyzer keep reading their own tables, the existing npm, pip-family and cargo audits are untouched (k6), and the EvidenceProvider contract is not edited. The new module is additive: nothing imports it until s2 and later Stories do, so removing it again leaves the repository as it is today.

## 10. Alternatives considered

### 10.1 a1: Plain interfaces with a hand-written descriptor check — **CHOSEN**

The three contracts are TypeScript interfaces in a new language-coverage module, and the registry validates a descriptor with ordinary code that returns the missing and inconsistent parts.

A new sibling directory under src/workflow holds the contract types as plain TypeScript interfaces and type aliases exactly as the HLD sketches them (sc1, sc2, sc3), a version-scheme table for the named schemes, a registry that stores units, a checker that inspects a descriptor and a unit's hooks and returns the list of missing parts and the list of inconsistent parts, and a default tooling-session provider that always refuses. Registration calls the checker, stores the unit only when both lists are empty, and otherwise returns a refusal that names every entry in both lists.

This follows how review-round is built (plain interfaces, one file per concern, node:test tests and compile-time type tests) and adds no dependency. The cost is that the shape rules (required fields, allowed values, schema version) are written as code, so a new descriptor field needs an edit to the interface and to the checker, and a reader cannot export the shape for use outside TypeScript.

### 10.2 a2: A JSON Schema for the descriptor, checked with ajv, plus a code consistency check

The descriptor's shape is a JSON Schema constant validated with ajv, which the repository already depends on, and only the descriptor-versus-hooks rules are written as code.

The descriptor shape (required fields, allowed values, array and string forms) is one JSON Schema constant. Registration validates the descriptor against it with ajv, turns each ajv error into a named missing or inconsistent part, and then runs a small code check for what a schema cannot say: a graph source of 'tooling' needs a tooling hook, a custom version scheme needs a compare hook, every claim rule names a project kind that exists, and an unknown schema version is refused with the version named. The contract types remain TypeScript interfaces for the compiler.

The schema is then the single description of the descriptor's shape and can be exported to other tools. The cost is a second statement of the shape (the interface for the compiler and the schema for the validator) that must be kept in step, an error-mapping layer from ajv's wording to the refusal messages ac3 requires, and a dependency on ajv's behaviour for a check that is otherwise a few dozen lines.

**Rejected because:** Meets the criteria but adds a second statement of the descriptor shape and an error-mapping layer that ac3's exact wording makes costly, for a benefit (exporting the shape) nobody in the Epic asked for.

### 10.3 a3: A define-time builder that validates when a unit is written

A language author calls a builder function that validates the unit at definition time and returns a frozen unit; the registry accepts only units the builder produced.

Instead of validating at registration, the contract exposes a builder that takes the descriptor and hooks, runs the checks, and returns either a frozen unit or a refusal. The registry then accepts only builder output, so an unvalidated object cannot be registered. The builder holds the same checks as a1 (missing parts, inconsistent parts, schema version).

This moves the failure to the place the language author writes the unit, which can read better in a language epic's own tests. It does not change what is checked, adds a second entry point (the builder and the registry both guard the contract), and the Story's acceptance criterion says the refusal happens when the unit is registered, so registration would still have to re-check or trust a brand on the object.

**Rejected because:** Adds a second entry point and a brand the registry must trust or re-check, and moves refusal away from the registration moment ac3 names.

## 11. References

- **[[c1]]** `code` `src/workflow/review-round/evidence-provider.ts` — "export type EvidenceProviderCategory = 'secret-scan' | 'sast' | 'dependency-sbom' | 'iac-container' | 'language-native';"
- **[[c2]]** `code` `src/workflow/review-round/__tests__/evidence-provider.test.ts` — "import { describe, it } from 'node:test';"
- **[[c3]]** `code` `src/daemon/steps/build-step/command-setting.ts` — "export class BuildSettingUnreadable extends Error {"
- **[[c4]]** `code` `src/workflow/security-review/dependency-advisories.ts` — "const MANIFEST_FILES: ReadonlyArray<readonly [string, Manager]> = ["
- **[[c5]]** `code` `src/daemon/steps/build-step/validation-checks.ts` — "const PROJECT_MARKERS: ReadonlyArray<readonly [Exclude<ProjectType, 'unknown'>, readonly string[]]> = ["
- **[[c6]]** `code` `src/analyze/explore/test-locate.ts` — "const TEST_STEM_RX = /^(test_|spec_)|(_test|_spec)$/i;"
- **[[c7]]** `code` `src/workflow/security-review/collect-dependency-advisories.ts` — "const MANAGER_MODE: Record<Manager, PerManagerMode> = {"

## 12. Open questions

- Item cd3: s4 api errors entries name refusal outcomes, not thrown error classes, because none of the three APIs throws; confirm that is acceptable for the 'concrete error type' check.
- Item dm1: callSites collect-dependency-advisories.ts and test-locate.ts are not in this LLD's s1 bundles (they appear only in the Epic's earlier context); the entities are new, so callSites name the existing places whose facts they replace.
- Item alt2: the alternatives are scored against ac1 to ac29 and sc1 to sc3 but not against each Epic constraint k1 to k11 one by one.

## Resolved questions

- `qb8c6b2c2` — Item cd3: s4 api errors entries name refusal outcomes, not thrown error classes, because none of the three APIs throws; confirm that is acceptable for the 'concrete error type' check.
  - **resolved**: Accept as is: the declared error types are the refusal types — User chose option A in chat: none of the three APIs throws by design. For LanguageRegistry.register the declared error type is RegistrationRefusal (inside RegistrationOutcome); for ToolingSessionProvider.sessionFor it is ToolingRefusal. The LLD text stays as written. _(2026-12-02T17:24:10.148Z)_
- `q870cce4f` — Item dm1: callSites collect-dependency-advisories.ts and test-locate.ts are not in this LLD's s1 bundles (they appear only in the Epic's earlier context); the entities are new, so callSites name the existing places whose facts they replace.
  - **resolved**: Keep reference-only call sites — User chose reference-only in chat. collect-dependency-advisories.ts and test-locate.ts are traceability references to the existing facts the new s1 types replace, not s1 implementation targets; switching those tools over is s7's scope, so s1 changes neither file. _(2026-12-02T17:25:52.536Z)_
- `qb81d6f46` — Item alt2: the alternatives are scored against ac1 to ac29 and sc1 to sc3 but not against each Epic constraint k1 to k11 one by one.
  - **resolved**: Add constraint compliance checklists — User chose the checklist option in chat; the LLD text is unchanged. Checklist of a1/a2/a3 against k1-k11. k1: a1 meets, a2 partial (ajv message mapping), a3 partial (refusal at build time, not registration). k2, k4, k5, k6, k7, k8, k11: all three meet (identical vocabulary, refusing default provider, sorted units, no existing path edited, graph outcome type, draft Gradle and Go unit tests, descriptor fields). k3, k9, k10: not s1's scope (s5 and s6); s1 supplies only the shared vocabulary types, identical in all three. The alternatives differ only on k1 (via ac3) and sc1, already scored; winner a1 unchanged. _(2026-12-02T17:29:54.950Z)_

## Citations

- **[[c1]]** `code` `src/workflow/review-round/evidence-provider.ts` — "export type EvidenceProviderCategory = 'secret-scan' | 'sast' | 'dependency-sbom' | 'iac-container' | 'language-native';"
- **[[c2]]** `code` `src/workflow/review-round/__tests__/evidence-provider.test.ts` — "import { describe, it } from 'node:test';"
- **[[c3]]** `code` `src/daemon/steps/build-step/command-setting.ts` — "export class BuildSettingUnreadable extends Error {"
- **[[c4]]** `code` `src/workflow/security-review/dependency-advisories.ts` — "const MANIFEST_FILES: ReadonlyArray<readonly [string, Manager]> = ["
- **[[c5]]** `code` `src/daemon/steps/build-step/validation-checks.ts` — "const PROJECT_MARKERS: ReadonlyArray<readonly [Exclude<ProjectType, 'unknown'>, readonly string[]]> = ["
- **[[c6]]** `code` `src/analyze/explore/test-locate.ts` — "const TEST_STEM_RX = /^(test_|spec_)|(_test|_spec)$/i;"
- **[[c7]]** `code` `src/workflow/security-review/collect-dependency-advisories.ts` — "const MANAGER_MODE: Record<Manager, PerManagerMode> = {"
