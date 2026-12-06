<!-- insrc:artifact LLD-ceb5eb0d010941f0-s8 -->

# LLD: STORY-ceb5eb0d010941f0-s8 — Review a fixed copy of a stated scope

## Summary

**Epic:** `language-owned-coverage-foundation-reviews`
**HLD base run:** `wf-1796474811055-9c4l91`
**HLD effective hash:** `f5839fc48dbc...`

This Story builds the fixed copy a security review reads. From the latest commit of a repository and the files the request names, it makes a private, owner-only folder that holds exactly the commit's content plus the named files as they are at that moment, and it keeps a list of what it left out (uncommitted changes that were not named, ignored folders and links, and content it could not find on the machine). It also gives the review's reading session a view of that copy: the session is denied the live checkout, the code graph's answers come back in the copy's paths, and findings are confirmed against the copy's files. The copy is removed when asked to be, and copies left by a stopped daemon are removed later. Making the review use all this, and reporting it, is Story s9's work.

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
11. [Open questions](#11-open-questions)

## 1. HLD context

> See **HLD-ceb5eb0d010941f0** § 2. Framework summary

**Rollout phase:** Phase B: independent services
**Owns:** `sc11` (Review snapshot)

**Adjacent scope (owned by other stories — do NOT implement here):**
- `s1`: Reworking the existing module and its draft test units to the handler contract, including removal of the shared marker catalogue and any shared file-name rule; the description schema and its checker; the registry's refusal messages; the shipped list of units; the schema-version rule; the semver, Go module and custom orderings; how the review settings record is stored under the repository's own entry in the daemon's settings file, validated on read and written on the existing serialised writer queue with a new typed writer beside the flat key writer. — owns `sc1`, `sc2`, `sc3`, `sc4`
- `s2`: The private copy tooling runs in and its record of copied bytes, the Linux sandbox, the macOS sandbox, the Windows Subsystem for Linux 2 protections, the hiding of home folders, other disks and shares, the recorded list of proven platforms and how each platform is proven on a real machine before it is recorded, cancellation and the guidance for enabling permission. — owns `sc5`
- `s3`: Running machine tools from outside the repository and reading pinned versions; the model service behind PatternModel and which model role it uses; the check that each generated pattern is a valid, bounded pattern; the comparison of default and generated matches and the hold; when new patterns are generated; and the trial of generation against a real model that must succeed before generated patterns are relied on, with the design reworked if it fails. — owns `sc6`
- `s4`: How the walk visits a root; how the .gitignore and committed-file rules, the source-control folders, the per-project never-entered folders and the link rules are applied and recorded; how projects found only by generated patterns are settled before they are checked; how approved not-source patterns are matched; how a handler is guarded, bounded in time, abandoned and cancelled. — owns `sc7`
- `s5`: The rules that put each entry under exactly one heading, heading wording, the per-host tally, the naming of skipped content and generated patterns, the all-covered line, the rendered text and its escaping. — owns `sc8`
- `s6`: Which causes stop and which are declared limits, the wording of what is missing, and the Review settings surface in both IDE clients that shows permission, mirrors, private name patterns, approved not-source patterns and pending pattern approvals together, lets the user change them and ask for regeneration, and is the only way a person records an approval. — owns `sc9`
- `s7`: The advisory service and batching, the source-to-outcome rules including private name patterns and how an undeclared registry is explained, matching a version against a range with the language's comparer, retry, timeout and cancellation. — owns `sc10`
- `s9`: The order of the audit; how each advisory outcome and each left-out path becomes a ledger entry; changing the review rounds and report to run on the snapshot and take a complete audit; the failed answer and the record kept in the repository; cancellation through the step; and removing the handler's call to the previous collector, with no flag. The previous collector stays in the repository unused by the review. — owns `sc12`
- `s10`: The case list and example layout with its required cases, how a missing tool, model or service makes a case skipped, the rule that completeness needs every case passed, the check that no credential reaches a generation prompt, the stand-in advisory transport and the report language epics attach to their approvals. — owns `sc13`
- `s11`: Switching the build gate, package tool and analyzer to the registry after TypeScript support is fully built: asking the tool's version in the repository and using that version's listed commands, running each language's typecheck and tests where languages share a folder, per-language command settings that override them, keeping explicitly set commands, the package tool's error for an unsupported language, the analyzer's unknown test status, and the tests that pin today's behaviour until the switch.

## 2. Contract details

**Surface level:** internal-shared

### 2.1 `SnapshotBuilderFactory.create`

```typescript
create(parts: { readonly temporaryParent: string }): SnapshotBuilder
```

**Parameters:**
- `parts: { readonly temporaryParent: string }` — The folder copies are made under; the review gives the daemon's own temporary folder.

**Returns:** `SnapshotBuilder` — A builder that holds only the parent folder.

**Postconditions:**
- Exported as snapshotBuilderFactory from a new review-snapshot module in the security-review folder.
- It makes nothing on disk until create is called.

### 2.2 `SnapshotBuilder.create`

```typescript
create(request: SnapshotRequest, signal?: AbortSignal): Promise<ReviewSnapshot>
```

**Parameters:**
- `request: SnapshotRequest` — The registered repository's folder and the paths the request names.
- `signal: AbortSignal` _(optional)_ — Cancels the build.

**Returns:** `Promise<ReviewSnapshot>` — The finished copy with its commit, named files, left-out list and identity.

**Errors:**
- `SnapshotRefusedError` when The folder is not in a git working tree or has no commit; its spelled or resolved path holds '?', '{', '}' or a backslash; the temporary parent lies inside the repository or the repository lies inside the temporary parent; a named path leaves the repository, is a folder, lies in git data, is reached through a link in the working tree, is neither a regular file nor a link, is a link resolving outside the repository, or is neither present nor committed; a named file keeps changing while it is read; or the commit holds an unsafe entry or submodule name.
- `SnapshotFailedError` when git or the file system fails while the copy is written or the left-out list is worked out.
- `the signal's abort reason` when The build is cancelled; what was made is removed.

**Preconditions:**
- repoPath is a folder inside a git working tree. No registration is asked or checked: the step keeps its own admission check before it calls.

**Postconditions:**
- The copy is a new owner-only folder with the prefix 'review-snapshot-' under temporaryParent, outside the repository by both its spelled and resolved path; nothing is written into the repository or its git data.
- The commit is resolved once. Every object is read raw through the isolated git reader (runShellBytes with isolate): no checkout, filter, export rule, hook, replacement object or lazy fetch runs. When repoPath lies below the top of its working tree the copy holds the commit's content under repoPath and every path is relative to it.
- The commit's regular files are written first, then the named files, then the links, the commit's and the named ones. Every write makes a new entry without following a link, so nothing is written through one. Files keep their executable bit; links are written as links; an absolute link target inside the repository is written as the same place inside the copy and every other target as committed.
- An entry with a '.', '..' or '.git' segment in any letter case, or lying beneath a link entry, refuses the build.
- A submodule is written from a store on this machine, recursively; its name must satisfy git's own rule for submodule names; its store is the .git folder at its own place when that is a real folder, otherwise modules/<name> under the repository's git folder (the working tree's first, then the common one); a .git file is followed only when it points to one of those modules places. A large-file pointer is replaced by its locally stored content after its hash is checked. What is missing (a submodule whose store is absent, objects a partial clone never fetched, a stored large file that is absent or has the wrong hash, names that collide on this file system) is not written and is listed as content-unavailable with how to fetch it.
- A named path is looked at without following links, folder by folder: a link above it in the working tree refuses it, and only a regular file or a link is read. A regular file replaces or adds that path with its bytes as read, whether committed, uncommitted or ignored; a named link must resolve inside the repository and is written as a link; a named committed file that is gone is removed from the copy and listed with a null digest. A named file whose size or modification time changes while it is read is read again, up to three times, and then refuses the build.
- Where the commit holds a link at a folder above a named path, that link is not written and a real folder is made; where a named path needs a folder at a place the commit holds a file, or is a file at a place the commit holds a folder, the named file wins. Each committed entry displaced this way is listed as uncommitted-change.
- Left out as uncommitted-change, one entry per path not named: staged differences from the commit, tracked files whose bytes differ from the staged version after allowing for line-ending conversion and large-file pointers, deletions, and untracked files no .gitignore file ignores. An untracked folder holding its own .git is one entry, the folder with a trailing '/', and is not read. A working-tree path that is neither a regular file, a folder nor a link is never opened and is listed as uncommitted-change saying so. The builder compares bytes itself and runs no git command that converts working-tree content.
- Left out as ignored-directory or ignored-link: untracked directories and links the repository's .gitignore files ignore, judged without per-machine exclude files; ignored plain files are not listed.
- identity is a digest over the commit and, in path order, each named path with its digest or the mark that it is gone; it does not depend on the order of the request.
- The snapshot's repoPath is the registered repository, never the copy's folder, so settings read for repoPath are the repository's own.
- A cancelled or failed build removes what it made. Before building, only folders with the prefix 'review-snapshot-' whose recorded owner process no longer runs are removed, one without a readable owner record only after a day; folders with any other name (security-audit-, tooling-) are never touched.

### 2.3 `ReviewSnapshot.toSnapshotPath`

```typescript
toSnapshotPath(repositoryPath: string): string | undefined
```

**Parameters:**
- `repositoryPath: string` — An absolute path under the registered repository, in its spelled or resolved form.

**Returns:** `string | undefined` — The same place in the copy, or undefined when the copy does not hold it or the path is outside the repository.

**Postconditions:**
- A neighbouring folder whose name merely starts with the repository's is not inside it.
- Pure: it reads nothing from disk except to know what the copy holds, which it takes from the record made when the copy was written.

### 2.4 `ReviewSnapshot.toRepositoryPath`

```typescript
toRepositoryPath(snapshotPath: string): string | undefined
```

**Parameters:**
- `snapshotPath: string` — An absolute path under the copy's root.

**Returns:** `string | undefined` — The same place in the repository, or undefined for a path outside the copy.

**Postconditions:**
- Inverse of toSnapshotPath for every path the copy holds.

### 2.5 `ReviewSnapshot.remove`

```typescript
remove(): Promise<void>
```

**Returns:** `Promise<void>` — Resolves when the copy's folder is gone.

**Errors:**
- `SnapshotFailedError` when The folder cannot be removed.

**Postconditions:**
- Removes only the folder this snapshot made, follows no link, and a second call does nothing.

### 2.6 `createViewTranslator`

```typescript
createViewTranslator(view: RepositoryView): ViewTranslator
```

**Parameters:**
- `view: RepositoryView` — The pair of registered repository folder and copy root, the one definition of both the snapshot and the session's insrc server use.

**Returns:** `ViewTranslator` — Two pure functions: toRepository(value) turns every copy path found in a call's arguments into the repository's path and leaves a state token untouched; toCopy(value) turns every repository path found in a reply, a progress frame or an error text into the copy's path and names those the copy does not hold as out of scope.

**Postconditions:**
- A path of another registered repository is left as it is.
- Text that is not a path is left as it is; a neighbouring folder whose name merely starts with the repository's is not translated.
- It never throws for any input value.

### 2.7 `confirmAgainstSnapshot`

```typescript
confirmAgainstSnapshot(snapshot: ReviewSnapshot, findings: readonly SecurityFinding[]): Promise<FindingConfirmation>
```

**Parameters:**
- `snapshot: ReviewSnapshot` — The copy findings are checked against.
- `findings: readonly SecurityFinding[]` — One round's findings; a file location is an evidence locator of kind 'file' whose value is '<path>:<line>'.

**Returns:** `Promise<FindingConfirmation>` — kept (a file location the copy holds at a line the file has), outOfScope (every file location fails) and unconfirmedIds (no file location at all, kept).

**Postconditions:**
- File locations are reported repository-relative.
- A location whose file the copy does not hold, or whose line is beyond the end of its file, does not confirm; a finding with another location that confirms is kept.
- It reads files of the copy only.

### 2.8 `CliProvider.runReadOnlySession`

```typescript
runReadOnlySession<T>(prompt: string, schema: StructuredSchema, opts: ReadOnlySessionOpts): Promise<T>
```

**Parameters:**
- `opts: ReadOnlySessionOpts` — As today, plus an optional repository view.

**Returns:** `Promise<T>` — As today.

**Errors:**
- `RepositoryViewUnsupportedError` when A view is given to a provider or policy that cannot enforce it (anything but claude with the strict policy, the local provider included), or a path of the view holds '?', '{', '}' or a backslash.

**Postconditions:**
- Without a view, the session's arguments and behaviour are exactly today's.
- With a view, claude is also given one deny rule for the registered repository's spelled path and one for its resolved path when that differs, each as its own argument written Read(//<absolute path>/**) so it begins with two slashes, with ( ) [ ] and * in the path escaped by a backslash; the session's insrc server is told the view through its server environment.
- The session still loads user-level settings only and only the insrc server's two analyze tools.

### 2.9 `forwardStep`

```typescript
forwardStep(tool: StepToolName, rawArgs: unknown, extra?: ForwardStepExtra, deps?: ForwardStepDeps): Promise<StepMcpEnvelope>
```

**Parameters:**
- `rawArgs: unknown` — The client's arguments; for a session with a view, copy paths in them are turned into repository paths before anything else reads them.
- `deps: ForwardStepDeps` _(optional)_ — As today; a view's registered repository is given as cwd and envRepo.

**Returns:** `Promise<StepMcpEnvelope>` — As today; for a session with a view, every repository path in the reply and its progress frames is turned into the copy's path, and one the copy does not hold is marked out of scope.

**Postconditions:**
- The insrc server's own unconverted-repository refusal runs after translation and judges the registered repository, never the copy.
- A view that cannot be read refuses every analyze call; none is forwarded untranslated.
- Without a view nothing changes, and the daemon's analyze handlers and the step protocol are untouched.

## 3. Data model changes

### 3.1 `SnapshotRequest, LeftOutKind, LeftOutPath, NamedFile, ReviewSnapshot, SnapshotBuilder, SnapshotBuilderFactory (sc11)` — new

The sc11 types exactly as the HLD sketches them, in a new review-snapshot module of the security-review folder, with snapshotBuilderFactory as its export and the two errors SnapshotRefusedError and SnapshotFailedError. A LeftOutPath's detail says why and, for content-unavailable, the command that fetches it; leftOut holds every entry, with no cap (the report's own length limit is Story s9's).

```
export const snapshotBuilderFactory: SnapshotBuilderFactory; class SnapshotRefusedError extends Error; class SnapshotFailedError extends Error
```

**Call sites:**
- `src/workflow/security-review/handle-security-review-step.ts:353`
- `src/workflow/security-review/run-security-review.ts:56`

### 3.2 `snapshot folder and owner record` — new

One folder per review under the temporary parent, named with the prefix 'review-snapshot-', holding the copy's root beside a small owner record naming the process that made it and the repository. The record decides which folders a later build may remove; no other kind of folder is ever removed by this module.

```
<temporaryParent>/review-snapshot-<id>/{ root/, owner.json }
```

**Call sites:**
- `src/workflow/security-review/audit-workspace.ts`
- `src/shared/paths.ts:51`
- `src/daemon/tools/git-isolation.ts:11`
- `src/daemon/tools/shell-helper.ts:254`

### 3.3 `RepositoryView, ViewTranslator and FindingConfirmation` — new

RepositoryView is { repoPath, root }: the registered repository and the copy's root. ViewTranslator and FindingConfirmation are as described in createViewTranslator and confirmAgainstSnapshot; one shared translation is used by the snapshot and by the session's insrc server.

```
interface RepositoryView { readonly repoPath: string; readonly root: string }; interface ViewTranslator { toRepository(value: unknown): unknown; toCopy(value: unknown): { readonly value: unknown; readonly outOfScope: readonly string[] } }; interface FindingConfirmation { readonly kept: readonly SecurityFinding[]; readonly outOfScope: readonly SecurityFinding[]; readonly unconfirmedIds: readonly string[] }
```

**Call sites:**
- `src/mcp/server.ts:263`
- `src/mcp/forward-step.ts:120`
- `src/daemon/repo-schema-guard.ts:25`
- `src/workflow/security-review/security-round-hooks.ts:69`

### 3.4 `ReadOnlySessionOpts` — field-add

An optional repositoryView on the declared options. Existing callers give none and keep today's session arguments; the local provider refuses a view.

```
+ readonly repositoryView?: RepositoryView | undefined
```

**Call sites:**
- `src/shared/types.ts:243`
- `src/agent/providers/ollama.ts:785`
- `src/agent/providers/cli-provider.ts:180`
- `src/agent/providers/cli-provider.ts:856`
- `src/agent/providers/capability-qualification.ts:18`

### 3.5 `the session's insrc server environment` — field-add

The strict read-only session's MCP configuration carries one more environment entry for the insrc server, holding the view, beside INSRC_MCP_TOOL_ALLOWLIST; the server reads it when it starts and a malformed value is a view that cannot be read.

```
+ env.INSRC_REVIEW_VIEW (JSON of RepositoryView) in strictMcpConfig when a view is given
```

**Call sites:**
- `src/agent/providers/cli-provider.ts:148`
- `src/mcp/server.ts:263`

## 4. Diagrams

- [Sequence diagram](./sequence-diagram.html)

## 5. Interaction with shared contracts

| Contract | Role | How |
| :--- | :--- | :--- |
| `sc11` | implements | Implements the builder, its factory and the snapshot with path translation and removal exactly as the HLD sketches them, plus the view for the reading session, the translating insrc server and the finding confirmation rule that belong to this Story's boundary. The builder asks no registration, so a caller that has a temporary repository can give it. It writes no ledger entry and edits no review round, report or handler: Story s9 makes the review create, use and remove the copy and report its scope, and Story s10 builds on it. |

## 6. Error paths

**Error cases**

- **The folder is not in a git working tree, or its repository has no commit yet.** (recoverable)
  - Detection: Asking git (isolated) for the working tree top and resolving HEAD to a commit fail.
  - Response: SnapshotRefusedError saying a review needs a git repository with at least one commit; nothing is left on disk.
  - User impact: The user commits first.
- **The repository's path holds a character the read-blocking rule cannot be relied on for ('?', '{', '}' or a backslash).** (terminal)
  - Detection: The spelled and the resolved paths are checked before anything is made, and the provider checks the view again before a session starts.
  - Response: SnapshotRefusedError naming the character; the provider answers RepositoryViewUnsupportedError and starts nothing.
  - User impact: Such a repository cannot be reviewed under that path; nothing runs that could read the live checkout.
- **The temporary parent lies inside the repository, or the repository lies inside the temporary parent.** (terminal)
  - Detection: Both folders are compared by spelled and by resolved path before anything is made.
  - Response: SnapshotRefusedError naming both folders.
  - User impact: A review cannot run from that place.
- **git fails, a read ends early or the disk fills while objects are written.** (recoverable)
  - Detection: A git process exits non-zero or ends before its framing is complete, or a write raises.
  - Response: SnapshotFailedError with the step and the cause; the partial folder is removed.
  - User impact: No copy exists and the review cannot start; the user frees space or repairs the repository.
- **A tree entry or a submodule name would write or read outside its place.** (terminal)
  - Detection: Each entry's segments and its parent entries are checked before writing, and each submodule name is checked against git's rule before any store is looked for.
  - Response: SnapshotRefusedError naming the entry or the name.
  - User impact: A crafted commit cannot be reviewed, and cannot write or read outside the copy and the repository's own stores.
- **A named file is being written while it is read.** (recoverable)
  - Detection: Its size or modification time differs after the read from before it.
  - Response: It is read again, up to three times, then SnapshotRefusedError naming the file.
  - User impact: The user retries once the writer is done; the copy never holds half of a write.
- **A named path is a folder, leaves the repository, lies in git data, is reached through a link in the working tree, is neither a regular file nor a link, is a link resolving outside the repository, or is neither present nor committed.** (recoverable)
  - Detection: Lexical checks, a look at each folder above the path and at the path itself without following links, and a lookup in the commit.
  - Response: SnapshotRefusedError with the path and the reason.
  - User impact: The user names the file by its real path or corrects the request.
- **Submodule, large-file or partial-clone content is not on this machine, or a submodule's store lies somewhere other than the places git keeps it.** (recoverable)
  - Detection: The object store does not have the object, neither the submodule's own .git folder nor a modules place under the repository's git folders holds its store, or the stored large file is absent or fails its hash.
  - Response: Not written; listed as content-unavailable with the command that fetches it, or git submodule absorbgitdirs for a store kept elsewhere.
  - User impact: The copy states what it does not hold and how to make it reviewable; no store at an unexpected place is read.
- **Working out the left-out list fails.** (recoverable)
  - Detection: A git listing exits non-zero, or a tracked file cannot be read for comparison.
  - Response: A failed listing fails the build with SnapshotFailedError; a single unreadable file is listed as uncommitted-change saying it could not be compared.
  - User impact: A copy never claims a scope it could not work out.
- **The caller cancels the build.** (recoverable)
  - Detection: The signal is checked before each git process and each write batch and is passed to the git processes.
  - Response: What was made is removed and the build rejects with the signal's abort reason.
  - User impact: A cancelled review leaves no folder behind.
- **A reading session is asked for with a provider that cannot enforce the view.** (recoverable)
  - Detection: The provider kind and the capability policy are checked before any process starts.
  - Response: RepositoryViewUnsupportedError; no session starts and no unprotected session is tried instead.
  - User impact: The user configures a claude security model for the review.
- **The session's insrc server gets a view it cannot read: the environment value is not JSON, a folder is missing, or the two folders are not absolute.** (recoverable)
  - Detection: The value is parsed and its two folders are checked when the server starts.
  - Response: Every analyze call returns an error envelope; nothing is forwarded.
  - User impact: The round works from file reads alone and no live path reaches it.
- **An analyze call fails, is refused for an unconverted repository, or its reply is not the expected shape.** (recoverable)
  - Detection: The server's own refusal, the daemon's error envelope, or text that does not parse as JSON.
  - Response: The error text and any unparsed text are translated the same way as a reply; the refusal speaks of the registered repository, which is what it judged.
  - User impact: An error message never hands the round a live path.
- **The copy cannot be removed, or the daemon stops while a copy exists.** (recoverable)
  - Detection: remove raises; or a later build finds a folder with the prefix whose owner process no longer runs.
  - Response: remove raises SnapshotFailedError, which the caller logs; a later build removes the abandoned folder.
  - User impact: A copy may remain on disk, owner-only, until the next review.

**Edge cases**

| Input | Expected |
| :--- | :--- |
| A request naming committed files with no changes at all. | The copy is the commit; the named files are listed with their digests and nothing is left out for changes. |
| A named file that is new and uncommitted, or ignored, or an uncommitted lockfile. | It is in the copy; other uncommitted or ignored content is not. |
| An uncommitted lockfile that is not named. | Not in the copy; listed as uncommitted-change. |
| A named file that has been deleted but is committed. | Removed from the copy and listed with a null digest. |
| A folder committed as a link that is now a real folder holding a named file. | The copy gets a real folder with the named file; the committed link is not written and is listed. |
| A named file where the commit holds a folder, or a named path below a place the commit holds a file. | The named file is written; the displaced committed entries are listed. |
| A named path below a folder that is a link in the working tree. | Refused, even when the link leads inside the repository. |
| A tracked file replaced by a pipe, and an untracked socket. | Neither is opened; each is listed as not a regular file. |
| An untracked, unignored folder holding its own .git. | One uncommitted-change entry for the folder with a trailing '/'; its content is not read. |
| A file with staged and then further unstaged edits, not named. | One uncommitted-change entry; the copy holds the committed bytes. |
| A rename that is not committed, with neither name given. | The copy holds the old name; both paths are listed. |
| A committed link pointing outside the repository. | Written as committed; nothing here follows it. |
| A committed absolute link pointing into the repository. | Written as pointing at the same place in the copy. |
| Line-ending conversion or large-file tracking in use. | Unchanged files are not listed as changed. |
| A submodule that is initialised, one nested inside it, and one never initialised. | The first two are written from local stores; the third is listed as content-unavailable. |
| A submodule added from a repository already in the working tree, which keeps its own .git folder, and a submodule initialised in a linked working tree. | Each is written from its store. |
| A submodule whose .git file points to a store outside the modules places. | Not read; listed as content-unavailable naming git submodule absorbgitdirs. |
| A repository with export-ignore, filters and hooks configured. | None runs and every committed file is in the copy as stored. |
| A linked worktree registered as the repository, or a repository folder below the top of its working tree. | Its own HEAD and working files are used; for a folder below the top, the copy holds only what lies under it. |
| A temporary git repository that was never registered, given to the builder directly. | The copy is built as for any repository. |
| Two reviews of the same repository at the same time, beside an audit folder and a tooling session folder. | Each review has its own folder and identity; no build removes another running process's folder or a folder of another kind. |
| A repository path with spaces, commas, parentheses, brackets or '*'. | The deny rule is escaped where needed and blocks the checkout; path translation still replaces the repository prefix. |
| A graph answer naming a file added after the copy was made, and one in another registered repository. | The first is shown as out of scope; the second is left as it is. |
| A finding naming a line beyond the end of the copied file, and a finding with no file location. | The first location does not confirm, so a finding with no other confirming location is out of scope; the second is kept and its id listed as unconfirmed. |
| A step call that names the copy as its repository while the copy carries no schema marker. | The argument is translated before the check, so a converted registered repository is not refused. |

**Invariants to preserve**

- A security review's scope is defined: the latest commit plus the named files, and nothing the repository is changed by meanwhile enters it; the repository's own git data is never written. [[c14]]
- The copy is never indexed: the code rounds use the working branch's code graph, and a graph answer never hands a round a live path. [[c15]]
- A step call on an unconverted repository is still refused by the insrc server, and a call carrying only a state token is still not checked against a fallback. [[c15]]
- Read-only sessions of other callers start with exactly today's arguments, load user-level settings only and expose only the insrc server's two analyze tools. [[c14]]
- git is read through the isolated environment, and temporary folders are owner-only and outside the repository. [[c14]]

## 7. Test strategy

**Test framework:** `node:test with node:assert/strict (the daemon's convention); live-service tests gated by INSRC_LIVE_TESTS=1`

**Test levels**

- **unit** — Prove what the copy holds, what it leaves out, its identity, its path translation and its removal, over temporary git repositories made by the tests.
  - Subjects: `The copy holds the commit's raw bytes, executable bits and links, with export-ignore, filters and hooks configured and none of them run`, `Named files: modified, new, ignored, uncommitted lockfile, deleted, a named link, and a file changing while read`, `No write goes through a link: a committed link above a named path is replaced by a real folder, a named file displaces a committed file or folder, and a marker outside the copy is never written`, `A named path below a working-tree link, a named pipe and a named folder are refused`, `The left-out list: staged, unstaged, deleted, renamed and untracked paths, a pipe and a socket never opened, an untracked nested repository as one entry, ignored folders and links by .gitignore only, line-ending and large-file cases not listed`, `Submodules: present, nested and missing; one keeping its own .git folder and one initialised in a linked working tree written from those stores; one whose .git file points elsewhere listed as unavailable with the absorbgitdirs command; an unsafe submodule name refused`, `Large files present, missing and with a wrong hash; a partial clone; a case collision on a stand-in file system`, `Unsafe entries and entries beneath links are refused and nothing is written outside the copy`, `A temporary repository that was never registered is copied, a folder below the top of a working tree copies only its part, and a path holding '?', '{', '}' or a backslash is refused`, `Identity is stable across request order and changes with the commit or a named file`, `The snapshot's repoPath is the registered repository as given and its root is a different folder`, `toSnapshotPath and toRepositoryPath, including a neighbouring folder with a longer name and the resolved spelling`, `remove is idempotent and follows no link; a cancelled build and a failed build leave nothing`, `Abandoned copies of dead processes are removed, a live one, an audit folder, a tooling folder and a recent folder without a record are kept`, `The view translator: arguments in, replies, progress frames and error text out, the state token untouched, another repository's path left alone, out-of-scope marking, any input value without throwing`, `Finding confirmation: held file and line, line beyond the end, file not held, no location, several locations, repository-relative output`
  - Fixtures: `Temporary git repositories with submodules of each store kind, a linked working tree, large-file pointers and local stores, links, ignore files, attributes, filters, hooks, a pipe and a socket`, `A scripted clock for file-change-while-reading and the one-day owner rule`
- **integration** — Run the session's repository view and the insrc server on a copy with a stand-in daemon, and prove the builder does not depend on the review step.
  - Subjects: `The insrc server started with a view forwards analyze calls as the registered repository and returns only copy paths; with a broken view it forwards nothing`, `An analyze step call naming a copy that has no schema marker is forwarded for a converted registered repository, and an unconverted registered repository is still refused`, `A call carrying only a state token is not checked against a fallback, as today`, `runReadOnlySession with a view builds today's arguments plus the deny rules and the server environment; without a view it builds exactly today's; the local provider and a non-strict policy refuse a view`, `The copy never appears in the repository registry or the index`, `The existing handle-security-review-step tests for confirm_wait, waiting for a fresh index and refusing an unregistered repository pass unchanged`
  - Fixtures: `A scripted read-only session`, `A stand-in daemon stream answering analyze calls with repository paths`, `A temporary repository registered in the test's own daemon state`
- **contract** — Pin the exported sc11 shapes and the unchanged behaviour of existing callers.
  - Subjects: `The exported types match the sc11 sketch`, `Read-only sessions without a view build today's arguments`, `An insrc server without a view forwards and refuses exactly as today`
- **live** — A real claude session and a large repository, run only with INSRC_LIVE_TESTS=1.
  - Subjects: `A real claude read-only session with a view is refused a live file, a link into the repository and a search over it, and reads the copy, for repository paths with spaces, commas, parentheses, brackets and '*'`, `A real code round's analyze call returns only copy paths`, `The time to copy a repository of 50,000 files is measured against the five minute target and recorded`
  - Fixtures: `An installed claude CLI`, `A generated repository of 50,000 files`

**Acceptance mapping**

| Criterion | Proving tests |
| :--- | :--- |
| `ac44` | `review-snapshot.test.ts: The copy holds the commit's raw bytes, executable bits and links, with export-ignore, filters and hooks configured and none of them run`, `review-snapshot-named.test.ts: Named files: modified, new, ignored, uncommitted lockfile, deleted, a named link, and a file changing while read`, `review-snapshot-submodules.test.ts: Submodules: present, nested and missing; one keeping its own .git folder and one initialised in a linked working tree written from those stores; one whose .git file points elsewhere listed as unavailable with the absorbgitdirs command; an unsafe submodule name refused`, `review-snapshot.test.ts: A temporary repository that was never registered is copied, a folder below the top of a working tree copies only its part, and a path holding '?', '{', '}' or a backslash is refused` |
| `ac45` | `review-snapshot.test.ts: Files changed, added and removed in the repository after the build leave what the copy holds, its leftOut list and its identity unchanged`, `review-snapshot.test.ts: Two builds at the same time beside an audit folder and a tooling folder each have their own folder and identity`, `review-snapshot.live.test.ts: A real claude read-only session with a view is refused a live file, a link into the repository and a search over it, and reads the copy, for repository paths with spaces, commas, parentheses, brackets and '*'` |
| `ac46` | `review-snapshot-leftout.test.ts: The left-out list: staged, unstaged, deleted, renamed and untracked paths, a pipe and a socket never opened, an untracked nested repository as one entry, ignored folders and links by .gitignore only, line-ending and large-file cases not listed`, `review-snapshot-leftout.test.ts: leftOut holds every entry with no cap, here more than 200 of them` |
| `ac47` | `view-translator.test.ts: The view translator: arguments in, replies, progress frames and error text out, the state token untouched, another repository's path left alone, out-of-scope marking, any input value without throwing`, `finding-confirmation.test.ts: Finding confirmation: held file and line, line beyond the end, file not held, no location, several locations, repository-relative output`, `mcp-view-server.test.ts: The insrc server started with a view forwards analyze calls as the registered repository and returns only copy paths; with a broken view it forwards nothing`, `mcp-view-server.test.ts: An analyze step call naming a copy that has no schema marker is forwarded for a converted registered repository, and an unconverted registered repository is still refused`, `review-snapshot.test.ts: The copy never appears in the repository registry or the index`, `read-only-session-view.test.ts: runReadOnlySession with a view builds today's arguments plus the deny rules and the server environment; without a view it builds exactly today's; the local provider and a non-strict policy refuse a view` |
| `ac48` | `handle-security-review-step.test.ts: the existing tests for confirm_wait, waiting for a fresh index and refusing an unregistered repository pass unchanged, since this Story does not edit the step handler`, `review-snapshot.test.ts: A temporary repository that was never registered is copied, a folder below the top of a working tree copies only its part, and a path holding '?', '{', '}' or a backslash is refused` |
| `ac49` | `review-snapshot.test.ts: The snapshot's repoPath is the registered repository as given and its root is a different folder`, `review-snapshot.test.ts: toSnapshotPath and toRepositoryPath, including a neighbouring folder with a longer name and the resolved spelling` |
| `ac50` | `review-snapshot.test.ts: remove is idempotent and follows no link; a cancelled build and a failed build leave nothing`, `review-snapshot.test.ts: Abandoned copies of dead processes are removed, a live one, an audit folder, a tooling folder and a recent folder without a record are kept`, `review-snapshot.test.ts: No write goes through a link: a committed link above a named path is replaced by a real folder, a named file displaces a committed file or folder, and a marker outside the copy is never written` |

## 8. Migration

**State before:** A security review reads the live checkout. After pausing on a stale index for the named files, handleSecurityReviewStep runs the dependency collector and both code rounds over the repository, pins the targets with a content identity it recomputes before each round and before persisting, and refuses a named file that no longer exists (handle-security-review-step.ts:313, run-security-review.ts:269). The code round's read-only session starts in the repository and its analyze calls return repository paths; the session's insrc server refuses a step call on an unconverted repository from its raw arguments (mcp/server.ts:263) and forwards replies unchanged (mcp/forward-step.ts). The read-only session options carry no view (shared/types.ts:243). Nothing makes a copy of the repository.

**State after:** A new review-snapshot module in the security-review folder can build a private copy of the latest commit plus named files, list what it left out, translate paths and remove itself, and a pure rule can confirm a round's findings against that copy. The read-only session accepts an optional repository view, which a claude session turns into deny rules over the live checkout and an environment entry for its insrc server, and the insrc server, when given a view, translates analyze arguments before its checks and replies after them. Nothing yet calls the builder or passes a view: the step handler, the rounds and the report are unchanged until Story s9.

**Zero downtime:** yes — **Data rewrite:** no

**Steps**

1. Add the review-snapshot module with the sc11 types, the builder, its factory, the left-out listing, the identity, the translation and the removal with its sweep of abandoned folders, with its tests. Nothing imports it yet. — ↩ rollbackable
2. Add the shared view translator and the finding confirmation rule as pure functions with their tests. — ↩ rollbackable
3. Add the optional repository view to the declared read-only session options and to the claude session's arguments and server environment, refused by the local provider, the non-strict policy and unreliable path characters; sessions without a view build today's arguments. — ↩ rollbackable
4. Make the insrc server read the view from its environment when it starts and, when one is present, translate analyze arguments before its unconverted-repository refusal and every reply and progress frame after the daemon answers; a server without a view is unchanged. — ↩ rollbackable
5. Run the live session check and measure the copy of a large repository, recording both results. — ↩ rollbackable

**Backward compat:** Additive only. No existing export changes shape, no daemon method or step protocol field is added, and the step handler, the rounds, the report and the previous dependency collector are not edited, so the security review behaves exactly as today until Story s9 makes it use the copy. A read-only session given no view builds exactly today's arguments; an insrc server started without the view variable forwards and refuses exactly as today. A repository whose path holds '?', '{', '}' or a backslash can be reviewed today and cannot once Story s9 gives the session a view; this Story only refuses it at the point the view or the copy is requested.

## 9. Alternatives considered

### 9.1 a1: Raw objects into a plain folder, with the session's own analyze server translating paths — **CHOSEN**

Write the commit's objects byte for byte into an owner-only folder, lay the named files over it, and let the review session's insrc child rewrite paths in and out.

The builder resolves the commit once, lists its tree and writes every object's raw bytes through the isolated git reader (runShellBytes with the isolated environment), without a checkout, filter, hook or lazy fetch, into a new folder named 'review-snapshot-' under the daemon's temporary folder with an owner record. Regular files and the commit's links come first, the named files as they are now come after, and submodule and large-file content is taken from stores on the machine or listed as content-unavailable. The left-out list is worked out by reading names and bytes itself. Path translation and the confirmation of findings are small pure functions; the read-only session gets an optional repository view (a deny rule over the live checkout and the view handed to its insrc server child), and that server turns copy paths into repository paths before its checks and the daemon's reply back into copy paths.

### 9.2 a2: Let git make the copy

Ask git for a detached worktree, a local clone or an archive of the latest commit, and copy the named files over it.

The builder asks git for a worktree, a clone or an archive of the latest commit in a temporary folder, copies the named files over it and removes it afterwards. The left-out list is read from git status of the live checkout. Path translation is as in a1.

**Rejected because:** It violates ac50: a worktree or clone writes into the repository's git data, which removing the folder does not undo. It is also partial on ac44 and ac46 because git runs filters, hooks and line-ending conversion, so the copy's bytes may differ from the commit's, and partial on sc11 because the HLD says the copy is built from raw objects.

### 9.3 a3: Plain folder, with the daemon translating paths

Make the same plain copy as a1, but carry the copy's view in the step call and let the daemon's analyze handlers translate.

The folder is written as in a1. The session's insrc child passes the copy's view in the context of each forwarded step call, and the daemon's analyze handlers resolve the registered repository, map incoming paths and rewrite their own results before answering.

**Rejected because:** It is partial on ac47: a daemon that ignores the view answers with live paths, so paths referring to the copy are not guaranteed, and it widens the step protocol and every analyze handler for one caller.

## 10. References

- **[[c14]]** `stakeholder` `user direction in chat on the review scope` — "a security review needs to have a defined scope, maybe setup a temp working tree if required"
- **[[c15]]** `stakeholder` `user direction in chat on indexing` — "the code changeed in the working branch should already be indexed"
- **[[c70]]** `code` `src/daemon/tools/git-isolation.ts:11` — "export function gitEnvironment(): NodeJS.ProcessEnv {"
- **[[c71]]** `code` `src/mcp/server.ts:263` — "const refusal = tool === 'insrc_analyze' ? undefined : repoSchemaRefusalOfInput(rawArgs);"
- **[[c72]]** `code` `src/agent/providers/cli-provider.ts:148` — "export const READ_ONLY_SESSION_ANALYZE_TOOLS"
- **[[c73]]** `code` `src/workflow/security-review/handle-security-review-step.ts:353` — "const advisoryEvidence = await collectAdvisories(repoPath, targets);"
- **[[c74]]** `doc` `docs/plans/language-coverage-decisions.md:128` — "The private copy uses the daemon's own temporary folder"

## 11. Open questions

- Boundary with Story s9: this Story builds the copy, the session's view and the finding confirmation, but nothing calls them until Story s9 creates and removes the copy in the step handler, adds the scope to the report and adds the ledger entries. So ac44, ac46 and ac50 are completed end to end only by Story s9. Confirm this split.
- A committed file named as a target but deleted in the working tree: today the step handler refuses it. This design does not change that; Story s9 must decide whether to admit it (the copy would hold the committed version), which ac48 implies.
- Once Story s9 gives the session a view, a repository path containing '?', '{', '}' or a backslash cannot be translated safely and the file becomes unreviewable (it is listed as left out with that reason). Confirm that is acceptable.
- How should Story s9 report a scope that ends up empty (nothing committed, nothing named)? This design returns a snapshot with an empty root and a leftOut list; the report wording belongs to Story s9.
- Carry-overs from earlier Stories that touch this one: the build order of the shared daemon parts between Story s6 and Story s9, a handler-reported 'established: false' needing an explicit ledger line and required test in Story s9, and moving renderSupplementalMarkdown (src/workflow/security-review/run-security-review.ts:124) onto the reporter's plain text.
- The five invariants cite the HLD assumptions c14 and c15, the only ids this Story rests on, because the step schema takes only a cN id; the third to fifth match them loosely.
- Self-audit gaps (partial): cd1 (createViewTranslator, confirmAgainstSnapshot, RepositoryViewUnsupportedError, SnapshotRefusedError and SnapshotFailedError are new names that appear in no HLD sketch), dm1 (the new sc11 types have no caller until Story s9) and sbdry5 (the one touch point with Story s9 is who admits a deleted committed named file).
