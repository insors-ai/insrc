<!-- insrc:artifact LLD-4070496962fd438d-s1 -->

# LLD: STORY-4070496962fd438d-s1 — Stop the security review from executing code in the reviewed repository

## Summary

**Epic:** `stop-security-review-from-executing-code`
**HLD base run:** `wf-1796134569014-eaevr1`
**HLD effective hash:** `7408f0383b47...`

The security review stops running anything the reviewed repository can choose. Dependency audits run only for npm, the Python managers and cargo, each from a private folder outside the repository that holds checked copies of dependency data; pnpm, yarn and go are no longer run and are reported as unverified coverage. The reviewer model session loads user-level settings only, so settings files in the repository no longer apply to it. A plain pip project is now audited for its exact pins only, without resolving transitive dependencies.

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

### 2.1 `collectDependencyAdvisories`

```typescript
collectDependencyAdvisories(repoPath: string, targets: ReviewTargets): Promise<SecurityAdvisoryEvidence>
```

**Parameters:**
- `repoPath: string` — Reviewed repository; no program may use it as working directory or load a file from it
- `targets: ReviewTargets` — Review targets that decide which managers are covered

**Returns:** `Promise<SecurityAdvisoryEvidence>` — Same shape as today; every manager or dependency entry that was not audited is named in unavailableSources or unresolvedDependencies

**Errors:**
- `Error` when Unchanged: only the first content-identity precondition failure propagates

**Preconditions:**
- repoPath is a registered repository

**Postconditions:**
- No program is started for pnpm, yarn or go; each such manager and directory has an unavailableSources entry saying it was not audited and why, whether or not the targets cover it
- For npm, pip, pipenv, poetry and cargo the coverage check runs before any program; an uncovered manager starts no program and records no configuredDestination
- Every program is started with a private audit folder outside repoPath as cwd, never repoPath or a manifest directory
- The audit folder holds only the checked data listed under AuditWorkspace and is removed after the manager is processed, on success and on failure
- A manager whose audit folder cannot be built safely is not run and has an unavailableSources entry with the reason
- Zero audited coordinates are never presented as clean: a manager with no usable input is reported as not audited
- A repository with no covered runnable manager starts no package program at all

### 2.2 `resolveNpmRegistry`

```typescript
resolveNpmRegistry(manager: 'npm', auditDir: string, env: NodeJS.ProcessEnv, auditLabel: string): Promise<string>
```

**Parameters:**
- `manager: 'npm'` — Only npm is still asked for its registry
- `auditDir: string` — Private audit folder used as cwd, holding the carried registry lines
- `env: NodeJS.ProcessEnv` — Environment with no entry pointing into the reviewed repository
- `auditLabel: string` — Label appended to the destination

**Returns:** `Promise<string>` — The registry npm resolves in the audit folder, or the existing unknown text

**Preconditions:**
- auditDir is outside the reviewed repository

**Postconditions:**
- The program runs in auditDir with env
- A failure is reported as unknown, never as a guessed default

### 2.3 `_setConfigGetForTests`

```typescript
_setConfigGetForTests(fn?: (argv: readonly string[], cwd: string, env: NodeJS.ProcessEnv) => Promise<ShellResult>): void
```

**Parameters:**
- `fn: (argv, cwd, env) => Promise<ShellResult>` _(optional)_ — Replaces the registry lookup launch in tests; now also receives the environment

**Returns:** `void` — No argument restores the real launch

**Postconditions:**
- Existing two-argument stubs remain assignable

### 2.4 `pkgAuditTool`

```typescript
pkg_audit(input: { cwd?: string; manager?: Manager; requirementsPath?: string; noDeps?: boolean; reviewedRepo?: string }): ToolResult
```

**Parameters:**
- `reviewedRepo: string` _(optional)_ — Absolute path of a repository whose content must not influence which program runs; it only tightens execution

**Returns:** `ToolResult` — Unchanged result shape

