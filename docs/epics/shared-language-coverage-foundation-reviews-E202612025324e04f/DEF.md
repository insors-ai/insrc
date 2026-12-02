<!-- insrc:artifact DEF-5324e04f06fc2842 -->

# Epic: shared-language-coverage-foundation-reviews

## Summary

**Flavor:** enhancement
**Seeded from:** `SPEC-ce5d954691441e27`
**Tracker:** [insors-ai/insrc#484](https://github.com/insors-ai/insrc/issues/484)

Every review should say plainly what it checked and refuse to call a repository covered when part of it was not. This epic lays the shared groundwork that lets each language be added one at a time: one agreed way for a language to describe what it understands, one place that gathers every language in a repository and reports gaps, and one agreed bar a language must clear to count as supported. Once it lands, adding a language no longer means editing four separate places, and a repository that uses an unsupported ecosystem is stopped with a clear explanation instead of passing quietly.

## Contents

1. [Problem](#1-problem)
2. [Functional requirements](#2-functional-requirements)
3. [Non-goals](#3-non-goals)
4. [Assumptions](#4-assumptions)
5. [Constraints](#5-constraints)
6. [Stories](#6-stories)
7. [References](#7-references)
8. [Open questions](#8-open-questions)

## 1. Problem

Insrc's reviews look complete when they are not. The security review's dependency audit covers npm, pip-family and cargo projects; pnpm, yarn and Go projects are recognised but not audited, and projects built with Maven, Gradle, sbt, NuGet, Bundler, Composer or any other ecosystem are not recognised at all, so a repository that uses only those gets neither an audit nor a note saying so [[c1]]. The same knowledge about which languages and ecosystems exist is written separately in four places (the security review, the package tool, the build gate and the analyzer), so each answers differently and none reports what it does not know [[c1]] [[c2]] [[c3]] [[c4]]. A repository may mix several languages (insrc itself combines TypeScript, a second npm project and a Kotlin project built with Gradle), yet nothing runs every applicable language's checks and joins the results. Where a dependency graph cannot be read from repository files there is no agreed rule for when the review may establish it by running the ecosystem's own tooling, and no agreed behaviour when coverage is missing: an unsupported or partly covered project simply passes unnoticed [[c5]] [[c6]].

## 2. Functional requirements

- **E202612025324e04f:FR001** — Every review of a repository identifies each language and ecosystem it contains and states, for each, whether it was audited, recognised but not audited, or not recognised. _(Closes the silent-omission gap for every language, including ones not yet built.)_
- **E202612025324e04f:FR002** — When a repository holds several languages, the review applies the handling of every language that claims part of it and presents one merged result, with no language shadowing another. _(Repositories such as insrc itself mix TypeScript, a second npm project and a Kotlin Gradle project.)_
- **E202612025324e04f:FR003** — A review stops, naming exactly what is missing and how to resolve it, when a required language or ecosystem is unsupported or its dependency graph cannot be fully established. _(Settled decision: missing required coverage stops the review.)_
- **E202612025324e04f:FR004** — A language can describe, in one place, what it claims in a repository, how its direct and transitive dependencies are established, how its versions are compared, how its test files are named and how it is typechecked and tested; the security review, package tool, build gate and analyzer all read from that one description. _(Removes the four duplicated lists so adding a language is one change.)_
- **E202612025324e04f:FR005** — Dependency advisories are looked up for public-registry packages only; private or internal packages are reported as not checked, and a failed lookup is reported as unavailable, never clean. _(Protects internal package names and keeps gaps from reading as clean.)_
- **E202612025324e04f:FR006** — Running a project's own tooling to establish its dependency graph requires explicit per-repo permission that is off by default, and a project that needs it without permission stops the review with instructions to enable it. _(Keeps repository-controlled code from running without consent.)_
- **E202612025324e04f:FR007** — A shared acceptance suite lets any language prove detection, review integration, direct and transitive auditing and stopping on gaps against fixtures, and tests that need a real tool are skipped visibly when the tool is absent. _(Makes completeness verifiable and consistent across languages.)_
- **E202612025324e04f:FR008** — A dependency whose source the review cannot access is reported as not checked, with the reason, and never as clean; it does not stop the review. _(A private package has nothing to read, scan or look up, so it is a declared limit rather than a coverage gap.)_

**s1:**

- **E202612025324e04f:S001:FR001** — A language is described in one place covering what it claims, how its dependencies are established, how its versions compare and how its tests are named and run. _(One description replaces four duplicated lists.)_

**s2:**

- **E202612025324e04f:S002:FR001** — The review applies every language that claims part of a repository and presents one merged result. _(Polyglot repositories such as insrc itself must be covered in full.)_

**s3:**

- **E202612025324e04f:S003:FR001** — Every review report carries a coverage section naming what was audited, recognised but not audited, and not recognised. _(Closes the silent-omission gap for every language, including ones not yet built.)_

**s4:**

- **E202612025324e04f:S004:FR001** — A review stops, naming exactly what is missing and how to resolve it, when required coverage is missing. _(Settled decision: missing required coverage stops the review.)_

**s5:**

- **E202612025324e04f:S005:FR001** — Advisories are looked up for public-registry packages only; a dependency whose source the review cannot access is reported as not checked and never as clean, and a failed lookup is reported as unavailable. _(Protects internal names and keeps gaps from reading as clean.)_
- **E202612025324e04f:S005:FR002** — Each ecosystem decides whether an installed version falls inside an advisory's affected range by its own version rules. _(Version ordering differs between ecosystems.)_
- **E202612025324e04f:S005:FR003** — Git-URL and tarball dependencies and dependencies through an undeclared proxy are reported as not checked; workspace and local-path dependencies are reviewed as the repository's own code. _(The review never fetches arbitrary remote code, and a private package is a declared limit rather than a coverage gap.)_

**s6:**

- **E202612025324e04f:S006:FR001** — Running project tooling during dependency resolution requires an explicit per-repo permission that is off by default. _(Keeps repository-controlled code from running without consent.)_

**s7:**

- **E202612025324e04f:S007:FR001** — The four tools that today hard-code language knowledge read it from the shared description, with existing behaviour unchanged for languages not yet migrated. _(Removes duplication without a behaviour change for existing audits.)_

**s8:**

- **E202612025324e04f:S008:FR001** — Any language can prove its support against one shared set of cases, and cases that need an absent real tool are skipped visibly. _(Makes completeness verifiable and consistent across languages.)_

## 3. Non-goals

- **Migrating the existing npm, pip/pipenv/poetry and cargo audits to the new contract.** — Settled in the SPEC: each existing integration migrates inside its own language epic (TS/JS, Python, Rust), not the foundation, so the foundation stays small and the contract is exercised by real languages.
- **Delivering support for any specific new ecosystem (pnpm, yarn, Go, Java, Kotlin, Scala, Ruby, C#).** — Each language is its own epic after the foundation; the foundation only provides the seams they plug into.
- **Extending what the indexer parses for any language, including adding a parser for a language it does not read.** — The reach of the analyzer and design review is bounded by the indexer; widening it belongs to each language epic, and Ruby, the only roster language without a parser, is added in the Ruby epic.
- **Language-specific vulnerability checklists for the security review's code pass.** — Agreed as a separate cross-cutting epic after the language epics, because it touches the shared prompt and benefits from seeing several languages together.
- **Bringing the code review flow to parity.** — The code review is being rewritten and its endpoints are disabled; parity belongs to that rewrite.
- **Returning findings with an incomplete verdict, or a verdict limited to an acknowledged scope.** — Ruled out in the SPEC: missing required coverage stops the review.
- **Running project code during dependency resolution without explicit approval.** — Ruled out in the SPEC; the default stays hermetic and execution needs per-repo permission.
- **A locally downloaded advisory database.** — Ruled out in favour of online lookups that send only public-registry coordinates.
- **Fetching or scanning dependencies that come from a git URL or tarball.** — Decided with the user: the review never fetches arbitrary remote code, so such dependencies are reported as not checked.

## 4. Assumptions

- `high` Reviews run on the user's own repositories, so establishing a dependency graph with the ecosystem's own tooling is acceptable when the repository has been explicitly permitted. [[c7]]
- `high` An online advisory service is acceptable provided only public-registry coordinates are sent. [[c7]]
- `med` The existing evidence-provider categories remain the review-level seam, and language handling sits beneath them. [[c5]]
- `med` Ruby is the only language on the roster that the indexer does not already parse. [[c8]]
- `med` The typecheck and test defaults the build gate already holds for node, python, go, rust and jvm projects can seed the shared per-language description. [[c3]]
- `high` Real ecosystem tools are not installed on every machine, so tests that need them can only run where the tool exists and must be reported as skipped, never as passed, elsewhere. [[c7]]

## 5. Constraints

| ID | Type | Text | Source |
| :--- | :--- | :--- | :--- |
| `k1` | invariant | A review never completes with an unsupported ecosystem or an unresolved coverage gap; it stops and names exactly what is missing. A private package is a declared limit, not missing coverage (k9). | [[c6]] |
| `k2` | invariant | A failed or unreadable advisory lookup is reported as unavailable, never as clean. | [[c7]] |
| `k3` | contract | Only public-registry coordinates are sent to the advisory service; nothing about a private package is sent, and a private package is never looked up under a similar public name. | [[c13]] |
| `k4` | invariant | Project code runs during dependency resolution only with explicit per-repo permission that is off by default; the lockfile-only mode shipped by the security-review fix stays the default. | [[c9]] |
| `k5` | contract | Every language handling that claims part of a repository runs and the results are merged; no handling takes precedence by order. | [[c7]] |
| `k6` | invariant | The existing npm, pip family and cargo audits keep their current behaviour until their own language epic migrates them. | [[c6]] |
| `k7` | stakeholder | An audit must establish direct and transitive dependencies; when the graph cannot be established the review stops. | [[c6]] |
| `k8` | contract | Each language epic pins its ecosystem roster and proves it against the shared acceptance suite; tests that need a real tool are gated and reported as skipped when the tool is absent. | [[c6]] |
| `k9` | contract | A private package is a dependency whose source the review cannot access: it is not in the repository and is not available as a public-registry package, so there is nothing to read, scan or look up. It is reported as 'not checked: source not accessible', never as clean, and it is a declared limit that does not stop the review. | [[c13]] |
| `k10` | contract | Workspace siblings and local-path dependencies are in the repository and are reviewed as its code, not treated as private. Git-URL and tarball dependencies are reported as not checked because the review never fetches arbitrary remote code. A private proxy of a public registry counts as public only when the repository declares it a mirror. A dependency whose source cannot be determined is reported as not checked, never assumed public. | [[c14]] |
| `k11` | convention | Test-file naming and the typecheck and test commands for a language are described once and used by both the build gate and the analyzer. | [[c3]] |

## 6. Stories

### 6.1 STORY-5324e04f06fc2842-s1 — Add a language by describing it once

**User value:** `size: M`

A maintainer adds support for a language by writing one description of what it claims in a repository, how its dependencies are established, how its versions compare and how its tests are named and run, instead of editing four separate places.

**Extends:** [[c5]] [[c10]]

**Acceptance criteria:**

- **ac1:** Given a language description that names the manifests and directories it claims, when a review inspects a repository, then the description decides which paths the language claims, and each claimed path is attributed to that language. _(operationalizes `k5`)_
- **ac2:** Given a language description that says how its dependency graph is established, when a review needs a project's dependency graph, then the description states, for that project, whether the graph can be read from repository files alone or needs the ecosystem's own tooling. _(operationalizes `k4`, `k7`)_
- **ac3:** Given a language description that is missing a required part, when it is registered, then registration is refused with a message naming the missing part, and the language is not treated as supported. _(operationalizes `k1`)_
- **ac4:** Given two language descriptions that claim the same directory, when the repository is inspected, then both descriptions claim it and neither is dropped. _(operationalizes `k5`)_
- **ac28:** Given a language description that says how its versions compare, when an installed version is matched against a version range, then the comparison follows that description's rules, and a version those rules cannot compare is reported as unresolved. _(operationalizes `k2`)_
- **ac29:** Given a language description that says how its test files are named and how its projects are typechecked and tested, when the build gate or the analyzer asks about a project in that language, then they use those test-file names and those commands. _(operationalizes `k11`)_

**Local constraints:**

- `lc1` (invariant) Anything a description does not claim is reported as not recognised, never silently ignored. [[c6]]

### 6.2 STORY-5324e04f06fc2842-s2 — Review every language a repository contains

**User value:** `size: M`

A reviewer of a repository that mixes languages gets every applicable language checked and one merged result.

**Depends on:** `s1`

**Extends:** [[c10]]

**Acceptance criteria:**

- **ac5:** Given a repository with TypeScript at its root, a second npm project in a subdirectory and a Kotlin project built with Gradle, when a review runs, then every language handling that claims part of the repository runs, and each project is audited or reported by name. _(operationalizes `k5`)_
- **ac6:** Given two languages that both claim one directory, when a review runs, then both run and neither shadows the other, whatever order they were registered in. _(operationalizes `k5`)_
- **ac7:** Given one language's handling that fails or cannot run, when the other languages complete, then the failure is reported against that language and the review does not report overall success. _(operationalizes `k1`)_

### 6.3 STORY-5324e04f06fc2842-s3 — Reviews say what was and was not covered

**User value:** `size: M`

A reader can tell at a glance what a review checked, what it recognised but could not check, and what it did not recognise.

**Depends on:** `s2`

**Acceptance criteria:**

- **ac8:** Given a repository with audited, recognised-but-unaudited and unrecognised ecosystems, when the review reports, then one coverage section lists each ecosystem and directory under exactly one of those three headings. _(operationalizes `k1`)_
- **ac9:** Given an ecosystem in the repository that no language recognises, when the review reports, then it appears under not recognised together with its manifest path. _(operationalizes `k1`)_
- **ac10:** Given a repository whose ecosystems are all audited, when the review reports, then the coverage section says so explicitly instead of being absent. _(operationalizes `k1`)_

### 6.4 STORY-5324e04f06fc2842-s4 — A review stops when required coverage is missing

**User value:** `size: M`

The user is never given a clean-looking result for a repository the review could not fully cover.

**Depends on:** `s3`

**Acceptance criteria:**

- **ac11:** Given a repository containing an ecosystem that no language recognises, when a review runs, then the review stops, produces no findings and no clean verdict, and names the ecosystem, its location and what would make it supported. _(operationalizes `k1`)_
- **ac12:** Given a recognised ecosystem whose dependency graph cannot be fully established, when a review runs, then the review stops and names the project and the reason. _(operationalizes `k1`, `k7`)_
- **ac13:** Given a file in a language that has no package ecosystem and no required review of its own, when a review runs, then the documented definition of required coverage decides whether it stops the review, and the same definition applies to every language. _(operationalizes `k1`)_

**Local constraints:**

- `lc2` (contract) What counts as required coverage is defined once, documented, and applied identically to every language. [[c6]]

### 6.5 STORY-5324e04f06fc2842-s5 — Look up advisories for public packages only

**User value:** `size: L`

Vulnerabilities in dependencies are exposed without sending internal package names to an outside service.

**Depends on:** `s1`

**Extends:** [[c12]]

**Acceptance criteria:**

- **ac14:** Given resolved dependencies, some from public registries and some from private sources, when advisories are looked up, then only the public-registry coordinates leave the machine. _(operationalizes `k3`)_
- **ac15:** Given a dependency whose source the review cannot access: it is not in the repository and is not available as a public-registry package, when coverage is reported, then it is listed as 'not checked: source not accessible', is never reported as clean, and nothing about it is sent to the advisory service. _(operationalizes `k3`, `k9`, `k2`)_
- **ac16:** Given an advisory service that is unreachable or returns an unreadable answer, when advisories are looked up, then the affected packages are reported as unavailable, never as clean, and the review does not complete as covered. _(operationalizes `k2`, `k1`)_
- **ac17:** Given an advisory that names affected versions by an ecosystem's own version rules, when an installed version is matched against it, then that ecosystem's rules decide whether the version is affected, and a version the rules cannot compare is reported as unresolved. _(operationalizes `k2`)_
- **ac30:** Given dependencies that come from a git URL or a tarball URL, when the review runs, then they are reported as 'not checked' with the reason, nothing is fetched from those locations, and the review does not stop for them. _(operationalizes `k10`, `k9`)_
- **ac31:** Given a workspace sibling or a local-path dependency whose source is in the repository, when the review runs, then it is reviewed as part of the repository's own code and is not reported as a private package. _(operationalizes `k10`)_
- **ac32:** Given a private proxy of a public registry, once with the repository declaring it a mirror and once without, when advisories are looked up, then packages through the declared mirror are treated as public and looked up, and packages through an undeclared proxy are reported as not checked. _(operationalizes `k10`, `k3`)_
- **ac33:** Given a dependency whose source the review cannot determine, when advisories are looked up, then it is reported as 'not checked' and is never assumed to be public. _(operationalizes `k10`, `k2`)_
- **ac34:** Given a repository whose only gap is one or more private packages, when a review runs, then the review completes, lists each as not checked in the coverage section, and does not report a clean result for them. _(operationalizes `k1`, `k9`)_

### 6.6 STORY-5324e04f06fc2842-s6 — Project tooling runs only with explicit permission

**User value:** `size: M`

A repository's own build tooling is run to establish its dependencies only when the owner has allowed it for that repository.

**Depends on:** `s1`

**Extends:** [[c9]]

**Acceptance criteria:**

- **ac18:** Given a repository with no permission set, when establishing its dependency graph needs the project's own scripts or plugins, then nothing of the project runs and the review stops, naming the project and how to enable permission. _(operationalizes `k4`, `k1`)_
- **ac19:** Given permission granted for a repository, when the graph needs the ecosystem's own tooling, then the tooling runs isolated from the checkout, the checkout is left unchanged, and the resolved graph is used for the audit. _(operationalizes `k4`)_
- **ac20:** Given permission granted for one repository, when another repository is reviewed, then the other repository is unaffected and still needs its own permission. _(operationalizes `k4`)_
- **ac21:** Given a project whose dependency graph can be read from its lockfiles, when permission is off, then the review still audits it without running anything of the project. _(operationalizes `k4`)_

### 6.7 STORY-5324e04f06fc2842-s7 — Reviewers and maintainers get one answer about which languages a repository contains

**User value:** `size: L`

Adding a language changes one place, and the security review, package tool, build gate and analyzer give the same answer about which languages a repository contains.

**Depends on:** `s1`, `s2`

**Extends:** [[c5]] [[c10]]

**Acceptance criteria:**

- **ac22:** Given a language that is described once, when the security review, package tool, build gate and analyzer ask what a repository contains, then all four give consistent answers for that language. _(operationalizes `k5`)_
- **ac23:** Given a language not yet migrated to the shared description, such as npm, the pip family or cargo, when any of the four asks about it, then its existing behaviour is unchanged. _(operationalizes `k6`)_
- **ac24:** Given a language added by its description alone, when the four tools run on a repository using it, then none of them needed a language-specific edit. _(operationalizes `k5`)_

### 6.8 STORY-5324e04f06fc2842-s8 — Prove a language's support is complete with one shared suite

**User value:** `size: M`

A language epic can show, with evidence that is the same for every language, that its support is complete.

**Depends on:** `s4`, `s5`, `s6`, `s7`

**Acceptance criteria:**

- **ac25:** Given a language description and fixtures for each ecosystem in its pinned roster, when the shared suite runs, then it proves detection, review integration, direct and transitive auditing and stopping on a coverage gap, or names the case that failed. _(operationalizes `k8`, `k7`, `k1`)_
- **ac26:** Given a case that needs a real ecosystem tool that is not installed, when the suite runs, then the case is reported as skipped, never as passed, and the language is not declared complete from skipped cases alone. _(operationalizes `k8`)_
- **ac27:** Given a new language being added, when it is run through the suite, then it needs only its own fixtures and the shared cases are reused unchanged. _(operationalizes `k8`)_

### 6.9 STORY-5324e04f06fc2842-s9 — Run a complete audit in one step

**User value:**

A reviewer who runs the security review gets one audit that finds every language's projects, looks up advisories for the public packages, records every outcome as a coverage entry and stops with a named reason when coverage is missing, without each language epic building that assembly again.

**Acceptance criteria:**

- **ac1:** Given a repository whose projects are all audited by registered language units, when the security review runs, then the review completes, and every dependency of every project has its advisory outcome (matched, clean, not checked or unavailable) present as a coverage entry.
- **ac2:** Given dependencies the review cannot look up (a private package, a git or tarball source, an undeclared proxy, an unknown source), when the security review runs, then each appears as not checked with its reason and never as clean, and those dependencies alone do not stop the review.
- **ac3:** Given an advisory service that is unreachable or answers unreadably, when the security review runs, then the affected packages appear as unavailable and the review stops, naming them and what would resolve it.
- **ac4:** Given a unit that failed or could not run, a graph that could not be established, a refused tooling session or an ecosystem no unit recognises, when the security review runs, then the review stops, returns no findings and no clean verdict, and names what is missing and what would resolve it.
- **ac5:** Given a repository whose only audited projects are npm, pip-family or cargo, which the existing audit handles, when the security review runs, then those audits behave as they do today.

## 7. References

- **[[c1]]** `code` `src/workflow/security-review/dependency-advisories.ts:57-76` — "const MANIFEST_FILES: ReadonlyArray<readonly [string, Manager]> = ["
- **[[c2]]** `code` `src/daemon/tools/builtins/pkg/index.ts:41-44` — "export type Manager ="
- **[[c3]]** `code` `src/daemon/steps/build-step/validation-checks.ts:52` — "export type ProjectType = 'node' | 'python' | 'go' | 'rust' | 'jvm' | 'unknown';"
- **[[c4]]** `code` `src/analyze/explore/test-locate.ts:47-48` — "const TEST_STEM_RX = /^(test_|spec_)|(_test|_spec)$/i;"
- **[[c5]]** `code` `src/workflow/review-round/evidence-provider.ts:24` — "export type EvidenceProviderCategory = 'secret-scan' | 'sast' | 'dependency-sbom' | 'iac-container' | 'language-native';"
- **[[c6]]** `doc` `docs/standalone/complete-language-coverage-across-reviews-E20261202ce5d9546/SPEC.md` — "Unsupported ecosystems or unresolved coverage gaps stop the review."
- **[[c7]]** `stakeholder` `user confirmation in chat of the converged SPEC` — "Advisory source: online lookups; only public-registry coordinates are sent; internal or private packages are reported 'not checked: private source'; a failed lookup is 'unavailable', never clean."
- **[[c8]]** `code` `src/indexer/resolver.ts:365-368` — "return EXT_TO_LANG[ext] ?? 'config';"
- **[[c9]]** `prior-artifact` `docs/standalone/stop-security-review-from-executing-code-E2026120140704969/S001/LLD.md`
- **[[c10]]** `analyze-bundle` `s1 analyzeBundles[0]` — "a repo with pom.xml, build.gradle.kts, Gemfile, composer.json and a .csproj returned no managers and no note"
- **[[c12]]** `code` `src/workflow/security-review/collect-dependency-advisories.ts:64` — "readonly unavailableSources: readonly string[];"
- **[[c13]]** `stakeholder` `user statement in chat while defining 'private package'` — "private packages by this definition doesn't allow access to source, so there's nothing that can be scanned"
- **[[c14]]** `stakeholder` `user decision in chat on git-URL dependencies and private proxies` — "1. I'd treat them as not checked, because the review shouldn't fetch arbitrary remote code 2. I'd treat them as public only if the repository declares the proxy a mirror, - ok"

## 8. Open questions

- Item s1d: Decide, in the foundation's design, the definition of required coverage for a file in a language with no package ecosystem (ac13, lc2), so a stray script in an unsupported language does not block every review. Private packages are not part of this question: they are a declared limit that does not stop a review (k9, ac34).

## Resolved questions

- `q9fc26052` — Item s1d: Decide, in the foundation's design, the definition of required coverage for a file in a language with no package ecosystem (ac13, lc2), so a stray script in an unsupported language does not block every review. Private packages are not part of this question: they are a declared limit that does not stop a review (k9, ac34).
  - **resolved**: Explicit declaration — User chose A in chat: files in a language with no package ecosystem are required only when the repository's review configuration declares them required; undeclared files are listed under not recognised in the coverage section and never block. The per-repo required-languages/paths setting defaults to empty and sits beside the per-repo tooling permission (k4). _(2026-12-02T15:34:20.217Z)_

## Citations

- **[[c1]]** `code` `src/workflow/security-review/dependency-advisories.ts:57-76` — "const MANIFEST_FILES: ReadonlyArray<readonly [string, Manager]> = ["
- **[[c2]]** `code` `src/daemon/tools/builtins/pkg/index.ts:41-44` — "export type Manager ="
- **[[c3]]** `code` `src/daemon/steps/build-step/validation-checks.ts:52` — "export type ProjectType = 'node' | 'python' | 'go' | 'rust' | 'jvm' | 'unknown';"
- **[[c4]]** `code` `src/analyze/explore/test-locate.ts:47-48` — "const TEST_STEM_RX = /^(test_|spec_)|(_test|_spec)$/i;"
- **[[c5]]** `code` `src/workflow/review-round/evidence-provider.ts:24` — "export type EvidenceProviderCategory = 'secret-scan' | 'sast' | 'dependency-sbom' | 'iac-container' | 'language-native';"
- **[[c6]]** `doc` `docs/standalone/complete-language-coverage-across-reviews-E20261202ce5d9546/SPEC.md` — "Unsupported ecosystems or unresolved coverage gaps stop the review."
- **[[c7]]** `stakeholder` `user confirmation in chat of the converged SPEC` — "Advisory source: online lookups; only public-registry coordinates are sent; internal or private packages are reported 'not checked: private source'; a failed lookup is 'unavailable', never clean."
- **[[c8]]** `code` `src/indexer/resolver.ts:365-368` — "return EXT_TO_LANG[ext] ?? 'config';"
- **[[c9]]** `prior-artifact` `docs/standalone/stop-security-review-from-executing-code-E2026120140704969/S001/LLD.md`
- **[[c10]]** `analyze-bundle` `s1 analyzeBundles[0]` — "a repo with pom.xml, build.gradle.kts, Gemfile, composer.json and a .csproj returned no managers and no note"
- **[[c12]]** `code` `src/workflow/security-review/collect-dependency-advisories.ts:64` — "readonly unavailableSources: readonly string[];"
- **[[c13]]** `stakeholder` `user statement in chat while defining 'private package'` — "private packages by this definition doesn't allow access to source, so there's nothing that can be scanned"
- **[[c14]]** `stakeholder` `user decision in chat on git-URL dependencies and private proxies` — "1. I'd treat them as not checked, because the review shouldn't fetch arbitrary remote code 2. I'd treat them as public only if the repository declares the proxy a mirror, - ok"
