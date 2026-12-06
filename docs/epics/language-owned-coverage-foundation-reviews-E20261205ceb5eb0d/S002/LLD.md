<!-- insrc:artifact LLD-ceb5eb0d010941f0-s2 -->

# LLD: STORY-ceb5eb0d010941f0-s2 — Project tooling runs only with explicit permission

## Summary

**Epic:** `language-owned-coverage-foundation-reviews`
**HLD base run:** `wf-1796474811055-9c4l91`
**HLD effective hash:** `f5839fc48dbc...`

This Story builds the gate that decides whether a repository's own tools may run. With no permission, or one that cannot be read, or on a platform nobody has proven, nothing of the project is copied or started and the refusal says how to enable it. With permission on a proven platform, each request runs in a private copy of the tree inside an operating-system view that shows only listed system folders, the one folder holding the tool, and the copy; home folders, other disks, shares and Windows drives are not visible and the network stays shared. Nothing calls the gate yet and no platform is on the proven list until it has passed its proof on a real machine.

## Contents

1. [HLD context](#1-hld-context)
2. [Contract details](#2-contract-details)
3. [Data model changes](#3-data-model-changes)
4. [Diagrams](#4-diagrams)
5. [Interaction with shared contracts](#5-interaction-with-shared-contracts)
6. [Error paths](#6-error-paths)
7. [Test strategy](#7-test-strategy)
8. [Migration](#8-migration)
9. [Alternatives considered](#9-alternatives-considered)
10. [References](#10-references)

## 1. HLD context

> See **HLD-ceb5eb0d010941f0** § 2. Framework summary

**Rollout phase:** Phase B: independent services
**Owns:** `sc5` (Tooling permission gate)
**Consumes:** `sc1` (Language unit and handlers), `sc2` (Coverage ledger vocabulary), `sc3` (Coordinate, source, graph and version model), `sc4` (Per-repository review settings)

**Adjacent scope (owned by other stories — do NOT implement here):**
- `s1`: Reworking the existing module and its draft test units to the handler contract, including removal of the shared marker catalogue and any shared file-name rule; the description schema and its checker; the registry's refusal messages; the shipped list of units; the schema-version rule; the semver, Go module and custom orderings; how the review settings record is stored under the repository's own entry in the daemon's settings file, validated on read and written on the existing serialised writer queue with a new typed writer beside the flat key writer. — owns `sc1`, `sc2`, `sc3`, `sc4`
- `s3`: Running machine tools from outside the repository and reading pinned versions; the model service behind PatternModel and which model role it uses; the check that each generated pattern is a valid, bounded pattern; the comparison of default and generated matches and the hold; when new patterns are generated; and the trial of generation against a real model that must succeed before generated patterns are relied on, with the design reworked if it fails. — owns `sc6`
- `s4`: How the walk visits a root; how the .gitignore and committed-file rules, the source-control folders, the per-project never-entered folders and the link rules are applied and recorded; how projects found only by generated patterns are settled before they are checked; how approved not-source patterns are matched; how a handler is guarded, bounded in time, abandoned and cancelled. — owns `sc7`
- `s5`: The rules that put each entry under exactly one heading, heading wording, the per-host tally, the naming of skipped content and generated patterns, the all-covered line, the rendered text and its escaping. — owns `sc8`
- `s6`: Which causes stop and which are declared limits, the wording of what is missing, and the Review settings surface in both IDE clients that shows permission, mirrors, private name patterns, approved not-source patterns and pending pattern approvals together, lets the user change them and ask for regeneration, and is the only way a person records an approval. — owns `sc9`
- `s7`: The advisory service and batching, the source-to-outcome rules including private name patterns and how an undeclared registry is explained, matching a version against a range with the language's comparer, retry, timeout and cancellation. — owns `sc10`
- `s8`: How the commit's objects are written without a checkout; how links, submodules and large-file pointers are materialised or recorded as unavailable; how named files are checked and copied; how left-out content is listed; where the folder lives and how abandoned ones are removed; keeping the registered repository's path on the copy so that repository's settings apply; keeping the freshness pause for named files; the translation of the analyze tools' paths and the confirmation of findings against the snapshot's files. — owns `sc11`
- `s9`: The order of the audit; how each advisory outcome and each left-out path becomes a ledger entry; changing the review rounds and report to run on the snapshot and take a complete audit; the failed answer and the record kept in the repository; cancellation through the step; and removing the handler's call to the previous collector, with no flag. The previous collector stays in the repository unused by the review. — owns `sc12`
- `s10`: The case list and example layout with its required cases, how a missing tool, model or service makes a case skipped, the rule that completeness needs every case passed, the check that no credential reaches a generation prompt, the stand-in advisory transport and the report language epics attach to their approvals. — owns `sc13`
- `s11`: Switching the build gate, package tool and analyzer to the registry after TypeScript support is fully built: asking the tool's version in the repository and using that version's listed commands, running each language's typecheck and tests where languages share a folder, per-language command settings that override them, keeping explicitly set commands, the package tool's error for an unsupported language, the analyzer's unknown test status, and the tests that pin today's behaviour until the switch.

## 2. Contract details

**Surface level:** internal-shared

### 2.1 `PermissionGateFactoryProvider.create`

```typescript
create(parts: { readonly settings: ReviewSettingsStore }): PermissionGateFactory
```

**Parameters:**
- `parts: { readonly settings: ReviewSettingsStore }` — Where the permission is read from: the review settings store of sc4.

**Returns:** `PermissionGateFactory` — A factory of gates that read the permission through the given store.

**Postconditions:**
- The proven platforms and the sandbox rules are the same for every store.
- A second provider over injected platform, kernel text, process check and sandbox starter exists for tests; the shipped one uses the real ones.

### 2.2 `PermissionGateFactory.forScope`

```typescript
forScope(scope: ToolingScope): PermissionGate
```

**Parameters:**
- `scope: ToolingScope` — The registered repository whose permission counts, and the tree the private copy is made from.

**Returns:** `PermissionGate` — A gate for that scope.

**Preconditions:**
- settingsRepo is a registered repository; the daemon method that asks for the gate checks that.

**Postconditions:**
- The permission that counts is that of scope.settingsRepo even when scope.root is another tree, such as a review snapshot.
- Makes no copy, reads no setting and starts nothing: the gate reads the permission when asked.

### 2.3 `PermissionGateFactory.provenPlatforms`

```typescript
provenPlatforms(): readonly ToolingPlatform[]
```

**Returns:** `readonly ToolingPlatform[]` — The platforms recorded in the code as proven.

**Postconditions:**
- The list is empty until a platform's live proof has passed on a real machine, and a platform is added only with its dated evidence in the proof record.
- A test requires that every listed platform has an evidence entry in the proof record.
- For macOS the outcome of a deliberately detached program is recorded in the evidence; it is not one of the tests that must pass.

### 2.4 `PermissionGate.permitted`

```typescript
readonly permitted: boolean | SettingUnreadable
```

**Returns:** `boolean | SettingUnreadable` — Whether the repository's owner allowed project tooling, as the settings record says now.

**Postconditions:**
- Read from ReviewSettingsStore.read(settingsRepo) each time it is read, so it is never older than the record.
- False when the record, the entry or the key is absent; the unreadable marker when the record cannot be read, never false or true.
- No global value and no other repository's value is used.

### 2.5 `PermissionGate.sessionFor`

```typescript
sessionFor(directory: string, signal?: AbortSignal): Promise<ToolingSession | ToolingRefusal>
```

**Parameters:**
- `directory: string` — The project's directory below scope.root, written as ClaimedProject.directory writes it (with '/' separators, a trailing '/' allowed); an empty string is the root itself.
- `signal: AbortSignal` _(optional)_ — Cancels the session at any time.

**Returns:** `Promise<ToolingSession | ToolingRefusal>` — A session over a fresh private copy of the scope's root, or a refusal: 'setting-unreadable', 'permission-off' with how to enable it, or 'unavailable' with why no isolated session can be made.

**Postconditions:**
- Never rejects: every failure is a refusal.
- The checks run in this order, each before anything after it: the permission, cancellation, the platform rule and proven list, the sandbox probe, the directory, the cleanup of abandoned folders, the copy.
- Without permission nothing of the project is copied, read for running or started; permission-off carries how to enable it and what that allows.
- A session is returned only on a proven platform and after a system program has started successfully inside the full sandbox view on this machine.
- A directory that is absolute, climbs out of the root, does not exist as a folder in the root, or resolves outside it by a link is refused as 'unavailable'.
- A change of permission applies to sessions made afterwards; a session already open runs to its close.
- Aborting the signal after a session is returned ends it as close does.

### 2.6 `ToolingSession.workspace`

```typescript
readonly workspace: string
```

**Returns:** `string` — The absolute path of the root folder of the session's private copy; the project's directory lies below it.

**Postconditions:**
- The copy is at the same path inside the sandbox as outside it, so a path a tool writes points to the same file for the caller.
- A language's handler reads the files a tool wrote below it without following links.
- Nothing exists there after close.

### 2.7 `ToolingSession.run`

```typescript
run(request: ToolingRequest): Promise<ToolingResult>
```

**Parameters:**
- `request: ToolingRequest` — A program, its arguments and a time limit.

**Returns:** `Promise<ToolingResult>` — The exit code and output of the program run in the project's directory of the copy; exitCode null with the reason in stderr when it was not run, was ended, or produced more output than is kept.

**Preconditions:**
- The session is open and no other request is running.

**Postconditions:**
- Never rejects: a program that cannot be located or is not allowed, a time limit that is not a whole number of milliseconds from 1 to 2147483647, a request on a closed session and a second request while one runs are answered in the result.
- The program is a bare name found on the search path outside the repository and the root, or a './' path inside the project's directory of the copy; any other form is not run.
- It runs inside the sandbox and is ended, with what it started, when its time limit passes or the session is cancelled; on macOS a program that deliberately detached and left the copy may survive.
- Output is kept up to 64 MiB in each stream; beyond that the result says so and carries no exit code.
- A tool that writes into the project folder writes into the copy; the root is unchanged.

### 2.8 `ToolingSession.close`

```typescript
close(): Promise<{ readonly checkoutUnchanged: boolean }>
```

**Returns:** `Promise<{ readonly checkoutUnchanged: boolean }>` — Whether the files and links of the scope's root are as they were when copied.

**Postconditions:**
- Never rejects: any failure to confirm the root's state answers checkoutUnchanged false.
- A running request and what it started are ended before the check, except, on macOS, a program that deliberately detached and left the copy, which stays inside the sandbox.
- The root is read again and compared with the record of copied bytes: the set of paths, each file's digest and each link's target.
- The session's folder, the private copy included, is removed.
- Calling it again gives the same answer.

## 3. Data model changes

### 3.1 `ToolingPlatform, ToolingScope, PermissionGate, PermissionGateFactory, PermissionGateFactoryProvider` — new

The sc5 types exactly as sketched, in a new tooling folder of the language-coverage module, with the provider exported as permissionGateFactoryProvider. The 'permission-off' refusal says how to enable permission: turn on project tooling for this repository in its Review settings in the IDE, and that doing so runs the repository's own build code with network access, which includes services listening on this machine, that a tool installed in a home folder can read the folder holding that tool version, and that on macOS a program that deliberately detaches can keep running after a review ends. The screen and its wording belong to the settings Story.

**Call sites:**
- `src/workflow/language-coverage/unit.ts`

### 3.2 `platform rule` — new

Native Windows and any system other than Linux and macOS are refused. On Linux the kernel's release text is read from /proc/sys/kernel/osrelease: a text that names WSL2 is the second subsystem, a text that names Microsoft without it is treated as the first subsystem and refused, any other text is Linux, and a text that cannot be read is refused. A supported platform that is not on the proven list is refused as not yet proven.

**Call sites:**
- `/proc/sys/kernel/osrelease`

### 3.3 `session folder, private copy and record of copied bytes` — new

Each session makes a new owner-only folder with the gate's own name prefix 'tooling-' under the daemon's temporary folder (not the managed temporary area, whose removal is disabled), outside the repository and the root. It holds an owner record naming the daemon process that made it and when, the copy of the root, which is the workspace, and a separate folder for the tool's home, caches and temporary files. The copy receives the root's files and links and leaves out only the folders named .git, .hg and .svn, the source-control folders: no other name is left out, because choosing one would be a language decision. A file or link type other than a regular file, a folder or a link refuses the session. Modes of files and folders are kept so a project's own scripts stay runnable. Links are copied as links; a link whose target is an absolute path inside the root is written to point to the same place inside the copy, and a link that points elsewhere is copied unchanged. Each file's digest is taken from the bytes written to the copy and each link's original target is recorded. A copy over 2 GiB or 200,000 files is refused, so a root that holds a large installed-dependency folder gets no session. close reads the root again and compares paths, digests and link targets with that record.

**Call sites:**
- `src/workflow/security-review/audit-workspace.ts`
- `src/shared/paths.ts`

### 3.4 `cleanup of abandoned session folders` — new

When a session is made, folders in the temporary area that carry the 'tooling-' prefix are looked at, and one is removed only when its owner record names a process that is no longer running. One with the prefix and no readable owner record is removed only when it is more than a day old. Folders with any other name, such as audit folders and review snapshots, are never touched, and neither is a folder of a session whose process runs. A process number taken over by another process only keeps a folder longer.

**Call sites:**
- `src/workflow/security-review/audit-workspace.ts`
- `src/shared/paths.ts`

### 3.5 `toolchain folder` — new

For a program whose real file lies outside the listed system folders, one folder is chosen to be shown. The first choice applies when the program was found on the search path in a folder named bin and its real file lies under the lib or libexec folder of that bin folder's parent: the choice is that parent, so a package manager started through such a link, as npm is under a version manager, sees the interpreter beside it. The second choice follows the program to its real file: when that file lies in a folder named bin the choice is that folder's parent, otherwise it is the folder holding the file. Paths are compared after the links in their folders are resolved. A folder may not be shown when it is the filesystem root, a home folder, an ancestor of one, any folder lying directly under a home folder, a folder that holds the repository or the root, or lies on a Windows drive. The toolchain folder is the first of the two choices that applies and may be shown; when neither does, the request is not run and the result names the folder. Only that folder is added to the view, read-only. For a tool installed inside a home this is the recorded exception to hiding home folders: whatever is stored inside that one folder can be read, and everything else in home stays hidden.

**Call sites:**
- `src/daemon/tools/reviewed-repo-env.ts`

### 3.6 `sandbox starter and views` — new

One seam starts a request in the sandbox and is replaced in tests by a stand-in that records its arguments. On Linux and Windows Subsystem for Linux 2 the starter runs each request under bubblewrap in its own user, process, IPC and host-name namespaces, ending with its parent. The view is built from nothing: /usr, /etc and /opt read-only with the usual top-level links, the real target of the name resolver file, fresh /proc, /dev and empty temporary folders, the session's copy and home folder writable at the same paths as outside, and the toolchain folder read-only. The owner record is not in the view. A mount nested under a listed folder is covered with an empty folder unless it is the toolchain folder. On macOS each request runs under a generated profile that denies everything and then allows: starting and signalling processes of the sandbox; reading /System without its volumes, /usr, /bin, /sbin, /Library without its keychains, /private/etc, /opt and the toolchain folder; reading and writing the session's copy and home folder; outbound network, name resolution and certificate checking. The keychain service is not allowed and other mounts under a listed folder are denied by name. The request runs in its own process group through the existing managed process runner; on timeout or close the group, its descendants and any process working inside the session folder are ended. The network is shared, so on Linux and the subsystem services on the machine's abstract local sockets and loopback addresses are reachable from inside; this is accepted.

**Call sites:**
- `/usr/bin/bwrap`
- `src/daemon/tools/shell-helper.ts`

### 3.7 `sandbox environment` — new

The reviewed-repository environment for the repository, with home, cache and temporary folders set to the session's own folder for them, registry token variables and any proxy value holding credentials removed, and under the subsystem the Windows interop variables removed. Under the subsystem a program resolved onto a Windows drive is not run, and the interop socket's folder is not in the view. The program lookup that refuses a program leading into the repository is applied to the root as well.

**Call sites:**
- `src/daemon/tools/reviewed-repo-env.ts`

### 3.8 `proven platform list and proof record` — new

A frozen list in the module, empty when first built, and a proof record in the program's plan documents that names, for each platform, the machine it was proven on, the date, the live proof tests that passed and, for macOS, what a deliberately detached program did. A platform is added to the list in the same change that adds its evidence. Linux is proven on the developer machine; macOS and the Windows Subsystem for Linux 2 are proven on the virtual machines and stay refused until then.

**Call sites:**
- `docs/plans/language-coverage-decisions.md`

## 4. Diagrams

- [Sequence diagram](./sequence-diagram.html)

## 5. Interaction with shared contracts

| Contract | Role | How |
| :--- | :--- | :--- |
| `sc5` | implements | Implements the permission gate, its factory and its provider as sketched: the permission read from the settings record, the proven-platform list, and sandboxed sessions over a private copy of the scope's root. |
| `sc1` | consumes | Implements ToolingSessionProvider and ToolingSession as sc1 declares them and returns ToolingRefusal with its three reasons: workspace is the root folder of the private copy, requests run in the project's directory below it, and a refusal that carries a setting problem uses the SettingUnreadable detail. On macOS close cannot promise that a deliberately detached program has ended; this is the one stated exception. |
| `sc4` | consumes | Reads allowProjectTooling through ReviewSettingsStore.read and treats SettingUnreadable as a refusal. Never writes the setting: the settings Story's screen is the only way a person changes it. |
| `sc2` | consumes | Writes no ledger entry. The refusal's detail is the text its caller puts in the tooling-refused entry's detail and what would resolve it. |

## 6. Error paths

**Error cases**

- **The permission record cannot be read: the settings file is unreadable or malformed, or the review value or its tooling field has the wrong shape.** (recoverable)
  - Detection: ReviewSettingsStore.read answers SettingUnreadable when the gate asks for the permission at the start of sessionFor.
  - Response: A 'setting-unreadable' refusal carrying the store's detail; nothing is copied or started.
  - User impact: Nothing runs on a permission that could not be read, and the person is told which setting to fix.
- **The permission is off or was never set for the repository.** (recoverable)
  - Detection: The gate checks the value first, before the signal, the platform, the directory or the root.
  - Response: A 'permission-off' refusal that says how to enable permission and what enabling allows, including the accepted limits.
  - User impact: Nothing of the project runs by default, and the report can tell the person what to turn on.
- **The platform is not supported: native Windows, any system other than Linux and macOS, the first Windows Subsystem for Linux, or a Linux whose kernel text cannot be read.** (terminal)
  - Detection: The system name and, on Linux, the text of /proc/sys/kernel/osrelease are read and looked up in the platform rule; a failed read counts as unsupported.
  - Response: An 'unavailable' refusal naming the platform and why.
  - User impact: Tooling never runs under a protection nobody designed for that platform.
- **The platform is supported but is not on the proven list.** (terminal)
  - Detection: The identified platform is looked up in the recorded list of proven platforms.
  - Response: An 'unavailable' refusal saying the platform is not yet proven.
  - User impact: Tooling stays off on macOS and the subsystem until their proofs passed on a real machine.
- **The sandbox program is missing or cannot start, for example because the system forbids unprivileged namespaces.** (recoverable)
  - Detection: A probe starts a system program inside the full view before any copy is made and reports its failure.
  - Response: An 'unavailable' refusal with the tool's own message.
  - User impact: The person learns what to install or allow; nothing runs outside a sandbox.
- **The caller cancels while the session is being made.** (recoverable)
  - Detection: The signal's abort state is checked before the platform rule and between steps of the copy.
  - Response: An 'unavailable' refusal saying it was cancelled; a half-made session folder is removed.
  - User impact: A cancelled review leaves no copy behind.
- **The directory is absolute, climbs out of the root, is not a folder in the root, or resolves outside it by a link.** (terminal)
  - Detection: The directory is joined to the root and both are resolved step by step and compared.
  - Response: An 'unavailable' refusal naming the directory.
  - User impact: A project outside the scope never gets a session.
- **The root cannot be copied: a file cannot be read, a file is a socket, device or pipe, the temporary folder lies inside the repository or the root, the disk is full, or the copy would pass 2 GiB or 200,000 files.** (recoverable)
  - Detection: Paths are resolved and compared first; bytes and files are counted and every error of a read or write is caught while copying.
  - Response: An 'unavailable' refusal naming the cause; the session folder is removed.
  - User impact: No run happens on an incomplete or misplaced copy; a root with a very large installed-dependency folder gets no session and the refusal says so.
- **A requested program cannot be located, leads into the repository or root, is in a form not allowed, is on a Windows drive, or needs a toolchain folder that may not be shown.** (recoverable)
  - Detection: The program is resolved on the search path and by its real path, the two choices of toolchain folder are derived and each is checked against the rules before the sandbox starts.
  - Response: A result with exitCode null and the reason in stderr, naming the folder that may not be shown; nothing is started.
  - User impact: The report names why the tool was not run, and for a tool placed directly in a home folder the person learns it must be installed in a folder of its own.
- **A request has a time limit that is not a whole number of milliseconds from 1 to 2147483647.** (recoverable)
  - Detection: The request is validated before the program is resolved.
  - Response: A result with exitCode null naming the limit.
  - User impact: A bad limit cannot make a timer fire at once or never.
- **A request runs past its time limit or produces more output than is kept.** (recoverable)
  - Detection: A timer and a byte count on each stream.
  - Response: The request and what it started are ended, except a deliberately detached program on macOS; the result has exitCode null, timedOut where it applies, and says which limit.
  - User impact: A runaway tool cannot hang or flood the review.
- **A second request is made while one runs, or a request is made on a closed session.** (recoverable)
  - Detection: The session keeps whether a request is running and whether it is closed.
  - Response: A result with exitCode null saying why; the running request is unaffected.
  - User impact: Requests never overlap in one copy.
- **The session is cancelled or closed while a request runs.** (recoverable)
  - Detection: The signal's abort event and the close call.
  - Response: The running request and what it started are ended, the root is checked and the session folder removed; on macOS a deliberately detached program that left the copy is not ended.
  - User impact: A cancelled review leaves no copy behind and, apart from the stated macOS case, no tool running.
- **The root's files or links changed during the session, or cannot be read again.** (terminal)
  - Detection: close lists the root again and compares paths, digests and link targets with the record of copied bytes; a failed read counts as changed.
  - Response: checkoutUnchanged false.
  - User impact: The caller discards the result of the run and tells the person.
- **A session folder cannot be removed, or the daemon died with sessions open.** (recoverable)
  - Detection: The removal's failure is caught; at a later session the cleanup finds a prefixed folder whose owner record names a process that is not running.
  - Response: The failure is logged and the owner-only folder is removed by a later cleanup; a prefixed folder without a readable record waits a day; the answer of close is unaffected.
  - User impact: No review result depends on the removal, and no other session's or feature's folder is removed.

**Edge cases**

| Input | Expected |
| :--- | :--- |
| A dependency graph that can be read from repository files, with permission off. | No session is asked for and nothing of the project runs. |
| Permission on for one repository and another repository reviewed. | The other gate reads its own record and refuses. |
| A scope whose root is a review snapshot and whose settingsRepo is the registered repository. | The repository's permission applies; the copy is made from the snapshot; the repository's checkout is not in the view. |
| A project directory given as an empty string, or with a trailing '/'. | The empty string is the root itself and a trailing '/' means the same folder as without it. |
| A tool that writes into the project folder. | It writes into the copy; the root is unchanged and the caller reads the new files below the workspace. |
| A link in the root whose target is an absolute path inside the root. | In the copy it points to the same place inside the copy; the root's link is unchanged and close compares it with the original target. |
| A link in the root pointing outside it, by an absolute or a climbing relative path. | Copied unchanged; inside the sandbox it reaches only what the view lists, and the owner record is not there. |
| A .git folder in the root, and a node_modules folder in the root. | .git is not copied; node_modules is copied like any other folder, and counts toward the size and file limits. |
| A tool that starts a background process and exits, on Linux or the subsystem. | The process ends with the sandbox. |
| On macOS, a program that starts a background process in its own group or working inside the session folder. | It is ended at close. |
| On macOS, a program that deliberately detaches into its own session and leaves the copy. | It may keep running inside the sandbox, with the same reading limits and the network, until it exits, the person ends it or the machine restarts; close's answer is unaffected and the limit is stated to the person. |
| On Linux or the subsystem, a service on the machine listening on an abstract local socket or a loopback address. | A program in the sandbox can connect to it; this is accepted and stated in the permission guidance. |
| A tool whose real file lies in the bin folder of a version folder several levels inside a home. | Only that version folder is visible, read-only; a file beside it stays unreadable. |
| npm installed by a version manager: the entry in the version folder's bin is a link to a script under that folder's lib. | The version folder is visible, so npm finds the interpreter in its bin; a file beside the version folder stays unreadable. |
| A launcher in a home's .local/bin that links to a script in a bin folder under .local/lib. | .local lies directly under the home and may not be shown, so the folder holding that tool under lib is shown instead. |
| A tool whose real file lies directly in a bin folder of a home, or for which both choices of folder lie directly under a home or are otherwise not allowed. | Not run, with the reason naming the folder. |
| A tool that needs an interpreter or runtime installed in a different folder of a home. | Only the one derived folder is visible, so the tool fails to start; its own error is returned in the result and the rule is not widened. |
| A separate disk or network share mounted under /usr or /opt. | Covered with an empty folder unless the program's toolchain is on it, and then only that folder is visible. |
| Under the subsystem, a search-path entry on a Windows drive, or a Windows executable copied into the project. | The first is not run; the second cannot be started. |
| A kernel text that names Microsoft without naming WSL2. | Refused as the first subsystem. |
| The permission is turned off while a session is open. | The open session runs to its close; the next sessionFor is refused. |
| The temporary folder holds an audit folder, a review snapshot and another running process's session folder when a session is made. | All three are left as they are. |
| close called twice, or after cancellation. | The same answer. |

**Invariants to preserve**

- A program inside the reviewed repository, or a link leading into it, or an interpreter it is started through that leads into it, is never started, as the existing program lookup enforces. [[c47]]
- The environment handed to a reviewed repository's program carries only the listed variables, each path-valued one only when absolute and outside the repository, and no registry token or proxy value that names the repository. [[c46]]
- A command is started without a shell in its own process group, and an abort or time limit ends the whole group; the existing managed runner is unchanged and is only used by the new code. [[c48]]
- A private folder is never created inside the repository, is owner-only, and is removed when it cannot be filled, as the audit folder builder does; the audit's own folders are not touched by the new cleanup. [[c49]]
- The audit folder's name prefix is its own, so a sweep keyed on the gate's 'tooling-' prefix cannot reach it. [[c50]]
- A setting that cannot be read is never treated as a default: the strict entry read reports it, and the gate refuses on it. [[c57]]

## 7. Test strategy

**Test framework:** `node:test with node:assert/strict, TypeScript run through tsx by the repository's test coordinator; sandbox proof tests are live tests gated behind INSRC_LIVE_TESTS=1, run on each platform they prove and reported as skipped elsewhere`

**Test levels**

- **unit** — Prove the permission, platform, copy, cleanup, program and view rules without starting a real sandbox.
  - Subjects: `permission-gate.test.ts: the gate reads the permission through the store on every access and every session request: absent, true, false, unreadable, another repository's value`, `permission-gate.test.ts: the refusals in order (permission, cancellation, platform, proven list, probe, directory, cleanup, copy) with nothing copied or started without permission`, `platform.test.ts: identification from injected system names and kernel texts: Linux, the second subsystem, a kernel naming Microsoft without it, an unreadable text, macOS, native Windows, an unknown system, and the proven list`, `session-folder.test.ts: the owner record, the workspace, only .git, .hg and .svn left out and node_modules copied, modes kept, links copied as links, an absolute link inside the root rewritten into the copy and other links unchanged, special files refused, the size and file limits, copied bytes and original targets recorded, change and addition and removal detected, a directory outside the root, a temporary folder inside the repository or root`, `cleanup.test.ts: a prefixed folder of a dead process removed; a running process's folder, a recent prefixed folder without a record, an audit folder, a snapshot folder and any other name left; an old prefixed folder without a record removed`, `program-rules.test.ts: bare name, './' path, any other form, a program leading into the repository or root, a Windows drive path, a time limit outside 1 to 2147483647`, `toolchain-folder.test.ts: the parent of the bin folder a program was found in when its real file lies under that parent's lib or libexec; otherwise the real file's bin parent or holding folder; links resolved before comparing; each refusal (root, a home, an ancestor of a home, any folder directly under a home, a folder holding the repository or root, a Windows drive)`, `sandbox-view.test.ts: the bubblewrap arguments and the macOS profile built from fixed inputs list only the allowed folders, cover nested mounts, put the copy at the same path and leave out the owner record`, `sandbox-environment.test.ts: tokens, credential proxies and interop variables removed, home and caches inside the session folder`, `proven-platforms.test.ts: every listed platform has a dated evidence entry in the proof record and the list is frozen`
  - Fixtures: `temporary repositories and roots`, `injected platform, kernel text, mount table, list of home folders, process check and sandbox starter`, `temporary folder trees shaped like a version manager's and a home's .local layout, with links from bin into lib`, `an in-memory review settings store`
- **integration** — Prove a whole session against a stand-in sandbox starter and a real settings file.
  - Subjects: `tooling-session.test.ts: session, workspace, a file the stand-in program writes read back below the workspace, run, time limit, output limit, a second request, cancellation during set-up and during a run, close twice, removal of the folder and cleanup of an abandoned one`, `tooling-session.test.ts: close reports the root unchanged after a run, and changed when a file of the root was altered, added or removed`, `permission-gate.test.ts: a gate over the real review settings store reads a permission written through the store, and a second repository's gate still refuses`, `permission-gate.test.ts: a gate that is made, asked for its permission, or never asked, copies nothing and starts nothing`
  - Fixtures: `a stand-in sandbox starter that records its arguments and runs scripted programs`, `temporary repository settings files`
- **live** — Prove each platform's real sandbox before the platform is put on the proven list; run on this Linux machine and on the macOS and Windows Subsystem for Linux 2 virtual machines.
  - Subjects: `sandbox.live.test.ts: a program inside the sandbox cannot read a file in a home folder, on a separately mounted disk or on a network share, or the repository, and can write only into the session's folders`, `sandbox.live.test.ts: for a tool installed in a version folder inside a home, the tool runs and a marker file beside that folder stays unreadable`, `sandbox.live.test.ts: a launcher in a version folder's bin that links into its lib and needs an interpreter in that bin runs`, `sandbox.live.test.ts: a download over the network succeeds, with name lookup`, `sandbox.live.test.ts: on Linux and the subsystem a detached background process does not survive close`, `sandbox.live.test.ts: on macOS an ordinary background process and one working inside the copy end at close, and what happens to a deliberately detached one that leaves the copy is tried and recorded`, `sandbox.live.test.ts: under the subsystem, the kernel text is as the platform rule expects, Windows drives are absent and a Windows program cannot be started by drive path, by a copied executable or with interop variables restored`, `sandbox.live.test.ts: on macOS the keychain cannot be read`, `sandbox.live.test.ts: a real build tool already installed resolves a small project inside the sandbox and the root is unchanged`
  - Fixtures: `a marker file in home, beside a tool's version folder and on a mounted test disk`, `a temporary version folder inside a home with a launcher linking from bin into lib and its interpreter in bin`, `a small project for the tool`, `a Windows executable for the subsystem test`
- **contract** — Compile-time proof of the sc5 shapes.
  - Subjects: `tooling.typecheck.ts: PermissionGate is a ToolingSessionProvider with permitted, its sessions satisfy ToolingSession, and ToolingScope, ToolingPlatform, the factory and the provider have the sketched members and no others`, `tooling.typecheck.ts: the provider's create takes only the review settings store`
  - Fixtures: `a file under src/workflow/language-coverage/__type-tests__ whose @ts-expect-error lines must each be a real error`

**Acceptance mapping**

| Criterion | Proving tests |
| :--- | :--- |
| `ac9` | `permission-gate.test.ts: with no permission the session is refused with how to enable it and what that allows, and nothing is copied or started`, `permission-gate.test.ts: an unreadable permission record is refused as setting-unreadable and never as off or on` |
| `ac10` | `tooling-session.test.ts: a run happens in the copy, its output file is read below the workspace and close reports the root unchanged, and changed when it was altered`, `toolchain-folder.test.ts: a launcher linking from a version folder's bin into its lib shows that version folder`, `sandbox.live.test.ts: a real tool resolves a small project inside the sandbox and the root is unchanged` |
| `ac11` | `permission-gate.test.ts: permission on one repository leaves another refused` |
| `ac12` | `platform.test.ts: native Windows, a first-subsystem kernel and an unreadable kernel text are refused with the reason, and an unproven platform is refused`, `proven-platforms.test.ts: every listed platform has dated evidence`, `sandbox.live.test.ts: tooling runs isolated on each platform the proven list names` |
| `ac13` | `sandbox.live.test.ts: home, other disks, shares and Windows drives cannot be read, a Windows program cannot be started, and a download succeeds`, `sandbox.live.test.ts: only a home-installed tool's version folder is readable, and a marker beside it is not`, `toolchain-folder.test.ts: a folder directly under a home is never shown, and a launcher under .local shows only its own tool's folder`, `sandbox-view.test.ts: the generated view lists only the allowed folders and covers nested mounts` |
| `ac70` | `permission-gate.test.ts: a gate that is made and asked for its permission, with permission off, copies nothing and starts nothing; a graph read from files never asks for a session (the language Stories prove the caller's side)` |

## 8. Migration

**State before:** Nothing runs a project's own tooling under a permission. There is no sandbox, no platform rule and no per-repository tooling permission: allowProjectTooling appears nowhere outside the language-coverage module (bundle on sandbox and platform detection). The refusing provider in the language-coverage module answers every request with permission-off (bundle on the sc1 session types). The audit makes an owner-only private folder under the daemon's temporary folder and passes a rebuilt environment, which limits what is passed in and not what a program can read, and nothing sweeps abandoned folders (bundles on the reviewed-repository helpers and the private folder).

**State after:** The language-coverage module also holds the permission gate: the permission read from the review settings record, off by default; a platform rule and an empty list of proven platforms; session folders with their own prefix and owner record that hold the private copy and the record of copied bytes; a sandbox starter seam with a Linux and subsystem backend and a macOS backend; cancellation and a cleanup that removes only the gate's abandoned folders; and a proof record of live tests. Existing program running is unchanged and nothing in a review calls the gate yet.

**Zero downtime:** yes — **Data rewrite:** no

**Steps**

1. Add the sc5 types, the gate with its permission read through the settings store and its refusals with the stated guidance, the platform rule and an empty proven list, with their unit tests. This needs the settings store and the session types of the first Story. — ↩ rollbackable _(needs: `Story s1 built`)_
2. Add the session folder with its owner record and private copy and record of copied bytes, the session with its workspace, requests, limits, cancellation and close, and the cleanup, with tests against a stand-in sandbox starter. — ↩ rollbackable
3. Add the toolchain folder rule, the sandbox environment and the Linux sandbox view with their unit tests and live proof tests; when the proof passes on this machine, add Linux to the proven list in the same change as its evidence. — ↩ rollbackable
4. Add the Windows Subsystem for Linux 2 protections and run the live proof tests on the Windows virtual machine; add the platform to the proven list only when they pass. — ↩ rollbackable _(needs: `the user's Windows virtual machine with the subsystem`)_
5. Add the macOS sandbox profile and run the live proof tests on the macOS virtual machine; add the platform to the proven list when the tests it must pass do, recording what a deliberately detached program does. — ↩ rollbackable _(needs: `the user's macOS virtual machine`)_

**Backward compat:** Nothing existing is changed: the audit, the build gate and the program runner keep running programs as before, and the new code only reuses their helpers. The settings file gains nothing here, because the permission is the review record's field that the first Story adds. The refusing provider is removed by the first Story, and nothing outside the module called it. Rolling the code back leaves any stored permission in place and unused.

## 9. Alternatives considered

### 9.1 a1: A private copy run inside a view built only from what is listed — **CHOSEN**

Copy the root into an owner-only folder and run each request in an operating-system view that shows only listed system folders, the program's own toolchain folder and the copy.

One gate class per scope implements sc1's ToolingSessionProvider and reads the permission afresh from the sc4 settings store on every request. After the permission and a proven-platform check it copies the root into a new owner-only 'tooling-' folder under the daemon's temporary folder, recording each file's digest and each link's target, and starts each request through one sandbox starter seam. On Linux and Windows Subsystem for Linux 2 the starter is bubblewrap with a view assembled from nothing; on macOS it is a generated profile that denies everything and then allows the same listed places. Process lifecycle reuses the existing managed process runner, and the environment and program lookup reuse the existing reviewed-repository helpers. A platform is on the proven list only after its live proof tests passed on a real machine and the evidence is recorded with the change. Everything is new code in the language-coverage module; nothing existing is changed.

### 9.2 a2: Show the whole disk read-only and hide a list of places

Start from the whole filesystem read-only and replace home folders, temporary folders and each other mount with empty ones.

The same gate, copy and starter seam as a1, but the view starts from the whole filesystem mounted read-only. Home folders, temporary and runtime folders are replaced by empty ones, and the mount table is read to cover other disks, shares and Windows drives; the macOS profile allows reading everywhere and denies the same places by name.

**Rejected because:** Meets the permission and platform criteria but only partly the isolation limit: whatever its hidden list forgets, or a mount that appears later, stays readable.

### 9.3 a3: Run tooling in a container

Run each session in a container from a maintained image with only the private copy mounted.

The gate copies the root and runs requests in a container started from an image kept for each language, with the copy mounted and the network on. A platform with no container engine is refused.

**Rejected because:** Isolates well on Linux but needs an engine and images nobody asked for and runs different tool versions than the project's, so it fits the criteria on tooling and platforms only in part.

## 10. References

- **[[c6]]** `doc` `docs/standalone/complete-language-coverage-across-reviews-E20261202ce5d9546/SPEC.md` — "Unsupported ecosystems or unresolved coverage gaps stop the review."
- **[[c10]]** `stakeholder` `user statement in chat while defining 'private package'` — "private packages by this definition doesn't allow access to source, so there's nothing that can be scanned"
- **[[c11]]** `stakeholder` `user decision in chat on git-URL dependencies and private proxies` — "I'd treat them as not checked, because the review shouldn't fetch arbitrary remote code"
- **[[c21]]** `doc` `docs/plans/language-coverage-decisions.md:50` — "**Platforms:** Linux, macOS and WSL2."
- **[[c23]]** `doc` `docs/plans/language-coverage-decisions.md:171` — "**Unknown file format versions are refused:**"
- **[[c26]]** `doc` `docs/plans/language-coverage-decisions.md:198` — "**The review framework takes no language decisions:**"
- **[[c29]]** `doc` `docs/plans/language-coverage-decisions.md:216` — "**Pattern groups with defaults:**"
- **[[c30]]** `doc` `docs/plans/language-coverage-decisions.md:222` — "**Files that would drop out hold the review:**"
- **[[c33]]** `doc` `docs/plans/language-coverage-decisions.md:241` — "**A language that is not fully supported is an error:**"
- **[[c34]]** `doc` `docs/plans/language-coverage-decisions.md:247` — "**Every file must be accounted for:**"
- **[[c46]]** `code` `src/daemon/tools/reviewed-repo-env.ts:102` — "export function reviewedRepoEnvironment(reviewedRepo: string, parent: NodeJS.ProcessEnv = process.env): NodeJS.ProcessEnv {"
- **[[c47]]** `code` `src/daemon/tools/reviewed-repo-env.ts:265` — "export function findReviewedProgram(name: string, reviewedRepo: string, env: NodeJS.ProcessEnv): ProgramLookup {"
- **[[c48]]** `code` `src/daemon/tools/shell-helper.ts:154` — "export function spawnManaged(cmd: string, args: readonly string[], options: ManagedSpawnOptions = {}): ManagedProcess {"
- **[[c49]]** `code` `src/workflow/security-review/audit-workspace.ts:407` — "export function buildAuditWorkspace(repoPath: string, manager: AuditableManager, manifestDir: string, parentDir: string = PATHS.tmp, requirements?: RequirementsSnapshot): AuditWorkspaceResult {"
- **[[c50]]** `code` `src/workflow/security-review/audit-workspace.ts:415` — "created = mkdtempSync(join(parentDir, 'security-audit-'));"
- **[[c51]]** `code` `src/workflow/language-coverage/unit.ts:78` — "export interface ToolingSession {"
- **[[c52]]** `doc` `docs/plans/language-coverage-decisions.md:152` — "**Tools installed in a home folder:**"
- **[[c53]]** `doc` `docs/plans/language-coverage-decisions.md:148` — "**macOS leftover programs:**"
- **[[c54]]** `doc` `docs/plans/language-coverage-decisions.md:52` — "**WSL2:** the Windows drives are hidden wherever they are mounted"
- **[[c57]]** `code` `src/workflow/config/repo-config-store.ts:109` — "export function readRepoEntry(repoPath: string, configPath: string = repoConfigPath()): ReadResult {"
