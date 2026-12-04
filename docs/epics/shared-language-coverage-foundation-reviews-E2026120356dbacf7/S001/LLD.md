<!-- insrc:artifact LLD-56dbacf7c5b20de4-s1 -->

# LLD: STORY-56dbacf7c5b20de4-s1 — Add a language by describing it once

## Summary

**Epic:** `shared-language-coverage-foundation-reviews`
**HLD base run:** `wf-1796365658678-tibrqm`
**HLD effective hash:** `a299926f9605...`

This Story adds the shared language of the foundation: the types every later Story uses, a registry that accepts a language unit only when its description is complete and consistent, version ordering for the schemes the repository can already order, the catalogue of files that show an ecosystem is present, and a tooling provider that refuses everything. Nothing in a review calls any of it yet.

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

**Rollout phase:** Phase A — describe a language
**Owns:** `sc1` (LanguageUnit contract), `sc2` (Coverage ledger vocabulary), `sc3` (Coordinate, provenance, graph and version model), `sc4` (Known-ecosystem marker catalogue)

**Adjacent scope (owned by other stories — do NOT implement here):**
- `s2`: How the walk visits the repository (skip directory names, links not followed, depth bound, unreadable folders recorded), how claims are attributed, how a hook is guarded and abandoned at its declared time limit and its session closed, how a changed checkout is recorded as a failure, how files read are tracked, and the sort that makes registration order irrelevant. — owns `sc5`
- `s3`: The rules that put each entry under exactly one heading, heading wording, the explicit all-audited line and the rendered text. It reads only the ledger. — owns `sc6`
- `s4`: The definition of which causes stop and which are limits, the wording of what is missing, how the required-coverage setting is stored in the repository's entry, validated and read, and the refusal to treat an unreadable setting as empty. It only decides: it calls no gatherer or service and is wired into no review. — owns `sc7`
- `s5`: The advisory service choice and batching, the provenance-to-outcome rules, how mirror declarations are stored and read, matching a version against an affected range with the unit's comparer, and the retry and timeout behaviour that makes a lookup unavailable. — owns `sc8`
- `s6`: The permission setting and its default, the isolated runner behind a session (private workspace, read-only checkout, environment), the check that the checkout is unchanged on close, and the guidance that tells the user how to enable permission. — owns `sc9`
- `s7`: How the build gate, the package tool and the analyzer are switched to the contents query for described languages while keeping their present paths for npm, pip-family and cargo until each is migrated, characterization tests that pin those paths, and tests that show the contents query and gathering give the same claims for a described language. — owns `sc10`
- `s9`: The order of the audit; how each advisory outcome becomes a ledger entry; how the content identity is computed with the existing content-identity function before and after the audit and over which files; changing the review rounds and report to take a complete audit where they take the previous collector's evidence today (identity re-verification and receipt identity, matched advisories as findings, the coverage section and limits where the unverified list is); the stopped response of the security review step; removing the handler's call to the previous collector, with no flag. The previous collector and its helpers are left in the repository unused by the review, for the TypeScript, Python and Rust epics to reuse or delete. — owns `sc11`
- `s8`: The case list and fixture layout, how a missing real tool makes a case skipped, the rule that a language is not declared complete from skipped cases alone, and the report language epics attach to their approvals. — owns `sc12`

## 3. Contract details

**Surface level:** internal-shared

### 3.1 `LanguageRegistry.register`

```typescript
register(unit: LanguageUnit): RegistrationOutcome
```

**Parameters:**
- `unit: LanguageUnit` — One language's descriptor and hooks, as sc1 sketches them.

**Returns:** `RegistrationOutcome` — { registered: true, languageId } when stored; otherwise { registered: false, refusal } whose missing list names every required part that is absent or empty and whose inconsistent list names every rule broken.

**Errors:**
- `none thrown` when Every bad unit, including a value that is not a unit at all, is answered with a refusal outcome.

