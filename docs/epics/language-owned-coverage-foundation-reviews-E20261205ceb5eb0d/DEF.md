<!-- insrc:artifact DEF-ceb5eb0d010941f0 -->

# Epic: language-owned-coverage-foundation-reviews

## Summary

**Flavor:** enhancement
**Seeded from:** `SPEC-ce5d954691441e27`
**Tracker:** [insors-ai/insrc#531](https://github.com/insors-ai/insrc/issues/531)

Every review should say plainly what it checked and fail, with the reasons, when anything in its scope is not fully covered. This epic lays the shared groundwork: each language decides for itself which files are its own and follows the tools a project really uses, every file in a review must be accounted for, one complete audit runs on a fixed private copy of a stated scope, and one agreed bar says when a language counts as supported. The other tools that need to know about languages stop guessing once the first language is fully built.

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

Insrc's reviews look complete when they are not. The security review's dependency audit covers npm, pip-family and cargo projects; pnpm, yarn and Go projects are recognised but not audited, and projects built with other ecosystems are not recognised at all, so a repository that uses only those gets neither an audit nor a note saying so [[c1]]. Knowledge about languages is written separately in the security review, the package tool, the build gate and the analyzer, each of which guesses from fixed lists of file names and none of which reports what it does not know [[c1]] [[c2]] [[c3]] [[c4]]. Which files belong to a language is decided centrally, although it depends on the language and on the version of the tools a project actually uses, so a new tool release can quietly change what a project's files mean [[c26]] [[c27]]. A file that nothing recognises, and a language that is only partly handled, pass unnoticed [[c33]] [[c34]]. Where a dependency graph cannot be read from repository files there is no agreed rule for running the ecosystem's own tooling or for what happens when coverage is missing [[c5]] [[c6]]. A security review also has no defined scope: it reads a checkout that several agents may be changing at once [[c9]] [[c14]] [[c39]] [[c40]].

## 2. Functional requirements

- **E20261205ceb5eb0d:FR001** — Each language decides which of a repository's files are its own, following the tool versions the repository actually uses. _(The shared framework cannot know what a language's files mean.)_
- **E20261205ceb5eb0d:FR002** — A review accounts for every file in its scope and fails, naming what is missing, when a language is unsupported or any coverage is unresolved. _(Closes the silent-omission gap.)_
- **E20261205ceb5eb0d:FR003** — Dependency advisories are looked up for public-registry packages only, and every dependency receives exactly one stated outcome. _(Protects internal package names and keeps gaps from reading as clean.)_
- **E20261205ceb5eb0d:FR004** — A project's own tooling runs only with explicit permission and in isolation. _(Keeps repository-controlled code from running without consent.)_
- **E20261205ceb5eb0d:FR005** — A security review reads a private copy of a stated scope. _(Other work in the repository cannot change what is being reviewed.)_
- **E20261205ceb5eb0d:FR006** — A language counts as supported only after passing one shared set of checks. _(One agreed bar for every language epic.)_

**s1:**

- **E20261205ceb5eb0d:S001:FR001** — A language answers for itself which files of a change set, of a repository and individually are relevant to it.
- **E20261205ceb5eb0d:S001:FR002** — A language that is missing any required part is refused and is not treated as supported.

**s2:**

- **E20261205ceb5eb0d:S002:FR001** — Nothing of a project runs without per-repo permission that is off by default.
- **E20261205ceb5eb0d:S002:FR002** — Permitted tooling runs in isolation on proven platforms only.

**s3:**

- **E20261205ceb5eb0d:S003:FR001** — Each language's file patterns follow the tool versions found for the repository.
- **E20261205ceb5eb0d:S003:FR002** — Generated patterns that would stop covering files take effect only after the user approves them.

**s4:**

- **E20261205ceb5eb0d:S004:FR001** — Every file in scope is accounted for, or the review fails naming it.
- **E20261205ceb5eb0d:S004:FR002** — Every language that claims part of the repository runs and one failing language does not hide the others.

**s5:**

- **E20261205ceb5eb0d:S005:FR001** — One coverage section states the outcome of every project, dependency and left-out item.

**s6:**

- **E20261205ceb5eb0d:S006:FR001** — Missing coverage fails the review with each reason and its remedy.
- **E20261205ceb5eb0d:S006:FR002** — The settings that resolve coverage are visible and changeable in both IDE clients.

**s7:**

- **E20261205ceb5eb0d:S007:FR001** — Every dependency receives exactly one outcome and only public-registry coordinates are sent.

**s8:**

- **E20261205ceb5eb0d:S008:FR001** — A security review reads only a private copy of the latest commit plus the named files.

**s9:**

- **E20261205ceb5eb0d:S009:FR001** — The security review's only dependency audit works through fully supported languages and records every outcome.

**s10:**

- **E20261205ceb5eb0d:S010:FR001** — A language is complete only when every shared check passed and none was skipped.

**s11:**

- **E20261205ceb5eb0d:S011:FR001** — The build gate, package tool and analyzer answer from the languages and never guess.

## 3. Non-goals

- **Delivering support for any specific language or ecosystem, including TypeScript and JavaScript.** — Each language is its own epic after the foundation; the foundation only provides what they plug into.
- **Detection-only, partial or interim language support.** — Decided: a language that is not fully supported is an error.
- **A shared central list of known ecosystems or a setting that declares which files must be covered.** — Decided: every file must be accounted for, so an unsupported language cannot pass unnoticed.
- **A shared filter over what a language sends to the model when it generates file patterns.** — Decided: each language builds its own prompt and carries the obligation to keep credentials out of it.
- **Keeping the previous dependency audit running inside the security review while languages are built.** — Decided with the user: nothing calls the security review until the review orchestration is built, so it needs no legacy support.
- **Version ordering rules for the Python, Maven, NuGet and Ruby schemes.** — Each language's own work adds its ordering and proves it against that language's examples.
- **Extending what the indexer parses for any language.** — Widening the indexer belongs to each language epic.
- **Indexing the private copy a review works on.** — Decided: the working branch is already indexed; only file paths need translating.
- **Language-specific vulnerability checklists for the security review's code pass.** — Agreed as a separate cross-cutting epic after the language epics.
- **Bringing the code review flow to parity.** — The code review is being rewritten and its endpoints are disabled.
- **Returning findings with an incomplete verdict, or a verdict limited to an acknowledged scope of gaps.** — Ruled out in the spec: missing required coverage stops the review.
- **Running project code during dependency resolution without explicit approval.** — Ruled out in the spec; reading files without running project code stays the default.
- **Running project tooling on the first Windows Subsystem for Linux or directly on Windows.** — Decided: no sandbox meeting the guarantees is available there.
- **Package-tool operations for newly supported languages.** — Decided: adding package operations per language is not part of this Epic.
- **A locally downloaded advisory database.** — Ruled out in favour of online lookups that send only public-registry coordinates.
- **Fetching or scanning dependencies that come from a git URL or tarball.** — Decided with the user: the review never fetches arbitrary remote code.

