<!-- insrc:artifact DEF-e2b0c8b9b30b6a93 -->

# Epic: shared-language-coverage-foundation-reviews

## Summary

**Flavor:** enhancement
**Seeded from:** `SPEC-ce5d954691441e27`
**Tracker:** [insors-ai/insrc#484](https://github.com/insors-ai/insrc/issues/484)

Every review should say plainly what it checked and refuse to call a repository covered when part of it was not. This epic lays the shared groundwork that lets each language be added one at a time: one agreed way for a language to describe what it understands, one place that gathers every language in a repository and reports gaps, one complete audit the security review runs, and one agreed bar a language must clear to count as supported. Each security review also works on a fixed, private copy of a stated scope, so other work going on in the repository cannot change what is being reviewed.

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

Insrc's reviews look complete when they are not. The security review's dependency audit covers npm, pip-family and cargo projects; pnpm, yarn and Go projects are recognised but not audited, and projects built with Maven, Gradle, sbt, NuGet, Bundler, Composer or any other ecosystem are not recognised at all, so a repository that uses only those gets neither an audit nor a note saying so [[c1]]. The same knowledge about which languages and ecosystems exist is written separately in four places (the security review, the package tool, the build gate and the analyzer), so each answers differently and none reports what it does not know [[c1]] [[c2]] [[c3]] [[c4]]. A repository may mix several languages (insrc itself combines TypeScript, a second npm project and a Kotlin project built with Gradle), yet nothing runs every applicable language's checks and joins the results. Where a dependency graph cannot be read from repository files there is no agreed rule for when the review may establish it by running the ecosystem's own tooling, and no agreed behaviour when coverage is missing: an unsupported or partly covered project simply passes unnoticed [[c5]] [[c6]]. A security review also has no defined scope: it reads a checkout that several agents may be changing at once, so work in progress from one can enter or disturb the review of another and what was reviewed cannot be stated [[c10]] [[c18]] [[c27]] [[c29]].

## 2. Functional requirements

- **E20261204e2b0c8b9:FR001** — Every review of a repository identifies each language and ecosystem it contains and states, for each, whether it was audited, recognised but not audited, or not recognised. _(Closes the silent-omission gap for every language, including ones not yet built.)_
- **E20261204e2b0c8b9:FR002** — When a repository holds several languages, the review applies the handling of every language that claims part of it and presents one merged result, with no language shadowing another. _(Repositories such as insrc itself mix TypeScript, a second npm project and a Kotlin Gradle project.)_
- **E20261204e2b0c8b9:FR003** — A review stops, naming exactly what is missing and how to resolve it, when a required language or ecosystem is unsupported, its dependency graph cannot be fully established, or an advisory outcome cannot be determined. _(Settled decision: missing required coverage stops the review.)_
- **E20261204e2b0c8b9:FR004** — A language can describe, in one place, what it claims in a repository including its source files, how its direct and transitive dependencies are established, how its versions are compared, how its test files are named and how it is typechecked and tested; the security review, package tool, build gate and analyzer all read from that one description. _(Removes the four duplicated lists so adding a language is one change.)_
- **E20261204e2b0c8b9:FR005** — Dependency advisories are looked up for public-registry packages only; private or internal packages are reported as not checked, and a failed lookup is reported as unavailable, never clean. _(Protects internal package names and keeps gaps from reading as clean.)_
- **E20261204e2b0c8b9:FR006** — Running a project's own tooling to establish its dependency graph requires explicit per-repo permission that is off by default, runs isolated on the supported platforms, and a project that needs it without permission stops the review with instructions to enable it. _(Keeps repository-controlled code from running without consent.)_
- **E20261204e2b0c8b9:FR007** — The security review runs one complete audit that finds every language's projects, looks up advisories, records every outcome and stops with named reasons, covering only languages added through the shared description. _(One owner for the join of detection, advisories, coverage and the stop, with no second legacy path.)_
- **E20261204e2b0c8b9:FR008** — A security review works on a private copy of a stated scope and reports what that scope was. _(Several agents may change one repository at the same time.)_
- **E20261204e2b0c8b9:FR009** — A shared acceptance suite lets any language prove detection, review integration, direct and transitive auditing and stopping on gaps against examples, and checks that need a real tool are skipped visibly when the tool is absent. _(Gives every language epic one bar for completeness.)_

**s1:**

- **E20261204e2b0c8b9:S001:FR001** — A language is added by one description that is refused, naming what is wrong, when it is incomplete or inconsistent.

**s2:**

- **E20261204e2b0c8b9:S002:FR001** — One pass over a repository runs every claiming language and records every project, failure, unrecognised ecosystem and skipped folder.

**s3:**

- **E20261204e2b0c8b9:S003:FR001** — A single coverage section states, for every project and dependency outcome, whether it was audited and if not why.

**s4:**

- **E20261204e2b0c8b9:S004:FR001** — From a repository's coverage, one rule decides whether it is complete or must stop, naming each cause.
- **E20261204e2b0c8b9:S004:FR002** — The review settings of a repository can be seen and changed in both IDE clients.

**s5:**

- **E20261204e2b0c8b9:S005:FR001** — Every resolved dependency gets exactly one advisory outcome, and only provably public coordinates are sent.

**s6:**

- **E20261204e2b0c8b9:S006:FR001** — Project tooling runs only in isolation, on a supported platform and only for a repository whose owner permitted it.

**s7:**

- **E20261204e2b0c8b9:S007:FR001** — Four tools answer which described languages and projects a repository holds from one source.

**s10:**

- **E20261204e2b0c8b9:S010:FR001** — A security review reads only a private copy of the latest commit and the files it was asked to include.

**s9:**

- **E20261204e2b0c8b9:S009:FR001** — The security review gets its dependency audit from one assembly of detection, advisories, coverage and the stop decision, with no other audit path.

**s8:**

- **E20261204e2b0c8b9:S008:FR001** — Any language proves its support against one shared set of checks, with unavailable tools reported as skipped and completeness declared only when none is skipped.

## 3. Non-goals

- **Migrating npm, pip/pipenv/poetry and cargo to the new contract.** — Settled in the SPEC: each migrates inside its own language epic (TS/JS, Python, Rust). Until then the security review stops on them, while the build gate, package tool and analyzer behave as today.
- **Keeping the previous dependency audit running inside the security review while languages migrate.** — Decided with the user: nothing calls the security review until the review orchestration is built, so it needs no legacy support.
- **Delivering support for any specific new ecosystem (pnpm, yarn, Go, Java, Kotlin, Scala, Ruby, C#).** — Each language is its own epic after the foundation; the foundation only provides the seams they plug into.
- **Version ordering rules for the Python, Maven, NuGet and Ruby schemes.** — Decided: each language's own work adds its ordering and proves it against that language's examples.
- **Extending what the indexer parses for any language, including adding a parser for a language it does not read.** — The reach of the analyzer and design review is bounded by the indexer; widening it belongs to each language epic, and Ruby, the only roster language without a parser, is added in the Ruby epic.
- **Indexing the private copy a review works on.** — Decided: the working branch is already indexed; only file paths need translating.
- **Language-specific vulnerability checklists for the security review's code pass.** — Agreed as a separate cross-cutting epic after the language epics, because it touches the shared prompt and benefits from seeing several languages together.
- **Bringing the code review flow to parity.** — The code review is being rewritten and its endpoints are disabled; parity belongs to that rewrite.
- **Returning findings with an incomplete verdict, or a verdict limited to an acknowledged scope of gaps.** — Ruled out in the SPEC: missing required coverage stops the review.
- **Running project code during dependency resolution without explicit approval.** — Ruled out in the SPEC; the default stays hermetic and execution needs per-repo permission.
- **Running project tooling on WSL1 or directly on Windows.** — Decided: no sandbox meeting the guarantees is available there.
- **Package-tool operations for newly described languages.** — Decided: adding package operations per language is not part of this Epic.
- **A locally downloaded advisory database.** — Ruled out in favour of online lookups that send only public-registry coordinates.
- **Fetching or scanning dependencies that come from a git URL or tarball.** — Decided with the user: the review never fetches arbitrary remote code, so such dependencies are reported as not checked.

## 4. Assumptions

- `high` Reviews run on the user's own repositories, so establishing a dependency graph with the ecosystem's own tooling is acceptable when the repository has been explicitly permitted. [[c7]]
- `high` An online advisory service is acceptable provided only public-registry coordinates are sent. [[c7]]
- `high` Nothing calls the security review until the review orchestration is built, so changing what it audits and how it reads the repository breaks no gate. [[c17]]
- `med` The existing evidence-provider categories remain the review-level seam, and language handling sits beneath them. [[c5]]
- `med` Ruby is the only language on the roster that the indexer does not already parse. [[c8]]
- `med` The typecheck and test defaults the build gate already holds for node, python, go, rust and jvm projects can seed the shared per-language description. [[c3]]
- `high` Real ecosystem tools are not installed on every machine, so checks that need them can only run where the tool exists and must be reported as skipped, never as passed, elsewhere. [[c7]]
- `med` The working branch's code graph is already indexed and is useful to a review of a private copy, although it can also hold other work's uncommitted and later edits. [[c19]]
- `low` A macOS sandbox and a Windows Subsystem for Linux 2 sandbox can meet the same guarantees as the Linux one, and machines to prove them are available. [[c28]]

## 5. Constraints

| ID | Type | Text | Source |
| :--- | :--- | :--- | :--- |
| `k1` | invariant | A review never completes with an unsupported ecosystem or an unresolved coverage gap; it stops and names exactly what is missing. A private package (k9), a git or tarball source (k10) and what the ignore rules leave out (k21) are declared limits, not missing coverage. | [[c6]] |
| `k2` | invariant | A failed or unreadable advisory lookup is reported as unavailable, never as clean. | [[c7]] |
| `k3` | contract | Only public-registry coordinates are sent to the advisory service; nothing about a private package is sent, and a private package is never looked up under a similar public name. | [[c13]] |
| `k4` | invariant | Project code runs during dependency resolution only with explicit per-repo permission that is off by default; establishing a dependency graph by reading repository files, without running project code, stays the default. | [[c9]] |
| `k5` | contract | Every language handling that claims part of a repository runs and the results are merged; no handling takes precedence by order. | [[c7]] |
| `k6` | invariant | The build gate, the package tool and the analyzer keep their current behaviour for npm, the pip family and cargo until each language's own epic migrates it. | [[c17]] |
| `k7` | stakeholder | An audit must establish direct and transitive dependencies; when the graph cannot be established the review stops. | [[c6]] |
| `k8` | contract | Each language epic pins its ecosystem roster and proves it against the shared acceptance suite; checks that need a real tool are gated and reported as skipped when the tool is absent. | [[c6]] |
| `k9` | contract | A private package is a dependency whose source the review cannot access: it is not in the repository and is not available as a public-registry package, so there is nothing to read, scan or look up. It is reported as 'not checked: source not accessible', never as clean, and it is a declared limit that does not stop the review. | [[c13]] |
| `k10` | contract | Workspace siblings and local-path dependencies are in the repository and are reviewed as its code, not treated as private. Git-URL and tarball dependencies are reported as not checked because the review never fetches arbitrary remote code. A private proxy of a public registry counts as public only when the repository declares it a mirror; a package from an undeclared registry is reported with its host and how to declare it. A dependency whose source cannot be determined is reported as not checked, never assumed public. | [[c14]] |
| `k11` | convention | Test-file naming and the typecheck and test commands for a language are described once and used by both the build gate and the analyzer. | [[c3]] |
| `k12` | stakeholder | Files in a language with no package ecosystem are required coverage only when the repository's own setting declares them, and the setting is empty by default; undeclared files are listed as not recognised and never stop a review. | [[c11]] |
| `k13` | stakeholder | Coverage spans the whole of the review's scope, even when the request names only a few files. | [[c15]] |
| `k14` | contract | Ecosystems that no language recognises are detected from a maintained catalogue of known ecosystem marker files and are named with their location; an ecosystem missing from the catalogue goes undetected, and that limit is stated. | [[c15]] |
| `k15` | stakeholder | An installed version that an ecosystem's rules cannot compare is reported as unavailable and stops the review. | [[c15]] |
| `k16` | stakeholder | The stop on missing coverage applies from the first release that wires it into the security review, with no flag to turn it off. | [[c16]] |
| `k17` | stakeholder | The security review keeps no legacy support: it audits only through registered language units, so an ecosystem without a unit, including npm, the pip family and cargo, is missing coverage like any other, and the previous dependency audit is not used by it. | [[c17]] |
| `k18` | stakeholder | A security review runs on a defined scope: a private copy of the latest commit plus the current content of the files the request names, committed or not. Every part of the review reads only that copy, so changes made by others while it runs cannot affect it, and the report states the commit and the named files. | [[c18]] |
| `k19` | stakeholder | The private copy is never indexed. The code rounds use the working branch's existing code graph with file paths translated between the checkout and the copy, and confirm findings against the copy's files. | [[c19]] |
| `k20` | stakeholder | A lockfile that is not committed is part of a review's scope only when the request names it; a language that needs it otherwise stops the review and names it. | [[c20]] |
| `k21` | stakeholder | The repository's ignore files named .gitignore decide which folders a security review skips; a folder holding committed files is never skipped, and skipped folders are named in the report. A link that leads outside the repository, cannot be resolved, leads into a skipped folder or is named like a file a language or the catalogue looks for stops the review, except an uncommitted ignored link, which is skipped and named. | [[c21]] |
| `k22` | stakeholder | Project tooling can run on Linux, macOS and Windows Subsystem for Linux 2, and nowhere else. It cannot read the user's home folders or other mounted disks and network shares, including Windows drives under the subsystem, and cannot start Windows programs; the network stays available so it can download. | [[c22]] |
| `k23` | stakeholder | A repository can list private package name patterns; a matching package is never sent to the advisory service, even when it comes from a declared mirror. | [[c23]] |
| `k24` | stakeholder | A running audit can be cancelled; cancelling ends a running project tool and sends no further requests. | [[c24]] |
| `k25` | stakeholder | A language is declared complete only when every acceptance check passed and none was skipped, and every one of its examples holds all the required cases. | [[c25]] |
| `k26` | contract | A language's description declares the suffixes of its source files, and a source file of a described language is not listed as claimed by no language. | [[c26]] |

## 6. Stories

### 6.1 STORY-e2b0c8b9b30b6a93-s1 — Add a language by describing it once

**User value:** `size: L`

A maintainer adds support for a language by writing one description of what it claims in a repository, how its dependencies are established, how its versions compare and how its tests are named and run, instead of editing four separate places.

**Extends:** [[c3]]

**Acceptance criteria:**

- **ac1:** Given a language description that names the manifests and directories it claims, when a review inspects a repository, then the description decides which paths the language claims, and each claimed path is attributed to that language. _(operationalizes `k5`)_
- **ac2:** Given a language description that says how its dependency graph is established, when a review needs a project's dependency graph, then the description states, for that project, whether the graph can be read from repository files alone or needs the ecosystem's own tooling, and how long establishing it may take. _(operationalizes `k4`, `k7`)_
- **ac3:** Given a language description that is missing a required part, when it is registered, then registration is refused with a message naming the missing part, and the language is not treated as supported. _(operationalizes `k1`)_
- **ac4:** Given two language descriptions that claim the same directory, when the repository is inspected, then both descriptions claim it and neither is dropped. _(operationalizes `k5`)_
- **ac28:** Given a language description that says how its versions compare, when an installed version is compared with a version range, then the comparison follows that description's rules, and a version those rules cannot compare is reported as such. _(operationalizes `k15`)_
- **ac29:** Given a language description that says how its test files are named and how its projects are typechecked and tested, when the build gate or the analyzer asks about a project in that language, then they use those test-file names and those commands. _(operationalizes `k11`)_
- **ac45:** Given a language description that declares the suffixes of its source files, when files claimed by no language are listed, then source files with those suffixes are not among them. _(operationalizes `k26`)_

### 6.2 STORY-e2b0c8b9b30b6a93-s2 — Review every language a repository contains

**User value:** `size: L`

A reviewer of a repository that mixes languages gets every applicable language checked and one merged result.

**Depends on:** `s1`

**Acceptance criteria:**

- **ac5:** Given a repository with TypeScript at its root, a second npm project in a subdirectory and a Kotlin project built with Gradle, with units registered for those languages, when its contents are gathered, then every language handling that claims part of the repository runs, and each project is reported by name. _(operationalizes `k5`)_
- **ac6:** Given two languages that both claim one directory, when the repository is gathered, then both run and neither shadows the other, whatever order they were registered in. _(operationalizes `k5`)_
- **ac7:** Given one language's handling that fails or cannot run, when the other languages complete, then the failure is recorded against that language and the repository is not reported as covered. _(operationalizes `k1`)_
- **ac40:** Given a language's handling that runs longer than the time limit its description declares, when the limit passes, then it is abandoned and recorded as failed against that language, and the other languages still complete. _(operationalizes `k1`, `k5`)_
- **ac41:** Given a review whose request names only a few files, when the repository is gathered, then the whole of the review's scope is covered, not only the named files. _(operationalizes `k13`)_
- **ac42:** Given a repository containing a known ecosystem marker that no registered language claims, when the repository is gathered, then the ecosystem is recorded as not recognised with the location of the marker, and other unclaimed files are listed without being treated as an ecosystem. _(operationalizes `k14`, `k1`)_
- **ac46:** Given folders the repository's .gitignore files ignore, some holding committed files and some not, when the repository is gathered, then those without committed files are skipped and recorded by name, and those with committed files are covered. _(operationalizes `k21`)_
- **ac47:** Given a link that leads outside the repository, cannot be resolved, leads into a skipped folder or is named like a file a language or the catalogue looks for, when the repository is gathered, then it is recorded as a gap that stops the review, unless it is uncommitted and ignored, when it is skipped and recorded by name. _(operationalizes `k21`, `k1`)_

### 6.3 STORY-e2b0c8b9b30b6a93-s3 — Reviews say what was and was not covered

**User value:** `size: M`

A reader can tell at a glance what a review checked, what it recognised but could not check, and what it did not recognise.

**Depends on:** `s2`

**Acceptance criteria:**

- **ac8:** Given a repository with audited, recognised-but-unaudited and unrecognised ecosystems, when its coverage is reported, then one coverage section lists each ecosystem and directory under exactly one heading. _(operationalizes `k1`)_
- **ac9:** Given an ecosystem in the repository that no language recognises, when coverage is reported, then it appears under not recognised together with its marker's path. _(operationalizes `k14`, `k1`)_
- **ac10:** Given a repository whose ecosystems are all audited, when coverage is reported, then the coverage section says so explicitly instead of being absent. _(operationalizes `k1`)_
- **ac43:** Given any project or dependency that was not audited, when coverage is reported, then it is listed with the reason it was not audited. _(operationalizes `k1`)_
- **ac48:** Given skipped folders or links, and packages from undeclared registries, when coverage is reported, then each skipped folder and link is named, and the packages not checked are counted for each undeclared registry host with how to declare it. _(operationalizes `k21`, `k10`)_

### 6.4 STORY-e2b0c8b9b30b6a93-s4 — Decide when required coverage is missing

**User value:** `size: M`

The user is never given a clean-looking result for a repository that could not be fully covered, and is told exactly what is missing.

**Depends on:** `s3`

**Acceptance criteria:**

- **ac11:** Given coverage that includes an ecosystem no language recognises, when it is evaluated, then the evaluation says stop and names the ecosystem, its location and what would make it supported. _(operationalizes `k1`, `k14`)_
- **ac12:** Given coverage that includes a recognised project whose dependency graph could not be fully established, a failed language or a refused tooling run, when it is evaluated, then the evaluation says stop and names the project, the cause and what would resolve it. _(operationalizes `k1`, `k7`)_
- **ac13:** Given a file in a language that has no package ecosystem, when coverage is evaluated, then it stops the review only when the repository's own setting declares it required, and the same definition applies to every language. _(operationalizes `k12`)_
- **ac44:** Given coverage that includes an advisory outcome that is unavailable, including a version that cannot be compared, when it is evaluated, then the evaluation says stop and names the packages affected. _(operationalizes `k2`, `k15`)_
- **ac34:** Given coverage whose only gaps are declared limits such as private packages, git or tarball sources and skipped folders, when it is evaluated, then the evaluation says complete, lists each as a limit and does not report them as clean. _(operationalizes `k9`, `k10`, `k21`)_
- **ac49:** Given a repository's review settings, when its settings are opened in either IDE client, then they are shown together as the review settings and can be changed there. _(operationalizes `k12`, `k4`)_

**Local constraints:**

- `lc1` (contract) What counts as required coverage is defined once, documented, and applied identically to every language. [[c6]]

### 6.5 STORY-e2b0c8b9b30b6a93-s5 — Look up advisories for public packages only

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
- **ac32:** Given a private proxy of a public registry, once with the repository declaring it a mirror and once without, when advisories are looked up, then packages through the declared mirror are treated as public and looked up, and packages through an undeclared proxy are reported as not checked with its host and how to declare it. _(operationalizes `k10`, `k3`)_
- **ac33:** Given a dependency whose source cannot be determined, when advisories are looked up, then it is reported as not checked and is never assumed to be public. _(operationalizes `k10`, `k2`)_
- **ac50:** Given a package matching one of the repository's private name patterns that comes from a declared mirror, when advisories are looked up, then nothing about it is sent and it is reported as 'not checked: source not accessible'. _(operationalizes `k23`, `k3`)_

### 6.6 STORY-e2b0c8b9b30b6a93-s6 — Project tooling runs only with explicit permission

**User value:** `size: XL`

A repository's own build tooling is run to establish its dependencies only when the owner has allowed it for that repository, and cannot reach the owner's other files.

**Depends on:** `s1`

**Acceptance criteria:**

- **ac18:** Given a repository with no permission set, when establishing a dependency graph needs the project's own scripts or plugins, then nothing of the project runs and the project is recorded as refused, with how to enable permission. _(operationalizes `k4`, `k1`)_
- **ac19:** Given permission granted for a repository, when a graph needs the ecosystem's own tooling, then the tooling runs isolated from the checkout, the checkout is left unchanged, and the resolved graph is returned. _(operationalizes `k4`)_
- **ac20:** Given permission granted for one repository, when another repository is reviewed, then the other repository is unaffected and still needs its own permission. _(operationalizes `k4`)_
- **ac21:** Given a project whose dependency graph can be read from its lockfiles, when permission is off, then its graph is still established without running anything of the project. _(operationalizes `k4`)_
- **ac51:** Given permission granted, on Linux, on macOS or under Windows Subsystem for Linux 2, when project tooling is needed, then it runs isolated there, and on Windows itself or the first Subsystem for Linux it is refused with the reason. _(operationalizes `k22`, `k1`)_
- **ac52:** Given project tooling running in isolation, when it tries to read home folders, other mounted disks or network shares including Windows drives, or to start a Windows program, then it cannot, while it can still download over the network. _(operationalizes `k22`)_

### 6.7 STORY-e2b0c8b9b30b6a93-s7 — Reviewers and maintainers get one answer about which languages a repository contains

**User value:** `size: L`

Adding a language changes one place, and the security review, package tool, build gate and analyzer give the same answer about which languages a repository contains.

**Depends on:** `s1`, `s2`

**Extends:** [[c1]] [[c2]] [[c3]] [[c4]]

**Acceptance criteria:**

- **ac22:** Given a language that is described once, when the security review, package tool, build gate and analyzer ask what a repository contains, then all four give consistent answers for that language. _(operationalizes `k5`, `k11`)_
- **ac23:** Given a language not yet migrated to the shared description, such as npm, the pip family or cargo, when the build gate, the package tool or the analyzer asks about it, then its existing behaviour is unchanged. _(operationalizes `k6`)_
- **ac24:** Given a language added by its description alone, when the four tools run on a repository using it, then none of them needed a language-specific edit. _(operationalizes `k5`)_

### 6.8 STORY-e2b0c8b9b30b6a93-s10 — Review a fixed copy of a stated scope

**User value:** `size: L`

Someone running a security review while others change the same repository knows exactly what was reviewed, and that nothing changed under it.

**Extends:** [[c27]] [[c29]]

**Acceptance criteria:**

- **ac53:** Given a security review request naming files, some committed and some with uncommitted changes, when the review starts, then it works on a private copy of the latest commit with the named files as they are now, and the report states the commit and the named files. _(operationalizes `k18`)_
- **ac54:** Given a review that is running, when someone else changes files in the repository, then what the review reads and reports is not affected. _(operationalizes `k18`)_
- **ac55:** Given uncommitted changes in the repository that the request does not name, when the review runs, then they are not part of its scope and the report lists them. _(operationalizes `k18`)_
- **ac56:** Given a code round that asks how files relate to each other, when the working branch's code graph answers, then file paths refer to the review's copy, findings are confirmed against the copy's files, a file the copy does not hold is marked out of scope, and the copy is never indexed. _(operationalizes `k19`)_
- **ac57:** Given a named file that the code graph has not yet caught up with, when the review is requested, then the user is asked whether to wait or continue, as today. _(operationalizes `k19`)_
- **ac58:** Given a repository with its own review settings, when its copy is reviewed, then those settings apply to the review. _(operationalizes `k18`, `k4`)_
- **ac59:** Given a review that completes, stops, fails or is cancelled, when it ends, then its private copy is removed and the repository is left as it was apart from the review's own records. _(operationalizes `k18`)_

### 6.9 STORY-e2b0c8b9b30b6a93-s9 — Run a complete audit in one step

**User value:** `size: L`

A reviewer who runs the security review gets one audit that finds every language's projects, looks up advisories for the public packages, records every outcome and stops with named reasons when coverage is missing, without each language epic building that assembly again.

**Depends on:** `s2`, `s3`, `s4`, `s5`, `s6`, `s10`

**Extends:** [[c12]]

**Acceptance criteria:**

- **ac35:** Given a repository whose projects are all audited by registered language units, when the security review runs, then the review completes, and every dependency of every project has its advisory outcome recorded in the coverage section. _(operationalizes `k5`, `k7`, `k13`)_
- **ac36:** Given dependencies that cannot be looked up: a private package, a git or tarball source, an undeclared proxy or an unknown source, when the security review runs, then each appears as not checked with its reason and never as clean, and those dependencies alone do not stop the review. _(operationalizes `k9`, `k10`)_
- **ac37:** Given an advisory service that is unreachable or answers unreadably, or a version that cannot be compared, when the security review runs, then the affected packages appear as unavailable and the review stops, naming them and what would resolve it. _(operationalizes `k2`, `k15`)_
- **ac38:** Given a failed language, a graph that could not be established, a refused tooling run or an unrecognised ecosystem, when the security review runs in the first release that includes this audit, then the review stops with no flag to turn that off, returns no findings and no clean verdict, and names what is missing and what would resolve it. _(operationalizes `k1`, `k16`, `k4`)_
- **ac39:** Given a repository containing npm, pip-family or cargo projects for which no language unit is registered, when the security review runs, then it stops, naming each ecosystem, its location and what would make it supported, and the previous dependency audit is not run. _(operationalizes `k17`, `k1`)_
- **ac60:** Given a project whose lockfile is not committed and that the request does not name, when the security review runs and its language needs that lockfile, then the review stops and names the file to commit or name. _(operationalizes `k20`, `k1`)_
- **ac61:** Given a security review whose audit is running, when it is cancelled, then a running project tool is ended, no further advisory requests are sent, and no findings or verdict are given. _(operationalizes `k24`)_
- **ac62:** Given a security review that stops, when its answer is given, then a record of that review holding every reason is kept in the repository. _(operationalizes `k1`)_

### 6.10 STORY-e2b0c8b9b30b6a93-s8 — Prove a language's support is complete with one shared suite

**User value:** `size: M`

A language epic can show, with evidence that is the same for every language, that its support is complete.

**Depends on:** `s4`, `s5`, `s6`, `s7`, `s9`

**Acceptance criteria:**

- **ac25:** Given a language description and examples for each ecosystem in its pinned roster, when the shared suite runs, then it proves detection, review integration, direct and transitive auditing and stopping on a coverage gap, or names the case that failed. _(operationalizes `k8`, `k7`, `k1`)_
- **ac26:** Given a check that needs a real ecosystem tool or live service that is not available, when the suite runs, then the check is reported as skipped, never as passed, and the language is not declared complete while any check is skipped. _(operationalizes `k8`, `k25`)_
- **ac27:** Given a new language being added, when it is run through the suite, then it needs only its own examples and the shared checks are reused unchanged. _(operationalizes `k8`)_
- **ac63:** Given a language example that lacks one of the required cases, when the suite runs, then it fails naming the missing case and the language is not declared complete. _(operationalizes `k25`)_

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
- **[[c10]]** `analyze-bundle` `s1 analyzeBundles[1]` — "There is no snapshot: the rounds and the audit read the checkout that other work may be changing."
- **[[c11]]** `stakeholder` `user decision in chat on required coverage by explicit declaration` — "A is fine"
- **[[c12]]** `code` `src/workflow/security-review/handle-security-review-step.ts:353` — "const advisoryEvidence = await collectAdvisories(repoPath, targets);"
- **[[c13]]** `stakeholder` `user statement in chat while defining 'private package'` — "private packages by this definition doesn't allow access to source, so there's nothing that can be scanned"
- **[[c14]]** `stakeholder` `user decision in chat on git-URL dependencies and private proxies` — "1. I'd treat them as not checked, because the review shouldn't fetch arbitrary remote code 2. I'd treat them as public only if the repository declares the proxy a mirror, - ok"
- **[[c15]]** `stakeholder` `user confirmation in chat of the unresolved-version, narrowed-targets and marker-catalogue choices` — "yes, start with a new define. delete any redundant/superceded artifacts"
- **[[c16]]** `stakeholder` `user decision in chat on when the stop is enforced` — "go with option 1"
- **[[c17]]** `stakeholder` `user decision in chat that the security review needs no legacy support` — "review is disabled, no one calls the security review till the review orchestration is built. No legacy support needed"
- **[[c18]]** `stakeholder` `user direction in chat on the review scope` — "a security review needs to have a defined scope, maybe setup a temp working tree if required. multiple agents can be working in parallel so changes can overlap"
- **[[c19]]** `stakeholder` `user direction in chat on indexing` — "the code changeed in the working branch should already be indexed. the only thing that needs to be done is translating the file names to the working tree path. do not index working trees."
- **[[c20]]** `doc` `docs/plans/language-coverage-decisions.md:26` — "4. **Uncommitted lockfiles** are read only when the request names them. Otherwise a language"
- **[[c21]]** `stakeholder` `user direction in chat on skipped folders` — "use gitignore to decide on dirs to skip for security reviews across the project"
- **[[c22]]** `stakeholder` `user direction in chat on the sandbox under Windows Subsystem for Linux` — "this needs to be handled for WSL"
- **[[c23]]** `doc` `docs/plans/language-coverage-decisions.md:62` — "14. **Private name patterns.** Each repository may list name patterns (for example"
- **[[c24]]** `doc` `docs/plans/language-coverage-decisions.md:71` — "16. **Cancellable.** Cancelling ends a running build tool and sends no further requests (a"
- **[[c25]]** `doc` `docs/plans/language-coverage-decisions.md:77` — "18. A language is declared complete only when every acceptance case passed and none was"
- **[[c26]]** `doc` `docs/plans/language-coverage-decisions.md:44` — "8. **Source file suffixes.** Each language declares them (a high-level design change)."
- **[[c27]]** `code` `src/workflow/security-review/content-identity.ts:100` — "export async function computeContentIdentity(repoPath: string, targets: ReviewTargets): Promise<string> {"
- **[[c28]]** `doc` `docs/plans/language-coverage-decisions.md:50` — "10. **Platforms:** Linux, macOS and WSL2. WSL1 and native Windows are refused. The macOS and"
- **[[c29]]** `code` `src/workflow/security-review/security-round-hooks.ts:85` — "{ cwd: repoPath, deadlineMs: 10 * 60_000, capabilityPolicy: 'strict-read-analyze', ...(connectionExecution !== undefined ? { connectionExecution } : {}) },"

## 8. Open questions

- Item a2: whether the macOS and Windows Subsystem for Linux 2 sandboxes can meet the Linux guarantees is unproven until run on real machines; a platform that cannot meet them would need the supported platform list revisited.

## Resolved questions

- `q4cec4a42` — Item a2: whether the macOS and Windows Subsystem for Linux 2 sandboxes can meet the Linux guarantees is unproven until run on real machines; a platform that cannot meet them would need the supported platform list revisited.
  - **resolved**: Prove each platform before switching it on: macOS and Windows Subsystem for Linux 2 are tested on virtual machines available on a second machine, Linux on this one. Project tooling stays refused on a platform until its protections pass there and the result is recorded; a platform that cannot meet them is revisited. — The user said another machine has Windows and macOS virtual machines to test on. _(2026-12-04T09:31:11.310Z)_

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
- **[[c10]]** `analyze-bundle` `s1 analyzeBundles[1]` — "There is no snapshot: the rounds and the audit read the checkout that other work may be changing."
- **[[c11]]** `stakeholder` `user decision in chat on required coverage by explicit declaration` — "A is fine"
- **[[c12]]** `code` `src/workflow/security-review/handle-security-review-step.ts:353` — "const advisoryEvidence = await collectAdvisories(repoPath, targets);"
- **[[c13]]** `stakeholder` `user statement in chat while defining 'private package'` — "private packages by this definition doesn't allow access to source, so there's nothing that can be scanned"
- **[[c14]]** `stakeholder` `user decision in chat on git-URL dependencies and private proxies` — "1. I'd treat them as not checked, because the review shouldn't fetch arbitrary remote code 2. I'd treat them as public only if the repository declares the proxy a mirror, - ok"
- **[[c15]]** `stakeholder` `user confirmation in chat of the unresolved-version, narrowed-targets and marker-catalogue choices` — "yes, start with a new define. delete any redundant/superceded artifacts"
- **[[c16]]** `stakeholder` `user decision in chat on when the stop is enforced` — "go with option 1"
- **[[c17]]** `stakeholder` `user decision in chat that the security review needs no legacy support` — "review is disabled, no one calls the security review till the review orchestration is built. No legacy support needed"
- **[[c18]]** `stakeholder` `user direction in chat on the review scope` — "a security review needs to have a defined scope, maybe setup a temp working tree if required. multiple agents can be working in parallel so changes can overlap"
- **[[c19]]** `stakeholder` `user direction in chat on indexing` — "the code changeed in the working branch should already be indexed. the only thing that needs to be done is translating the file names to the working tree path. do not index working trees."
- **[[c20]]** `doc` `docs/plans/language-coverage-decisions.md:26` — "4. **Uncommitted lockfiles** are read only when the request names them. Otherwise a language"
- **[[c21]]** `stakeholder` `user direction in chat on skipped folders` — "use gitignore to decide on dirs to skip for security reviews across the project"
- **[[c22]]** `stakeholder` `user direction in chat on the sandbox under Windows Subsystem for Linux` — "this needs to be handled for WSL"
- **[[c23]]** `doc` `docs/plans/language-coverage-decisions.md:62` — "14. **Private name patterns.** Each repository may list name patterns (for example"
- **[[c24]]** `doc` `docs/plans/language-coverage-decisions.md:71` — "16. **Cancellable.** Cancelling ends a running build tool and sends no further requests (a"
- **[[c25]]** `doc` `docs/plans/language-coverage-decisions.md:77` — "18. A language is declared complete only when every acceptance case passed and none was"
- **[[c26]]** `doc` `docs/plans/language-coverage-decisions.md:44` — "8. **Source file suffixes.** Each language declares them (a high-level design change)."
- **[[c27]]** `code` `src/workflow/security-review/content-identity.ts:100` — "export async function computeContentIdentity(repoPath: string, targets: ReviewTargets): Promise<string> {"
- **[[c28]]** `doc` `docs/plans/language-coverage-decisions.md:50` — "10. **Platforms:** Linux, macOS and WSL2. WSL1 and native Windows are refused. The macOS and"
- **[[c29]]** `code` `src/workflow/security-review/security-round-hooks.ts:85` — "{ cwd: repoPath, deadlineMs: 10 * 60_000, capabilityPolicy: 'strict-read-analyze', ...(connectionExecution !== undefined ? { connectionExecution } : {}) },"
