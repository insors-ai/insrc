<!-- insrc:artifact PLAN-4070496962fd438d-s1 -->

# Plan: STORY-4070496962fd438d-s1

## Summary

**Epic:** `stop-security-review-from-executing-code`
**LLD run:** `wf-1796134569014-eaevr1`
**LLD effective hash:** `7408f0383b47...`

The build closes the route through the reviewer session first, as a small separate change. It then adds the safety pieces one at a time (a tighter audit tool, a checked Python export and a private audit folder) and switches the dependency collector onto them in one step. It ends with tests that fail if any program or setting supplied by a reviewed repository runs.

## Contents

1. [Tasks](#1-tasks)
2. [Test-strategy coverage](#2-test-strategy-coverage)
3. [References](#3-references)

## 1. Tasks

| # | Task | Size | Status | Depends on | Tests | Derived from |
| :--- | :--- | :--- | :--- | :--- | :--- | :--- |
| 1 | **`t1`** Keep repository settings out of the reviewer session | S | — | — | unit: claudeReadOnlySessionArgs adds --setting-sources user for strict-read-analyze only, and the analyze server command is the daemon's Node path; unit: a strict session that fails on the new flag is not retried without it | [[c1]] [[c3]] [[c5]] |
| 2 | **`t2`** Tighten the shared audit tool for a reviewed repository | M | — | — | unit: auditArgv adds --disable-pip with --no-deps and the npm flags only when asked; unit: pkg_audit with reviewedRepo removes search-path entries inside the repository, including through a symbolic link, removes the listed variables and refuses a cwd inside the repository; unit: pkg_audit without reviewedRepo passes the same command, directory and environment as before | [[c1]] [[c3]] [[c5]] |
| 3 | **`t3`** Export only checked exact pins for Python | M | — | — | unit: a requirements file with a local path, address, index option, editable entry, range or marker exports only the exact pins and records the rest and the transitive-dependency note; unit: a poetry or Pipfile lock entry with a line break or path in its name or version adds no line | [[c1]] [[c2]] [[c3]] |
| 4 | **`t4`** Build the private audit folder with checked data | M | — | `t3` | unit: the npm audit folder holds only the reduced manifest, the lockfile and allowed registry lines, and is removed after success and after failure; unit: a project .npmrc with a variable, credentials, a section header or a symbolic link stops npm with a note that omits the value; unit: a lockfile with a path or address used as a package name is not audited; unit: an audit folder that would lie inside the repository starts nothing | [[c2]] [[c3]] |
| 5 | **`t5`** Run only supported managers from audit folders | L | — | `t2`, `t4` | unit: pnpm, yarn and go projects start no registry lookup and no audit, and each is named as not audited; unit: an uncovered npm manager starts no program and records no destination; unit: every launch for npm, python and cargo uses a folder outside the repository as working directory and the filtered environment; unit: no pin and missing lockfile cases are reported as not audited | [[c1]] [[c2]] [[c3]] [[c5]] |
| 6 | **`t6`** Prove that nothing from the repository runs | M | — | `t1`, `t5` | integration: a hostile repository with yarn, pnpm, python shadow-package, local-path requirement and cargo settings leaves no marker file after the collection and no stand-in program is started inside it; integration: stand-in npm, pip-audit and cargo programs placed inside the repository and on the search path are never run; integration: the real-yarn reproduction from the issue: with a stand-in yarn on the search path, the collector does not start it; live: real npm audit from an audit folder against a local registry stand-in returns mapped results for a workspace lockfile and runs nothing from a hostile repository; live: real pip-audit with a repository pip package and a local-path requirement runs nothing; live: real pnpm and real current Yarn, when installed, are not started by the collector; live: real claude with the review's session arguments, a dummy key and an unreachable address runs no repository hook or apiKeyHelper, from settings.json and settings.local.json | [[c4]] [[c5]] |

### 1.1 TASK-4070496962fd438d-s1-t1 — Keep repository settings out of the reviewer session

In the claude read-only session arguments, add the user-only setting sources for the strict read-and-analyze policy, and start the analyze server with the daemon's own Node path. Update the tests that assert these arguments. Done first because it closes the route that needs no package manager.

**Acceptance checks:**
- Arguments for strict-read-analyze include --setting-sources user; arguments for write-sandboxed are unchanged
- The analyze server command in the strict configuration is the running process's Node executable path
- A session that fails on the new flag is not retried without it
- Tool allowlist and MCP restriction are unchanged

### 1.2 TASK-4070496962fd438d-s1-t2 — Tighten the shared audit tool for a reviewed repository

Add one shared function that builds the child environment excluding a reviewed repository (search path filtering, removed variables, safe-path variable). Give pkg_audit the optional reviewed-repository input that uses it, refuses a working directory inside the repository and adds the npm lockfile-only and ignore-scripts flags. Make noDeps also disable pip.

**Acceptance checks:**
- Relative search-path entries and entries whose real path is inside the reviewed repository, including through a symbolic link, are removed; PYTHONPATH, PYTHONHOME, NODE_PATH, NODE_OPTIONS and VIRTUAL_ENV are removed; PYTHONSAFEPATH is set to 1
- A working directory inside the reviewed repository starts nothing and returns a tool failure
- npm gains --package-lock-only and --ignore-scripts only when the reviewed repository is given
- noDeps adds both --no-deps and --disable-pip
- Without the new input the command, directory and environment are unchanged, and the shell helper's defaults are unchanged

### 1.3 TASK-4070496962fd438d-s1-t3 — Export only checked exact pins for Python

Check every name and version written by the poetry and Pipfile export against the allowed forms, write into a caller-given output folder, and add the plain pip export that reads requirements.txt and its -r includes and keeps exact pins only. Update the one caller to pass an output folder.

**Acceptance checks:**
- Every written line is an allowed name, ==, and an allowed exact version
- A name or version holding a line break, space, path or address writes no line and is recorded as unresolved
- Plain pip ranges, markers, addresses, local paths, options and editable entries are recorded as unresolved; extras, hashes and trailing comments on an exact pin are dropped
- The generated file is written only inside the given output folder
- A plain pip export always carries the note that transitive dependencies were not resolved

### 1.4 TASK-4070496962fd438d-s1-t4 — Build the private audit folder with checked data

Add the audit folder builder: an owner-only folder under the insrc home temporary area that is refused when it resolves inside the repository, holding the reduced npm manifest, a name- and path-checked lockfile and allowed registry lines, or the Python requirements export, or Cargo.lock alone, with removal that only logs on failure.

**Acceptance checks:**
- The npm folder holds only the reduced package.json, the checked package-lock.json and, when present, an .npmrc of literal registry lines; workspace member manifests are not copied
- A registry line with a variable, credentials or another scheme, a section header, or a non-regular or symbolic-link .npmrc refuses the folder with a reason that omits the value
- A lockfile with an absolute or parent path or an address used as a package name refuses the folder
- A missing package.json, package-lock.json or Cargo.lock, or a Python project with no exact pin, refuses the folder with a reason; a workspace member directory without its own lockfile is refused saying it has no package-lock.json
- A folder that would resolve inside the repository is refused; folders are owner-only and a failed removal only logs a warning

### 1.5 TASK-4070496962fd438d-s1-t5 — Run only supported managers from audit folders

Change the collector so pnpm, yarn and go start nothing and are reported as not audited; npm, Python and cargo check coverage first, then build the audit folder, resolve the npm destination there with the filtered environment, run pkg_audit there with the reviewed repository, map results as today and remove the folder. Update the Python mode value and the existing collector tests.

**Acceptance checks:**
- No program is started for pnpm, yarn or go, covered or not, and each manager and directory is named in unavailableSources
- An uncovered manager starts no program and records no destination
- Every launch uses an audit folder outside the repository as working directory with the filtered environment, and pkg_audit still goes through the shared dispatcher with the bound connection execution
- Every manager that cannot be audited, including a missing program or a refused folder, has an unavailableSources entry, and no coordinate is reported clean for it
- The audit folder is removed after success and after failure
- Result mapping, match precedence and contentStable behave as before

### 1.6 TASK-4070496962fd438d-s1-t6 — Prove that nothing from the repository runs

Add integration tests that run the real collector and tool against a hostile repository with marker-writing settings and stand-in programs, and gated live tests for npm, pip-audit, pnpm, Yarn and claude. Update the existing live collector test for the new Python behaviour.

**Acceptance checks:**
- The integration test fails if any marker is written or any stand-in program runs inside the repository
- The integration test is run once against the pre-Story code and the failures it reports there are recorded
- Live tests are gated by INSRC_LIVE_TESTS=1, skip when a program is missing, and contact only a local stand-in server
- The claude live test uses a dummy key and an unreachable address and covers settings.json and settings.local.json

## 2. Test-strategy coverage

| LLD strategy item | Covered by |
| :--- | :--- |
| pnpm, yarn and go projects start no registry lookup and no audit, and each is named as not audited | `t5` |
| an uncovered npm manager starts no program and records no destination | `t5` |
| every launch for npm, python and cargo uses a folder outside the repository as working directory and the filtered environment | `t5` |
| the npm audit folder holds only the reduced manifest, the lockfile and allowed registry lines, and is removed after success and after failure | `t4` |
| a project .npmrc with a variable, credentials, a section header or a symbolic link stops npm with a note that omits the value | `t4` |
| a lockfile with a path or address used as a package name is not audited | `t4` |
| a requirements file with a local path, address, index option, editable entry, range or marker exports only the exact pins and records the rest and the transitive-dependency note | `t3` |
| a poetry or Pipfile lock entry with a line break or path in its name or version adds no line | `t3` |
| no pin and missing lockfile cases are reported as not audited | `t5` |
| an audit folder that would lie inside the repository starts nothing | `t4` |
| auditArgv adds --disable-pip with --no-deps and the npm flags only when asked | `t2` |
| pkg_audit with reviewedRepo removes search-path entries inside the repository, including through a symbolic link, removes the listed variables and refuses a cwd inside the repository | `t2` |
| claudeReadOnlySessionArgs adds --setting-sources user for strict-read-analyze only, and the analyze server command is the daemon's Node path | `t1` |
| a hostile repository with yarn, pnpm, python shadow-package, local-path requirement and cargo settings leaves no marker file after the collection and no stand-in program is started inside it | `t6` |
| stand-in npm, pip-audit and cargo programs placed inside the repository and on the search path are never run | `t6` |
| the real-yarn reproduction from the issue: with a stand-in yarn on the search path, the collector does not start it | `t6` |
| real npm audit from an audit folder against a local registry stand-in returns mapped results for a workspace lockfile and runs nothing from a hostile repository | `t6` |
| real pip-audit with a repository pip package and a local-path requirement runs nothing | `t6` |
| real pnpm and real current Yarn, when installed, are not started by the collector | `t6` |
| real claude with the review's session arguments, a dummy key and an unreachable address runs no repository hook or apiKeyHelper, from settings.json and settings.local.json | `t6` |

## 3. References

- **[[c1]]** `prior-artifact` `LLD s1 contract details`
- **[[c2]]** `prior-artifact` `LLD s1 data model changes (AuditWorkspace, PerManagerModeEntry, SecurityAdvisoryEvidence)`
- **[[c3]]** `prior-artifact` `LLD s1 error paths, edge cases and invariants`
- **[[c4]]** `prior-artifact` `LLD s1 test strategy`
- **[[c5]]** `prior-artifact` `LLD s1 migration steps and backward compatibility`