## 4. Assumptions

- `high` Reviews run on the user's own repositories, so establishing a dependency graph with the ecosystem's own tooling is acceptable when the repository has been explicitly permitted. [[c7]]
- `high` An online advisory service is acceptable provided only public-registry coordinates are sent. [[c7]]
- `high` Nothing calls the security review until the review orchestration is built, so changing what it audits and how it reads the repository breaks no gate. [[c13]]
- `med` A review that fails because a language is not fully supported still keeps a record naming the reasons. [[c33]]
- `high` The language description code already built under the replaced epic has no importers outside its own folder, so reworking it breaks no other code. [[c41]]
- `med` The existing evidence-provider categories remain the review-level seam, and language handling sits beneath them. [[c5]]
- `med` Ruby is the only language on the roster that the indexer does not already parse. [[c8]]
- `low` A language can obtain usable file patterns from a model for a tool version it has no defaults for, and a wrong answer is caught by checking the patterns and holding files that would drop out. [[c30]]
- `high` Real ecosystem tools are not installed on every machine, so checks that need them are reported as skipped, never as passed, elsewhere. [[c7]]
- `med` The working branch's code graph is useful to a review of a private copy, although it can also hold other work's uncommitted and later edits. [[c15]]
- `low` A macOS sandbox and a Windows Subsystem for Linux 2 sandbox can meet the same guarantees as the Linux one, and machines to prove them are available. [[c21]]

## 5. Constraints

| ID | Type | Text | Source |
| :--- | :--- | :--- | :--- |
| `k1` | invariant | A review never completes with a language that is not fully supported, a file that is not accounted for, or an unresolved coverage gap. It fails, naming exactly what is missing, and keeps its own record naming the reasons. Private packages, git or tarball sources and what the ignore rules leave out are declared limits, not missing coverage. | [[c33]] |
| `k2` | invariant | A failed or unreadable advisory lookup is reported as unavailable, never as clean. | [[c7]] |
| `k3` | contract | Only public-registry coordinates are sent to the advisory service; nothing about a private package is sent, and a private package is never looked up under a similar public name. | [[c10]] |
| `k4` | invariant | Project code runs during dependency resolution only with explicit per-repo permission that is off by default; reading repository files without running project code stays the default. | [[c6]] |
| `k5` | contract | Every language that claims part of a repository runs and the results are merged; no language takes precedence by order. | [[c26]] |
| `k6` | contract | The review framework takes no language decisions. Each language provides handlers that, given a change set, return the files relevant to it; given a repository, return its search patterns; and given a file, answer whether it is relevant. | [[c26]] |
| `k7` | stakeholder | A language that is not fully supported is an error. There are no detection-only or partial handlers, and a language missing any required part is refused, naming the part. | [[c33]] |
| `k8` | stakeholder | Every file in a review's scope is claimed by a language, ignored by the repository's .gitignore files, or matches a pattern the user has approved as not source for that repository. Anything left over fails the review, naming the files. | [[c34]] |
| `k9` | stakeholder | An audit establishes direct and transitive dependencies; when the graph cannot be established the review stops. | [[c6]] |
| `k10` | contract | A private package is a dependency whose source the review cannot access: it is not in the repository and is not available as a public-registry package. It is reported as 'not checked: source not accessible', never as clean, and does not stop the review. | [[c10]] |
| `k11` | contract | Workspace siblings and local-path dependencies are reviewed as the repository's own code. Git-URL and tarball dependencies are reported as not checked and never fetched. A private proxy of a public registry counts as public only when the repository declares it a mirror; a package from an undeclared registry is reported with its host and how to declare it. A dependency whose source cannot be determined is never assumed public. | [[c11]] |
| `k12` | contract | Each language epic pins its ecosystem roster and proves it against the shared acceptance suite; checks that need a real tool are reported as skipped when the tool is absent. | [[c6]] |
| `k13` | stakeholder | Coverage spans the whole of a review's scope, even when the request names only a few files. | [[c42]] |
| `k14` | stakeholder | An installed version that a language's rules cannot compare is reported as unavailable and stops the review. | [[c42]] |
| `k15` | stakeholder | The stop on missing coverage applies from the first release that wires it into the security review, with no flag to turn it off. | [[c12]] |
| `k16` | stakeholder | The security review keeps no legacy support: it audits only through fully supported languages, and the previous dependency audit is not used by it. | [[c13]] |
| `k17` | stakeholder | A security review runs on a defined scope: a private copy of the latest commit plus the current content of the files the request names, committed or not. Every part of the review reads only that copy, and the report states the commit and the named files. | [[c14]] |
| `k18` | stakeholder | The private copy is never indexed. The code rounds use the working branch's code graph with file paths translated to the copy, and confirm findings against the copy's files. | [[c15]] |
| `k19` | stakeholder | A lockfile that is not committed is part of a review's scope only when the request names it; a language that needs it otherwise stops the review and names it. | [[c16]] |
| `k20` | stakeholder | A language's search patterns find file paths and follow the tools actually installed: the language inspects the tools and versions and, where it needs to, asks a model to generate patterns, and stores them. | [[c27]] |
| `k21` | stakeholder | By default a language asks the machine's installed tools from outside the repository and reads the versions the repository pins as text. Where the repository allows project tooling, its own tool is also asked inside the sandbox. Only the build gate asks a tool directly in the repository, where it will run the commands. | [[c28]] |
| `k22` | stakeholder | The repository's .gitignore files decide which folders a review skips; a folder holding committed files is not skipped. Only the source-control folders are never entered by a shared rule; each language declares any other folder that is never entered, even when it holds committed files. Skipped and never-entered folders are named in the report. A link that leads outside the repository, cannot be resolved, leads into a skipped folder or is named like a file a language looks for stops the review, except an uncommitted ignored link, which is skipped and named. | [[c43]] |
| `k23` | stakeholder | Project tooling runs on Linux, macOS and Windows Subsystem for Linux 2 only, and on a platform only once its protections are proven there. It cannot read home folders or other mounted disks and network shares, including Windows drives, and cannot start Windows programs; the network stays shared. Accepted exceptions: local loopback services and abstract sockets are reachable on Linux and the subsystem; the one folder holding an installed tool version may be read; on macOS a program that deliberately detaches may survive cleanup inside the sandbox. | [[c21]] |
| `k24` | stakeholder | A repository can list private package name patterns; a matching package is never sent to the advisory service, even from a declared mirror. | [[c18]] |
| `k25` | stakeholder | A running audit can be cancelled; cancelling ends a running project tool, apart from the accepted macOS limit, and sends no further requests. | [[c19]] |
| `k26` | stakeholder | A language is declared complete only when every acceptance check passed and none was skipped, and every one of its examples holds all the required cases. | [[c20]] |
| `k27` | stakeholder | Each language declares pattern groups with default patterns. Generated patterns may add to a group and may change or replace its patterns; each is checked as a valid pattern, and the report lists the generated patterns used. | [[c29]] |
| `k28` | stakeholder | When a file the default patterns match is not matched by a generated group, the report names it and the project is not checked until the user approves the new group. The approval is remembered for that tool version. | [[c30]] |
| `k29` | stakeholder | Generated patterns and approvals are stored in the repository's own entry in the daemon-written repository settings, by language and tool version, for a set of languages. New patterns are generated when a tool version has none stored, when a language's default groups change in a release, or on request. | [[c31]] |
| `k30` | stakeholder | Each language builds its own generation prompt from the project configuration and its tool checks. Keeping credentials out of that prompt is an obligation on every language and is checked by the acceptance suite. | [[c32]] |
| `k31` | stakeholder | Each language lists the lockfile and manifest format versions it can read; any other stated version is not checked and named, and where a file states no version the language's reader refuses what it does not understand. | [[c23]] |
| `k32` | stakeholder | Each language declares the file-name patterns of its own lockfiles. A file that no reader reads and that looks like one, in a project's folder, leaves that project not checked and is named. | [[c25]] |
| `k33` | stakeholder | Each language lists default typecheck and test commands for each tool version it supports. A version that is not listed gets no default, and a command set for the repository always wins. | [[c24]] |
| `k34` | convention | Test-file naming and the typecheck and test commands for a language are described once and used by both the build gate and the analyzer. | [[c3]] |
| `k35` | stakeholder | Where languages share a folder, the build gate runs each language's typecheck and tests, all of which must pass, and reads each result in that language's format. Repository settings can override the commands per language. | [[c35]] |
| `k36` | stakeholder | The build gate does not guess a project type from a list of root files or use built-in default commands: a root that no language claims is an error. Commands the user has explicitly set in the repository settings still run. | [[c36]] |
| `k37` | stakeholder | The package tool raises an error for an unsupported language. The analyzer keeps working and marks the test status of those files as unknown. Neither guesses. | [[c37]] |
| `k38` | stakeholder | The new behaviour of the build gate, the package tool and the analyzer is built and released only after TypeScript support is fully built; until then the three behave as today. | [[c36]] |