**Postconditions:**
- A refused unit is not stored and not returned by units().
- missing may name: descriptor, hooks, languageId, claims (at least one rule), projects (at least one project kind), testFileNaming (at least one pattern), versionScheme, resultFormat, skipDirectoryNames, and a typecheckCommand or testCommand key that is absent (null is allowed).
- inconsistent may name: an unknown schemaVersion (with the version given and the version known); a languageId not of lower-case letters, digits and hyphens, or already registered; a claim rule whose projectKind is not declared, whose kind is not 'manifest' or 'lockfile', or whose fileName is neither a plain file name nor a single leading '*' followed by a suffix; a repeated projectKind; a graphTimeoutMs that is not a positive whole number; an auditable 'files' project kind with no readGraph hook; an auditable 'tooling' project kind with no resolveWithTooling hook; a skipDirectoryNames entry that is empty, '.', '..' or contains a path separator; a testFileNaming entry that is not a valid regular expression; an empty command list or an empty command word; version scheme 'custom' with no compareVersions hook; a named scheme that is not yet provided; a hook that is present but is not a function.
- All problems are reported in one refusal.
- A stored unit is a frozen copy, so a later change to the caller's object changes nothing.

### 3.2 `LanguageRegistry.units`

```typescript
units(): readonly LanguageUnit[]
```

**Returns:** `readonly LanguageUnit[]` — Every registered unit, sorted by languageId, so the result does not depend on registration order.

**Postconditions:**
- The returned list is a new list each call.
- Two units whose claim rules match the same file are both present; claim rules are never compared across units.

### 3.3 `ToolingSessionProvider.sessionFor`

```typescript
sessionFor(project: ClaimedProject): Promise<ToolingSession | ToolingRefusal>
```

**Parameters:**
- `project: ClaimedProject` — The project a tooling run would be for.

**Returns:** `Promise<ToolingSession | ToolingRefusal>` — The default provider this Story ships always resolves to a refusal with reason 'permission-off' and a detail saying project tooling is not permitted.

**Postconditions:**
- The default provider never returns a session and never starts a process.

### 3.4 `VersionComparers.comparerFor`

```typescript
comparerFor(unit: LanguageUnit): (a: string, b: string) => VersionOrder
```

**Parameters:**
- `unit: LanguageUnit` — The unit whose version scheme decides the ordering.

**Returns:** `(a: string, b: string) => VersionOrder` — An ordering function: 'semver' and 'go-module' are ordered as semantic versions ('go-module' accepts a leading 'v' and ignores build metadata such as '+incompatible'); 'custom' calls the unit's compareVersions hook.

**Errors:**
- `none thrown` when A version that cannot be parsed, a hook that throws or returns anything other than the four orders, or a scheme that is not provided, all answer 'uncomparable'.

**Postconditions:**
- The function never throws.
- The answer for two equal parseable versions is 'equal'.

### 3.5 `MarkerCatalogue.match`

```typescript
match(fileName: string): readonly EcosystemMarker[]
```

**Parameters:**
- `fileName: string` — One file's name, without its directory.

**Returns:** `readonly EcosystemMarker[]` — Every catalogue marker whose pattern matches the whole file name; empty for a file that shows no ecosystem.

**Preconditions:**
- fileName is a name, not a path.

**Postconditions:**
- The result order is the catalogue's order and does not depend on earlier calls.
- The catalogue carries a version and a knownLimit sentence stating that an ecosystem missing from it goes undetected.

## 4. Data model changes

### 4.1 `LanguageDescriptor, ClaimRule, ProjectKindDescriptor` — new

The data half of a unit, with exactly the fields of sc1. ClaimRule.fileName is matched against a file's name, case-sensitively: either the exact name, or a single leading '*' followed by a suffix, such as '*.csproj'. Each rule names a project kind declared in the same descriptor. The descriptor schema version known in this release is 1.

**Call sites:**
- `src/workflow/security-review/dependency-advisories.ts:57-79`
- `src/daemon/steps/build-step/validation-checks.ts:77-104`
- `src/analyze/explore/test-locate.ts:47-48`

### 4.2 `ClaimedProject, RepositoryFiles, LanguageHooks, LanguageUnit, RegistrationRefusal, RegistrationOutcome, LanguageRegistry` — new

The claimed project, the read-only file view a files hook is given, the optional hooks, the unit pairing them, the refusal and outcome, and the registry. A registry is created empty; nothing registers a unit outside tests.

**Call sites:**
- `src/workflow/review-round/evidence-provider.ts`

### 4.3 `ToolingRequest, ToolingResult, ToolingSession, ToolingRefusal, ToolingSessionProvider, SettingUnreadable` — new

The tooling-session types, including close() reporting whether the checkout is unchanged, and the marker for a per-repo setting that could not be read; defined here so later Stories depend only on s1.

**Call sites:**
- `src/daemon/steps/build-step/command-setting.ts`