**Errors:**
- `ToolResult failure` when The program is not found on the filtered search path
- `ToolResult failure` when reviewedRepo is given and cwd resolves inside it; nothing is started

**Postconditions:**
- With reviewedRepo, the child environment has no relative PATH entry and no PATH entry whose real path is inside reviewedRepo, has PYTHONPATH, PYTHONHOME, NODE_PATH, NODE_OPTIONS and VIRTUAL_ENV removed, and sets PYTHONSAFEPATH=1
- With reviewedRepo, npm is run with --package-lock-only and --ignore-scripts added
- Without reviewedRepo the command, directory and environment are as today, apart from the pip-audit flag change in auditArgv

### 2.5 `auditArgv`

```typescript
auditArgv(manager: Manager, opts?: { requirementsPath?: string; noDeps?: boolean; lockfileOnly?: boolean }): { argv: string[]; expectsJson: boolean; nonZeroOk: boolean }
```

**Parameters:**
- `noDeps: boolean` _(optional)_ — Audit exactly the listed pins without invoking pip
- `lockfileOnly: boolean` _(optional)_ — For npm, add --package-lock-only and --ignore-scripts

**Returns:** `{ argv; expectsJson; nonZeroOk }` — Command to run

**Postconditions:**
- noDeps appends both --no-deps and --disable-pip to a pip-audit command
- Without either option every command is unchanged

### 2.6 `generateLockfileExport`

```typescript
generateLockfileExport(manager: 'pipenv' | 'poetry', manifestDir: string, outDir: string): LockfileExportResult
```

**Parameters:**
- `manager: 'pipenv' | 'poetry'` — Which lockfile to read
- `manifestDir: string` — Directory holding the lockfile, read as data
- `outDir: string` — Audit folder that receives the generated requirements file

**Returns:** `LockfileExportResult` — Generated file path, excluded entries and included names

**Errors:**
- `Error` when The lockfile cannot be read or parsed

**Preconditions:**
- outDir is outside the reviewed repository

**Postconditions:**
- Every written line is a package name of the allowed form followed by == and an exact version of the allowed form, with no whitespace, line break, option, path or address
- Every entry that does not meet the form is recorded in unresolvedDependencies and not written

### 2.7 `claudeReadOnlySessionArgs`

```typescript
claudeReadOnlySessionArgs(schema: StructuredSchema, modelArgs: readonly string[], capabilityPolicy?: 'write-sandboxed' | 'strict-read-analyze'): string[]
```

**Parameters:**
- `capabilityPolicy: 'write-sandboxed' | 'strict-read-analyze'` _(optional)_ — Decides whether project and local settings are excluded

**Returns:** `string[]` — Arguments for the claude session

**Postconditions:**
- For strict-read-analyze the arguments include --setting-sources user
- For write-sandboxed the arguments are unchanged
- A claude release that does not accept the flag fails the session; it is never retried without it

### 2.8 `strictMcpConfig`

```typescript
strictMcpConfig(): { mcpServers: Record<string, { command: string; args: readonly string[]; env: Record<string, string> }> }
```

**Returns:** `mcpServers configuration` — Only the insrc analyze server

**Postconditions:**
- command is the running daemon's own Node executable path, not the bare name node

## 3. Data model changes

### 3.1 `AuditWorkspace` — new

A per-manager private folder created under the insrc home temporary area, outside the reviewed repository, with owner-only permissions. If it would resolve inside the repository, the manager is not run. npm: needs package.json and package-lock.json in the manifest directory; writes a root package.json holding only name, version, dependencies, devDependencies, optionalDependencies, peerDependencies and overrides; writes the lockfile only after every package name and path in it has the allowed form (no absolute or parent path, no address used as a name); carries from a regular, non-symlink project .npmrc only registry and scoped registry lines whose value is a literal http or https address without variables or credentials; a registry line of any other form, or a section header, means npm is not run, so the audit never falls back to the public registry for a project that names another one. Python: a generated requirements file holding exact pins only; for plain pip they come from requirements.txt and the files it includes with -r; every other entry (range, marker, address, local path, option, editable) is recorded as unresolved, one note states that transitive dependencies were not resolved, and with no pin at all the manager is not run. cargo: needs Cargo.lock and writes only that file.