## 6. Stories

### 6.1 STORY-ceb5eb0d010941f0-s1 — Add a language by providing its handlers

**User value:** `size: L`

A maintainer adds a language by providing its own handlers and description, so the shared framework never has to decide what that language's files mean. This reworks the first language description already in the repository.

**Extends:** [[c41]]

**Acceptance criteria:**

- **ac1:** Given a registered language and a change set, when the framework needs the files relevant to that language, then the language returns them and the framework applies no file-name rule of its own. _(operationalizes `k6`)_
- **ac2:** Given a registered language and a repository, when the framework asks how to find that language's files, then the language returns its search patterns. _(operationalizes `k6`)_
- **ac3:** Given a registered language and a single file, when the framework asks whether the file is relevant, then the language answers yes or no. _(operationalizes `k6`)_
- **ac4:** Given a language that is missing a required part, when it is registered, then registration is refused with a message naming the missing part, and the language is not treated as supported. _(operationalizes `k7`)_
- **ac5:** Given two languages that claim the same directory, when the repository is inspected, then both claim it and neither is dropped. _(operationalizes `k5`)_
- **ac6:** Given a language that says how a project's dependency graph is established, when a review needs that graph, then the language states whether it can be read from repository files alone or needs the ecosystem's own tooling, and how long establishing it may take. _(operationalizes `k4`, `k9`)_
- **ac7:** Given a language that says how its versions compare, when an installed version is compared with a version range, then the language's rules are followed, and a version they cannot compare is reported as such. _(operationalizes `k14`)_
- **ac8:** Given a language that states how its test files are named and how its projects are typechecked and tested, when those are asked for, then they are answered from that one statement. _(operationalizes `k34`)_
- **ac73:** Given a language that declares folders that are never entered, when a repository is gathered, then those folders are skipped and named from the language's own declaration, even when they hold committed files, and no shared list names them beyond the source-control folders. _(operationalizes `k22`, `k6`)_

### 6.2 STORY-ceb5eb0d010941f0-s2 — Project tooling runs only with explicit permission

**User value:** `size: XL`

A repository owner decides whether the repository's own tooling may run, and when it may, it runs isolated from the checkout and from the rest of the machine.

**Depends on:** `s1`

**Acceptance criteria:**

