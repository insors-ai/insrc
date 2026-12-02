<!-- insrc:artifact TESTS-4070496962fd438d-s1 -->

# Tests: 4070496962fd438d s1

What the build validation gate ran for each Task of this Story, and what each test case did. The gate runs the tests itself; a result here is never a builder's statement unless it says so. `not found` means no test of that title ran in that file.

**Totals:** 29 pass, 0 fail, 0 skipped, 0 not found; 4 reported by the builder and not run by the gate.

## t1

Run at 2026-12-02T05:59:54.239Z on commit `fe418fd0f`. Tests check: **passed**. 2 pass, 0 fail, 0 skipped, 0 not found; 0 reported by the builder and not run by the gate.

**unit: claudeReadOnlySessionArgs adds --setting-sources user for strict-read-analyze only, and the analyze server command is the daemon's Node path**

| Result | Test | File |
| :--- | :--- | :--- |
| pass | claudeReadOnlySessionArgs adds --setting-sources user for strict-read-analyze only, and the analyze server command is the daemon's Node path | `src/agent/providers/__tests__/cli-readonly-session.test.ts` |

**unit: a strict session that fails on the new flag is not retried without it**

| Result | Test | File |
| :--- | :--- | :--- |
| pass | a strict session that fails on the new flag is not retried without it | `src/agent/providers/__tests__/cli-readonly-session.test.ts` |

**Files run**

| File | Exit code | Titles | Time | Note |
| :--- | :--- | :--- | :--- | :--- |
| `src/agent/providers/__tests__/cli-readonly-session.test.ts` | 0 | 48 | 44.6 s |  |

## t2

Run at 2026-12-02T07:13:47.558Z on commit `09a637509`. Tests check: **passed**. 6 pass, 0 fail, 0 skipped, 0 not found; 0 reported by the builder and not run by the gate.

**unit: auditArgv adds --disable-pip with --no-deps and the npm flags only when asked**

| Result | Test | File |
| :--- | :--- | :--- |
| pass | auditArgv adds --disable-pip with --no-deps and the npm flags only when asked | `src/daemon/tools/builtins/pkg/__tests__/pkg-audit.test.ts` |

**unit: pkg_audit with reviewedRepo removes search-path entries inside the repository, including through a symbolic link, removes the listed variables and refuses a cwd inside the repository**

| Result | Test | File |
| :--- | :--- | :--- |
| pass | pkg_audit with reviewedRepo removes search-path entries inside the repository, including through a symbolic link, removes the listed variables and refuses a cwd inside the repository | `src/daemon/tools/builtins/pkg/__tests__/pkg-audit.test.ts` |

**unit: pkg_audit without reviewedRepo passes the same command, directory and environment as before**

| Result | Test | File |
| :--- | :--- | :--- |
| pass | pkg_audit without reviewedRepo passes the same command, directory and environment as before | `src/daemon/tools/builtins/pkg/__tests__/pkg-audit.test.ts` |

**unit: reviewedRepoEnvironment passes on only listed variables, and none that reaches into the repository**

| Result | Test | File |
| :--- | :--- | :--- |
| pass | reviewedRepoEnvironment passes on only listed variables, and none that reaches into the repository | `src/daemon/tools/builtins/pkg/__tests__/pkg-audit.test.ts` |

**unit: a program outside the repository that leads into it, or whose interpreter does, is not started**

| Result | Test | File |
| :--- | :--- | :--- |
| pass | a program outside the repository that leads into it, or whose interpreter does, is not started | `src/daemon/tools/builtins/pkg/__tests__/pkg-audit.test.ts` |

**unit: with reviewedRepo, pkg_audit takes only the managers it can run safely, with a folder of their audit data**

| Result | Test | File |
| :--- | :--- | :--- |
| pass | with reviewedRepo, pkg_audit takes only the managers it can run safely, with a folder of their audit data | `src/daemon/tools/builtins/pkg/__tests__/pkg-audit.test.ts` |

**Files run**

| File | Exit code | Titles | Time | Note |
| :--- | :--- | :--- | :--- | :--- |
| `src/daemon/tools/builtins/pkg/__tests__/pkg-audit.test.ts` | 0 | 22 | 0.3 s |  |

