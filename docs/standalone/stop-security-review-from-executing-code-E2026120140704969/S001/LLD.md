<!-- insrc:artifact LLD-4070496962fd438d-s1 -->

# LLD: STORY-4070496962fd438d-s1 — Stop the security review from executing code in the reviewed repository Revision of the approved LLD after code review round 1 (/tmp/.insrc/review-packet-4070496962fd438d-s1.md section 5a). All changes below are built and tested (commits 4ca796c1e to efab532ea). (1) The audit environment is built from a list of names, and the program and its interpreter are checked to lie outside the repository. (2) pkg_audit with reviewedRepo takes only supported managers and folders of audit data. (3) npm is told to ask about every dependency. (4) Result mapping changes: the inventory comes from the audited copy and unchecked packages are not verified, never clean. (5) The project .npmrc is not a review target; its registry lines are part of the content identity. (6) No Python pin is exported when a file names a source other than PyPI.

## Summary

**Epic:** `stop-security-review-from-executing-code`
**HLD base run:** `wf-1796152239472-inbs5f`
**HLD effective hash:** `7461db362cfa...`

After code review the dependency audit of a reviewed repository is stricter and more honest. The audit program runs on an environment built from a list and is checked to lie outside the repository. npm is made to ask about every dependency whatever the user's settings say, and a package that was not actually checked (local, linked, git, off-registry, or a crate not from crates.io) is reported as not verified, never as clean. A project .npmrc is not a review target; its registry lines are part of the content identity. Python pins from a source other than PyPI are not looked up.

## Contents