**Call sites:**
- `src/workflow/security-review/collect-dependency-advisories.ts:505-654`
- `src/workflow/security-review/lockfile-export.ts:201-240`

### 3.2 `PerManagerModeEntry` — invariant-change

pnpm, yarn and go entries are always mode unsupported with no configuredDestination. Python entries report manifest-scoped instead of isolated-environment, because no environment is built any more. An unsupported entry carries a configuredDestination only when a destination was actually resolved.

**Call sites:**
- `src/workflow/security-review/collect-dependency-advisories.ts:40-60`

### 3.3 `SecurityAdvisoryEvidence` — invariant-change

Shape unchanged. unavailableSources now also names every manager that is deliberately not run and every manager whose audit folder could not be built; unresolvedDependencies also names every excluded Python entry and the unresolved transitive dependencies of plain pip.

**Call sites:**
- `src/workflow/security-review/collect-dependency-advisories.ts:505-654`
- `src/workflow/security-review/dependency-sbom-evidence-provider.ts:24-35`

## 4. Error paths

**Error cases**

- **The private audit folder cannot be created, or its real path lies inside the reviewed repository** (recoverable)
  - Detection: Creating the folder throws, or the real path of the new folder starts with the real path of the repository
  - Response: Start no program for that manager; add an unavailableSources entry with the manager, directory and reason; record mode unsupported; continue with the next manager
  - User impact: The report lists the manager as unverified coverage
- **A lockfile or manifest is not valid JSON or TOML, or contains a package name or path of a form that is not allowed** (recoverable)
  - Detection: Parsing throws, or a name or path fails the allowed-form check while the audit folder is built
  - Response: Do not run the manager; record the reason, naming the first offending entry with its text shortened
  - User impact: Unverified coverage with the reason
- **The project .npmrc names a registry that cannot be carried over: a variable, credentials, another scheme, a section header, or the file is a symbolic link or not a regular file** (recoverable)
  - Detection: The registry line parser rejects the line, or lstat shows the file is not a regular file
  - Response: Do not run npm for that directory, so the dependency list is never sent to a different registry than the project names; record the reason without printing the line's value
  - User impact: Unverified coverage; the user can audit that project by hand
- **The program is missing from the filtered search path, for example because the only copy lies inside the reviewed repository** (recoverable)
  - Detection: The launch reports a spawn error
  - Response: Record the audit failure in unavailableSources; the registry lookup reports unknown; never fall back to the unfiltered search path
  - User impact: Unverified coverage
- **The audit program fails or times out, for example a private registry that needs credentials set only in the project file** (recoverable)
  - Detection: pkg_audit returns no data, or output that the mapper cannot read
  - Response: As today: an execution-failure or unparseable-output entry in unavailableSources
  - User impact: Unverified coverage
- **The installed claude release does not accept --setting-sources** (recoverable)
  - Detection: The session process exits with an argument error
  - Response: The existing session failure propagates; the session is not retried without the flag
  - User impact: The security review does not run until the CLI is updated
- **The audit folder cannot be removed after a manager is processed** (recoverable)
  - Detection: Removal throws in the cleanup step
  - Response: Log a warning with the folder path and keep the collected evidence
  - User impact: A leftover folder holding copied dependency data under the insrc home folder

**Edge cases**