- **ac9:** Given a repository with no permission set, when something needs the project's own tools, scripts or plugins in isolation, then nothing of the project runs and the refusal is recorded with how to enable permission. _(operationalizes `k4`)_
- **ac10:** Given permission granted for a repository, when the ecosystem's own tooling is needed, then it runs isolated from the checkout, the checkout is left unchanged and its result is returned. _(operationalizes `k4`)_
- **ac11:** Given permission granted for one repository, when another repository is reviewed, then the other repository is unaffected and still needs its own permission. _(operationalizes `k4`)_
- **ac12:** Given permission granted, on Linux, macOS or Windows Subsystem for Linux 2, when project tooling is needed, then it runs isolated only if that platform's protections are proven, and elsewhere it is refused with the reason. _(operationalizes `k23`)_
- **ac13:** Given project tooling running in isolation, when it tries to read home folders, other disks or network shares including Windows drives, or to start a Windows program, then it cannot, apart from the stated accepted exceptions, while it can still download over the network. _(operationalizes `k23`)_
- **ac70:** Given a project whose dependency graph can be read from repository files and permission that is off, when the graph is established, then it is established without running anything of the project. _(operationalizes `k4`, `k9`)_

### 6.3 STORY-ceb5eb0d010941f0-s3 — Follow the tools a project actually uses

**User value:** `size: XL`

When a project's tools change version, each language works out which files now matter, keeps what it learned for that repository, and never silently drops files it used to cover.

**Depends on:** `s1`, `s2`

**Acceptance criteria:**

- **ac14:** Given a repository whose project tooling is not permitted, when a language checks which tool versions apply, then it asks the machine's installed tools from outside the repository and reads pinned versions as text, running nothing of the repository. _(operationalizes `k21`, `k4`)_
- **ac15:** Given a repository that allows project tooling, when a language checks which tool versions apply, then the repository's own tool is also asked inside isolation. _(operationalizes `k21`)_
- **ac16:** Given a tool version with no stored patterns for a repository, when the language needs its patterns, then it generates them where it needs to with its own prompt, and they are stored in that repository's settings by language and tool version. _(operationalizes `k20`, `k29`, `k30`)_
- **ac17:** Given generated patterns that add to, change or replace a pattern group, when they are accepted for use, then each has been checked as a valid pattern, an invalid one is refused, and the report lists the generated patterns used. _(operationalizes `k27`)_
- **ac18:** Given files the default patterns match and a generated group does not, when the language is applied, then the files are named and the project is not checked until the user approves the new group. _(operationalizes `k28`)_
- **ac19:** Given a group the user has approved for a tool version, when the same tool version is seen again, then the approval still applies without asking again. _(operationalizes `k28`)_
- **ac20:** Given stored patterns, and a release that changes a language's default groups or a user request, when the language next needs its patterns, then new patterns are generated. _(operationalizes `k29`)_
- **ac21:** Given a repository holding more than one language, when patterns and approvals are stored, then each language keeps its own groups, tool versions and approvals. _(operationalizes `k29`)_

### 6.4 STORY-ceb5eb0d010941f0-s4 — Account for every file in a review's scope

**User value:** `size: L`

A review never passes over a file without saying so: every file is handled by a language, ignored, or approved as not source, and anything else fails the review.

**Depends on:** `s1`, `s3`

**Acceptance criteria:**

- **ac22:** Given a repository with TypeScript at its root, a second npm project in a subdirectory and a Kotlin project built with Gradle, with those languages fully supported, when its contents are gathered, then every language that claims part of it runs and each project is reported. _(operationalizes `k5`)_
- **ac23:** Given a file that no language claims, that is not ignored and matches no approved not-source pattern, when the repository is gathered, then the review fails naming that file. _(operationalizes `k8`, `k1`)_
- **ac24:** Given a file matching a pattern the user approved as not source for the repository, when the repository is gathered, then the file is accounted for and does not fail the review. _(operationalizes `k8`)_
- **ac25:** Given one language that fails, cannot run or exceeds its time limit, when the other languages complete, then the failure is recorded against that language, the others still complete and the repository is not reported as covered. _(operationalizes `k1`, `k5`)_
- **ac26:** Given a review whose request names only a few files, when the repository is gathered, then the whole of the review's scope is covered. _(operationalizes `k13`)_
- **ac27:** Given ignored folders with and without committed files, and the folders that are never entered, when the repository is gathered, then folders without committed files and the never-entered folders are skipped and named, and other folders with committed files are covered. _(operationalizes `k22`)_
- **ac28:** Given a link that leads outside the repository, cannot be resolved, leads into a skipped folder or is named like a file a language looks for, when the repository is gathered, then it is recorded as a gap that stops the review, unless it is uncommitted and ignored, when it is skipped and named. _(operationalizes `k22`)_

### 6.5 STORY-ceb5eb0d010941f0-s5 — Reviews say what was and was not covered

**User value:** `size: M`

A reader of a review sees in one place what was audited, what was not and why, and what was left out.

**Depends on:** `s4`

**Acceptance criteria:**

- **ac29:** Given a repository with audited projects, projects that were not audited and files that are not accounted for, when its coverage is reported, then one coverage section lists each under exactly one heading, with the reason for anything not audited. _(operationalizes `k1`, `k8`)_
- **ac30:** Given a repository whose projects are all audited and whose files are all accounted for, when coverage is reported, then the coverage section says so explicitly instead of being absent. _(operationalizes `k1`)_
- **ac31:** Given skipped folders or links, and packages from undeclared registries, when coverage is reported, then each skipped folder and link is named, and the packages not checked are counted for each undeclared registry host with how to declare it. _(operationalizes `k22`, `k11`)_

### 6.6 STORY-ceb5eb0d010941f0-s6 — Fail the review when coverage is missing

**User value:** `size: L`

A user gets a clear failure naming what is missing and how to resolve it, and can resolve it from the review settings.

**Depends on:** `s5`

**Acceptance criteria:**

- **ac32:** Given coverage with a file that is not accounted for or a project whose language is not fully supported, when it is evaluated, then the review fails, naming each, its location and what would resolve it. _(operationalizes `k1`, `k8`)_
- **ac33:** Given coverage with a dependency graph that could not be established, a failed language or a refused tooling run, when it is evaluated, then the review fails, naming the project, the cause and what would resolve it. _(operationalizes `k1`, `k9`)_
- **ac34:** Given coverage with an advisory outcome that is unavailable, including a version that cannot be compared, when it is evaluated, then the review fails, naming the packages affected. _(operationalizes `k2`, `k14`)_
- **ac35:** Given coverage whose only gaps are declared limits such as private packages, git or tarball sources and skipped folders, when it is evaluated, then the review completes, lists each as a limit and reports none of them as clean. _(operationalizes `k10`, `k11`)_
- **ac36:** Given a repository's review settings and any patterns waiting for approval, when they are opened in either IDE client, then permission, registry mirrors, private name patterns, approved not-source patterns and pending pattern approvals are shown together and can be changed or approved there. _(operationalizes `k4`, `k8`, `k24`, `k28`)_