### 4.4 `CoverageCause, NotCheckedReason, CoverageEntry, CoverageLedger` — new

The sc2 vocabulary as sketched: an entry is a union in which every state other than 'audited' and 'in-repository' must carry a cause, a detail and what would resolve it. Types only.

**Call sites:**
- `src/workflow/security-review/dependency-advisories.ts:57-79`

### 4.5 `SourceKind, VersionSchemeId, Coordinate, ResolvedDependency, GraphOutcome, VersionOrder, VersionComparers` — new

The sc3 vocabulary as sketched. This Story provides ordering for 'semver', 'go-module' and 'custom'; 'pep440', 'maven', 'nuget' and 'gem' stay in the vocabulary and are refused at registration until the language epic that needs one adds it with its tests.

**Call sites:**
- `package.json`

### 4.6 `EcosystemMarker, MarkerCatalogue` — new

A versioned constant list (version 1). Each marker's fileNamePattern is a regular-expression source matched against the whole file name, and toSupport says which language unit would be needed. Ecosystems and files: npm (package.json, package-lock.json, npm-shrinkwrap.json), pnpm (pnpm-lock.yaml, pnpm-workspace.yaml), yarn (yarn.lock), bun (bun.lock, bun.lockb), deno (deno.json, deno.jsonc, deno.lock), pip (requirements*.txt, setup.py, setup.cfg, pyproject.toml), pipenv (Pipfile, Pipfile.lock), poetry (poetry.lock), uv (uv.lock), conda (environment.yml, environment.yaml), go (go.mod, go.sum, go.work), cargo (Cargo.toml, Cargo.lock), maven (pom.xml), gradle (build.gradle, build.gradle.kts, settings.gradle, settings.gradle.kts), sbt (build.sbt), nuget (*.csproj, *.fsproj, *.vbproj, packages.config, packages.lock.json), bundler (Gemfile, Gemfile.lock, *.gemspec), composer (composer.json, composer.lock), swiftpm (Package.swift, Package.resolved), cocoapods (Podfile, Podfile.lock), pub (pubspec.yaml, pubspec.lock), mix (mix.exs, mix.lock), rebar (rebar.config, rebar.lock), cabal (*.cabal), stack (stack.yaml), conan (conanfile.txt, conanfile.py), vcpkg (vcpkg.json), cpan (cpanfile), cran (DESCRIPTION is deliberately left out because the name is too common). A pyproject.toml marks pip; a unit claiming it decides what it is.

**Call sites:**
- `src/workflow/security-review/dependency-advisories.ts:57-79`

## 5. Diagrams

- [ER model](./er-model.html)

## 6. Interaction with shared contracts

| Contract | Role | How |
| :--- | :--- | :--- |
| `sc1` | implements | Defines every sc1 type in a new src/workflow/language-coverage module beside review-round, implements LanguageRegistry with a descriptor checker, and ships the default ToolingSessionProvider that refuses. The claim-name matching rule above fixes what ClaimRule.fileName means for the Story that attributes claims. |
| `sc2` | implements | Defines the coverage causes, reasons, entry union and ledger exactly as sketched; no code builds or reads an entry in this Story. |
| `sc3` | implements | Defines the coordinate, source, graph and version types and implements VersionComparers for semver and Go module ordering with the repository's semver dependency, and for custom units through their hook. |
| `sc4` | implements | Defines EcosystemMarker and MarkerCatalogue and ships the version-1 catalogue and its stated limit; deciding whether a marker is claimed belongs to the gathering Story. |

## 7. Error paths

**Error cases**

- **A unit is registered with a required part missing or empty (no languageId, no claim rules, no project kinds, no test-file naming, no version scheme, no result format, no skip-directory list, or an absent typecheck or test command key).** (recoverable)
  - Detection: register runs the descriptor check before storing anything; the check tests each required key for presence and emptiness and collects every failure into the missing list without stopping at the first.
  - Response: Returns { registered: false, refusal } with the languageId (empty when that is what is missing) and every missing part named; nothing is stored.
  - User impact: The author of a language unit sees all gaps in one refusal, and the language is not treated as supported.