| Input | Expected |
| :--- | :--- |
| A repository with only pnpm, yarn or go projects | No package program is started; each project is listed as not audited with the reason; no coordinate is reported as clean |
| An npm workspace with one root lockfile and member package.json files | The root directory is audited from the root manifest and lockfile and its results include workspace dependencies; each member directory that is detected without its own lockfile is listed as not audited, saying the directory has no package-lock.json |
| A requirements.txt with only ranges, local paths or index options | pip-audit is not started; each entry is recorded as unresolved and the manager as not audited |
| A requirements.txt mixing exact pins with a local path and an index option | Only the pins are audited; the other lines are recorded as unresolved, plus the note that transitive dependencies were not resolved |
| A requirements.txt line with extras, a hash option or a trailing comment on an exact pin | The name and version are exported as a plain pin; extras and hashes are dropped |
| A lockfile entry whose name or version holds a line break, a space, a path or an address | The entry is excluded and recorded; it adds no line to the generated requirements file |
| An included -r file that resolves outside the repository | It cannot be a review target, so the manager is uncovered and nothing is run |
| A daemon search path holding the reviewed repository's node_modules/.bin or virtual environment, as when the daemon was started from inside it | Those entries are removed for audit programs |
| A repository carrying its own .claude settings with hooks and an apiKeyHelper | The reviewer session runs none of them; project instruction files are not loaded as session instructions but remain readable as files |
| The same manager in several directories, some covered | Each directory gets its own folder, run and note, as today's per-directory entries |

**Invariants to preserve**

- The evidence stays read-only with the same shape, and every failure after the first content-identity check becomes an explicit entry rather than an exception [[c3]]
- Dependency lookups go through the existing pkg_audit tool through the shared tool dispatcher with the bound connection execution [[c2]]
- runShell's default behaviour is unchanged for its other callers [[c2]]
- An uncovered or failed manager is never presented as clean: it is named in unavailableSources [[c3]]
- A confirmed finding outranks a clean or unresolved report of the same coordinate, and contentStable still reflects the content identity and the post-audit coverage check [[c3]]
- A security code pass starts only with a provider qualified for strict-read-analyze, with the same tool allowlist and MCP restriction as today [[c4]]

## 5. Test strategy

**Test framework:** `node:test with node:assert/strict, run by the repository test coordinator (npm test) under Node 22`

**Test levels**

- **unit** — Prove what is launched, where and with what, through the existing test seams
  - Subjects: `pnpm, yarn and go projects start no registry lookup and no audit, and each is named as not audited`, `an uncovered npm manager starts no program and records no destination`, `every launch for npm, python and cargo uses a folder outside the repository as working directory and the filtered environment`, `the npm audit folder holds only the reduced manifest, the lockfile and allowed registry lines, and is removed after success and after failure`, `a project .npmrc with a variable, credentials, a section header or a symbolic link stops npm with a note that omits the value`, `a lockfile with a path or address used as a package name is not audited`, `a requirements file with a local path, address, index option, editable entry, range or marker exports only the exact pins and records the rest and the transitive-dependency note`, `a poetry or Pipfile lock entry with a line break or path in its name or version adds no line`, `no pin and missing lockfile cases are reported as not audited`, `an audit folder that would lie inside the repository starts nothing`, `auditArgv adds --disable-pip with --no-deps and the npm flags only when asked`, `pkg_audit with reviewedRepo removes search-path entries inside the repository, including through a symbolic link, removes the listed variables and refuses a cwd inside the repository`, `claudeReadOnlySessionArgs adds --setting-sources user for strict-read-analyze only, and the analyze server command is the daemon's Node path`
- **integration** — Fail if a repository-supplied program runs when the real collector and the real tool run real processes; fake stand-in programs on a temporary search path record the working directory and environment so no network or installed manager is needed
  - Subjects: `a hostile repository with yarn, pnpm, python shadow-package, local-path requirement and cargo settings leaves no marker file after the collection and no stand-in program is started inside it`, `stand-in npm, pip-audit and cargo programs placed inside the repository and on the search path are never run`, `the real-yarn reproduction from the issue: with a stand-in yarn on the search path, the collector does not start it`
  - Fixtures: `temporary git repository with marker-writing settings files`, `marker-writing stand-in programs`