### 6.7 STORY-ceb5eb0d010941f0-s7 — Look up advisories for public packages only

**User value:** `size: L`

A user gets advisory results for public dependencies without any private name leaving the machine.

**Depends on:** `s1`

**Acceptance criteria:**

- **ac37:** Given resolved dependencies, some from public registries and some from private sources, when advisories are looked up, then only the public-registry coordinates leave the machine. _(operationalizes `k3`)_
- **ac38:** Given a dependency whose source the review cannot access, when advisories are looked up, then it is reported as 'not checked: source not accessible', never as clean, and nothing about it is sent. _(operationalizes `k10`, `k3`)_
- **ac39:** Given an advisory service that is unreachable or returns an unreadable answer, when advisories are looked up, then the affected packages are reported as unavailable, never as clean. _(operationalizes `k2`)_
- **ac40:** Given an advisory that names affected versions by a language's own version rules, when an installed version is matched against it, then those rules decide, and a version they cannot compare is reported as unavailable with that reason. _(operationalizes `k14`)_
- **ac41:** Given dependencies from git URLs, tarball URLs, workspace siblings, local paths or an unknown source, when advisories are looked up, then git and tarball sources are not checked and not fetched, siblings and local paths are treated as the repository's own code, and an unknown source is never assumed public. _(operationalizes `k11`)_
- **ac42:** Given a private proxy of a public registry, with and without the repository declaring it a mirror, when advisories are looked up, then packages through the declared mirror are looked up, and packages through an undeclared proxy are not checked, naming its host and how to declare it. _(operationalizes `k11`)_
- **ac43:** Given a package matching one of the repository's private name patterns that comes from a declared mirror, when advisories are looked up, then nothing about it is sent and it is reported as 'not checked: source not accessible'. _(operationalizes `k24`, `k3`)_

### 6.8 STORY-ceb5eb0d010941f0-s8 — Review a fixed copy of a stated scope

**User value:** `size: XL`

A user knows exactly what was reviewed, however many other people or agents are changing the repository at the same time.

**Acceptance criteria:**

- **ac44:** Given a security review request naming files, some committed and some with uncommitted changes, when the review starts, then it works on a private copy of the latest commit with the named files as they are at that moment, and the report states the commit and the named files. _(operationalizes `k17`)_
- **ac45:** Given a review that is running, when someone else changes files in the repository, then what the review reads and reports is not affected. _(operationalizes `k17`)_
- **ac46:** Given uncommitted changes that the request does not name, when the review runs, then they are not part of its scope and the report lists them. _(operationalizes `k17`)_
- **ac47:** Given a code round that asks how files relate to each other, when the working branch's code graph answers, then paths refer to the review's copy, findings are confirmed against the copy's files, a file the copy does not hold is marked out of scope, and the copy is never indexed. _(operationalizes `k18`)_
- **ac48:** Given a named file that the code graph has not yet caught up with, when the review is requested, then the user is asked whether to wait or continue, as today. _(operationalizes `k18`)_
- **ac49:** Given a repository with its own review settings, when its copy is reviewed, then those settings apply. _(operationalizes `k17`)_
- **ac50:** Given a review that completes, fails or is cancelled, when it ends, then its private copy is removed and the repository is left as it was apart from the review's own records. _(operationalizes `k17`)_

### 6.9 STORY-ceb5eb0d010941f0-s9 — Run a complete audit in one step

**User value:** `size: XL`

The security review either audits every dependency of every project in its scope or fails and says exactly why.

**Depends on:** `s2`, `s4`, `s5`, `s6`, `s7`, `s8`

**Acceptance criteria:**

- **ac51:** Given a repository whose files are all accounted for and whose languages are fully supported, when the security review runs, then it completes and every dependency of every project has its advisory outcome recorded. _(operationalizes `k5`, `k9`, `k13`)_
- **ac52:** Given a repository containing a language that is not fully supported, including TypeScript before its support is built, when the security review runs in the first release that includes this audit, then it fails with an error, with no flag to turn that off, no findings and no clean verdict, and the previous dependency audit is not run. _(operationalizes `k7`, `k15`, `k16`, `k1`)_
- **ac53:** Given a security review that fails, when its answer is given, then a record of that review holding every reason is kept in the repository. _(operationalizes `k1`)_
- **ac54:** Given a project whose lockfile is not committed and that the request does not name, when its language needs that lockfile, then the review stops and names the file to commit or name. _(operationalizes `k19`)_
- **ac55:** Given a lockfile or manifest stating a format version its language does not list, or holding something the reader does not understand where no version is stated, when it is read, then the project is not checked, naming the file and any stated version, and is never reported as clean. _(operationalizes `k31`)_
- **ac56:** Given a file in a project's folder that no reader reads and that matches its language's lockfile name patterns, when the project is checked, then the project is not checked and the file is named. _(operationalizes `k32`)_
- **ac57:** Given a security review whose audit is running, when it is cancelled, then a running project tool is ended apart from the accepted macOS limit, no further advisory requests are sent, and no findings or verdict are given. _(operationalizes `k25`)_

### 6.10 STORY-ceb5eb0d010941f0-s10 — Prove a language's support is complete with one shared suite

**User value:** `size: L`

A maintainer and a user can trust that a language called supported has passed the same checks as every other.

**Depends on:** `s3`, `s6`, `s9`

**Acceptance criteria:**

- **ac58:** Given a language and examples for each ecosystem in its pinned roster, when the shared suite runs, then it proves file relevance, review integration, direct and transitive auditing and failure on a coverage gap, or names the case that failed. _(operationalizes `k12`, `k26`)_
- **ac59:** Given a check that needs a real ecosystem tool or live service that is not available, when the suite runs, then the check is reported as skipped, never as passed, and the language is not declared complete. _(operationalizes `k12`, `k26`)_
- **ac60:** Given a language example that lacks one of the required cases, when the suite runs, then it fails naming the missing case and the language is not declared complete. _(operationalizes `k26`)_
- **ac61:** Given an example repository holding credentials in its project configuration, when the suite checks the language's generation prompt, then no credential appears in the prompt, or the check fails. _(operationalizes `k30`)_
- **ac72:** Given a new language being added, when it is run through the suite, then it needs only its own examples and the shared checks are reused unchanged. _(operationalizes `k12`)_