- **A unit's descriptor contradicts itself or its hooks: a claim rule names an undeclared project kind, an auditable 'files' kind has no readGraph hook, an auditable 'tooling' kind has no resolveWithTooling hook, the scheme is 'custom' with no compareVersions hook, a command list is empty or holds an empty word, or graphTimeoutMs is not a positive whole number.** (recoverable)
  - Detection: The same pass cross-checks descriptor fields against each other and against which hooks are functions, appending one named entry per broken rule to the inconsistent list.
  - Response: Refusal with every inconsistent entry named; nothing is stored.
  - User impact: A unit that would claim a project it cannot establish a graph for is never registered.
- **A claim rule's fileName is neither a plain file name nor a leading '*' with a non-empty suffix, for example 'src/go.mod', '*', 'go.*' or '**.csproj'.** (recoverable)
  - Detection: The checker tests each fileName for path separators, for any '*' other than a single first character, and for an empty suffix after that '*'.
  - Response: The bad rule is named in the inconsistent list and the unit is refused.
  - User impact: A pattern the claim matching would silently never match, or match too widely, is found at registration.
- **A unit declares a descriptor schema version the registry does not know.** (recoverable)
  - Detection: schemaVersion is looked up in the registry's set of known versions, which holds 1 in this release.
  - Response: Refusal whose inconsistent list names the version given and the version known; the other rules are still reported in the same refusal.
  - User impact: A unit written for a newer schema is not half-understood.
- **A unit names a version scheme that has no ordering yet (pep440, maven, nuget or gem), or a value that is not a scheme at all.** (recoverable)
  - Detection: The checker compares versionScheme with the set of schemes this release can order (semver, go-module, custom) and, separately, with the full list of scheme names.
  - Response: Refusal naming the scheme and saying it is not yet provided, or that it is not a known scheme.
  - User impact: A language is never accepted with versions it cannot order; the epic that needs the scheme adds it first, or supplies a custom comparison.
- **A test-file naming entry is empty or is not a valid regular expression.** (recoverable)
  - Detection: Each entry is checked for emptiness and then compiled once inside a guarded block; the pattern is never run against a file name.
  - Response: The entry is named in the inconsistent list and the unit is refused.
  - User impact: A pattern that would match every file, or fail later in the build gate or analyzer, is found at registration.
- **A languageId is registered a second time.** (recoverable)
  - Detection: register looks the id up in the registry's own store before storing.
  - Response: Refusal naming the duplicate id in the inconsistent list; the first unit stays registered and unchanged.
  - User impact: One unit cannot silently replace another and change what a review covers.
- **register is given a value that is not a unit (null, no descriptor, no hooks), or a value whose fields throw when read, as code that is not type-checked can do.** (recoverable)
  - Detection: register checks that it holds an object with a descriptor object and a hooks object before reading further, and runs the whole check inside a guard that catches anything a property read throws.
  - Response: Refusal with 'descriptor' or 'hooks' in the missing list, or an inconsistent entry saying the unit could not be read; register does not throw.
  - User impact: A bad registration is refused with a reason instead of crashing the process that registers units.
- **A version cannot be ordered: it does not parse under the unit's scheme, the unit's compareVersions hook throws or returns something other than the four orders, or the unit's scheme is one that is not provided.** (recoverable)
  - Detection: The comparison function parses both versions before ordering them, calls a custom hook inside a guard and checks the returned value against the four allowed orders, and falls through to 'uncomparable' for any scheme it has no ordering for.
  - Response: Returns 'uncomparable'; the function never throws and never guesses an order.
  - User impact: A later Story can record the dependency as version-uncomparable and stop the review, instead of treating an unknown version as safe.
- **The default tooling-session provider is asked for a session.** (recoverable)
  - Detection: Every call reaches the single default implementation, which has no branch that builds a session.
  - Response: Resolves to a ToolingRefusal with reason 'permission-off' and a detail saying project tooling is not permitted; no process is started.
  - User impact: No project code can run before the permission gate of a later Story exists.

**Edge cases**

