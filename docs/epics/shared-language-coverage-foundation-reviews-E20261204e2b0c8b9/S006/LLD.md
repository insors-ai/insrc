<!-- insrc:artifact LLD-e2b0c8b9b30b6a93-s6 -->

# LLD: STORY-e2b0c8b9b30b6a93-s6 — Project tooling runs only with explicit permission

## Summary

**Epic:** `shared-language-coverage-foundation-reviews`
**HLD base run:** `wf-1796377855989-yy439x`
**HLD effective hash:** `e32310a47b37...`
**Tracker:** [insors-ai/insrc#512](https://github.com/insors-ai/insrc/issues/512)

This Story lets a repository's owner allow its own build tooling to be run to find its dependencies; it is off by default. When allowed, the tooling runs on a private copy inside a sandbox that shows only listed system folders, the tool and that copy, so home folders, other disks, network shares and Windows drives are not there, while downloads still work; the copied files are checked afterwards to be unchanged. It runs on Linux, macOS and WSL2, each switched on only after it has been proven there, and is refused everywhere else. Three limits are accepted and stated: for a tool installed in a home folder the one folder holding that tool version can be read; on Linux and WSL2 services listening on the machine stay reachable over the shared network; and on macOS a program that deliberately detaches may keep running, inside the sandbox, after a session ends. Nothing in a review calls it yet.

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

## 1. Epic impact analysis

**Does not apply**: No Story of this Epic is built.

## 2. HLD context

> See **HLD-e2b0c8b9b30b6a93** § 2. Framework summary

**Rollout phase:** Phase C — advisories and project tooling
**Owns:** `sc9` (Tooling permission gate)
**Consumes:** `sc1` (LanguageUnit contract)

**Adjacent scope (owned by other stories — do NOT implement here):**
- `s1`: The description schema and its checker, the registry's storage and refusal messages, the shipped list of units, the schema-version rule, the default tooling provider that refuses everything, the semver, Go module and custom orderings, the contents and versioning of the marker catalogue, and the draft Gradle and Go units used in tests. — owns `sc1`, `sc2`, `sc3`, `sc4`
- `s2`: How the walk visits a root, how the .gitignore and committed-file rules and the link rules are applied and recorded, how claims are attributed and source files left out of the unclaimed list, how a hook is guarded, abandoned and cancelled, and whether the indexer's existing file filter can be reused for the ignore rule without its extra sources and exclusions. — owns `sc5`
- `s3`: The rules that put each entry under exactly one heading, heading wording, the per-host tally, the naming of skipped content, the all-audited line, the rendered text and its escaping. — owns `sc6`
- `s4`: Which causes stop and which are limits, the wording of what is missing, how the required-coverage setting is stored, validated and read, and the Review settings group with its rows in the terminal interface, the VS Code panel and the JetBrains section. — owns `sc7`
- `s5`: The advisory service and batching, the provenance-to-outcome rules including private name patterns and how an undeclared registry is explained, how the mirror and pattern settings are stored and read, matching a version against a range with the unit's comparer, retry, timeout and cancellation. — owns `sc8`
- `s7`: How the build gate, the package tool and the analyzer are switched to the contents query for described languages while keeping their present paths for npm, pip-family and cargo, and the tests that pin those paths. — owns `sc10`
- `s10`: How the commit's objects are written without a checkout, how links, submodules and large-file pointers are materialised or recorded as unavailable, how the named files are checked and copied, how left-out content is listed, where the folder lives and how abandoned ones are removed; changing the review rounds and report to run on the snapshot, state its scope and take receipt identity from it; the translation of the analyze tools' paths in the read-only session and the confirmation of findings against snapshot files; keeping the freshness pause for the named files; and removing the live-checkout identity re-verification from the rounds. — owns `sc13`
- `s9`: The order of the audit; how each advisory outcome and each left-out path becomes a ledger entry; changing the review rounds and report to take a complete audit where they take the previous collector's evidence; the stopped response and its record; cancellation through the step; and removing the handler's call to the previous collector, with no flag. The previous collector stays in the repository unused by the review. — owns `sc11`
- `s8`: The case list and fixture layout with its required cases, how a missing tool or service makes a case skipped, the rule that completeness needs every case passed, the stand-in advisory transport, and the report language epics attach to their approvals. — owns `sc12`

## 3. Contract details

**Surface level:** internal-shared

### 3.1 `PermissionGateFactoryProvider.create`

```typescript
create(parts: { readonly settings: PermissionSettingReader }): PermissionGateFactory
```

**Parameters:**
- `parts: { readonly settings: PermissionSettingReader }` — Where the permission is read from.

**Returns:** `PermissionGateFactory` — A factory of gates that read permission through the given reader.

**Postconditions:**
- The list of proven platforms and the sandbox rules are the same for every reader.

### 3.2 `PermissionGateFactoryProvider.settingReader`

```typescript
settingReader(): PermissionSettingReader
```

**Returns:** `PermissionSettingReader` — A reader of the permission from the repository settings file.

**Postconditions:**
- The reader reads the file afresh on every call.

### 3.3 `PermissionSettingReader.read`

```typescript
read(repoPath: string): ResolutionPermissionSetting | SettingUnreadable
```

**Parameters:**
- `repoPath: string` — The registered repository's path, as the key of its entry.

**Returns:** `ResolutionPermissionSetting | SettingUnreadable` — The permission of that repository, false when the file, the entry or the key is absent; the unreadable marker otherwise.

**Postconditions:**
- A value that is not true or false, or a file that cannot be read or parsed, gives the unreadable marker, never false or true.
- No global value and no other repository's value is used.

### 3.4 `PermissionGateFactory.forScope`

```typescript
forScope(scope: ToolingScope): PermissionGate
```

**Parameters:**
- `scope: ToolingScope` — The registered repository whose permission counts and the tree the private copy is made from.

**Returns:** `PermissionGate` — A gate for that scope, carrying the permission of settingsRepo as read now, or the unreadable marker.

**Postconditions:**
- The permission is that of scope.settingsRepo even when scope.root is another tree, such as a review snapshot.

### 3.5 `PermissionGateFactory.provenPlatforms`

```typescript
provenPlatforms(): readonly ToolingPlatform[]
```

**Returns:** `readonly ToolingPlatform[]` — The platforms recorded in the code as proven.

**Postconditions:**
- A platform is on the list only once the proof tests it must pass have passed on it and the evidence is recorded with the change that added it.
- For macOS the outcome of a deliberately detached program is recorded and is not one of the tests that must pass.

### 3.6 `PermissionGate.sessionFor`

```typescript
sessionFor(project: ClaimedProject, signal?: AbortSignal): Promise<ToolingSession | ToolingRefusal>
```

**Parameters:**
- `project: ClaimedProject` — The project the tooling would run for.
- `signal: AbortSignal` _(optional)_ — Cancels the session at any time.

**Returns:** `Promise<ToolingSession | ToolingRefusal>` — A session over a fresh private copy of the scope's root, or a refusal: 'setting-unreadable', 'permission-off' with how to allow it, or 'unavailable' with why no isolated session can be made.

**Errors:**
- `none thrown` when An unsupported or unproven platform, a sandbox that cannot start, a project outside the root, a copy that fails or exceeds its limits and a cancellation during set-up are refusals with reason 'unavailable'.

**Postconditions:**
- Without permission nothing of the project is copied, read for running or started.
- A session is returned only on a proven platform and after the sandbox has been started successfully on this machine with a program of the system.
- Aborting the signal after a session is returned ends it as close does.

### 3.7 `ToolingSession.workspace`

```typescript
readonly workspace: string
```

**Returns:** `string` — The absolute path of the root folder of the session's private copy; the claimed project's directory lies below it.

**Postconditions:**
- The copy is at the same path inside the sandbox as outside it, so a path a tool writes points to the same file for the caller.
- A language's hook reads the files a tool wrote below it without following links.
- Nothing exists there after close.

### 3.8 `ToolingSession.run`

```typescript
run(request: ToolingRequest): Promise<ToolingResult>
```

**Parameters:**
- `request: ToolingRequest` — A program, its arguments and a time limit.

**Returns:** `Promise<ToolingResult>` — The exit code and output of the program run in the claimed project's directory below the workspace; exitCode null with the reason in stderr when it was not run, was ended or produced more output than is kept.

**Errors:**
- `none thrown` when A program that cannot be located or is not allowed, a request on a closed session and a second request while one runs are answered in the result.

**Postconditions:**
- The program is a bare name found on the search path outside the repository and the root, or a './' path inside the project's directory of the copy; any other form is not run.
- It runs inside the sandbox and is ended, with what it started, when its time limit passes; on macOS a program that deliberately detached and left the copy may survive.
- Output is kept up to 64 MiB in each stream; beyond that the result says so and carries no exit code.

### 3.9 `ToolingSession.close`

```typescript
close(): Promise<{ readonly checkoutUnchanged: boolean }>
```

**Returns:** `Promise<{ readonly checkoutUnchanged: boolean }>` — Whether the files and links of the scope's root are as they were when copied.

**Errors:**
- `none thrown` when Any failure to confirm the root's state answers checkoutUnchanged false.

**Postconditions:**
- It is safe while a request runs: that request and what it started are ended before the check, except, on macOS, a program that deliberately detached and left the private copy, which stays inside the sandbox.
- The session's folder, the private copy included, is removed.
- Calling it again gives the same answer.

## 4. Data model changes

### 4.1 `ResolutionPermissionSetting, PermissionSettingReader, ToolingScope, ToolingPlatform, PermissionGate, PermissionGateFactory, PermissionGateFactoryProvider` — new

The sc9 types exactly as sketched, in the language-coverage module, with the provider exported as permissionGateFactoryProvider. The 'permission-off' refusal says how to allow it: turn on allowProjectTooling for this repository on its settings screen or through repo.settings.set, and that doing so runs the repository's own build code with network access, which includes services listening on this machine, that a tool installed in a home folder can read the folder holding that tool version, and that on macOS a program that deliberately detaches can keep running after a review ends.

**Call sites:**
- `src/daemon/steps/build-step/command-setting.ts:36-47`

### 4.2 `RepoConfigEntry.allowProjectTooling and its settings row` — field-add

An optional boolean on the repository's entry, false when absent, with a local boolean row labelled 'Allow project tooling' in the Review group, whose description says what allowing it runs and with what reach, the accepted limits included. The row is the last of the Review group: it comes after the rows the advisory Story adds there, whichever of the two Stories is built first. The existing validation of boolean rows applies. The shared catalogue fixture and row tests gain the row; the screens show it through the Review section the stop-decision design adds.

**Call sites:**
- `src/config/repo-fields.ts:42-101`
- `src/config/repo-fields.ts:175-200`
- `src/workflow/config/repo-config-store.ts:109`

### 4.3 `platform rule` — new

Native Windows and any system other than Linux and macOS are refused. On Linux the kernel's release text is read from /proc/sys/kernel/osrelease: a text that names WSL2 is the second subsystem, a text that names Microsoft without it is treated as the first subsystem and refused, any other text is Linux, and a text that cannot be read is refused. A supported platform that is not on the proven list is refused as not yet proven.

**Call sites:**
- `/proc/sys/kernel/osrelease`

### 4.4 `session folder, private copy and copied bytes record` — new

Each session makes a new owner-only folder with the gate's own name prefix 'tooling-' under the daemon's temporary area, outside the repository and the root. It holds an owner record naming the daemon process that made it and when, the copy of the root, which is the workspace, and a separate folder for the tool's home, caches and temporary files. The copy receives the root's files and links, leaving out folders named .git, .hg, .svn, node_modules, .venv and __pycache__. Links are copied as links; a link whose target is an absolute path inside the root is written to point to the same place inside the copy, and a link that points elsewhere is copied unchanged. Each file's digest is taken from the bytes written to the copy and each link's original target is recorded. A copy over 2 GiB or 200,000 files is refused. close reads the root again and compares with that record.

**Call sites:**
- `src/workflow/security-review/audit-workspace.ts:405-434`
- `src/shared/paths.ts:51`

### 4.5 `cleanup of abandoned session folders` — new

When a session is made, folders in the temporary area that carry the 'tooling-' prefix are looked at, and one is removed only when its owner record names a process that is no longer running. One with the prefix and no readable owner record is removed only when it is more than a day old. Folders with any other name, such as audit folders and review snapshots, are never touched, and neither is a folder of a session whose process runs. A process number taken over by another process only keeps a folder longer.

**Call sites:**
- `src/workflow/security-review/audit-workspace.ts:405-434`
- `src/shared/paths.ts:51`

### 4.6 `toolchain folder` — new

For a program whose real file lies outside the listed system folders, one folder is chosen to be shown. The first choice applies when the program was found on the search path in a folder named bin and its real file lies under the lib or libexec folder of that bin folder's parent: the choice is that parent, so a package manager started through such a link, as npm is under a version manager, sees the interpreter beside it. The second choice follows the program to its real file: when that file lies in a folder named bin the choice is that folder's parent, otherwise it is the folder holding the file. Paths are compared after the links in their folders are resolved. A folder may not be shown when it is the filesystem root, a home folder, an ancestor of one, any folder lying directly under a home folder, a folder that holds the repository or the root, or lies on a Windows drive. The toolchain folder is the first of the two choices that applies and may be shown; when neither does, the request is not run. Only that folder is added to the view, read-only. The program is started by the path it was found at when that lies inside the toolchain folder, otherwise by its real path. Home folders are the current user's, each folder directly under the system's folder of home folders, and the administrator's. For a tool installed inside a home this is the recorded exception to hiding home folders: whatever is stored inside that one folder can be read, and everything else in home stays hidden.

**Call sites:**
- `src/daemon/tools/reviewed-repo-env.ts:265-270`

### 4.7 `sandbox view on Linux and WSL2` — new

Each request runs under bubblewrap in its own user, process, IPC and host-name namespaces, ending with its parent. The view is built from nothing: /usr, /etc and /opt read-only with the usual top-level links, the real target of the name resolver file, fresh /proc, /dev and empty temporary folders, the session's copy and home folder writable at the same paths as outside, and the toolchain folder read-only. The owner record is not in the view. A mount nested under a listed folder is covered with an empty folder unless it is the toolchain folder. The network is shared, so services listening on the machine's abstract local sockets and loopback addresses are reachable from inside; this is accepted.

**Call sites:**
- `/usr/bin/bwrap`
- `src/daemon/tools/reviewed-repo-env.ts:265-270`

### 4.8 `sandbox view on macOS` — new

Each request runs under a generated sandbox profile that denies everything and then allows: starting and signalling processes of the sandbox; reading /System without its volumes, /usr, /bin, /sbin, /Library without its keychains, /private/etc, /opt and the toolchain folder; reading and writing the session's copy and home folder; outbound network, name resolution and certificate checking. The keychain service is not allowed, and other mounts under a listed folder are denied by name. The request runs in its own process group; on timeout or close the group, its descendants and any process working inside the session folder are ended. A program that deliberately detaches into its own session and leaves the copy may survive; it stays inside the profile, with the same reading limits and the network. This is accepted and does not keep macOS off the proven list; the proof tries it and records the outcome.

**Call sites:**
- `https://code.claude.com/docs/en/sandboxing`
- `src/daemon/tools/shell-helper.ts:163-200`

### 4.9 `sandbox environment` — new

The reviewed-repository environment for the repository, with home, cache and temporary folders set to the session's own folder for them, registry token variables and any proxy value holding credentials removed, and under WSL2 the Windows interop variables removed. Under WSL2 a program resolved onto a Windows drive is not run, and the interop socket's folder is not in the view.

**Call sites:**
- `src/daemon/tools/reviewed-repo-env.ts:90-110`
- `src/daemon/tools/reviewed-repo-env.ts:265-270`

## 5. Diagrams

- [Sequence diagram](./sequence-diagram.html)

## 6. Interaction with shared contracts

| Contract | Role | How |
| :--- | :--- | :--- |
| `sc9` | implements | Implements the setting reader, the gates, the factory and its provider, adds the permission row, and builds the session folders, cleanup and sandboxes above. |
| `sc1` | consumes | Implements ToolingSessionProvider and ToolingSession as sc1 declares them: workspace is the root folder of the private copy, requests run in the claimed project's directory below it, and refusals use ToolingRefusal and SettingUnreadable. On macOS close cannot promise that a deliberately detached program has ended; this is the one stated exception to sc1's close ending anything running. |

## 7. Error paths

**Error cases**

- **The permission setting cannot be read or is not true or false.** (recoverable)
  - Detection: The strict entry read's failure and the value's type are checked when the gate is made.
  - Response: The gate carries the unreadable marker and every sessionFor refuses with 'setting-unreadable' and the reason.
  - User impact: Nothing runs on a permission that could not be read, and the user is told to fix it.
- **Permission is off or not set.** (recoverable)
  - Detection: The gate checks the value before looking at the platform, the root or the project.
  - Response: A 'permission-off' refusal with how to allow it and what that allows.
  - User impact: Nothing of the project runs by default.
- **The platform is unsupported or not yet proven, or on Linux the kernel does not say what it is.** (terminal)
  - Detection: The system name and, on Linux, the text of /proc/sys/kernel/osrelease are read and looked up in the platform rule and the proven list; a failed read counts as unsupported.
  - Response: An 'unavailable' refusal naming the platform and why.
  - User impact: Tooling never runs under a sandbox nobody has proven there.
- **The sandbox tool is missing or cannot start, for example because the system forbids unprivileged namespaces.** (recoverable)
  - Detection: A probe runs a system program inside the full view before any copy is made.
  - Response: An 'unavailable' refusal with the tool's message.
  - User impact: The user learns what to install or allow; nothing runs unsandboxed.
- **The root cannot be copied: unreadable files, a project outside the root, the temporary area inside the repository or root, or more than the size or file limits.** (recoverable)
  - Detection: Paths are resolved and compared first, and bytes and files are counted while copying.
  - Response: An 'unavailable' refusal naming the cause; the session folder is removed.
  - User impact: No run happens on an incomplete or misplaced copy.
- **A requested program cannot be located, leads into the repository or root, is in a form not allowed, is on a Windows drive, or needs a toolchain folder that may not be shown.** (recoverable)
  - Detection: The program is resolved on the search path and by its real path, the two choices of toolchain folder are derived from where it was found and where it really lies, and each is checked against the rules before the sandbox starts.
  - Response: A result with exitCode null and the reason, naming the folder that may not be shown; nothing is started.
  - User impact: The report names why the tool was not run, and for a tool placed directly in a home the user learns it must be installed in a folder of its own.
- **A request runs past its time limit or produces more output than is kept.** (recoverable)
  - Detection: A timer and a byte count on each stream.
  - Response: The request and what it started are ended, except a deliberately detached program on macOS; the result has exitCode null and says which limit.
  - User impact: A runaway tool cannot hang or flood the review.
- **The session is cancelled or closed while a request runs.** (recoverable)
  - Detection: The signal's abort event and the close call.
  - Response: The running request and what it started are ended, the root is checked and the session folder removed; on macOS a deliberately detached program that left the copy is not ended.
  - User impact: A cancelled review leaves no copy behind and, apart from the stated macOS case, no tool running.
- **The root's files or links changed during the session, or cannot be read again.** (terminal)
  - Detection: close recomputes digests and link targets and compares them with the record of copied bytes and original targets.
  - Response: checkoutUnchanged false.
  - User impact: The result of the run is discarded by the caller and the user is told.
- **A session folder cannot be removed, or the daemon died with sessions open.** (recoverable)
  - Detection: The removal's failure is caught; at a later session the cleanup finds a prefixed folder whose owner record names a process that is not running.
  - Response: The failure is logged and the owner-only folder is removed by a later cleanup; a prefixed folder without a readable record waits a day; the answer of close is unaffected.
  - User impact: No review result depends on the removal, and no other session's or feature's folder is removed.

**Edge cases**

| Input | Expected |
| :--- | :--- |
| A graph that is read from files, with permission off. | No session is asked for; the graph is established without running anything. |
| Permission on for one repository and another reviewed. | The other gate reads its own entry and refuses. |
| A scope whose root is a review snapshot and settingsRepo the registered repository. | The repository's permission applies; the copy is made from the snapshot; the repository's checkout is not in the view. |
| Tooling that writes into the project folder. | It writes into the copy; the root is unchanged, and the caller reads the new files below the workspace. |
| A link in the root whose target is an absolute path inside the root. | In the copy it points to the same place inside the copy; the root's link is unchanged and close compares it with the original target. |
| A link in the root pointing outside it, by an absolute or a climbing relative path. | Copied unchanged; inside the sandbox it reaches only what the view lists, and the owner record is not there. |
| A tool that starts a background process and exits, on Linux or WSL2. | The process ends with the sandbox. |
| On macOS, a program that starts a background process in its own group or working inside the session folder. | It is ended at close. |
| On macOS, a program that deliberately detaches into its own session and leaves the copy. | It may keep running inside the sandbox, with the same reading limits and the network, until it exits, the user ends it or the machine restarts; close's answer is unaffected. |
| On Linux or WSL2, a service on the machine listening on an abstract local socket or a loopback address. | A program in the sandbox can connect to it; this is accepted and stated in the permission guidance. |
| A .git folder or node_modules in the root. | Not copied. |
| A tool whose real file lies in the bin folder of a version folder several levels inside a home. | Only that version folder is visible, read-only; a file beside it stays unreadable. |
| npm installed by a version manager: the entry in the version folder's bin is a link to a script under that folder's lib. | The version folder is visible, so npm finds the interpreter in its bin; a file beside the version folder stays unreadable. |
| A launcher in a home's .local/bin that links to a script in a bin folder under .local/lib. | .local lies directly under the home and may not be shown, so the folder holding that tool under lib is shown instead. |
| A tool whose real file lies directly in a bin folder of a home, or for which both choices of folder lie directly under a home or are otherwise not allowed. | Not run, with the reason naming the folder. |
| A tool that needs an interpreter or runtime installed in a different folder of a home, such as a build tool with a separately installed Java. | Only the one derived folder is visible, so the tool fails to start; its own error is returned in the result. The rule is not widened. |
| A separate disk or network share mounted under /usr or /opt. | Covered with an empty folder unless the program's toolchain is on it, and then only that folder is visible. |
| Under WSL2, a PATH entry on a Windows drive, or a Windows executable copied into the project. | The first is not run; the second cannot be started. |
| A kernel text that names Microsoft without naming WSL2. | Refused as the first subsystem. |
| The temporary area holds an audit folder, a review snapshot and another running process's session folder when a session is made. | All three are left as they are. |
| A second request while one is running. | Refused in its result. |
| close called twice, or after cancellation. | The same answer. |

**Invariants to preserve**

- A setting that cannot be read is never treated as a default, as the strict entry read already behaves. [[c1]]
- A program inside the reviewed repository, or a link leading into it, is never started, as the existing program lookup enforces. [[c2]]
- The existing build gate and audit keep running programs as before; the sandbox is new code only the gate uses. [[c2]]
- A private folder is never created inside the repository, as the audit folder builder refuses, and the audit's own folders are not touched by the new cleanup. [[c3]]

## 8. Test strategy

**Test framework:** `node:test with node:assert/strict, run through npm test; sandbox proof tests are live tests gated behind INSRC_LIVE_TESTS=1, run on each platform they prove and reported as skipped elsewhere`

**Test levels**

- **unit** — Prove permission, platform, copy, cleanup and request rules without starting a sandbox.
  - Subjects: `the permission reader: absent, true, false, wrong type, unreadable file, another repository's value`, `the gate's refusals in order, with nothing copied or started without permission`, `platform identification from injected kernel texts: Linux, WSL2, a first-subsystem kernel, an unreadable text, macOS, Windows, unknown, and the proven list`, `the session folder: owner record, workspace, excluded folders, links, an absolute link inside the root rewritten into the copy, other links unchanged, limits, copied bytes and original targets recorded, change detection, project outside the root, temporary area inside the repository`, `cleanup: a prefixed folder of a dead process removed; a running process's folder, a recent prefixed folder without a record, an audit folder and any other name left; an old prefixed folder without a record removed`, `program rules: bare name, './' path, other forms, leading into the repository, Windows drive`, `the toolchain folder: the parent of the bin folder a program was found in when its real file lies under that parent's lib or libexec; otherwise, and when that parent may not be shown, the real file's bin parent or holding folder; links in folder paths resolved before comparing; each refusal: root, a home, an ancestor of a home, any folder directly under a home, a folder holding the repository or root; the path the program is started by`, `the generated bubblewrap arguments and macOS profile from fixed inputs: nested mounts covered, the copy at the same path, the owner record absent`, `the environment: tokens, credential proxies and interop variables removed, home and caches in the session folder`, `the settings row: validation, its place last in the Review group, catalogue, and that the permission-off guidance and the row's description state the accepted limits`
  - Fixtures: `temporary repositories and roots`, `injected platform, kernel text, mount table, list of home folders, process check and sandbox starter`, `temporary folder trees shaped like a version manager's and a home's .local layout, with links from bin into lib`, `temporary repo settings files`
- **integration** — Prove a session end to end with a stand-in sandbox starter.
  - Subjects: `session, workspace, a file the stand-in program writes read back below the workspace, run, timeout, output limit, concurrent request, cancellation during set-up and during a run, close twice, removal and abandoned-folder cleanup`
  - Fixtures: `a stand-in sandbox starter that records its arguments and runs scripted programs`
- **live** — Prove each platform's real sandbox before it is put on the proven list; run on Linux here and on the macOS and WSL2 virtual machines.
  - Subjects: `a program inside the sandbox cannot read a file in a home folder, on a separately mounted disk or on a network share, or the repository, and can write only into the session's folders`, `for a tool installed in a version folder inside a home, the tool runs and a marker file beside that folder stays unreadable`, `a launcher in a version folder's bin that links into its lib and needs an interpreter in that bin runs`, `a download over the network succeeds, with name lookup`, `on Linux and WSL2 a detached background process does not survive close`, `on macOS an ordinary background process and one working inside the copy end at close, and what happens to a deliberately detached one that leaves the copy is tried and recorded`, `under WSL2, the kernel text is as the platform rule expects, Windows drives are absent and a Windows program cannot be started by drive path, by a copied executable or with interop variables restored`, `on macOS, the keychain cannot be read`, `a real build tool already installed resolves a small project inside the sandbox`
  - Fixtures: `a marker file in home, beside a tool's version folder and on a mounted test disk`, `a temporary version folder inside a home with a launcher linking from bin into lib and its interpreter in bin`, `a small project for the tool`, `a Windows executable for the subsystem test`
- **contract** — Compile-time proof of the sc9 shapes.
  - Subjects: `the gate is a ToolingSessionProvider, its sessions satisfy ToolingSession with workspace, ToolingScope, ToolingPlatform, factory and provider shapes, and allowProjectTooling is a RepoConfigEntry key`
  - Fixtures: `a file under src/workflow/language-coverage/__type-tests__ whose @ts-expect-error lines must each be a real error`

**Acceptance mapping**

| Criterion | Proving tests |
| :--- | :--- |
| `ac18` | `permission-gate.test.ts: with no permission the session is refused with how to enable it, and nothing is copied or started` |
| `ac19` | `tooling-session.test.ts: a run happens in the copy, its output file is read below the workspace and close reports the root unchanged, and changed when it was altered`, `toolchain-folder.test.ts: a launcher linking from a version folder's bin into its lib shows that version folder`, `sandbox.live.test.ts: a real tool resolves a small project inside the sandbox and the root is unchanged` |
| `ac20` | `permission-gate.test.ts: permission on one repository leaves another refused` |
| `ac21` | `permission-gate.test.ts: a files project is gathered with permission off and no session is asked for` |
| `ac51` | `platform.test.ts: native Windows, a first-subsystem kernel and an unreadable kernel text are refused with the reason, and an unproven platform is refused`, `sandbox.live.test.ts: tooling runs isolated on each platform the proven list names` |
| `ac52` | `sandbox.live.test.ts: home, other disks, shares and Windows drives cannot be read, a Windows program cannot be started, and a download succeeds`, `sandbox.live.test.ts: only a home-installed tool's version folder is readable, and a marker beside it is not`, `toolchain-folder.test.ts: a folder directly under a home is never shown, and a launcher under .local shows only its own tool's folder`, `sandbox-view.test.ts: the generated view lists only the allowed folders and covers nested mounts` |

## 9. Migration

**State before:** Nothing runs a project's own tooling to establish a dependency graph under permission: the audit runs package managers from a private folder under src/workflow/security-review/audit-workspace.ts with a rebuilt environment from src/daemon/tools/reviewed-repo-env.ts, which limits what is passed in and not what can be read. There is no permission setting and no sandbox (s1 analyze bundles).

**State after:** The language-coverage module also holds the permission gate: a per-repository setting off by default, last in the Review group; session folders with the gate's own prefix and owner record, holding the private copy and the record of copied bytes; sandboxes on Linux, WSL2 and macOS built from listed folders and the rule for a tool's own folder; a recorded list of proven platforms, cancellation and cleanup that removes only the gate's abandoned folders. Existing program running is unchanged and nothing in a review calls the gate yet.

**Zero downtime:** yes — **Data rewrite:** no

**Steps**

1. Add the sc9 types, the permission setting row and reader, the gate's refusals with the stated limits and platform identification, with an empty proven list and their tests; this needs the s1 module and the Review group. — ↩ rollbackable
2. Add the session folder with its owner record and private copy, the session and its workspace, cancellation and cleanup, with tests against a stand-in sandbox starter. — ↩ rollbackable
3. Add the toolchain folder rule, the Linux sandbox and its proof tests; when they pass here, add Linux to the proven list with the recorded evidence. — ↩ rollbackable
4. Add the Windows Subsystem for Linux 2 protections and run the proof tests on that virtual machine; add it to the proven list only when they pass. — ↩ rollbackable _(needs: `the user's Windows virtual machine with the subsystem`)_
5. Add the macOS sandbox and run the proof tests on the macOS virtual machine; add it to the proven list when the tests it must pass do, recording what happens to a deliberately detached program. — ↩ rollbackable _(needs: `the user's macOS virtual machine`)_

**Backward compat:** The settings protocol gains one boolean key in the Review group; existing entries need no change and the permission is off for all of them. The existing audit, build gate and tools run programs as before.

## 10. Alternatives considered

### 10.1 a1: A private copy run inside a view built only from what is listed — **CHOSEN**

The sandbox shows listed system folders, the program's own toolchain folder and the private copy, and nothing else of the disk.

The gate copies the root into an owner-only folder under the daemon's temporary area, recording the bytes it copies, and runs each request in an operating system sandbox whose view is built from an allow list: on Linux and WSL2 a bubblewrap root assembled from system folders, the toolchain folder and the copy, and on macOS a sandbox profile that denies everything and then allows the same. Home folders, other disks, shares and Windows drives are absent because nothing lists them; mounts nested inside a listed folder are covered. The network is shared. A platform is switched on only when it is on a recorded list added after its proof tests passed.

### 10.2 a2: Show the whole disk read-only and hide a list of places

The filesystem is visible read-only except for home folders, temporary and runtime folders and each other mount found, which are replaced by empty ones.

As the first shape, but the sandbox starts from the whole filesystem read-only, replaces home folders, temporary and runtime folders with empty ones, and reads the mount table to hide other disks, shares and Windows drives; the macOS profile allows reading and denies the same places.

**Rejected because:** Whatever its list of hidden places forgets stays readable, including data and credential stores outside home, on top of the limits the chosen shape shares.

### 10.3 a3: Run tooling in a container

Each session runs in a container built from a maintained image with only the private copy mounted.

The gate copies the root and runs requests in a container from an image maintained for each language, with the copy mounted and the network on. Platforms without a container engine are refused.

**Rejected because:** Needs a container engine and maintained images no Story asks for, resolves with other tool versions than the project's and would run Linux tools on macOS.

## 11. References

- **[[c1]]** `code` `src/daemon/steps/build-step/command-setting.ts:41` — "export function readBuildCommandSetting(repoPath: string, configPath: string = repoConfigPath()): BuildCommandSetting | undefined {"
- **[[c2]]** `code` `src/daemon/tools/reviewed-repo-env.ts:102` — "export function reviewedRepoEnvironment(reviewedRepo: string, parent: NodeJS.ProcessEnv = process.env): NodeJS.ProcessEnv {"
- **[[c3]]** `code` `src/workflow/security-review/audit-workspace.ts:407` — "export function buildAuditWorkspace(repoPath: string, manager: AuditableManager, manifestDir: string, parentDir: string = PATHS.tmp, requirements?: RequirementsSnapshot): AuditWorkspaceResult {"
- **[[c4]]** `doc` `https://code.claude.com/docs/en/sandboxing`
- **[[c5]]** `prior-artifact` `.insrc/artifacts/HLD-e2b0c8b9b30b6a93.json`
- **[[c6]]** `prior-artifact` `.insrc/artifacts/DEF-e2b0c8b9b30b6a93.json`
- **[[c7]]** `doc` `docs/plans/language-coverage-decisions.md:52` — "11. **WSL2:** the Windows drives are hidden wherever they are mounted, and it is tested that"
- **[[c8]]** `doc` `docs/plans/language-coverage-decisions.md:146` — "23. **Local services:** on Linux and WSL2 the shared network also exposes the machine's abstract"
- **[[c9]]** `doc` `docs/plans/language-coverage-decisions.md:148` — "24. **macOS leftover programs:** macOS is switched on once its other protections are proven, even"
- **[[c10]]** `doc` `docs/plans/language-coverage-decisions.md:152` — "25. **Tools installed in a home folder:** the sandbox may read, read-only, only the one folder that"
- **[[c11]]** `code` `src/workflow/security-review/audit-workspace.ts:415` — "created = mkdtempSync(join(parentDir, 'security-audit-'));"

## Citations

- **[[c1]]** `code` `src/daemon/steps/build-step/command-setting.ts:41` — "export function readBuildCommandSetting(repoPath: string, configPath: string = repoConfigPath()): BuildCommandSetting | undefined {"
- **[[c2]]** `code` `src/daemon/tools/reviewed-repo-env.ts:102` — "export function reviewedRepoEnvironment(reviewedRepo: string, parent: NodeJS.ProcessEnv = process.env): NodeJS.ProcessEnv {"
- **[[c3]]** `code` `src/workflow/security-review/audit-workspace.ts:407` — "export function buildAuditWorkspace(repoPath: string, manager: AuditableManager, manifestDir: string, parentDir: string = PATHS.tmp, requirements?: RequirementsSnapshot): AuditWorkspaceResult {"
- **[[c4]]** `doc` `https://code.claude.com/docs/en/sandboxing`
- **[[c5]]** `prior-artifact` `.insrc/artifacts/HLD-e2b0c8b9b30b6a93.json`
- **[[c6]]** `prior-artifact` `.insrc/artifacts/DEF-e2b0c8b9b30b6a93.json`
- **[[c7]]** `doc` `docs/plans/language-coverage-decisions.md:52` — "11. **WSL2:** the Windows drives are hidden wherever they are mounted, and it is tested that"
- **[[c8]]** `doc` `docs/plans/language-coverage-decisions.md:146` — "23. **Local services:** on Linux and WSL2 the shared network also exposes the machine's abstract"
- **[[c9]]** `doc` `docs/plans/language-coverage-decisions.md:148` — "24. **macOS leftover programs:** macOS is switched on once its other protections are proven, even"
- **[[c10]]** `doc` `docs/plans/language-coverage-decisions.md:152` — "25. **Tools installed in a home folder:** the sandbox may read, read-only, only the one folder that"
- **[[c11]]** `code` `src/workflow/security-review/audit-workspace.ts:415` — "created = mkdtempSync(join(parentDir, 'security-audit-'));"