### 6.11 STORY-ceb5eb0d010941f0-s11 — The build gate, package tool and analyzer stop guessing

**User value:** `size: XL`

The other tools give the same answer about languages as the review does and never guess. This Story is built and released only after TypeScript support is fully built, which its own language epic delivers.

**Depends on:** `s1`, `s3`, `s4`

**Extends:** [[c3]]

**Acceptance criteria:**

- **ac62:** Given TypeScript support that is not yet fully built, when the epic's other Stories are released, then the build gate, the package tool and the analyzer behave as they did before this epic. _(operationalizes `k38`)_
- **ac63:** Given a repository root that no language claims, when the build gate chooses its commands and the repository settings give none, then it raises an error and guesses no project type or default command. _(operationalizes `k36`)_
- **ac64:** Given commands set in the repository settings, when the build gate chooses its commands, then those commands run, whichever tool version is installed and whether or not a language claims the root. _(operationalizes `k36`, `k33`)_
- **ac65:** Given a supported language and no command set for the repository, when the build gate chooses its commands, then it asks the tool for its version in the repository, uses that version's listed commands, and uses no default for an unlisted version. _(operationalizes `k21`, `k33`)_
- **ac66:** Given two languages that share a folder, when the build gate runs, then each language's typecheck and tests run, all must pass, each result is read in that language's format, and settings can override the commands per language. _(operationalizes `k35`)_
- **ac67:** Given a project in an unsupported language, when the package tool is asked about it, then it raises an error and guesses no package manager. _(operationalizes `k37`)_
- **ac68:** Given files in an unsupported language, when the analyzer judges whether they are tests, then it keeps working and marks their test status as unknown. _(operationalizes `k37`)_
- **ac69:** Given a supported language's statement of test-file names and commands, when the build gate and the analyzer ask about a project in it, then both use that one statement. _(operationalizes `k34`, `k5`)_
- **ac71:** Given a language added by providing its handlers and description alone, when the security review, the package tool, the build gate and the analyzer run on a repository using it, then none of them needed a language-specific edit. _(operationalizes `k6`, `k5`)_

### 6.12 STORY-ceb5eb0d010941f0-s12 — Security bootstrap on repository registration

**User value:**

A newly registered repository is prepared once with everything the security review, the build gate, the analyzer and the package tool need (settled patterns for each language and tool version), so none of them meets a repository with nothing stored. A flag in the repository's own settings entry makes this happen once, survives removing and registering the repository again, and is trusted only when the bootstrap finished and is still current.

**Acceptance criteria:**

- **ac1:** Given a repository that is registered for the first time and has no bootstrap flag, when the registration succeeds, then the daemon starts the security bootstrap for it without making the registration wait or fail, even if the bootstrap fails.
- **ac2:** Given a running bootstrap, when it finishes for every registered language, then the flag is written last, by the daemon alone, stating the state (complete or partial), when it ran, the languages covered and the digest of their default groups.
- **ac3:** Given a bootstrap that failed, was cancelled, or was cut short by a restart, when the flag has not been written, then the flag stays unset, and the next registration or retry runs the bootstrap again.
- **ac4:** Given a repository that was removed and registered again, whose entry says the bootstrap is complete and current, when it is registered again, then the bootstrap is skipped and nothing stored is regenerated.
- **ac5:** Given a repository whose flag is complete but names fewer languages or an older digest than the registry now has, when it is registered again or the daemon starts, then the flag is treated as out of date and the bootstrap runs again for what is new or changed.
- **ac6:** Given a repository settings file that cannot be read or is malformed, when the bootstrap checks or writes the flag, then the repository is not treated as bootstrapped, the file is not overwritten, and the bootstrap reports that settings are unreadable.
- **ac7:** Given an agent-facing tool or the generic repository settings call, when it tries to set, clear or change the flag, then the call is refused, and only the daemon's bootstrap and the Review settings re-run change it.
- **ac8:** Given two registrations or a registration and a re-run for the same repository at the same time, when both start the bootstrap, then one bootstrap runs and the other waits for it or reports that it is running.
- **ac9:** Given a language whose new patterns would drop files the defaults match, when the bootstrap settles it, then the version is stored as held for a person to approve in the Review settings surface, the bootstrap approves nothing, and project tooling permission is not changed.
- **ac10:** Given a running bootstrap, when the person cancels it or its time limit passes, then it stops, writes no flag, and the Review settings surface and the daemon log show what finished and what did not; model calls ran one at a time.
- **ac11:** Given a repository whose bootstrap is complete, when the person asks to regenerate from the Review settings surface, then the bootstrap runs again, changes only what regeneration changes, and clears no other setting.
- **ac12:** Given a daemon older than the one that wrote the flag, when it writes other keys of the same entry, then it keeps the flag key it does not know.

## 7. References