## t3

Run at 2026-12-02T09:20:23.556Z on commit `fff2a68c4`. Tests check: **passed**. 5 pass, 0 fail, 0 skipped, 0 not found; 0 reported by the builder and not run by the gate.

**unit: a requirements file with a local path, address, index option, editable entry, range or marker exports only the exact pins and records the rest and the transitive-dependency note**

| Result | Test | File |
| :--- | :--- | :--- |
| pass | a requirements file with a local path, address, index option, editable entry, range or marker exports only the exact pins and records the rest and the transitive-dependency note | `src/workflow/security-review/__tests__/lockfile-export.test.ts` |

**unit: a poetry or Pipfile lock entry with a line break or path in its name or version adds no line**

| Result | Test | File |
| :--- | :--- | :--- |
| pass | a poetry or Pipfile lock entry with a line break or path in its name or version adds no line | `src/workflow/security-review/__tests__/lockfile-export.test.ts` |

**unit: a package source other than PyPI, in any form or included file, stops every pin being exported**

| Result | Test | File |
| :--- | :--- | :--- |
| pass | a package source other than PyPI, in any form or included file, stops every pin being exported | `src/workflow/security-review/__tests__/lockfile-export.test.ts` |

**unit: PyPI named as the index, and options that name no source, leave the pins**

| Result | Test | File |
| :--- | :--- | :--- |
| pass | PyPI named as the index, and options that name no source, leave the pins | `src/workflow/security-review/__tests__/lockfile-export.test.ts` |

**unit: a Pipfile.lock naming an index other than PyPI exports only the entries that say they came from PyPI**

| Result | Test | File |
| :--- | :--- | :--- |
| pass | a Pipfile.lock naming an index other than PyPI exports only the entries that say they came from PyPI | `src/workflow/security-review/__tests__/lockfile-export.test.ts` |

**Files run**

| File | Exit code | Titles | Time | Note |
| :--- | :--- | :--- | :--- | :--- |
| `src/workflow/security-review/__tests__/lockfile-export.test.ts` | 0 | 20 | 0.3 s |  |

## t4

Run at 2026-12-02T08:42:11.666Z on commit `ce1476ee8`. Tests check: **passed**. 4 pass, 0 fail, 0 skipped, 0 not found; 0 reported by the builder and not run by the gate.

**unit: the npm audit folder holds only the reduced manifest, the lockfile and allowed registry lines, and is removed after success and after failure**

| Result | Test | File |
| :--- | :--- | :--- |
| pass | the npm audit folder holds only the reduced manifest, the lockfile and allowed registry lines, and is removed after success and after failure | `src/workflow/security-review/__tests__/audit-workspace.test.ts` |

**unit: a project .npmrc with a variable, credentials, a section header or a symbolic link stops npm with a note that omits the value**

| Result | Test | File |
| :--- | :--- | :--- |
| pass | a project .npmrc with a variable, credentials, a section header or a symbolic link stops npm with a note that omits the value | `src/workflow/security-review/__tests__/audit-workspace.test.ts` |

**unit: a lockfile with a path or address used as a package name is not audited**

| Result | Test | File |
| :--- | :--- | :--- |
| pass | a lockfile with a path or address used as a package name is not audited | `src/workflow/security-review/__tests__/audit-workspace.test.ts` |

**unit: an audit folder that would lie inside the repository starts nothing**

| Result | Test | File |
| :--- | :--- | :--- |
| pass | an audit folder that would lie inside the repository starts nothing | `src/workflow/security-review/__tests__/audit-workspace.test.ts` |

**Files run**

| File | Exit code | Titles | Time | Note |
| :--- | :--- | :--- | :--- | :--- |
| `src/workflow/security-review/__tests__/audit-workspace.test.ts` | 0 | 7 | 0.4 s |  |

## t5

Run at 2026-12-02T09:23:33.834Z on commit `eaf14e961`. Tests check: **passed**. 9 pass, 0 fail, 0 skipped, 0 not found; 0 reported by the builder and not run by the gate.

**unit: pnpm, yarn and go projects start no registry lookup and no audit, and each is named as not audited**