- **live** — Establish behaviour with the real programs, gated by INSRC_LIVE_TESTS=1 and skipped when a program is missing; no marker may appear
  - Subjects: `real npm audit from an audit folder against a local registry stand-in returns mapped results for a workspace lockfile and runs nothing from a hostile repository`, `real pip-audit with a repository pip package and a local-path requirement runs nothing`, `real pnpm and real current Yarn, when installed, are not started by the collector`, `real claude with the review's session arguments, a dummy key and an unreachable address runs no repository hook or apiKeyHelper, from settings.json and settings.local.json`
  - Fixtures: `local registry stand-in server`, `isolated HOME and CLI configuration folder`

**Acceptance mapping**

| Criterion | Proving tests |
| :--- | :--- |
| `ac1` | `a hostile repository with yarn, pnpm, python shadow-package, local-path requirement and cargo settings leaves no marker file after the collection and no stand-in program is started inside it`, `real claude with the review's session arguments, a dummy key and an unreachable address runs no repository hook or apiKeyHelper, from settings.json and settings.local.json`, `claudeReadOnlySessionArgs adds --setting-sources user for strict-read-analyze only, and the analyze server command is the daemon's Node path` |
| `ac2` | `pnpm, yarn and go projects start no registry lookup and no audit, and each is named as not audited`, `no pin and missing lockfile cases are reported as not audited`, `a project .npmrc with a variable, credentials, a section header or a symbolic link stops npm with a note that omits the value` |

## 6. Migration

**State before:** A security review runs npm, pnpm or yarn config lookups inside each detected manifest directory before the coverage check, runs the audit program of a covered manager inside that directory, passes a plain pip project's own requirements file to pip-audit, and starts the reviewer model session in the repository with its project and local settings loaded. Testing on 2026-12-01 showed repository code running through Yarn, pnpm, the Python audit and the reviewer session (s1 analyze bundles: symbol.locate, search.text, experiment).

**State after:** Only npm, pip-family and cargo audits run, each from a private folder outside the repository with checked data and a filtered environment; pnpm, yarn and go are reported as not audited; the reviewer session loads user-level settings only and starts its analyze server with the daemon's own Node.

**Zero downtime:** yes — **Data rewrite:** no

**Steps**

1. Add the tightening options to the shared package audit tool: the reviewed-repository input, the npm lockfile-only flags and the pip-audit disable-pip flag — ↩ rollbackable
2. Add audit folder construction with the data checks, including the checked Python pin export — ↩ rollbackable
3. Switch the collector to run only the supported managers from audit folders, with the coverage check before any program, and to report the rest as unverified coverage — ↩ rollbackable
4. Exclude project and local settings from the strict read-and-analyze reviewer session and start its analyze server with the daemon's Node path — ↩ rollbackable
5. Update the existing unit and live tests whose expectations change, and add the tests that fail when a repository-supplied program runs — ↩ rollbackable

**Backward compat:** The evidence shape is unchanged. pkg_audit gains an optional input and callers that omit it see no change, except that a call passing noDeps now also disables pip; the collector is the only such caller. generateLockfileExport gains an output folder argument and has one caller. Reports change: pnpm, yarn and go projects move from an attempted audit to an explicit not-audited entry with no loss of results; plain pip projects lose transitive and range resolution; npm projects with project-level credentials or non-literal registry lines may become unverified; Python managers report manifest-scoped mode. The reviewer session no longer loads project instruction files or project settings. Other uses of the claude read-only session are unchanged. Nothing stored needs conversion.

## 7. Alternatives considered

### 7.1 a1: Clean audit folder with copied data only — **CHOSEN**

Run only managers whose results the collector can use, each from a private folder outside the repository holding checked copies of dependency data.

For npm, pip-family and cargo, build a private temporary folder outside the reviewed repository and write into it only checked dependency data: for npm a reduced root package.json, the lockfile after name checks and literal registry lines from the project .npmrc; for Python a generated requirements file of exact pins, audited with --no-deps --disable-pip; for cargo the Cargo.lock alone. Run the program with that folder as cwd, an environment with no entry pointing into the repository, and a program path outside the repository. Never run yarn, pnpm or go: the collector cannot map their results today. Start the reviewer model session with user-level settings only. Every manager or entry that is not audited is written to unavailableSources or unresolvedDependencies.