- **[[c1]]** `code` `src/workflow/security-review/dependency-advisories.ts:57-76` — "const MANIFEST_FILES: ReadonlyArray<readonly [string, Manager]> = ["
- **[[c2]]** `code` `src/daemon/tools/builtins/pkg/index.ts:41-44` — "export type Manager ="
- **[[c3]]** `code` `src/daemon/steps/build-step/validation-checks.ts:52` — "export type ProjectType = 'node' | 'python' | 'go' | 'rust' | 'jvm' | 'unknown';"
- **[[c4]]** `code` `src/analyze/explore/test-locate.ts:47-48` — "const TEST_STEM_RX = /^(test_|spec_)|(_test|_spec)$/i;"
- **[[c5]]** `code` `src/workflow/review-round/evidence-provider.ts:24` — "export type EvidenceProviderCategory = 'secret-scan' | 'sast' | 'dependency-sbom' | 'iac-c"
- **[[c6]]** `doc` `docs/standalone/complete-language-coverage-across-reviews-E20261202ce5d9546/SPEC.md` — "Unsupported ecosystems or unresolved coverage gaps stop the review."
- **[[c7]]** `stakeholder` `user confirmation in chat of the converged spec` — "Advisory source: online lookups; only public-registry coordinates are sent"
- **[[c8]]** `code` `src/indexer/resolver.ts:365-368` — "return EXT_TO_LANG[ext] ?? 'config';"
- **[[c9]]** `code` `src/workflow/security-review/handle-security-review-step.ts:353` — "const advisoryEvidence = await collectAdvisories(repoPath, targets);"
- **[[c10]]** `stakeholder` `user statement in chat while defining 'private package'` — "private packages by this definition doesn't allow access to source, so there's nothing that can be scanned"
- **[[c11]]** `stakeholder` `user decision in chat on git-URL dependencies and private proxies` — "I'd treat them as not checked, because the review shouldn't fetch arbitrary remote code"
- **[[c12]]** `stakeholder` `user decision in chat on when the stop is enforced` — "go with option 1"
- **[[c13]]** `stakeholder` `user decision in chat that the security review needs no legacy support` — "review is disabled, no one calls the security review till the review orchestration is built"
- **[[c14]]** `stakeholder` `user direction in chat on the review scope` — "a security review needs to have a defined scope, maybe setup a temp working tree if required"
- **[[c15]]** `stakeholder` `user direction in chat on indexing` — "the code changeed in the working branch should already be indexed"
- **[[c16]]** `doc` `docs/plans/language-coverage-decisions.md:26` — "**Uncommitted lockfiles** are read only when the request names them."
- **[[c17]]** `doc` `docs/plans/language-coverage-decisions.md:32` — "**`.gitignore` decides what is skipped:**"
- **[[c18]]** `doc` `docs/plans/language-coverage-decisions.md:62` — "**Private name patterns.**"
- **[[c19]]** `doc` `docs/plans/language-coverage-decisions.md:71` — "**Cancellable.**"
- **[[c20]]** `doc` `docs/plans/language-coverage-decisions.md:77` — "A language is declared complete only when every acceptance case passed"
- **[[c21]]** `doc` `docs/plans/language-coverage-decisions.md:50` — "**Platforms:** Linux, macOS and WSL2."
- **[[c23]]** `doc` `docs/plans/language-coverage-decisions.md:171` — "**Unknown file format versions are refused:**"
- **[[c24]]** `doc` `docs/plans/language-coverage-decisions.md:177` — "**Default commands depend on the tool version:**"
- **[[c25]]** `doc` `docs/plans/language-coverage-decisions.md:191` — "**Which names look like a lockfile (2026-12-05):**"
- **[[c26]]** `doc` `docs/plans/language-coverage-decisions.md:198` — "**The review framework takes no language decisions:**"
- **[[c27]]** `doc` `docs/plans/language-coverage-decisions.md:204` — "**The search regexes find file paths, and follow the installed tools:**"
- **[[c28]]** `doc` `docs/plans/language-coverage-decisions.md:210` — "**How a handler inspects tools:**"
- **[[c29]]** `doc` `docs/plans/language-coverage-decisions.md:216` — "**Pattern groups with defaults:**"
- **[[c30]]** `doc` `docs/plans/language-coverage-decisions.md:222` — "**Files that would drop out hold the review:**"
- **[[c31]]** `doc` `docs/plans/language-coverage-decisions.md:227` — "**Generated patterns are kept per repository, for a set of languages:**"
- **[[c32]]** `doc` `docs/plans/language-coverage-decisions.md:235` — "**Each language builds its own generation prompt:**"
- **[[c33]]** `doc` `docs/plans/language-coverage-decisions.md:241` — "**A language that is not fully supported is an error:**"
- **[[c34]]** `doc` `docs/plans/language-coverage-decisions.md:247` — "**Every file must be accounted for:**"
- **[[c35]]** `doc` `docs/plans/language-coverage-decisions.md:254` — "**Languages sharing a folder:**"
- **[[c36]]** `doc` `docs/plans/language-coverage-decisions.md:258` — "**The build gate follows the same rule:**"
- **[[c37]]** `doc` `docs/plans/language-coverage-decisions.md:263` — "**Analyzer and package tool:**"
- **[[c39]]** `code` `src/workflow/security-review/content-identity.ts:100` — "export async function computeContentIdentity(repoPath: string, targets: ReviewTargets): Pr"
- **[[c40]]** `code` `src/workflow/security-review/security-round-hooks.ts:85` — "{ cwd: repoPath, deadlineMs: 10 * 60_000, capabilityPolicy: 'strict-read-analyze'"
- **[[c41]]** `code` `src/workflow/language-coverage/registry.ts:19` — "export const SHIPPED_LANGUAGE_UNITS: readonly LanguageUnit[] = Object.freeze([]);"
- **[[c42]]** `stakeholder` `user confirmation in chat of the unresolved-version, narrowed-targets and marker-catalogue choices` — "yes, start with a new define. delete any redundant/superceded artifacts"
- **[[c43]]** `doc` `docs/plans/language-coverage-decisions.md:276` — "**Folders never entered:** (option A) only the source-control folders stay shared; each"

## 8. Open questions

- Item a1: It is not stated whether a folder that a language declares as never entered is skipped everywhere in the repository or only inside that language's own projects. To be settled in the high-level design.
- Item a2: Two low-confidence assumptions are unproven: that a language can obtain usable file patterns from a model, and that macOS and Windows Subsystem for Linux 2 sandboxes can meet the Linux guarantees on real machines.

## Resolved questions

- `qa30f5285` — Item a1: It is not stated whether a folder that a language declares as never entered is skipped everywhere in the repository or only inside that language's own projects. To be settled in the high-level design.
  - **resolved**: Language-project exclusion — A folder a language declares as never entered is skipped only inside that language's own projects. Where another language shares such a project folder, it may still look inside, and files there that no language claims count as skipped and named, not as unaccounted. A folder of the same name outside the declaring language's projects is not skipped by that rule: unless the ignore rules cover it, the review fails naming its files. _(2026-12-05T12:30:23.022Z)_
- `q36d333b6` — Item a2: Two low-confidence assumptions are unproven: that a language can obtain usable file patterns from a model, and that macOS and Windows Subsystem for Linux 2 sandboxes can meet the Linux guarantees on real machines.
  - **resolved**: Proceed with gated capabilities — Design proceeds now. Each sandbox platform stays refused until its protections are proven on real machines, as the definition already requires. The Story on following tool versions (s3) must trial generation against a real model before model-generated patterns are relied on; if the trial fails, that Story's design is reworked. _(2026-12-05T12:35:42.947Z)_