| Input | Expected |
| :--- | :--- |
| Two units whose claim rules name the same file name, such as build.gradle. | Both register; the registry never compares claim rules across units, so both can claim one directory. |
| The same units registered in different orders. | units() returns the same list, sorted by languageId, as a new list each call. |
| A descriptor whose typecheckCommand or testCommand is null. | Accepted: null means the language gives no command; an absent key is missing and an empty list is inconsistent. |
| A descriptor with an empty skipDirectoryNames list. | Accepted; the key must be present but may be empty. |
| A unit that supplies compareVersions while its scheme is 'semver', or a hook no project kind needs. | Accepted; the extra hook is ignored, and semantic ordering is used. |
| A unit whose only project kind is not auditable and which supplies no hooks. | Accepted: the project is recognised but never audited, so it needs no graph hook. |
| A unit whose hooks are methods on a class instance and use 'this', and whose caller later replaces one of them. | The stored unit calls the methods that were present at registration, bound to the original object, so 'this' works and a later replacement changes nothing. |
| A caller changes the descriptor arrays after registration, or tries to change what units() returned. | The stored descriptor is a deep frozen copy: the caller's change is not seen, and writing to a returned descriptor throws. |
| A languageId differing from a registered one only in case. | Refused as malformed, because ids are lower-case letters, digits and hyphens only. |
| The go-module versions v1.2.3 and v1.2.3+incompatible, and a pseudo-version such as v0.0.0-20240101000000-abcdef123456 against v0.1.0. | The first pair is 'equal'; the pseudo-version is 'less' than v0.1.0. |
| The semver versions 1.2 and 1.2.0. | 'uncomparable', because 1.2 is not a complete semantic version and is not padded. |
| A file named requirements-dev.txt, Package.json, Foo.csproj, or a path such as sub/go.mod given to MarkerCatalogue.match. | requirements-dev.txt matches pip; Package.json matches nothing because matching is case-sensitive; Foo.csproj matches nuget; a path matches nothing. |
| A draft Gradle unit (no lockfile, graph from tooling) and a draft Go unit (graph from files) registered together in the tests. | Both register, which checks that the schema can describe both before it is frozen. |

**Invariants to preserve**

- No existing behaviour changes in this Story: the security review, the build gate, the package tool and the analyzer keep reading their own tables, and nothing outside tests imports the new module. [[c4]]
- The build gate's project markers and test-file patterns are not edited here; switching described languages to the description is the work of a later Story. [[c5]]
- The EvidenceProvider contract in review-round keeps its present shape; the new module sits beside it and does not edit it. [[c1]]
- A per-repo setting that cannot be read is never treated as empty or as a default: SettingUnreadable carries into the new vocabulary the rule BuildSettingUnreadable applies to the build commands. [[c3]]
- The new module follows the neighbouring module's conventions: plain interfaces, node:test tests in a __tests__ folder and compile-time checks in a __type-tests__ folder. [[c2]]

## 8. Test strategy

**Test framework:** `node:test with node:assert/strict, run through npm test; compile-time checks are .typecheck.ts files verified by the TypeScript build`

**Test levels**

- **unit** — Prove the descriptor check names every missing and every inconsistent part, and that the registry, the comparers, the catalogue and the default tooling provider behave as the contract says.
  - Subjects: `the descriptor check: each missing-part rule and each inconsistent rule, alone and several together in one refusal`, `LanguageRegistry.register: refused units not stored, duplicate id, non-unit value, throwing property, class-instance hooks bound at registration, deep frozen stored copy`, `LanguageRegistry.units: sorted by languageId whatever the registration order, returned list is a copy`, `VersionComparers.comparerFor: semver and go-module orderings, unparsable versions, custom hook results, throwing and invalid hooks, a scheme that is not provided`, `MarkerCatalogue.match: exact, suffix and requirements patterns, case sensitivity, a path, a non-marker file, version and knownLimit present, every pattern compiles and is anchored`, `the default ToolingSessionProvider: always a 'permission-off' refusal`
  - Fixtures: `a minimal valid descriptor and hooks built in the test file`, `one broken copy of it per rule`, `a table of version pairs with expected orders`, `a table of file names with expected ecosystems`
- **integration** — Prove the schema describes two real, different ecosystems before it is frozen: a Gradle build with no lockfile whose graph needs tooling, and a Go module whose graph is read from files.
  - Subjects: `a draft Gradle unit and a draft Go unit registered together through the registry and read back with claim rules, project kinds, time limits, test-file naming and commands intact`
  - Fixtures: `draft Gradle and Go units written in the test file, with stub hooks that are never called`
- **contract** — Compile-time proof that the shared types keep the shapes the later Stories consume.
  - Subjects: `sc1 types: required and optional members, and RegistrationOutcome and ToolingRefusal unions`, `sc2 CoverageEntry: a non-audited entry without cause, detail or toResolve does not compile`, `sc3 and sc4 types: ResolvedDependency, GraphOutcome, VersionOrder and EcosystemMarker`
  - Fixtures: `files under src/workflow/language-coverage/__type-tests__ whose @ts-expect-error lines must each be a real error`