| Result | Test | File |
| :--- | :--- | :--- |
| pass | pnpm, yarn and go projects start no registry lookup and no audit, and each is named as not audited | `src/workflow/security-review/__tests__/collect-dependency-advisories.test.ts` |

**unit: an uncovered npm manager starts no program and records no destination**

| Result | Test | File |
| :--- | :--- | :--- |
| pass | an uncovered npm manager starts no program and records no destination | `src/workflow/security-review/__tests__/collect-dependency-advisories.test.ts` |

**unit: every launch for npm, python and cargo uses a folder outside the repository as working directory and the filtered environment**

| Result | Test | File |
| :--- | :--- | :--- |
| pass | every launch for npm, python and cargo uses a folder outside the repository as working directory and the filtered environment | `src/workflow/security-review/__tests__/collect-dependency-advisories.test.ts` |

**unit: no pin and missing lockfile cases are reported as not audited**

| Result | Test | File |
| :--- | :--- | :--- |
| pass | no pin and missing lockfile cases are reported as not audited | `src/workflow/security-review/__tests__/collect-dependency-advisories.test.ts` |

**unit: collectDependencyAdvisories: npm -- a local, linked, git or off-registry package is never clean; an alias is accounted for under the package it installs**

| Result | Test | File |
| :--- | :--- | :--- |
| pass | collectDependencyAdvisories: npm -- a local, linked, git or off-registry package is never clean; an alias is accounted for under the package it installs | `src/workflow/security-review/__tests__/collect-dependency-advisories.test.ts` |

**unit: collectDependencyAdvisories: npm -- the older lockfile shape: an alias keeps the installed name, a git or file version is not clean**

| Result | Test | File |
| :--- | :--- | :--- |
| pass | collectDependencyAdvisories: npm -- the older lockfile shape: an alias keeps the installed name, a git or file version is not clean | `src/workflow/security-review/__tests__/collect-dependency-advisories.test.ts` |

**unit: collectDependencyAdvisories: cargo -- a local, git or other-registry crate is never clean, and a later table does not rename a package**

| Result | Test | File |
| :--- | :--- | :--- |
| pass | collectDependencyAdvisories: cargo -- a local, git or other-registry crate is never clean, and a later table does not rename a package | `src/workflow/security-review/__tests__/collect-dependency-advisories.test.ts` |

**unit: collectDependencyAdvisories: the inventory is read from the audited copy, not from the project lockfile**

| Result | Test | File |
| :--- | :--- | :--- |
| pass | collectDependencyAdvisories: the inventory is read from the audited copy, not from the project lockfile | `src/workflow/security-review/__tests__/collect-dependency-advisories.test.ts` |

**unit: collectDependencyAdvisories: npm -- the project .npmrc need not be a review target; its registry lines are part of the content identity and nothing else of it is**

| Result | Test | File |
| :--- | :--- | :--- |
| pass | collectDependencyAdvisories: npm -- the project .npmrc need not be a review target; its registry lines are part of the content identity and nothing else of it is | `src/workflow/security-review/__tests__/collect-dependency-advisories.test.ts` |

**Files run**

| File | Exit code | Titles | Time | Note |
| :--- | :--- | :--- | :--- | :--- |
| `src/workflow/security-review/__tests__/collect-dependency-advisories.test.ts` | 0 | 57 | 2.6 s |  |

## t6

Run at 2026-12-02T07:31:07.735Z on commit `5c53a9bfb`. Tests check: **passed**. 3 pass, 0 fail, 0 skipped, 0 not found; 4 reported by the builder and not run by the gate.

**integration: a hostile repository with yarn, pnpm, python shadow-package, local-path requirement and cargo settings leaves no marker file after the collection and no stand-in program is started inside it**

| Result | Test | File |
| :--- | :--- | :--- |
| pass | a hostile repository with yarn, pnpm, python shadow-package, local-path requirement and cargo settings leaves no marker file after the collection and no stand-in program is started inside it | `src/workflow/security-review/__tests__/hostile-repository.test.ts` |

**integration: stand-in npm, pip-audit and cargo programs placed inside the repository and on the search path are never run**

