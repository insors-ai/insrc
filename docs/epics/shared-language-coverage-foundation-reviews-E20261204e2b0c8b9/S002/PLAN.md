<!-- insrc:artifact PLAN-e2b0c8b9b30b6a93-s2 -->

# Plan: STORY-e2b0c8b9b30b6a93-s2

## Summary

**Epic:** `shared-language-coverage-foundation-reviews`
**LLD run:** `wf-1796387993563-v3s22x`
**LLD effective hash:** `e32310a47b37...`

Building this Story adds gathering to the language-coverage module in ten small steps: a walk that records everything it leaves out, then claim attribution, link rules and the .gitignore judgement that git itself makes, then a read-only file view and a guarded, time-limited hook run, and last the gather operation and a measurement on 50,000 files. Everything is new code with tests on temporary directories and real temporary repositories; no existing behaviour changes and nothing in a review calls it yet.

## Contents

1. [Epic impact analysis](#1-epic-impact-analysis)
2. [Tasks](#2-tasks)
3. [Test-strategy coverage](#3-test-strategy-coverage)
4. [References](#4-references)

## 1. Epic impact analysis

**Stories covered:** `s1`

s1 is the only built Story: seven tasks, all passed, 35 module tests, BUILD approved. It added the language-coverage module and one declaration in src/types/semver.d.ts; nothing outside the module imports it, so s2 inherits no live caller. What s2 meets: (1) The built contracts are the ones the s2 design consumes: the claim rule grammar, sourceSuffixes, skipDirectoryNames, graphTimeoutMs, RepositoryFiles, ToolingSession with workspace and close answering checkoutUnchanged, sessionFor with a signal, the coverage states and causes with the 'ignored' reason, and a catalogue that matches bare file names. No s1 source file needs to change. (2) types.test.ts asserts that __type-tests__ holds exactly the fixtures in its COMPILED list, so the sc5 fixture must be added to that list with its own test, or the existing test fails. (3) The draft Gradle and Go units are local to draft-units.test.ts. s2 stubs that carry their claim rules must either repeat the rules or move the builders into fixtures.ts, with the s1 tests still passing. (4) The s1 descriptor check accepts any positive safe integer as graphTimeoutMs, but a Node timer set beyond 2147483647 ms fires after 1 ms (checked on this machine). The guarded run must cap or split the delay so a very large declared limit is not turned into an immediate timeout, and a test must show it. (5) Claim matching should read a leading '*' as the marker catalogue does, at least one character before the suffix, so the two agree on a file whose whole name is the suffix. (6) readGraph and resolveWithTooling receive no signal, so an abandoned hook goes on running; the design's refusal of further view reads, session close and discarding of late results are what bound it. (7) SHIPPED_LANGUAGE_UNITS is empty and the only provider in the tree refuses every session, so gathering with shipped parts claims nothing and reports every marked file as not recognised; no production path calls it. (8) s1 left parts of its ac1, ac4 and ac45 to gathering; the s2 test plan names tests for them. (9) Disclosed by s1 and to expect again: the workflow sweep had seven failures that also occur on the commit before s1, coordinated test runs stopped on build-input drift while another session edited the checkout, and its BUILD needed the user's waiver of presentation because pending.ts lists a tracked-epic BUILD only beside a code review file.

**Sources:**
- .insrc/artifacts/BUILD-e2b0c8b9b30b6a93-s1.json
- docs/epics/shared-language-coverage-foundation-reviews-E20261204e2b0c8b9/S001/TESTS.md
- src/workflow/language-coverage/unit.ts
- src/workflow/language-coverage/registry.ts
- src/workflow/language-coverage/descriptor-check.ts:99-101
- src/workflow/language-coverage/marker-catalogue.ts
- src/workflow/language-coverage/tooling-provider.ts
- src/workflow/language-coverage/__tests__/types.test.ts
- src/workflow/language-coverage/__tests__/draft-units.test.ts:19-59
- src/workflow/pending.ts:152

## 2. Tasks

| # | Task | Size | Status | Depends on | Tests | Derived from |
| :--- | :--- | :--- | :--- | :--- | :--- | :--- |
| 1 | **`t1`** Declare the gathering contract types and their compile-time fixture | S | — | — | unit: types.test.ts: the sc5 gathering fixtures compile, and gather takes only the root and its options; unit: types.test.ts: every compile-time fixture of the module is compiled by one of the tests above | [[c1]] [[c9]] [[c10]] [[c14]] |
| 2 | **`t2`** Walk a whole root and record every part left out | M | — | `t1` | unit: walk.test.ts: a fixed skipped folder holding committed files is not entered and is recorded by name; unit: walk.test.ts: a folder 64 levels below the root is entered and its subfolder is recorded as not walked; unit: walk.test.ts: an unreadable folder is recorded and the walk goes on elsewhere; unit: walk.test.ts: a missing, non-folder or unreadable root gives one walk-incomplete entry for the root; unit: walk.test.ts: links are listed and never followed; unit: walk.test.ts: a signal aborted before or during the walk rejects with its reason | [[c2]] [[c11]] |
| 3 | **`t3`** Attribute claims, recognise markers and list unclaimed files | M | — | `t2` | unit: claim-attribution.test.ts: each claimed path is attributed to the language whose description names it, and unclaimed paths to none; unit: claim-attribution.test.ts: projects in separate directories are claimed separately; unit: claim-attribution.test.ts: lockfile candidates, a shared manifest, the default kind by rule order and an unlisted manifest form the expected projects; unit: claim-attribution.test.ts: suffix claims need a character before the suffix, matching is case-sensitive and a directory is never claimed; unit: claim-attribution.test.ts: a kind that is not auditable is recorded as recognised and not audited; unit: claim-attribution.test.ts: a marker no unit claims is not-recognised with its path, and other unclaimed files are listed without an ecosystem entry; unit: claim-attribution.test.ts: a source file of a registered language is not listed as unclaimed; unit: claim-attribution.test.ts: with no unit registered every marker is not-recognised and every other file is unclaimed; unit: claim-attribution.test.ts: the results are the same in either registration order | [[c5]] [[c6]] [[c14]] |
| 4 | **`t4`** Judge links and answer claim with ignore rules off | M | — | `t3` | unit: link-rules.test.ts: each of the four conditions records a walk-incomplete gap; unit: link-rules.test.ts: a linked marker is recorded as walk-incomplete; unit: link-rules.test.ts: a harmless link gives no entry and a linked ordinary file is listed as unclaimed; unit: link-rules.test.ts: claim with ignore rules off calls no hook, asks for no session, runs no git and skips nothing by rules or skip names; unit: link-rules.test.ts: equal roots give equal results in a fixed order | [[c4]] [[c9]] [[c11]] |
| 5 | **`t5`** Ask git which folders and links .gitignore files exclude | M | — | `t1` | integration: ignore-judgement.test.ts: root and nested .gitignore matches are reported and negated patterns are not; integration: ignore-judgement.test.ts: a match only from the exclude file or a global file is not reported; integration: ignore-judgement.test.ts: a root below the top, a submodule, a nested checkout and odd folder names are judged as git judges them; integration: ignore-judgement.test.ts: a root that is not a git tree and a short answer record are failures, and no match is a success; integration: ignore-judgement.test.ts: an abort during a query ends it and rejects with the signal's reason | [[c3]] [[c11]] |
| 6 | **`t6`** Apply the ignore judgement to the walk, links, skip names and claim | M | — | `t4`, `t5` | integration: ignore-rules.test.ts: an ignored folder with no committed file is skipped and recorded by name, and one with a committed file is walked; integration: ignore-rules.test.ts: a folder matched only by the exclude file or a global file is walked; integration: ignore-rules.test.ts: a submodule is judged by its own rules and committed files; integration: ignore-rules.test.ts: an uncommitted ignored link is skipped and recorded, and the same link committed is a gap; integration: ignore-rules.test.ts: a unit skip name hides claim files only below a folder with nothing committed and records it for that language; integration: ignore-rules.test.ts: a root that is not a git tree skips nothing and records the failed query | [[c3]] [[c4]] [[c5]] [[c9]] [[c11]] |
| 7 | **`t7`** Give hooks a read-only view over the walked tree | S | — | `t2` | unit: file-view.test.ts: list answers sorted immediate entries with '/' on folders and nothing for other paths; unit: file-view.test.ts: outside, unwalked and linked paths are refused by name; unit: file-view.test.ts: a file replaced by a link after the walk is refused; unit: file-view.test.ts: reads after abandonment are refused | [[c8]] [[c11]] |
| 8 | **`t8`** Run one project's hook under its three limits | L | — | `t7` | unit: guarded-run.test.ts: a throw, a rejection and a throwing provider each give a failed result; unit: guarded-run.test.ts: a malformed outcome and a changed checkout discard the graph; unit: guarded-run.test.ts: a hook that blocks past its limit is recorded as failed; unit: guarded-run.test.ts: a refusal does not call the hook and an unestablished graph carries the hook's reason; unit: guarded-run.test.ts: a close that does not finish within five minutes records the project as failed; unit: guarded-run.test.ts: set-up has its own limit, and an overrun aborts the signal, skips the hook and closes a late session; unit: guarded-run.test.ts: a hook overrun aborts the signal, closes the session and discards the late result; unit: guarded-run.test.ts: cancellation during set-up and during a hook run closes a held session before rejecting; unit: guarded-run.test.ts: a declared limit beyond the largest timer delay is not an immediate timeout | [[c7]] [[c11]] [[c14]] |
| 9 | **`t9`** Gather a whole root and export the gatherer | M | — | `t6`, `t8` | integration: gather-mixed.test.ts: every claiming unit runs over the root, subdirectory and Gradle projects and each is reported by directory and kind; integration: gather-mixed.test.ts: gathering reports projects in every directory of the root; integration: gather-mixed.test.ts: two units claiming one directory both run with identical results in either registration order; integration: gather-mixed.test.ts: claim and gather agree on projects and non-run entries, claim calls no hook and a unit registered later is included; unit: guarded-run.test.ts: a throwing hook records a failed entry against its language and the other languages complete; unit: guarded-run.test.ts: a refused session records a refused entry and the run is could-not-run; unit: guarded-run.test.ts: a hook that never resolves is abandoned at its declared limit, its signal is aborted, its session is closed and the next project runs; unit: guarded-run.test.ts: setting up a session does not count against the project's declared limit, and a set-up that overruns its own five-minute limit is recorded as failed and the next project runs; unit: guarded-run.test.ts: cancellation between projects rejects and runs no further hook | [[c1]] [[c9]] [[c10]] [[c12]] |
| 10 | **`t10`** Measure gathering on a tree of 50,000 files | S | — | `t9` | smoke: gather-performance.live.test.ts: gather with ignore rules off over 50,000 files completes within 60 seconds and records the time; smoke: gather-performance.live.test.ts: claim with ignore rules on over a repository of 50,000 files records its time | [[c12]] [[c13]] |

### 2.1 TASK-e2b0c8b9b30b6a93-s2-t1 — Declare the gathering contract types and their compile-time fixture

Add the sc5 types to the language-coverage module: GatherOptions, ProjectGraph, UnitRun, ClaimResult, GatherResult, Gatherer and GathererFactory, built on the s1 types. Add the compile-time fixture for them under __type-tests__ and name it in the compiled list of types.test.ts with its own test.

**Acceptance checks:**
- The field shapes are the ones sketched for sc5, and the types import the s1 types without changing any s1 source file.
- The fixture compiles, and each of its expected errors is a real one, including that gather accepts no review targets.
- types.test.ts passes with the new fixture in its compiled list.

### 2.2 TASK-e2b0c8b9b30b6a93-s2-t2 — Walk a whole root and record every part left out

Add the internal walk: asynchronous, one level at a time, listing every regular file, folder and link without following any link. It never enters .git, .hg or .svn and disregards a file named .git; it never enters node_modules, .venv or __pycache__ and records each; it records unreadable folders, folders deeper than 64 levels and a root that is missing, not a folder or unreadable. It checks the cancellation signal before each level.

**Acceptance checks:**
- A fixed skipped folder holding committed files is not entered and is recorded as not-checked, declared-limit, subject directory.
- A folder 64 levels below the root is entered, and its subfolder is not and gets one walk-incomplete entry.
- An unreadable folder gives one walk-incomplete entry with the reason and the walk goes on elsewhere.
- An unusable root gives one walk-incomplete entry for '.' and nothing else, without throwing.
- No link is followed, and an aborted signal rejects with its reason.

### 2.3 TASK-e2b0c8b9b30b6a93-s2-t3 — Attribute claims, recognise markers and list unclaimed files

Add claim attribution per registered unit and directory from the walked files, with lockfile candidates, the shared-manifest and rule-order rules, the entry for a kind that is not auditable, one entry per marker that no unit claims, and the sorted list of unclaimed files without source files of a registered language. A leading '*' in a claim rule stands for at least one character, as in the marker catalogue.

**Acceptance checks:**
- Each claimed path is attributed to the language whose description names it, matching is case-sensitive and only files are claimed.
- package.json with pnpm-lock.yaml gives one pnpm project; with package-lock.json as well it gives an npm and a pnpm project, each holding package.json.
- A marker no unit claims is not-recognised with its path; a file whose whole name is a claim suffix is not claimed.
- A source file of a registered language is not listed as unclaimed.
- With no unit registered there are no projects, every marker is not-recognised and every other walked file is unclaimed.
- The results do not depend on the order in which units were registered.

### 2.4 TASK-e2b0c8b9b30b6a93-s2-t4 — Judge links and answer claim with ignore rules off

Add the link rules that run after the walk: a link is a walk-incomplete gap when its target cannot be resolved, lies outside the root or was not walked, or when its name matches a claim rule or a marker; a harmless link to a file joins the unclaimed list by the same rules as a file. Join walk, attribution and link rules into the claim operation for ignoreRules 'none', with projects and ledger entries sorted.

**Acceptance checks:**
- Each of the four conditions records one gap with subject link naming the condition, and nothing is read through a link.
- A plain link to a walked file with an ordinary name gives no entry.
- With ignore rules 'none', claim calls no hook, asks for no session, runs no git command and skips nothing by any ignore rule or skip name.
- Equal roots give equal results, sorted by directory, languageId and projectKind for projects and by path, subject, languageId and state for entries.

### 2.5 TASK-e2b0c8b9b30b6a93-s2-t5 — Ask git which folders and links .gitignore files exclude

Add the ignore judgement as its own part: committed files from git ls-files --cached, and a batch of folders and links put to git check-ignore with NUL separation, under the isolated environment and read arguments of git-isolation.ts without the literal-pathspecs switch and with no global exclude file; only a non-negated match from a file called .gitignore counts. A folder holding its own .git is judged from that folder. A failed or unreadable answer is reported with git's message, and an abort ends a running query.

**Acceptance checks:**
- On real temporary repositories, a folder matched by a root or nested .gitignore is reported ignored, and a negated pattern is not.
- A folder matched only by the clone's exclude file or a global file is not reported ignored.
- A root below the tree's top, a submodule, an untracked ignored nested checkout and folder names that start with ':' or hold '[' or a newline are judged as git judges them.
- A root that is not a git tree, and an answer record without all four fields, are reported as a failure and nothing as ignored; the 'nothing matched' exit status counts as success.
- An abort during a query ends the query and rejects with the signal's reason.

### 2.6 TASK-e2b0c8b9b30b6a93-s2-t6 — Apply the ignore judgement to the walk, links, skip names and claim

Use the judgement in claim with ignoreRules 'gitignore': skip a matched folder that holds no committed file and record it, skip and record a matched uncommitted link, apply each unit's skip directory names to folders that hold no committed file and record where that hid a claim file, and record a failed query as one walk-incomplete entry for the tree's root with nothing skipped.

**Acceptance checks:**
- An ignored folder with no committed file is not entered and is recorded as not-checked, ignored, by name; one with a committed file is entered, and its uncommitted subfolder with nothing committed is skipped.
- An uncommitted ignored link is skipped and recorded, and the same link committed is judged by the link rules.
- A unit skip name hides that unit's claim files only below a folder holding no committed file, and the folder is recorded for that language.
- A root that is not a git tree skips nothing by ignore rules and gives one walk-incomplete entry for the root with git's message.

### 2.7 TASK-e2b0c8b9b30b6a93-s2-t7 — Give hooks a read-only view over the walked tree

Add the RepositoryFiles view: list answers the immediate walked files and folders of a walked folder, sorted, folders ending in '/'; read answers only a walked regular file that still resolves to the same path inside the root, checking and reading in one operation. The view can be abandoned, after which it answers nothing.

**Acceptance checks:**
- list answers sorted immediate entries with '/' on folders, and an empty list for any other path.
- Reading a path outside the root, an unwalked path or a link rejects with a message naming the path.
- A walked file replaced by a link leading elsewhere after the walk is refused at read time.
- After abandonment every read rejects and list gives nothing.

### 2.8 TASK-e2b0c8b9b30b6a93-s2-t8 — Run one project's hook under its three limits

Add the guarded run: readGraph with a view, or a session from the provider followed by resolveWithTooling and an unconditional close. Set-up and close each have a fixed five-minute limit, graphTimeoutMs covers only the hook, elapsed time is compared as well as raced, late results and late sessions are discarded or closed, the outcome is checked field by field, and refusals, failures and cancellation are handled as the design states. A declared limit above the largest delay a Node timer takes is not turned into an immediate timeout.

**Acceptance checks:**
- A throw, a rejection, a hook overrun including a blocking hook, a malformed outcome, a failed or over-time close and a changed checkout each give a failed result and discard any graph.
- A refusal gives refused with tooling-refused without calling the hook; established false gives unavailable with graph-not-established and the hook's reason.
- A long set-up within its own limit does not count against the declared limit; an over-time set-up is recorded as such, the hook is not called, the signal is aborted and a late session is closed.
- Cancellation during set-up and during a hook run closes a held session before rejecting.
- A project kind whose graphTimeoutMs exceeds 2147483647 is not reported as over time at once.

### 2.9 TASK-e2b0c8b9b30b6a93-s2-t9 — Gather a whole root and export the gatherer

Add gather and gathererFactory: claim, then run each auditable project exactly once, one at a time in order of languageId, directory and projectKind, and build one UnitRun per claiming unit with its outcome, graphs and failure, adding run results to the claim ledger. The registry is read at each call, and cancellation is checked between projects.

**Acceptance checks:**
- A repository with a root npm project, a second npm project in a subdirectory and a Gradle project reports three projects by directory and kind and two unit runs.
- Two units claiming one directory both run with identical results in either registration order.
- One failing language does not stop the others, and a unit's outcome follows failed, then could-not-run, then completed.
- claim and gather agree on projects and non-run entries, claim calls no hook, and a unit registered after creation is included.
- No file outside the language-coverage module imports gathering, and dependency-advisories.ts and file-filter.ts are unchanged by the Story.

### 2.10 TASK-e2b0c8b9b30b6a93-s2-t10 — Measure gathering on a tree of 50,000 files

Add the measurements gated behind INSRC_LIVE_TESTS=1: gather with ignore rules off over a generated tree of 50,000 files within 60 seconds, and claim with ignore rules on over a generated repository of 50,000 files, each recording the measured time. If the target does not hold, the design and the high-level design are adjusted through their workflows rather than the number being changed in the test.

**Acceptance checks:**
- Without INSRC_LIVE_TESTS=1 both measurements are reported as skipped.
- With it, both run, their times are printed and recorded in the build summary, and the 60-second target of gather is asserted.

## 3. Test-strategy coverage

| LLD strategy item | Covered by |
| :--- | :--- |
| the walk: fixed skipped folders and their entries, including one that holds committed files, unreadable folder, depth limit, unusable root, nothing else skipped with ignore rules off | `t2`, `t4` |
| link rules: unresolvable, outside, into a skipped folder, claimed name, marker name, harmless link, and the ignored uncommitted link | `t4`, `t6` |
| claim attribution: each claimed path attributed to the language whose description names it and unclaimed paths to none (the part of the first Story's ac1 it leaves to gathering), lockfile candidates, shared manifest, default kind by rule order, unlisted manifest forming its own project, suffix claims, case sensitivity, not auditable kinds, skip names with ignore rules on and off | `t3`, `t4`, `t6` |
| unrecognised markers and unclaimed files, including that source files of a registered language are not listed (the part of the first Story's ac45 it leaves to gathering) | `t3` |
| the guarded run: throw, rejection, hook overrun including a blocking hook, malformed outcome, not established, refusal, close failure, changed checkout, late result and late session discarded, signal passed to the provider | `t8`, `t9` |
| the three limits kept apart: a long set-up within its own limit does not count against the hook's declared limit; a set-up that overruns five minutes is recorded as failed saying set-up exceeded, with the hook not called, the signal aborted and a late session closed; a close that does not finish within five minutes records a failure | `t8`, `t9` |
| cancellation before the walk, during it, between projects, during session set-up and during a hook run, with a held session closed before the rejection | `t2`, `t5`, `t8`, `t9` |
| the file view: list entries with '/' on folders, refusal of outside, unwalked and linked paths, no answers after abandonment | `t7` |
| real temporary git repositories: ignored folders with and without committed files, nested .gitignore files, negated patterns, a match only from the exclude file or a global file, a root registered below the tree's top, a submodule, an untracked ignored nested checkout, odd folder names, a root that is not a git tree | `t5`, `t6` |
| a repository with a root npm project, a second npm project in a subdirectory and a Gradle project, gathered with stub npm and Gradle units in both registration orders | `t9` |
| two units claiming one directory, both run in either registration order (also the part of the first Story's ac4 it leaves to gathering) | `t9` |
| claim and gather on the same repository agreeing on projects and non-run entries, with claim calling no hook | `t9` |
| gather with ignore rules off over a generated tree of 50,000 files completing within 60 seconds, with the measured time recorded | `t10` |
| claim with ignore rules on over a generated repository of 50,000 files, with the measured time recorded | `t10` |
| GatherOptions, ProjectGraph, UnitRun, ClaimResult, GatherResult, Gatherer and GathererFactory field shapes, and that Gatherer.gather accepts no review targets | `t1` |

## 4. References

- **[[c1]]** `prior-artifact` `LLD s2 dataModelChanges: the sc5 types GatherOptions, ProjectGraph, UnitRun, ClaimResult, GatherResult, Gatherer, GathererFactory`
- **[[c2]]** `prior-artifact` `LLD s2 dataModelChanges: walked tree`
- **[[c3]]** `prior-artifact` `LLD s2 dataModelChanges: ignore judgement`
- **[[c4]]** `prior-artifact` `LLD s2 dataModelChanges: link rules`
- **[[c5]]** `prior-artifact` `LLD s2 dataModelChanges: claim attribution`
- **[[c6]]** `prior-artifact` `LLD s2 dataModelChanges: unrecognised markers and unclaimed files`
- **[[c7]]** `prior-artifact` `LLD s2 dataModelChanges: guarded hook run`
- **[[c8]]** `prior-artifact` `LLD s2 dataModelChanges: file view over the walked tree`
- **[[c9]]** `prior-artifact` `LLD s2 contractDetails: Gatherer.claim`
- **[[c10]]** `prior-artifact` `LLD s2 contractDetails: GathererFactory.create and Gatherer.gather`
- **[[c11]]** `prior-artifact` `LLD s2 errorPaths`
- **[[c12]]** `prior-artifact` `LLD s2 testStrategy`
- **[[c13]]** `prior-artifact` `LLD s2 migration`
- **[[c14]]** `step-output` `s1 context.assemble: the Epic impact analysis of what Story s1 built and the contract-consumption bundle`
