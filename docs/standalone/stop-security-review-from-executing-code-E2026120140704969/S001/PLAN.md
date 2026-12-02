<!-- insrc:artifact PLAN-4070496962fd438d-s1 -->

# Plan: STORY-4070496962fd438d-s1

## Summary

**Epic:** `stop-security-review-from-executing-code`
**LLD run:** `wf-1796152239472-inbs5f`
**LLD effective hash:** `7461db362cfa...`

The work is already built and tested; this plan records what each of the six tasks now covers after code review. The launch boundary and the shared audit tool are tightened (t2), the Python export refuses pins whose source is not PyPI (t3), the collector reads the audited copy and reports unchecked packages as not verified while the project .npmrc registry lines join the content identity (t5), and the hostile and live tests prove it, including with user settings that make npm ask about less (t6).

## Contents

1. [Tasks](#1-tasks)
2. [Test-strategy coverage](#2-test-strategy-coverage)
3. [References](#3-references)

## 1. Tasks

| # | Task | Size | Status | Depends on | Tests | Derived from |
| :--- | :--- | :--- | :--- | :--- | :--- | :--- |
| 1 | **`t1`** Keep repository settings out of the reviewer session | S | approved r1 | — | unit: claudeReadOnlySessionArgs adds --setting-sources user for strict-read-analyze only, and the analyze server command is the daemon's Node path; unit: a strict session that fails on the new flag is not retried without it | [[c1]] [[c3]] [[c5]] |
| 2 | **`t2`** Tighten the shared audit tool for a reviewed repository | M | approved r1 | — | unit: auditArgv adds --disable-pip with --no-deps and the npm flags only when asked; unit: pkg_audit with reviewedRepo removes search-path entries inside the repository, including through a symbolic link, removes the listed variables and refuses a cwd inside the repository; unit: pkg_audit without reviewedRepo passes the same command, directory and environment as before; unit: reviewedRepoEnvironment passes on only listed variables, and none that reaches into the repository; unit: a program outside the repository that leads into it, or whose interpreter does, is not started; unit: with reviewedRepo, pkg_audit takes only the managers it can run safely, with a folder of their audit data | [[c1]] [[c3]] [[c5]] |
| 3 | **`t3`** Export only checked exact pins for Python | M | approved r1 | — | unit: a requirements file with a local path, address, index option, editable entry, range or marker exports only the exact pins and records the rest and the transitive-dependency note; unit: a poetry or Pipfile lock entry with a line break or path in its name or version adds no line; unit: a package source other than PyPI, in any form or included file, stops every pin being exported; unit: PyPI named as the index, and options that name no source, leave the pins; unit: a Pipfile.lock naming an index other than PyPI exports only the entries that say they came from PyPI | [[c1]] [[c2]] [[c3]] |
| 4 | **`t4`** Build the private audit folder with checked data | M | approved r1 | `t3` | unit: the npm audit folder holds only the reduced manifest, the lockfile and allowed registry lines, and is removed after success and after failure; unit: a project .npmrc with a variable, credentials, a section header or a symbolic link stops npm with a note that omits the value; unit: a lockfile with a path or address used as a package name is not audited; unit: an audit folder that would lie inside the repository starts nothing | [[c2]] [[c3]] |
| 5 | **`t5`** Run only supported managers from audit folders | L | approved r1 | `t2`, `t4` | unit: pnpm, yarn and go projects start no registry lookup and no audit, and each is named as not audited; unit: an uncovered npm manager starts no program and records no destination; unit: every launch for npm, python and cargo uses a folder outside the repository as working directory and the filtered environment; unit: no pin and missing lockfile cases are reported as not audited; unit: collectDependencyAdvisories: npm -- a local, linked, git or off-registry package is never clean; an alias is accounted for under the package it installs; unit: collectDependencyAdvisories: npm -- the older lockfile shape: an alias keeps the installed name, a git or file version is not clean; unit: collectDependencyAdvisories: cargo -- a local, git or other-registry crate is never clean, and a later table does not rename a package; unit: collectDependencyAdvisories: the inventory is read from the audited copy, not from the project lockfile; unit: collectDependencyAdvisories: npm -- the project .npmrc need not be a review target; its registry lines are part of the content identity and nothing else of it is | [[c1]] [[c2]] [[c3]] [[c5]] |
| 6 | **`t6`** Prove that nothing from the repository runs | M | approved r1 | `t1`, `t5` | integration: a hostile repository with yarn, pnpm, python shadow-package, local-path requirement and cargo settings leaves no marker file after the collection and no stand-in program is started inside it; integration: stand-in npm, pip-audit and cargo programs placed inside the repository and on the search path are never run; integration: the real-yarn reproduction from the issue: with a stand-in yarn on the search path, the collector does not start it; live: real npm audit from an audit folder against a local registry stand-in returns mapped results for a workspace lockfile and runs nothing from a hostile repository; live: real pip-audit with a repository pip package and a local-path requirement runs nothing; live: real pnpm and real current Yarn, when installed, are not started by the collector; live: real claude with the review's session arguments, a dummy key and an unreachable address runs no repository hook or apiKeyHelper, from settings.json and settings.local.json | [[c4]] [[c5]] |

### 1.1 TASK-4070496962fd438d-s1-t1 — Keep repository settings out of the reviewer session

In the claude read-only session arguments, add the user-only setting sources for the strict read-and-analyze policy, and start the analyze server with the daemon's own Node path. Update the tests that assert these arguments. Done first because it closes the route that needs no package manager.

**Acceptance checks:**
- Arguments for strict-read-analyze include --setting-sources user; arguments for write-sandboxed are unchanged
- The analyze server command in the strict configuration is the running process's Node executable path
- A session that fails on the new flag is not retried without it
- Tool allowlist and MCP restriction are unchanged

### 1.2 TASK-4070496962fd438d-s1-t2 — Tighten the shared audit tool for a reviewed repository

The shared tool and its launch boundary, in src/daemon/tools/reviewed-repo-env.ts and src/daemon/tools/builtins/pkg/index.ts: build the child environment for a reviewed repository from a list of names instead of copying it, locate the program and its interpreter outside the repository and start exactly that file, give pkg_audit the optional reviewed-repository input that accepts only supported managers and folders of audit data and refuses a working directory inside the repository, add the npm flags that make npm ask about every dependency, and make noDeps also disable pip. The collector's registry lookup uses the same program check, so its launch function in the collector is part of this task.

**Acceptance checks:**
- The child environment holds only listed variables whose values lie outside the reviewed repository; search-path entries that are relative or whose real path is inside the repository, including through a symbolic link, are removed; PYTHONSAFEPATH is set to 1; a variable whose value names the repository is dropped
- The program, and the interpreter of its '#!' line including one found through env, is refused when missing or when its real path is inside the repository, and exactly the file checked is started, for the audit and for the npm registry lookup
- A working directory inside the reviewed repository starts nothing and returns a tool failure; with a reviewed repository, only npm, pip, pipenv, poetry and cargo are accepted, a Python manager needs noDeps and a requirements.txt of exact pins in the working directory, npm and cargo take neither, and the working directory may hold only that audit's files
- npm gains --package-lock-only, --ignore-scripts, --include=prod, --include=dev, --include=optional, --include=peer, --offline=false, --audit=true and --workspaces=null only when the reviewed repository is given
- noDeps adds both --no-deps and --disable-pip
- Without the new input the command, directory and environment are unchanged, and the shell helper's defaults are unchanged

### 1.3 TASK-4070496962fd438d-s1-t3 — Export only checked exact pins for Python

Check every name and version written by the poetry and Pipfile export against the allowed forms, write into a caller-given output folder, and add the plain pip export that reads requirements.txt and its -r includes and keeps exact pins only. When requirements.txt, any file it includes or constrains with, or a Pipfile.lock names a package source other than PyPI, no pin is exported and the export carries a refusal reason that the audit folder builder returns. The one caller passes an output folder.

**Acceptance checks:**
- Every written line is an allowed name, ==, and an allowed exact version
- A name or version holding a line break, space, path or address writes no line and is recorded as unresolved
- Plain pip ranges, markers, addresses, local paths, options and editable entries are recorded as unresolved; extras, hashes and trailing comments on an exact pin are dropped
- The generated file is written only inside the given output folder
- A plain pip export always carries the note that transitive dependencies were not resolved, including when it refuses
- When any requirements, included or constraint file names a package source other than PyPI, in any spelling, no pin is exported, every pin is recorded as not audited and the refusal reason is returned; a PyPI index alone leaves the pins; a Pipfile.lock naming a non-PyPI source exports only entries that name a PyPI index

### 1.4 TASK-4070496962fd438d-s1-t4 — Build the private audit folder with checked data

Add the audit folder builder: an owner-only folder under the insrc home temporary area that is refused when it resolves inside the repository, holding the reduced npm manifest, a name- and path-checked lockfile and allowed registry lines, or the Python requirements export, or Cargo.lock alone, with removal that only logs on failure.

**Acceptance checks:**
- The npm folder holds only the reduced package.json, the checked package-lock.json and, when present, an .npmrc of literal registry lines; workspace member manifests are not copied
- A registry line with a variable, credentials or another scheme, a section header, or a non-regular or symbolic-link .npmrc refuses the folder with a reason that omits the value
- A lockfile with an absolute or parent path or an address used as a package name refuses the folder
- A missing package.json, package-lock.json or Cargo.lock, or a Python project with no exact pin, refuses the folder with a reason; a workspace member directory without its own lockfile is refused saying it has no package-lock.json
- A folder that would resolve inside the repository is refused; folders are owner-only and a failed removal only logs a warning

### 1.5 TASK-4070496962fd438d-s1-t5 — Run only supported managers from audit folders

The collector and the content identity. pnpm, yarn and go start nothing and are reported as not audited; npm, Python and cargo check coverage first, then build the audit folder, resolve the npm destination there, run pkg_audit there with the reviewed repository and remove the folder. Result mapping changes: the clean inventory is read from the audited copy of the lockfile, and local, linked, git, off-registry and no-version npm packages and crates not from crates.io are reported as not verified, never clean. The registry lines of a project .npmrc are bound into the content identity (src/workflow/security-review/npmrc-registry.ts and content-identity.ts) without making the file a review target.

**Acceptance checks:**
- No program is started for pnpm, yarn or go, covered or not, and each manager and directory is named in unavailableSources
- An uncovered manager starts no program and records no destination
- Every launch uses an audit folder outside the repository as working directory with the filtered environment, and pkg_audit still goes through the shared dispatcher with the bound connection execution
- Every manager that cannot be audited, including a missing program or a refused folder, has an unavailableSources entry, and no coordinate is reported clean for it
- The audit folder is removed after success and after failure
- Matches, match precedence and contentStable keep their meaning; the clean inventory is read from the audited copy, a package or crate that was not checked is listed as not verified and never clean, and an npm alias is accounted under the installed package
- A change to a registry-bearing line of the project .npmrc changes the content identity and makes contentStable false when it happens during an audit; a change to any other line does not; the file is not required among the review targets

### 1.6 TASK-4070496962fd438d-s1-t6 — Prove that nothing from the repository runs

Add integration tests that run the real collector and tool against a hostile repository with marker-writing settings and stand-in programs, and gated live tests for npm (10 and 11), pip-audit, pnpm, Yarn and claude, including user settings that would make npm ask about less or nothing. Update the existing live collector test for the new Python behaviour, and record the live runs in the evidence file.

**Acceptance checks:**
- The integration test fails if any marker is written or any stand-in program runs inside the repository
- The integration test is run once against the pre-Story code and the failures it reports there are recorded
- Live tests are gated by INSRC_LIVE_TESTS=1, skip when a program is missing, and contact only a local stand-in server
- The claude live test uses a dummy key and an unreachable address and covers settings.json and settings.local.json
- The npm live test sets offline, omit and workspaces settings in the user's configuration and requires the development dependency and the workspace member's dependency at the registry stand-in, and its runs are recorded in the evidence file

## 2. Test-strategy coverage

| LLD strategy item | Covered by |
| :--- | :--- |
| src/daemon/tools/builtins/pkg/__tests__/pkg-audit.test.ts: reviewedRepoEnvironment lists, findReviewedProgram provenance, protected-mode input contract, npm flags | `t2` |
| src/workflow/security-review/__tests__/collect-dependency-advisories.test.ts: inventory from the audited copy, not-verified npm and cargo entries, .npmrc registry binding in the identity | `t5` |
| src/workflow/security-review/__tests__/lockfile-export.test.ts: non-PyPI sources in every form, PyPI index kept, Pipfile.lock sources | `t3` |
| src/workflow/security-review/__tests__/content-identity.test.ts: existing identity behaviour unchanged | `t5` |
| src/workflow/security-review/__tests__/hostile-repository.test.ts | `t6` |
| src/workflow/security-review/__tests__/hostile-repository.live.test.ts | `t6` |
| src/workflow/security-review/__tests__/collect-dependency-advisories.live.test.ts | `t6` |

## 3. References

- **[[c1]]** `prior-artifact` `LLD-4070496962fd438d-s1 contract details`
- **[[c2]]** `prior-artifact` `LLD-4070496962fd438d-s1 data model changes`
- **[[c3]]** `prior-artifact` `LLD-4070496962fd438d-s1 error paths`
- **[[c4]]** `prior-artifact` `LLD-4070496962fd438d-s1 test strategy`
- **[[c5]]** `prior-artifact` `LLD-4070496962fd438d-s1 migration`
