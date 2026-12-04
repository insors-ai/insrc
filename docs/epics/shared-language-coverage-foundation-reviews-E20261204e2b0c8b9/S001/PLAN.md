<!-- insrc:artifact PLAN-e2b0c8b9b30b6a93-s1 -->

# Plan: STORY-e2b0c8b9b30b6a93-s1

## Summary

**Epic:** `shared-language-coverage-foundation-reviews`
**LLD run:** `wf-1796378484169-a0dn81`
**LLD effective hash:** `e32310a47b37...`

Building this Story adds one new module that nothing else yet imports: the shared types, a registry that accepts a language only when its description is complete and consistent, version ordering, the catalogue of ecosystem marker files and a tooling provider that refuses everything. The types come first, then the description check and registry; the three smaller pieces depend only on the types, and two draft languages at the end show the description is expressive enough before later Stories rely on it.

## Contents

1. [Epic impact analysis](#1-epic-impact-analysis)
2. [Tasks](#2-tasks)
3. [Test-strategy coverage](#3-test-strategy-coverage)
4. [References](#4-references)

## 1. Epic impact analysis

**Does not apply**: No Story of this Epic is built.

## 2. Tasks

| # | Task | Size | Status | Depends on | Tests | Derived from |
| :--- | :--- | :--- | :--- | :--- | :--- | :--- |
| 1 | **`t1`** Declare the types of the four shared contracts, with compile-time checks | M | — | — | unit: types.test.ts: the sc1 type fixtures compile, with each expected error a real one; unit: types.test.ts: the sc2 coverage fixtures compile, and a non-audited entry without cause, detail or toResolve is rejected; unit: types.test.ts: the sc3 and sc4 type fixtures compile, with each expected error a real one | [[c1]] [[c2]] [[c4]] [[c6]] [[c7]] |
| 2 | **`t2`** Write the descriptor check that names every missing and inconsistent part | M | — | `t1` | unit: descriptor-check.test.ts: every missing required part is named in one refusal; unit: descriptor-check.test.ts: every inconsistent part is named in one refusal; unit: descriptor-check.test.ts: a claim fileName that is not a plain name or a leading-star suffix is refused; unit: descriptor-check.test.ts: a graphTimeoutMs that is not a positive whole number is refused; unit: descriptor-check.test.ts: an auditable project kind without the hook its graph source needs is refused; unit: descriptor-check.test.ts: a named scheme with no ordering yet is refused as not yet provided; unit: descriptor-check.test.ts: an invalid or empty test-file pattern, an empty command and an absent command key are refused; unit: descriptor-check.test.ts: an absent or empty suffix list and a malformed suffix are refused; unit: descriptor-check.test.ts: the allowed repeats, suffixes, extra hooks and hook-free non-auditable kinds are accepted | [[c1]] [[c3]] [[c4]] |
| 3 | **`t3`** Build the registry, the shipped list and the registry factory | M | — | `t2` | unit: registry.test.ts: units() returns each unit's claim rules exactly as registered, in order; unit: registry.test.ts: a refused unit is not returned by units(); unit: registry.test.ts: a value that is not a unit is refused without throwing; unit: registry.test.ts: two units claiming the same file name both register and both are returned by units() (running both over one directory is proven by the gathering Story); unit: registry.test.ts: a duplicate language id is refused and the first unit is unchanged; unit: registry.test.ts: the stored unit is a deep-frozen copy with hooks bound at registration; unit: registry.test.ts: units() is a new list sorted by languageId whatever the registration order; unit: registry-factory.test.ts: empty and shipped registries are independent and the shipped list is empty; unit: registry-factory.test.ts: a factory over a list holding a refused unit throws naming the unit and its parts | [[c1]] [[c2]] [[c3]] [[c4]] [[c6]] |
| 4 | **`t4`** Order versions for the semver, Go module and custom schemes | S | — | `t1` | unit: version-comparers.test.ts: semver and go-module versions are ordered, including build metadata and pseudo-versions; unit: version-comparers.test.ts: a version the scheme cannot parse is uncomparable; unit: version-comparers.test.ts: a custom scheme follows the unit's hook, and a throwing or invalid hook is uncomparable; unit: version-comparers.test.ts: a scheme that is not provided is uncomparable, and a semver unit never calls its extra hook | [[c1]] [[c2]] [[c3]] [[c4]] [[c7]] |
| 5 | **`t5`** Ship the version-1 catalogue of ecosystem marker files | S | — | `t1` | unit: marker-catalogue.test.ts: every listed ecosystem file matches its ecosystem; unit: marker-catalogue.test.ts: a different case, a non-marker file and a path match nothing; unit: marker-catalogue.test.ts: version and known limit are present and every pattern is anchored; unit: marker-catalogue.test.ts: list holds exactly what match returns and cannot be changed | [[c1]] [[c2]] [[c3]] [[c4]] |
| 6 | **`t6`** Ship the tooling-session provider that refuses everything | S | — | `t1` | unit: tooling-provider.test.ts: every request is refused as permission-off, with no, a live or an aborted signal | [[c1]] [[c3]] [[c4]] |
| 7 | **`t7`** Prove the schema with draft Gradle and Go units and confirm nothing else changed | S | — | `t3`, `t4`, `t5`, `t6` | integration: draft-units.test.ts: the draft Gradle and Go units state the files they claim and the project kind each shows (attributing repository paths with these rules is proven by the gathering Story); integration: draft-units.test.ts: the draft Gradle project kind states graph source tooling and the draft Go project kind states files, each with its time limit; integration: draft-units.test.ts: the draft units keep their test-file naming, typecheck command, test command and result format through registration (the build gate and analyzer using them is proven by the Story that switches them); integration: draft-units.test.ts: the draft units keep their source suffixes through registration (leaving such files out of the unclaimed list is proven by the gathering Story) | [[c4]] [[c5]] [[c6]] |

### 2.1 TASK-e2b0c8b9b30b6a93-s1-t1 — Declare the types of the four shared contracts, with compile-time checks

Create src/workflow/language-coverage with plain type declarations for the language unit contract (descriptor, claim rule, project kind, claimed project, read-only file view, hooks, unit, registration refusal and outcome, registry and factory, tooling session types, SettingUnreadable), the coverage vocabulary, the coordinate, source, graph and version model, and the marker catalogue contract. Add .typecheck.ts fixtures under __type-tests__ and a __tests__ file that compiles them with a throwaway tsconfig, as the neighbouring modules do, because the build compiles no fixture there.

**Acceptance checks:**
- Every type named in the LLD's data model changes is declared with the members of its HLD sketch, including sourceSuffixes on the descriptor, 'ignored' in NotCheckedReason, registryHost on a coverage entry and the optional signal on sessionFor.
- A coverage entry in a state other than 'audited' and 'in-repository' without cause, detail or toResolve does not compile, shown by @ts-expect-error lines that are each a real error.
- types.test.ts compiles every fixture of the module and fails when a fixture's expectation no longer holds; tsconfig.json and tsconfig.typecheck.json are not changed.
- The project type check passes with the new files.

### 2.2 TASK-e2b0c8b9b30b6a93-s1-t2 — Write the descriptor check that names every missing and inconsistent part

A pure check of a candidate unit that returns the full missing list and the full inconsistent list in one pass: required parts, schema version, language id form, claim rule grammar and repeats, source suffix form, project kinds and their allowed values, hooks each auditable kind needs, hooks that are not functions, skip-directory names, test-file patterns compiled but never run, command lists, result format, and version schemes including those not yet provided.

**Acceptance checks:**
- Each part the LLD lists as 'may be missing' is named when absent or empty; a null typecheck or test command and an empty skip-directory list are accepted.
- Each rule the LLD lists as inconsistent is named when broken, including a hook that is present but not a function and a skip-directory entry that is '..' or holds a path separator, and several broken rules appear together in one result.
- An unknown schema version names both the version given and the version known, and the other rules are still reported.
- A pyproject.toml-style repeat of one file name across two project kinds, suffixes '.R' and '.d.ts', a semver unit with an extra compareVersions hook and a non-auditable kind with no hooks are all accepted.

### 2.3 TASK-e2b0c8b9b30b6a93-s1-t3 — Build the registry, the shipped list and the registry factory

The registry runs the descriptor check, refuses duplicates and unreadable values without throwing, stores a deep-frozen copy with hooks bound to their original object, and lists units sorted by language id. The module holds the one shipped list (empty) and exports a factory builder over a given list plus languageRegistryFactory over the shipped one; a refused shipped unit throws.

**Acceptance checks:**
- A refused unit is answered with one refusal holding both lists, is not stored and is not returned by units().
- A null value, a value without descriptor or hooks and a value whose property reads throw are refused and register does not throw.
- A duplicate language id is refused and the first unit stays unchanged; two units claiming the same file name both register.
- units() returns a new list sorted by languageId whatever the registration order, with a unit's claim rules in the order given, so the first rule of a repeated file name still names the default project kind.
- Changing the caller's object afterwards changes nothing, writing to a returned descriptor throws, and a class-instance hook still sees its own 'this' after the caller replaces the method.
- empty() and shipped() give independent registries, shipped() over the empty shipped list holds nothing, and a factory over a list holding a bad unit throws an Error naming its language id and every problem.

### 2.4 TASK-e2b0c8b9b30b6a93-s1-t4 — Order versions for the semver, Go module and custom schemes

versionComparersFactory.create() returns comparerFor(unit), which orders semver and Go module versions with the existing semver dependency, calls a custom unit's compareVersions hook under a guard, and answers 'uncomparable' for everything else. The ambient declaration in src/types/semver.d.ts gains the comparison function it needs.

**Acceptance checks:**
- v1.2.3 and v1.2.3+incompatible are 'equal' under go-module, and the pseudo-version v0.0.0-20240101000000-abcdef123456 is 'less' than v0.1.0.
- 1.2 against 1.2.0 and any unparsable version are 'uncomparable'.
- A custom hook's four answers are passed through; a hook that throws or returns anything else gives 'uncomparable', as does a scheme that is not provided.
- A semver unit that also supplies compareVersions is ordered semantically and the hook is never called.
- No new package is added, and the only change to src/types/semver.d.ts is the added declaration and its comment.

### 2.5 TASK-e2b0c8b9b30b6a93-s1-t5 — Ship the version-1 catalogue of ecosystem marker files

markerCatalogueFactory.shipped() returns a constant, unchangeable catalogue of version 1 with its stated limit and the ecosystems and files the LLD lists, matched case-sensitively against a whole file name.

**Acceptance checks:**
- Every ecosystem and file named in the LLD's catalogue entry matches, requirements-dev.txt matches pip and Foo.csproj matches nuget.
- Package.json, DESCRIPTION, an ordinary source file and any path such as sub/go.mod or sub/Foo.csproj match nothing.
- Every pattern compiles and is anchored at both ends; version is 1 and knownLimit says an ecosystem missing from the list goes undetected.
- list() holds exactly the markers match() can return, in a stable order, and writing to it or to a marker throws.

### 2.6 TASK-e2b0c8b9b30b6a93-s1-t6 — Ship the tooling-session provider that refuses everything

refusingToolingSessionProvider resolves every sessionFor call to a refusal with reason 'permission-off', so no project code can run before the permission gate of a later Story exists.

**Acceptance checks:**
- sessionFor resolves to a ToolingRefusal with reason 'permission-off' and a detail saying project tooling is not permitted, with no signal, a live signal and an aborted signal.
- The implementation has no branch that builds a session and imports nothing that starts a process.

### 2.7 TASK-e2b0c8b9b30b6a93-s1-t7 — Prove the schema with draft Gradle and Go units and confirm nothing else changed

A test describes a Gradle build with no lockfile whose graph needs tooling and a Go module whose graph is read from files, registers both through an empty registry and reads them back. It is the check that the descriptor shape holds before later Stories rely on it; if either cannot be described, stop and amend the high-level design.

**Acceptance checks:**
- Both draft units register and are read back with claim rules in order, source suffixes, project kinds, graph source and time limit, test-file naming, commands and result format unchanged.
- The Go draft's versions are ordered by the comparer made for it, and each draft's claimed file names match a marker of its own ecosystem in the catalogue.
- No file outside src/workflow/language-coverage imports the new module, and apart from the new module only src/types/semver.d.ts has changed among source and build configuration files.
- The build succeeds and the module's tests pass.

## 3. Test-strategy coverage

| LLD strategy item | Covered by |
| :--- | :--- |
| the descriptor check: each missing-part rule and each inconsistent rule, alone and several together in one refusal, including source suffixes, repeated claim rules, allowed values and unprovided schemes | `t2` |
| LanguageRegistry.register: refused units not stored, duplicate id, non-unit value, throwing property, class-instance hooks bound at registration, deep frozen stored copy, claim rule order kept | `t3` |
| LanguageRegistry.units: sorted by languageId whatever the registration order, returned list is a copy | `t3` |
| LanguageRegistryFactory: empty() and shipped() give independent registries, the shipped list is empty, and a factory built over a list holding a bad unit throws naming it | `t3` |
| VersionComparers.comparerFor: semver and go-module orderings, unparsable versions, custom hook results, throwing and invalid hooks, a scheme that is not provided | `t4` |
| MarkerCatalogue match and list: exact, suffix and requirements patterns, case sensitivity, a path, a non-marker file, version and knownLimit present, every pattern compiles and is anchored, list holds what match returns and cannot be changed | `t5` |
| the default ToolingSessionProvider: always a 'permission-off' refusal, with and without an aborted signal | `t6` |
| a draft Gradle unit and a draft Go unit registered together through an empty registry and read back with claim rules, source suffixes, project kinds, time limits, test-file naming, commands and result format intact | `t7` |
| sc1 types: required and optional members, the factory, the optional signal on sessionFor, and the RegistrationOutcome and ToolingRefusal unions | `t1` |
| sc2 CoverageEntry: a non-audited entry without cause, detail or toResolve does not compile, and 'ignored' and registryHost are accepted on one | `t1` |
| sc3 and sc4 types: ResolvedDependency, GraphOutcome, VersionOrder, VersionComparersFactory, EcosystemMarker, MarkerCatalogue and its factory | `t1` |

## 4. References

- **[[c1]]** `prior-artifact` `LLD s1 contractDetails`
- **[[c2]]** `prior-artifact` `LLD s1 dataModelChanges`
- **[[c3]]** `prior-artifact` `LLD s1 errorPaths`
- **[[c4]]** `prior-artifact` `LLD s1 testStrategy`
- **[[c5]]** `prior-artifact` `LLD s1 migration`
- **[[c6]]** `prior-artifact` `LLD s1 interactionWithShared and HLD contracts sc1 to sc4`
- **[[c7]]** `analyze-bundle` `s1 direct reads of tsconfig.json, tsconfig.typecheck.json, src/types/semver.d.ts and the review-round module`