### 7.2 a2: Hardening flags in the repository folder

Keep running every manager inside the repository and switch off each known execution setting with flags and environment variables.

Leave the working directory unchanged. Add environment variables and flags per program: ignore the Yarn path setting, ignore the pnpmfile, set the Python safe-path variable, add --disable-pip with sanitised requirements, and start the reviewer model session with user-level settings only. Resolve registry destinations the same way as today under the same switches.

**Rejected because:** Safe only for the execution settings someone has listed; testing found several independent mechanisms in current releases, and cargo and go behaviour cannot be established on this machine.

### 7.3 a3: Run no package manager

Remove all dependency audit program launches and report every detected manager as unverified coverage.

Delete the config lookup and the pkg_audit dispatch from the collector, record every detected manager in unavailableSources as not audited, and start the reviewer model session with user-level settings only.

**Rejected because:** Removes every advisory result and contradicts the approved dependency-advisory requirement, which asks for lookups through the existing pkg_audit tool.

## 8. References

- **[[c1]]** `analyze-bundle` `s1 symbol.locate: where the security review starts programs for dependency audit`
- **[[c2]]** `analyze-bundle` `s1 usage.example: callers of the collector, the shell helper and the audit tool`
- **[[c3]]** `analyze-bundle` `s1 data-model.trace: evidence shapes and output mappers`
- **[[c4]]** `analyze-bundle` `s1 search.text: other programs started by the security review`
- **[[c5]]** `step-output` `s1 experiment: which repository files execute code, tested on 2026-12-01`
- **[[c6]]** `step-output` `s1 experiment: settings that stopped execution`
- **[[c7]]** `analyze-bundle` `s1 test.locate: existing tests to extend`

## 9. Open questions

- Outside this Story: the general package tools (install, audit) and other claude read-only sessions, such as the build validation judge, still run inside repositories with project settings. Should a separate tracked item cover their use on untrusted repositories?
- The reviewer session program itself is still found on the daemon's unfiltered search path. This matters only if the daemon was started with a search path that points into the reviewed repository. Should the session get the same filtering later?

## Resolved questions

- `qbe0dc946` — Outside this Story: the general package tools (install, audit) and other claude read-only sessions, such as the build validation judge, still run inside repositories with project settings. Should a separate tracked item cover their use on untrusted repositories?
  - **resolved**: One combined follow-up — User chose option A in chat: one combined tracked item covering install, audit and other Claude read-only sessions on untrusted repositories. _(2026-12-01T14:42:14.565Z)_
- `qeb461c57` — The reviewer session program itself is still found on the daemon's unfiltered search path. This matters only if the daemon was started with a search path that points into the reviewed repository. Should the session get the same filtering later?
  - **resolved**: Filter in a follow-up — User chose option B in chat: keep this Story unchanged for the reviewer program lookup, and add search-path filtering to the combined follow-up item, to be solved for every program the daemon starts, including git. _(2026-12-01T15:06:41.686Z)_

## Citations

- **[[c1]]** `analyze-bundle` `s1 symbol.locate: where the security review starts programs for dependency audit`
- **[[c2]]** `analyze-bundle` `s1 usage.example: callers of the collector, the shell helper and the audit tool`
- **[[c3]]** `analyze-bundle` `s1 data-model.trace: evidence shapes and output mappers`
- **[[c4]]** `analyze-bundle` `s1 search.text: other programs started by the security review`
- **[[c5]]** `step-output` `s1 experiment: which repository files execute code, tested on 2026-12-01`
- **[[c6]]** `step-output` `s1 experiment: settings that stopped execution`
- **[[c7]]** `analyze-bundle` `s1 test.locate: existing tests to extend`