**Acceptance mapping**

| Criterion | Proving tests |
| :--- | :--- |
| `ac1` | `registry.test.ts: units() returns each unit's claim rules exactly as registered`, `descriptor-check.test.ts: a claim fileName that is not a plain name or a leading-star suffix is refused`, `draft-units.test.ts: the draft Gradle and Go units state the files they claim and the project kind each shows (attributing repository paths with these rules is proven by the gathering Story)` |
| `ac2` | `draft-units.test.ts: the draft Gradle project kind states graph source tooling and the draft Go project kind states files, each with its time limit`, `descriptor-check.test.ts: a graphTimeoutMs that is not a positive whole number is refused`, `descriptor-check.test.ts: an auditable project kind without the hook its graph source needs is refused` |
| `ac3` | `descriptor-check.test.ts: every missing required part is named in one refusal`, `descriptor-check.test.ts: every inconsistent part is named in one refusal`, `registry.test.ts: a refused unit is not returned by units()`, `registry.test.ts: a value that is not a unit is refused without throwing` |
| `ac4` | `registry.test.ts: two units claiming the same file name both register and both are returned by units() (running both over one directory is proven by the gathering Story)` |
| `ac28` | `version-comparers.test.ts: semver and go-module versions are ordered, including build metadata and pseudo-versions`, `version-comparers.test.ts: a version the scheme cannot parse is uncomparable`, `version-comparers.test.ts: a custom scheme follows the unit's hook, and a throwing or invalid hook is uncomparable`, `descriptor-check.test.ts: a named scheme with no ordering yet is refused as not yet provided` |
| `ac29` | `draft-units.test.ts: the draft units keep their test-file naming, typecheck command, test command and result format through registration (the build gate and analyzer using them is proven by the Story that switches them)`, `descriptor-check.test.ts: an invalid or empty test-file pattern, an empty command and an absent command key are refused` |

## 9. Migration

**State before:** Language and ecosystem knowledge is written separately in several places: the security review keeps its manifest and lockfile table and its skip list in dependency-advisories.ts, the build gate keeps project markers and test-file patterns in validation-checks.ts, the analyzer keeps its own test-file pattern in test-locate.ts, and the build gate's per-repo command settings are read by command-setting.ts. The repository depends on semver and has no other version ordering. There is no src/workflow/language-coverage module, no shared coverage vocabulary and no tooling-session type; the neighbouring review-round module holds the evidence-provider contract and keeps tests in __tests__ and compile-time checks in __type-tests__ (s1 analyze bundles).

**State after:** A new language-coverage module sits beside review-round. It holds the shared types of the four contracts this Story owns, a registry that stores only complete and consistent units, version ordering for the semver, Go module and custom schemes, a version-1 catalogue of ecosystem marker files with its stated limit, and a default tooling-session provider that refuses every request. Nothing outside the module's own tests imports it, and no existing file's behaviour changes.

**Zero downtime:** yes — **Data rewrite:** no

**Steps**

1. Add the new module with the type declarations for the language unit contract, the coverage vocabulary, the coordinate, graph and version model and the marker catalogue contract, and their compile-time checks; no other file changes. — ↩ rollbackable
2. Add the descriptor check and the registry, with their unit tests; register no unit outside tests. — ↩ rollbackable
3. Add the version ordering, the marker catalogue and the default refusing tooling-session provider, each with its unit tests. — ↩ rollbackable
4. Add the draft Gradle and Go units as tests; if either cannot be described, change the descriptor shape (and amend the HLD) before the shape is relied on by a later Story. — ↩ rollbackable

**Backward compat:** No existing public API, setting or behaviour changes. The module is additive and nothing imports it until later Stories do, so removing it returns the repository to its present state. No new third-party dependency is added.

## 10. Alternatives considered

### 10.1 a1: Plain interfaces, a hand-written descriptor check, and only the version schemes the repository can already order — **CHOSEN**

The four contracts are TypeScript interfaces in a new language-coverage module; the registry checks a unit with ordinary code; semver and Go module ordering are provided now, and a unit naming a scheme that is not provided yet is refused at registration.

A new module beside review-round holds the types of sc1 to sc4 as plain interfaces, a descriptor checker that returns the missing and inconsistent parts, the registry, the default refusing tooling session provider, the marker catalogue as a versioned constant list, and the version comparers. Semver and Go module versions are ordered with the semver dependency the repository already has; a unit with a custom scheme is ordered by its own hook.