| Result | Test | File |
| :--- | :--- | :--- |
| pass | stand-in npm, pip-audit and cargo programs placed inside the repository and on the search path are never run | `src/workflow/security-review/__tests__/hostile-repository.test.ts` |

**integration: the real-yarn reproduction from the issue: with a stand-in yarn on the search path, the collector does not start it**

| Result | Test | File |
| :--- | :--- | :--- |
| pass | the real-yarn reproduction from the issue: with a stand-in yarn on the search path, the collector does not start it | `src/workflow/security-review/__tests__/hostile-repository.test.ts` |

**live: real npm audit from an audit folder against a local registry stand-in returns mapped results for a workspace lockfile and runs nothing from a hostile repository**

Reported by the builder, not run by the gate: **pass**. Evidence: docs/standalone/stop-security-review-from-executing-code-E2026120140704969/S001/evidence/live-tests.md (Re-run after the second code review's fixes: commit a7d4c42c5, npm 11.19.0, INSRC_LIVE_TESTS=1; npm 10.9.4 and 11.21.3 passed in the earlier re-run)

**live: real pip-audit with a repository pip package and a local-path requirement runs nothing**

Reported by the builder, not run by the gate: **pass**. Evidence: docs/standalone/stop-security-review-from-executing-code-E2026120140704969/S001/evidence/live-tests.md (Re-run after the second code review's fixes: commit a7d4c42c5, pip-audit 2.10.1)

**live: real pnpm and real current Yarn, when installed, are not started by the collector**

Reported by the builder, not run by the gate: **pass**. Evidence: docs/standalone/stop-security-review-from-executing-code-E2026120140704969/S001/evidence/live-tests.md (passed in 'Re-run after the gate rounds of the revised plan': pnpm 12.25.1, Yarn 4.19.0. NOT re-run after the second review's fixes: neither is installed on this machine now, so the test skipped; the collector returns before any launch for these managers and the fixes did not touch that path)

**live: real claude with the review's session arguments, a dummy key and an unreachable address runs no repository hook or apiKeyHelper, from settings.json and settings.local.json**

Reported by the builder, not run by the gate: **pass**. Evidence: docs/standalone/stop-security-review-from-executing-code-E2026120140704969/S001/evidence/live-tests.md (Re-run after the second code review's fixes: commit a7d4c42c5, Claude Code 2.1.333)

**Files run**

| File | Exit code | Titles | Time | Note |
| :--- | :--- | :--- | :--- | :--- |
| `src/workflow/security-review/__tests__/hostile-repository.test.ts` | 0 | 3 | 0.8 s |  |

## s1

Run at 2026-12-02T06:20:34.809Z on commit `d5da47413`. Tests check: **failed**. 0 pass, 0 fail, 0 skipped, 0 not found; 0 reported by the builder and not run by the gate.

the LLD names no test file

**unit: src/daemon/tools/builtins/pkg/__tests__/pkg-audit.test.ts: reviewedRepoEnvironment lists, findReviewedProgram provenance, protected-mode input contract, npm flags**

Not mapped: no test case was named for this test, and nothing was run for it.

**unit: src/workflow/security-review/__tests__/collect-dependency-advisories.test.ts: inventory from the audited copy, not-verified npm and cargo entries, .npmrc registry binding in the identity**

Not mapped: no test case was named for this test, and nothing was run for it.

**unit: src/workflow/security-review/__tests__/lockfile-export.test.ts: non-PyPI sources in every form, PyPI index kept, Pipfile.lock sources**

Not mapped: no test case was named for this test, and nothing was run for it.

**unit: src/workflow/security-review/__tests__/content-identity.test.ts: existing identity behaviour unchanged**

Not mapped: no test case was named for this test, and nothing was run for it.

**integration: src/workflow/security-review/__tests__/hostile-repository.test.ts**

Not mapped: no test case was named for this test, and nothing was run for it.

**live: src/workflow/security-review/__tests__/hostile-repository.live.test.ts**

Not mapped: no test case was named for this test, and nothing was run for it.

**live: src/workflow/security-review/__tests__/collect-dependency-advisories.live.test.ts**

Not mapped: no test case was named for this test, and nothing was run for it.