## Citations

- **[[c1]]** `code` `src/workflow/security-review/dependency-advisories.ts:57-76` — "const MANIFEST_FILES: ReadonlyArray<readonly [string, Manager]> = ["
- **[[c2]]** `code` `src/daemon/tools/builtins/pkg/index.ts:41-44` — "export type Manager ="
- **[[c3]]** `code` `src/daemon/steps/build-step/validation-checks.ts:52` — "export type ProjectType = 'node' | 'python' | 'go' | 'rust' | 'jvm' | 'unknown';"
- **[[c4]]** `code` `src/analyze/explore/test-locate.ts:47-48` — "const TEST_STEM_RX = /^(test_|spec_)|(_test|_spec)$/i;"
- **[[c5]]** `code` `src/workflow/review-round/evidence-provider.ts:24` — "export type EvidenceProviderCategory = 'secret-scan' | 'sast' | 'dependency-sbom' | 'iac-c"
- **[[c6]]** `doc` `docs/standalone/complete-language-coverage-across-reviews-E20261202ce5d9546/SPEC.md` — "Unsupported ecosystems or unresolved coverage gaps stop the review."
- **[[c7]]** `stakeholder` `user confirmation in chat of the converged spec` — "Advisory source: online lookups; only public-registry coordinates are sent"
- **[[c8]]** `code` `src/indexer/resolver.ts:365-368` — "return EXT_TO_LANG[ext] ?? 'config';"
- **[[c9]]** `code` `src/workflow/security-review/handle-security-review-step.ts:353` — "const advisoryEvidence = await collectAdvisories(repoPath, targets);"
- **[[c10]]** `stakeholder` `user statement in chat while defining 'private package'` — "private packages by this definition doesn't allow access to source, so there's nothing that can be scanned"
- **[[c11]]** `stakeholder` `user decision in chat on git-URL dependencies and private proxies` — "I'd treat them as not checked, because the review shouldn't fetch arbitrary remote code"
- **[[c12]]** `stakeholder` `user decision in chat on when the stop is enforced` — "go with option 1"
- **[[c13]]** `stakeholder` `user decision in chat that the security review needs no legacy support` — "review is disabled, no one calls the security review till the review orchestration is built"
- **[[c14]]** `stakeholder` `user direction in chat on the review scope` — "a security review needs to have a defined scope, maybe setup a temp working tree if required"
- **[[c15]]** `stakeholder` `user direction in chat on indexing` — "the code changeed in the working branch should already be indexed"
- **[[c16]]** `doc` `docs/plans/language-coverage-decisions.md:26` — "**Uncommitted lockfiles** are read only when the request names them."
- **[[c17]]** `doc` `docs/plans/language-coverage-decisions.md:32` — "**`.gitignore` decides what is skipped:**"
- **[[c18]]** `doc` `docs/plans/language-coverage-decisions.md:62` — "**Private name patterns.**"
- **[[c19]]** `doc` `docs/plans/language-coverage-decisions.md:71` — "**Cancellable.**"
- **[[c20]]** `doc` `docs/plans/language-coverage-decisions.md:77` — "A language is declared complete only when every acceptance case passed"
- **[[c21]]** `doc` `docs/plans/language-coverage-decisions.md:50` — "**Platforms:** Linux, macOS and WSL2."
- **[[c23]]** `doc` `docs/plans/language-coverage-decisions.md:171` — "**Unknown file format versions are refused:**"
- **[[c24]]** `doc` `docs/plans/language-coverage-decisions.md:177` — "**Default commands depend on the tool version:**"
- **[[c25]]** `doc` `docs/plans/language-coverage-decisions.md:191` — "**Which names look like a lockfile (2026-12-05):**"
- **[[c26]]** `doc` `docs/plans/language-coverage-decisions.md:198` — "**The review framework takes no language decisions:**"
- **[[c27]]** `doc` `docs/plans/language-coverage-decisions.md:204` — "**The search regexes find file paths, and follow the installed tools:**"
- **[[c28]]** `doc` `docs/plans/language-coverage-decisions.md:210` — "**How a handler inspects tools:**"
- **[[c29]]** `doc` `docs/plans/language-coverage-decisions.md:216` — "**Pattern groups with defaults:**"
- **[[c30]]** `doc` `docs/plans/language-coverage-decisions.md:222` — "**Files that would drop out hold the review:**"
- **[[c31]]** `doc` `docs/plans/language-coverage-decisions.md:227` — "**Generated patterns are kept per repository, for a set of languages:**"
- **[[c32]]** `doc` `docs/plans/language-coverage-decisions.md:235` — "**Each language builds its own generation prompt:**"
- **[[c33]]** `doc` `docs/plans/language-coverage-decisions.md:241` — "**A language that is not fully supported is an error:**"
- **[[c34]]** `doc` `docs/plans/language-coverage-decisions.md:247` — "**Every file must be accounted for:**"
- **[[c35]]** `doc` `docs/plans/language-coverage-decisions.md:254` — "**Languages sharing a folder:**"
- **[[c36]]** `doc` `docs/plans/language-coverage-decisions.md:258` — "**The build gate follows the same rule:**"
- **[[c37]]** `doc` `docs/plans/language-coverage-decisions.md:263` — "**Analyzer and package tool:**"
- **[[c39]]** `code` `src/workflow/security-review/content-identity.ts:100` — "export async function computeContentIdentity(repoPath: string, targets: ReviewTargets): Pr"
- **[[c40]]** `code` `src/workflow/security-review/security-round-hooks.ts:85` — "{ cwd: repoPath, deadlineMs: 10 * 60_000, capabilityPolicy: 'strict-read-analyze'"
- **[[c41]]** `code` `src/workflow/language-coverage/registry.ts:19` — "export const SHIPPED_LANGUAGE_UNITS: readonly LanguageUnit[] = Object.freeze([]);"
- **[[c42]]** `stakeholder` `user confirmation in chat of the unresolved-version, narrowed-targets and marker-catalogue choices` — "yes, start with a new define. delete any redundant/superceded artifacts"
- **[[c43]]** `doc` `docs/plans/language-coverage-decisions.md:276` — "**Folders never entered:** (option A) only the source-control folders stay shared; each"