1. [HLD context](#1-hld-context)
2. [Contract details](#2-contract-details)
3. [Data model changes](#3-data-model-changes)
4. [Error paths](#4-error-paths)
5. [Test strategy](#5-test-strategy)
6. [Migration](#6-migration)
7. [Alternatives considered](#7-alternatives-considered)
8. [References](#8-references)
9. [Open questions](#9-open-questions)

## 1. HLD context

**Framework:** Standalone feature — no parent HLD. Design directly against the repo, grounded on the s1 analyze passes. There are no HLD shared contracts to honour.
**Rollout phase:** standalone

## 2. Contract details

**Surface level:** internal-shared

### 2.1 `reviewedRepoEnvironment`

```typescript
reviewedRepoEnvironment(reviewedRepo: string, parent?: NodeJS.ProcessEnv): NodeJS.ProcessEnv
```

**Parameters:**
- `reviewedRepo: string` — Repository whose content must not decide what runs
- `parent: NodeJS.ProcessEnv` _(optional)_ — Environment to take listed variables from; defaults to the daemon's own

**Returns:** `NodeJS.ProcessEnv` — A new environment holding only listed variables whose values lie outside the repository, plus PYTHONSAFEPATH=1

**Preconditions:**
- reviewedRepo is an absolute path

**Postconditions:**
- No search-path entry is relative or inside the repository
- No variable outside the list is present

### 2.2 `findReviewedProgram`

```typescript
findReviewedProgram(name: string, reviewedRepo: string, env: NodeJS.ProcessEnv): ProgramLookup
```

**Parameters:**
- `name: string` — Program to start
- `reviewedRepo: string` — Repository the program must not lead into
- `env: NodeJS.ProcessEnv` — Environment whose search path is used

**Returns:** `ProgramLookup` — ok with the absolute path to start, or not ok with a reason

**Errors:**
- `refused` when The program, or the interpreter of its '#!' line (including one found through env), is missing or its real path is inside the repository

**Postconditions:**
- The caller starts exactly the returned path

### 2.3 `isInsideRepo`

```typescript
isInsideRepo(path: string, repoPath: string): boolean
```

**Parameters:**
- `path: string` — Path to test
- `repoPath: string` — Repository root

**Returns:** `boolean` — True when the path or any parent of it resolves into the repository

### 2.4 `pkgAuditTool`

```typescript
pkgAuditTool.execute(input: ToolInput): Promise<ToolResult>
```

**Parameters:**
- `input.reviewedRepo: string` _(optional)_ — Absolute path of the reviewed repository; selects the protected mode
- `input.manager: string` _(optional)_ — In protected mode must be npm, pip, pipenv, poetry or cargo
- `input.cwd: string` _(optional)_ — Audit folder; in protected mode must be outside the repository and hold only that audit's files

**Returns:** `ToolResult` — Audit output, or a failure that says nothing was started

**Errors:**
- `refused` when Unsupported manager, cwd inside the repository or holding other files, a Python manager without noDeps and a requirements.txt of exact pins in cwd, requirementsPath or noDeps given to npm or cargo, program not found outside the repository

**Postconditions:**
- npm runs with --package-lock-only --ignore-scripts --include=prod --include=dev --include=optional --include=peer --offline=false --audit=true --workspaces=null
- Without reviewedRepo the command, directory and environment are unchanged

### 2.5 `buildAuditWorkspace`

```typescript
buildAuditWorkspace(repoPath: string, manager: AuditableManager, manifestDir: string, parentDir?: string): AuditWorkspaceResult
```

**Parameters:**
- `repoPath: string` — Reviewed repository
- `manager: AuditableManager` — npm, pip, pipenv, poetry or cargo
- `manifestDir: string` — Directory of the manager's project
- `parentDir: string` _(optional)_ — Where the folder is created; never inside the repository

**Returns:** `AuditWorkspaceResult` — A folder of checked data, or a refusal with a reason; a Python refusal carries the export's reason, such as a non-PyPI source

### 2.6 `generatePipRequirementsExport`

```typescript
generatePipRequirementsExport(manifestDir: string, outDir: string): LockfileExportResult
```

**Parameters:**
- `manifestDir: string` — Folder of requirements.txt
- `outDir: string` — Audit folder to write to

**Returns:** `LockfileExportResult` — Exact pins; with a refusal reason and no pins when requirements, an included or constraint file name a source other than PyPI

**Postconditions:**
- The transitive-dependency note is always recorded
- Every pin is recorded as not audited when its source is not established as PyPI

### 2.7 `collectDependencyAdvisories`

```typescript
collectDependencyAdvisories(repoPath: string, targets: ReviewTargets): Promise<SecurityAdvisoryEvidence>
```

**Parameters:**
- `repoPath: string` — Reviewed repository
- `targets: ReviewTargets` — Review targets that decide which managers are covered

**Returns:** `SecurityAdvisoryEvidence` — Matches, queried (clean) coordinates and gaps

**Postconditions:**
- The clean inventory is read from the audited copy
- A local, linked, git, off-registry or no-version npm package and a crate not from crates.io is listed as not verified and never clean
- Matches, match > clean > unresolved precedence and contentStable keep their earlier meaning

### 2.8 `computeContentIdentity`

```typescript
computeContentIdentity(repoPath: string, targets: ReviewTargets): Promise<string>
```

**Parameters:**
- `repoPath: string` — Reviewed repository
- `targets: ReviewTargets` — Files whose bytes are hashed

**Returns:** `string` — Digest of HEAD, the target bytes and the registry-bearing lines of the project .npmrc beside each npm manifest or lockfile among the targets

**Postconditions:**
- A change to a registry-bearing .npmrc line changes the digest; a change to any other line does not
- The .npmrc is not required among the targets

## 3. Data model changes

### 3.1 `LockfileExportResult` — field-add

Optional refusal: why nothing was exported although the file pins versions.

**Call sites:**
- `src/workflow/security-review/lockfile-export.ts`
- `src/workflow/security-review/audit-workspace.ts`

### 3.2 `npmrcRegistryBinding` — new

New module src/workflow/security-review/npmrc-registry.ts: a function npmrcRegistryBinding(dir) returning the registry-bearing lines of the project .npmrc (registry settings, section headers, quoted names), a word for a file that is not an ordinary readable file, or undefined; used by computeContentIdentity.

**Call sites:**
- `src/workflow/security-review/content-identity.ts`

## 4. Error paths

**Error cases**

- **The audit program, or the interpreter of its '#!' line, is missing from the filtered search path or leads into the reviewed repository** (recoverable)
  - Detection: findReviewedProgram resolves each by real path and tests it with isInsideRepo
  - Response: Nothing is started; pkg_audit fails with a message that names the program; the collector records the manager in unavailableSources
  - User impact: That manager is reported not audited; no coordinate is reported clean
- **pkg_audit is asked for protected mode with an unsupported manager, a Python manager without noDeps and requirements.txt in cwd, requirementsPath or noDeps for npm or cargo, or a cwd holding other files or an unreadable cwd** (recoverable)
  - Detection: reviewedAuditRefusal reads the input and lists cwd before any launch
  - Response: A failure that says nothing was started
  - User impact: None for the collector, whose folders always match; a direct caller gets an explicit refusal
- **npm's output omits packages because of a user setting** (recoverable)
  - Detection: Not detectable from the output, so prevented: the flags --include=prod/dev/optional/peer --offline=false --audit=true --workspaces=null are on the command line
  - Response: npm asks about every locked dependency
  - User impact: None
- **A lockfile entry is local, linked, git, off-registry, has no version, or a crate does not come from crates.io** (recoverable)
  - Detection: readNpmLockfileInventory and the cargo inventory classify each entry from the audited copy
  - Response: The entry is listed as not verified in unresolvedDependencies and is never a clean coordinate
  - User impact: More not-verified packages than before
- **Requirements, an included or constraint file, or a URL include name a package source other than PyPI** (recoverable)
  - Detection: foreignSourceNotes scans every file reachable by -r and -c, in both line readings, for index, find-links and no-index options
  - Response: No pin is exported; each pin and the source note are recorded; the export carries a refusal reason that the folder builder returns
  - User impact: A Python project with a private index is reported not audited
- **A registry line of the project .npmrc changes while an audit runs** (recoverable)
  - Detection: computeContentIdentity run before and after the audit differs
  - Response: contentStable is false
  - User impact: The result is not accepted as stable

**Edge cases**

| Input | Expected |
| :--- | :--- |
| Variable whose value names the repository, such as HOME inside it or a proxy address containing the repository path | The variable is dropped |
| An npm alias in the lockfile (name field or npm: version) | Accounted under the installed package's name |
| A requirements file whose only index option names https://pypi.org/simple | Pins are exported as before |
| A project .npmrc holding only a credential for a host | It does not change the content identity and is not required among the targets |
| A Cargo.lock holding a multi-line string, or a [[patch.unused]] table after the packages | No crate is reported clean for the first; the second does not rename a package |
| A Pipfile.lock naming a non-PyPI source in _meta.sources | Only entries whose index names a PyPI source are exported |

**Invariants to preserve**

- pkg_audit without reviewedRepo keeps its command, directory and environment [[c1]]
- Matches, match > clean > unresolved precedence and contentStable keep their meaning [[c1]]
- A manager that was not audited is never reported clean and has an unavailableSources entry [[c1]]
- No note repeats an address, credential or .npmrc value [[c1]]

## 5. Test strategy

**Test framework:** `node:test run through tsx (npx tsx --test), as in the existing tests of the area`

**Test levels**

- **unit** — Boundary, contract, mapping, identity and export behaviour with stand-in programs and temporary folders
  - Subjects: `src/daemon/tools/builtins/pkg/__tests__/pkg-audit.test.ts: reviewedRepoEnvironment lists, findReviewedProgram provenance, protected-mode input contract, npm flags`, `src/workflow/security-review/__tests__/collect-dependency-advisories.test.ts: inventory from the audited copy, not-verified npm and cargo entries, .npmrc registry binding in the identity`, `src/workflow/security-review/__tests__/lockfile-export.test.ts: non-PyPI sources in every form, PyPI index kept, Pipfile.lock sources`, `src/workflow/security-review/__tests__/content-identity.test.ts: existing identity behaviour unchanged`
  - Fixtures: `temporary repository and tool folders`, `stand-in npm, pip-audit and cargo executables`
- **integration** — The collector against a hostile repository leaves no marker
  - Subjects: `src/workflow/security-review/__tests__/hostile-repository.test.ts`
- **live** — Real npm 10 and 11, pip-audit, pnpm, Yarn and claude against a local registry stand-in and a hostile repository, with user settings that would make npm ask about less or nothing
  - Subjects: `src/workflow/security-review/__tests__/hostile-repository.live.test.ts`, `src/workflow/security-review/__tests__/collect-dependency-advisories.live.test.ts`
  - Fixtures: `INSRC_LIVE_TESTS=1`, `npm, pip-audit, pnpm, yarn, claude installed`

**Acceptance mapping**

| Criterion | Proving tests |
| :--- | :--- |
| `ac1` | `pkg-audit.test.ts: reviewedRepoEnvironment passes on only listed variables, and none that reaches into the repository`, `pkg-audit.test.ts: a program outside the repository that leads into it, or whose interpreter does, is not started` |
| `ac2` | `pkg-audit.test.ts: with reviewedRepo, pkg_audit takes only the managers it can run safely, with a folder of their audit data` |
| `ac3` | `pkg-audit.test.ts: auditArgv adds --disable-pip with --no-deps and the npm flags only when asked`, `hostile-repository.live.test.ts: real npm audit from an audit folder against a local registry stand-in (npm 10 and 11)` |
| `ac4` | `collect-dependency-advisories.test.ts: npm -- a local, linked, git or off-registry package is never clean`, `collect-dependency-advisories.test.ts: cargo -- a local, git or other-registry crate is never clean`, `collect-dependency-advisories.test.ts: the inventory is read from the audited copy, not from the project lockfile` |
| `ac5` | `collect-dependency-advisories.test.ts: npm -- the project .npmrc need not be a review target; its registry lines are part of the content identity and nothing else of it is` |
| `ac6` | `lockfile-export.test.ts: a package source other than PyPI, in any form or included file, stops every pin being exported`, `lockfile-export.test.ts: a Pipfile.lock naming an index other than PyPI exports only the entries that say they came from PyPI` |

## 6. Migration

**State before:** After the first build of this Story (commit 5037d87c4): the audit environment drops a short list of variables and passes everything else on; the program is found by name on the filtered search path without checking where it leads; pkg_audit accepts any manager and requirements path in protected mode; npm leaves dependency-type selection to the user's settings; the clean inventory is read from the project lockfile after the audit and counts every locked package as clean; a Python pin from a private index is exported as a bare name and version; the project .npmrc is not part of the content identity (analyze bundle c1 and direct reading of the files at that commit).

**State after:** The audit environment is built from a list; the program and its interpreter are checked to lie outside the repository and that exact file is started; protected-mode pkg_audit accepts only supported managers and folders of audit data; npm asks about every dependency; the inventory comes from the audited copy and packages that were not checked are not verified rather than clean; no Python pin is exported when any file names a source other than PyPI; the registry lines of a project .npmrc are part of the content identity.

**Zero downtime:** yes — **Data rewrite:** no

**Steps**

1. Build the list-based environment and the program check, and use them for the audit and the npm registry lookup — ↩ rollbackable
2. Restrict protected-mode pkg_audit to supported managers and folders of audit data, and add the npm include, offline, audit and workspaces flags — ↩ rollbackable
3. Read the clean inventory from the audited copy and classify local, linked, git, off-registry and non-crates.io entries as not verified — ↩ rollbackable
4. Add the registry lines of the project .npmrc to the content identity — ↩ rollbackable
5. Refuse every Python pin when a requirements, included or constraint file or a Pipfile.lock names a source other than PyPI — ↩ rollbackable

**Backward compat:** pkg_audit without reviewedRepo is unchanged. Content identities of repositories whose project .npmrc has registry-bearing lines next to an npm manifest or lockfile among the targets change once; a stored security review of such a repository no longer matches a recomputed identity and is run again. Results that earlier reported local, git or off-registry packages as clean now list them as not verified.

## 7. Alternatives considered

### 7.1 a1: Built environment, checked program, honest inventory, registry-line identity — **CHOSEN**

Build the audit environment from a list, locate and check the program, accept only supported inputs, read the inventory from the audited copy and mark unchecked packages not verified, bind only the .npmrc registry lines to the content identity, and export no Python pin whose source is not PyPI.

reviewedRepoEnvironment builds the child environment from named variables; findReviewedProgram locates the program and its interpreter outside the repository and the caller starts that exact file; pkg_audit in reviewed mode validates manager, inputs and the folder content; npm gets explicit include/offline/audit/workspaces flags; the collector reads the inventory from the audited folder and reports local, linked, git, off-registry and non-crates.io packages as not verified; a new npmrc-registry module feeds computeContentIdentity; the Python export refuses all pins when any file names a source other than PyPI.

### 7.2 a2: Keep the deny list and document the limits

Leave the environment as a deny list, record the inherited-configuration and omitted-package gaps as explicit limits of the guarantee.

Keep removing the listed variables only, add no program check and no npm flags, and state in the design that user configuration and settings can still reduce what an audit asks about.

**Rejected because:** Leaves false clean results under user settings such as offline=true; the project puts accuracy first and cost last.

### 7.3 a3: Make the project .npmrc a required review target

Add .npmrc to the npm closure so coverage and identity include it.

Extend the closure files for npm with .npmrc when it names a registry, so it must be among the review targets and is hashed with them.

**Rejected because:** A literal credential in the .npmrc would be shown to the review models; the user chose to track only its registry lines (2026-12-02).

## 8. References

- **[[c1]]** `analyze-bundle` `insrc_analyze_step how-does-it-work over src/workflow/security-review, 2026-12-02`
- **[[c2]]** `code` `src/daemon/tools/reviewed-repo-env.ts`
- **[[c3]]** `code` `src/daemon/tools/builtins/pkg/index.ts`
- **[[c4]]** `code` `src/workflow/security-review/collect-dependency-advisories.ts`
- **[[c5]]** `code` `src/workflow/security-review/lockfile-export.ts`
- **[[c6]]** `code` `src/workflow/security-review/content-identity.ts`
- **[[c7]]** `code` `src/workflow/security-review/npmrc-registry.ts`
- **[[c8]]** `prior-artifact` `LLD-4070496962fd438d-s1 revision 1`

## 9. Open questions

- dm1: npmrc-registry.ts and pkgAuditTool were not returned by the analyzer's index, so their call sites were read directly from the files.
- ts1: The Story carries no acceptance criteria; ac1 to ac6 label the six changes of this revision.

## Resolved questions

- `qfa0c7902` — dm1: npmrc-registry.ts and pkgAuditTool were not returned by the analyzer's index, so their call sites were read directly from the files.
  - **resolved**: Accept direct-file evidence — Source search 2026-12-02: npmrc-registry.ts is imported only by content-identity.ts; pkg_audit is registered in pkg/index.ts and called only by collect-dependency-advisories.ts through the shared dispatcher. The analyzer index lags the code. _(2026-12-01T19:21:14.297Z)_
- `q0d550764` — ts1: The Story carries no acceptance criteria; ac1 to ac6 label the six changes of this revision.
  - **resolved**: Track revision changes — User decision 2026-12-02: a standalone Story cannot carry acceptance criteria (standalone.ts sets them empty), so ac1 to ac6 stay revision-change labels and the plan says the Story has no formal acceptance criteria. The gap is logged as a separate issue. _(2026-12-01T19:31:36.772Z)_

## Citations

- **[[c1]]** `analyze-bundle` `insrc_analyze_step how-does-it-work over src/workflow/security-review, 2026-12-02`
- **[[c2]]** `code` `src/daemon/tools/reviewed-repo-env.ts`
- **[[c3]]** `code` `src/daemon/tools/builtins/pkg/index.ts`
- **[[c4]]** `code` `src/workflow/security-review/collect-dependency-advisories.ts`
- **[[c5]]** `code` `src/workflow/security-review/lockfile-export.ts`
- **[[c6]]** `code` `src/workflow/security-review/content-identity.ts`
- **[[c7]]** `code` `src/workflow/security-review/npmrc-registry.ts`
- **[[c8]]** `prior-artifact` `LLD-4070496962fd438d-s1 revision 1`
