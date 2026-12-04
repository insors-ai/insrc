<!-- insrc:artifact DEF-56dbacf7c5b20de4 -->

# Epic: shared-language-coverage-foundation-reviews

## Summary

**Flavor:** enhancement
**Seeded from:** `SPEC-ce5d954691441e27`
**Tracker:** [insors-ai/insrc#484](https://github.com/insors-ai/insrc/issues/484)

Every review should say plainly what it checked and refuse to call a repository covered when part of it was not. This epic lays the shared groundwork that lets each language be added one at a time: one agreed way for a language to describe what it understands, one place that gathers every language in a repository and reports gaps, one complete audit the security review runs, and one agreed bar a language must clear to count as supported. The security review starts clean, covering only languages added this way, while the build gate, package tool and analyzer go on behaving as they do today until each language moves over.

## Contents

1. [Problem](#1-problem)
2. [Functional requirements](#2-functional-requirements)
3. [Non-goals](#3-non-goals)
4. [Assumptions](#4-assumptions)
5. [Constraints](#5-constraints)
6. [Stories](#6-stories)
7. [References](#7-references)

## 1. Problem

Insrc's reviews look complete when they are not. The security review's dependency audit covers npm, pip-family and cargo projects; pnpm, yarn and Go projects are recognised but not audited, and projects built with Maven, Gradle, sbt, NuGet, Bundler, Composer or any other ecosystem are not recognised at all, so a repository that uses only those gets neither an audit nor a note saying so [[c1]]. The same knowledge about which languages and ecosystems exist is written separately in four places (the security review, the package tool, the build gate and the analyzer), so each answers differently and none reports what it does not know [[c1]] [[c2]] [[c3]] [[c4]]. A repository may mix several languages (insrc itself combines TypeScript, a second npm project and a Kotlin project built with Gradle), yet nothing runs every applicable language's checks and joins the results. Where a dependency graph cannot be read from repository files there is no agreed rule for when the review may establish it by running the ecosystem's own tooling, and no agreed behaviour when coverage is missing: an unsupported or partly covered project simply passes unnoticed [[c5]] [[c6]].

## 2. Functional requirements

- **E2026120356dbacf7:FR001** — Every review of a repository identifies each language and ecosystem it contains and states, for each, whether it was audited, recognised but not audited, or not recognised. _(Closes the silent-omission gap for every language, including ones not yet built.)_
- **E2026120356dbacf7:FR002** — When a repository holds several languages, the review applies the handling of every language that claims part of it and presents one merged result, with no language shadowing another. _(Repositories such as insrc itself mix TypeScript, a second npm project and a Kotlin Gradle project.)_
- **E2026120356dbacf7:FR003** — A review stops, naming exactly what is missing and how to resolve it, when a required language or ecosystem is unsupported, its dependency graph cannot be fully established, or an advisory outcome cannot be determined. _(Settled decision: missing required coverage stops the review.)_
- **E2026120356dbacf7:FR004** — A language can describe, in one place, what it claims in a repository, how its direct and transitive dependencies are established, how its versions are compared, how its test files are named and how it is typechecked and tested; the security review, package tool, build gate and analyzer all read from that one description. _(Removes the four duplicated lists so adding a language is one change.)_
- **E2026120356dbacf7:FR005** — Dependency advisories are looked up for public-registry packages only; private or internal packages are reported as not checked, and a failed lookup is reported as unavailable, never clean. _(Protects internal package names and keeps gaps from reading as clean.)_
- **E2026120356dbacf7:FR006** — Running a project's own tooling to establish its dependency graph requires explicit per-repo permission that is off by default, and a project that needs it without permission stops the review with instructions to enable it. _(Keeps repository-controlled code from running without consent.)_
- **E2026120356dbacf7:FR007** — The security review runs one complete audit that finds every language's projects, looks up advisories, records every outcome and stops with named reasons, covering only languages added through the shared description. _(One owner for the join of detection, advisories, coverage and the stop, with no second legacy path.)_
- **E2026120356dbacf7:FR008** — A shared acceptance suite lets any language prove detection, review integration, direct and transitive auditing and stopping on gaps against fixtures, and tests that need a real tool are skipped visibly when the tool is absent. _(Gives every language epic one bar for completeness.)_

**s1:**

- **E2026120356dbacf7:S001:FR001** — A language is added by one description that is refused, naming what is wrong, when it is incomplete or inconsistent.

**s2:**

- **E2026120356dbacf7:S002:FR001** — One pass over a repository runs every claiming language and records every project, failure and unrecognised ecosystem.

**s3:**

- **E2026120356dbacf7:S003:FR001** — A single coverage section states, for every project and dependency outcome, whether it was audited and if not why.

**s4:**

- **E2026120356dbacf7:S004:FR001** — From a repository's coverage, one rule decides whether it is complete or must stop, naming each cause.

**s5:**

- **E2026120356dbacf7:S005:FR001** — Every resolved dependency gets exactly one advisory outcome, and only provably public coordinates are sent.

**s6:**

- **E2026120356dbacf7:S006:FR001** — Project tooling runs only in isolation and only for a repository whose owner permitted it.

**s7:**

- **E2026120356dbacf7:S007:FR001** — Four tools answer which described languages and projects a repository holds from one source.

**s9:**

- **E2026120356dbacf7:S009:FR001** — The security review gets its dependency audit from one assembly of detection, advisories, coverage and the stop decision, with no other audit path.

**s8:**

- **E2026120356dbacf7:S008:FR001** — Any language proves its support against one shared set of cases, with absent tools reported as skipped.

## 3. Non-goals

- **Migrating npm, pip/pipenv/poetry and cargo to the new contract.** — Settled in the SPEC: each migrates inside its own language epic (TS/JS, Python, Rust). Until then the security review stops on them, while the build gate, package tool and analyzer behave as today.
- **Keeping the previous dependency audit running inside the security review while languages migrate.** — Decided with the user: nothing calls the security review until the review orchestration is built, so it needs no legacy support.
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
- `high` Nothing calls the security review until the review orchestration is built, so changing what it audits breaks no gate. [[c17]]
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
| `k4` | invariant | Project code runs during dependency resolution only with explicit per-repo permission that is off by default; establishing a dependency graph by reading repository files, without running project code, stays the default. | [[c9]] |
| `k5` | contract | Every language handling that claims part of a repository runs and the results are merged; no handling takes precedence by order. | [[c7]] |
| `k6` | invariant | The build gate, the package tool and the analyzer keep their current behaviour for npm, the pip family and cargo until each language's own epic migrates it. | [[c17]] |
| `k7` | stakeholder | An audit must establish direct and transitive dependencies; when the graph cannot be established the review stops. | [[c6]] |
| `k8` | contract | Each language epic pins its ecosystem roster and proves it against the shared acceptance suite; tests that need a real tool are gated and reported as skipped when the tool is absent. | [[c6]] |
| `k9` | contract | A private package is a dependency whose source the review cannot access: it is not in the repository and is not available as a public-registry package, so there is nothing to read, scan or look up. It is reported as 'not checked: source not accessible', never as clean, and it is a declared limit that does not stop the review. | [[c13]] |
| `k10` | contract | Workspace siblings and local-path dependencies are in the repository and are reviewed as its code, not treated as private. Git-URL and tarball dependencies are reported as not checked because the review never fetches arbitrary remote code. A private proxy of a public registry counts as public only when the repository declares it a mirror. A dependency whose source cannot be determined is reported as not checked, never assumed public. | [[c14]] |
| `k11` | convention | Test-file naming and the typecheck and test commands for a language are described once and used by both the build gate and the analyzer. | [[c3]] |
| `k12` | stakeholder | Files in a language with no package ecosystem are required coverage only when the repository's own setting declares them, and the setting is empty by default; undeclared files are listed as not recognised and never stop a review. | [[c11]] |
| `k13` | stakeholder | Coverage always spans the whole repository, even when a review's targets are narrowed. | [[c15]] |
| `k14` | contract | Ecosystems that no language recognises are detected from a maintained catalogue of known ecosystem marker files and are named with their location; an ecosystem missing from the catalogue goes undetected, and that limit is stated. | [[c15]] |
| `k15` | stakeholder | An installed version that an ecosystem's rules cannot compare is reported as unavailable and stops the review. | [[c15]] |
| `k16` | stakeholder | The stop on missing coverage applies from the first release that wires it into the security review, with no flag to turn it off. | [[c16]] |
| `k17` | stakeholder | The security review keeps no legacy support: it audits only through registered language units, so an ecosystem without a unit, including npm, the pip family and cargo, is missing coverage like any other, and the previous dependency audit is not used by it. | [[c17]] |

## 6. Stories

### 6.1 STORY-56dbacf7c5b20de4-s1 — Add a language by describing it once

**User value:** `size: L`

A maintainer adds support for a language by writing one description of what it claims in a repository, how its dependencies are established, how its versions compare and how its tests are named and run, instead of editing four separate places.

**Extends:** [[c10]]

**Acceptance criteria:**

- **ac1:** Given a language description that names the manifests and directories it claims, when a review inspects a repository, then the description decides which paths the language claims, and each claimed path is attributed to that language. _(operationalizes `k5`)_
- **ac2:** Given a language description that says how its dependency graph is established, when a review needs a project's dependency graph, then the description states, for that project, whether the graph can be read from repository files alone or needs the ecosystem's own tooling, and how long establishing it may take. _(operationalizes `k4`, `k7`)_
- **ac3:** Given a language description that is missing a required part, when it is registered, then registration is refused with a message naming the missing part, and the language is not treated as supported. _(operationalizes `k1`)_
- **ac4:** Given two language descriptions that claim the same directory, when the repository is inspected, then both descriptions claim it and neither is dropped. _(operationalizes `k5`)_
- **ac28:** Given a language description that says how its versions compare, when an installed version is compared with a version range, then the comparison follows that description's rules, and a version those rules cannot compare is reported as such. _(operationalizes `k15`)_
- **ac29:** Given a language description that says how its test files are named and how its projects are typechecked and tested, when the build gate or the analyzer asks about a project in that language, then they use those test-file names and those commands. _(operationalizes `k11`)_

### 6.2 STORY-56dbacf7c5b20de4-s2 — Review every language a repository contains

**User value:** `size: L`

A reviewer of a repository that mixes languages gets every applicable language checked and one merged result.

**Depends on:** `s1`

**Acceptance criteria:**

- **ac5:** Given a repository with TypeScript at its root, a second npm project in a subdirectory and a Kotlin project built with Gradle, with units registered for those languages, when its contents are gathered, then every language handling that claims part of the repository runs, and each project is reported by name. _(operationalizes `k5`)_
- **ac6:** Given two languages that both claim one directory, when the repository is gathered, then both run and neither shadows the other, whatever order they were registered in. _(operationalizes `k5`)_
- **ac7:** Given one language's handling that fails or cannot run, when the other languages complete, then the failure is recorded against that language and the repository is not reported as covered. _(operationalizes `k1`)_
- **ac40:** Given a language's handling that runs longer than the time limit its description declares, when the limit passes, then it is abandoned and recorded as failed against that language, and the other languages still complete. _(operationalizes `k1`, `k5`)_
- **ac41:** Given a review whose targets are narrowed to part of a repository, when the repository is gathered, then the whole repository is covered, not only the targeted part. _(operationalizes `k13`)_
- **ac42:** Given a repository containing a known ecosystem marker that no registered language claims, when the repository is gathered, then the ecosystem is recorded as not recognised with the location of the marker, and other unclaimed files are listed without being treated as an ecosystem. _(operationalizes `k14`, `k1`)_

### 6.3 STORY-56dbacf7c5b20de4-s3 — Reviews say what was and was not covered

**User value:** `size: M`

A reader can tell at a glance what a review checked, what it recognised but could not check, and what it did not recognise.

**Depends on:** `s2`

**Acceptance criteria:**

- **ac8:** Given a repository with audited, recognised-but-unaudited and unrecognised ecosystems, when its coverage is reported, then one coverage section lists each ecosystem and directory under exactly one heading. _(operationalizes `k1`)_
- **ac9:** Given an ecosystem in the repository that no language recognises, when coverage is reported, then it appears under not recognised together with its marker's path. _(operationalizes `k14`, `k1`)_
- **ac10:** Given a repository whose ecosystems are all audited, when coverage is reported, then the coverage section says so explicitly instead of being absent. _(operationalizes `k1`)_
- **ac43:** Given any project or dependency that was not audited, when coverage is reported, then it is listed with the reason it was not audited. _(operationalizes `k1`)_

### 6.4 STORY-56dbacf7c5b20de4-s4 — Decide when required coverage is missing

**User value:** `size: M`

The user is never given a clean-looking result for a repository that could not be fully covered, and is told exactly what is missing.

**Depends on:** `s3`

**Acceptance criteria:**

- **ac11:** Given coverage that includes an ecosystem no language recognises, when it is evaluated, then the evaluation says stop and names the ecosystem, its location and what would make it supported. _(operationalizes `k1`, `k14`)_
- **ac12:** Given coverage that includes a recognised project whose dependency graph could not be fully established, a failed language or a refused tooling run, when it is evaluated, then the evaluation says stop and names the project, the cause and what would resolve it. _(operationalizes `k1`, `k7`)_
- **ac13:** Given a file in a language that has no package ecosystem, when coverage is evaluated, then it stops the review only when the repository's own setting declares it required, and the same definition applies to every language. _(operationalizes `k12`)_
- **ac44:** Given coverage that includes an advisory outcome that is unavailable, including a version that cannot be compared, when it is evaluated, then the evaluation says stop and names the packages affected. _(operationalizes `k2`, `k15`)_
- **ac34:** Given coverage whose only gaps are declared limits such as private packages and git or tarball sources, when it is evaluated, then the evaluation says complete, lists each as a limit and does not report them as clean. _(operationalizes `k9`, `k10`)_

**Local constraints:**

- `lc1` (contract) What counts as required coverage is defined once, documented, and applied identically to every language. [[c6]]

### 6.5 STORY-56dbacf7c5b20de4-s5 — Look up advisories for public packages only

**User value:** `size: L`

Vulnerabilities in dependencies are exposed without sending internal package names to an outside service.

**Depends on:** `s1`

**Acceptance criteria:**

- **ac14:** Given resolved dependencies, some from public registries and some from private sources, when advisories are looked up, then only the public-registry coordinates leave the machine. _(operationalizes `k3`)_
- **ac15:** Given a dependency whose source the review cannot access: it is not in the repository and is not available as a public-registry package, when advisories are looked up, then it is reported as 'not checked: source not accessible', never as clean, and nothing about it is sent to the advisory service. _(operationalizes `k3`, `k9`, `k2`)_
- **ac16:** Given an advisory service that is unreachable or returns an unreadable answer, when advisories are looked up, then the affected packages are reported as unavailable, never as clean. _(operationalizes `k2`)_
- **ac17:** Given an advisory that names affected versions by an ecosystem's own version rules, when an installed version is matched against it, then that ecosystem's rules decide whether the version is affected, and a version the rules cannot compare is reported as unavailable with that reason. _(operationalizes `k2`, `k15`)_
- **ac30:** Given dependencies that come from a git URL or a tarball URL, when advisories are looked up, then they are reported as not checked with the reason, and nothing is fetched from those locations. _(operationalizes `k10`)_
- **ac31:** Given a workspace sibling or a local-path dependency whose source is in the repository, when advisories are looked up, then it is treated as part of the repository's own code and is not reported as a private package. _(operationalizes `k10`)_
- **ac32:** Given a private proxy of a public registry, once with the repository declaring it a mirror and once without, when advisories are looked up, then packages through the declared mirror are treated as public and looked up, and packages through an undeclared proxy are reported as not checked. _(operationalizes `k10`, `k3`)_
- **ac33:** Given a dependency whose source cannot be determined, when advisories are looked up, then it is reported as not checked and is never assumed to be public. _(operationalizes `k10`, `k2`)_

### 6.6 STORY-56dbacf7c5b20de4-s6 — Project tooling runs only with explicit permission

**User value:** `size: L`

A repository's own build tooling is run to establish its dependencies only when the owner has allowed it for that repository.

**Depends on:** `s1`

**Acceptance criteria:**

- **ac18:** Given a repository with no permission set, when establishing a dependency graph needs the project's own scripts or plugins, then nothing of the project runs and the project is recorded as refused, with how to enable permission. _(operationalizes `k4`, `k1`)_
- **ac19:** Given permission granted for a repository, when a graph needs the ecosystem's own tooling, then the tooling runs isolated from the checkout, the checkout is left unchanged, and the resolved graph is returned. _(operationalizes `k4`)_
- **ac20:** Given permission granted for one repository, when another repository is reviewed, then the other repository is unaffected and still needs its own permission. _(operationalizes `k4`)_
- **ac21:** Given a project whose dependency graph can be read from its lockfiles, when permission is off, then its graph is still established without running anything of the project. _(operationalizes `k4`)_

### 6.7 STORY-56dbacf7c5b20de4-s7 — Reviewers and maintainers get one answer about which languages a repository contains

**User value:** `size: L`

Adding a language changes one place, and the security review, package tool, build gate and analyzer give the same answer about which languages a repository contains.

**Depends on:** `s1`, `s2`

**Extends:** [[c10]]

**Acceptance criteria:**

- **ac22:** Given a language that is described once, when the security review, package tool, build gate and analyzer ask what a repository contains, then all four give consistent answers for that language. _(operationalizes `k5`, `k11`)_
- **ac23:** Given a language not yet migrated to the shared description, such as npm, the pip family or cargo, when the build gate, the package tool or the analyzer asks about it, then its existing behaviour is unchanged. _(operationalizes `k6`)_
- **ac24:** Given a language added by its description alone, when the four tools run on a repository using it, then none of them needed a language-specific edit. _(operationalizes `k5`)_

### 6.8 STORY-56dbacf7c5b20de4-s9 — Run a complete audit in one step

**User value:** `size: L`

A reviewer who runs the security review gets one audit that finds every language's projects, looks up advisories for the public packages, records every outcome and stops with named reasons when coverage is missing, without each language epic building that assembly again.

**Depends on:** `s2`, `s3`, `s4`, `s5`, `s6`

**Extends:** [[c12]]

**Acceptance criteria:**

- **ac35:** Given a repository whose projects are all audited by registered language units, when the security review runs, then the review completes, and every dependency of every project has its advisory outcome recorded in the coverage section. _(operationalizes `k5`, `k7`)_
- **ac36:** Given dependencies that cannot be looked up: a private package, a git or tarball source, an undeclared proxy or an unknown source, when the security review runs, then each appears as not checked with its reason and never as clean, and those dependencies alone do not stop the review. _(operationalizes `k9`, `k10`)_
- **ac37:** Given an advisory service that is unreachable or answers unreadably, or a version that cannot be compared, when the security review runs, then the affected packages appear as unavailable and the review stops, naming them and what would resolve it. _(operationalizes `k2`, `k15`)_
- **ac38:** Given a failed language, a graph that could not be established, a refused tooling run or an unrecognised ecosystem, when the security review runs in the first release that includes this audit, then the review stops with no flag to turn that off, returns no findings and no clean verdict, and names what is missing and what would resolve it. _(operationalizes `k1`, `k16`, `k4`)_
- **ac39:** Given a repository containing npm, pip-family or cargo projects for which no language unit is registered, when the security review runs, then it stops, naming each ecosystem, its location and what would make it supported, and the previous dependency audit is not run. _(operationalizes `k17`, `k1`)_

### 6.9 STORY-56dbacf7c5b20de4-s8 — Prove a language's support is complete with one shared suite

**User value:** `size: M`

A language epic can show, with evidence that is the same for every language, that its support is complete.

**Depends on:** `s4`, `s5`, `s6`, `s7`, `s9`

**Acceptance criteria:**

- **ac25:** Given a language description and fixtures for each ecosystem in its pinned roster, when the shared suite runs, then it proves detection, review integration, direct and transitive auditing and stopping on a coverage gap, or names the case that failed. _(operationalizes `k8`, `k7`, `k1`)_
- **ac26:** Given a case that needs a real ecosystem tool that is not installed, when the suite runs, then the case is reported as skipped, never as passed, and the language is not declared complete from skipped cases alone. _(operationalizes `k8`)_
- **ac27:** Given a new language being added, when it is run through the suite, then it needs only its own fixtures and the shared cases are reused unchanged. _(operationalizes `k8`)_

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
- **[[c10]]** `analyze-bundle` `s1 analyzeBundles[0]` — "the step handler calls collectDependencyAdvisories directly"
- **[[c11]]** `stakeholder` `user decision in chat on required coverage by explicit declaration` — "A is fine"
- **[[c12]]** `code` `src/workflow/security-review/handle-security-review-step.ts:353` — "const advisoryEvidence = await collectAdvisories(repoPath, targets);"
- **[[c13]]** `stakeholder` `user statement in chat while defining 'private package'` — "private packages by this definition doesn't allow access to source, so there's nothing that can be scanned"
- **[[c14]]** `stakeholder` `user decision in chat on git-URL dependencies and private proxies` — "1. I'd treat them as not checked, because the review shouldn't fetch arbitrary remote code 2. I'd treat them as public only if the repository declares the proxy a mirror, - ok"
- **[[c15]]** `stakeholder` `user confirmation in chat of the unresolved-version, narrowed-targets and marker-catalogue choices` — "yes, start with a new define. delete any redundant/superceded artifacts"
- **[[c16]]** `stakeholder` `user decision in chat on when the stop is enforced` — "go with option 1"
- **[[c17]]** `stakeholder` `user decision in chat that the security review needs no legacy support` — "review is disabled, no one calls the security review till the review orchestration is built. No legacy support needed"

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
- **[[c10]]** `analyze-bundle` `s1 analyzeBundles[0]` — "the step handler calls collectDependencyAdvisories directly"
- **[[c11]]** `stakeholder` `user decision in chat on required coverage by explicit declaration` — "A is fine"
- **[[c12]]** `code` `src/workflow/security-review/handle-security-review-step.ts:353` — "const advisoryEvidence = await collectAdvisories(repoPath, targets);"
- **[[c13]]** `stakeholder` `user statement in chat while defining 'private package'` — "private packages by this definition doesn't allow access to source, so there's nothing that can be scanned"
- **[[c14]]** `stakeholder` `user decision in chat on git-URL dependencies and private proxies` — "1. I'd treat them as not checked, because the review shouldn't fetch arbitrary remote code 2. I'd treat them as public only if the repository declares the proxy a mirror, - ok"
- **[[c15]]** `stakeholder` `user confirmation in chat of the unresolved-version, narrowed-targets and marker-catalogue choices` — "yes, start with a new define. delete any redundant/superceded artifacts"
- **[[c16]]** `stakeholder` `user decision in chat on when the stop is enforced` — "go with option 1"
- **[[c17]]** `stakeholder` `user decision in chat that the security review needs no legacy support` — "review is disabled, no one calls the security review till the review orchestration is built. No legacy support needed"