The other named schemes stay in the vocabulary but are not provided yet: registering a unit that names one is refused, naming the scheme, so no review ever runs with versions that silently cannot be compared. The epic that needs a scheme adds it to this module with its own tests, or declares a custom scheme.

### 10.2 a2: A JSON Schema for the descriptor, checked with ajv, plus a code consistency check

The descriptor's shape is a JSON Schema constant validated with ajv, and only the descriptor-versus-hooks rules are code.

The descriptor shape is one JSON Schema constant. Registration validates with ajv, maps each ajv error to a named missing or inconsistent part, then runs a code check for what a schema cannot say: hooks matching graph sources, claim rules naming a declared project kind, patterns that compile and unknown schema versions. Everything else is as in the first shape, including which version schemes are provided.

The schema can be handed to tools outside TypeScript, at the cost of stating the shape twice and translating ajv's errors into the refusal wording the Story requires.

**Rejected because:** Same behaviour with the descriptor shape stated twice and an error-mapping layer no Story asks for; missing parts would have to be recovered from ajv errors, so it only partly meets ac3.

### 10.3 a3: Plain interfaces and a hand-written check, with every named version scheme implemented now

As the first shape, but semver, Go module, pep440, Maven, NuGet and RubyGems ordering are all implemented in this Story.

The module of the first shape additionally implements the ordering rules of all six named schemes, so any unit may declare any of them from the first release. Semver and Go module ordering use the semver dependency; the other four are written in this module or brought in as new dependencies.

No later epic has to touch the shared module for version ordering, but four ordering rule sets are written before any language exists to exercise them, and each of them decides whether a vulnerable version is reported as affected.

**Rejected because:** Provides every named scheme but writes four intricate ordering rule sets with no language fixtures, where a mistake misreports whether a version is affected.

## 11. References

- **[[c1]]** `code` `src/workflow/review-round/evidence-provider.ts:24` — "export type EvidenceProviderCategory = 'secret-scan' | 'sast' | 'dependency-sbom' | 'iac-container' | 'language-native';"
- **[[c2]]** `code` `src/workflow/review-round/__tests__/evidence-provider.test.ts:6` — "import { describe, it } from 'node:test';"
- **[[c3]]** `code` `src/daemon/steps/build-step/command-setting.ts:29` — "export class BuildSettingUnreadable extends Error {"
- **[[c4]]** `code` `src/workflow/security-review/dependency-advisories.ts:57` — "const MANIFEST_FILES: ReadonlyArray<readonly [string, Manager]> = ["
- **[[c5]]** `code` `src/daemon/steps/build-step/validation-checks.ts:77` — "const PROJECT_MARKERS: ReadonlyArray<readonly [Exclude<ProjectType, 'unknown'>, readonly string[]]> = ["
- **[[c6]]** `code` `src/analyze/explore/test-locate.ts:48` — "const TEST_STEM_RX = /^(test_|spec_)|(_test|_spec)$/i;"
- **[[c7]]** `code` `package.json:76` — ""semver": "^7.8.6","
- **[[c8]]** `prior-artifact` `.insrc/artifacts/HLD-56dbacf7c5b20de4.json`
- **[[c9]]** `prior-artifact` `.insrc/artifacts/DEF-56dbacf7c5b20de4.json`

## 12. Open questions

- Version schemes: this Story orders only semver, go-module and custom; a unit naming pep440, maven, nuget or gem is refused at registration until the language epic that needs the scheme adds it with its tests. Confirm, or ask for any of them to be built here.
- Claim file names (HLD back-flow note): sc1 does not say whether ClaimRule.fileName may be a pattern. This LLD fixes it as an exact, case-sensitive name or a single leading '*' followed by a suffix; the gathering Story must match claims the same way. No HLD amendment is filed.
- Item alt2: the alternatives were scored against the acceptance criteria and sc1 to sc4, not the Epic constraints one by one. Checked afterwards: k1, k4, k5, k6, k11, k14 and k15 are met by all three (the refusing provider, the catalogue, the descriptor fields and the untouched existing paths are the same in each; a3's four extra orderings would be unproven under k15); k7 is served by the same graph outcome type in all three; k2, k3, k8 to k10, k12, k13, k16 and k17 are decided by later Stories, which get the same vocabulary from each. The choice of a1 is unchanged.
