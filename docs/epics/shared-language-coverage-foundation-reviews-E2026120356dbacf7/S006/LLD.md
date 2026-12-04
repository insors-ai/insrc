<!-- insrc:artifact LLD-56dbacf7c5b20de4-s6 -->

# LLD: STORY-56dbacf7c5b20de4-s6 — Project tooling runs only with explicit permission

## Summary

**Epic:** `shared-language-coverage-foundation-reviews`
**HLD base run:** `wf-1796365658678-tibrqm`
**HLD effective hash:** `a299926f9605...`

This Story lets a repository's owner allow its own build tooling to be run to find its dependencies; it is off by default. When allowed, the tooling runs on a private copy inside a sandbox that cannot write to the repository or read the user's home folder, everything it started is ended when the session closes, and the repository is checked to be unchanged. Where no sandbox can run, which includes macOS and Windows, the request is refused. Nothing in a review calls it yet.

## Contents

1. [Epic impact analysis](#1-epic-impact-analysis)
2. [HLD context](#2-hld-context)
3. [Contract details](#3-contract-details)
4. [Data model changes](#4-data-model-changes)
5. [Diagrams](#5-diagrams)
6. [Interaction with shared contracts](#6-interaction-with-shared-contracts)
7. [Error paths](#7-error-paths)
8. [Test strategy](#8-test-strategy)
9. [Migration](#9-migration)
10. [Alternatives considered](#10-alternatives-considered)
11. [References](#11-references)
12. [Open questions](#12-open-questions)

## 1. Epic impact analysis

**Does not apply**: No Story of this Epic has an approved BUILD yet, so there is nothing already built to analyse.

## 2. HLD context

> See **HLD-56dbacf7c5b20de4** § 2. Framework summary

**Rollout phase:** Phase B — gathering, advisories and the permission gate
**Owns:** `sc9` (Tooling permission gate)
**Consumes:** `sc1` (LanguageUnit contract)

**Adjacent scope (owned by other stories — do NOT implement here):**
- `s1`: The descriptor schema and its checker, the registry's storage and refusal messages, the schema-version rule, the default tooling session provider that refuses everything, the named version schemes behind VersionComparers, the contents and versioning of the marker catalogue, and the draft Gradle and Go units used in tests to check the schema before it is frozen. — owns `sc1`, `sc2`, `sc3`, `sc4`
- `s2`: How the walk visits the repository (skip directory names, links not followed, depth bound, unreadable folders recorded), how claims are attributed, how a hook is guarded and abandoned at its declared time limit and its session closed, how a changed checkout is recorded as a failure, how files read are tracked, and the sort that makes registration order irrelevant. — owns `sc5`
- `s3`: The rules that put each entry under exactly one heading, heading wording, the explicit all-audited line and the rendered text. It reads only the ledger. — owns `sc6`
- `s4`: The definition of which causes stop and which are limits, the wording of what is missing, how the required-coverage setting is stored in the repository's entry, validated and read, and the refusal to treat an unreadable setting as empty. It only decides: it calls no gatherer or service and is wired into no review. — owns `sc7`
- `s5`: The advisory service choice and batching, the provenance-to-outcome rules, how mirror declarations are stored and read, matching a version against an affected range with the unit's comparer, and the retry and timeout behaviour that makes a lookup unavailable. — owns `sc8`
- `s7`: How the build gate, the package tool and the analyzer are switched to the contents query for described languages while keeping their present paths for npm, pip-family and cargo until each is migrated, characterization tests that pin those paths, and tests that show the contents query and gathering give the same claims for a described language. — owns `sc10`
- `s9`: The order of the audit; how each advisory outcome becomes a ledger entry; how the content identity is computed with the existing content-identity function before and after the audit and over which files; changing the review rounds and report to take a complete audit where they take the previous collector's evidence today (identity re-verification and receipt identity, matched advisories as findings, the coverage section and limits where the unverified list is); the stopped response of the security review step; removing the handler's call to the previous collector, with no flag. The previous collector and its helpers are left in the repository unused by the review, for the TypeScript, Python and Rust epics to reuse or delete. — owns `sc11`
- `s8`: The case list and fixture layout, how a missing real tool makes a case skipped, the rule that a language is not declared complete from skipped cases alone, and the report language epics attach to their approvals. — owns `sc12`

## 3. Contract details

**Surface level:** internal-shared

### 3.1 `PermissionGateFactory.forRepo`

```typescript
forRepo(repoPath: string): PermissionGate
```

**Parameters:**
- `repoPath: string` — The registered repository's path.

**Returns:** `PermissionGate` — A gate for that repository only, carrying the permission as read now, or the unreadable marker.

**Postconditions:**
- The permission is read from that repository's own entry; there is no global value and no other repository's value is used.
- An absent key is false; a value that is not true or false, or a file that cannot be read, is the unreadable marker.

### 3.2 `PermissionGate.sessionFor`

```typescript
sessionFor(project: ClaimedProject): Promise<ToolingSession | ToolingRefusal>
```

**Parameters:**
- `project: ClaimedProject` — The project the tooling would run for.

**Returns:** `Promise<ToolingSession | ToolingRefusal>` — A session over a fresh private copy, or a refusal: 'setting-unreadable', 'permission-off' with how to allow it, or 'unavailable' with why no isolated session can be made.

**Errors:**
- `none thrown` when A sandbox that cannot start, a project outside the repository and a copy that fails or exceeds its limits are refusals with reason 'unavailable'.

**Postconditions:**
- Without permission nothing of the project is read for running, copied or started.
- A session is returned only after a sandbox has been started successfully on this machine.

### 3.3 `ToolingSession.run`

```typescript
run(request: ToolingRequest): Promise<ToolingResult>
```

**Parameters:**
- `request: ToolingRequest` — A program, its arguments and a time limit.

**Returns:** `Promise<ToolingResult>` — The exit code and output of the program run in the project's directory of the private copy; exitCode null with the reason in stderr when it was not run, was ended or produced more output than is kept.

**Errors:**
- `none thrown` when A program that cannot be located or is not allowed, a request on a closed session and a second request while one runs are answered in the result.

**Postconditions:**
- The program is a bare name found on the search path outside the repository, or a './' path inside the project's directory of the copy; any other form is not run.
- It runs under the sandbox and is ended, with everything it started, when its time limit passes.
- Output is kept up to 64 MiB in each stream; beyond that the result says so and carries no exit code.

### 3.4 `ToolingSession.close`

```typescript
close(): Promise<{ readonly checkoutUnchanged: boolean }>
```

**Returns:** `Promise<{ readonly checkoutUnchanged: boolean }>` — Whether the repository's files are as they were when the copy was made.

**Errors:**
- `none thrown` when Any failure to confirm the repository's state answers checkoutUnchanged false.

**Postconditions:**
- It is safe while a request runs: that request and every process it started are ended before the check.
- The private copy is removed.
- Calling it again gives the same answer.

## 4. Data model changes

### 4.1 `ResolutionPermissionSetting, PermissionGate, PermissionGateFactory` — new

The sc9 types exactly as sketched, in the language-coverage module. The refusal for 'permission-off' says how to allow it: turn on allowProjectTooling for this repository in the terminal interface's repository settings or through repo.settings.set, and that doing so runs the repository's own build code with network access.

**Call sites:**
- `src/daemon/steps/build-step/command-setting.ts:36-47`

### 4.2 `RepoConfigEntry.allowProjectTooling and its settings row` — field-add

An optional boolean on the repository's entry, false when absent, with a local boolean row in the Review settings group that the stop-decision design adds. The existing validation of boolean rows applies. The row's description says what allowing it runs.

**Call sites:**
- `src/config/repo-fields.ts:42-108`
- `src/workflow/config/repo-config-store.ts:84-118`

### 4.3 `private copy and checkout record` — new

A new owner-only folder under the daemon's own temporary area receives the repository's files and links, links copied as links, leaving out directories named .git, .hg, .svn, node_modules, .venv and __pycache__. While copying, each file's content digest and each link's target are recorded. A copy over 2 GiB or 200,000 files is refused. close computes the same record from the repository again and compares.

**Call sites:**
- `src/workflow/security-review/audit-workspace.ts:1-40`

### 4.4 `sandboxed run` — new

Each request runs under bubblewrap in its own process, user, IPC and host-name namespaces, ending with its parent: the filesystem is bound read-only; the users' home folders, the repository's own path, the temporary folders and the runtime socket folder are replaced by empty ones, with only the name resolver's files restored; the private copy alone is writable; and the network is shared so tooling can download. The environment is the reviewed-repository environment with home and cache folders set inside the copy, the registry token variables removed and any proxy value holding credentials removed. A program found under a home folder has its own toolchain folder made visible read-only; when that folder would be a home folder, an ancestor of one, or a general configuration folder, the request is not run.

**Call sites:**
- `src/daemon/tools/reviewed-repo-env.ts:90-110`
- `src/daemon/tools/reviewed-repo-env.ts:265`
- `src/daemon/tools/shell-helper.ts:95-135`
- `src/daemon/tools/shell-helper.ts:163-200`

## 5. Diagrams

- [Sequence diagram](./sequence-diagram.html)

## 6. Interaction with shared contracts

| Contract | Role | How |
| :--- | :--- | :--- |
| `sc9` | implements | Implements PermissionGateFactory and PermissionGate, the allowProjectTooling setting, and the sandboxed sessions behind it. |
| `sc1` | consumes | Implements the ToolingSession and ToolingSessionProvider shapes and returns ToolingRefusal and SettingUnreadable. It fixes what sc1 leaves open: a session's workspace is the project's directory inside the copy, requests run there, and a hook must read files the tool wrote without following links, because it reads them from outside the sandbox. |

## 7. Error paths

**Error cases**

- **The permission cannot be read, or its stored value is not true or false.** (recoverable)
  - Detection: readRepoEntry's failure or the value's type is checked when the gate is made.
  - Response: The gate carries the unreadable marker and every sessionFor refuses with 'setting-unreadable' and the reason.
  - User impact: Nothing runs on a permission that cannot be established, and the user is told what to repair.
- **No sandbox can be started: the system is not Linux, bubblewrap is missing, or unprivileged namespaces are disallowed.** (recoverable)
  - Detection: The platform is checked and a trivial command is started under the same sandbox arguments before any session is returned; a failure to start or a non-zero exit is the signal.
  - Response: A refusal with reason 'unavailable' naming which of these it was.
  - User impact: The user learns why tooling cannot be isolated here; the code is never run unisolated.
- **The private copy cannot be made: a file cannot be read, the limits are exceeded or the project directory is not inside the repository.** (recoverable)
  - Detection: Each read and write of the copy is checked, running totals are compared with the limits, and the project's directory is resolved and tested for containment.
  - Response: Refusal 'unavailable' with the reason; whatever was copied is removed.
  - User impact: The project is reported as not resolvable with a concrete reason.
- **A requested program is not allowed or not found, or its toolchain folder may not be exposed.** (recoverable)
  - Detection: The program's form is checked, a bare name is located on the filtered search path, and its toolchain folder is compared with the folders that may never be exposed.
  - Response: A result with exitCode null and the reason; nothing is started.
  - User impact: The hook can report that the tool is missing or in a place that cannot be isolated.
- **A run exceeds its time limit or produces more output than is kept.** (recoverable)
  - Detection: A timer bounds the sandbox process and the captured bytes of each stream are counted.
  - Response: The sandbox is killed with everything in its namespace; the result says timed out or truncated and carries no exit code.
  - User impact: A hung or runaway tool cannot hold the review, and partial output is never read as a graph.
- **close is called while a run is in progress.** (recoverable)
  - Detection: The session records the running process and checks for it on close.
  - Response: The sandbox is killed and its exit awaited before the repository is compared and the copy removed.
  - User impact: An abandoned run leaves nothing running.
- **The repository differs from the record at close, or cannot be compared.** (terminal)
  - Detection: The record of digests and link targets is computed again and compared; any read failure counts as a difference.
  - Response: checkoutUnchanged is false.
  - User impact: The graph is discarded and the user is told to look at the repository; an edit made by the user during the run has the same effect.
- **The private copy cannot be removed.** (recoverable)
  - Detection: The removal's failure is caught.
  - Response: It is logged with the folder's path; the close answer is unaffected by it.
  - User impact: A leftover folder under the daemon's temporary area, owner-only, may need removing.

**Edge cases**

| Input | Expected |
| :--- | :--- |
| A repository with no allowProjectTooling key. | Refusal 'permission-off' saying how to allow it; nothing is copied or started. |
| Permission set on one repository while another is gated. | The other repository's gate still refuses. |
| A project wrapper script requested as './gradlew'. | The copy's wrapper runs inside the sandbox from the project's directory in the copy. |
| A request for an absolute path or a path containing '..'. | Not run. |
| The tool tries to write into the repository, a home folder or a system folder. | The write fails inside the sandbox; only the copy is writable. |
| The tool starts a background daemon that detaches. | It ends with the sandbox, because it shares its process namespace. |
| The repository lies outside any home folder. | Its path is still replaced by an empty folder inside the sandbox. |
| Links in the repository, including ones pointing outside it. | Copied as links and recorded by target; inside the sandbox an outside target is hidden or read-only. |
| A project that needs the version-control folder. | It is not in the copy, so the tool fails and the graph is reported as not established. |
| A second run requested while one is running, or a run after close. | Answered with exitCode null and the reason. |
| A project resolved from lockfiles while permission is off. | No session is asked for, so nothing of the gate affects it. |

**Invariants to preserve**

- A program about a reviewed repository gets an environment built from an allowed list, never a copy of the daemon's. [[c1]]
- A program given by name is located outside the reviewed repository and exactly that file is started. [[c2]]
- A time limit or abort kills the whole process group of what was started. [[c3]]
- Private working folders for a review are owner-only and outside the repository. [[c4]]
- An unreadable per-repository setting is never treated as unset. [[c5]]

## 8. Test strategy

**Test framework:** `node:test with node:assert/strict, run through npm test; real sandbox tests are gated behind INSRC_LIVE_TESTS=1 and reported as skipped when bubblewrap cannot start`

**Test levels**

- **unit** — Prove the permission, the refusals, the sandbox arguments, the program rules, the copy and the checkout record with the process starter stood in.
  - Subjects: `forRepo: absent, true, false, wrong type, unreadable file, two repositories`, `sessionFor: each refusal in order, guidance text, nothing copied or started without permission, no sandbox`, `program rules: bare names, './' wrapper, absolute and '..' forms, toolchain folder exposure refusals`, `sandbox arguments and environment: read-only root, hidden home and repository, only the copy writable, tokens and credentialed proxies removed`, `the copy and record: skipped folders, links, limits, detection of changed, added and removed files`, `run and close: time limit, output cap, second run, close during a run, repeated close`
  - Fixtures: `temporary repositories and repo-config.json files`, `a recording stand-in for the process starter`
- **live** — Prove on a machine with bubblewrap that the isolation actually holds.
  - Subjects: `a tool that writes to the repository, the home folder and a system folder fails to, while writing in the copy succeeds`, `a tool cannot read a file placed in the home folder`, `a detached background process is gone after close`, `name resolution works inside the sandbox`, `a './' wrapper script in the repository runs from the copy`
  - Fixtures: `shell scripts written into temporary repositories`, `a marker file in a temporary home folder`
- **contract** — Compile-time proof of the sc9 shapes and the shared settings catalogue agreeing with the row table.
  - Subjects: `PermissionGate extends ToolingSessionProvider and allowProjectTooling is a RepoConfigEntry key`, `the shared catalogue fixture equals the row table`
  - Fixtures: `a file under src/workflow/language-coverage/__type-tests__`, `the updated repo-fields-catalog.json`

**Acceptance mapping**

| Criterion | Proving tests |
| :--- | :--- |
| `ac18` | `permission-gate.test.ts: without permission nothing is copied or started and the refusal says how to allow it (recording the project as refused is proven by the gathering Story)` |
| `ac19` | `tooling-sandbox.live.test.ts: with permission the tool runs in the copy, cannot write the repository and close reports it unchanged`, `tooling-session.test.ts: output of a permitted run is returned to the hook` |
| `ac20` | `permission-gate.test.ts: permission on one repository leaves another refused` |
| `ac21` | `permission-gate.test.ts: a files graph hook given only repository files establishes its graph while the gate refuses and starts nothing (the same through gathering is proven by the audit Story)` |

## 9. Migration

**State before:** Programs run about a reviewed repository use an environment built from an allowed list, a private folder and a process group killed on time limit; no operating system sandbox is used, no setting permits running a project's own tooling, and the dependency audit never runs project code (s1 analyze bundles).

**State after:** The language-coverage module holds the permission gate and sandboxed tooling sessions, and a repository's entry may hold allowProjectTooling, false by default, in the Review settings group. On Linux with bubblewrap a permitted repository can have its tooling run in isolation; elsewhere requests are refused. No review calls the gate yet.

**Zero downtime:** yes — **Data rewrite:** no

**Steps**

1. Add the optional allowProjectTooling key, its settings row, the strict permission read and the refusing gate with their tests; this needs the Review settings group. — ↩ rollbackable
2. Add the private copy, the checkout record, the program rules and the sandboxed run and close with their tests. — ↩ rollbackable
3. Add the gated live sandbox tests, run them on a machine with bubblewrap, and record the result with the build. — ↩ rollbackable

**Backward compat:** The setting is additive and false by default, so no repository's behaviour changes and nothing of any project runs unless a user turns it on and a later Story wires the gate into a review. The settings catalogue gains one row. No existing runner or environment helper changes behaviour.

## 10. Alternatives considered

### 10.1 a1: Copy the project into a private folder and run it with a rebuilt environment

Tooling runs on a copy with a trimmed environment, and the checkout is compared afterwards.

A session copies the repository into a new owner-only folder outside it, runs each request there with an environment built from an allowed list and a private home, kills the process group on close, and compares the checkout's file digests with those taken before. No operating system sandbox is used, so the same steps work on every system.

### 10.2 a2: Run the copy inside an operating system sandbox, and refuse where there is none — **CHOSEN**

As the first shape, but each request runs under bubblewrap with the filesystem read-only except the private folder and the user's home hidden; a system without it gets a refusal.

A session copies the repository into a private folder and runs each request under bubblewrap: the whole filesystem is read-only, the user's home and the runtime socket folders are replaced by empty ones, only the private folder is writable, the process has its own process namespace and dies with the sandbox, and the network stays available for downloads. The program's own installation is made visible read-only. The checkout is compared on close. Where bubblewrap cannot start, every request is refused as unavailable. Only Linux is provided.

### 10.3 a3: Run tooling in a container

Each session starts a container from an image holding the ecosystem's tools, with the project copy mounted.

A session copies the repository into a private folder and runs each request in a container started from a pinned image per ecosystem, with only that folder mounted and the network available. The host's tools are not used. The checkout is compared on close. Where no container engine is present, requests are refused.

**Rejected because:** It needs a container engine and maintained images no Story asks for, and may resolve with other tool versions than the project's.

## 11. References

- **[[c1]]** `code` `src/daemon/tools/reviewed-repo-env.ts:102` — "export function reviewedRepoEnvironment(reviewedRepo: string, parent: NodeJS.ProcessEnv = process.env): NodeJS.ProcessEnv {"
- **[[c2]]** `code` `src/daemon/tools/reviewed-repo-env.ts:265` — "export function findReviewedProgram(name: string, reviewedRepo: string, env: NodeJS.ProcessEnv): ProgramLookup {"
- **[[c3]]** `code` `src/daemon/tools/shell-helper.ts:117` — "const killGroup = (): void => {"
- **[[c4]]** `code` `src/workflow/security-review/audit-workspace.ts:40` — "/** The folder to run in; owner-only, outside the repository. */"
- **[[c5]]** `code` `src/workflow/config/repo-config-store.ts:109` — "export function readRepoEntry(repoPath: string, configPath: string = repoConfigPath()): ReadResult {"
- **[[c6]]** `prior-artifact` `.insrc/artifacts/HLD-56dbacf7c5b20de4.json`
- **[[c7]]** `prior-artifact` `.insrc/artifacts/DEF-56dbacf7c5b20de4.json`

## 12. Open questions

- Platforms: only Linux with bubblewrap can run project tooling; on macOS and Windows every tooling project is refused, so a review of such a repository there stops. Confirm, or ask for a macOS sandbox in this Story.
- Network: the sandbox shares the network so tooling can download, so permitted project code can send out anything it can read, including the repository's own files, and can reach services on this machine. Confirm that this is acceptable under the permission.
- Left out of the copy: the version-control folder is excluded because it can hold credentials, so tooling that needs it fails and the review stops.
- Shared contract change needed: sc1 must state that a hook reads files its tool wrote in the workspace without following links, and that requests run in the project's directory.
